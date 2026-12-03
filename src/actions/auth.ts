"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  clearSessionCookie,
  hashPassword,
  revokeSessions,
  setSessionCookie,
  signSession,
  verifyPassword,
  verifySession,
} from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { createChallenge, resendChallenge, verifyChallenge } from "@/lib/auth-challenge";
import { maskEmail, sendSecurityNotice } from "@/lib/email";
import { GOOGLE_SIGNUP_COOKIE, readGoogleSignup } from "@/lib/google-oauth";
import { consumeRateLimit, hashKey, trustedClientIp } from "@/lib/rate-limit";
import { banMessage, isBanActive } from "@/lib/roles";
import { forgetTrustedDevices, isTrustedDevice, trustThisDevice } from "@/lib/trusted-device";
import { isReservedUsername, normalizeUsername } from "@/lib/usernames";
import {
  fieldErrorsOf,
  idSchema,
  loginIdentifierSchema,
  resetPasswordSchema,
  signupSchema,
  usernameSchema,
  verifyCodeSchema,
} from "@/lib/validators";
import type { ActionResult } from "@/types";

/** Próximo passo depois de enviar o formulário: digitar o código que chegou no e-mail. */
export type CodeStep = { challengeId: string; maskedEmail: string | null };

const AFTER_LOGIN = "/customize";

// Por IP: 5 tentativas/minuto. Por conta: 10 tentativas/15 min (freia força bruta distribuída em
// vários IPs sem permitir que um único atacante bloqueie o login de todo mundo).
const IP_LIMIT = { max: 5, windowMs: 60_000 };
const ACCOUNT_LIMIT = { max: 10, windowMs: 15 * 60_000 };
// Conferência de códigos por IP (cada desafio já tem 5 tentativas; isto freia quem abre muitos desafios).
const CODE_IP_LIMIT = { max: 20, windowMs: 10 * 60_000 };
const SIGNUP_IP_LIMIT = { max: 10, windowMs: 60 * 60_000 };
const RESET_IP_LIMIT = { max: 5, windowMs: 15 * 60_000 };
const USERNAME_CHECK_LIMIT = { max: 60, windowMs: 60_000 };

type Limit = { key: string; max: number; windowMs: number };

/** Aplica os limites dados. Sem IP confiável não existe chave por IP (nunca uma chave global). */
async function limited(keys: Limit[]): Promise<string | null> {
  const results = await Promise.all(keys.map((k) => consumeRateLimit(k.key, k.max, k.windowMs)));
  const blocked = results.find((r) => !r.allowed);
  return blocked ? `Muitas tentativas. Tente novamente em ${blocked.retryAfter}s.` : null;
}

async function ipKey(prefix: string, limit: { max: number; windowMs: number }): Promise<Limit[]> {
  const ip = await trustedClientIp();
  return ip ? [{ key: `${prefix}:ip:${hashKey(ip)}`, ...limit }] : [];
}

const loginSelect = {
  id: true,
  username: true,
  email: true,
  passwordHash: true,
  tokenVersion: true,
  bannedAt: true,
  banExpiresAt: true,
  banReason: true,
} satisfies Prisma.UserSelect;

/** Login por e-mail (tem "@") ou por nome de usuário, sem diferenciar maiúsculas. */
async function findUserForLogin(identifier: string) {
  if (identifier.includes("@")) {
    return prisma.user.findUnique({ where: { email: identifier.toLowerCase() }, select: loginSelect });
  }
  if (!usernameSchema.safeParse(identifier).success) return null;
  const matches = await prisma.user.findMany({
    where: { username: { equals: identifier, mode: "insensitive" } },
    select: loginSelect,
    take: 2,
  });
  // Duplicatas antigas ("Admin"/"admin"): exige o casing exato.
  if (matches.length <= 1) return matches[0] ?? null;
  return matches.find((u) => u.username === identifier) ?? null;
}

/** Cria a sessão; com `trust`, marca o navegador como confiável por 30 dias. */
async function startSession(userId: string, tokenVersion: number, trust: boolean): Promise<void> {
  await setSessionCookie(await signSession(userId, tokenVersion));
  if (trust) await trustThisDevice(userId);
}

type WithRedirect = { redirect?: string };

/** runAction captura erros; o redirect do Next precisa acontecer fora dele. */
function finish<T extends WithRedirect>(res: ActionResult<T>): ActionResult<T> {
  if (res.ok && res.data?.redirect) redirect(res.data.redirect);
  return res;
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

export async function loginAction(input: unknown): Promise<ActionResult<CodeStep & WithRedirect>> {
  const res = await runAction<CodeStep & WithRedirect>("login", async () => {
    const raw = (input ?? {}) as { identifier?: unknown };
    const identifier = typeof raw.identifier === "string" ? raw.identifier.trim().toLowerCase().slice(0, 254) : "";
    const blocked = await limited([
      { key: `login:acct:${hashKey(identifier)}`, ...ACCOUNT_LIMIT },
      ...(await ipKey("login", IP_LIMIT)),
    ]);
    if (blocked) return { ok: false, error: blocked };

    const parsed = loginIdentifierSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Usuário/e-mail ou senha inválidos." };

    const user = await findUserForLogin(parsed.data.identifier);
    // Conta sem senha (criada pelo Google) também cai aqui, com o mesmo tempo de resposta.
    const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? null);
    if (!user || !valid) return { ok: false, error: "Usuário/e-mail ou senha inválidos." };

    // Só depois da senha correta: não revela a quem não sabe a senha que a conta existe/está banida.
    if (isBanActive(user)) return { ok: false, error: banMessage(user) };

    // Conta antiga sem e-mail: entra e o painel obriga a cadastrar um. Navegador confiável: sem código.
    if (!user.email || (await isTrustedDevice(user.id))) {
      await startSession(user.id, user.tokenVersion, false);
      return { ok: true, data: { challengeId: "", maskedEmail: null, redirect: AFTER_LOGIN } };
    }

    const ch = await createChallenge({ purpose: "LOGIN", userId: user.id, email: user.email, username: user.username });
    if (!ch.ok) return ch;
    return { ok: true, data: { challengeId: ch.id, maskedEmail: maskEmail(user.email) } };
  });
  return finish(res);
}

export async function verifyLoginCode(input: unknown): Promise<ActionResult<WithRedirect>> {
  const res = await runAction<WithRedirect>("login code", async () => {
    const blocked = await limited(await ipKey("code", CODE_IP_LIMIT));
    if (blocked) return { ok: false, error: blocked };

    const parsed = verifyCodeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Verifique o código.", fieldErrors: fieldErrorsOf(parsed.error) };

    const v = await verifyChallenge(parsed.data.challengeId, parsed.data.code, { purposes: ["LOGIN"] });
    if (!v.ok) return v;

    const user = await prisma.user.findUnique({ where: { id: v.challenge.userId! }, select: loginSelect });
    if (!user) return { ok: false, error: "Conta não encontrada." };
    if (isBanActive(user)) return { ok: false, error: banMessage(user) };

    await startSession(user.id, user.tokenVersion, !!parsed.data.trustDevice);
    return { ok: true, data: { redirect: AFTER_LOGIN } };
  });
  return finish(res);
}

/** Reenvio dos fluxos sem sessão (login, cadastro, esqueci a senha). */
export async function resendCode(challengeId: unknown): Promise<ActionResult> {
  return runAction("resend code", async () => {
    const id = idSchema.safeParse(challengeId);
    if (!id.success) return { ok: false, error: "Código inválido. Recomece a operação." };
    const r = await resendChallenge(id.data, { purposes: ["LOGIN", "SIGNUP", "PASSWORD_RESET"] });
    if (r.ok) return { ok: true, message: r.message };
    // Desafio inexistente = o fictício do "esqueci a senha": responde igual a um real, sem revelar nada.
    if ("notFound" in r) return { ok: true, message: "Enviamos um novo código." };
    return r;
  });
}

// ---------------------------------------------------------------------------
// Cadastro
// ---------------------------------------------------------------------------

export type UsernameStatus = { available: boolean; message: string };

async function usernameStatus(raw: unknown): Promise<UsernameStatus> {
  const parsed = usernameSchema.safeParse(raw);
  if (!parsed.success) return { available: false, message: parsed.error.issues[0]?.message ?? "Usuário inválido." };
  const username = normalizeUsername(parsed.data);
  if (isReservedUsername(username)) return { available: false, message: "Este nome é reservado pelo site." };
  const taken = await prisma.user.findFirst({
    where: { username: { equals: username, mode: "insensitive" } },
    select: { id: true },
  });
  return taken
    ? { available: false, message: "Este usuário já existe. Escolha outro." }
    : { available: true, message: "Usuário disponível." };
}

/** Checagem ao vivo enquanto a pessoa digita. O banco (@unique) continua sendo a garantia final. */
export async function checkUsername(raw: unknown): Promise<UsernameStatus> {
  try {
    const blocked = await limited(await ipKey("ucheck", USERNAME_CHECK_LIMIT));
    if (blocked) return { available: false, message: "Muitas verificações. Aguarde um pouco." };
    return await usernameStatus(raw);
  } catch (err) {
    console.error("[check username]", err);
    return { available: false, message: "Não foi possível verificar agora." };
  }
}

const signupPayloadSchema = z.object({ username: z.string(), passwordHash: z.string() });

export async function signupAction(input: unknown): Promise<ActionResult<CodeStep>> {
  return runAction<CodeStep>("signup", async () => {
    const blocked = await limited(await ipKey("signup", SIGNUP_IP_LIMIT));
    if (blocked) return { ok: false, error: blocked };

    const parsed = signupSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }
    const username = normalizeUsername(parsed.data.username);
    const { email } = parsed.data;

    const status = await usernameStatus(username);
    if (!status.available) return { ok: false, error: status.message, fieldErrors: { username: [status.message] } };
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      const msg = "Este e-mail já está vinculado a uma conta. Entre ou use “Esqueci minha senha”.";
      return { ok: false, error: msg, fieldErrors: { email: [msg] } };
    }

    // A conta só nasce depois do código: até lá o hash da senha fica no desafio (expira em 10 min).
    const ch = await createChallenge({
      purpose: "SIGNUP",
      userId: null,
      email,
      username,
      payload: { username, passwordHash: await hashPassword(parsed.data.password) },
    });
    if (!ch.ok) return ch;
    return { ok: true, data: { challengeId: ch.id, maskedEmail: maskEmail(email) } };
  });
}

/** Tradução do erro de unicidade do Prisma: qual campo outra conta pegou primeiro. */
function uniqueTarget(err: unknown): "username" | "email" | "googleId" | null {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return null;
  const target = String((err.meta as { target?: unknown } | undefined)?.target ?? "");
  if (target.includes("email")) return "email";
  if (target.includes("google")) return "googleId";
  return "username";
}

export async function verifySignupCode(input: unknown): Promise<ActionResult<WithRedirect>> {
  const res = await runAction<WithRedirect>("signup code", async () => {
    const blocked = await limited(await ipKey("code", CODE_IP_LIMIT));
    if (blocked) return { ok: false, error: blocked };

    const parsed = verifyCodeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Verifique o código.", fieldErrors: fieldErrorsOf(parsed.error) };

    const v = await verifyChallenge(parsed.data.challengeId, parsed.data.code, { purposes: ["SIGNUP"], userId: null });
    if (!v.ok) return v;
    const data = signupPayloadSchema.parse(v.challenge.payload);

    try {
      const user = await prisma.user.create({
        data: {
          username: data.username,
          email: v.challenge.email,
          passwordHash: data.passwordHash,
          profile: { create: { displayName: data.username, bio: null, location: null } },
        },
        select: { id: true, tokenVersion: true },
      });
      await startSession(user.id, user.tokenVersion, !!parsed.data.trustDevice);
    } catch (err) {
      const field = uniqueTarget(err);
      if (field === "username") {
        return { ok: false, error: "Outra pessoa registrou este usuário enquanto você confirmava. Volte e escolha outro." };
      }
      if (field === "email") return { ok: false, error: "Este e-mail acabou de ser vinculado a outra conta." };
      throw err;
    }
    return { ok: true, data: { redirect: AFTER_LOGIN } };
  });
  return finish(res);
}

// ---------------------------------------------------------------------------
// Esqueci minha senha
// ---------------------------------------------------------------------------

/**
 * A resposta é sempre igual (exista a conta ou não): ninguém descobre por aqui quais contas existem.
 * Sem conta com e-mail, devolvemos um desafio fictício que nunca aceita código.
 */
export async function forgotPasswordAction(input: unknown): Promise<ActionResult<CodeStep>> {
  return runAction<CodeStep>("forgot password", async () => {
    const blocked = await limited(await ipKey("reset", RESET_IP_LIMIT));
    if (blocked) return { ok: false, error: blocked };

    const identifier = z
      .string()
      .trim()
      .min(1, "Informe seu usuário ou e-mail.")
      .max(254)
      .safeParse((input as { identifier?: unknown } | null)?.identifier);
    if (!identifier.success) return { ok: false, error: identifier.error.issues[0].message };

    const user = await findUserForLogin(identifier.data);
    if (user?.email && !isBanActive(user)) {
      const ch = await createChallenge({
        purpose: "PASSWORD_RESET",
        userId: user.id,
        email: user.email,
        username: user.username,
      });
      if (!ch.ok) return ch;
      return { ok: true, data: { challengeId: ch.id, maskedEmail: null } };
    }
    return { ok: true, data: { challengeId: randomUUID(), maskedEmail: null } };
  });
}

export async function resetPasswordAction(input: unknown): Promise<ActionResult> {
  return runAction("reset password", async () => {
    const blocked = await limited(await ipKey("code", CODE_IP_LIMIT));
    if (blocked) return { ok: false, error: blocked };

    const parsed = resetPasswordSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }
    const v = await verifyChallenge(parsed.data.challengeId, parsed.data.code, { purposes: ["PASSWORD_RESET"] });
    // Mensagem única: "incorreto (4 restantes)" x "expirado" revelaria se a conta existe.
    if (!v.ok) return { ok: false, error: "Código incorreto ou expirado.", fieldErrors: { code: ["Código incorreto ou expirado."] } };

    // tokenVersion++: qualquer sessão aberta (inclusive de um invasor) cai na hora.
    const user = await prisma.user.update({
      where: { id: v.challenge.userId! },
      data: { passwordHash: await hashPassword(parsed.data.newPassword), tokenVersion: { increment: 1 } },
      select: { id: true, username: true, email: true },
    });
    await forgetTrustedDevices(user.id);
    await sendSecurityNotice(user.email, "password_changed", user.username);
    return { ok: true, message: "Senha redefinida. Entre com a nova senha." };
  });
}

// ---------------------------------------------------------------------------
// Cadastro pelo Google (escolha do nome de usuário)
// ---------------------------------------------------------------------------

export async function completeGoogleSignup(input: unknown): Promise<ActionResult<WithRedirect>> {
  const res = await runAction<WithRedirect>("google signup", async () => {
    const store = await cookies();
    const identity = await readGoogleSignup(store.get(GOOGLE_SIGNUP_COOKIE)?.value);
    if (!identity) return { ok: false, error: "O tempo para concluir acabou. Entre com o Google novamente." };

    const raw = (input as { username?: unknown } | null)?.username;
    const status = await usernameStatus(raw);
    if (!status.available) return { ok: false, error: status.message, fieldErrors: { username: [status.message] } };
    const username = normalizeUsername(String(raw));

    try {
      const user = await prisma.user.create({
        data: {
          username,
          email: identity.email,
          googleId: identity.sub,
          passwordHash: null,
          profile: { create: { displayName: username, bio: null, location: null } },
        },
        select: { id: true, tokenVersion: true },
      });
      store.delete(GOOGLE_SIGNUP_COOKIE);
      await startSession(user.id, user.tokenVersion, false);
    } catch (err) {
      const field = uniqueTarget(err);
      if (field === "username") return { ok: false, error: "Este usuário acabou de ser registrado. Escolha outro." };
      if (field) return { ok: false, error: "Esta conta Google já está vinculada. Entre com o Google novamente." };
      throw err;
    }
    return { ok: true, data: { redirect: AFTER_LOGIN } };
  });
  return finish(res);
}

// ---------------------------------------------------------------------------
// Sair
// ---------------------------------------------------------------------------

/** Sair revoga a sessão no servidor (todos os dispositivos): um cookie copiado deixa de valer na hora. */
export async function logoutAction(): Promise<void> {
  const session = await verifySession();
  if (session) await revokeSessions(session.userId);
  await clearSessionCookie();
  redirect("/login");
}
