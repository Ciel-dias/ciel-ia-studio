import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/*
 * Área +18 (Venice) — liberada para usuários LOGADOS
 * (decisão de Maciel em 2027-01-01; antes era só admin).
 * Sem trava ADMIN_EMAIL. Cobrança de Diamantes e galeria
 * ficam nas rotas, no padrão das outras ferramentas.
 * VENICE_API_KEY só é lida no servidor, nunca vai ao cliente.
 * Docs: docs.venice.ai/guides/media/image-generation
 *       docs.venice.ai/guides/media/video-generation
 */

export const VENICE_BASE = "https://api.venice.ai/api/v1";
// Lustify v8: modelo adulto, US$ 0,01/imagem, safe_mode:false sem blur
export const VENICE_IMAGE_MODEL = "lustify-v8";
// MiniMax H3 Chili: modelo de vídeo indicado p/ adulto, 5s ≈ US$ 0,15
export const VENICE_VIDEO_MODEL = "minimax-h3-chili-text-to-video";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type GuardOk = {
  ok: true;
  supabase: SupabaseServerClient;
  userId: string;
  email: string;
  apiKey: string;
};
type GuardFail = { ok: false; response: NextResponse };

/** Login obrigatório (401) + chave Venice configurada (503). */
export async function requireAdultoUser(): Promise<GuardOk | GuardFail> {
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

  // CHAVE_API_VENICE: nome traduzido que ele criou uma vez na Vercel
  const apiKey =
    process.env.VENICE_API_KEY?.trim() ||
    process.env.CHAVE_API_VENICE?.trim();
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

  return {
    ok: true,
    supabase,
    userId: user.id,
    email: user.email || "",
    apiKey,
  };
}

export function veniceHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
}

export function veniceErrorMessage(data: any, status: number): string {
  return (
    data?.error?.message ||
    data?.error ||
    data?.message ||
    `Venice recusou (HTTP ${status}). Confira saldo/chave.`
  );
}
