import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveImageCreation } from "@/lib/gallery/save-creation";
import {
  createDiamondCharge,
  DIAMOND_COSTS,
} from "@/lib/diamonds";
import {
  generateKlingImage4,
  KlingImageError,
  KLING_IMAGE_MODEL,
} from "@/lib/kling-image-4";

export const runtime = "nodejs";

// =========================================================
// CIEL IA STUDIO
// TEXTO → IMAGEM (Kling Image 4.0, 2K)
//
// Migrado em 2026-12-31 do kling-v2-1 (família Advanced)
// para a Image 4.0 (Flagship), pacote Trial comprado por
// Maciel. Custo 16 unidades (~R$ 0,36/img) contra
// 8 Diamantes (R$ 0,58–0,79) — margem saudável.
// Chamada/polling em src/lib/kling-image-4.ts.
// A página continua recebendo `image` como data URL.
// =========================================================

const IMAGE_COST = DIAMOND_COSTS.textToImage;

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
    // 4. CONSUMIR 8 DIAMANTES (antes de chamar a Kling;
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
    // 5. GERAR NA KLING IMAGE 4.0 (cria + polling)
    // =======================================================

    let generatedImageUrl: string;
    let taskId: string;

    try {
      const result = await generateKlingImage4({
        apiKey: klingApiKey,
        contents: [
          { type: "prompt", text: cleanPrompt },
        ],
        aspectRatio,
      });
      generatedImageUrl = result.imageUrl;
      taskId = result.taskId;
    } catch (klingError) {
      if (klingError instanceof KlingImageError) {
        return errorResponse(
          {
            success: false,
            error: klingError.message,
            taskId: klingError.taskId,
          },
          klingError.status
        );
      }
      throw klingError;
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

      model: KLING_IMAGE_MODEL,

      aspectRatio,

      taskId,

      diamondsUsed: IMAGE_COST,

      remainingDiamonds: charge.balance,
    });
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
