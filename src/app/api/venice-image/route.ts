import { NextResponse } from "next/server";
import {
  requireVeniceAdmin,
  veniceHeaders,
  VENICE_BASE,
  VENICE_IMAGE_MODEL,
} from "@/lib/venice-admin";

export const runtime = "nodejs";
export const maxDuration = 120;

/*
 * TESTE +18 — Imagem Venice (lustify-v8, safe_mode false).
 * Só admin (ADMIN_EMAIL). Sem cobrança de Diamantes nesta fase.
 * Não salva na galeria. Docs: docs.venice.ai/guides/media/image-generation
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
    const ratio = ["1:1", "9:16", "16:9"].includes(body?.aspectRatio)
      ? body.aspectRatio
      : "9:16";
    const size =
      ratio === "16:9"
        ? { width: 1280, height: 720 }
        : ratio === "1:1"
          ? { width: 1024, height: 1024 }
          : { width: 720, height: 1280 };

    const res = await fetch(`${VENICE_BASE}/image/generate`, {
      method: "POST",
      headers: veniceHeaders(guard.apiKey),
      body: JSON.stringify({
        model: VENICE_IMAGE_MODEL,
        prompt: prompt.slice(0, 1500),
        safe_mode: false,
        format: "webp",
        hide_watermark: true,
        ...size,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            data?.error?.message ||
            data?.message ||
            `Venice recusou (HTTP ${res.status}). Confira saldo/chave.`,
          code: "VENICE_ERROR",
        },
        { status: res.status === 402 ? 402 : 502 }
      );
    }

    const b64 = data?.images?.[0];
    if (!b64) {
      return NextResponse.json(
        { success: false, error: "Venice não retornou imagem." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      image: `data:image/webp;base64,${b64}`,
      model: VENICE_IMAGE_MODEL,
      estimatedCostUsd: 0.01,
      blurred: res.headers.get("x-venice-is-blurred") === "true",
    });
  } catch (e) {
    console.error("venice-image:", e);
    return NextResponse.json(
      { success: false, error: "Erro ao falar com a Venice." },
      { status: 500 }
    );
  }
}
