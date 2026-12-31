/*
 * Kling Image 4.0 (API nova) — usado por Texto→Imagem e
 * Imagem→Imagem.
 *
 * Por que 4.0: o pacote Trial comprado por Maciel em
 * 2026-12-31 é Flagship, que só paga modelos 4.0/4.0 Flash.
 * O kling-v2-1 antigo é da família Advanced e retornava
 * "Account balance not enough". Image 4.0 2K custa 16
 * unidades (~US$ 0,063 ≈ R$ 0,36); por isso imagem subiu
 * de 5 para 8 Diamantes (R$ 0,58–0,79 recebidos).
 *
 * API (doc oficial kling.ai/document-api):
 * - POST {base}/image-generation/kling-4.0
 *   body: contents[] (prompt + refer_image) + settings
 *   (result_type single, n, resolution 2k, aspect_ratio)
 * - GET {base}/tasks?task_ids={data.id}
 *   data é array; status submitted/processing/succeeded/
 *   failed; imagem em outputs[].url (expira em 30 dias —
 *   as rotas baixam e salvam na galeria na hora).
 * - Auth: Authorization Bearer com a mesma KLING_API_KEY
 *   já usada nas outras rotas (host api-singapore).
 */

const KLING_API_BASE =
  "https://api-singapore.klingai.com";

const KLING_CREATE_ENDPOINT =
  `${KLING_API_BASE}/image-generation/kling-4.0`;

export const KLING_IMAGE_MODEL = "kling-image-4.0";

export type KlingImageContent =
  | { type: "prompt"; text: string }
  | { type: "refer_image"; id: string; url: string };

export class KlingImageError extends Error {
  status: number;
  taskId?: string;

  constructor(
    message: string,
    status: number,
    taskId?: string
  ) {
    super(message);
    this.status = status;
    this.taskId = taskId;
  }
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) =>
    setTimeout(resolve, milliseconds)
  );
}

/*
 * Cria a tarefa e faz polling até concluir.
 * Retorna a URL da imagem gerada e o ID da tarefa.
 * Lança KlingImageError em qualquer falha (quem chama
 * estorna os Diamantes).
 */
export async function generateKlingImage4({
  apiKey,
  contents,
  aspectRatio,
}: {
  apiKey: string;
  contents: KlingImageContent[];
  aspectRatio: string;
}): Promise<{ imageUrl: string; taskId: string }> {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  const createResponse = await fetch(
    KLING_CREATE_ENDPOINT,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        contents,
        settings: {
          result_type: "single",
          n: 1,
          resolution: "2k",
          aspect_ratio: aspectRatio,
        },
        options: {
          watermark_info: { enabled: false },
        },
      }),
      cache: "no-store",
    }
  );

  const createData = await createResponse
    .json()
    .catch(() => null);

  if (
    !createResponse.ok ||
    Number(createData?.code ?? 0) !== 0
  ) {
    console.error(
      "Kling Image 4.0 não criou a tarefa:",
      createData
    );
    throw new KlingImageError(
      createData?.message ||
        "A Kling não conseguiu criar a tarefa de geração da imagem.",
      createResponse.status >= 400
        ? createResponse.status
        : 502
    );
  }

  const taskId: string | undefined =
    createData?.data?.id;

  if (!taskId) {
    console.error(
      "Kling Image 4.0 não retornou data.id:",
      createData
    );
    throw new KlingImageError(
      "A Kling não retornou o ID da tarefa.",
      502
    );
  }

  const maxAttempts = 45;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await wait(2000);

    const statusResponse = await fetch(
      `${KLING_API_BASE}/tasks?task_ids=${encodeURIComponent(taskId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
      }
    );

    const statusData = await statusResponse
      .json()
      .catch(() => null);

    if (!statusResponse.ok) {
      console.error(
        "Erro consultando Kling Image 4.0:",
        statusData
      );
      throw new KlingImageError(
        statusData?.message ||
          "Erro ao consultar a tarefa da Kling.",
        statusResponse.status >= 400
          ? statusResponse.status
          : 502,
        taskId
      );
    }

    // data é um array de tarefas; pegamos a nossa pelo id
    // (ou a primeira, se só houver uma).
    const tasks = Array.isArray(statusData?.data)
      ? statusData.data
      : [];
    const task =
      tasks.find(
        (item: { id?: string }) => item?.id === taskId
      ) ?? tasks[0];

    const taskStatus = task?.status;

    if (taskStatus === "succeeded") {
      const imageUrl: string | undefined =
        task?.outputs?.find(
          (output: { type?: string; url?: string }) =>
            output?.url
        )?.url;

      if (!imageUrl) {
        throw new KlingImageError(
          "A Kling concluiu a geração, mas não retornou a URL da imagem.",
          502,
          taskId
        );
      }

      return { imageUrl, taskId };
    }

    if (taskStatus === "failed") {
      throw new KlingImageError(
        task?.message ||
          statusData?.message ||
          "A Kling falhou ao gerar a imagem.",
        502,
        taskId
      );
    }

    // submitted / processing: continua o loop.
  }

  throw new KlingImageError(
    "A Kling demorou mais que o esperado para concluir a imagem. Tente novamente.",
    504,
    taskId
  );
}
