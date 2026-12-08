/**
 * Cria (ou confere) no Stripe os produtos e preços dos planos Premium:
 *
 *   npm run stripe:setup
 *
 * Usa a STRIPE_SECRET_KEY do .env: com sk_test_ cria no modo de teste, com sk_live_ na conta real.
 * Pode rodar quantas vezes quiser. Se o valor de um plano mudou em src/lib/billing.ts, cria um preço
 * novo e passa a lookup key para ele (quem já assina continua no preço antigo até cancelar).
 */
import Stripe from "stripe";
import { PLANS, PLAN_IDS, formatBRL } from "../src/lib/billing";

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Defina STRIPE_SECRET_KEY no .env.");
  const stripe = new Stripe(key);
  console.log(key.startsWith("sk_live_") ? "Modo: PRODUÇÃO (cobranças reais)" : "Modo: teste");

  for (const id of PLAN_IDS) {
    const plan = PLANS[id];
    const { data } = await stripe.prices.list({ lookup_keys: [plan.lookupKey], expand: ["data.product"], limit: 1 });
    const current = data[0];
    const sameAmount =
      current?.active && current.unit_amount === plan.amountCents && current.currency === "brl" && Boolean(current.recurring) === plan.recurring;

    if (sameAmount) {
      console.log(`OK  ${plan.name}: R$ ${formatBRL(plan.amountCents)} (${current.id})`);
      continue;
    }

    const product =
      current && typeof current.product !== "string" && !("deleted" in current.product && current.product.deleted)
        ? current.product.id
        : (await stripe.products.create({ name: plan.name, metadata: { plan: id } })).id;

    const price = await stripe.prices.create({
      product,
      currency: "brl",
      unit_amount: plan.amountCents,
      ...(plan.recurring ? { recurring: { interval: "month" as const } } : {}),
      lookup_key: plan.lookupKey,
      transfer_lookup_key: true,
      metadata: { plan: id },
    });
    if (current) await stripe.prices.update(current.id, { active: false });
    console.log(`NOVO ${plan.name}: R$ ${formatBRL(plan.amountCents)} (${price.id})`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
