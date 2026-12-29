import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  claimFailedVideoRefund,
  completeVideoCreation,
  getOptionalUser,
  releaseFailedVideoRefundClaim,
  saveVideoTask,
} from "@/lib/gallery/save-creation";
import {
  createDiamondCharge,
  videoCost,
  type DiamondCharge,
} from "@/lib/diamonds";

export const runtime = "nodejs";

const KLING_API_URL =
  "https://api-singapore.klingai.com";

const KLING_ENDPOINT =
  `${KLING_API_URL}/v1/videos/text2video`;

export async function GET(
  request: NextRequest
) {
  const apiKey = process.env.KLING_API_KEY;

  const taskId =
    request.nextUrl.searchParams.get("taskId");

  /*
   * Sem taskId: apenas verifica configuração (comportamento anterior).
   */
  if (!taskId) {
    return NextResponse.json({
      status: "ok",
      routeVersion: "text-to-video-api-key-v1",
      runtime: "nodejs",
      klingConfigured: Boolean(apiKey),
      apiKeyExists: Boolean(apiKey),
      apiKeyLength: apiKey ? apiKey.length : 0,
      apiUrl: KLING_API_URL,
      endpoint: KLING_ENDPOINT,
      generationTest: false,
    });
  }

  if (!apiKey) {
    return NextResponse.json(
      {
        status: "error",
        message:
          "KLING_API_KEY não está configurada na Vercel.",
      },
      { status: 500 }
    );
  }

  /*
   * Com ?taskId=: consulta o status na Kling.
   * A galeria usa isso para concluir e guardar o vídeo.
   */
  try {
    const response = await fetch(
      `${KLING_ENDPOINT}/${encodeURIComponent(taskId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        cache: "no-store",
      }
    );

    const klingData: any = await response
      .json()
      .catch(() => null);

    if (!response.ok || Number(klingData?.code ?? 0) !== 0) {
      return NextResponse.json(
        {
          status: "error",
          taskId,
          message:
            klingData?.message ||
            "Erro ao consultar a tarefa na Kling.",
          klingResponse: klingData,
        },
        { status: response.ok ? 400 : response.status }
      );
    }

    const data = klingData?.data ?? {};
    const taskStatus = data?.task_status ?? null;

    if (taskStatus === "succeed") {
      const video =
        data?.task_result?.videos?.[0] ?? null;
      const videoUrl =
        typeof video === "string"
          ? video
          : video?.url ?? video?.video_url ?? null;

      try {
        const supabase = await createClient();
        const user = await getOptionalUser(supabase);
        if (user && videoUrl) {
          await completeVideoCreation({
            supabase,
            userId: user.id,
            providerTaskId: taskId,
            videoUrl,
            sourceTool: "texto-video",
          });
        }
      } catch (galleryError) {
        console.error("Galeria:", galleryError);
      }

      return NextResponse.json({
        status: "success",
        taskStatus,
        taskId,
        videoUrl,
        klingResponse: klingData,
      });
    }

    if (taskStatus === "failed") {
      /*
       * ESTORNO TARDIO: a tarefa falhou depois de aceita.
       * claimFailedVideoRefund reivindica de forma atômica
       * (só uma consulta ganha), então nunca estorna em dobro.
       * Sem registro/custo na galeria, não estorna.
       */
      let refunded = false;
      let refundedDiamonds = 0;
      let remainingDiamonds: number | null = null;

      try {
        const supabase = await createClient();
        const user = await getOptionalUser(supabase);
        if (user) {
          const claim =
            await claimFailedVideoRefund({
              supabase,
              userId: user.id,
              providerTaskId: taskId,
            });

          if (claim) {
            const { data, error: refundError } =
              await supabase.rpc("refund_diamonds", {
                amount: claim.diamondsCost,
              });

            if (refundError) {
              console.error(
                "ERRO CRÍTICO: estorno do vídeo falhou:",
                refundError
              );
              // Libera a reivindicação para a próxima
              // consulta tentar de novo.
              await releaseFailedVideoRefundClaim({
                supabase,
                userId: user.id,
                providerTaskId: taskId,
              });
            } else {
              refunded = true;
              refundedDiamonds = claim.diamondsCost;
              remainingDiamonds =
                data?.balance ?? null;
            }
          }
        }
      } catch (galleryError) {
        console.error("Galeria:", galleryError);
      }

      return NextResponse.json({
        status: "error",
        taskStatus,
        taskId,
        message:
          data?.task_status_msg ||
          "A Kling não conseguiu gerar o vídeo.",
        refunded,
        refundedDiamonds,
        remainingDiamonds,
        klingResponse: klingData,
      });
    }

    return NextResponse.json({
      status: "processing",
      taskStatus,
      taskId,
      message: "A Kling está gerando o vídeo.",
      klingResponse: klingData,
    });
  } catch (error) {
    console.error(
      "Erro ao consultar vídeo Kling:",
      error
    );
    return NextResponse.json(
      {
        status: "error",
        taskId,
        message:
          error instanceof Error
            ? error.message
            : "Erro interno ao consultar a Kling.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest
) {
  const supabase = await createClient();
  let charge: DiamondCharge | null = null;

  // Erro depois da cobrança = estorno (uma única vez).
  async function errorResponse(
    body: Record<string, unknown>,
    init?: { status?: number }
  ) {
    const refund = charge
      ? await charge.refund()
      : { refunded: false, balance: null };
    return NextResponse.json(
      {
        ...body,
        refunded: refund.refunded,
        refundedDiamonds: refund.refunded
          ? charge?.amount ?? 0
          : 0,
        remainingDiamonds: refund.balance,
      },
      init
    );
  }

  const apiKey = process.env.KLING_API_KEY;

  /*
   * MESMA CREDENCIAL DA ROTA QUE JÁ FUNCIONA:
   * KLING_API_KEY
   */

  if (!apiKey) {
    return await errorResponse(
      {
        status: "error",
        message:
          "KLING_API_KEY não está configurada na Vercel.",
      },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();

    /*
     * PROMPT
     */

    const prompt =
      typeof body?.prompt === "string"
        ? body.prompt.trim()
        : "";

    if (!prompt) {
      return await errorResponse(
        {
          status: "error",
          message:
            "Digite uma descrição para o vídeo.",
        },
        { status: 400 }
      );
    }

    /*
     * DURAÇÃO
     */

    const duration =
      body?.duration === "10" ||
      body?.duration === 10
        ? "10"
        : "5";

    /*
     * PROPORÇÃO
     */

    const aspectRatio =
      typeof body?.aspect_ratio === "string"
        ? body.aspect_ratio
        : "9:16";

    /*
     * ESTILO
     */

    const style =
      typeof body?.style === "string"
        ? body.style.trim()
        : "";

    /*
     * Prompt final.
     */

    const finalPrompt =
      style &&
      style !== "Realista"
        ? `${prompt} Estilo visual: ${style}.`
        : prompt;

    /*
     * LOGIN OBRIGATÓRIO + COBRANÇA (Essencial)
     *
     * Vídeo 5s = 40 Diamantes, 10s = 80. Modelo/modo/som
     * são fixos no servidor (kling-v2-6, std, sem som);
     * o que o navegador mandar nesses campos é ignorado.
     * Desconto ANTES de chamar a Kling; sem saldo, 402.
     */
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return await errorResponse(
        {
          status: "error",
          message:
            "Você precisa estar conectado para gerar um vídeo.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      );
    }

    charge = createDiamondCharge(
      supabase,
      videoCost(duration)
    );

    const charged = await charge.charge();

    if (!charged.ok) {
      return await errorResponse(
        {
          status: "error",
          message:
            charged.code === "INSUFFICIENT_DIAMONDS"
              ? "Você não possui Diamantes suficientes para gerar este vídeo."
              : charged.error,
          code: charged.code,
        },
        { status: charged.status }
      );
    }

    /*
     * CORPO ENVIADO PARA A KLING
     *
     * IMPORTANTE:
     * Aqui NÃO existe imagem.
     * É TEXT → VIDEO.
     */

    const klingBody: Record<
      string,
      unknown
    > = {
      model_name: "kling-v2-6",

      prompt: finalPrompt,

      negative_prompt:
        "baixa qualidade, deformações, artefatos, imagem distorcida, movimentos artificiais",

      duration,

      aspect_ratio: aspectRatio,

      mode: "std",

      sound: "off",
    };

    /*
     * CHAMADA PARA A KLING
     */

    const klingResponse =
      await fetch(
        KLING_ENDPOINT,
        {
          method: "POST",

          headers: {
            Authorization:
              `Bearer ${apiKey}`,

            "Content-Type":
              "application/json",
          },

          body: JSON.stringify(
            klingBody
          ),
        }
      );

    /*
     * Lê a resposta como texto primeiro.
     */

    const responseText =
      await klingResponse.text();

    let klingData: any = null;

    try {
      klingData =
        responseText
          ? JSON.parse(
              responseText
            )
          : null;
    } catch {
      klingData = null;
    }

    /*
     * Se a Kling retornar HTML,
     * texto ou resposta inválida.
     */

    if (
      !klingData &&
      responseText
    ) {
      return await errorResponse(
        {
          status: "error",

          message:
            "A Kling retornou uma resposta inválida.",

          klingStatus:
            klingResponse.status,

          rawResponse:
            responseText.substring(
              0,
              1000
            ),

          routeVersion:
            "text-to-video-api-key-v1",
        },
        {
          status:
            klingResponse.status ||
            500,
        }
      );
    }

    /*
     * ERRO HTTP
     */

    if (!klingResponse.ok) {
      const klingMessage =
        klingData?.message ||
        klingData?.error ||
        responseText ||
        "A Kling retornou um erro.";

      /*
       * SALDO INSUFICIENTE
       */

      if (
        String(
          klingMessage
        )
          .toLowerCase()
          .includes(
            "account balance not enough"
          )
      ) {
        return await errorResponse(
          {
            status: "error",

            message:
              "Saldo insuficiente na Kling para gerar este vídeo.",

            klingStatus:
              klingResponse.status,

            klingResponse:
              klingData,

            routeVersion:
              "text-to-video-api-key-v1",
          },
          {
            status:
              klingResponse.status,
          }
        );
      }

      return await errorResponse(
        {
          status: "error",

          message:
            klingMessage,

          klingStatus:
            klingResponse.status,

          klingResponse:
            klingData,

          routeVersion:
            "text-to-video-api-key-v1",
        },
        {
          status:
            klingResponse.status,
        }
      );
    }

    /*
     * CÓDIGO INTERNO DA KLING
     *
     * HTTP 200 pode existir mesmo
     * quando a Kling retorna code diferente de 0.
     */

    if (
      klingData &&
      typeof klingData.code !==
        "undefined" &&
      Number(
        klingData.code
      ) !== 0
    ) {
      return await errorResponse(
        {
          status: "error",

          message:
            klingData.message ||
            "A Kling recusou a solicitação.",

          klingStatus:
            klingResponse.status,

          klingResponse:
            klingData,

          routeVersion:
            "text-to-video-api-key-v1",
        },
        {
          status:
            klingResponse.status ||
            400,
        }
      );
    }

    /*
     * TASK ID
     */

    const taskId =
      klingData?.data?.task_id ??
      klingData?.task_id ??
      null;

    if (!taskId) {
      return await errorResponse(
        {
          status: "error",
          message:
            "A Kling aceitou a requisição, mas não retornou o task_id.",
          klingResponse: klingData,
          routeVersion:
            "text-to-video-api-key-v1",
        },
        { status: 502 }
      );
    }

    /*
     * Galeria: registra o vídeo como "processando", com o
     * custo em metadata — é esse registro que permite o
     * estorno único se a tarefa falhar depois. Tenta 2x.
     */
    try {
      const metadata = {
        duration,
        aspectRatio,
        mode: "std",
        sound: "off",
        diamondsCost: charge.amount,
        diamondsRefunded: false,
      };

      let saved = await saveVideoTask({
        supabase,
        userId: user.id,
        prompt: finalPrompt,
        providerTaskId: taskId,
        sourceTool: "texto-video",
        metadata,
      });

      if (!saved) {
        saved = await saveVideoTask({
          supabase,
          userId: user.id,
          prompt: finalPrompt,
          providerTaskId: taskId,
          sourceTool: "texto-video",
          metadata,
        });
      }

      if (!saved) {
        console.error(
          "ERRO CRÍTICO: vídeo cobrado sem registro na galeria; estorno tardio não será possível.",
          taskId
        );
      }
    } catch (galleryError) {
      console.error("Galeria:", galleryError);
    }

    /*
     * SUCESSO
     */

    return NextResponse.json(
      {
        status: "success",

        message:
          "Sua tarefa de Texto → Vídeo foi enviada para a Kling com sucesso.",

        taskId,

        diamondsUsed: charge.amount,

        remainingDiamonds: charge.balance,

        klingStatus:
          klingResponse.status,

        klingResponse:
          klingData,

        routeVersion:
          "text-to-video-api-key-v1",
      },
      {
        status: 200,
      }
    );
  } catch (error) {
    console.error(
      "Erro em /api/kling-text-to-video:",
      error
    );

    return await errorResponse(
      {
        status: "error",

        message:
          error instanceof Error
            ? error.message
            : "Erro interno ao conectar com a Kling.",

        routeVersion:
          "text-to-video-api-key-v1",
      },
      {
        status: 500,
      }
    );
  }
}
