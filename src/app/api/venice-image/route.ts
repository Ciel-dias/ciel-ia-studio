import { NextResponse } from "next/server";
import {
  requireAdultoUser,
  veniceHeaders,
  veniceErrorMessage,
  VENICE_BASE,
  VENICE_IMAGE_MODEL,
  VENICE_IMAGE_EDIT_MODEL,
  parseReferenceImage,
} from "@/lib/venice-adulto";
import { createDiamondCharge, DIAMOND_COSTS } from "@/lib/diamonds";
import { saveImageCreation } from "@/lib/gallery/save-creation";

export const runtime = "nodejs";

/*
 * Imagem +18 (Venice Lustify v8) — usuário logado.
 * Cobra 8 Diamantes antes de gerar; sem saldo bloqueia (402)
 * sem gastar na Venice; erro pós-cobrança estorna uma vez.
 * Salva em Meus projetos com o prompt.
 */

const IMAGE_COST = DIAMOND_COSTS.adultoImage;

export async function POST(request: Request) {
  const guard = await requireAdultoUser();
  if (!guard.ok) return guard.response;
  const { supabase, userId, apiKey } = guard;

  const charge = createDiamondCharge(supabase, IMAGE_COST);

  async function errorResponse(
    body: Record<string, unknown>,
    status: number
  ) {
    const refund = await charge.refund();
    return NextResponse.json(
      {
        ...body,
        refunded: refund.refunded,
        refundedDiamonds: refund.refunded ? IMAGE_COST : 0,
        remainingDiamonds: refund.balance,
      },
      { status }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const prompt =
      typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: "O prompt é obrigatório." },
        { status: 400 }
      );
    }
    const aspectRatio = ["1:1", "16:9", "9:16"].includes(
      body?.aspectRatio
    )
      ? body.aspectRatio
      : "9:16";
    const reference = parseReferenceImage(body?.referenceImage);
    if (!reference.ok) {
      return NextResponse.json(
        { success: false, error: reference.error },
        { status: 400 }
      );
    }

    // Desconto ANTES de chamar a Venice
    const charged = await charge.charge();
    if (!charged.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            charged.code === "INSUFFICIENT_DIAMONDS"
              ? `Você precisa de ${IMAGE_COST} Diamantes para gerar uma imagem +18.`
              : charged.error,
          code: charged.code,
          diamondsCost: IMAGE_COST,
        },
        { status: charged.status }
      );
    }

    // Com foto de referência: edição (qwen-edit-uncensored,
    // US$ 0,04) em /image/edit, que devolve o arquivo binário.
    // Sem referência: geração Lustify v8 (US$ 0,01).
    const model = reference.image
      ? VENICE_IMAGE_EDIT_MODEL
      : VENICE_IMAGE_MODEL;
    const res = reference.image
      ? await fetch(`${VENICE_BASE}/image/edit`, {
          method: "POST",
          headers: veniceHeaders(apiKey),
          body: JSON.stringify({
            model,
            prompt,
            image: reference.image.base64,
            aspect_ratio: aspectRatio,
            safe_mode: false,
            output_format: "png",
          }),
        })
      : await fetch(`${VENICE_BASE}/image/generate`, {
          method: "POST",
          headers: veniceHeaders(apiKey),
          body: JSON.stringify({
            model,
            prompt,
            aspect_ratio: aspectRatio,
            safe_mode: false,
            format: "png",
          }),
        });

    let bytes: Buffer;
    if (reference.image) {
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        return errorResponse(
          {
            success: false,
            error: veniceErrorMessage(data, res.status),
            code: "VENICE_ERROR",
          },
          502
        );
      }
      bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length === 0) {
        return errorResponse(
          {
            success: false,
            error: "A Venice não retornou a imagem.",
            code: "VENICE_EMPTY",
          },
          502
        );
      }
    } else {
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return errorResponse(
          {
            success: false,
            error: veniceErrorMessage(data, res.status),
            code: "VENICE_ERROR",
          },
          502
        );
      }
      const b64 =
        data?.images?.[0] || data?.data?.[0]?.b64_json || null;
      if (!b64 || typeof b64 !== "string") {
        return errorResponse(
          {
            success: false,
            error: "A Venice não retornou a imagem.",
            code: "VENICE_EMPTY",
          },
          502
        );
      }
      bytes = Buffer.from(b64, "base64");
    }
    const b64 = bytes.toString("base64");

    // Galeria: nunca quebra a geração
    let creationId: string | null = null;
    try {
      creationId = await saveImageCreation({
        supabase,
        userId,
        prompt,
        bytes,
        contentType: "image/png",
        sourceTool: "adulto-imagem",
      });
    } catch (galleryError) {
      console.error("Galeria (+18 imagem):", galleryError);
    }

    return NextResponse.json({
      success: true,
      image: `data:image/png;base64,${b64}`,
      model,
      usedReference: Boolean(reference.image),
      diamondsCost: IMAGE_COST,
      remainingDiamonds: charge.balance,
      creationId,
      savedToGallery: Boolean(creationId),
    });
  } catch (error) {
    console.error("Erro imagem +18 (Venice):", error);
    return errorResponse(
      {
        success: false,
        error: "Erro interno ao gerar a imagem +18.",
      },
      500
    );
  }
}
