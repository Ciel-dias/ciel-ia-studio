"use client";

import { useRef, useState } from "react";

/*
 * Área +18 (Venice) — liberada para usuários logados
 * (decisão de Maciel em 2027-01-01).
 * Confirmação de maioridade obrigatória antes de gerar.
 * Imagem 8 Diamantes · Vídeo 5s 40 Diamantes.
 * Salva em Meus projetos. Sem link na landing/dashboard
 * por enquanto (exposição pública é decisão pendente).
 */

const IMAGE_COST = 8;
const VIDEO_COST = 40;

const card: React.CSSProperties = {
  background: "rgba(10,10,35,.85)",
  border: "1px solid rgba(255,0,128,.45)",
  borderRadius: 20,
  padding: 20,
  boxShadow: "0 0 24px rgba(255,0,128,.25)",
};
const btn: React.CSSProperties = {
  width: "100%",
  padding: "14px 16px",
  borderRadius: 14,
  border: "none",
  cursor: "pointer",
  fontWeight: 800,
  color: "#fff",
  background: "linear-gradient(90deg,#ff0080,#7b2fff)",
};
const input: React.CSSProperties = {
  width: "100%",
  minHeight: 90,
  borderRadius: 14,
  padding: 12,
  color: "#fff",
  background: "rgba(255,255,255,.06)",
  border: "1px solid rgba(255,255,255,.2)",
};


/* Foto de referência: reduz no navegador (máx. 1536px, JPEG)
 * para o envio caber no limite do servidor. */
async function fileToReference(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    throw new Error("Envie uma foto JPEG, PNG ou WebP.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("A foto deve ter no máximo 15 MB.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não consegui ler essa foto."));
      el.src = url;
    });
    const scale = Math.min(1, 1536 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ReferencePicker(props: {
  value: string | null;
  disabled: boolean;
  onChange: (v: string | null) => void;
  onError: (m: string) => void;
}) {
  return (
    <div style={{ marginTop: 12 }}>
      <label
        style={{
          display: "block",
          padding: "10px 12px",
          borderRadius: 12,
          border: "1px dashed rgba(255,122,194,.6)",
          color: "#ff7ac2",
          cursor: props.disabled ? "default" : "pointer",
          textAlign: "center",
          fontWeight: 700,
        }}
      >
        {props.value
          ? "Trocar foto de referência"
          : "📷 Usar uma foto de referência (opcional)"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={props.disabled}
          style={{ display: "none" }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              props.onChange(await fileToReference(file));
            } catch (err: any) {
              props.onError(err.message);
            }
          }}
        />
      </label>
      {props.value && (
        <div style={{ marginTop: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={props.value}
            alt="Foto de referência"
            style={{ width: "100%", borderRadius: 12, maxHeight: 260, objectFit: "cover" }}
          />
          <button
            type="button"
            disabled={props.disabled}
            onClick={() => props.onChange(null)}
            style={{
              marginTop: 8,
              background: "transparent",
              border: "1px solid rgba(255,255,255,.35)",
              color: "#fff",
              borderRadius: 10,
              padding: "8px 12px",
              cursor: "pointer",
            }}
          >
            Remover foto
          </button>
        </div>
      )}
      <p style={{ opacity: 0.75, fontSize: 13, marginTop: 8 }}>
        Só foto sua, de adulto fictício ou com consentimento da
        pessoa. Proibido menores e pessoas reais sem consentimento.
        A foto de referência não fica salva; só o resultado vai
        para Meus projetos.
      </p>
    </div>
  );
}

export default function AdultoPage() {
  const [adult, setAdult] = useState(false);
  const [imgPrompt, setImgPrompt] = useState("");
  const [vidPrompt, setVidPrompt] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const [vid, setVid] = useState<string | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [vidBusy, setVidBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [imgRef, setImgRef] = useState<string | null>(null);
  const [vidRef, setVidRef] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  function requireAdult() {
    if (!adult) {
      setMsg("Confirme que você tem 18 anos ou mais para gerar.");
      return false;
    }
    return true;
  }

  async function genImage() {
    if (!requireAdult()) return;
    if (!imgPrompt.trim()) return setMsg("Digite o prompt da imagem.");
    setImgBusy(true);
    setMsg(`Gerando imagem +18… (${IMAGE_COST} Diamantes)`);
    try {
      const r = await fetch("/api/venice-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imgPrompt,
          aspectRatio: "9:16",
          referenceImage: imgRef,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error || "Falhou.");
      setImg(d.image);
      setMsg(
        `Imagem pronta e salva em Meus projetos · ${d.diamondsCost} Diamantes` +
          (d.remainingDiamonds != null
            ? ` · saldo ${d.remainingDiamonds}`
            : "")
      );
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setImgBusy(false);
    }
  }

  async function genVideo() {
    if (!requireAdult()) return;
    if (!vidPrompt.trim()) return setMsg("Digite o prompt do vídeo.");
    setVidBusy(true);
    setVid(null);
    setMsg(`Enviando vídeo +18… (${VIDEO_COST} Diamantes)`);
    try {
      const r = await fetch("/api/venice-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: vidPrompt,
          duration: "5",
          aspectRatio: "9:16",
          referenceImage: vidRef,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error || "Falhou.");
      setMsg(
        `Vídeo gerando… ${d.diamondsCost} Diamantes. Pode levar 1–5 min. Ele salva em Meus projetos quando ficar pronto.`
      );
      const qs = new URLSearchParams({ queueId: d.queueId });
      timer.current = setInterval(async () => {
        const pr = await fetch(`/api/venice-video?${qs}`);
        const pd = await pr.json().catch(() => null);
        if (pd?.status === "COMPLETED" && pd.video) {
          if (timer.current) clearInterval(timer.current);
          setVid(pd.video);
          setVidBusy(false);
          setMsg("Vídeo pronto e salvo em Meus projetos!");
        } else if (pd && pd.success === false) {
          if (timer.current) clearInterval(timer.current);
          setVidBusy(false);
          setMsg(
            (pd.error || "Vídeo falhou.") +
              (pd.refunded
                ? ` ${pd.refundedDiamonds} Diamantes estornados.`
                : "")
          );
        }
      }, 8000);
    } catch (e: any) {
      setMsg(e.message);
      setVidBusy(false);
    }
  }

  const locked = !adult;

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: 20,
        color: "#fff",
        background:
          "radial-gradient(circle at top,#1b0533,#050510 60%)",
      }}
    >
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <h1 style={{ fontSize: 32 }}>🔞 Área +18</h1>
        <p style={{ opacity: 0.85 }}>
          Para usuários logados. Imagem por {IMAGE_COST} Diamantes e
          vídeo de 5s por {VIDEO_COST} Diamantes, salvos em Meus
          projetos. Conteúdo apenas com adultos fictícios: proibido
          menores ou quem pareça menor, e pessoas reais sem
          consentimento.
        </p>

        <label
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            background: "rgba(255,0,128,.12)",
            border: "1px solid rgba(255,0,128,.45)",
            borderRadius: 14,
            padding: 14,
            margin: "16px 0",
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            style={{ width: 22, height: 22, marginTop: 2 }}
          />
          <span>
            <strong>Tenho 18 anos ou mais</strong> e confirmo que vou
            gerar apenas conteúdo com adultos fictícios, sem menores e
            sem pessoas reais sem consentimento.
          </span>
        </label>

        {msg && (
          <p
            style={{
              background: "rgba(255,255,255,.08)",
              padding: 12,
              borderRadius: 12,
            }}
          >
            {msg}
          </p>
        )}

        <div
          style={{
            display: "grid",
            gap: 20,
            gridTemplateColumns:
              "repeat(auto-fit,minmax(280px,1fr))",
            opacity: locked ? 0.55 : 1,
          }}
        >
          <section style={card}>
            <h2>Imagem +18</h2>
            <p style={{ opacity: 0.8 }}>
              Venice Lustify v8 (com foto: edição) · custo: {IMAGE_COST} Diamantes ·
              salva em Meus projetos
            </p>
            <textarea
              style={input}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Descreva a imagem (adulta fictícia)…"
              disabled={locked}
            />
            <ReferencePicker
              value={imgRef}
              disabled={locked || imgBusy}
              onChange={setImgRef}
              onError={setMsg}
            />
            <button
              style={{
                ...btn,
                marginTop: 12,
                opacity: imgBusy || locked ? 0.6 : 1,
              }}
              disabled={imgBusy || locked}
              onClick={genImage}
            >
              {imgBusy
                ? "Gerando…"
                : `Gerar imagem +18 · ${IMAGE_COST} Diamantes`}
            </button>
            {img && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img}
                  alt="Resultado +18"
                  style={{
                    width: "100%",
                    borderRadius: 14,
                    marginTop: 14,
                  }}
                />
                <a
                  href={img}
                  download="ciel-adulto-imagem.png"
                  style={{
                    color: "#ff7ac2",
                    display: "block",
                    marginTop: 10,
                  }}
                >
                  Baixar imagem
                </a>
              </>
            )}
          </section>

          <section style={card}>
            <h2>Vídeo +18</h2>
            <p style={{ opacity: 0.8 }}>
              Venice MiniMax H3 Chili · 5s (com foto: anima a foto) · custo: {VIDEO_COST}{" "}
              Diamantes · salva em Meus projetos
            </p>
            <textarea
              style={input}
              value={vidPrompt}
              onChange={(e) => setVidPrompt(e.target.value)}
              placeholder="Descreva o vídeo (adulta fictícia)…"
              disabled={locked}
            />
            <ReferencePicker
              value={vidRef}
              disabled={locked || vidBusy}
              onChange={setVidRef}
              onError={setMsg}
            />
            <button
              style={{
                ...btn,
                marginTop: 12,
                opacity: vidBusy || locked ? 0.6 : 1,
              }}
              disabled={vidBusy || locked}
              onClick={genVideo}
            >
              {vidBusy
                ? "Gerando vídeo…"
                : `Gerar vídeo +18 (5s) · ${VIDEO_COST} Diamantes`}
            </button>
            {vid && (
              <>
                <video
                  src={vid}
                  controls
                  playsInline
                  style={{
                    width: "100%",
                    borderRadius: 14,
                    marginTop: 14,
                  }}
                />
                <a
                  href={vid}
                  download="ciel-adulto-video.mp4"
                  style={{
                    color: "#ff7ac2",
                    display: "block",
                    marginTop: 10,
                  }}
                >
                  Baixar vídeo
                </a>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
