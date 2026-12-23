import Link from "next/link";

const tools = [
  { icon: "✍️", title: "Criar prompts", text: "Transforme uma ideia simples em um prompt profissional, pronto para gerar imagem ou vídeo.", href: "/criar-prompts" },
  { icon: "🖼️", title: "Texto para imagem", text: "Descreva o que você imagina e gere imagens para posts, produtos e campanhas.", href: "/texto-imagem" },
  { icon: "🎨", title: "Imagem para imagem", text: "Envie uma foto e crie uma nova versão com outro estilo, cenário ou acabamento.", href: "/imagem-imagem" },
  { icon: "🎬", title: "Texto para vídeo", text: "Crie vídeos curtos a partir de uma descrição, sem câmera e sem editor.", href: "/texto-video" },
  { icon: "📱", title: "Imagem para vídeo", text: "Anime uma foto de produto ou retrato e transforme em vídeo para redes sociais.", href: "/imagem-video" },
  { icon: "🗂️", title: "Meus projetos", text: "Suas criações organizadas em um só lugar, para baixar e reutilizar quando quiser.", href: "/projetos" },
];

const plans = [
  { name: "Essencial", credits: "100 créditos", price: "R$ 9,90", text: "Ideal para começar suas criações." },
  { name: "Profissional", credits: "500 créditos", price: "R$ 44,90", text: "Para quem cria com frequência.", popular: true },
  { name: "Avançado", credits: "1.000 créditos", price: "R$ 79,90", text: "Mais liberdade para criar." },
  { name: "Premium", credits: "2.500 créditos", price: "R$ 179,90", text: "Para criadores que precisam de mais." },
];

const showcase = [
  { label: "Foto de produto", prompt: "“Tênis em fundo de estúdio, luz profissional, anúncio de loja”", className: "showcase-a" },
  { label: "Arte para promoção", prompt: "“Arte vibrante de promoção para hamburgueria, estilo moderno”", className: "showcase-b" },
  { label: "Vídeo para redes sociais", prompt: "“Café sendo servido em câmera lenta, clima aconchegante”", className: "showcase-c" },
];

export default function Home() {
  return (
    <main className="landing">
      <style>{`
        .landing{min-height:100vh;color:#fff;font-family:Arial,Helvetica,sans-serif;overflow-x:hidden;background:radial-gradient(circle at 75% 20%,rgba(20,119,190,.42),transparent 38%),radial-gradient(circle at 15% 65%,rgba(15,76,125,.32),transparent 40%),linear-gradient(135deg,#06101e 0%,#081a30 48%,#0b3556 100%)}
        .landing *{box-sizing:border-box}
        .wrap{width:min(1120px,100% - 2.5rem);margin:0 auto}
        .topbar{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:74px;padding:0 42px;margin:0 calc(50% - 50vw);background:rgba(4,12,24,.88);border-bottom:1px solid rgba(100,180,255,.18);backdrop-filter:blur(12px);position:sticky;top:0;z-index:10}
        .logo{font-weight:700;letter-spacing:.4px;font-size:20px;color:#fff;text-decoration:none;white-space:nowrap}
        .logo span{color:#8fdcff;text-shadow:0 0 12px rgba(75,199,255,.8)}
        .nav{display:flex;align-items:center;gap:1.4rem;flex-wrap:wrap}
        .nav a{color:#c7d3df;text-decoration:none;font-size:.95rem}
        .nav a:hover{color:#72d5ff;text-shadow:0 0 12px rgba(75,199,255,.8)}
        .btn{display:inline-block;padding:.85rem 1.5rem;border-radius:999px;font-weight:700;text-decoration:none;text-align:center;transition:transform .15s ease,opacity .15s ease}
        .btn:hover{transform:translateY(-1px);opacity:.95}
        .btn-primary{color:#04121f;background:linear-gradient(135deg,#8fdcff,#38b6f6);box-shadow:0 0 8px rgba(70,199,255,.45),0 0 24px rgba(43,167,255,.35)}
        .btn-ghost{color:#8fdcff;border:1px solid rgba(88,201,255,.55);background:rgba(14,25,40,.55);box-shadow:inset 0 0 18px rgba(56,174,255,.06)}
        .btn-small{padding:.6rem 1.15rem}
        .hero{text-align:center;padding:4.5rem 0 3rem}
        .badge{display:inline-block;padding:.4rem .95rem;border-radius:999px;border:1px solid rgba(88,201,255,.55);color:#8fdcff;font-size:.88rem;font-weight:700;background:rgba(14,25,40,.65);box-shadow:0 0 8px rgba(70,199,255,.25),0 0 22px rgba(43,167,255,.16)}
        .hero h1{margin:1.4rem auto 1rem;max-width:46rem;font-size:clamp(2.2rem,6vw,3.9rem);line-height:1.08}
        .hero h1 span{color:#72d5ff;text-shadow:0 0 14px rgba(75,199,255,.85),0 0 34px rgba(43,167,255,.45)}
        .lead{margin:0 auto;max-width:38rem;color:#c0cad6;font-size:1.13rem;line-height:1.65}
        .hero-actions{display:flex;gap:.9rem;justify-content:center;flex-wrap:wrap;margin-top:2.1rem}
        .hero-note{margin-top:1rem;color:#8997a9;font-size:.92rem}
        .showcase{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem;padding:1.5rem 0 4rem}
        .showcase-card{border-radius:1.25rem;padding:1.4rem;min-height:13rem;display:flex;flex-direction:column;justify-content:flex-end;border:1px solid rgba(143,220,255,.22)}
        .showcase-a{background:linear-gradient(150deg,#0b3556,#1477be 70%,#68d2ff);box-shadow:0 0 10px rgba(70,199,255,.4),0 0 30px rgba(43,167,255,.3)}
        .showcase-b{background:linear-gradient(150deg,#3b1155,#7c2d8e 60%,#e05a9a);box-shadow:0 0 10px rgba(224,90,154,.4),0 0 30px rgba(199,43,142,.3)}
        .showcase-c{background:linear-gradient(150deg,#123524,#1d7a52 65%,#7be0a3);box-shadow:0 0 10px rgba(123,224,163,.38),0 0 30px rgba(29,180,110,.28)}
        .showcase-card p{margin:.45rem 0 0;color:rgba(255,255,255,.88);line-height:1.5}
        section.block{padding:3.2rem 0}
        .block h2{text-align:center;margin:0 0 .7rem;font-size:clamp(1.7rem,4vw,2.4rem)}
        .sub{text-align:center;margin:0 auto 2.4rem;max-width:36rem;color:#aebaca;line-height:1.65}
        .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}
        .card{display:block;padding:1.9rem;border-radius:20px;background:linear-gradient(145deg,rgba(35,47,65,.96),rgba(14,25,40,.98));border:1px solid rgba(88,201,255,.42);box-shadow:0 0 8px rgba(70,199,255,.18),0 0 22px rgba(43,167,255,.12),inset 0 0 22px rgba(56,174,255,.04);color:#fff;text-decoration:none;transition:border-color .15s ease,transform .15s ease,box-shadow .15s ease}
        .card:hover{border-color:rgba(114,213,255,.85);transform:translateY(-2px);box-shadow:0 0 12px rgba(70,199,255,.35),0 0 34px rgba(43,167,255,.25)}
        .card .icon{font-size:1.8rem;filter:drop-shadow(0 0 10px rgba(75,199,255,.75))}
        .card h3{margin:.9rem 0 .5rem;font-size:1.12rem}
        .card p{margin:0;color:#b9c5d4;line-height:1.6}
        .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}
        .step{padding:1.9rem;border-radius:20px;text-align:center;background:linear-gradient(145deg,rgba(35,47,65,.96),rgba(14,25,40,.98));border:1px solid rgba(88,201,255,.42);box-shadow:0 0 8px rgba(70,199,255,.18),0 0 22px rgba(43,167,255,.12)}
        .num{width:2.6rem;height:2.6rem;margin:0 auto 1rem;display:grid;place-items:center;border-radius:50%;font-weight:800;color:#04121f;background:linear-gradient(135deg,#8fdcff,#38b6f6)}
        .step h3{margin:0 0 .5rem}
        .step p{margin:0;color:#b9c5d4;line-height:1.6}
        .plans{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem}
        .plan{position:relative;padding:1.7rem 1.4rem;border-radius:20px;background:linear-gradient(145deg,rgba(35,47,65,.96),rgba(14,25,40,.98));border:1px solid rgba(88,201,255,.42);box-shadow:0 0 8px rgba(70,199,255,.18),0 0 22px rgba(43,167,255,.12);text-align:center}
        .plan.popular{border-color:#72d5ff;box-shadow:0 0 12px rgba(70,199,255,.4),0 0 36px rgba(43,167,255,.3)}
        .tag{position:absolute;top:-.8rem;left:50%;transform:translateX(-50%);padding:.25rem .8rem;border-radius:999px;white-space:nowrap;background:#38b6f6;color:#04121f;font-size:.78rem;font-weight:800}
        .plan h3{margin:.2rem 0 .4rem}
        .credits{color:#8fdcff;font-weight:700}
        .price{font-size:2rem;font-weight:800;margin:.9rem 0 .4rem}
        .plan p{color:#aebaca;line-height:1.55;margin:0 0 1.3rem}
        .faq{max-width:46rem;margin:0 auto;display:grid;gap:.8rem}
        .faq details{padding:1.15rem 1.35rem;border-radius:20px;background:linear-gradient(145deg,rgba(35,47,65,.96),rgba(14,25,40,.98));border:1px solid rgba(88,201,255,.42);box-shadow:0 0 8px rgba(70,199,255,.14)}
        .faq summary{cursor:pointer;font-weight:700}
        .faq p{color:#b9c5d4;line-height:1.65;margin:.8rem 0 0}
        .cta{text-align:center;padding:3.4rem 1.5rem;margin:2rem 0 4rem;border-radius:20px;background:linear-gradient(145deg,rgba(20,60,105,.85),rgba(14,25,40,.95));border:1px solid rgba(88,201,255,.55);box-shadow:0 0 12px rgba(70,199,255,.3),0 0 40px rgba(43,167,255,.22)}
        .cta h2{margin:0 0 .7rem;font-size:clamp(1.7rem,4vw,2.4rem)}
        .cta p{color:#c7d3df;margin:0 auto 1.8rem;max-width:32rem;line-height:1.65}
        footer{border-top:1px solid rgba(143,220,255,.14);padding:2.2rem 0 2.6rem;color:#8997a9}
        .footer-grid{display:flex;justify-content:space-between;gap:1.5rem;flex-wrap:wrap}
        .footer-links{display:flex;gap:1.3rem;flex-wrap:wrap}
        .footer-links a{color:#aebaca;text-decoration:none}
        .footer-links a:hover{color:#fff}
        @media(max-width:860px){.grid,.steps,.showcase{grid-template-columns:1fr}.plans{grid-template-columns:1fr 1fr}.hide-mobile{display:none}.hero{padding-top:2.8rem}}
        @media(max-width:520px){.plans{grid-template-columns:1fr}.hero-actions .btn{width:100%}.topbar{padding:0 14px}.logo{font-size:14px}.btn{padding:.65rem .9rem;font-size:.88rem}}
      `}</style>

      <div className="wrap">
        <header className="topbar">
          <Link href="/" className="logo">✨ CIEL <span>IA</span> STUDIO</Link>
          <nav className="nav" aria-label="Navegação principal">
            <a href="#ferramentas" className="hide-mobile">Ferramentas</a>
            <a href="#como-funciona" className="hide-mobile">Como funciona</a>
            <a href="#planos" className="hide-mobile">Planos</a>
            <Link href="/login">Entrar</Link>
            <Link href="/cadastro" className="btn btn-primary btn-small">Criar conta grátis</Link>
          </nav>
        </header>

        <section className="hero">
          <div style={{fontSize:"54px",marginBottom:"14px",filter:"drop-shadow(0 0 14px rgba(75,199,255,.75))"}} aria-hidden="true">✨</div>
          <span className="badge">🎁 10 créditos grátis ao criar sua conta</span>
          <h1>Crie imagens e vídeos com <span>inteligência artificial</span> em minutos</h1>
          <p className="lead">
            Foto de produto, arte de promoção, vídeo para redes sociais e muito mais —
            sem câmera, sem editor e sem contratar designer. Você descreve, o Ciel cria.
          </p>
          <div className="hero-actions">
            <Link href="/cadastro" className="btn btn-primary">Começar grátis agora</Link>
            <a href="#ferramentas" className="btn btn-ghost">Ver as ferramentas</a>
          </div>
          <p className="hero-note">Sem cartão de crédito para testar.</p>
        </section>

        <section className="showcase" aria-label="Exemplos do que você pode criar">
          {showcase.map((item) => (
            <article key={item.label} className={`showcase-card ${item.className}`}>
              <strong>{item.label}</strong>
              <p>{item.prompt}</p>
            </article>
          ))}
        </section>

        <section className="block" id="ferramentas">
          <h2>Um estúdio completo em um só lugar</h2>
          <p className="sub">Todas as ferramentas que você precisa para criar conteúdo visual profissional, direto do celular ou do computador.</p>
          <div className="grid">
            {tools.map((tool) => (
              <Link key={tool.title} href={tool.href} className="card">
                <div className="icon" aria-hidden="true">{tool.icon}</div>
                <h3>{tool.title}</h3>
                <p>{tool.text}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="block" id="como-funciona">
          <h2>Como funciona</h2>
          <p className="sub">Do cadastro à primeira criação em menos de um minuto.</p>
          <div className="steps">
            <div className="step"><div className="num">1</div><h3>Crie sua conta</h3><p>Cadastre-se grátis e receba 10 créditos para testar as ferramentas.</p></div>
            <div className="step"><div className="num">2</div><h3>Descreva sua ideia</h3><p>Escreva o que você quer criar ou envie uma foto para transformar.</p></div>
            <div className="step"><div className="num">3</div><h3>Baixe e publique</h3><p>Receba sua imagem ou vídeo pronto para postar, vender e divulgar.</p></div>
          </div>
        </section>

        <section className="block" id="planos">
          <h2>Planos para cada ritmo de criação</h2>
          <p className="sub">Comece grátis e recarregue créditos quando precisar. Sem mensalidade obrigatória: você paga pelo que cria.</p>
          <div className="plans">
            {plans.map((plan) => (
              <article key={plan.name} className={`plan${plan.popular ? " popular" : ""}`}>
                {plan.popular ? <span className="tag">Mais popular</span> : null}
                <h3>{plan.name}</h3>
                <div className="credits">{plan.credits}</div>
                <div className="price">{plan.price}</div>
                <p>{plan.text}</p>
                <Link href="/cadastro" className={`btn ${plan.popular ? "btn-primary" : "btn-ghost"}`}>Começar grátis</Link>
              </article>
            ))}
          </div>
        </section>

        <section className="block" id="perguntas">
          <h2>Perguntas frequentes</h2>
          <p className="sub">Tudo o que você precisa saber antes de criar.</p>
          <div className="faq">
            <details>
              <summary>Preciso de cartão de crédito para testar?</summary>
              <p>Não. Ao criar sua conta você recebe 10 créditos grátis para conhecer as ferramentas. Só paga se quiser recarregar.</p>
            </details>
            <details>
              <summary>Como funcionam os créditos?</summary>
              <p>Cada criação consome créditos conforme o tipo: prompts e imagens consomem menos, vídeos consomem mais. Seu saldo fica visível na sua conta e você recarrega quando quiser, sem mensalidade.</p>
            </details>
            <details>
              <summary>Preciso saber design ou edição?</summary>
              <p>Não. Você descreve o que quer em português, do seu jeito, e a inteligência artificial gera o resultado. Se travar na ideia, a ferramenta de criar prompts monta a descrição profissional para você.</p>
            </details>
            <details>
              <summary>Posso usar no celular?</summary>
              <p>Sim. O Ciel IA Studio funciona direto no navegador do celular, tablet ou computador, sem instalar nada.</p>
            </details>
          </div>
        </section>

        <section className="cta">
          <h2>Sua próxima criação está a um clique</h2>
          <p>Crie sua conta grátis, receba 10 créditos e gere sua primeira imagem ou vídeo agora mesmo.</p>
          <Link href="/cadastro" className="btn btn-primary">Criar conta grátis</Link>
        </section>

        <footer>
          <div className="footer-grid">
            <div>
              <Link href="/" className="logo">✨ CIEL <span>IA</span> STUDIO</Link>
              <p>Plataforma de criação com inteligência artificial.</p>
            </div>
            <nav className="footer-links" aria-label="Links do rodapé">
              <Link href="/sobre">Sobre</Link>
              <Link href="/ajuda">Ajuda</Link>
              <Link href="/contato">Contato</Link>
              <Link href="/termos">Termos de uso</Link>
              <Link href="/privacidade">Privacidade</Link>
            </nav>
          </div>
        </footer>
      </div>
    </main>
  );
}

