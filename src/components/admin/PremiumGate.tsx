"use client";

import type { ReactNode } from "react";
import { PremiumIcon } from "@/components/icons/WidgetIcons";
import { useAdminTab } from "./AdminTabs";
import { primaryButton } from "./ui";

/**
 * Embrulha uma seção Premium. Com Premium, mostra a seção normal. Sem Premium, mostra a mesma seção
 * apagada e sem interação (inert), com um convite por cima levando para a aba Premium. As ações
 * conferem o Premium de novo no servidor: isto aqui é só a vitrine.
 */
export function PremiumGate({ premium, feature, children }: { premium: boolean; feature: string; children: ReactNode }) {
  const [, select] = useAdminTab();
  if (premium) return <>{children}</>;
  return (
    <div className="relative">
      <div inert className="pointer-events-none select-none opacity-35 [filter:saturate(0.6)]">
        {children}
      </div>
      <div className="absolute inset-0 flex items-start justify-center pt-28 sm:pt-36">
        <div className="mx-4 max-w-sm rounded-3xl border border-amber-300/25 bg-neutral-950/90 p-6 text-center shadow-2xl shadow-black/60 backdrop-blur-md">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-300/10">
            <PremiumIcon className="size-6 text-amber-300" aria-hidden />
          </span>
          <h3 className="mt-4 font-heading text-xl font-semibold text-white">{feature} é Premium</h3>
          <p className="mt-2 text-sm text-neutral-400">
            Assine o mensal ou o vitalício para liberar este e todos os recursos Premium, e testar os novos antes de todo mundo.
          </p>
          <button type="button" onClick={() => select("premium")} className={`${primaryButton} mt-5 w-full`}>
            Ver planos
          </button>
        </div>
      </div>
    </div>
  );
}
