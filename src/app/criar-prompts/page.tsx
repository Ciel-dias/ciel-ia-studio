"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import Diamond from "@/components/Diamond";

const PROMPT_COST = 1;

export default function CriarPrompts() {
  const [ideia, setIdeia] = useState("");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Reutilizar prompt vindo da galeria (Meus projetos)
  useEffect(() => {
    const reutilizar = new URLSearchParams(
      window.location.search
    ).get("prompt");
    if (reutilizar) {
      setIdeia(reutilizar);
    }
  }, []);

  const [balance, setBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] =
    useState(true);

  // =========================================================
  // BUSCAR SALDO REAL DO SUPABASE
  // =========================================================

  async function loadBalance() {
    try {
      setBalanceLoading(true);

      const response = await fetch("/api/credits", {
        method: "GET",
        cache: "no-store",
      });

      const data = await response.json();

      if (response.ok && data?.success) {
        setBalance(
          typeof data.balance === "number"
            ? data.balance
            : Number(data.balance)
        );
      }
    } catch (error) {
      console.error(
        "Erro ao carregar saldo:",
        error
      );
    } finally {
      setBalanceLoading(false);
    }
  }

  useEffect(() => {
    loadBalance();
  }, []);

  // =========================================================
  // GERAR PROMPT
  // =========================================================

  async function gerarPrompt() {
    if (!ideia.trim()) {
      alert(
        "Digite sua ideia antes de gerar o prompt."
      );
      return;
    }

    if (
      balance !== null &&
      balance < PROMPT_COST
    ) {
      alert(
        "Você não possui Diamantes suficientes para gerar este prompt."
      );
      return;
    }

    setLoading(true);
    setPrompt("");
    setError("");

    try {
      const response = await fetch("/api/openai", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          idea: ideia.trim(),
          prompt: `Crie um prompt profissional, detalhado e de alta qualidade para criação de conteúdo com inteligência artificial.

A ideia do usuário é:

${ideia}

Transforme essa ideia em um prompt completo, cinematográfico e bem estruturado.

Preserve exatamente a intenção do usuário.

Acrescente detalhes úteis de:
- cenário
- iluminação
- câmera
- composição
- enquadramento
- movimento
- estilo visual
- atmosfera
- qualidade

quando fizer sentido para a ideia.

O resultado deve ser um prompt pronto para ser usado em ferramentas de geração de imagem ou vídeo por inteligência artificial.

Não explique o que você fez. Entregue somente o prompt final.`,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (
          typeof data?.remainingDiamonds ===
          "number"
        ) {
          setBalance(
            data.remainingDiamonds
          );
        }

        throw new Error(
          data?.error ||
            "Não foi possível processar a solicitação com a OpenAI."
        );
      }

      const resultado =
        data?.response ||
        data?.result ||
        data?.message;

      if (!resultado) {
        throw new Error(
          "A inteligência artificial não retornou nenhum prompt."
        );
      }

      // =====================================================
      // O RESULTADO VOLTA PARA O MESMO CAMPO
      // =====================================================

      setIdeia(resultado);
      setPrompt(resultado);

      // =====================================================
      // ATUALIZAR SALDO REAL
      // =====================================================

      if (
        typeof data?.remainingDiamonds ===
        "number"
      ) {
        setBalance(
          data.remainingDiamonds
        );
      } else {
        await loadBalance();
      }
    } catch (error) {
      console.error(
        "Erro ao gerar prompt:",
        error
      );

      setError(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar o prompt."
      );

      // Atualiza o saldo caso a API
      // tenha realizado algum estorno.
      await loadBalance();
    } finally {
      setLoading(false);
    }
  }

  // =========================================================
  // COPIAR PROMPT
  // =========================================================

  async function copiarPrompt() {
    if (!ideia.trim()) return;

    try {
      await navigator.clipboard.writeText(
        ideia
      );

      alert("Prompt copiado!");
    } catch (error) {
      console.error(
        "Erro ao copiar prompt:",
        error
      );

      alert(
        "Não foi possível copiar o prompt."
      );
    }
  }

  return (
    <>
      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        html,
        body {
          margin: 0;
          padding: 0;
          background: #06101e;
        }

        body {
          font-family:
            Arial,
            Helvetica,
            sans-serif;
        }

        a,
        button,
        textarea {
          -webkit-tap-highlight-color: transparent;
        }

        .page {
          min-height: 100vh;

          color: #ffffff;

          background:
            radial-gradient(
              circle at 75% 20%,
              rgba(20, 119, 190, 0.42),
              transparent 38%
            ),
            radial-gradient(
              circle at 15% 65%,
              rgba(15, 76, 125, 0.32),
              transparent 40%
            ),
            linear-gradient(
              135deg,
              #06101e 0%,
              #081a30 48%,
              #0b3556 100%
            );

          overflow-x: hidden;
        }

        /* =========================
           CABEÇALHO
        ========================= */

        .topbar {
          width: 100%;

          min-height: 74px;

          display: flex;

          align-items: center;

          justify-content: space-between;

          padding: 0 42px;

          background:
            rgba(4, 12, 24, 0.92);

          border-bottom:
            1px solid
            rgba(100, 180, 255, 0.18);

          backdrop-filter: blur(12px);
        }

        .brand {
          display: flex;

          align-items: center;

          gap: 10px;

          white-space: nowrap;
        }

        .brand-icon {
          font-size: 28px;

          filter:
            drop-shadow(
              0 0 10px
              rgba(75, 199, 255, 0.8)
            );
        }

        .brand-name {
          font-size: 20px;

          font-weight: 800;

          letter-spacing: 0.5px;
        }

        .back-link {
          color: #7bd8ff;

          text-decoration: none;

          font-size: 17px;

          font-weight: 700;

          transition:
            color 0.2s ease,
            text-shadow 0.2s ease,
            transform 0.2s ease;
        }

        .back-link:hover {
          color: #b4ecff;

          text-shadow:
            0 0 12px
            rgba(75, 199, 255, 0.8);

          transform:
            translateX(-2px);
        }

        /* =========================
           CONTEÚDO
        ========================= */

        .content {
          width:
            min(
              1180px,
              calc(100% - 48px)
            );

          margin: 0 auto;

          padding:
            58px 0 76px;
        }

        .title-area {
          text-align: center;

          margin-bottom: 38px;
        }

        .title-area h1 {
          margin: 0;

          font-size:
            clamp(
              34px,
              5vw,
              56px
            );

          line-height: 1.12;

          font-weight: 700;

          letter-spacing: 0.5px;

          text-transform: uppercase;
        }

        .title-area p {
          margin:
            20px auto 0;

          max-width: 650px;

          color: #b9c5d4;

          font-size:
            clamp(
              17px,
              2vw,
              21px
            );

          line-height: 1.5;
        }

        /* =========================
           CARD PRINCIPAL
        ========================= */

        .workspace {
          width: 100%;

          display: flex;

          justify-content: center;
        }

        .panel {
          width:
            min(
              760px,
              100%
            );

          border-radius: 22px;

          padding: 32px;

          background:
            linear-gradient(
              145deg,
              rgba(35, 47, 65, 0.95),
              rgba(14, 25, 40, 0.97)
            );

          border:
            2px solid #58c9ff;

          box-shadow:
            0 0 8px
            rgba(70, 199, 255, 0.9),
            0 0 22px
            rgba(43, 167, 255, 0.48),
            inset 0 0 22px
            rgba(56, 174, 255, 0.08);

          transition:
            box-shadow 0.22s ease,
            transform 0.22s ease;
        }

        .panel:hover {
          box-shadow:
            0 0 12px
            rgba(85, 211, 255, 1),
            0 0 32px
            rgba(43, 167, 255, 0.7),
            inset 0 0 25px
            rgba(56, 174, 255, 0.12);
        }

        .panel-header {
          text-align: center;

          margin-bottom: 28px;
        }

        .panel-icon {
          font-size: 50px;

          line-height: 1;

          margin-bottom: 15px;
        }

        .panel h2 {
          margin: 0;

          font-size: 25px;

          font-weight: 700;
        }

        .panel-subtitle {
          margin:
            10px auto 0;

          max-width: 520px;

          color: #aebdcc;

          font-size: 15px;

          line-height: 1.5;
        }

        /* =========================
           CAMPO
        ========================= */

        .label {
          display: block;

          margin:
            0 0 10px;

          color: #c7d3df;

          font-size: 14px;

          font-weight: 700;
        }

        .prompt-input {
          width: 100%;

          min-height: 190px;

          resize: vertical;

          padding: 17px;

          border:
            1px solid
            rgba(94, 203, 255, 0.45);

          border-radius: 14px;

          outline: none;

          background:
            rgba(3, 13, 25, 0.8);

          color: #ffffff;

          font-family:
            Arial,
            Helvetica,
            sans-serif;

          font-size: 15px;

          line-height: 1.55;

          transition:
            border-color 0.2s ease,
            box-shadow 0.2s ease;
        }

        .prompt-input::placeholder {
          color: #718195;
        }

        .prompt-input:focus {
          border-color: #63d3ff;

          box-shadow:
            0 0 15px
            rgba(
              70,
              199,
              255,
              0.25
            );
        }

        /* =========================
           SALDO
        ========================= */

        .credits {
          margin-top: 20px;

          padding:
            13px 15px;

          border-radius: 12px;

          background:
            rgba(
              29,
              112,
              157,
              0.16
            );

          border:
            1px solid
            rgba(
              94,
              203,
              255,
              0.25
            );

          color: #bfeaff;

          font-size: 14px;

          display: flex;

          align-items: center;

          gap: 9px;
        }

        .credits-diamond {
          display: inline-flex;

          align-items: center;

          justify-content: center;

          flex-shrink: 0;
        }

        .credits strong {
          color: #ffffff;
        }

        /* =========================
           CUSTO
        ========================= */

        .cost {
          display: flex;

          align-items: center;

          justify-content: center;

          gap: 8px;

          margin-top: 20px;

          min-height: 44px;

          color: #aebdcc;

          font-size: 14px;

          font-weight: 700;

          text-align: center;
        }

        .cost-diamond {
          width: 25px;

          height: 25px;

          display: flex;

          align-items: center;

          justify-content: center;

          filter:
            drop-shadow(
              0 0 6px
              rgba(
                75,
                210,
                255,
                0.8
              )
            )
            drop-shadow(
              0 0 12px
              rgba(
                45,
                180,
                255,
                0.35
              )
            );
        }

        .cost-number {
          color: #66d5ff;

          font-weight: 900;
        }

        /* =========================
           BOTÃO
        ========================= */

        .generate {
          width: 100%;

          margin-top: 12px;

          padding: 16px;

          border: none;

          border-radius: 14px;

          cursor: pointer;

          color: #04101b;

          background:
            linear-gradient(
              90deg,
              #5ed2ff,
              #75e0ff
            );

          font-size: 16px;

          font-weight: 800;

          box-shadow:
            0 0 10px
            rgba(
              70,
              199,
              255,
              0.7
            ),
            0 0 24px
            rgba(
              43,
              167,
              255,
              0.35
            );

          transition:
            transform 0.2s ease,
            box-shadow 0.2s ease;
        }

        .generate:hover {
          transform:
            translateY(-2px);

          box-shadow:
            0 0 14px
            rgba(
              85,
              211,
              255,
              1
            ),
            0 0 32px
            rgba(
              43,
              167,
              255,
              0.55
            );
        }

        .generate:active {
          transform:
            scale(0.98);
        }

        .generate:disabled {
          cursor: wait;

          opacity: 0.65;

          transform: none;
        }

        /* =========================
           BOTÃO COPIAR
        ========================= */

        .copy {
          width: 100%;

          margin-top: 14px;

          padding: 13px;

          border:
            1px solid
            rgba(
              94,
              203,
              255,
              0.45
            );

          border-radius: 12px;

          cursor: pointer;

          color: #ffffff;

          background:
            rgba(
              29,
              112,
              157,
              0.2
            );

          font-size: 14px;

          font-weight: 700;

          transition:
            background 0.2s ease,
            box-shadow 0.2s ease;
        }

        .copy:hover {
          background:
            rgba(
              29,
              130,
              180,
              0.35
            );

          box-shadow:
            0 0 15px
            rgba(
              70,
              199,
              255,
              0.25
            );
        }

        /* =========================
           ERRO
        ========================= */

        .error-box {
          margin-top: 18px;

          padding:
            14px 16px;

          border-radius: 12px;

          background:
            rgba(
              220,
              70,
              70,
              0.12
            );

          border:
            1px solid
            rgba(
              255,
              100,
              100,
              0.35
            );

          color: #ffb5b5;

          font-size: 14px;

          line-height: 1.5;

          word-break: break-word;
        }

        /* =========================
           RODAPÉ
        ========================= */

        .footer {
          border-top:
            1px solid
            rgba(
              100,
              180,
              255,
              0.18
            );

          background:
            linear-gradient(
              180deg,
              rgba(
                4,
                15,
                29,
                0.96
              ),
              rgba(
                3,
                11,
                22,
                1
              )
            );

          padding:
            52px 42px 24px;
        }

        .footer-inner {
          width:
            min(
              1180px,
              100%
            );

          margin: 0 auto;
        }

        .footer-brand {
          margin-bottom: 42px;
        }

        .footer-brand h2 {
          margin:
            0 0 8px;

          font-size: 24px;
        }

        .footer-brand p {
          margin: 0;

          color: #9eacbd;

          font-size: 15px;
        }

        .footer-columns {
          display: grid;

          grid-template-columns:
            repeat(
              3,
              1fr
            );

          gap: 50px;
        }

        .footer-column h3 {
          margin:
            0 0 18px;

          font-size: 16px;
        }

        .footer-column a {
          display: block;

          width: fit-content;

          margin-bottom: 12px;

          color: #aebaca;

          text-decoration: none;

          font-size: 14px;

          transition:
            color 0.2s ease;
        }

        .footer-column a:hover {
          color: #68d2ff;
        }

        .footer-diamond-link {
          display: flex !important;

          align-items: center;

          gap: 5px;
        }

        .footer-bottom {
          margin-top: 36px;

          padding-top: 22px;

          border-top:
            1px solid
            rgba(
              100,
              180,
              255,
              0.16
            );

          text-align: center;

          color: #8997a9;

          font-size: 13px;
        }

        /* =========================
           TABLET
        ========================= */

        @media (max-width: 900px) {
          .topbar {
            padding:
              0 24px;
          }

          .content {
            width:
              min(
                760px,
                calc(100% - 40px)
              );
          }
        }

        /* =========================
           CELULAR
        ========================= */

        @media (max-width: 650px) {
          .topbar {
            min-height: 68px;

            padding:
              14px 16px;

            flex-wrap: wrap;

            justify-content: center;
          }

          .brand {
            width: 100%;

            justify-content: center;
          }

          .brand-name {
            font-size: 16px;
          }

          .brand-icon {
            font-size: 23px;
          }

          .back-link {
            font-size: 13px;
          }

          .content {
            width:
              min(
                100% - 32px,
                430px
              );

            padding:
              42px 0 55px;
          }

          .title-area {
            margin-bottom: 30px;
          }

          .title-area h1 {
            font-size: 34px;
          }

          .title-area p {
            font-size: 16px;
          }

          .panel {
            padding: 23px;

            border-radius: 19px;
          }

          .panel-icon {
            font-size: 44px;
          }

          .panel h2 {
            font-size: 22px;
          }

          .prompt-input {
            min-height: 180px;
          }

          .footer {
            padding:
              42px 24px 22px;
          }

          .footer-columns {
            grid-template-columns: 1fr;

            gap: 30px;
          }
        }

        @media (max-width: 480px) {
          .topbar {
            min-height: 68px;

            padding: 0 15px;

            flex-wrap: nowrap;

            justify-content: space-between;
          }

          .brand {
            width: auto;

            justify-content: flex-start;
          }

          .brand-icon {
            font-size: 23px;
          }

          .brand-name {
            font-size: 15px;
          }

          .back-link {
            font-size: 13px;

            white-space: nowrap;
          }
        }
      `}</style>

      <main className="page">

        {/* =========================
            CABEÇALHO
        ========================= */}

        <header className="topbar">

          <div className="brand">

            <span className="brand-icon">
              ✨
            </span>

            <span className="brand-name">
              CIEL IA STUDIO
            </span>

          </div>

          <Link
            href="/dashboard"
            className="back-link"
          >
            ← Voltar ao Dashboard
          </Link>

        </header>

        {/* =========================
            CONTEÚDO
        ========================= */}

        <section className="content">

          <div className="title-area">

            <h1>
              CRIAR PROMPTS
            </h1>

            <p>
              Transforme suas ideias em prompts
              profissionais usando inteligência artificial.
            </p>

          </div>

          <div className="workspace">

            <section className="panel">

              <div className="panel-header">

                <div className="panel-icon">
                  ✨
                </div>

                <h2>
                  Criador de Prompts
                </h2>

                <p className="panel-subtitle">
                  Descreva sua ideia e deixe a IA
                  transformar sua inspiração em um
                  prompt profissional.
                </p>

              </div>

              <label className="label">
                Descreva sua ideia
              </label>

              {/* =========================
                  CAMPO DA IDEIA / RESULTADO
              ========================= */}

              <textarea
                className="prompt-input"
                value={ideia}
                onChange={(e) => {
                  setIdeia(
                    e.target.value
                  );

                  setPrompt("");
                }}
                placeholder="Exemplo: Uma mulher caminhando em uma cidade futurista ao pôr do sol, com aparência cinematográfica..."
              />

              {/* =========================
                  SALDO REAL
              ========================= */}

              <div className="credits">

                <span className="credits-diamond">
                  <Diamond size={25} />
                </span>

                <span>
                  Saldo disponível:{" "}

                  <strong>
                    {balanceLoading
                      ? "..."
                      : balance ?? 0}
                  </strong>{" "}

                  Diamantes
                </span>

              </div>

              {/* =========================
                  CUSTO
              ========================= */}

              <div className="cost">

                <span>
                  Custo para gerar:
                </span>

                <span className="cost-diamond">
                  <Diamond size={25} />
                </span>

                <span className="cost-number">
                  {PROMPT_COST} Diamante
                </span>

              </div>

              {/* =========================
                  BOTÃO GERAR
              ========================= */}

              <button
                className="generate"
                onClick={gerarPrompt}
                disabled={
                  loading ||
                  balance === null ||
                  balance < PROMPT_COST
                }
              >
                {loading
                  ? "🤖 Criando seu prompt..."
                  : "✨ Gerar Prompt"}
              </button>

              {/* =========================
                  COPIAR PROMPT
              ========================= */}

              {prompt && !loading && (
                <button
                  className="copy"
                  onClick={copiarPrompt}
                >
                  📋 Copiar Prompt
                </button>
              )}

              {/* =========================
                  ERRO
              ========================= */}

              {error && (
                <div className="error-box">
                  ⚠️ {error}
                </div>
              )}

            </section>

          </div>

        </section>

        {/* =========================
            RODAPÉ
        ========================= */}

        <footer className="footer">

          <div className="footer-inner">

            <div className="footer-brand">

              <h2>
                CIEL IA STUDIO
              </h2>

              <p>
                Crie. Transforme. Inove com IA.
              </p>

            </div>

            <div className="footer-columns">

              <div className="footer-column">

                <h3>
                  Produto
                </h3>

                <Link href="/criar-prompts">
                  Criar Prompts
                </Link>

                <Link href="/texto-imagem">
                  Texto → Imagem
                </Link>

                <Link href="/texto-video">
                  Texto → Vídeo
                </Link>

                <Link href="/imagem-imagem">
                  Imagem → Imagem
                </Link>

                <Link href="/imagem-video">
                  Imagem → Vídeo
                </Link>

                <Link href="/projetos">
                  Meus Projetos
                </Link>

                <Link
                  href="/creditos"
                  className="footer-diamond-link"
                >
                  <span>💎</span>
                  <span>Diamantes</span>
                </Link>

              </div>

              <div className="footer-column">

                <h3>
                  Suporte
                </h3>

                <Link href="/ajuda">
                  Central de Ajuda
                </Link>

                <Link href="/contato">
                  Contato
                </Link>

                <Link href="/sobre">
                  Sobre o CIEL IA STUDIO
                </Link>

              </div>

              <div className="footer-column">

                <h3>
                  Legal
                </h3>

                <Link href="/termos">
                  Termos de Uso
                </Link>

                <Link href="/privacidade">
                  Política de Privacidade
                </Link>

              </div>

            </div>

            <div className="footer-bottom">
              © 2026 CIEL IA STUDIO.
              Todos os direitos reservados.
            </div>

          </div>

        </footer>

      </main>
    </>
  );
}
