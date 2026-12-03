import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, secureCookies, sessionCookieOptions, signSession } from "@/lib/auth";
import {
  exchangeGoogleCode,
  GOOGLE_SIGNUP_COOKIE,
  GOOGLE_SIGNUP_TTL_S,
  GOOGLE_STATE_COOKIE,
  googleConfigured,
  signGoogleSignup,
  type OAuthState,
} from "@/lib/google-oauth";
import { isBanActive } from "@/lib/roles";

/**
 * Volta do Google. Três destinos:
 *  - conta já vinculada a este Google (googleId)    -> entra direto (sem código: o Google já verificou);
 *  - conta existente com o mesmo e-mail confirmado  -> vincula o Google a ela e entra;
 *  - ninguém com esse Google/e-mail                 -> /login/google para escolher o nome de usuário.
 *
 * O cookie de sessão é SameSite=Strict: numa navegação que veio do Google ele seria gravado, mas não
 * enviado no redirecionamento seguinte. Por isso a resposta é uma página mínima que navega sozinha
 * (a nova navegação parte do nosso site e leva o cookie).
 */

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function readState(raw: string | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<OAuthState>;
    return typeof s.state === "string" && typeof s.verifier === "string" && typeof s.nonce === "string"
      ? (s as OAuthState)
      : null;
  } catch {
    return null;
  }
}

/** Página que navega para `path` (caminho interno fixo) partindo do próprio site. */
function sameSiteRedirect(path: "/customize" | "/login/google" | `/login?erro=${string}`): NextResponse {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${path}"><title>Entrando…</title></head><body style="background:#0a0a0a;color:#a3a3a3;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0">Entrando…</body></html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

type ErrorCode = "google_indisponivel" | "google_cancelado" | "google_expirado" | "google_conflito" | "google_falhou" | "banido";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const saved = readState(request.cookies.get(GOOGLE_STATE_COOKIE)?.value);

  const finish = (res: NextResponse) => {
    // O state é de uso único: some em qualquer desfecho.
    res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  };
  const fail = (code: ErrorCode) => finish(sameSiteRedirect(`/login?erro=${code}`));

  if (!googleConfigured()) return fail("google_indisponivel");
  if (params.get("error")) return fail("google_cancelado");

  const code = params.get("code");
  const state = params.get("state");
  if (!saved || !code || !state || !sameText(state, saved.state)) return fail("google_expirado");

  try {
    const identity = await exchangeGoogleCode(request.nextUrl.origin, code, saved);

    const select = { id: true, tokenVersion: true, googleId: true, bannedAt: true, banExpiresAt: true };
    let user = await prisma.user.findUnique({ where: { googleId: identity.sub }, select });

    if (!user) {
      const byEmail = await prisma.user.findUnique({ where: { email: identity.email }, select });
      if (byEmail && byEmail.googleId) return fail("google_conflito"); // e-mail de conta ligada a OUTRO Google
      if (byEmail) {
        // E-mail confirmado dos dois lados (código no nosso site e verificação do Google): vincula.
        await prisma.user.updateMany({ where: { id: byEmail.id, googleId: null }, data: { googleId: identity.sub } });
        user = byEmail;
      }
    }

    if (!user) {
      const res = sameSiteRedirect("/login/google");
      res.cookies.set(GOOGLE_SIGNUP_COOKIE, await signGoogleSignup(identity), {
        httpOnly: true,
        secure: secureCookies(),
        sameSite: "lax",
        path: "/",
        maxAge: GOOGLE_SIGNUP_TTL_S,
      });
      return finish(res);
    }

    if (isBanActive(user)) return fail("banido");

    const res = sameSiteRedirect("/customize");
    res.cookies.set(SESSION_COOKIE, await signSession(user.id, user.tokenVersion), sessionCookieOptions());
    return finish(res);
  } catch (err) {
    console.error("[google callback]", err);
    return fail("google_falhou");
  }
}
