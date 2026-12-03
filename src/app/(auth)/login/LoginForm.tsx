"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import {
  forgotPasswordAction,
  loginAction,
  resendCode,
  resetPasswordAction,
  signupAction,
  verifyLoginCode,
  verifySignupCode,
} from "@/actions/auth";
import { CodeInput, ResendButton, TrustDeviceCheckbox } from "@/components/auth/CodeField";
import { UsernameField } from "@/components/auth/UsernameField";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/types";

const inputClass =
  "h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[15px] text-white outline-none transition placeholder:text-neutral-500 focus:border-white/30 focus:bg-white/[0.06] focus:ring-4 focus:ring-white/5";

const primaryClass =
  "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#ecebe6] text-[15px] font-medium text-neutral-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60";

// Logo do Google em cores (o lucide-react não traz ícones de marcas).
function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
    </svg>
  );
}

type Mode = "login" | "signup" | "forgot";
type Step =
  | { kind: "login" | "signup"; challengeId: string; maskedEmail: string | null }
  | { kind: "reset"; challengeId: string };
type Feedback = { error?: string; ok?: string; fields?: Record<string, string[]> };

const fromResult = (res: ActionResult<unknown>): Feedback =>
  res.ok ? { ok: res.message } : { error: res.error, fields: res.fieldErrors };

const HEADINGS: Record<Mode, { title: string; subtitle: string }> = {
  login: { title: "Entrar", subtitle: "Acesse sua conta para personalizar o seu perfil." },
  signup: { title: "Criar conta", subtitle: "Escolha seu nome de usuário: ele vira o endereço do seu perfil." },
  forgot: { title: "Esqueci minha senha", subtitle: "Enviaremos um código para o e-mail da sua conta." },
};

/** Login (usuário ou e-mail), cadastro, "esqueci minha senha" e o passo do código por e-mail. */
export function LoginForm({ googleEnabled, initialError }: { googleEnabled: boolean; initialError?: string }) {
  const [mode, setMode] = useState<Mode>("login");
  const [step, setStep] = useState<Step | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(initialError ? { error: initialError } : {});
  const [pending, startTransition] = useTransition();

  const go = (next: Mode) => {
    setMode(next);
    setStep(null);
    setFeedback({});
  };

  /** Envia o formulário e trata a resposta; `onOk` recebe os dados quando der certo. */
  const submit =
    <T,>(
      action: (input: unknown) => Promise<ActionResult<T>>,
      build: (d: FormData) => unknown,
      onOk?: (data: T | undefined, res: ActionResult<T>) => void,
    ) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      startTransition(async () => {
        const res = await action(build(data));
        // Sucesso com redirecionamento não volta para cá (o servidor já navegou).
        if (res.ok && onOk) onOk(res.data, res);
        else setFeedback(fromResult(res));
      });
    };

  const heading = step
    ? step.kind === "reset"
      ? { title: "Nova senha", subtitle: "Digite o código e escolha a nova senha." }
      : { title: "Verifique seu e-mail", subtitle: "Falta só confirmar o código que enviamos." }
    : HEADINGS[mode];

  return (
    <div className="w-full">
      <p className="font-mono text-[11px] tracking-[0.2em] text-neutral-500 uppercase">Minha conta</p>
      <h1 className="mt-3 font-heading text-4xl font-semibold text-white sm:text-5xl">{heading.title}</h1>
      <p className="mt-3 text-[15px] text-neutral-300">{heading.subtitle}</p>

      {step ? (
        <div className="mt-8">
          {step.kind === "reset" ? (
            <form
              method="post"
              onSubmit={submit(
                resetPasswordAction,
                (d) => ({
                  challengeId: step.challengeId,
                  code: String(d.get("code") ?? ""),
                  newPassword: String(d.get("newPassword") ?? ""),
                  confirmPassword: String(d.get("confirmPassword") ?? ""),
                }),
                (_data, res) => {
                  go("login");
                  setFeedback({ ok: res.ok ? res.message : undefined });
                },
              )}
              noValidate
              className="space-y-5"
            >
              <SentNotice>
                Se existir uma conta com e-mail confirmado para o que você digitou, um código chegou nesse e-mail. Confira
                também o spam.
              </SentNotice>
              <CodeInput error={feedback.fields?.code?.[0]} />
              <PasswordInput
                name="newPassword"
                label="Nova senha"
                autoComplete="new-password"
                placeholder="Sua nova senha"
                error={feedback.fields?.newPassword?.[0]}
              />
              <PasswordInput
                name="confirmPassword"
                label="Confirmar nova senha"
                autoComplete="new-password"
                placeholder="Confirme sua nova senha"
                error={feedback.fields?.confirmPassword?.[0]}
              />
              <FeedbackLine feedback={feedback} />
              <SubmitButton pending={pending} label="Redefinir senha" pendingLabel="Salvando…" />
              <CodeFooter challengeId={step.challengeId} onBack={() => go("forgot")} onResult={(r) => setFeedback(fromResult(r))} />
            </form>
          ) : (
            <form
              method="post"
              onSubmit={submit(step.kind === "login" ? verifyLoginCode : verifySignupCode, (d) => ({
                challengeId: step.challengeId,
                code: String(d.get("code") ?? ""),
                trustDevice: d.get("trustDevice") === "on",
              }))}
              noValidate
              className="space-y-5"
            >
              <SentNotice>
                Enviamos um código de 6 dígitos para <strong className="text-white">{step.maskedEmail}</strong>. Ele vale por
                10 minutos. Confira também o spam.
              </SentNotice>
              <CodeInput error={feedback.fields?.code?.[0]} />
              <TrustDeviceCheckbox />
              <FeedbackLine feedback={feedback} />
              <SubmitButton pending={pending} label={step.kind === "login" ? "Entrar" : "Criar conta"} pendingLabel="Verificando…" />
              <CodeFooter challengeId={step.challengeId} onBack={() => go(step.kind)} onResult={(r) => setFeedback(fromResult(r))} />
            </form>
          )}
        </div>
      ) : (
        <>
          {mode !== "forgot" ? (
            <>
              <div role="tablist" aria-label="Acesso" className="mt-8 grid grid-cols-2 rounded-full border border-white/10 bg-white/[0.03] p-1">
                {(["login", "signup"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => go(m)}
                    className={cn(
                      "rounded-full py-2.5 text-sm transition",
                      mode === m ? "bg-white/10 font-medium text-white" : "text-neutral-400 hover:text-white",
                    )}
                  >
                    {m === "login" ? "Entrar" : "Criar conta"}
                  </button>
                ))}
              </div>

              <GoogleButton enabled={googleEnabled} />

              <div className="my-6 flex items-center gap-4 text-xs text-neutral-500">
                <span className="h-px flex-1 bg-white/10" />
                {mode === "login" ? "ou use seu usuário ou e-mail" : "ou cadastre-se com e-mail"}
                <span className="h-px flex-1 bg-white/10" />
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => go("login")}
              className="mt-6 inline-flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-white"
            >
              <ArrowLeft className="size-4" aria-hidden /> Voltar para o login
            </button>
          )}

          {mode === "login" && (
            <form
              method="post"
              onSubmit={submit(
                loginAction,
                (d) => ({ identifier: String(d.get("identifier") ?? ""), password: String(d.get("password") ?? "") }),
                (data) => {
                  if (data?.challengeId) {
                    setStep({ kind: "login", challengeId: data.challengeId, maskedEmail: data.maskedEmail });
                    setFeedback({});
                  }
                },
              )}
              noValidate
              className="space-y-5"
            >
              <label className="block">
                <span className="mb-2 block text-sm text-neutral-300">Usuário ou e-mail</span>
                <input
                  name="identifier"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  placeholder="Seu E-mail ou Username"
                  className={inputClass}
                />
              </label>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="password" className="text-sm text-neutral-300">
                    Senha
                  </label>
                  <button type="button" onClick={() => go("forgot")} className="text-sm text-neutral-400 transition hover:text-white">
                    Esqueci minha senha
                  </button>
                </div>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  placeholder="Sua senha"
                  className={inputClass}
                />
              </div>
              <FeedbackLine feedback={feedback} />
              <SubmitButton pending={pending} label="Entrar" pendingLabel="Entrando…" />
            </form>
          )}

          {mode === "signup" && (
            <form
              method="post"
              onSubmit={submit(
                signupAction,
                (d) => ({
                  username: String(d.get("username") ?? ""),
                  email: String(d.get("email") ?? ""),
                  password: String(d.get("password") ?? ""),
                  confirmPassword: String(d.get("confirmPassword") ?? ""),
                }),
                (data) => {
                  if (data) {
                    setStep({ kind: "signup", ...data });
                    setFeedback({});
                  }
                },
              )}
              noValidate
              className="space-y-4"
            >
              <UsernameField inputClass={inputClass} error={feedback.fields?.username?.[0]} />
              <label className="block">
                <span className="mb-2 block text-sm text-neutral-300">E-mail</span>
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  placeholder="Seu E-mail"
                  aria-invalid={!!feedback.fields?.email}
                  className={cn(inputClass, feedback.fields?.email && "border-red-400/60")}
                />
                {feedback.fields?.email && <span className="mt-1.5 block text-xs text-red-300">{feedback.fields.email[0]}</span>}
              </label>
              <PasswordInput
                name="password"
                label="Senha"
                autoComplete="new-password"
                placeholder="Sua senha"
                error={feedback.fields?.password?.[0]}
              />
              <PasswordInput
                name="confirmPassword"
                label="Confirmar senha"
                autoComplete="new-password"
                placeholder="Confirme sua senha"
                error={feedback.fields?.confirmPassword?.[0]}
              />
              <FeedbackLine feedback={feedback} />
              <SubmitButton pending={pending} label="Continuar" pendingLabel="Enviando código…" />
              <p className="text-center text-xs text-neutral-500">
                Ao criar a conta, você concorda com os{" "}
                <Link href="/termos" target="_blank" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
                  Termos de Uso
                </Link>{" "}
                e a{" "}
                <Link href="/privacidade" target="_blank" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
                  Política de Privacidade
                </Link>
                .
              </p>
            </form>
          )}

          {mode === "forgot" && (
            <form
              method="post"
              onSubmit={submit(
                forgotPasswordAction,
                (d) => ({ identifier: String(d.get("identifier") ?? "") }),
                (data) => {
                  if (data) {
                    setStep({ kind: "reset", challengeId: data.challengeId });
                    setFeedback({});
                  }
                },
              )}
              noValidate
              className="mt-6 space-y-5"
            >
              <label className="block">
                <span className="mb-2 block text-sm text-neutral-300">Usuário ou e-mail</span>
                <input
                  name="identifier"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  placeholder="Seu E-mail ou Username"
                  className={inputClass}
                />
              </label>
              <FeedbackLine feedback={feedback} />
              <SubmitButton pending={pending} label="Enviar código" pendingLabel="Enviando…" />
            </form>
          )}
        </>
      )}

      <p className="mt-6 text-center text-sm text-neutral-400">
        Quer ver como fica um perfil?{" "}
        <Link href="/" className="text-white transition hover:text-neutral-300">
          Conheça o mypfp.me
        </Link>
      </p>
    </div>
  );
}

function GoogleButton({ enabled }: { enabled: boolean }) {
  const base =
    "mt-4 flex h-12 w-full items-center justify-center gap-3 rounded-full border border-white/10 bg-white/[0.03] text-[15px] font-medium";
  if (!enabled) {
    return (
      <button type="button" disabled title="Em breve" className={cn(base, "cursor-not-allowed text-neutral-400")}>
        <GoogleIcon />
        Continuar com Google
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] tracking-wide text-neutral-400 uppercase">Em breve</span>
      </button>
    );
  }
  // Link comum (não <Link>): é uma rota do servidor que redireciona para o Google, precisa de navegação completa.
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/api/auth/google" className={cn(base, "text-white transition hover:bg-white/[0.07]")}>
      <GoogleIcon />
      Continuar com Google
    </a>
  );
}

function SentNotice({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-neutral-300">
      <MailCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function CodeFooter({
  challengeId,
  onBack,
  onResult,
}: {
  challengeId: string;
  onBack: () => void;
  onResult: (res: ActionResult) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-white">
        <ArrowLeft className="size-4" aria-hidden /> Voltar
      </button>
      <ResendButton onResend={() => resendCode(challengeId)} onResult={onResult} />
    </div>
  );
}

function PasswordInput({
  name,
  label,
  autoComplete,
  placeholder,
  error,
}: {
  name: string;
  label: string;
  autoComplete: string;
  placeholder?: string;
  error?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-neutral-300">{label}</span>
      <input
        name={name}
        type="password"
        autoComplete={autoComplete}
        maxLength={128}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={cn(inputClass, error && "border-red-400/60")}
      />
      {error && <span className="mt-1.5 block text-xs text-red-300">{error}</span>}
    </label>
  );
}

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  return (
    <p role="alert" aria-live="polite" className={cn("min-h-5 text-center text-sm", feedback.error ? "text-red-400" : "text-emerald-300")}>
      {feedback.error ?? feedback.ok}
    </p>
  );
}

function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button type="submit" disabled={pending} className={primaryClass}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {pending ? pendingLabel : label}
    </button>
  );
}
