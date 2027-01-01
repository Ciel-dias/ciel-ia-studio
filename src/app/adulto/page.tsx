"use client";

import { useRef, useState } from "react";

/*
 * Área +18 de TESTE (Venice) — acesso direto por /adulto.
 * Sem link na landing/dashboard. Backend exige login + ADMIN_EMAIL.
 * Não cobra Diamantes e não salva na galeria nesta v1.
 */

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

export default function AdultoPage() {
  const [imgPrompt, setImgPrompt] = useState("");
  const [vidPrompt, setVidPrompt] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const [vid, setVid] = useState<string | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [vidBusy, setVidBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  async function genImage() {
    if (!imgPrompt.trim()) return setMsg("Digite o prompt da imagem.");
    setImgBusy(true); setMsg("Gerando imagem +18 (teste)…");
    try {
      const r = await fetch("/api/venice-image", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: imgPrompt, aspectRatio: "9:16" }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error || "Falhou.");
      setImg(d.image);
      setMsg(`Imagem pronta · custo estimado US$ ${d.estimatedCostUsd}`);
    } catch (e: any) { setMsg(e.message); }
    finally { setImgBusy(false); }
  }

  async function genVideo() {
    if (!vidPrompt.trim()) return setMsg("Digite o prompt do vídeo.");
    setVidBusy(true); setVid(null); setMsg("Enviando vídeo +18 (teste)…");
    try {
      const r = await fetch("/api/venice-video", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: vidPrompt, duration: "5", aspectRatio: "9:16" }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error || "Falhou.");
      setMsg(`Vídeo gerando… custo estimado ${d.quotedUsd != null ? "US$ " + d.quotedUsd : "~US$ 0,15"}. Pode levar 1–5 min.`);
      const qs = new URLSearchParams({ queueId: d.queueId });
      if (d.downloadUrl) qs.set("downloadUrl", d.downloadUrl);
      timer.current = setInterval(async () => {
        const pr = await fetch(`/api/venice-video?${qs}`);
        const pd = await pr.json().catch(() => null);
        if (pd?.status === "COMPLETED" && pd.video) {
          if (timer.current) clearInterval(timer.current);
          setVid(pd.video); setVidBusy(false); setMsg("Vídeo pronto!");
        } else if (pd && pd.success === false) {
          if (timer.current) clearInterval(timer.current);
          setVidBusy(false); setMsg(pd.error || "Vídeo falhou.");
        }
      }, 8000);
    } catch (e: any) { setMsg(e.message); setVidBusy(false); }
  }

  return (
    <main style={{ minHeight: "100vh", padding: 20, color: "#fff", background: "radial-gradient(circle at top,#1b0533,#050510 60%)" }}>
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <h1 style={{ fontSize: 32 }}>🔞 Área +18 — teste</h1>
        <p style={{ opacity: .85 }}>
          Só administrador. Sem cobrança de Diamantes e sem salvar na galeria
          nesta fase. Conteúdo apenas com adultos fictícios, sem pessoas reais
          sem consentimento.
        </p>
        {msg && <p style={{ background: "rgba(255,255,255,.08)", padding: 12, borderRadius: 12 }}>{msg}</p>}
        <div style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))" }}>
          <section style={card}>
            <h2>Imagem +18</h2>
            <p style={{ opacity: .8 }}>Venice Lustify v8 · ~US$ 0,01 por imagem</p>
            <textarea style={input} value={imgPrompt} onChange={(e) => setImgPrompt(e.target.value)} placeholder="Descreva a imagem (adulta fictícia)…" />
            <button style={{ ...btn, marginTop: 12, opacity: imgBusy ? .6 : 1 }} disabled={imgBusy} onClick={genImage}>
              {imgBusy ? "Gerando…" : "Gerar imagem +18"}
            </button>
            {img && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="Resultado +18" style={{ width: "100%", borderRadius: 14, marginTop: 14 }} />
                <a href={img} download="ciel-adulto-imagem.webp" style={{ color: "#ff7ac2", display: "block", marginTop: 10 }}>Baixar imagem</a>
              </>
            )}
          </section>
          <section style={card}>
            <h2>Vídeo +18</h2>
            <p style={{ opacity: .8 }}>Venice MiniMax H3 Chili · 5s ≈ US$ 0,15</p>
            <textarea style={input} value={vidPrompt} onChange={(e) => setVidPrompt(e.target.value)} placeholder="Descreva o vídeo (adulta fictícia)…" />
            <button style={{ ...btn, marginTop: 12, opacity: vidBusy ? .6 : 1 }} disabled={vidBusy} onClick={genVideo}>
              {vidBusy ? "Gerando vídeo…" : "Gerar vídeo +18 (5s)"}
            </button>
            {vid && (
              <>
                <video src={vid} controls playsInline style={{ width: "100%", borderRadius: 14, marginTop: 14 }} />
                <a href={vid} download="ciel-adulto-video.mp4" style={{ color: "#ff7ac2", display: "block", marginTop: 10 }}>Baixar vídeo</a>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
