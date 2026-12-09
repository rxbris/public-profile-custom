"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AtSign, ExternalLink, Loader2, MailCheck, X } from "lucide-react";
import { confirmUsernameChange, requestUsernameChange, resendAccountCode, type UsernameCodeStep } from "@/actions/account";
import { CodeInput, ResendButton } from "@/components/auth/CodeField";
import { UsernameField } from "@/components/auth/UsernameField";
import { NoticeLine } from "@/components/admin/AdminControls";
import { inputClass, primaryButton, secondaryButton, type Notice } from "@/components/admin/ui";
import { USERNAME_CHANGE_COOLDOWN_DAYS } from "@/lib/usernames";

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });

/** Item "Trocar usuário" no rodapé da sidebar (junto de e-mail e senha). */
export function ChangeUsernameButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[15px] text-neutral-400 transition hover:bg-white/5 hover:text-white"
    >
      <AtSign className="size-5 text-neutral-500 transition group-hover:text-neutral-300" aria-hidden />
      <span className="flex-1 text-left">Trocar usuário</span>
    </button>
  );
}

/**
 * Troca do nome de usuário em duas etapas: (1) o novo nome (checado ao vivo); (2) o código enviado ao
 * e-mail da conta. O nome novo passa a valer para o login, para o endereço do perfil (/<usuário>) e para
 * o título da aba; o nome de exibição do card não muda. Renderizado fora do menu mobile (que fica inert).
 */
export function ChangeUsernameDialog({
  open,
  onClose,
  username,
  nextChangeAt,
}: {
  open: boolean;
  onClose: () => void;
  username: string;
  /** ISO de quando a próxima troca fica liberada (uma a cada 30 dias); null = pode trocar agora. */
  nextChangeAt: string | null;
}) {
  const titleId = useId();
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [step, setStep] = useState<UsernameCodeStep | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Remonta o campo a cada abertura (a checagem ao vivo guarda o texto digitado).
  const [fieldKey, setFieldKey] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleClose = () => {
    formRef.current?.reset();
    setErrors({});
    setNotice(null);
    setStep(null);
    setDone(null);
    setFieldKey((k) => k + 1);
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
        const res = await requestUsernameChange({ newUsername: String(data.get("username") ?? "") });
        if (res.ok && res.data) {
          setErrors({});
          setNotice(null);
          setStep(res.data);
        } else if (!res.ok) {
          const fe = res.fieldErrors ?? {};
          setErrors(fe.newUsername ? { username: fe.newUsername } : fe);
          setNotice({ kind: "error", text: res.error });
        }
        return;
      }
      const res = await confirmUsernameChange({ challengeId: step.challengeId, code: String(data.get("code") ?? "") });
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "Nome de usuário alterado." } : { kind: "error", text: res.error });
      if (res.ok && res.data) {
        form.reset();
        setDone(res.data.username);
        // O painel (link do perfil, sidebar, título) passa a mostrar o nome novo.
        router.refresh();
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
          <AtSign className="size-5 text-amber-300" aria-hidden />
          Trocar nome de usuário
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

      <form
        method="post"
        ref={formRef}
        onSubmit={onSubmit}
        // Digitar de novo apaga o erro do envio anterior (a checagem ao vivo assume).
        onInput={() => {
          if (errors.username) setErrors({});
          if (notice?.kind === "error") setNotice(null);
        }}
        noValidate
        className="space-y-3 px-6 pt-4 pb-6"
      >
        {!step && !done && nextChangeAt && (
          <p className="text-sm text-neutral-400">
            Você é <strong className="text-white">@{username}</strong>. O nome de usuário só pode ser trocado a cada{" "}
            {USERNAME_CHANGE_COOLDOWN_DAYS} dias: a próxima troca fica liberada em{" "}
            <strong className="text-amber-200">{formatDay(nextChangeAt)}</strong>.
          </p>
        )}

        {!step && !nextChangeAt && (
          <>
            <p className="text-sm text-neutral-400">
              Hoje você é <strong className="text-white">@{username}</strong>. O novo nome passa a ser o do login, o do endereço
              do perfil e o do título da aba. O nome de exibição do card não muda. Para confirmar, enviaremos um código ao
              e-mail da conta.
            </p>
            <p className="text-xs text-amber-200/80">
              O endereço antigo (/{username}) deixa de funcionar e fica livre para outra pessoa usar. Depois da troca, a
              próxima só fica liberada em {USERNAME_CHANGE_COOLDOWN_DAYS} dias.
            </p>
            <UsernameField key={fieldKey} inputClass={inputClass} error={errors.username?.[0]} />
          </>
        )}

        {step && !done && (
          <>
            <p className="flex gap-2.5 text-sm text-neutral-300">
              <MailCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
              <span>
                Enviamos um código para <strong className="text-white">{step.maskedEmail}</strong>. Digite-o para trocar para{" "}
                <strong className="text-white">@{step.newUsername}</strong>.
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
          {done && (
            <a href={`/${done}`} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
              <ExternalLink className="size-4" aria-hidden />
              Ver perfil
            </a>
          )}
          <button type="button" onClick={requestClose} disabled={pending} className={done ? primaryButton : secondaryButton}>
            {done || (nextChangeAt && !step) ? "Fechar" : "Cancelar"}
          </button>
          {!done && !(nextChangeAt && !step) && (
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
