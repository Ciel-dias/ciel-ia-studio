"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type FilterType = "Todos" | "Imagens" | "Vídeos" | "Prompts";

type Creation = {
  id: string;
  type: "prompt" | "image" | "video";
  title: string | null;
  prompt: string | null;
  content: string | null;
  storage_path: string | null;
  external_url: string | null;
  source_tool: string | null;
  status: "processing" | "ready" | "failed";
  provider_task_id: string | null;
  created_at: string;
  signedUrl?: string | null;
};

const TYPE_LABEL: Record<Creation["type"], string> = {
  image: "Imagens",
  video: "Vídeos",
  prompt: "Prompts",
};


const INSTRUCAO_INTERNA =
  "Crie um prompt profissional, detalhado e de alta qualidade";

/** Extrai a ideia real do usuário de um texto salvo antigo. */
function ideiaReal(texto: string | null): string | null {
  if (!texto) return null;
  const m = texto.match(
    /A ideia do usuário é:\s*([\s\S]*?)\s*Transforme essa ideia/
  );
  if (m?.[1]?.trim()) return m[1].trim();
  return texto.trim().startsWith(INSTRUCAO_INTERNA)
    ? null
    : texto;
}

/**
 * Título exibido no card. Cards antigos salvaram a instrução
 * interna como título; nesses casos mostra a ideia real (ou um
 * trecho do prompt gerado), sem alterar nem apagar o salvo.
 */
function tituloExibicao(criacao: Creation): string {
  const titulo = criacao.title?.trim();
  if (titulo && !titulo.startsWith(INSTRUCAO_INTERNA)) {
    return titulo;
  }
  const ideia = ideiaReal(criacao.prompt);
  const base = ideia || criacao.content?.trim() || "";
  if (!base) return TYPE_LABEL[criacao.type];
  const limpo = base.replace(/\s+/g, " ");
  return limpo.length > 60 ? `${limpo.slice(0, 60)}…` : limpo;
}

/** Prompt usado no Reutilizar: ideia real, sem instrução interna. */
function promptReutilizavel(criacao: Creation): string {
  return ideiaReal(criacao.prompt) ?? criacao.content ?? "";
}

export default function ProjetosPage() {
  const [filtro, setFiltro] =
    useState<FilterType>("Todos");
  const [criacoes, setCriacoes] = useState<Creation[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [logado, setLogado] = useState<boolean | null>(null);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);
  const [ampliada, setAmpliada] = useState<Creation | null>(null);

  const carregar = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setLogado(false);
      setCarregando(false);
      return;
    }
    setLogado(true);

    const { data, error } = await supabase
      .from("creations")
      .select(
        "id,type,title,prompt,content,storage_path,external_url,source_tool,status,provider_task_id,created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Erro ao carregar galeria:", error);
      setErro(
        "Não foi possível carregar suas criações agora."
      );
      setCarregando(false);
      return;
    }

    const lista = (data ?? []) as Creation[];

    // Vídeos ainda processando: pergunta o status para a Kling
    // (a rota guarda o arquivo na galeria quando fica pronto).
    const pendentes = lista.filter(
      (c) =>
        c.type === "video" &&
        c.status === "processing" &&
        c.provider_task_id
    );
    if (pendentes.length > 0) {
      await Promise.allSettled(
        pendentes.map((c) => {
          const rota =
            c.source_tool === "imagem-video"
              ? "/api/kling-image-to-video"
              : "/api/kling-text-to-video";
          return fetch(
            `${rota}?taskId=${encodeURIComponent(
              c.provider_task_id as string
            )}`
          );
        })
      );
      // Recarrega uma vez para pegar os que ficaram prontos.
      const { data: atualizada } = await supabase
        .from("creations")
        .select(
          "id,type,title,prompt,content,storage_path,external_url,source_tool,status,provider_task_id,created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (atualizada) {
        lista.splice(
          0,
          lista.length,
          ...(atualizada as Creation[])
        );
      }
    }

    // Links temporários e seguros para ver/baixar os arquivos.
    await Promise.all(
      lista.map(async (c) => {
        if (c.storage_path) {
          const { data: signed } = await supabase.storage
            .from("creations")
            .createSignedUrl(c.storage_path, 60 * 60);
          c.signedUrl = signed?.signedUrl ?? null;
        }
      })
    );

    setCriacoes(lista);
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Lightbox: fecha com Esc e trava a rolagem do fundo.
  useEffect(() => {
    if (!ampliada) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setAmpliada(null);
    }
    document.addEventListener("keydown", aoTeclar);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.body.style.overflow = overflowAnterior;
    };
  }, [ampliada]);

  const filtradas =
    filtro === "Todos"
      ? criacoes
      : criacoes.filter(
          (c) => TYPE_LABEL[c.type] === filtro
        );

  async function apagar(criacao: Creation) {
    if (
      !window.confirm(
        "Apagar esta criação da sua galeria?"
      )
    ) {
      return;
    }
    const supabase = createClient();
    if (criacao.storage_path) {
      await supabase.storage
        .from("creations")
        .remove([criacao.storage_path]);
    }
    const { error } = await supabase
      .from("creations")
      .delete()
      .eq("id", criacao.id);
    if (!error) {
      setCriacoes((atual) =>
        atual.filter((c) => c.id !== criacao.id)
      );
    }
  }

  async function copiar(texto: string, id: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      // clipboard indisponível: usuário pode selecionar o texto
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

        a {
          -webkit-tap-highlight-color: transparent;
        }

        button {
          font-family: inherit;
        }

        /* =========================
           PÁGINA
        ========================= */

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

        .back {
          color: #7bd8ff;

          text-decoration: none;

          font-size: 17px;

          font-weight: 700;

          transition:
            color 0.2s ease,
            text-shadow 0.2s ease,
            transform 0.2s ease;
        }

        .back:hover {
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
              calc(100% - 40px)
            );

          margin: 0 auto;

          padding:
            55px 0 70px;
        }

        .title-area {
          text-align: center;

          margin-bottom: 34px;
        }

        /* =========================
           TÍTULO MEUS PROJETOS
        ========================= */

        .title-area h1 {
          margin: 0;

          font-size:
            clamp(
              32px,
              5vw,
              52px
            );

          line-height: 1.12;

          text-transform: uppercase;

          background:
            linear-gradient(
              90deg,
              #ffffff 0%,
              #dff8ff 20%,
              #82dcff 45%,
              #24baff 65%,
              #dff8ff 85%,
              #ffffff 100%
            );

          background-size: 200% auto;

          -webkit-background-clip: text;
          background-clip: text;

          color: transparent;

          text-shadow:
            0 0 18px
            rgba(70, 200, 255, 0.35);

          animation:
            title-shine 4s linear infinite;
        }

        @keyframes title-shine {
          0% {
            background-position:
              200% center;
          }

          100% {
            background-position:
              -200% center;
          }
        }

        .title-area p {
          margin:
            15px auto 0;

          max-width: 650px;

          color: #b7c5d5;

          font-size: 17px;

          line-height: 1.5;
        }

        /* =========================
           BARRA DE FILTROS
        ========================= */

        .toolbar {
          display: flex;

          align-items: center;

          justify-content: space-between;

          gap: 20px;

          margin-bottom: 28px;

          padding:
            18px 20px;

          border-radius: 18px;

          background:
            rgba(
              4,
              15,
              29,
              0.65
            );

          border:
            1px solid
            rgba(94, 203, 255, 0.22);

          backdrop-filter: blur(10px);
        }

        .toolbar-title {
          color: #c7d5e3;

          font-size: 14px;

          font-weight: 700;
        }

        .filters {
          display: flex;

          flex-wrap: wrap;

          gap: 9px;
        }

        .filter {
          padding:
            9px 15px;

          border-radius: 11px;

          border:
            1px solid
            rgba(94, 203, 255, 0.28);

          background:
            rgba(
              5,
              20,
              36,
              0.8
            );

          color: #b9c8d7;

          cursor: pointer;

          font-size: 13px;

          font-weight: 700;

          transition:
            0.2s ease,
            box-shadow 0.2s ease;
        }

        .filter:hover {
          color: #ffffff;

          border-color:
            #58c9ff;
        }

        .filter.active {
          color: #04101b;

          background:
            linear-gradient(
              90deg,
              #5ed2ff,
              #75e0ff
            );

          border-color:
            #68d4ff;

          box-shadow:
            0 0 10px
            rgba(70, 199, 255, 0.55),
            0 0 20px
            rgba(43, 167, 255, 0.25);
        }

        /* =========================
           CARDS DOS PROJETOS
        ========================= */

        .projects-grid {
          display: grid;

          grid-template-columns:
            repeat(
              3,
              minmax(0, 1fr)
            );

          gap: 28px;
        }

        .project-card {
          min-height: 300px;

          padding: 28px;

          display: flex;

          flex-direction: column;

          justify-content: space-between;

          text-align: center;

          border-radius: 22px;

          background:
            linear-gradient(
              145deg,
              rgba(35, 47, 65, 0.95),
              rgba(14, 25, 40, 0.97)
            );

          border:
            2px solid
            #58c9ff;

          box-shadow:
            0 0 8px
            rgba(70, 199, 255, 0.8),
            0 0 22px
            rgba(43, 167, 255, 0.35),
            inset 0 0 22px
            rgba(56, 174, 255, 0.07);

          transition:
            transform 0.22s ease,
            box-shadow 0.22s ease,
            background 0.22s ease;
        }

        .project-card:hover {
          transform:
            translateY(-5px);

          background:
            linear-gradient(
              145deg,
              rgba(42, 65, 89, 0.98),
              rgba(15, 31, 50, 0.98)
            );

          box-shadow:
            0 0 12px
            rgba(85, 211, 255, 1),
            0 0 32px
            rgba(43, 167, 255, 0.7),
            inset 0 0 25px
            rgba(56, 174, 255, 0.12);
        }

        /* =========================
           EMOJIS
        ========================= */

        .project-icon {
          margin:
            0 auto 22px;

          display: flex;

          align-items: center;

          justify-content: center;

          font-size: 46px;

          filter:
            drop-shadow(
              0 0 10px
              rgba(75, 199, 255, 0.55)
            );
        }

        .project-card h2 {
          margin: 0;

          font-size: 21px;
        }

        .project-card p {
          margin:
            13px auto 0;

          max-width: 280px;

          color: #aebdcc;

          font-size: 14px;

          line-height: 1.55;
        }

        .project-type {
          display: inline-block;

          margin-top: 18px;

          padding:
            7px 12px;

          border-radius: 10px;

          color: #bfeaff;

          background:
            rgba(
              29,
              112,
              157,
              0.15
            );

          border:
            1px solid
            rgba(94, 203, 255, 0.2);

          font-size: 12px;

          font-weight: 700;
        }

        /* =========================
           SUAS CRIAÇÕES
        ========================= */

        .empty {
          margin-top: 30px;

          padding:
            55px 25px;

          text-align: center;

          border-radius: 22px;

          border:
            1px dashed
            rgba(104, 207, 255, 0.35);

          background:
            rgba(
              2,
              12,
              24,
              0.48
            );

          box-shadow:
            inset 0 0 25px
            rgba(43, 167, 255, 0.04);
        }

        .empty-icon {
          font-size: 55px;

          margin-bottom: 15px;

          filter:
            drop-shadow(
              0 0 12px
              rgba(75, 199, 255, 0.55)
            );
        }

        .empty h2 {
          margin: 0;

          font-size: 21px;
        }

        .empty p {
          margin:
            10px auto 0;

          max-width: 500px;

          color: #8798aa;

          line-height: 1.5;
        }

        .create-button {
          display: inline-block;

          margin-top: 22px;

          padding:
            13px 22px;

          border-radius: 13px;

          color: #04101b;

          background:
            linear-gradient(
              90deg,
              #5ed2ff,
              #75e0ff
            );

          text-decoration: none;

          font-size: 14px;

          font-weight: 800;

          box-shadow:
            0 0 10px
            rgba(70, 199, 255, 0.65),
            0 0 22px
            rgba(43, 167, 255, 0.3);

          transition:
            transform 0.2s ease,
            box-shadow 0.2s ease;
        }

        .create-button:hover {
          transform:
            translateY(-2px);

          box-shadow:
            0 0 14px
            rgba(85, 211, 255, 1),
            0 0 30px
            rgba(43, 167, 255, 0.5);
        }

        .creation-media {
          width: 100%;
          border-radius: 14px;
          margin-bottom: 14px;
          background: rgba(4, 12, 24, 0.6);
        }

        .creation-prompt {
          white-space: pre-wrap;
          word-break: break-word;
          max-height: 180px;
          overflow-y: auto;
          text-align: left;
        }

        .creation-date {
          color: #8997a9;
          font-size: 13px;
          margin-bottom: 12px;
        }

        .creation-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 14px;
        }

        .creation-actions a,
        .creation-actions button {
          padding: 8px 14px;
          border-radius: 999px;
          border: 1px solid rgba(100, 180, 255, 0.35);
          background: rgba(20, 119, 190, 0.18);
          color: #cfeaff;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
          cursor: pointer;
        }

        .creation-actions .danger {
          border-color: rgba(255, 120, 150, 0.45);
          background: rgba(190, 20, 60, 0.16);
          color: #ffd3de;
        }

        .creation-media-button {
          display: block;
          width: 100%;
          padding: 0;
          border: none;
          background: none;
          cursor: zoom-in;
        }

        .creation-media-button .creation-media {
          display: block;
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }

        .creation-media-button:hover .creation-media {
          box-shadow: 0 0 14px rgba(85, 211, 255, 0.55);
        }

        /* =========================
           LIGHTBOX (clique pra ampliar)
        ========================= */

        .lightbox {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: rgba(2, 8, 18, 0.92);
          backdrop-filter: blur(6px);
        }

        .lightbox-inner {
          position: relative;
          width: min(960px, 100%);
          max-height: 92vh;
          overflow-y: auto;
          padding: 18px;
          border-radius: 20px;
          border: 1px solid rgba(100, 180, 255, 0.35);
          background: linear-gradient(180deg, rgba(10, 28, 50, 0.98), rgba(4, 14, 28, 0.98));
          box-shadow: 0 0 24px rgba(43, 167, 255, 0.35);
          color: #eaf6ff;
        }

        .lightbox-media {
          display: block;
          width: 100%;
          max-height: 72vh;
          object-fit: contain;
          border-radius: 14px;
          background: rgba(4, 12, 24, 0.6);
        }

        .lightbox-close {
          position: absolute;
          top: 10px;
          right: 10px;
          z-index: 2;
          width: 40px;
          height: 40px;
          border-radius: 999px;
          border: 1px solid rgba(100, 180, 255, 0.45);
          background: rgba(6, 20, 38, 0.85);
          color: #cfeaff;
          font-size: 18px;
          font-weight: 800;
          cursor: pointer;
        }

        .lightbox-prompt {
          white-space: pre-wrap;
          word-break: break-word;
          max-height: 140px;
          overflow-y: auto;
          text-align: left;
          color: #c9d9ea;
          line-height: 1.5;
        }

        .lightbox-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 14px;
        }

        .lightbox-actions a,
        .lightbox-actions button {
          padding: 10px 18px;
          border-radius: 999px;
          border: 1px solid rgba(100, 180, 255, 0.35);
          background: rgba(20, 119, 190, 0.18);
          color: #cfeaff;
          font-size: 14px;
          font-weight: 700;
          text-decoration: none;
          cursor: pointer;
        }

        /* =========================
           RODAPÉ
        ========================= */

        .footer {
          border-top:
            1px solid
            rgba(100, 180, 255, 0.18);

          background:
            linear-gradient(
              180deg,
              rgba(4, 15, 29, 0.96),
              rgba(3, 11, 22, 1)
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

          color: #ffffff;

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

          color: #ffffff;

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
          color: #7bd8ff;
        }

        .footer-bottom {
          margin-top: 36px;

          padding-top: 22px;

          border-top:
            1px solid
            rgba(100, 180, 255, 0.16);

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

          .projects-grid {
            grid-template-columns:
              repeat(
                2,
                minmax(0, 1fr)
              );
          }

          .toolbar {
            align-items:
              flex-start;

            flex-direction:
              column;
          }
        }

        /* =========================
           CELULAR
        ========================= */

        @media (max-width: 650px) {
          .topbar {
            min-height: 68px;

            padding:
              0 16px;
          }

          .brand-name {
            font-size: 16px;
          }

          .brand-icon {
            font-size: 23px;
          }

          .back {
            font-size: 14px;
          }

          .content {
            width:
              min(
                calc(100% - 28px),
                430px
              );

            padding-top:
              38px;
          }

          .projects-grid {
            grid-template-columns:
              1fr;

            gap: 20px;
          }

          .project-card {
            min-height: 275px;
          }

          .toolbar {
            padding: 16px;
          }

          .footer {
            padding:
              42px 24px 22px;
          }

          .footer-columns {
            grid-template-columns:
              1fr;

            gap: 30px;
          }
        }

        /* =========================
           CELULARES PEQUENOS
        ========================= */

        @media (max-width: 430px) {
          .topbar {
            min-height: 68px;

            padding:
              0 12px;

            gap: 8px;
          }

          .brand {
            gap: 7px;
          }

          .brand-icon {
            font-size: 22px;
          }

          .brand-name {
            font-size: 14px;
          }

          .back {
            font-size: 12px;

            white-space: nowrap;
          }

          .content {
            width:
              min(
                calc(100% - 24px),
                430px
              );
          }

          .title-area h1 {
            font-size: 34px;
          }

          .title-area p {
            font-size: 16px;
          }

          .filters {
            width: 100%;
          }

          .filter {
            flex: 1;
          }

          .empty {
            padding:
              45px 18px;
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

          <a
            href="/dashboard"
            className="back"
          >
            ← Voltar ao Dashboard
          </a>

        </header>

        {/* =========================
            CONTEÚDO
        ========================= */}

        <section className="content">

          <div className="title-area">

            <h1>
              MEUS PROJETOS
            </h1>

            <p>
              Acesse, organize e acompanhe
              todas as suas criações feitas
              no CIEL IA STUDIO.
            </p>

          </div>

          {/* =========================
              FILTROS
          ========================= */}

          <div className="toolbar">

            <div className="toolbar-title">
              📁 Minhas criações
            </div>

            <div className="filters">

              {[
                "Todos",
                "Imagens",
                "Vídeos",
                "Prompts",
              ].map((item) => (

                <button
                  key={item}
                  type="button"
                  className={`filter ${
                    filtro === item
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setFiltro(
                      item as FilterType
                    )
                  }
                >
                  {item}
                </button>

              ))}

            </div>

          </div>

          {/* =========================
              GALERIA
          ========================= */}

          {carregando ? (
            <div className="empty">
              <div className="empty-icon">⏳</div>
              <h2>Carregando suas criações…</h2>
            </div>
          ) : logado === false ? (
            <div className="empty">
              <div className="empty-icon">🔐</div>
              <h2>Entre para ver seus projetos</h2>
              <p>
                Suas criações ficam salvas na sua
                conta. Faça login para acessá-las.
              </p>
              <a href="/login" className="create-button">
                Entrar
              </a>
            </div>
          ) : erro ? (
            <div className="empty">
              <div className="empty-icon">⚠️</div>
              <h2>Algo deu errado</h2>
              <p>{erro}</p>
              <button
                type="button"
                className="create-button"
                onClick={() => {
                  setCarregando(true);
                  setErro("");
                  carregar();
                }}
              >
                Tentar de novo
              </button>
            </div>
          ) : filtradas.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">🚀</div>
              <h2>
                {criacoes.length === 0
                  ? "Suas criações aparecerão aqui"
                  : "Nada nesta categoria ainda"}
              </h2>
              <p>
                Quando você gerar imagens, vídeos e
                prompts, eles serão salvos
                automaticamente nesta área.
              </p>
              <a
                href="/criar-prompts"
                className="create-button"
              >
                ✨ Começar uma criação
              </a>
            </div>
          ) : (
            <div className="projects-grid">
              {filtradas.map((criacao) => {
                const url =
                  criacao.signedUrl ??
                  criacao.external_url;
                const data = new Date(
                  criacao.created_at
                ).toLocaleDateString("pt-BR");
                return (
                  <article
                    key={criacao.id}
                    className="project-card"
                  >
                    <div>
                      {criacao.type === "image" &&
                      url ? (
                        <button
                          type="button"
                          className="creation-media-button"
                          onClick={() =>
                            setAmpliada(criacao)
                          }
                          aria-label="Ampliar imagem"
                          title="Clique para ampliar"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={tituloExibicao(criacao)}
                            className="creation-media"
                          />
                        </button>
                      ) : criacao.type === "video" &&
                        url &&
                        criacao.status === "ready" ? (
                        <video
                          src={url}
                          controls
                          playsInline
                          className="creation-media"
                        />
                      ) : (
                        <div className="project-icon">
                          {criacao.type === "image"
                            ? "🖼️"
                            : criacao.type === "video"
                              ? "🎬"
                              : "✨"}
                        </div>
                      )}

                      <h2>{tituloExibicao(criacao)}</h2>

                      <div className="creation-date">
                        {data}
                        {criacao.status ===
                        "processing"
                          ? " · ⏳ gerando…"
                          : criacao.status ===
                              "failed"
                            ? " · ❌ falhou"
                            : ""}
                      </div>

                      {criacao.type === "prompt" &&
                      criacao.content ? (
                        <p className="creation-prompt">
                          {criacao.content}
                        </p>
                      ) : criacao.prompt ? (
                        <p className="creation-prompt">
                          {ideiaReal(criacao.prompt) ??
                            criacao.prompt}
                        </p>
                      ) : null}

                      <span className="project-type">
                        {TYPE_LABEL[criacao.type]}
                      </span>

                      <div className="creation-actions">
                        {url &&
                        criacao.status === "ready" &&
                        criacao.type !== "prompt" ? (
                          <button
                            type="button"
                            onClick={() =>
                              setAmpliada(criacao)
                            }
                          >
                            🔍 Ampliar
                          </button>
                        ) : null}

                        {url &&
                        criacao.status === "ready" ? (
                          <a
                            href={url}
                            download
                            target="_blank"
                            rel="noreferrer"
                          >
                            ⬇️ Baixar
                          </a>
                        ) : null}

                        {criacao.prompt ? (
                          <button
                            type="button"
                            onClick={() =>
                              copiar(
                                criacao.content ??
                                  criacao.prompt ??
                                  "",
                                criacao.id
                              )
                            }
                          >
                            {copiado === criacao.id
                              ? "✅ Copiado!"
                              : "📋 Copiar prompt"}
                          </button>
                        ) : null}

                        {criacao.prompt ? (
                          <a
                            href={`/criar-prompts?prompt=${encodeURIComponent(
                              promptReutilizavel(criacao)
                            )}`}
                          >
                            ♻️ Reutilizar
                          </a>
                        ) : null}

                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            apagar(criacao)
                          }
                        >
                          🗑️ Apagar
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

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
                Crie. Transforme. Inove
                com IA.
              </p>

            </div>

            <div className="footer-columns">

              {/* PRODUTO */}

              <div className="footer-column">

                <h3>
                  Produto
                </h3>

                <a href="/criar-prompts">
                  Criar Prompts
                </a>

                <a href="/texto-imagem">
                  Texto → Imagem
                </a>

                <a href="/texto-video">
                  Texto → Vídeo
                </a>

                <a href="/imagem-imagem">
                  Imagem → Imagem
                </a>

                <a href="/imagem-video">
                  Imagem → Vídeo
                </a>

                <a href="/projetos">
                  Meus Projetos
                </a>

                <a href="/creditos">
                  💎 Diamantes
                </a>

              </div>

              {/* SUPORTE */}

              <div className="footer-column">

                <h3>
                  Suporte
                </h3>

                <a href="/ajuda">
                  Central de Ajuda
                </a>

                <a href="/contato">
                  Contato
                </a>

                <a href="/sobre">
                  Sobre o CIEL IA STUDIO
                </a>

              </div>

              {/* LEGAL */}

              <div className="footer-column">

                <h3>
                  Legal
                </h3>

                <a href="/termos">
                  Termos de Uso
                </a>

                <a href="/privacidade">
                  Política de Privacidade
                </a>

              </div>

            </div>

            <div className="footer-bottom">

              © 2026 CIEL IA STUDIO.
              Todos os direitos reservados.

            </div>

          </div>

        </footer>

        {ampliada ? (
          <div
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Visualização ampliada"
            onClick={() => setAmpliada(null)}
          >
            <div
              className="lightbox-inner"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="lightbox-close"
                onClick={() => setAmpliada(null)}
                aria-label="Fechar"
              >
                ✕
              </button>

              {ampliada.type === "video" ? (
                <video
                  src={
                    ampliada.signedUrl ??
                    ampliada.external_url ??
                    undefined
                  }
                  controls
                  autoPlay
                  playsInline
                  className="lightbox-media"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    ampliada.signedUrl ??
                    ampliada.external_url ??
                    undefined
                  }
                  alt={tituloExibicao(ampliada)}
                  className="lightbox-media"
                />
              )}

              {ampliada.prompt ? (
                <p className="lightbox-prompt">
                  {ideiaReal(ampliada.prompt) ??
                    ampliada.prompt}
                </p>
              ) : null}

              <div className="lightbox-actions">
                <a
                  href={
                    ampliada.signedUrl ??
                    ampliada.external_url ??
                    "#"
                  }
                  download
                  target="_blank"
                  rel="noreferrer"
                >
                  ⬇️ Baixar
                </a>
                {ampliada.prompt ? (
                  <button
                    type="button"
                    onClick={() =>
                      copiar(
                        ampliada.prompt ?? "",
                        ampliada.id
                      )
                    }
                  >
                    {copiado === ampliada.id
                      ? "✅ Copiado!"
                      : "📋 Copiar prompt"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setAmpliada(null)}
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        ) : null}

      </main>
    </>
  );
}
