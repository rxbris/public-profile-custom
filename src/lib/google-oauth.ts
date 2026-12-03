import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";

/**
 * Login com Google direto (OAuth 2.0 + OpenID Connect, fluxo "authorization code" com PKCE),
 * sem bibliotecas nem serviços intermediários. Variáveis: GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET
 * (Google Cloud Console > APIs e serviços > Credenciais > ID do cliente OAuth, tipo "Aplicativo da Web").
 * URI de redirecionamento autorizada: <site>/api/auth/google/callback
 */

export const GOOGLE_STATE_COOKIE = "g_oauth";
export const GOOGLE_SIGNUP_COOKIE = "g_signup";
export const GOOGLE_SIGNUP_TTL_S = 15 * 60;

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export function googleConfigured(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}

/** GOOGLE_REDIRECT_URI fixa o endereço (ex.: atrás de proxy); sem ela, usa a origem da requisição. */
export function googleRedirectUri(origin: string): string {
  return process.env.GOOGLE_REDIRECT_URI ?? `${origin.replace(/\/+$/, "")}/api/auth/google/callback`;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export type OAuthState = { state: string; verifier: string; nonce: string };

/** Valores de uso único que amarram a ida ao Google com a volta (CSRF, PKCE e replay do id_token). */
export function newOAuthState(): OAuthState {
  return { state: b64url(randomBytes(32)), verifier: b64url(randomBytes(48)), nonce: b64url(randomBytes(32)) };
}

export function googleAuthUrl(origin: string, s: OAuthState): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state: s.state,
    nonce: s.nonce,
    code_challenge: b64url(createHash("sha256").update(s.verifier).digest()),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH_URL}?${params}`;
}

export type GoogleIdentity = { sub: string; email: string; name: string | null };

/** Troca o código pelo id_token e valida assinatura, emissor, audiência, nonce e e-mail verificado. */
export async function exchangeGoogleCode(origin: string, code: string, s: OAuthState): Promise<GoogleIdentity> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: googleRedirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: s.verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google token HTTP ${res.status}`);
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) throw new Error("Google: resposta sem id_token");

  const { payload } = await jwtVerify(id_token, JWKS, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: process.env.GOOGLE_CLIENT_ID!,
  });
  if (payload.nonce !== s.nonce) throw new Error("Google: nonce inválido");
  if (payload.email_verified !== true) throw new Error("Google: e-mail não verificado");
  if (typeof payload.sub !== "string" || typeof payload.email !== "string") throw new Error("Google: id_token incompleto");

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" ? payload.name.slice(0, 64) : null,
  };
}

// ---------------------------------------------------------------------------
// Cadastro pelo Google: entre a volta do Google e a escolha do nome de usuário, a identidade
// fica num JWT assinado (cookie httpOnly de 15 min). Ninguém consegue forjar ou trocar o e-mail.
// ---------------------------------------------------------------------------

const SIGNUP_AUDIENCE = "google-signup";

function secret(): Uint8Array {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be set and have at least 32 characters.");
  return new TextEncoder().encode(value);
}

export async function signGoogleSignup(identity: GoogleIdentity): Promise<string> {
  return new SignJWT({ email: identity.email, name: identity.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.sub)
    .setIssuer("biolink")
    .setAudience(SIGNUP_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${GOOGLE_SIGNUP_TTL_S}s`)
    .sign(secret());
}

export async function readGoogleSignup(token: string | undefined): Promise<GoogleIdentity | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), {
      algorithms: ["HS256"],
      issuer: "biolink",
      audience: SIGNUP_AUDIENCE,
    });
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return { sub: payload.sub, email: payload.email, name: typeof payload.name === "string" ? payload.name : null };
  } catch {
    return null;
  }
}
