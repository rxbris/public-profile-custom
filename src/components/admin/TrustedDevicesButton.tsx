"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, MonitorX } from "lucide-react";
import { forgetMyTrustedDevices } from "@/actions/account";
import { cn } from "@/lib/utils";

/**
 * Item "Esquecer dispositivos" no rodapé da sidebar: revoga o "confiar neste dispositivo por 30 dias"
 * de todos os navegadores da conta. Dois cliques (o primeiro pede confirmação) para não ser acidental.
 */
export function TrustedDevicesButton() {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // Confirmação e resultado somem sozinhos.
  useEffect(() => {
    if (!confirming && !result) return;
    const t = setTimeout(() => {
      setConfirming(false);
      setResult(null);
    }, 3500);
    return () => clearTimeout(t);
  }, [confirming, result]);

  const onClick = () => {
    if (pending) return;
    if (!confirming) {
      setResult(null);
      setConfirming(true);
      return;
    }
    setConfirming(false);
    startTransition(async () => {
      const res = await forgetMyTrustedDevices();
      setResult(res.ok ? { ok: true, text: res.message ?? "Dispositivos esquecidos." } : { ok: false, text: res.error });
    });
  };

  const label = pending
    ? "Esquecendo…"
    : result
      ? result.text
      : confirming
        ? "Clique de novo para confirmar"
        : "Esquecer dispositivos";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-live="polite"
      title="Os navegadores marcados como confiáveis voltam a pedir o código no próximo login."
      className={cn(
        "group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[15px] transition hover:bg-white/5",
        confirming ? "text-amber-200" : result && !result.ok ? "text-red-300" : "text-neutral-400 hover:text-white",
      )}
    >
      {pending ? (
        <Loader2 className="size-5 animate-spin text-neutral-500" aria-hidden />
      ) : (
        <MonitorX className="size-5 text-neutral-500 transition group-hover:text-neutral-300" aria-hidden />
      )}
      <span className="flex-1 text-left">{label}</span>
    </button>
  );
}
