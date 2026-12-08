"use server";

import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { consumeRateLimit } from "@/lib/rate-limit";
import { activeGrantWhere } from "@/lib/premium";
import { PLANS, isPlanId } from "@/lib/billing";
import { priceIdFor, siteUrl, stripe, stripeConfigured } from "@/lib/stripe";
import type { ActionResult } from "@/types";

/**
 * Pagamentos do Premium. Estas ações só ABREM páginas do Stripe (checkout e portal): quem concede o
 * Premium é o webhook (src/app/api/stripe/webhook), depois que o Stripe confirma o pagamento. O preço
 * vem do Stripe pela lookup key do plano, nunca do navegador.
 */

const LIMIT = 10;
const WINDOW_MS = 10 * 60 * 1000;

async function limited(userId: string): Promise<boolean> {
  return !(await consumeRateLimit(`billing:${userId}`, LIMIT, WINDOW_MS)).allowed;
}

/** Cliente Stripe da conta: criado no primeiro checkout e reaproveitado (um por conta). */
async function customerFor(userId: string, email: string, username: string): Promise<string> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { stripeCustomerId: true } });
  if (user?.stripeCustomerId) return user.stripeCustomerId;

  const customer = await stripe().customers.create(
    { email, name: username, metadata: { userId } },
    { idempotencyKey: `customer-${userId}` },
  );
  // Só grava se ainda estiver vazio: dois cliques simultâneos não trocam o cliente de ninguém.
  await prisma.user.updateMany({ where: { id: userId, stripeCustomerId: null }, data: { stripeCustomerId: customer.id } });
  const saved = await prisma.user.findUnique({ where: { id: userId }, select: { stripeCustomerId: true } });
  return saved?.stripeCustomerId ?? customer.id;
}

export async function startCheckout(rawPlan: unknown): Promise<ActionResult<{ url: string }>> {
  return runAction("billing checkout", async () => {
    if (!stripeConfigured()) return { ok: false, error: "Os planos ainda não estão à venda." };
    const session = await requireAuth();
    if (!session.email) return { ok: false, error: "Cadastre e confirme um e-mail na conta antes de assinar." };
    if (!isPlanId(rawPlan)) return { ok: false, error: "Plano inválido." };
    const plan = rawPlan;
    if (await limited(session.userId)) return { ok: false, error: "Muitas tentativas. Espere alguns minutos." };

    const grants = await prisma.premiumGrant.findMany({
      where: { userId: session.userId, ...activeGrantWhere(), source: { in: ["STRIPE_MONTHLY", "STRIPE_LIFETIME"] } },
      select: { source: true },
    });
    if (grants.some((g) => g.source === "STRIPE_LIFETIME")) {
      return { ok: false, error: "Você já tem o Premium vitalício." };
    }
    if (plan === "mensal" && grants.some((g) => g.source === "STRIPE_MONTHLY")) {
      return { ok: false, error: "Você já assina o plano mensal. Use “Gerenciar assinatura”." };
    }

    const customer = await customerFor(session.userId, session.email, session.username);
    const price = await priceIdFor(plan);
    const base = await siteUrl();
    const metadata = { userId: session.userId, plan };

    const checkout = await stripe().checkout.sessions.create({
      mode: PLANS[plan].recurring ? "subscription" : "payment",
      customer,
      client_reference_id: session.userId,
      line_items: [{ price, quantity: 1 }],
      metadata,
      ...(PLANS[plan].recurring
        ? { subscription_data: { metadata } }
        : { payment_intent_data: { metadata } }),
      locale: "pt-BR",
      success_url: `${base}/api/stripe/retorno?para=sucesso`,
      cancel_url: `${base}/api/stripe/retorno`,
    });

    if (!checkout.url) return { ok: false, error: "Não foi possível abrir o pagamento. Tente novamente." };
    return { ok: true, data: { url: checkout.url } };
  });
}

/** Portal do Stripe: cancelar a assinatura, trocar o cartão e ver as faturas. */
export async function openBillingPortal(): Promise<ActionResult<{ url: string }>> {
  return runAction("billing portal", async () => {
    if (!stripeConfigured()) return { ok: false, error: "Pagamentos indisponíveis no momento." };
    const session = await requireAuth();
    if (await limited(session.userId)) return { ok: false, error: "Muitas tentativas. Espere alguns minutos." };

    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { stripeCustomerId: true } });
    if (!user?.stripeCustomerId) return { ok: false, error: "Nenhum pagamento encontrado nesta conta." };

    const portal = await stripe().billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      locale: "pt-BR",
      return_url: `${await siteUrl()}/api/stripe/retorno`,
    });
    return { ok: true, data: { url: portal.url } };
  });
}
