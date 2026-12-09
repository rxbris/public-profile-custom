import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { subscriptionGrantState } from "@/lib/billing";
import { revalidateProfilePages } from "@/lib/revalidate";

/**
 * Leva o estado do Stripe para as concessões Premium. Só o webhook (assinado) chama isto: nada que o
 * navegador envie concede Premium. Tudo aqui é idempotente (rodar duas vezes dá o mesmo resultado),
 * porque o Stripe reenvia eventos e pode entregá-los fora de ordem.
 */

function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/**
 * O perfil público mostra os recursos Premium só enquanto o dono é Premium: quando uma concessão muda,
 * a página dele é refeita na hora (sem esperar o cache de 2 minutos).
 */
async function refreshProfiles(where: { stripeSubscriptionId?: string; stripeCheckoutSessionId?: string; userId?: string }) {
  const grants = await prisma.premiumGrant.findMany({ where, select: { user: { select: { username: true } } } });
  for (const username of new Set(grants.map((g) => g.user.username))) revalidateProfilePages(username);
}

/** Dono de um pagamento: o userId gravado no metadata ou, sem ele, o dono do cliente Stripe. */
async function resolveUserId(metadataUserId: string | undefined | null, customer: string | null): Promise<string | null> {
  if (metadataUserId) {
    const user = await prisma.user.findUnique({ where: { id: metadataUserId }, select: { id: true } });
    if (user) return user.id;
  }
  if (customer) {
    const user = await prisma.user.findUnique({ where: { stripeCustomerId: customer }, select: { id: true } });
    if (user) return user.id;
  }
  return null;
}

/**
 * Assinatura mensal: relê a assinatura no Stripe (o evento pode estar velho) e ajusta a concessão
 * STRIPE_MONTHLY dela. Ativa = cria ou estende até o fim do período; encerrada = revoga.
 */
export async function syncSubscription(subscriptionId: string): Promise<void> {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const state = subscriptionGrantState(sub);

  if (!state.active) {
    await prisma.premiumGrant.updateMany({
      where: { stripeSubscriptionId: sub.id, revokedAt: null },
      data: { revokedAt: new Date(), expiresAt: state.expiresAt ?? undefined },
    });
    await refreshProfiles({ stripeSubscriptionId: sub.id });
    return;
  }

  const userId = await resolveUserId(sub.metadata?.userId, idOf(sub.customer));
  if (!userId) {
    console.warn("[stripe] assinatura sem conta correspondente", sub.id);
    return;
  }

  await prisma.premiumGrant.upsert({
    where: { stripeSubscriptionId: sub.id },
    create: { userId, source: "STRIPE_MONTHLY", stripeSubscriptionId: sub.id, expiresAt: state.expiresAt },
    update: { expiresAt: state.expiresAt, revokedAt: null },
  });
  await refreshProfiles({ userId });
}

/**
 * Vitalício: concede quando o pagamento único foi confirmado (no cartão, na hora; no Pix, quando o
 * Pix cai). Uma concessão por checkout. Depois, a assinatura mensal que existir é marcada para não
 * renovar: quem comprou o vitalício não continua pagando mensalidade.
 */
export async function grantLifetime(session: Stripe.Checkout.Session): Promise<void> {
  if (session.mode !== "payment" || session.payment_status !== "paid") return;
  if (session.metadata?.plan !== "vitalicio") return;

  const customer = idOf(session.customer);
  const userId = await resolveUserId(session.metadata?.userId ?? session.client_reference_id, customer);
  if (!userId) {
    console.warn("[stripe] checkout sem conta correspondente", session.id);
    return;
  }

  // update vazio: um vitalício já reembolsado (revogado) não volta por um evento reenviado.
  await prisma.premiumGrant.upsert({
    where: { stripeCheckoutSessionId: session.id },
    create: { userId, source: "STRIPE_LIFETIME", stripeCheckoutSessionId: session.id, expiresAt: null },
    update: {},
  });
  await refreshProfiles({ userId });

  if (!customer) return;
  try {
    const subs = await stripe().subscriptions.list({ customer, status: "active", limit: 10 });
    for (const sub of subs.data) {
      if (!sub.cancel_at_period_end) await stripe().subscriptions.update(sub.id, { cancel_at_period_end: true });
    }
  } catch (err) {
    // O vitalício já foi concedido; a mensalidade pode ser cancelada pelo portal depois.
    console.error("[stripe] não foi possível encerrar a assinatura mensal após o vitalício", err);
  }
}

/** Reembolso total ou contestação de um pagamento do vitalício: encerra aquela concessão. */
export async function revokeLifetimeForPaymentIntent(paymentIntentId: string): Promise<void> {
  const sessions = await stripe().checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 });
  const session = sessions.data[0];
  if (!session) return;
  await prisma.premiumGrant.updateMany({
    where: { stripeCheckoutSessionId: session.id, source: "STRIPE_LIFETIME", revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await refreshProfiles({ stripeCheckoutSessionId: session.id });
}

/** Aplica um evento do webhook. Eventos que não interessam são ignorados. */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      if (session.mode === "subscription") {
        const subId = idOf(session.subscription);
        if (subId) await syncSubscription(subId);
      } else {
        await grantLifetime(session);
      }
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await syncSubscription(event.data.object.id);
      return;
    case "charge.refunded": {
      const charge = event.data.object;
      const pi = idOf(charge.payment_intent);
      if (charge.refunded && pi) await revokeLifetimeForPaymentIntent(pi);
      return;
    }
    case "charge.dispute.created": {
      const pi = idOf(event.data.object.payment_intent);
      if (pi) await revokeLifetimeForPaymentIntent(pi);
      return;
    }
    default:
      return;
  }
}
