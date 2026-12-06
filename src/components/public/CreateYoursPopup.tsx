"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { BRAND_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "mypfp:cta-dismissed";
const SHOW_DELAY_MS = 1500;

/**
 * Pílula discreta no rodapé do perfil público convidando o visitante a criar a própria página.
 * Clicar leva ao /login (entrar ou criar conta); o X fecha e não volta nesta aba (sessionStorage).
 */
export function CreateYoursPopup() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      // Armazenamento bloqueado: só mostra normalmente.
    }
    if (dismissed) return;
    const t = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Sem armazenamento: some só nesta visita.
    }
  };

  return (
    <>
      <div
        inert={!visible}
        className={cn(
          "fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 transition duration-500 ease-out",
          visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
        )}
      >
        {/* Justo ao conteúdo; um pulo a cada 2 s (só transform, sem desfoque: barato para a GPU; parado com "reduzir movimento") */}
        <div className="relative flex max-w-full items-center gap-3 rounded-full border border-white/10 bg-neutral-900/95 shadow-2xl shadow-black/50 will-change-transform motion-safe:animate-[cta-hop_2s_ease-out_infinite]">
          <Link
            href="/login"
            className="flex min-w-0 items-center gap-3 rounded-full py-2.5 pr-2 pl-4 text-left transition hover:bg-white/[0.04]"
          >
            {/* Logo sem fundo, direto sobre a pílula */}
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático do próprio site */}
            <img src="/icon.svg" alt="" className="size-[38px] shrink-0" />
            <span className="min-w-0 space-y-0.5 leading-tight">
              <span className="block truncate text-[14.7px] font-semibold text-white">
                {BRAND_NAME}/<span className="text-amber-300">user</span>
              </span>
              <span className="block truncate text-[12.6px] text-neutral-400">Faça você mesmo o seu.</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Fechar convite"
            className="mr-3 flex size-[29px] shrink-0 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="size-[15px]" aria-hidden />
          </button>
        </div>
      </div>

    </>
  );
}
