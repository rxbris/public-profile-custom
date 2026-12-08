import "server-only";
import { headers } from "next/headers";
import Stripe from "stripe";
import { PLANS, type PlanId } from "@/lib/billing";

/**
 * Cliente do Stripe, criado só quando usado (o build e as páginas sem pagamento não precisam da chave).
 * Teste x produção é só a chave: sk_test_... no desenvolvimento, sk_live_... na Vercel.
 */
let client: Stripe | null = null;

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY não definida.");
  client ??= new Stripe(key, { appInfo: { name: "mypfp.me" }, maxNetworkRetries: 2 });
  return client;
}

/**
 * Endereço público do site, para as páginas de retorno do checkout e do portal. Em produção vem da
 * configuração (SITE_URL ou o domínio da Vercel), nunca da requisição. Só sem nenhum dos dois, no
 * desenvolvimento, usa o endereço aberto no navegador (ex.: localhost:3100).
 */
export async function siteUrl(): Promise<string> {
  const configured =
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (configured) return configured.replace(/\/+$/, "");

  const host = (await headers()).get("host");
  if (process.env.NODE_ENV !== "production" && host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    return `http://${host}`;
  }
  return "http://localhost:3000";
}

/** Id do preço de cada plano, achado pela lookup key (criada por `npm run stripe:setup`). */
const priceCache = new Map<PlanId, { id: string; at: number }>();
const PRICE_TTL_MS = 10 * 60 * 1000;

export async function priceIdFor(plan: PlanId): Promise<string> {
  const cached = priceCache.get(plan);
  if (cached && Date.now() - cached.at < PRICE_TTL_MS) return cached.id;

  const { lookupKey, recurring } = PLANS[plan];
  const { data } = await stripe().prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  const price = data[0];
  if (!price) throw new Error(`Preço "${lookupKey}" não existe no Stripe. Rode npm run stripe:setup.`);
  if (Boolean(price.recurring) !== recurring) throw new Error(`Preço "${lookupKey}" com tipo errado no Stripe.`);

  priceCache.set(plan, { id: price.id, at: Date.now() });
  return price.id;
}
