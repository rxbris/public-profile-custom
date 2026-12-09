"use client";

import { useEffect } from "react";
import { Check, Loader2, X } from "lucide-react";
import { useUsernameCheck } from "@/hooks/useUsernameCheck";
import { cn } from "@/lib/utils";

/**
 * Nome de usuário com checagem ao vivo (400 ms depois da última tecla). Só informa: quem decide é o
 * servidor, de novo, na hora de criar a conta.
 */
export function UsernameField({
  inputClass,
  error,
  initialValue = "",
  onAvailable,
}: {
  inputClass: string;
  error?: string;
  /** Nome vindo da página inicial: já começa checando a disponibilidade. */
  initialValue?: string;
  /** Avisado quando a checagem ao vivo confirma que o nome está livre. */
  onAvailable?: () => void;
}) {
  const { value, state, onChange } = useUsernameCheck(initialValue);

  useEffect(() => {
    if (state.kind === "done" && state.available) onAvailable?.();
  }, [state, onAvailable]);

  const bad = !!error || (state.kind === "done" && !state.available);
  const message =
    error ??
    (state.kind === "done"
      ? state.message
      : value.trim()
        ? null
        : "Letras, números, ponto, hífen e _. Será o endereço do seu perfil.");

  return (
    <label className="block">
      <span className="mb-2 block text-sm text-neutral-300">Nome de usuário</span>
      <div className="relative">
        <input
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          placeholder="Seu Username"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={bad}
          aria-describedby="username-status"
          className={cn(inputClass, "pr-11", bad && "border-red-400/60 focus:border-red-400")}
        />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center">
          {state.kind === "checking" && <Loader2 className="size-4 animate-spin text-neutral-500" aria-hidden />}
          {state.kind === "done" &&
            !error &&
            (state.available ? (
              <Check className="size-4 text-emerald-400" aria-hidden />
            ) : (
              <X className="size-4 text-red-400" aria-hidden />
            ))}
        </span>
      </div>
      <span
        id="username-status"
        aria-live="polite"
        className={cn(
          "mt-1.5 block min-h-4 text-xs",
          bad ? "text-red-300" : state.kind === "done" ? "text-emerald-300" : "text-neutral-500",
        )}
      >
        {message}
      </span>
    </label>
  );
}
