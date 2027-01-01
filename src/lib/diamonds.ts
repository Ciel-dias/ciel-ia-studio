import { createClient } from "@/lib/supabase/server";

/*
 * Cobrança de Diamantes (etapa 3) — padrão único das rotas de geração.
 *
 * Valores aprovados por Maciel em 2026-12-29
 * (imagem subiu de 5 para 8 em 2026-12-31, com a
 * migração para Kling Image 4.0 2K):
 *   Prompt 1 · Texto→Imagem 8 · Imagem→Imagem 8
 *   Vídeo 5s 40 · Vídeo 10s 80 (Essencial: kling-v2-6, std, sem som)
 *
 * Regras:
 * - login obrigatório (quem chama confere o usuário e responde 401);
 * - desconto ANTES de chamar a API paga; sem saldo, bloqueia (402)
 *   sem gastar nada na Kling/OpenAI;
 * - estorno em erro, uma única vez (trava `consumed`): chamar
 *   refund() várias vezes nunca devolve em dobro. Se o próprio
 *   estorno falhar no banco, a trava continua ligada para uma
 *   nova tentativa no catch de segurança.
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const DIAMOND_COSTS = {
  prompt: 1,
  textToImage: 8,
  imageToImage: 8,
  video5s: 40,
  video10s: 80,
  // +18 (Venice), liberado p/ logados em 2027-01-01:
  // mesma tabela p/ não drenar o saldo Venice do Maciel
  adultoImage: 8,
  adultoVideo5s: 40,
} as const;

export function videoCost(duration: string): number {
  return duration === "10"
    ? DIAMOND_COSTS.video10s
    : DIAMOND_COSTS.video5s;
}

export type ChargeResult =
  | { ok: true; balance: number | null }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
    };

export interface DiamondCharge {
  readonly amount: number;
  readonly consumed: boolean;
  readonly balance: number | null;
  charge(): Promise<ChargeResult>;
  refund(): Promise<{
    refunded: boolean;
    balance: number | null;
  }>;
}

export function createDiamondCharge(
  supabase: SupabaseServerClient,
  amount: number
): DiamondCharge {
  let consumed = false;
  let balance: number | null = null;

  return {
    amount,

    get consumed() {
      return consumed;
    },

    get balance() {
      return balance;
    },

    async charge(): Promise<ChargeResult> {
      const { data, error } = await supabase.rpc(
        "use_diamonds",
        { amount }
      );

      if (error) {
        console.error(
          "Erro ao consumir Diamantes:",
          error
        );

        const message =
          error.message?.toLowerCase() || "";

        if (message.includes("saldo insuficiente")) {
          return {
            ok: false,
            status: 402,
            error:
              "Você não possui Diamantes suficientes para esta geração.",
            code: "INSUFFICIENT_DIAMONDS",
          };
        }

        if (
          message.includes("não autenticado") ||
          message.includes("nao autenticado")
        ) {
          return {
            ok: false,
            status: 401,
            error: "Usuário não autenticado.",
            code: "UNAUTHORIZED",
          };
        }

        return {
          ok: false,
          status: 500,
          error:
            "Não foi possível verificar seus Diamantes.",
        };
      }

      consumed = true;
      balance = data?.balance ?? null;
      return { ok: true, balance };
    },

    async refund() {
      if (!consumed) {
        return { refunded: false, balance };
      }

      const { data, error } = await supabase.rpc(
        "refund_diamonds",
        { amount }
      );

      if (error) {
        console.error(
          "ERRO CRÍTICO: não foi possível estornar os Diamantes:",
          error
        );
        // Trava continua ligada: o catch de segurança pode
        // tentar de novo, sem risco de estorno duplicado.
        return { refunded: false, balance };
      }

      consumed = false;
      balance = data?.balance ?? balance;
      return { refunded: true, balance };
    },
  };
}
