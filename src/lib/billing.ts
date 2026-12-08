/**
 * Regras dos planos pagos (Stripe). Só regras, nada de banco nem de rede: usado pelo servidor, pelo
 * cliente e pelos testes. A conversa com o Stripe fica em src/lib/stripe.ts e src/lib/billing-sync.ts.
 *
 * O preço cobrado de verdade é o do Stripe (encontrado pela lookup key). Os valores daqui são só o
 * que a tela mostra e o que `npm run stripe:setup` cria: mudar um preço é criar um preço novo no
 * Stripe com a mesma lookup key (o script transfere a chave) e atualizar o valor aqui.
 */

export const PLAN_IDS = ["mensal", "vitalicio"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

export const PLANS: Record<PlanId, { lookupKey: string; amountCents: number; name: string; recurring: boolean }> = {
  mensal: { lookupKey: "premium_mensal", amountCents: 790, name: "Premium Mensal", recurring: true },
  vitalicio: { lookupKey: "premium_vitalicio", amountCents: 2990, name: "Premium Vitalício", recurring: false },
};

/** "7,90" a partir de 790. */
export function formatBRL(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Assinatura em dia: com acesso. `past_due` (cobrança da renovação falhou, o Stripe ainda tenta de
 * novo) mantém o acesso só por uma tolerância curta; os demais estados encerram a concessão.
 */
const ACTIVE_STATUSES = new Set(["active", "trialing"]);
export const PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export type SubscriptionLike = {
  status: string;
  items: { data: { current_period_start: number; current_period_end: number }[] };
};

/**
 * Como a concessão STRIPE_MONTHLY deve ficar para uma assinatura. `expiresAt` = fim do período pago:
 * se um webhook se perder, o acesso termina sozinho nessa data. Cancelar "no fim do período" não
 * muda nada aqui (o status continua active e o acesso vai até o fim do que foi pago).
 */
export function subscriptionGrantState(sub: SubscriptionLike): { active: boolean; expiresAt: Date | null } {
  const ends = sub.items.data.map((i) => i.current_period_end);
  const starts = sub.items.data.map((i) => i.current_period_start);
  const periodEnd = ends.length ? new Date(Math.max(...ends) * 1000) : null;

  if (ACTIVE_STATUSES.has(sub.status)) return { active: periodEnd !== null, expiresAt: periodEnd };
  if (sub.status === "past_due" && periodEnd && starts.length) {
    const graceEnd = new Date(Math.max(...starts) * 1000 + PAST_DUE_GRACE_MS);
    return { active: true, expiresAt: graceEnd < periodEnd ? graceEnd : periodEnd };
  }
  return { active: false, expiresAt: periodEnd };
}

/** O que a aba Premium precisa saber da própria conta (montado no servidor). */
export type BillingState = {
  /** Stripe configurado no servidor: sem isso os botões ficam em "Em breve". */
  enabled: boolean;
  /** Fontes do Premium ativas nesta conta (MANUAL, STRIPE_MONTHLY, STRIPE_LIFETIME). */
  sources: ("MANUAL" | "STRIPE_MONTHLY" | "STRIPE_LIFETIME")[];
  /** Já pagou alguma vez: dá para abrir o portal (faturas, cartão, cancelamento). */
  hasCustomer: boolean;
};
