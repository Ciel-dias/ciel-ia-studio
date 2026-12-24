"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";


// Traduz as mensagens de erro do Supabase (em inglês) para português
function traduzirErro(mensagem: string): string {
  const m = mensagem.toLowerCase();

  if (m.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos. Confira os dados e tente novamente.";
  }
  if (m.includes("email not confirmed")) {
    return "Seu e-mail ainda não foi confirmado. Abra a caixa de entrada e clique no link de confirmação que enviamos.";
  }
  if (m.includes("already registered") || m.includes("already been registered")) {
    return "Já existe uma conta com este e-mail. Faça login ou use outro e-mail.";
  }
  if (m.includes("password should be at least") || m.includes("password is too short")) {
    return "A senha precisa ter pelo menos 6 caracteres.";
  }
  if (m.includes("unable to validate email") || m.includes("invalid email")) {
    return "Este e-mail parece inválido. Confira e tente novamente.";
  }
  if (m.includes("rate limit") || m.includes("too many")) {
    return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
  }
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) {
    return "O cadastro está temporariamente indisponível. Tente novamente mais tarde.";
  }
  if (m.includes("failed to fetch") || m.includes("network")) {
    return "Falha de conexão. Verifique sua internet e tente novamente.";
  }
  if (m.includes("user not found")) {
    return "Não encontramos uma conta com este e-mail.";
  }
  return "Algo deu errado. Tente novamente em alguns instantes.";
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();

    const supabase = createClient();

    setLoading(true);
    setError("");
    setMessage("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(traduzirErro(error.message));
      setLoading(false);
      return;
    }

    window.location.href = "/dashboard";
  }

  async function handleForgotPassword() {
    setError("");
    setMessage("");

    if (!email.trim()) {
      setError(
        "Digite seu e-mail no campo acima e toque em \u201CEsqueci minha senha\u201D de novo."
      );
      return;
    }

    setSendingReset(true);

    const supabase = createClient();

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/redefinir-senha",
    });

    setSendingReset(false);

    if (error) {
      setError(traduzirErro(error.message));
      return;
    }

    setMessage(
      "Se existir uma conta com este e-mail, enviamos um link para você criar uma nova senha. Verifique sua caixa de entrada e o spam."
    );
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
          background: #07111f;
        }

        body {
          font-family: Arial, Helvetica, sans-serif;
        }

        a,
        button,
        input {
          -webkit-tap-highlight-color: transparent;
        }

        .login-page {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 30px 20px;
          color: #ffffff;
          background:
            radial-gradient(
              circle at 80% 15%,
              rgba(20, 119, 190, 0.42),
              transparent 38%
            ),
            radial-gradient(
              circle at 15% 75%,
              rgba(15, 76, 125, 0.3),
              transparent 40%
            ),
            linear-gradient(
              135deg,
              #06101e 0%,
              #081a30 48%,
              #0b3556 100%
            );
          overflow: hidden;
        }

        .login-container {
          width: 100%;
          max-width: 450px;
        }

        /* LOGO */

        .brand {
          text-align: center;
          margin-bottom: 28px;
        }

        .brand-icon {
          display: block;
          font-size: 48px;
          line-height: 1;
          margin-bottom: 12px;
          filter: drop-shadow(
            0 0 12px rgba(82, 205, 255, 0.75)
          );
        }

        .brand-name {
          margin: 0;
          font-size: 27px;
          font-weight: 800;
          letter-spacing: 0.8px;
        }

        .brand-subtitle {
          margin: 8px 0 0;
          color: #9eb2c6;
          font-size: 14px;
        }

        /* CARD */

        .login-card {
          width: 100%;
          padding: 34px;
          border-radius: 24px;
          background:
            linear-gradient(
              145deg,
              rgba(35, 47, 65, 0.96),
              rgba(14, 25, 40, 0.98)
            );
          border: 2px solid #58c9ff;
          box-shadow:
            0 0 9px rgba(70, 199, 255, 0.85),
            0 0 28px rgba(43, 167, 255, 0.4),
            inset 0 0 25px rgba(56, 174, 255, 0.07);
        }

        .card-header {
          text-align: center;
          margin-bottom: 30px;
        }

        .card-header h1 {
          margin: 0;
          font-size: 28px;
          font-weight: 700;
        }

        .card-header p {
          margin: 10px 0 0;
          color: #aebdcd;
          font-size: 15px;
          line-height: 1.5;
        }

        /* FORM */

        .form-group {
          margin-bottom: 20px;
        }

        .form-label {
          display: block;
          margin-bottom: 9px;
          color: #d3deea;
          font-size: 14px;
          font-weight: 700;
        }

        .input {
          width: 100%;
          height: 50px;
          padding: 0 15px;
          border-radius: 12px;
          border: 1px solid rgba(94, 203, 255, 0.4);
          outline: none;
          background: rgba(3, 13, 25, 0.82);
          color: #ffffff;
          font-size: 15px;
          transition:
            border-color 0.2s ease,
            box-shadow 0.2s ease,
            background 0.2s ease;
        }

        .input::placeholder {
          color: #64788d;
        }

        .input:focus {
          border-color: #63d3ff;
          background: rgba(3, 13, 25, 0.95);
          box-shadow:
            0 0 10px rgba(70, 199, 255, 0.22),
            inset 0 0 10px rgba(56, 174, 255, 0.05);
        }


        /* OLHO DE MOSTRAR SENHA */

        .password-field {
          position: relative;
        }

        .password-field .input {
          padding-right: 48px;
        }

        .eye-button {
          position: absolute;
          top: 50%;
          right: 8px;
          transform: translateY(-50%);
          width: 38px;
          height: 38px;
          border: none;
          border-radius: 10px;
          background: transparent;
          color: #8fdcff;
          font-size: 18px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .eye-button:hover {
          text-shadow: 0 0 10px rgba(75, 199, 255, 0.8);
        }

        /* ESQUECI MINHA SENHA */

        .forgot {
          margin: -8px 0 20px;
          text-align: right;
        }

        .forgot button {
          border: none;
          background: transparent;
          color: #68d2ff;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          padding: 4px 0;
        }

        .forgot button:hover {
          color: #9be4ff;
          text-shadow: 0 0 10px rgba(75, 199, 255, 0.8);
        }

        .forgot button:disabled {
          opacity: 0.6;
          cursor: wait;
        }

        /* SUCESSO */

        .success {
          margin: 0 0 18px;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid rgba(74, 222, 128, 0.4);
          background: rgba(20, 83, 45, 0.25);
          color: #86efac;
          font-size: 13px;
          line-height: 1.4;
        }

        /* ERROR */

        .error {
          margin: 0 0 18px;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid rgba(248, 113, 113, 0.35);
          background: rgba(127, 29, 29, 0.18);
          color: #ff9b9b;
          font-size: 13px;
          line-height: 1.4;
        }

        /* BOTÃO */

        .login-button {
          width: 100%;
          height: 52px;
          margin-top: 3px;
          border: none;
          border-radius: 13px;
          cursor: pointer;
          color: #04101b;
          background: linear-gradient(
            90deg,
            #5ed2ff,
            #75e0ff
          );
          font-size: 16px;
          font-weight: 800;
          box-shadow:
            0 0 10px rgba(70, 199, 255, 0.7),
            0 0 25px rgba(43, 167, 255, 0.35);
          transition:
            transform 0.2s ease,
            box-shadow 0.2s ease,
            opacity 0.2s ease;
        }

        .login-button:hover {
          transform: translateY(-2px);
          box-shadow:
            0 0 14px rgba(85, 211, 255, 1),
            0 0 32px rgba(43, 167, 255, 0.6);
        }

        .login-button:active {
          transform: scale(0.98);
        }

        .login-button:disabled {
          cursor: wait;
          opacity: 0.65;
          transform: none;
        }

        /* CADASTRO */

        .register {
          margin: 25px 0 0;
          padding-top: 22px;
          border-top: 1px solid rgba(100, 180, 255, 0.16);
          text-align: center;
          color: #9eacbd;
          font-size: 14px;
        }

        .register a {
          color: #68d2ff;
          font-weight: 700;
          text-decoration: none;
          transition:
            color 0.2s ease,
            text-shadow 0.2s ease;
        }

        .register a:hover {
          color: #9be4ff;
          text-shadow: 0 0 10px rgba(75, 199, 255, 0.8);
        }

        /* RODAPÉ */

        .footer-text {
          margin-top: 24px;
          text-align: center;
          color: #718397;
          font-size: 12px;
        }

        /* MOBILE */

        @media (max-width: 520px) {
          .login-page {
            padding: 24px 16px;
          }

          .brand {
            margin-bottom: 22px;
          }

          .brand-icon {
            font-size: 42px;
          }

          .brand-name {
            font-size: 23px;
          }

          .login-card {
            padding: 27px 21px;
            border-radius: 20px;
          }

          .card-header h1 {
            font-size: 25px;
          }

          .card-header p {
            font-size: 14px;
          }
        }

        @media (max-width: 360px) {
          .login-page {
            padding: 20px 12px;
          }

          .login-card {
            padding: 24px 17px;
          }

          .brand-name {
            font-size: 21px;
          }
        }
      `}</style>

      <main className="login-page">
        <div className="login-container">

          {/* LOGO */}

          <div className="brand">
            <span className="brand-icon">✨</span>

            <h2 className="brand-name">
              CIEL IA STUDIO
            </h2>

            <p className="brand-subtitle">
              Crie. Transforme. Inove com IA.
            </p>
          </div>

          {/* CARD DE LOGIN */}

          <section className="login-card">

            <div className="card-header">
              <h1>
                Bem-vindo de volta
              </h1>

              <p>
                Entre na sua conta para continuar
                criando.
              </p>
            </div>

            <form onSubmit={handleLogin}>

              {/* E-MAIL */}

              <div className="form-group">
                <label className="form-label">
                  E-mail
                </label>

                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) =>
                    setEmail(e.target.value)
                  }
                  placeholder="seu@email.com"
                  autoComplete="email"
                  required
                />
              </div>

              {/* SENHA */}

              <div className="form-group">
                <label className="form-label">
                  Senha
                </label>

                <div className="password-field">
                  <input
                    className="input"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) =>
                      setPassword(e.target.value)
                    }
                    placeholder="Sua senha"
                    autoComplete="current-password"
                    required
                  />

                  <button
                    type="button"
                    className="eye-button"
                    onClick={() =>
                      setShowPassword(!showPassword)
                    }
                    aria-label={
                      showPassword
                        ? "Ocultar senha"
                        : "Mostrar senha"
                    }
                  >
                    {showPassword ? "🙈" : "👁️"}
                  </button>
                </div>
              </div>

              {/* ESQUECI MINHA SENHA */}

              <div className="forgot">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={sendingReset}
                >
                  {sendingReset
                    ? "Enviando..."
                    : "Esqueci minha senha"}
                </button>
              </div>

              {/* ERRO */}

              {error && (
                <p className="error">
                  {error}
                </p>
              )}

              {/* SUCESSO */}

              {message && (
                <p className="success">
                  {message}
                </p>
              )}

              {/* ENTRAR */}

              <button
                type="submit"
                className="login-button"
                disabled={loading}
              >
                {loading
                  ? "Entrando..."
                  : "ENTRAR"}
              </button>

            </form>

            {/* CADASTRO */}

            <p className="register">
              Ainda não tem uma conta?{" "}

              <a href="/cadastro">
                Criar conta
              </a>
            </p>

          </section>

          <p className="footer-text">
            © 2026 CIEL IA STUDIO. Todos os direitos
            reservados.
          </p>

        </div>
      </main>
    </>
  );
}
