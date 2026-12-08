import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/billing-sync";

/**
 * Webhook do Stripe: a ÚNICA porta que concede ou tira Premium pago.
 *  - a assinatura do Stripe é conferida sobre o corpo cru (req.text()), antes de qualquer coisa;
 *  - cada evento é aplicado uma vez só (tabela StripeEvent); o processamento também é idempotente,
 *    então um reenvio no meio de uma falha não duplica nada;
 *  - erro ao processar devolve 500, e o Stripe tenta de novo mais tarde.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !process.env.STRIPE_SECRET_KEY) return new Response("Pagamentos desativados.", { status: 503 });
  if (!signature) return new Response("Assinatura ausente.", { status: 400 });

  const body = await req.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(body, signature, secret);
  } catch {
    return new Response("Assinatura inválida.", { status: 400 });
  }

  const seen = await prisma.stripeEvent.findUnique({ where: { id: event.id }, select: { id: true } });
  if (seen) return Response.json({ received: true, duplicate: true });

  try {
    await handleStripeEvent(event);
  } catch (err) {
    console.error("[stripe webhook]", event.type, event.id, err);
    return new Response("Erro ao processar.", { status: 500 });
  }

  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch (err) {
    // Outro reenvio simultâneo já registrou o mesmo evento: tudo certo.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
  return Response.json({ received: true });
}
