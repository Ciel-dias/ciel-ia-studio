import { NextResponse } from "next/server";
import {
  requireAdultoUser,
  veniceHeaders,
  veniceErrorMessage,
  VENICE_BASE,
  VENICE_VIDEO_MODEL,
  VENICE_VIDEO_I2V_MODEL,
  parseReferenceImage,
} from "@/lib/venice-adulto";
import { createDiamondCharge, DIAMOND_COSTS } from "@/lib/diamonds";
import {
  saveVideoTask,
  completeVideoCreationBytes,
  claimFailedVideoRefund,
  releaseFailedVideoRefundClaim,
} from "@/lib/gallery/save-creation";

export const runtime = "nodejs";

/*
 * Vídeo +18 5s (Venice MiniMax H3 Chili) — usuário logado.
 * POST: cobra 40 Diamantes, enfileira na Venice e registra
 * na galeria como "processing" com diamondsCost no metadata.
 * GET ?queueId=: consulta /video/retrieve; pronto = baixa o
 * MP4, salva em Meus projetos e devolve data URL; falha após
 * aceito = estorno tardio único (claimFailedVideoRefund).
 */

const VIDEO_COST = DIAMOND_COSTS.adultoVideo5s;
const DURATION = "5s";

export async function POST(request: Request) {
  const guard = await requireAdultoUser();
  if (!guard.ok) return guard.response;
  const { supabase, userId, apiKey } = guard;

  const charge = createDiamondCharge(supabase, VIDEO_COST);

  async function errorResponse(
    body: Record<string, unknown>,
    status: number
  ) {
    const refund = await charge.refund();
    return NextResponse.json(
      {
        ...body,
        refunded: refund.refunded,
        refundedDiamonds: refund.refunded ? VIDEO_COST : 0,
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
    // Com foto: image-to-video Chili (a proporção segue a foto,
    // por isso sem aspect_ratio). Sem foto: text-to-video.
    const model = reference.image
      ? VENICE_VIDEO_I2V_MODEL
      : VENICE_VIDEO_MODEL;
    const payload: Record<string, unknown> = reference.image
      ? {
          model,
          prompt,
          duration: DURATION,
          resolution: "768P",
          image_url: reference.image.dataUrl,
        }
      : {
          model,
          prompt,
          duration: DURATION,
          resolution: "768P",
          aspect_ratio: aspectRatio,
        };

    // Quote (grátis) só para registrar o custo estimado
    let estimatedCostUsd: number | null = null;
    try {
      const quoteRes = await fetch(`${VENICE_BASE}/video/quote`, {
        method: "POST",
        headers: veniceHeaders(apiKey),
        body: JSON.stringify(payload),
      });
      const quote = await quoteRes.json().catch(() => null);
      if (quoteRes.ok && typeof quote?.quote === "number") {
        estimatedCostUsd = quote.quote;
      }
    } catch {
      // quote é opcional
    }

    // Desconto ANTES de enfileirar na Venice
    const charged = await charge.charge();
    if (!charged.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            charged.code === "INSUFFICIENT_DIAMONDS"
              ? `Você precisa de ${VIDEO_COST} Diamantes para gerar um vídeo +18 de 5s.`
              : charged.error,
          code: charged.code,
          diamondsCost: VIDEO_COST,
        },
        { status: charged.status }
      );
    }

    const res = await fetch(`${VENICE_BASE}/video/queue`, {
      method: "POST",
      headers: veniceHeaders(apiKey),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);

    if (!res.ok || !data?.queue_id) {
      return errorResponse(
        {
          success: false,
          error: veniceErrorMessage(data, res.status),
          code: "VENICE_ERROR",
        },
        502
      );
    }

    const queueId = String(data.queue_id);

    // Galeria: registra "processing" + custo p/ estorno tardio
    let creationId: string | null = null;
    try {
      creationId = await saveVideoTask({
        supabase,
        userId,
        prompt,
        providerTaskId: queueId,
        sourceTool: "adulto-video",
        metadata: {
          diamondsCost: VIDEO_COST,
          model,
          usedReference: Boolean(reference.image),
          estimatedCostUsd,
          downloadUrl: data?.download_url ?? null,
        },
      });
    } catch (galleryError) {
      console.error("Galeria (+18 vídeo):", galleryError);
    }

    return NextResponse.json({
      success: true,
      status: "PROCESSING",
      queueId,
      model,
      usedReference: Boolean(reference.image),
      diamondsCost: VIDEO_COST,
      remainingDiamonds: charge.balance,
      estimatedCostUsd,
      creationId,
      savedToGallery: Boolean(creationId),
    });
  } catch (error) {
    console.error("Erro vídeo +18 (Venice):", error);
    return errorResponse(
      {
        success: false,
        error: "Erro interno ao gerar o vídeo +18.",
      },
      500
    );
  }
}

export async function GET(request: Request) {
  const guard = await requireAdultoUser();
  if (!guard.ok) return guard.response;
  const { supabase, userId, apiKey } = guard;

  const queueId = new URL(request.url).searchParams.get("queueId");
  if (!queueId) {
    return NextResponse.json(
      { success: false, error: "queueId é obrigatório." },
      { status: 400 }
    );
  }

  try {
    const { data: creation } = await supabase
      .from("creations")
      .select("metadata")
      .eq("user_id", userId)
      .eq("provider_task_id", queueId)
      .maybeSingle();
    const model =
      (creation?.metadata as any)?.model || VENICE_VIDEO_MODEL;
    const res = await fetch(`${VENICE_BASE}/video/retrieve`, {
      method: "POST",
      headers: veniceHeaders(apiKey),
      body: JSON.stringify({
        model,
        queue_id: queueId,
      }),
    });

    const contentType = res.headers.get("content-type") || "";

    // Pronto: corpo é o MP4
    if (res.ok && contentType.includes("video")) {
      const bytes = Buffer.from(await res.arrayBuffer());
      let creationId: string | null = null;
      try {
        creationId = await completeVideoCreationBytes({
          supabase,
          userId,
          providerTaskId: queueId,
          bytes,
          contentType: "video/mp4",
          sourceTool: "adulto-video",
        });
      } catch (galleryError) {
        console.error("Galeria (+18 vídeo pronto):", galleryError);
      }
      return NextResponse.json({
        success: true,
        status: "COMPLETED",
        video: `data:video/mp4;base64,${bytes.toString("base64")}`,
        creationId,
        savedToGallery: Boolean(creationId),
      });
    }

    const data = await res.json().catch(() => null);

    if (res.ok && data?.status === "PROCESSING") {
      return NextResponse.json({
        success: true,
        status: "PROCESSING",
      });
    }

    // COMPLETED por link (download_url guardado no metadata)
    if (res.ok && data?.status === "COMPLETED") {
      const { data: existing } = await supabase
        .from("creations")
        .select("metadata")
        .eq("user_id", userId)
        .eq("provider_task_id", queueId)
        .maybeSingle();
      const downloadUrl =
        (existing?.metadata as any)?.downloadUrl || null;
      if (downloadUrl) {
        const dl = await fetch(downloadUrl);
        if (dl.ok) {
          const bytes = Buffer.from(await dl.arrayBuffer());
          const creationId = await completeVideoCreationBytes({
            supabase,
            userId,
            providerTaskId: queueId,
            bytes,
            contentType: "video/mp4",
            sourceTool: "adulto-video",
          }).catch(() => null);
          return NextResponse.json({
            success: true,
            status: "COMPLETED",
            video: `data:video/mp4;base64,${bytes.toString("base64")}`,
            creationId,
            savedToGallery: Boolean(creationId),
          });
        }
      }
      return NextResponse.json({
        success: true,
        status: "PROCESSING",
      });
    }

    // Temporário: continuar consultando, sem estornar
    if (
      [429, 502, 503].includes(res.status) &&
      !("credits_refunded" in (data || {}))
    ) {
      return NextResponse.json({
        success: true,
        status: "PROCESSING",
      });
    }

    // Falha final após aceito: estorno tardio único
    let refunded = false;
    let refundedDiamonds = 0;
    let remainingDiamonds: number | null = null;
    try {
      const claim = await claimFailedVideoRefund({
        supabase,
        userId,
        providerTaskId: queueId,
      });
      if (claim) {
        const { data: refundData, error: refundError } =
          await supabase.rpc("refund_diamonds", {
            amount: claim.diamondsCost,
          });
        if (refundError) {
          console.error(
            "ERRO CRÍTICO: estorno do vídeo +18 falhou:",
            refundError
          );
          await releaseFailedVideoRefundClaim({
            supabase,
            userId,
            providerTaskId: queueId,
          });
        } else {
          refunded = true;
          refundedDiamonds = claim.diamondsCost;
          remainingDiamonds = refundData?.balance ?? null;
        }
      }
    } catch (galleryError) {
      console.error("Galeria (+18 estorno):", galleryError);
    }

    return NextResponse.json(
      {
        success: false,
        status: "FAILED",
        error: veniceErrorMessage(data, res.status),
        code: "VENICE_VIDEO_FAILED",
        refunded,
        refundedDiamonds,
        remainingDiamonds,
      },
      { status: 502 }
    );
  } catch (error) {
    console.error("Erro consulta vídeo +18 (Venice):", error);
    return NextResponse.json(
      {
        success: false,
        error: "Erro interno ao consultar o vídeo +18.",
      },
      { status: 500 }
    );
  }
}
