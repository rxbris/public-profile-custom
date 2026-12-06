"use client";

import { ArrowRight, Check, Loader2, X } from "lucide-react";
import { useUsernameCheck } from "@/hooks/useUsernameCheck";
import { BRAND_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** Mesmos caracteres que o cadastro aceita; o resto some enquanto a pessoa digita. */
const clean = (v: string) => v.replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 30);

/**
 * Campo "mypfp.me/[seu-nome]" + botão, no hero e no fechamento da página inicial. Checa ao vivo se o
 * nome está livre (a mesma checagem do cadastro, 400 ms depois da última tecla) e leva para
 * /login?criar=nome, que abre "Criar conta" com o nome preenchido. A checagem só informa: o servidor
 * decide de novo na hora de criar a conta. Sem JS, o formulário GET continua funcionando.
 */
export function ClaimUsername({ id, className }: { id: string; className?: string }) {
  const { value, state, onChange } = useUsernameCheck("", clean);

  // Não bloqueia o envio: "ocupado" e "muitas verificações" chegam iguais aqui, e o cadastro checa de novo.
  const taken = state.kind === "done" && !state.available;

  const statusId = `${id}-status`;
  const message =
    state.kind === "checking"
      ? "Verificando…"
      : state.kind === "done"
        ? state.message
        : value.length > 0
          ? "Pelo menos 3 caracteres."
          : "Escolha o endereço do seu perfil.";

  return (
    <div className={cn("w-full max-w-md", className)}>
      <form
        action="/login"
        method="get"
        className={cn(
          "flex w-full items-center gap-1 rounded-full border bg-neutral-950/80 p-1.5 pl-5 shadow-lg shadow-black/40 backdrop-blur-md transition",
          taken
            ? "border-red-400/50"
            : state.kind === "done"
              ? "border-emerald-400/40"
              : "border-white/15 focus-within:border-amber-300/50",
        )}
      >
        <label htmlFor={id} className="shrink-0 text-[15px] text-neutral-400 select-none">
          {BRAND_NAME}/
        </label>
        <input
          id={id}
          name="criar"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          placeholder="seu-nome"
          aria-invalid={taken}
          aria-describedby={statusId}
          className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-white placeholder:text-neutral-500 focus:outline-none"
        />
        <span className="flex w-5 shrink-0 justify-center" aria-hidden>
          {state.kind === "checking" && <Loader2 className="size-4 animate-spin text-neutral-500" />}
          {state.kind === "done" &&
            (state.available ? <Check className="size-4 text-emerald-400" /> : <X className="size-4 text-red-400" />)}
        </span>
        <button
          type="submit"
          className="group flex shrink-0 items-center gap-2 rounded-full bg-white py-1.5 pr-1.5 pl-4 text-sm font-semibold text-neutral-950 transition hover:bg-neutral-200 sm:pl-5"
        >
          <span className="max-[400px]:sr-only">Garantir</span>
          <span className="flex size-7 items-center justify-center rounded-full bg-neutral-950 text-white transition group-hover:translate-x-0.5">
            <ArrowRight className="size-3.5" aria-hidden />
          </span>
        </button>
      </form>
      <p
        id={statusId}
        aria-live="polite"
        className={cn(
          "mt-2 min-h-4 px-5 text-left text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]",
          taken ? "text-red-300" : state.kind === "done" ? "text-emerald-300" : "text-neutral-400",
        )}
      >
        {message}
      </p>
    </div>
  );
}
