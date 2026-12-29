import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveImageCreation } from "@/lib/gallery/save-creation";
import {
  createDiamondCharge,
  DIAMOND_COSTS,
} from "@/lib/diamonds";

export const runtime = "nodejs";

// =========================================================
// CIEL IA STUDIO
// TEXTO → IMAGEM (Kling Image)
//
// Antes: OpenAI gpt-image-1 (modelo desligado), qualidade
// "high" — custo acima do que os Diamantes arrecadam.
// Agora: Kling kling-v2-1 em /v1/images/generations, o mesmo
// modelo/família já usado em Imagem → Imagem
// (multi-image2image), com polling no servidor igual ao
// daquela rota. Custo ~US$ 0,028/img (R$ 0,16) contra
// 5 Diamantes (R$ 0,36–0,50 recebidos) — margem saudável.
// A página continua recebendo `image` como data URL.
// =========================================================

const IMAGE_COST = DIAMOND_COSTS.textToImage;

const KLING_API_BASE =
  "https://api-singapore.klingai.com";

const KLING_CREATE_ENDPOINT =
  `${KLING_API_BASE}/v1/images/generations`;

const KLING_MODEL = "kling-v2-1";

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) =>
    setTimeout(resolve, milliseconds)
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const charge = createDiamondCharge(
    supabase,
    IMAGE_COST
  );

  // Erro depois da cobrança = estorno (uma única vez,
  // pela trava do createDiamondCharge).
  async function errorResponse(
    body: Record<string, unknown>,
    status: number
  ) {
    const refund = await charge.refund();
    return NextResponse.json(
      {
        ...body,
        refunded: refund.refunded,
        refundedDiamonds: refund.refunded
          ? IMAGE_COST
          : 0,
        remainingDiamonds: refund.balance,
      },
      { status }
    );
  }

  try {
    // =======================================================
    // 1. VERIFICAR USUÁRIO (login obrigatório)
    // =======================================================

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Você precisa estar conectado para gerar uma imagem.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      );
    }

    // =======================================================
    // 2. VERIFICAR KLING
    // =======================================================

    const klingApiKey =
      process.env.KLING_API_KEY ||
      process.env.CHAVE_API_KLING;

    if (!klingApiKey) {
      return NextResponse.json(
        {
          success: false,
          error:
            "KLING_API_KEY não está configurada nas variáveis de ambiente da Vercel.",
        },
        { status: 500 }
      );
    }

    // =======================================================
    // 3. RECEBER DADOS
    // =======================================================

    const body = await request.json();

    const prompt = body?.prompt;
    const aspectRatio = ["1:1", "16:9", "9:16"].includes(
      body?.aspect_ratio
    )
      ? body.aspect_ratio
      : "1:1";

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json(
        {
          success: false,
          error: "O prompt é obrigatório.",
        },
        { status: 400 }
      );
    }

    const cleanPrompt = prompt.trim().slice(0, 2500);

    if (!cleanPrompt) {
      return NextResponse.json(
        {
          success: false,
          error: "O prompt não pode estar vazio.",
        },
        { status: 400 }
      );
    }

    // =======================================================
    // 4. CONSUMIR 5 DIAMANTES (antes de chamar a Kling;
    //    sem saldo, bloqueia sem gastar na API)
    // =======================================================

    const charged = await charge.charge();

    if (!charged.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            charged.code === "INSUFFICIENT_DIAMONDS"
              ? "Você não possui Diamantes suficientes para gerar esta imagem."
              : charged.error,
          code: charged.code,
        },
        { status: charged.status }
      );
    }

    // =======================================================
    // 5. CRIAR TAREFA NA KLING
    // =======================================================

    const createResponse = await fetch(
      KLING_CREATE_ENDPOINT,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${klingApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model_name: KLING_MODEL,
          prompt: cleanPrompt,
          negative_prompt: "",
          n: 1,
          aspect_ratio: aspectRatio,
        }),
        cache: "no-store",
      }
    );

    const createData = await createResponse
      .json()
      .catch(() => null);

    if (
      !createResponse.ok ||
      Number(createData?.code ?? 0) !== 0
    ) {
      console.error(
        "Kling não criou a tarefa de imagem:",
        createData
      );
      return errorResponse(
        {
          success: false,
          error:
            createData?.message ||
            "A Kling não conseguiu criar a tarefa de geração da imagem.",
        },
        createResponse.status >= 400
          ? createResponse.status
          : 502
      );
    }

    const taskId = createData?.data?.task_id;

    if (!taskId) {
      console.error(
        "Kling não retornou task_id:",
        createData
      );
      return errorResponse(
        {
          success: false,
          error: "A Kling não retornou o ID da tarefa.",
        },
        502
      );
    }

    // =======================================================
    // 6. CONSULTAR TAREFA (polling, igual Imagem → Imagem)
    // =======================================================

    const maxAttempts = 45;

    for (
      let attempt = 0;
      attempt < maxAttempts;
      attempt++
    ) {
      await wait(2000);

      const statusResponse = await fetch(
        `${KLING_CREATE_ENDPOINT}/${encodeURIComponent(taskId)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${klingApiKey}`,
            "Content-Type": "application/json",
          },
          cache: "no-store",
        }
      );

      const statusData = await statusResponse
        .json()
        .catch(() => null);

      if (!statusResponse.ok) {
        console.error(
          "Erro consultando Kling:",
          statusData
        );
        return errorResponse(
          {
            success: false,
            error:
              statusData?.message ||
              "Erro ao consultar a tarefa da Kling.",
            taskId,
          },
          statusResponse.status >= 400
            ? statusResponse.status
            : 502
        );
      }

      const taskStatus =
        statusData?.data?.task_status;

      if (taskStatus === "succeed") {
        const generatedImageUrl =
          statusData?.data?.task_result?.images?.[0]
            ?.url;

        if (!generatedImageUrl) {
          return errorResponse(
            {
              success: false,
              error:
                "A Kling concluiu a geração, mas não retornou a URL da imagem.",
              taskId,
            },
            502
          );
        }

        // Baixa para manter o formato que a página espera
        // (image como data URL) e salvar na galeria.
        const imageResponse = await fetch(
          generatedImageUrl
        );

        if (!imageResponse.ok) {
          return errorResponse(
            {
              success: false,
              error:
                "A Kling gerou a imagem, mas o servidor não conseguiu baixá-la.",
              taskId,
            },
            502
          );
        }

        const imageBuffer =
          await imageResponse.arrayBuffer();

        const contentType =
          imageResponse.headers.get("content-type") ||
          "image/png";

        const base64Image = Buffer.from(
          imageBuffer
        ).toString("base64");

        await saveImageCreation({
          supabase,
          userId: user.id,
          prompt: cleanPrompt,
          bytes: Buffer.from(imageBuffer),
          contentType,
          externalUrl: generatedImageUrl,
          sourceTool: "texto-imagem",
          providerTaskId: taskId,
        });

        return NextResponse.json({
          success: true,

          image:
            `data:${contentType};base64,${base64Image}`,

          prompt: cleanPrompt,

          model: KLING_MODEL,

          aspectRatio,

          taskId,

          diamondsUsed: IMAGE_COST,

          remainingDiamonds: charge.balance,
        });
      }

      if (taskStatus === "failed") {
        return errorResponse(
          {
            success: false,
            error:
              statusData?.data?.task_status_msg ||
              statusData?.message ||
              "A Kling falhou ao gerar a imagem.",
            taskId,
          },
          502
        );
      }

      // submitted / processing: continua o loop.
    }

    // =======================================================
    // 7. TIMEOUT (estorna; a tarefa pode ainda concluir na
    //    Kling — risco conhecido, igual Imagem → Imagem)
    // =======================================================

    console.error(
      "Timeout aguardando Kling:",
      taskId
    );

    return errorResponse(
      {
        success: false,
        error:
          "A Kling demorou mais que o esperado para concluir a imagem. Tente novamente.",
        taskId,
      },
      504
    );
  } catch (error: unknown) {
    console.error(
      "Erro interno na API de imagem:",
      error
    );

    // Estorno de segurança (trava impede duplicar).
    return errorResponse(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível processar a geração da imagem.",
      },
      500
    );
  }
}
