"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CommentsIcon, GamesIcon, PremiumIcon } from "@/components/icons/WidgetIcons";
import {
  ArrowRight,
  ChartColumn,
  Check,
  CircleCheck,
  Crown,
  FlaskConical,
  Infinity as InfinityIcon,
  LayoutTemplate,
  Loader2,
  Music,
  Sparkles,
} from "lucide-react";
import { useAdminTab, type SectionId } from "./AdminTabs";
import { cn } from "@/lib/utils";
import { PLANS as BILLING_PLANS, formatBRL, type BillingState, type PlanId } from "@/lib/billing";
import { openBillingPortal, startCheckout } from "@/actions/billing";
import { SectionHeading } from "./SectionHeading";
import { panelClass } from "./ui";

/**
 * Aba Premium: os dois planos lado a lado. O botão abre o checkout do Stripe (o preço é decidido no
 * servidor) e o Premium só é liberado pelo webhook, depois que o Stripe confirma o pagamento. Na
 * volta do checkout a página se atualiza sozinha por alguns segundos até a confirmação chegar.
 */

/**
 * Benefícios dos dois planos. Já existem de verdade: estatísticas completas, playlist maior (6 músicas
 * em vez de 2), vitrine de jogos maior (6 em vez de 2), mural de comentários, layout (beta, acesso
 * antecipado), nome sem espera, auréola e perfil sem o convite do mypfp.me. O selo ainda é rascunho.
 * Cursor, efeitos de fundo e fontes/efeitos do nome são do plano grátis.
 */
const BENEFITS = [
  {
    title: "Estatísticas completas",
    text: "Quem visitou, de qual aparelho, cliques em cada link e até 90 dias (no grátis, visitas e cliques de 7 dias).",
  },
  { title: "Playlist maior", text: "Até 6 músicas no player do seu perfil (no plano grátis são 2)." },
  { title: "Vitrine de jogos maior", text: "Até 6 jogos favoritos no seu perfil (no plano grátis são 2)." },
  { title: "Mural de comentários", text: "Recados de quem visita, e só aparece o que você aprovar." },
  { title: "Acesso antecipado", text: "Teste os recursos novos antes de todo mundo, como o layout do perfil." },
  { title: "Nome de exibição sem espera", text: "Troque o nome quando quiser, sem os 14 dias de intervalo." },
  { title: "Selo Premium no perfil", text: "Um selo dourado ao lado do seu nome no card público." },
  { title: "Sem o convite do mypfp.me", text: "Seu perfil sem a pílula “Faça você mesmo o seu” no rodapé." },
  { title: "Auréola no perfil", text: "A auréola dourada animada sobre a sua foto." },
] as const;

/** Só do vitalício, além de tudo acima. */
const LIFETIME_EXTRAS = [
  { title: "Pague uma vez, use para sempre", text: "Sem mensalidade e sem renovação." },
  { title: "Badge Apoiador", text: "O badge de quem apoiou o projeto desde o começo." },
] as const;

/** Recursos Premium que já dá para usar, com atalho para a aba de cada um. */
const FEATURES: { tab: SectionId; title: string; text: string; icon: typeof PremiumIcon; beta?: boolean }[] = [
  { tab: "inicio", title: "Estatísticas completas", text: "Quem visitou, aparelhos e cliques por link.", icon: ChartColumn },
  { tab: "midia", title: "Playlist maior", text: "Até 6 músicas no player (2 no grátis).", icon: Music },
  { tab: "jogos", title: "Jogos favoritos", text: "Até 6 jogos na vitrine (2 no grátis).", icon: GamesIcon },
  { tab: "comentarios", title: "Mural de comentários", text: "Você aprova cada recado.", icon: CommentsIcon },
  { tab: "layout", title: "Layout do perfil", text: "Arrume os blocos do seu jeito.", icon: LayoutTemplate, beta: true },
];

type Plan = {
  id: PlanId;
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
    price: formatBRL(BILLING_PLANS.mensal.amountCents),
    period: "/mês",
    note: "Cancele quando quiser.",
    highlight: false,
    extras: [],
  },
  {
    id: "vitalicio",
    name: "Premium Vitalício",
    price: formatBRL(BILLING_PLANS.vitalicio.amountCents),
    period: "pagamento único",
    note: "Menos de 4 meses do plano mensal.",
    highlight: true,
    extras: LIFETIME_EXTRAS,
  },
];

/** Volta do checkout: ?checkout=sucesso na URL. Lido uma vez e retirado da barra de endereço. */
function useCheckoutReturn(): boolean {
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("checkout") !== "sucesso") return;
    url.searchParams.delete("checkout");
    window.history.replaceState(null, "", url);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lido da URL só depois de montar
    setReturned(true);
  }, []);
  return returned;
}

export default function PremiumPlans({ premium, billing }: { premium: boolean; billing: BillingState }) {
  const router = useRouter();
  const returned = useCheckoutReturn();
  const paid = billing.sources.some((s) => s !== "MANUAL");
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<PlanId | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A confirmação chega pelo webhook alguns segundos depois: recarrega os dados até aparecer.
  useEffect(() => {
    if (!returned || paid) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      router.refresh();
      if (tries >= 20) window.clearInterval(timer);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [returned, paid, router]);

  function go(target: PlanId | "portal") {
    setError(null);
    setBusy(target);
    startTransition(async () => {
      const result = target === "portal" ? await openBillingPortal() : await startCheckout(target);
      if (result.ok && result.data) {
        window.location.assign(result.data.url);
        return;
      }
      setBusy(null);
      setError(result.ok ? "Não foi possível abrir o pagamento." : result.error);
    });
  }

  const actionFor = (plan: Plan): PlanAction => {
    if (!billing.enabled) return { label: "Em breve", disabled: true };
    if (billing.sources.includes("STRIPE_LIFETIME")) {
      return { label: plan.id === "vitalicio" ? "Seu plano atual" : "Incluído no vitalício", disabled: true };
    }
    if (plan.id === "mensal" && billing.sources.includes("STRIPE_MONTHLY")) {
      return { label: "Gerenciar assinatura", onClick: () => go("portal") };
    }
    return {
      label: plan.id === "mensal" ? "Assinar agora" : "Comprar vitalício",
      onClick: () => go(plan.id),
    };
  };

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
              <PremiumIcon className="size-3.5" aria-hidden />
              Você já é Premium
            </span>
          ) : undefined
        }
      />

      {returned && (
        <p
          role="status"
          className="mb-5 flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200"
        >
          {paid ? <CircleCheck className="size-4 shrink-0" aria-hidden /> : <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
          {paid
            ? "Pagamento confirmado. Seu Premium já está ativo, obrigado pelo apoio!"
            : "Recebemos seu pedido. O Premium é liberado assim que o pagamento for confirmado (no Pix, quando ele cair)."}
        </p>
      )}

      {error && (
        <p role="alert" className="mb-5 rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <FeatureShelf premium={premium} />

      <div className="grid gap-5 pt-3 md:grid-cols-2">
        {PLANS.map((plan) => (
          <PlanCard key={plan.id} plan={plan} action={actionFor(plan)} loading={pending && busy !== null && (busy === plan.id || (busy === "portal" && plan.id === "mensal"))} locked={pending} />
        ))}
      </div>

      <p className="mt-6 text-center text-xs text-neutral-500">
        {billing.enabled
          ? "Pagamento seguro pelo Stripe. Cartão nos dois planos; Pix também no vitalício."
          : "Pagamento seguro pelo Stripe. Os planos ainda não estão à venda: em breve."}
      </p>
      {billing.enabled && billing.hasCustomer && (
        <p className="mt-2 text-center text-xs">
          <button
            type="button"
            onClick={() => go("portal")}
            disabled={pending}
            className="text-neutral-400 underline underline-offset-4 transition hover:text-white disabled:opacity-60"
          >
            Ver faturas e pagamentos
          </button>
        </p>
      )}
    </section>
  );
}

/** Os recursos Premium, cada um levando à sua aba (quem não é Premium vê a prévia bloqueada lá). */
function FeatureShelf({ premium }: { premium: boolean }) {
  const [, select] = useAdminTab();
  return (
    <div className="mb-8">
      <p className="mb-3 text-sm font-medium text-white">{premium ? "Seus recursos Premium" : "O que o Premium libera"}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {FEATURES.map(({ tab, title, text, icon: Icon, beta }) => (
          <button
            key={tab}
            type="button"
            onClick={() => select(tab)}
            className="group flex flex-col items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-amber-300/30 hover:bg-white/[0.05]"
          >
            <span className="flex w-full items-center justify-between">
              <span className="flex size-9 items-center justify-center rounded-xl bg-amber-300/10">
                <Icon className="size-[18px] text-amber-300" aria-hidden />
              </span>
              {beta && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-300/25 bg-sky-300/10 px-2 py-0.5 text-[10px] font-medium tracking-wide text-sky-200 uppercase">
                  <FlaskConical className="size-3" aria-hidden /> Beta
                </span>
              )}
            </span>
            <span>
              <span className="block text-sm font-semibold text-white">{title}</span>
              <span className="mt-0.5 block text-xs text-neutral-400">{text}</span>
            </span>
            <span className="mt-auto inline-flex items-center gap-1 text-xs text-neutral-400 transition group-hover:text-white">
              {premium ? "Abrir" : "Ver prévia"} <ArrowRight className="size-3.5" aria-hidden />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

type PlanAction = { label: string; disabled?: boolean; onClick?: () => void };

function PlanCard({ plan, action, loading, locked }: { plan: Plan; action: PlanAction; loading: boolean; locked: boolean }) {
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
        disabled={action.disabled || locked}
        onClick={action.onClick}
        aria-busy={loading}
        className={cn(
          "mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition disabled:cursor-not-allowed",
          plan.highlight
            ? "bg-amber-300 text-neutral-950 disabled:opacity-70"
            : "border border-white/15 bg-white/[0.06] text-white disabled:opacity-60",
        )}
      >
        {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {action.label}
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
