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

export const VENICE_IMAGE_EDIT_MODEL = "qwen-edit-uncensored";
export const VENICE_VIDEO_I2V_MODEL =
  "minimax-h3-chili-image-to-video";

/*
 * Foto de referência enviada pelo usuário (data URL).
 * Valida tipo (JPEG/PNG/WebP), tamanho (máx. 8 MB) e
 * assinatura do arquivo. Não salva a referência: ela só
 * é repassada à Venice na geração.
 */
const MAX_REFERENCE_BYTES = 8 * 1024 * 1024;

export type ReferenceImage = {
  dataUrl: string;
  base64: string;
  mime: string;
};

export function parseReferenceImage(
  value: unknown
): { ok: true; image: ReferenceImage | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, image: null };
  if (typeof value !== "string") {
    return { ok: false, error: "Foto de referência inválida." };
  }
  const match = value.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    return {
      ok: false,
      error: "Envie uma foto JPEG, PNG ou WebP como referência.",
    };
  }
  const [, mime, base64] = match;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_REFERENCE_BYTES) {
    return {
      ok: false,
      error: "A foto de referência deve ter no máximo 8 MB.",
    };
  }
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e;
  const isWebp =
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  if (
    (mime === "image/jpeg" && !isJpeg) ||
    (mime === "image/png" && !isPng) ||
    (mime === "image/webp" && !isWebp)
  ) {
    return { ok: false, error: "Foto de referência inválida." };
  }
  return { ok: true, image: { dataUrl: value, base64, mime } };
}
