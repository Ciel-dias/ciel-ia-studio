import { createClient } from "@/lib/supabase/server";

/*
 * Galeria (Meus projetos) — salvamento automático das criações.
 *
 * Regra de ouro: salvar na galeria NUNCA pode quebrar a geração.
 * Todas as funções capturam os próprios erros, registram no log
 * e retornam null em caso de falha (ex.: tabela ainda não criada).
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type CreationType = "prompt" | "image" | "video";

function makeTitle(prompt?: string | null, fallback = "Criação"): string {
  const clean = (prompt || "").trim().replace(/\s+/g, " ");
  if (!clean) return fallback;
  return clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
}

function extensionFor(contentType: string, fallback: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("mp4")) return "mp4";
  if (contentType.includes("quicktime")) return "mov";
  return fallback;
}

/** Usuário logado ou null (sem bloquear a geração). */
export async function getOptionalUser(supabase: SupabaseServerClient) {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ?? null;
  } catch {
    return null;
  }
}

async function insertCreation(
  supabase: SupabaseServerClient,
  row: Record<string, unknown>
): Promise<string | null> {
  const { data, error } = await supabase
    .from("creations")
    .insert(row)
    .select("id")
    .single();

  if (error) {
    console.error("Galeria: erro ao salvar criação:", error.message);
    return null;
  }
  return data?.id ?? null;
}

async function uploadToGallery(
  supabase: SupabaseServerClient,
  userId: string,
  creationId: string,
  bytes: ArrayBuffer | Buffer,
  contentType: string,
  fallbackExt: string
): Promise<string | null> {
  const ext = extensionFor(contentType, fallbackExt);
  const path = `${userId}/${creationId}.${ext}`;

  const { error } = await supabase.storage
    .from("creations")
    .upload(path, bytes, { contentType, upsert: true });

  if (error) {
    console.error("Galeria: erro ao enviar arquivo:", error.message);
    return null;
  }
  return path;
}

/** Salva um prompt gerado (texto). */
export async function savePromptCreation(params: {
  supabase: SupabaseServerClient;
  userId: string;
  input: string;
  output: string;
  sourceTool?: string;
}): Promise<string | null> {
  try {
    return await insertCreation(params.supabase, {
      user_id: params.userId,
      type: "prompt",
      title: makeTitle(params.input, "Meu prompt"),
      prompt: params.input,
      content: params.output,
      source_tool: params.sourceTool ?? "criar-prompts",
      status: "ready",
    });
  } catch (error) {
    console.error("Galeria: falha ao salvar prompt:", error);
    return null;
  }
}

/** Salva uma imagem a partir de bytes (base64 já convertido ou download). */
export async function saveImageCreation(params: {
  supabase: SupabaseServerClient;
  userId: string;
  prompt?: string | null;
  bytes: ArrayBuffer | Buffer;
  contentType?: string;
  externalUrl?: string | null;
  sourceTool?: string;
  providerTaskId?: string | null;
}): Promise<string | null> {
  try {
    const id = await insertCreation(params.supabase, {
      user_id: params.userId,
      type: "image",
      title: makeTitle(params.prompt, "Minha imagem"),
      prompt: params.prompt ?? null,
      external_url: params.externalUrl ?? null,
      source_tool: params.sourceTool ?? "texto-imagem",
      status: "ready",
      provider_task_id: params.providerTaskId ?? null,
    });
    if (!id) return null;

    const path = await uploadToGallery(
      params.supabase,
      params.userId,
      id,
      params.bytes,
      params.contentType || "image/png",
      "png"
    );

    if (path) {
      await params.supabase
        .from("creations")
        .update({ storage_path: path, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", params.userId);
    }
    return id;
  } catch (error) {
    console.error("Galeria: falha ao salvar imagem:", error);
    return null;
  }
}

/**
 * Registra um vídeo enviado para a Kling (status "processing").
 * Quando a tarefa concluir, completeVideoCreation baixa o arquivo
 * para o Storage e marca como "ready".
 */
export async function saveVideoTask(params: {
  supabase: SupabaseServerClient;
  userId: string;
  prompt?: string | null;
  providerTaskId: string;
  sourceTool: string;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  try {
    return await insertCreation(params.supabase, {
      user_id: params.userId,
      type: "video",
      title: makeTitle(params.prompt, "Meu vídeo"),
      prompt: params.prompt ?? null,
      source_tool: params.sourceTool,
      status: "processing",
      provider_task_id: params.providerTaskId,
      metadata: params.metadata ?? {},
    });
  } catch (error) {
    console.error("Galeria: falha ao registrar vídeo:", error);
    return null;
  }
}

/**
 * Vídeo pronto na Kling: baixa o MP4 (o link da Kling expira),
 * guarda no Storage e atualiza a linha da galeria.
 * Se a linha não existir (ex.: gerado deslogado), cria uma nova.
 */
export async function completeVideoCreation(params: {
  supabase: SupabaseServerClient;
  userId: string;
  providerTaskId: string;
  videoUrl: string;
  sourceTool: string;
}): Promise<string | null> {
  try {
    const { data: existing } = await params.supabase
      .from("creations")
      .select("id, status, storage_path")
      .eq("user_id", params.userId)
      .eq("provider_task_id", params.providerTaskId)
      .maybeSingle();

    if (existing?.status === "ready" && existing.storage_path) {
      return existing.id;
    }

    const id =
      existing?.id ??
      (await insertCreation(params.supabase, {
        user_id: params.userId,
        type: "video",
        title: "Meu vídeo",
        source_tool: params.sourceTool,
        status: "processing",
        provider_task_id: params.providerTaskId,
      }));
    if (!id) return null;

    let storagePath: string | null = null;
    try {
      const response = await fetch(params.videoUrl);
      if (response.ok) {
        const bytes = await response.arrayBuffer();
        storagePath = await uploadToGallery(
          params.supabase,
          params.userId,
          id,
          bytes,
          response.headers.get("content-type") || "video/mp4",
          "mp4"
        );
      } else {
        console.error("Galeria: download do vídeo falhou:", response.status);
      }
    } catch (error) {
      console.error("Galeria: falha ao baixar vídeo da Kling:", error);
    }

    await params.supabase
      .from("creations")
      .update({
        status: "ready",
        storage_path: storagePath,
        external_url: params.videoUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", params.userId);

    return id;
  } catch (error) {
    console.error("Galeria: falha ao concluir vídeo:", error);
    return null;
  }
}

/** Marca o vídeo da galeria como falho (se existir). */
export async function failVideoCreation(params: {
  supabase: SupabaseServerClient;
  userId: string;
  providerTaskId: string;
}): Promise<void> {
  try {
    await params.supabase
      .from("creations")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("user_id", params.userId)
      .eq("provider_task_id", params.providerTaskId)
      .eq("status", "processing");
  } catch (error) {
    console.error("Galeria: falha ao marcar vídeo como falho:", error);
  }
}

/**
 * Vídeo falhou DEPOIS de aceito pela Kling (cobrança já feita):
 * reivindica o estorno de forma atômica para nunca devolver em dobro.
 *
 * Só a consulta que conseguir mudar a linha de "processing" para
 * "failed" (UPDATE condicional) recebe o custo para estornar; as
 * demais (polling repetido, outra aba, usuário diferente) recebem
 * null. Sem custo registrado em metadata (tarefa antiga ou registro
 * que falhou), marca como falho e NÃO estorna — sem registro
 * confiável, não arriscamos estorno duplicado/indevido.
 */
export async function claimFailedVideoRefund(params: {
  supabase: SupabaseServerClient;
  userId: string;
  providerTaskId: string;
}): Promise<{ diamondsCost: number } | null> {
  try {
    const { data: existing } = await params.supabase
      .from("creations")
      .select("id, status, metadata")
      .eq("user_id", params.userId)
      .eq("provider_task_id", params.providerTaskId)
      .maybeSingle();

    if (!existing || existing.status !== "processing") {
      return null;
    }

    const metadata =
      existing.metadata &&
      typeof existing.metadata === "object"
        ? (existing.metadata as Record<string, unknown>)
        : {};

    const cost = Number(metadata.diamondsCost);
    const alreadyRefunded =
      metadata.diamondsRefunded === true;

    const { data: claimed, error } = await params.supabase
      .from("creations")
      .update({
        status: "failed",
        metadata: {
          ...metadata,
          diamondsRefunded: true,
          diamondsRefundClaimedAt:
            new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("user_id", params.userId)
      .eq("status", "processing")
      .select("id");

    if (error) {
      console.error(
        "Galeria: erro ao reivindicar estorno do vídeo:",
        error.message
      );
      return null;
    }

    if (!claimed || claimed.length === 0) {
      // Outra consulta já reivindicou (ou já concluiu).
      return null;
    }

    if (
      alreadyRefunded ||
      !Number.isFinite(cost) ||
      cost <= 0
    ) {
      return null;
    }

    return { diamondsCost: cost };
  } catch (error) {
    console.error(
      "Galeria: falha ao reivindicar estorno do vídeo:",
      error
    );
    return null;
  }
}

/**
 * O estorno reivindicado falhou no banco: devolve a linha para
 * "processing" sem a marca de estornado, para a próxima consulta
 * de status tentar de novo (em vez de o usuário perder os Diamantes).
 */
export async function releaseFailedVideoRefundClaim(params: {
  supabase: SupabaseServerClient;
  userId: string;
  providerTaskId: string;
}): Promise<void> {
  try {
    const { data: existing } = await params.supabase
      .from("creations")
      .select("id, metadata")
      .eq("user_id", params.userId)
      .eq("provider_task_id", params.providerTaskId)
      .maybeSingle();

    if (!existing) return;

    const metadata =
      existing.metadata &&
      typeof existing.metadata === "object"
        ? (existing.metadata as Record<string, unknown>)
        : {};

    await params.supabase
      .from("creations")
      .update({
        status: "processing",
        metadata: {
          ...metadata,
          diamondsRefunded: false,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("user_id", params.userId)
      .eq("status", "failed");
  } catch (error) {
    console.error(
      "Galeria: falha ao liberar reivindicação de estorno:",
      error
    );
  }
}

/**
 * Vídeo pronto a partir de bytes já baixados (ex.: Venice devolve
 * o MP4 no corpo do /video/retrieve, sem URL pública).
 * Atualiza a linha "processing" da tarefa ou cria uma nova.
 */
export async function completeVideoCreationBytes(params: {
  supabase: SupabaseServerClient;
  userId: string;
  providerTaskId: string;
  bytes: ArrayBuffer | Buffer;
  contentType?: string;
  sourceTool: string;
  prompt?: string | null;
}): Promise<string | null> {
  try {
    const { data: existing } = await params.supabase
      .from("creations")
      .select("id, status, storage_path")
      .eq("user_id", params.userId)
      .eq("provider_task_id", params.providerTaskId)
      .maybeSingle();

    if (existing?.status === "ready" && existing.storage_path) {
      return existing.id;
    }

    const id =
      existing?.id ??
      (await insertCreation(params.supabase, {
        user_id: params.userId,
        type: "video",
        title: makeTitle(params.prompt, "Meu vídeo"),
        prompt: params.prompt ?? null,
        source_tool: params.sourceTool,
        status: "processing",
        provider_task_id: params.providerTaskId,
      }));
    if (!id) return null;

    const storagePath = await uploadToGallery(
      params.supabase,
      params.userId,
      id,
      params.bytes,
      params.contentType || "video/mp4",
      "mp4"
    );

    await params.supabase
      .from("creations")
      .update({
        status: "ready",
        storage_path: storagePath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", params.userId);

    return id;
  } catch (error) {
    console.error("Galeria: falha ao concluir vídeo (bytes):", error);
    return null;
  }
}
