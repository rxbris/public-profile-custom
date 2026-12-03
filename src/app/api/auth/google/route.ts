import { NextResponse, type NextRequest } from "next/server";
import { secureCookies } from "@/lib/auth";
import { GOOGLE_STATE_COOKIE, googleAuthUrl, googleConfigured, newOAuthState } from "@/lib/google-oauth";

/**
 * Início do "Continuar com Google": gera state/PKCE/nonce de uso único, guarda num cookie httpOnly
 * de 10 min (SameSite=Lax para voltar junto com o redirecionamento do Google) e manda para o Google.
 */
export function GET(request: NextRequest) {
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/login?erro=google_indisponivel", request.url));
  }
  const state = newOAuthState();
  const response = NextResponse.redirect(googleAuthUrl(request.nextUrl.origin, state));
  response.cookies.set(GOOGLE_STATE_COOKIE, JSON.stringify(state), {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
