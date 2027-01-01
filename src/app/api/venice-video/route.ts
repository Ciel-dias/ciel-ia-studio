import { NextResponse } from "next/server";
import {
  requireVeniceAdmin,
  veniceHeaders,
  VENICE_BASE,
  VENICE_VIDEO_MODEL,
} from "@/lib/venice-admin";

export const runtime = "nodejs";
export const maxDuration = 60;

/*
 * TESTE +18 — Vídeo Venice (MiniMax H3 Chili, modelo adulto).
 * Fluxo: POST cria (quote + queue) · GET ?queueId= consulta.
 * Só admin. Sem Diamantes. Não salva na galeria.
 * Docs: docs.venice.ai/guides/media/video-generation
 *       docs.venice.ai/models/minimax-h3-chili (5s ≈ US$ 0,15)
 */
export async function POST(request: Request) {
  const guard = await requireVeniceAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => ({}));
    const prompt = String(body?.prompt || "").trim();
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: "Digite um prompt." },
        { status: 400 }
      );
    }
    const duration = body?.duration === "10" ? "10s" : "5s";
    const aspectRatio = ["9:16", "16:9", "1:1"].includes(body?.aspectRatio)
      ? body.aspectRatio
      : "9:16";
    const payload = {
      model: VENICE_VIDEO_MODEL,
      prompt: prompt.slice(0, 2500),
      duration,
      resolution: "768P",
      aspect_ratio: aspectRatio,
    };

    // Quote (grátis, sem cobrança) para registrar custo estimado.
    let quotedUsd: number | null = null;
    try {
      const q = await fetch(`${VENICE_BASE}/video/quote`, {
        method: "POST",
        headers: veniceHeaders(guard.apiKey),
        body: JSON.stringify(payload),
      });
      const qd = await q.json().catch(() => null);
      if (typeof qd?.quote === "number") quotedUsd = qd.quote;
      else if (typeof qd?.price === "number") quotedUsd = qd.price;
    } catch {
      /* quote é opcional */
    }

    const res = await fetch(`${VENICE_BASE}/video/queue`, {
      method: "POST",
      headers: veniceHeaders(guard.apiKey),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.queue_id) {
      return NextResponse.json(
        {
          success: false,
          error:
            data?.error?.message ||
            data?.message ||
            `Venice recusou o vídeo (HTTP ${res.status}). Confira saldo/chave/modelo.`,
          code: "VENICE_ERROR",
          quotedUsd,
        },
        { status: res.status === 402 ? 402 : 502 }
      );
    }

    return NextResponse.json({
      success: true,
      status: "PROCESSING",
      queueId: data.queue_id,
      downloadUrl: data.download_url || null,
      model: VENICE_VIDEO_MODEL,
      quotedUsd,
    });
  } catch (e) {
    console.error("venice-video POST:", e);
    return NextResponse.json(
      { success: false, error: "Erro ao falar com a Venice." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const guard = await requireVeniceAdmin();
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const queueId = url.searchParams.get("queueId") || "";
  const downloadUrl = url.searchParams.get("downloadUrl") || "";
  if (!queueId) {
    return NextResponse.json(
      { success: false, error: "queueId ausente." },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${VENICE_BASE}/video/retrieve`, {
      method: "POST",
      headers: veniceHeaders(guard.apiKey),
      body: JSON.stringify({
        model: VENICE_VIDEO_MODEL,
        queue_id: queueId,
        delete_media_on_completion: true,
      }),
    });
    const contentType = res.headers.get("content-type") || "";

    if (res.ok && contentType.includes("video/mp4")) {
      const buf = Buffer.from(await res.arrayBuffer());
      return NextResponse.json({
        success: true,
        status: "COMPLETED",
        video: `data:video/mp4;base64,${buf.toString("base64")}`,
      });
    }

    const data = await res.json().catch(() => null);
    if (res.ok && data?.status === "PROCESSING") {
      return NextResponse.json({ success: true, status: "PROCESSING" });
    }
    if (res.ok && data?.status === "COMPLETED" && downloadUrl) {
      const dl = await fetch(downloadUrl);
      if (dl.ok) {
        const buf = Buffer.from(await dl.arrayBuffer());
        return NextResponse.json({
          success: true,
          status: "COMPLETED",
          video: `data:video/mp4;base64,${buf.toString("base64")}`,
        });
      }
    }
    return NextResponse.json(
      {
        success: false,
        status: "FAILED",
        error:
          data?.error?.message ||
          data?.message ||
          `Vídeo falhou/recusado (HTTP ${res.status}).`,
        creditsRefunded: data?.credits_refunded ?? null,
      },
      { status: 502 }
    );
  } catch (e) {
    console.error("venice-video GET:", e);
    return NextResponse.json(
      { success: false, error: "Erro ao consultar a Venice." },
      { status: 500 }
    );
  }
}
