"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Loader2, Mail, MailCheck, ShieldCheck, X } from "lucide-react";
import { confirmEmailChange, requestEmailChange, resendAccountCode, type AccountCodeStep } from "@/actions/account";
import { logoutAction } from "@/actions/auth";
import { CodeInput, ResendButton } from "@/components/auth/CodeField";
import { NoticeLine } from "@/components/admin/AdminControls";
import { inputBase, inputErr, inputOk, primaryButton, secondaryButton, type Notice } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

/**
 * Formulário de e-mail da conta em duas etapas. Sem e-mail (conta antiga): cadastra o primeiro com um
 * código no e-mail novo. Com e-mail: troca exigindo a senha atual (quando houver) e DOIS códigos,
 * um no e-mail atual e outro no novo.
 */
function EmailForm({
  currentEmail,
  hasPassword,
  onCancel,
}: {
  currentEmail: string | null;
  hasPassword: boolean;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [step, setStep] = useState<AccountCodeStep | null>(null);
  const [done, setDone] = useState(false);
  const needsPassword = !!currentEmail && hasPassword;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      if (!step) {
        const res = await requestEmailChange({
          newEmail: String(data.get("newEmail") ?? ""),
          currentPassword: String(data.get("currentPassword") ?? ""),
        });
        if (res.ok && res.data) {
          form.reset();
          setErrors({});
          setNotice(null);
          setStep(res.data);
        } else if (!res.ok) {
          setErrors(res.fieldErrors ?? {});
          setNotice({ kind: "error", text: res.error });
        }
        return;
      }
      const res = await confirmEmailChange({
        challengeId: step.challengeId,
        code: String(data.get("code") ?? ""),
        ...(step.maskedNewEmail ? { newEmailCode: String(data.get("newEmailCode") ?? "") } : {}),
      });
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "E-mail salvo." } : { kind: "error", text: res.error });
      if (res.ok) {
        setDone(true);
        router.refresh();
      }
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="space-y-3">
      {!step && (
        <>
          <label className="block">
            <span className="mb-1.5 block text-xs text-neutral-400">{currentEmail ? "Novo e-mail" : "E-mail"}</span>
            <input
              name="newEmail"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              placeholder="voce@email.com"
              aria-invalid={!!errors.newEmail}
              className={cn(inputBase, errors.newEmail ? inputErr : inputOk)}
            />
            {errors.newEmail && <span className="mt-1 block text-xs text-red-300">{errors.newEmail[0]}</span>}
          </label>
          {needsPassword && (
            <label className="block">
              <span className="mb-1.5 block text-xs text-neutral-400">Senha atual</span>
              <input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                aria-invalid={!!errors.currentPassword}
                className={cn(inputBase, errors.currentPassword ? inputErr : inputOk)}
              />
              {errors.currentPassword && <span className="mt-1 block text-xs text-red-300">{errors.currentPassword[0]}</span>}
            </label>
          )}
        </>
      )}

      {step && !done && (
        <>
          <p className="flex gap-2.5 text-sm text-neutral-300">
            <MailCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
            <span>
              {step.maskedNewEmail ? (
                <>
                  Enviamos um código para o e-mail atual (<strong className="text-white">{step.maskedEmail}</strong>) e outro para o
                  novo (<strong className="text-white">{step.maskedNewEmail}</strong>).
                </>
              ) : (
                <>
                  Enviamos um código para <strong className="text-white">{step.maskedEmail}</strong>. Confira também o spam.
                </>
              )}
            </span>
          </p>
          <CodeInput compact label={step.maskedNewEmail ? "Código do e-mail atual" : "Código"} error={errors.code?.[0]} />
          {step.maskedNewEmail && (
            <CodeInput compact autoFocus={false} name="newEmailCode" label="Código do novo e-mail" error={errors.newEmailCode?.[0]} />
          )}
          <ResendButton
            onResend={() => resendAccountCode(step.challengeId)}
            onResult={(r) => setNotice(r.ok ? { kind: "ok", text: r.message ?? "Código reenviado." } : { kind: "error", text: r.error })}
          />
        </>
      )}

      {notice && <NoticeLine notice={notice} />}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={secondaryButton}>
            {done ? "Fechar" : "Cancelar"}
          </button>
        )}
        {!done && (
          <button type="submit" disabled={pending} className={primaryButton}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {step ? "Confirmar" : "Enviar código"}
          </button>
        )}
      </div>
    </form>
  );
}

/** Item "Trocar e-mail" no rodapé da sidebar. */
export function ChangeEmailButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[15px] text-neutral-400 transition hover:bg-white/5 hover:text-white"
    >
      <Mail className="size-5 text-neutral-500 transition group-hover:text-neutral-300" aria-hidden />
      <span className="flex-1 text-left">Trocar e-mail</span>
    </button>
  );
}

export function ChangeEmailDialog({
  open,
  onClose,
  currentEmail,
  hasPassword,
}: {
  open: boolean;
  onClose: () => void;
  currentEmail: string | null;
  hasPassword: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Remonta o formulário a cada abertura: nenhum passo ou código sobra da vez anterior.
  const [round, setRound] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      onClose={() => {
        setRound((r) => r + 1);
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      aria-labelledby={titleId}
      className="m-auto w-[min(92vw,26rem)] overflow-hidden rounded-[2rem] border border-white/10 bg-neutral-950/95 p-0 text-neutral-100 shadow-2xl shadow-black/60 backdrop:bg-black/75 open:animate-[dialog-in_260ms_cubic-bezier(0.22,1,0.36,1)] open:backdrop:animate-[backdrop-in_260ms_ease-out]"
    >
      <header className="flex items-center justify-between gap-3 px-6 pt-6">
        <h2 id={titleId} className="flex items-center gap-2 font-heading text-xl font-semibold text-white">
          <Mail className="size-5 text-amber-300" aria-hidden />
          Trocar e-mail
        </h2>
        <button
          type="button"
          onClick={close}
          aria-label="Fechar"
          className="flex size-9 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:bg-white/5 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </header>
      <div className="space-y-3 px-6 pt-4 pb-6">
        <p className="text-sm break-words text-neutral-400">
          E-mail atual: <strong className="text-neutral-200">{currentEmail ?? "nenhum"}</strong>. Para trocar, confirme com os códigos
          enviados ao e-mail atual e ao novo.
        </p>
        <EmailForm key={round} currentEmail={currentEmail} hasPassword={hasPassword} onCancel={close} />
      </div>
    </dialog>
  );
}

/**
 * Tela obrigatória para contas antigas (criadas antes do e-mail existir, ou pela aba Admin): o painel
 * só libera depois que um e-mail for confirmado por código.
 */
export function AddEmailGate({ username }: { username: string }) {
  return (
    <main className="mx-auto w-full max-w-md py-10 lg:py-20">
      <section className="rounded-[2rem] border border-white/10 bg-neutral-950/80 p-8 shadow-2xl shadow-black/40 backdrop-blur-md">
        <p className="font-mono text-[11px] tracking-[0.2em] text-neutral-500 uppercase">Segurança da conta</p>
        <h1 className="mt-3 flex items-center gap-2 font-heading text-3xl font-semibold text-white">
          <ShieldCheck className="size-7 text-emerald-300" aria-hidden />
          Cadastre seu e-mail
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-neutral-300">
          Olá, {username}! Agora toda conta precisa de um e-mail confirmado. É para ele que vão os códigos de login, de troca de
          senha e de recuperação da conta.
        </p>
        <div className="mt-6">
          <EmailForm currentEmail={null} hasPassword={false} />
        </div>
        <form action={logoutAction} className="mt-4 text-center">
          <button type="submit" className="text-sm text-neutral-500 transition hover:text-white">
            Sair da conta
          </button>
        </form>
      </section>
    </main>
  );
}
