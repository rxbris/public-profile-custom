"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/types";
import { cn } from "@/lib/utils";

/** Campo do código de 6 dígitos: teclado numérico no celular e preenchimento automático do código. */
export function CodeInput({
  name = "code",
  label = "Código de verificação",
  error,
  autoFocus = true,
  compact = false,
}: {
  name?: string;
  label?: string;
  error?: string;
  autoFocus?: boolean;
  /** Versão menor, para os diálogos do painel. */
  compact?: boolean;
}) {
  return (
    <label className="block">
      <span className={cn("block", compact ? "mb-1.5 text-xs text-neutral-400" : "mb-2 text-sm text-neutral-300")}>{label}</span>
      <input
        name={name}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus={autoFocus}
        placeholder="000000"
        aria-invalid={!!error}
        onInput={(e) => {
          const el = e.currentTarget;
          el.value = el.value.replace(/\D/g, "").slice(0, 6);
        }}
        className={cn(
          "w-full rounded-xl border bg-white/[0.04] px-4 text-center font-mono tracking-[0.5em] text-white outline-none transition placeholder:text-neutral-600 focus:bg-white/[0.06] focus:ring-4",
          compact ? "h-12 text-xl" : "h-14 text-2xl",
          error ? "border-red-400/60 focus:border-red-400 focus:ring-red-400/10" : "border-white/10 focus:border-white/30 focus:ring-white/5",
        )}
      />
      {error && <span className="mt-1.5 block text-xs text-red-300">{error}</span>}
    </label>
  );
}

/** Botão "Reenviar código" com contagem regressiva (o servidor também impõe os 60 s). */
export function ResendButton({
  onResend,
  onResult,
  cooldown = 60,
}: {
  onResend: () => Promise<ActionResult>;
  onResult: (res: ActionResult) => void;
  cooldown?: number;
}) {
  const [left, setLeft] = useState(cooldown);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  return (
    <button
      type="button"
      disabled={left > 0 || pending}
      onClick={() =>
        startTransition(async () => {
          const res = await onResend();
          onResult(res);
          if (res.ok) setLeft(cooldown);
        })
      }
      className="inline-flex items-center gap-1.5 text-sm text-neutral-300 transition hover:text-white disabled:cursor-not-allowed disabled:text-neutral-500"
    >
      {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {left > 0 ? `Reenviar código em ${left}s` : "Reenviar código"}
    </button>
  );
}

/** "Confiar neste dispositivo por 30 dias". */
export function TrustDeviceCheckbox({ name = "trustDevice" }: { name?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-300 transition hover:bg-white/[0.05]">
      <input type="checkbox" name={name} className="mt-0.5 size-4 shrink-0 accent-white" />
      <span>
        Confiar neste dispositivo por 30 dias
        <span className="mt-0.5 block text-xs text-neutral-500">Não marque em computadores públicos ou de outras pessoas.</span>
      </span>
    </label>
  );
}
