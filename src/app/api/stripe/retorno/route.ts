import type { NextRequest } from "next/server";

/**
 * Volta do Stripe (checkout e portal) para o painel.
 *
 * O cookie de sessão é SameSite=Strict: numa navegação que vem do Stripe ele não é enviado, e o
 * painel acharia que a pessoa saiu da conta. Por isso o Stripe devolve para cá, e esta página mínima
 * navega sozinha para o painel: a nova navegação parte do nosso site e leva o cookie. Só destinos
 * fixos (nada vindo da URL é usado como endereço).
 */
const DESTINOS = {
  sucesso: "/customize?checkout=sucesso#premium",
  painel: "/customize#premium",
} as const;

export function GET(request: NextRequest) {
  const destino = request.nextUrl.searchParams.get("para") === "sucesso" ? DESTINOS.sucesso : DESTINOS.painel;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${destino}"><title>Voltando…</title></head><body style="background:#0a0a0a;color:#a3a3a3;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0">Voltando para o painel…</body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
