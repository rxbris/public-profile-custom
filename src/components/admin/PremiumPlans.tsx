"use client";

import { Check, Crown, Gem, Infinity as InfinityIcon, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionHeading } from "./SectionHeading";
import { panelClass } from "./ui";

/**
 * Aba Premium: os dois planos lado a lado. Por enquanto é só a vitrine (preços e benefícios de
 * exemplo, para ver o rumo): o botão ainda não leva a pagamento nenhum. Quando o checkout do Stripe
 * existir, o botão chama a ação de checkout com o plano escolhido (o preço é decidido no servidor).
 */

/** Benefícios dos dois planos. Rascunho para aprovar: só "nome sem espera" já existe de verdade. */
const BENEFITS = [
  { title: "Nome de exibição sem espera", text: "Troque o nome quando quiser, sem os 14 dias de intervalo." },
  { title: "Todas as fontes e efeitos do nome", text: "Brilho, gradiente animado, glitch e as fontes exclusivas." },
  { title: "Efeitos de fundo exclusivos", text: "Aurora, estrelas, VHS e os próximos efeitos que chegarem." },
  { title: "Selo Premium no perfil", text: "Um selo dourado ao lado do seu nome no card público." },
  { title: "Playlist maior", text: "Mais músicas no player do seu perfil." },
  { title: "Sem o convite do mypfp.me", text: "Seu perfil sem a pílula “Faça você mesmo o seu” no rodapé." },
  { title: "Estatísticas de visitas", text: "Visitas por dia e de onde vêm os cliques nos seus links." },
  { title: "Auréola e cursor animados", text: "Cores da auréola e cursores animados no perfil." },
] as const;

/** Só do vitalício, além de tudo acima. */
const LIFETIME_EXTRAS = [
  { title: "Pague uma vez, use para sempre", text: "Sem mensalidade e sem renovação." },
  { title: "Badge Apoiador", text: "O badge de quem apoiou o projeto desde o começo." },
  { title: "Acesso antecipado", text: "Teste os recursos novos antes de todo mundo." },
] as const;

type Plan = {
  id: "mensal" | "vitalicio";
  name: string;
  price: string;
  period: string;
  note: string;
  highlight: boolean;
  extras: readonly { title: string; text: string }[];
};

const PLANS: Plan[] = [
  {
    id: "mensal",
    name: "Premium Mensal",
    price: "7,90",
    period: "/mês",
    note: "Cancele quando quiser.",
    highlight: false,
    extras: [],
  },
  {
    id: "vitalicio",
    name: "Premium Vitalício",
    price: "29,90",
    period: "pagamento único",
    note: "Menos de 4 meses do plano mensal.",
    highlight: true,
    extras: LIFETIME_EXTRAS,
  },
];

export default function PremiumPlans({ premium }: { premium: boolean }) {
  return (
    <section aria-labelledby="premium-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="Premium"
        id="premium-titulo"
        title="Atualize seu plano"
        text="Mais personalização para o seu perfil. Escolha o plano que combina com você."
        aside={
          premium ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-200">
              <Gem className="size-3.5" aria-hidden />
              Você já é Premium
            </span>
          ) : undefined
        }
      />

      <div className="grid gap-5 pt-3 md:grid-cols-2">
        {PLANS.map((plan) => (
          <PlanCard key={plan.id} plan={plan} />
        ))}
      </div>

      <p className="mt-6 text-center text-xs text-neutral-500">
        Pagamento seguro pelo Stripe. Os planos ainda não estão à venda: em breve.
      </p>
    </section>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const Icon = plan.highlight ? Crown : Sparkles;
  return (
    <article
      aria-labelledby={`plano-${plan.id}`}
      className={cn(
        "relative flex flex-col rounded-3xl border p-6 sm:p-7",
        plan.highlight
          ? "border-amber-300/40 bg-gradient-to-b from-amber-300/[0.09] to-white/[0.02] shadow-[0_0_60px_-20px_rgb(252_211_77/0.45)]"
          : "border-white/10 bg-white/[0.03]",
      )}
    >
      {plan.highlight && (
        <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-amber-300 px-3 py-1 text-[11px] font-semibold tracking-wide whitespace-nowrap text-neutral-950 uppercase">
          <InfinityIcon className="size-3.5" aria-hidden />
          Melhor valor
        </span>
      )}

      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-full",
            plan.highlight ? "bg-amber-300/15 text-amber-200" : "bg-white/[0.06] text-neutral-200",
          )}
        >
          <Icon className="size-4.5" aria-hidden />
        </span>
        <h3 id={`plano-${plan.id}`} className="font-heading text-lg font-semibold text-white">
          {plan.name}
        </h3>
      </div>

      <p className="mt-5 flex items-baseline gap-1.5">
        <span className="text-lg font-medium text-neutral-400">R$</span>
        <span className="font-heading text-5xl font-semibold tracking-tight text-white tabular-nums">{plan.price}</span>
        <span className="text-sm text-neutral-400">{plan.period}</span>
      </p>
      <p className="mt-1 text-xs text-neutral-500">{plan.note}</p>

      <button
        type="button"
        disabled
        title="Em breve"
        className={cn(
          "mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition disabled:cursor-not-allowed",
          plan.highlight
            ? "bg-amber-300 text-neutral-950 disabled:opacity-70"
            : "border border-white/15 bg-white/[0.06] text-white disabled:opacity-60",
        )}
      >
        Em breve
      </button>

      <ul className="mt-7 space-y-3.5 border-t border-white/10 pt-6">
        {plan.extras.map((b) => (
          <Benefit key={b.title} title={b.title} text={b.text} gold />
        ))}
        {plan.extras.length > 0 && (
          <li className="pt-1 text-[11px] font-medium tracking-wide text-neutral-500 uppercase">Tudo do mensal, e mais:</li>
        )}
        {BENEFITS.map((b) => (
          <Benefit key={b.title} title={b.title} text={b.text} />
        ))}
      </ul>
    </article>
  );
}

function Benefit({ title, text, gold = false }: { title: string; text: string; gold?: boolean }) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
          gold ? "bg-amber-300 text-neutral-950" : "bg-white/10 text-white",
        )}
      >
        <Check className="size-3" strokeWidth={3} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-white">{title}</span>
        <span className="block text-xs leading-relaxed text-neutral-400">{text}</span>
      </span>
    </li>
  );
}
