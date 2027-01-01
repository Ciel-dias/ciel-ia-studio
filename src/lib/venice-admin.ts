import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/*
 * Área +18 de TESTE (Venice.ai) — só admin.
 * Login obrigatório + e-mail igual a ADMIN_EMAIL (env do servidor).
 * Se ADMIN_EMAIL não estiver configurado, bloqueia todo mundo.
 * VENICE_API_KEY só é lida no servidor, nunca vai ao cliente.
 */

export const VENICE_BASE = "https://api.venice.ai/api/v1";
export const VENICE_IMAGE_MODEL = "lustify-v8"; // US$ 0,01/img
export const VENICE_VIDEO_MODEL = "minimax-h3-chili-text-to-video"; // 5s ≈ US$ 0,15

type GuardOk = { ok: true; apiKey: string; email: string };
type GuardFail = { ok: false; response: NextResponse };

export async function requireVeniceAdmin(): Promise<GuardOk | GuardFail> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error:
            "Área de teste bloqueada: ADMIN_EMAIL não configurado no servidor.",
          code: "ADMIN_NOT_CONFIGURED",
        },
        { status: 503 }
      ),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Você precisa estar conectado para acessar esta área.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      ),
    };
  }

  if ((user.email || "").toLowerCase() !== adminEmail) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Área restrita ao administrador (teste).",
          code: "FORBIDDEN",
        },
        { status: 403 }
      ),
    };
  }

  const apiKey = process.env.VENICE_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error:
            "VENICE_API_KEY não configurada no servidor. Adicione na Vercel e faça novo deploy.",
          code: "VENICE_KEY_MISSING",
        },
        { status: 503 }
      ),
    };
  }

  return { ok: true, apiKey, email: user.email || "" };
}

export function veniceHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
}
