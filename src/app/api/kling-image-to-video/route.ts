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
  `${KLING_API_URL}/v1/videos/image2video`;

function getApiKey() {
  return (
    process.env.KLING_API_KEY ||
    process.env.CHAVE_API_KLING ||
    ""
  );
}

/*
|--------------------------------------------------------------------------
| GET
|--------------------------------------------------------------------------
|
| Sem taskId:
|   verifica se a Kling está configurada.
|
| Com ?taskId=:
|   consulta o status da geração do vídeo.
|
*/

export async function GET(
  request: NextRequest
) {
  const apiKey = getApiKey();

  if (!apiKey) {
    return NextResponse.json(
      {
        status: "error",
        message:
          "A chave da Kling não está configurada na Vercel.",
        klingConfigured: false,
      },
      { status: 500 }
    );
  }

  const taskId =
    request.nextUrl.searchParams.get(
      "taskId"
    );

  /*
   * Apenas verifica configuração.
   */
  if (!taskId) {
    return NextResponse.json({
      status: "ok",
      routeVersion:
        "kling-image-to-video-v3",
      runtime: "nodejs",
      klingConfigured: true,
      endpoint: KLING_ENDPOINT,
    });
  }

  /*
   * Consulta o status da tarefa.
   */
  try {
    const response =
      await fetch(
        `${KLING_ENDPOINT}/${encodeURIComponent(
          taskId
        )}`,
        {
          method: "GET",

          headers: {
            Authorization:
              `Bearer ${apiKey}`,
          },

          cache: "no-store",
        }
      );

    const responseText =
      await response.text();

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
     * Erro HTTP.
     */
    if (!response.ok) {
      return NextResponse.json(
        {
          status: "error",

          message:
            klingData?.message ||
            responseText ||
            "Erro ao consultar a tarefa na Kling.",

          klingStatus:
            response.status,

          klingResponse:
            klingData,
        },
        {
          status:
            response.status,
        }
      );
    }

    /*
     * Código interno da Kling.
     */
    if (
      klingData &&
      typeof klingData.code !==
        "undefined" &&
      Number(
        klingData.code
      ) !== 0
    ) {
      return NextResponse.json(
        {
          status: "error",

          message:
            klingData.message ||
            "A Kling retornou um erro.",

          klingResponse:
            klingData,
        },
        {
          status: 400,
        }
      );
    }

    const data =
      klingData?.data ?? {};

    const taskStatus =
      data?.task_status ??
      null;

    /*
     * VÍDEO PRONTO
     */
    if (
      taskStatus === "succeed"
    ) {
      const video =
        data?.task_result
          ?.videos?.[0] ??
        null;

      const videoUrl =
        typeof video === "string"
          ? video
          : video?.url ??
            video?.video_url ??
            null;

      /*
       * Galeria: baixa o vídeo para o Storage (link da Kling expira).
       */
      try {
        const supabase = await createClient();
        const user = await getOptionalUser(supabase);
        if (user && videoUrl) {
          await completeVideoCreation({
            supabase,
            userId: user.id,
            providerTaskId: taskId,
            videoUrl,
            sourceTool: "imagem-video",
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

        video:
          video ?? null,

        klingResponse:
          klingData,

        routeVersion:
          "kling-image-to-video-v3",
      });
    }

    /*
     * FALHA
     */
    if (
      taskStatus === "failed"
    ) {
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

        klingResponse:
          klingData,

        routeVersion:
          "kling-image-to-video-v3",
      });
    }

    /*
     * submitted ou processing.
     */
    return NextResponse.json({
      status: "processing",

      taskStatus,

      taskId,

      message:
        taskStatus ===
        "submitted"
          ? "A Kling recebeu a tarefa."
          : "A Kling está gerando o vídeo.",

      klingResponse:
        klingData,

      routeVersion:
        "kling-image-to-video-v3",
    });
  } catch (error) {
    console.error(
      "Erro ao consultar vídeo Kling:",
      error
    );

    return NextResponse.json(
      {
        status: "error",

        message:
          error instanceof Error
            ? error.message
            : "Erro interno ao consultar a Kling.",
      },
      {
        status: 500,
      }
    );
  }
}


/*
|--------------------------------------------------------------------------
| POST
|--------------------------------------------------------------------------
|
| Cria uma nova tarefa de Image-to-Video.
|
*/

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

  const apiKey = getApiKey();

  if (!apiKey) {
    return await errorResponse(
      {
        status: "error",

        message:
          "A chave da Kling não está configurada na Vercel.",
      },
      {
        status: 500,
      }
    );
  }

  try {
    const body =
      await request.json();

    /*
     * Aceita diferentes nomes
     * para a imagem.
     */
    const image =
      body?.image ??
      body?.imageUrl ??
      body?.image_url ??
      null;

    /*
     * Prompt de movimento.
     */
    const prompt =
      typeof body?.prompt ===
      "string"
        ? body.prompt.trim()
        : "";

    /*
     * Duração.
     *
     * Permitido:
     * 5 ou 10 segundos.
     */
    const duration =
      body?.duration === "10" ||
      body?.duration === 10
        ? "10"
        : "5";

    /*
     * Essencial (preço aprovado): kling-v2-6, modo std,
     * sem som — FIXOS no servidor. Modelo/modo/som vindos
     * do navegador são ignorados, para ninguém gerar
     * pro/com som pagando o preço do Essencial.
     */
    const mode = "std";

    const sound = "off";

    /*
     * Segundo frame opcional.
     *
     * Pode ser utilizado futuramente
     * como imagem final.
     */
    const imageTail =
      body?.imageTail ??
      body?.image_tail ??
      null;

    /*
     * Verificação da imagem.
     */
    if (!image) {
      return await errorResponse(
        {
          status: "error",

          message:
            "Nenhuma imagem foi enviada.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      typeof image !== "string"
    ) {
      return await errorResponse(
        {
          status: "error",

          message:
            "O campo image precisa ser uma URL ou Base64.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * Blob URLs não podem ser
     * acessadas pela Kling.
     */
    if (
      image.startsWith(
        "blob:"
      )
    ) {
      return await errorResponse(
        {
          status: "error",

          code:
            "LOCAL_BLOB_URL",

          message:
            "A imagem está em uma URL blob local. Envie a imagem como Base64 ou uma URL pública.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * Converte Data URL em Base64 puro.
     *
     * Exemplo:
     *
     * data:image/png;base64,AAAA
     *
     * vira:
     *
     * AAAA
     */
    let klingImage = image;

    if (
      image.startsWith(
        "data:image/"
      )
    ) {
      const commaIndex =
        image.indexOf(",");

      if (
        commaIndex === -1
      ) {
        return await errorResponse(
          {
            status: "error",

            message:
              "Base64 da imagem inválido.",
          },
          {
            status: 400,
          }
        );
      }

      klingImage =
        image.substring(
          commaIndex + 1
        );
    }

    /*
     * Verifica se é URL.
     */
    const isHttpUrl =
      klingImage.startsWith(
        "http://"
      ) ||
      klingImage.startsWith(
        "https://"
      );

    /*
     * Se não for URL,
     * precisa ser Base64.
     */
    if (!isHttpUrl) {
      const base64Regex =
        /^[A-Za-z0-9+/]+={0,2}$/;

      if (
        !base64Regex.test(
          klingImage
        )
      ) {
        return await errorResponse(
          {
            status: "error",

            message:
              "A imagem precisa ser uma URL pública ou Base64 válido.",
          },
          {
            status: 400,
          }
        );
      }

      /*
       * Limite aproximado para Base64.
       */
      if (
        klingImage.length >
        14_000_000
      ) {
        return await errorResponse(
          {
            status: "error",

            message:
              "A imagem é muito grande para a Kling.",
          },
          {
            status: 400,
          }
        );
      }
    }

    /*
     * Corpo da requisição.
     */
    const klingBody: Record<
      string,
      unknown
    > = {
      model_name:
        "kling-v2-6",

      image:
        klingImage,

      duration,

      mode,

      sound,

      negative_prompt:
        "baixa qualidade, baixa resolução, deformações, rosto deformado, mãos deformadas, dedos deformados, membros extras, corpo deformado, aparência artificial, flickering, frame inconsistente",
    };

    /*
     * Adiciona prompt somente
     * quando foi informado.
     */
    if (prompt) {
      klingBody.prompt =
        prompt;
    }

    /*
     * Segundo frame opcional.
     */
    if (
      typeof imageTail ===
        "string" &&
      imageTail.trim()
    ) {
      let klingImageTail =
        imageTail.trim();

      /*
       * Remove Data URL.
       */
      if (
        klingImageTail.startsWith(
          "data:image/"
        )
      ) {
        const commaIndex =
          klingImageTail.indexOf(
            ","
          );

        if (
          commaIndex === -1
        ) {
          return await errorResponse(
            {
              status: "error",

              message:
                "Base64 do segundo frame inválido.",
            },
            {
              status: 400,
            }
          );
        }

        klingImageTail =
          klingImageTail.substring(
            commaIndex + 1
          );
      }

      /*
       * Blob não permitido.
       */
      if (
        klingImageTail.startsWith(
          "blob:"
        )
      ) {
        return await errorResponse(
          {
            status: "error",

            code:
              "LOCAL_BLOB_URL_TAIL",

            message:
              "O segundo frame está em uma URL blob local.",
          },
          {
            status: 400,
          }
        );
      }

      klingBody.image_tail =
        klingImageTail;
    }

    /*
     * Log seguro.
     *
     * Não exibimos a API Key
     * nem a imagem/Base64.
     */
    console.log(
      "Enviando tarefa Image-to-Video para Kling:",
      {
        model:
          klingBody.model_name,

        duration,

        mode,

        sound,

        hasPrompt:
          Boolean(prompt),

        hasImageTail:
          Boolean(imageTail),
      }
    );

    /*
     * LOGIN OBRIGATÓRIO + COBRANÇA (Essencial)
     *
     * Vídeo 5s = 40 Diamantes, 10s = 80. Desconto ANTES
     * de chamar a Kling; sem saldo, bloqueia (402).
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
     * Envia para a Kling.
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
     * Lê resposta.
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
     * Erro HTTP.
     */
    if (!klingResponse.ok) {
      const klingMessage =
        klingData?.message ||
        klingData?.error ||
        responseText ||
        "A Kling retornou um erro.";

      const messageLower =
        String(
          klingMessage
        ).toLowerCase();

      /*
       * Saldo insuficiente.
       */
      if (
        messageLower.includes(
          "account balance not enough"
        ) ||
        (
          messageLower.includes(
            "balance"
          ) &&
          messageLower.includes(
            "not enough"
          )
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
        },
        {
          status:
            klingResponse.status,
        }
      );
    }

    /*
     * Código interno da Kling.
     *
     * A API pode retornar HTTP 200
     * e ainda assim indicar erro
     * através do campo code.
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
        },
        {
          status: 400,
        }
      );
    }

    /*
     * Obtém Task ID.
     */
    const taskId =
      klingData?.data
        ?.task_id ??
      klingData?.task_id ??
      null;

    /*
     * Se não recebeu task ID,
     * não consideramos a tarefa
     * criada corretamente.
     */
    if (!taskId) {
      return await errorResponse(
        {
          status: "error",

          message:
            "A Kling aceitou a requisição, mas não retornou o task_id.",

          klingResponse:
            klingData,
        },
        {
          status: 502,
        }
      );
    }

    /*
     * Galeria: registra o vídeo como "processando".
     */
    try {
      const metadata = {
        duration,
        mode,
        sound,
        diamondsCost: charge.amount,
        diamondsRefunded: false,
      };

      let saved = await saveVideoTask({
        supabase,
        userId: user.id,
        prompt,
        providerTaskId: taskId,
        sourceTool: "imagem-video",
        metadata,
      });

      if (!saved) {
        saved = await saveVideoTask({
          supabase,
          userId: user.id,
          prompt,
          providerTaskId: taskId,
          sourceTool: "imagem-video",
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
     * Sucesso.
     */
    return NextResponse.json(
      {
        status: "success",

        message:
          "Sua tarefa de vídeo foi enviada para a Kling com sucesso.",

        taskId,

        taskStatus:
          klingData?.data
            ?.task_status ??
          "submitted",

        model:
          "kling-v2-6",

        duration,

        mode,

        sound,

        diamondsUsed: charge.amount,

        remainingDiamonds: charge.balance,

        klingStatus:
          klingResponse.status,

        routeVersion:
          "kling-image-to-video-v3",
      },
      {
        status: 200,
      }
    );
  } catch (error) {
    console.error(
      "Erro em /api/kling-image-to-video:",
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
          "kling-image-to-video-v3",
      },
      {
        status: 500,
      }
    );
  }
}
