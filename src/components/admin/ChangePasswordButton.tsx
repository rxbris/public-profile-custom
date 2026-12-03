"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { KeyRound, Loader2, MailCheck, X } from "lucide-react";
import { confirmPasswordChange, requestPasswordChange, resendAccountCode } from "@/actions/account";
import { CodeInput, ResendButton } from "@/components/auth/CodeField";
import { NoticeLine } from "@/components/admin/AdminControls";
import { inputBase, inputErr, inputOk, primaryButton, secondaryButton, type Notice } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

/** Item "Trocar senha" (ou "Definir senha", conta criada pelo Google) no rodapé da sidebar. */
export function ChangePasswordButton({ onClick, hasPassword }: { onClick: () => void; hasPassword: boolean }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[15px] text-neutral-400 transition hover:bg-white/5 hover:text-white"
    >
      <KeyRound className="size-5 text-neutral-500 transition group-hover:text-neutral-300" aria-hidden />
      <span className="flex-1 text-left">{hasPassword ? "Trocar senha" : "Definir senha"}</span>
    </button>
  );
}

type Step = { challengeId: string; maskedEmail: string };

/**
 * Diálogo para a própria conta trocar a senha em duas etapas: (1) senha atual + nova + confirmação;
 * (2) código enviado ao e-mail da conta. Renderizado uma única vez, fora do menu mobile
 * (que fica `inert` quando fechado e deixaria o diálogo inerte junto).
 */
export function ChangePasswordDialog({
  open,
  onClose,
  hasPassword,
}: {
  open: boolean;
  onClose: () => void;
  hasPassword: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState(false);

  // <dialog> nativo: foco preso, Esc fecha e o fundo fica inerte (mesmo padrão dos outros diálogos).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleClose = () => {
    // Nada de senha digitada sobrando no formulário depois de fechar.
    formRef.current?.reset();
    setErrors({});
    setNotice(null);
    setStep(null);
    setDone(false);
    onClose();
  };

  const requestClose = () => {
    if (!pending) dialogRef.current?.close();
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      if (!step) {
        const res = await requestPasswordChange({
          ...(hasPassword ? { currentPassword: data.get("currentPassword") } : {}),
          newPassword: data.get("newPassword"),
          confirmPassword: data.get("confirmPassword"),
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
      const res = await confirmPasswordChange({ challengeId: step.challengeId, code: String(data.get("code") ?? "") });
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "Senha alterada." } : { kind: "error", text: res.error });
      if (res.ok) {
        form.reset();
        setDone(true);
      }
    });
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      onCancel={(e) => pending && e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && requestClose()}
      aria-labelledby={titleId}
      className="m-auto w-[min(92vw,26rem)] overflow-hidden rounded-[2rem] border border-white/10 bg-neutral-950/95 p-0 text-neutral-100 shadow-2xl shadow-black/60 backdrop:bg-black/75 open:animate-[dialog-in_260ms_cubic-bezier(0.22,1,0.36,1)] open:backdrop:animate-[backdrop-in_260ms_ease-out]"
    >
      <header className="flex items-center justify-between gap-3 px-6 pt-6">
        <h2 id={titleId} className="flex items-center gap-2 font-heading text-xl font-semibold text-white">
          <KeyRound className="size-5 text-amber-300" aria-hidden />
          {hasPassword ? "Trocar senha" : "Definir senha"}
        </h2>
        <button
          type="button"
          onClick={requestClose}
          disabled={pending}
          aria-label="Fechar"
          className="flex size-9 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X className="size-4" />
        </button>
      </header>

      <form method="post" ref={formRef} onSubmit={onSubmit} noValidate className="space-y-3 px-6 pt-4 pb-6">
        {!step && (
          <>
            <p className="text-sm text-neutral-400">
              Para confirmar, enviaremos um código ao e-mail da conta. Depois da troca, as sessões abertas em outros dispositivos
              são desconectadas.
            </p>
            {hasPassword && (
              <PasswordField name="currentPassword" label="Senha atual" autoComplete="current-password" error={errors.currentPassword?.[0]} />
            )}
            <PasswordField
              name="newPassword"
              label="Nova senha"
              autoComplete="new-password"
              placeholder="mín. 6 caracteres"
              error={errors.newPassword?.[0]}
            />
            <PasswordField name="confirmPassword" label="Confirmar nova senha" autoComplete="new-password" error={errors.confirmPassword?.[0]} />
          </>
        )}

        {step && !done && (
          <>
            <p className="flex gap-2.5 text-sm text-neutral-300">
              <MailCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
              <span>
                Enviamos um código para <strong className="text-white">{step.maskedEmail}</strong>. Digite-o para concluir a troca.
              </span>
            </p>
            <CodeInput compact error={errors.code?.[0]} />
            <ResendButton
              onResend={() => resendAccountCode(step.challengeId)}
              onResult={(r) => setNotice(r.ok ? { kind: "ok", text: r.message ?? "Código reenviado." } : { kind: "error", text: r.error })}
            />
          </>
        )}

        {notice && <NoticeLine notice={notice} />}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={requestClose} disabled={pending} className={secondaryButton}>
            {done ? "Fechar" : "Cancelar"}
          </button>
          {!done && (
            <button type="submit" disabled={pending} className={primaryButton}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {step ? "Confirmar" : "Enviar código"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

function PasswordField({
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
      <span className="mb-1.5 block text-xs text-neutral-400">{label}</span>
      <input
        name={name}
        type="password"
        autoComplete={autoComplete}
        maxLength={128}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={cn(inputBase, error ? inputErr : inputOk)}
      />
      {error && <span className="mt-1 block text-xs text-red-300">{error}</span>}
    </label>
  );
}
