import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveImageCreation } from "@/lib/gallery/save-creation";
import {
  createDiamondCharge,
  DIAMOND_COSTS,
  type DiamondCharge,
} from "@/lib/diamonds";
import {
  generateKlingImage4,
  KlingImageError,
  KLING_IMAGE_MODEL,
  type KlingImageContent,
} from "@/lib/kling-image-4";

export const runtime = "nodejs";

type RequestBody = {
  prompt?: string;
  image?: string;
  image2?: string;
  aspect_ratio?: string;
  style?: string;
};

/*
 * =================================================
 * CONFIGURAÇÕES
 * =================================================
 */

// Kling Image 4.0 2K (Flagship) — ver src/lib/kling-image-4.ts.
// Migrado do kling-v2-1 em 2026-12-31; custo 8 Diamantes.

/*
 * =================================================
 * UTILITÁRIOS
 * =================================================
 */

function removeDataUrlPrefix(
  base64: string
): string {
  return base64.replace(
    /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
    ""
  );
}

function buildPrompt(
  prompt: string,
  style?: string
): string {
  const selectedStyle =
    style?.trim() || "Realista";

  return `
Crie uma nova imagem a partir das imagens de referência fornecidas (@referencia1 e, se houver, @referencia2).

INSTRUÇÕES DO USUÁRIO:
${prompt.trim()}

ESTILO:
${selectedStyle}

REGRAS IMPORTANTES:
- Preserve fielmente as características importantes das pessoas, objetos e elementos presentes nas imagens de referência quando forem relevantes para o pedido.
- Preserve identidade visual, aparência, proporções, características faciais, roupas, objetos e detalhes importantes das referências quando solicitado.
- Respeite exatamente a composição solicitada pelo usuário.
- Mantenha aparência visual natural, coerente e realista.
- Não altere características importantes das referências sem que isso seja solicitado.
- Não adicione elementos que não tenham relação com o pedido.
- Produza uma imagem detalhada, consistente e de alta qualidade.
- O resultado deve parecer uma imagem final profissional.
`.trim();
}

/*
 * =================================================
 * POST
 * =================================================
 */

export async function POST(
  request: Request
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
          ? DIAMOND_COSTS.imageToImage
          : 0,
        remainingDiamonds: refund.balance,
      },
      init
    );
  }

  try {
    /*
     * LOGIN OBRIGATÓRIO (cobrança de Diamantes)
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
            "Você precisa estar conectado para gerar uma imagem.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      );
    }

    /*
     * =================================================
     * CHAVE DA KLING
     * =================================================
     *
     * Preferencial:
     * KLING_API_KEY
     *
     * Compatibilidade:
     * CHAVE_API_KLING
     */

    const klingApiKey =
      process.env.KLING_API_KEY ||
      process.env.CHAVE_API_KLING;

    if (!klingApiKey) {
      console.error(
        "KLING_API_KEY / CHAVE_API_KLING não configurada."
      );

      return await errorResponse(
        {
          status: "error",
          message:
            "A chave da API da Kling não está configurada no servidor.",
        },
        {
          status: 500,
        }
      );
    }

    /*
     * =================================================
     * RECEBER DADOS DO FRONTEND
     * =================================================
     */

    const body =
      (await request.json()) as RequestBody;

    const prompt =
      body.prompt?.trim() || "";

    const image =
      body.image?.trim() || "";

    const image2 =
      body.image2?.trim() || "";

    const aspectRatio =
      body.aspect_ratio || "1:1";

    const style =
      body.style || "Realista";

    /*
     * =================================================
     * VALIDAÇÕES
     * =================================================
     */

    if (!image) {
      return await errorResponse(
        {
          status: "error",
          message:
            "A primeira imagem de referência é obrigatória.",
        },
        {
          status: 400,
        }
      );
    }

    if (!prompt) {
      return await errorResponse(
        {
          status: "error",
          message:
            "Descreva o que deseja criar na imagem.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * A Kling Image 4.0 aceita estas proporções.
     */

    const allowedAspectRatios = [
      "16:9",
      "9:16",
      "1:1",
      "4:3",
      "3:4",
      "3:2",
      "2:3",
      "21:9",
    ];

    if (
      !allowedAspectRatios.includes(
        aspectRatio
      )
    ) {
      return await errorResponse(
        {
          status: "error",
          message:
            "Proporção de imagem inválida.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * =================================================
     * LIMITE DAS IMAGENS
     * =================================================
     *
     * A documentação da Kling limita cada imagem
     * de referência a 10 MB.
     *
     * Como o frontend envia Base64, usamos um limite
     * de segurança de payload.
     */

    const MAX_BASE64_LENGTH =
      10_000_000;

    if (
      image.length >
      MAX_BASE64_LENGTH
    ) {
      return await errorResponse(
        {
          status: "error",
          message:
            "A primeira imagem ficou muito grande. Escolha uma imagem menor.",
        },
        {
          status: 413,
        }
      );
    }

    if (
      image2 &&
      image2.length >
        MAX_BASE64_LENGTH
    ) {
      return await errorResponse(
        {
          status: "error",
          message:
            "A segunda imagem ficou muito grande. Escolha uma imagem menor.",
        },
        {
          status: 413,
        }
      );
    }

    /*
     * =================================================
     * PREPARAR IMAGEM 1
     * =================================================
     */

    const image1Base64 =
      removeDataUrlPrefix(
        image
      );

    if (!image1Base64) {
      return await errorResponse(
        {
          status: "error",
          message:
            "A primeira imagem não pôde ser processada.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * =================================================
     * CONTEÚDOS PARA A KLING IMAGE 4.0
     * =================================================
     *
     * contents: um prompt + refer_image por referência,
     * cada uma com id citado no prompt como @id.
     * A imagem vai em Base64 (sem prefixo data URL).
     */

    const referenceContents: KlingImageContent[] = [
      {
        type: "refer_image",
        id: "referencia1",
        url: image1Base64,
      },
    ];

    if (image2) {
      const image2Base64 =
        removeDataUrlPrefix(
          image2
        );

      if (!image2Base64) {
        return await errorResponse(
          {
            status: "error",
            message:
              "A segunda imagem não pôde ser processada.",
          },
          {
            status: 400,
          }
        );
      }

      referenceContents.push({
        type: "refer_image",
        id: "referencia2",
        url: image2Base64,
      });
    }

    /*
     * =================================================
     * PROMPT FINAL
     * =================================================
     */

    const finalPrompt =
      buildPrompt(
        prompt,
        style
      );

    /*
     * =================================================
     * LOGS
     * =================================================
     */

    console.log(
      "========================================"
    );

    console.log(
      "CIEL IA STUDIO - KLING IMAGE"
    );

    console.log(
      "Modelo:",
      KLING_IMAGE_MODEL
    );

    console.log(
      "Quantidade de referências:",
      referenceContents.length
    );

    console.log(
      "Proporção:",
      aspectRatio
    );

    console.log(
      "Estilo:",
      style
    );

    /*
     * =================================================
     * CRIAR TAREFA NA KLING
     * =================================================
     */

    /*
     * COBRANÇA: 8 Diamantes ANTES de chamar a Kling.
     * Sem saldo, bloqueia (402) sem gastar na API.
     */
    charge = createDiamondCharge(
      supabase,
      DIAMOND_COSTS.imageToImage
    );

    const charged = await charge.charge();

    if (!charged.ok) {
      return await errorResponse(
        {
          status: "error",
          message:
            charged.code === "INSUFFICIENT_DIAMONDS"
              ? "Você não possui Diamantes suficientes para gerar esta imagem."
              : charged.error,
          code: charged.code,
        },
        { status: charged.status }
      );
    }

    let generatedImageUrl: string;
    let taskId: string;

    try {
      const result = await generateKlingImage4({
        apiKey: klingApiKey,
        contents: [
          { type: "prompt", text: finalPrompt },
          ...referenceContents,
        ],
        aspectRatio,
      });
      generatedImageUrl = result.imageUrl;
      taskId = result.taskId;
    } catch (klingError) {
      if (klingError instanceof KlingImageError) {
        return await errorResponse(
          {
            status: "error",
            message: klingError.message,
            taskId: klingError.taskId,
          },
          { status: klingError.status }
        );
      }
      throw klingError;
    }

    console.log(
      "Imagem gerada:",
      generatedImageUrl
    );

    /*
     * Baixa a imagem para manter compatibilidade com o
     * frontend atual, que espera imageBase64.
     */
    const imageResponse =
      await fetch(
        generatedImageUrl
      );

    if (
      !imageResponse.ok
    ) {
      console.error(
        "Não foi possível baixar imagem:",
        imageResponse.status
      );

      return await errorResponse(
        {
          status: "error",

          message:
            "A Kling gerou a imagem, mas o servidor não conseguiu baixá-la.",

          taskId,
        },
        {
          status: 502,
        }
      );
    }

    const imageBuffer =
      await imageResponse.arrayBuffer();

    const imageBase64 =
      Buffer.from(
        imageBuffer
      ).toString(
        "base64"
      );

    const contentType =
      imageResponse.headers.get(
        "content-type"
      ) ||
      "image/png";

    /*
     * Salva na galeria (Meus projetos).
     * Falha aqui não afeta a resposta.
     */
    try {
      await saveImageCreation({
        supabase,
        userId: user.id,
        prompt,
        bytes: Buffer.from(imageBuffer),
        contentType,
        externalUrl: generatedImageUrl,
        sourceTool: "imagem-imagem",
        providerTaskId: taskId ?? null,
      });
    } catch (galleryError) {
      console.error("Galeria:", galleryError);
    }

    return NextResponse.json({
      status: "success",

      imageBase64,

      imageUrl:
        `data:${contentType};base64,${imageBase64}`,

      klingImageUrl:
        generatedImageUrl,

      model:
        KLING_IMAGE_MODEL,

      aspectRatio,

      style,

      taskId,

      diamondsUsed:
        DIAMOND_COSTS.imageToImage,

      remainingDiamonds:
        charge?.balance ?? null,
    });

  } catch (error: any) {
    /*
     * =================================================
     * ERRO GERAL
     * =================================================
     */

    console.error(
      "========================================"
    );

    console.error(
      "CIEL IA STUDIO - Erro Kling Image"
    );

    console.error(
      error
    );

    console.error(
      "========================================"
    );

    const statusCode =
      error?.status ||
      error?.statusCode ||
      500;

    const apiMessage =
      error?.message ||
      "";

    return await errorResponse(
      {
        status: "error",

        message:
          apiMessage ||
          "Não foi possível gerar a imagem pela Kling.",
      },
      {
        status:
          typeof statusCode ===
            "number" &&
          statusCode >= 400 &&
          statusCode < 600
            ? statusCode
            : 500,
      }
    );
  }
}
