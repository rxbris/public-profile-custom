import "server-only";
import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { Prisma, type AuthChallenge, type ChallengePurpose } from "@prisma/client";
import { prisma } from "@/lib/db";
import { codeEmail, sendMail, type CodeEmailKind } from "@/lib/email";
import { consumeRateLimit, hashKey } from "@/lib/rate-limit";

/**
 * Códigos de verificação de 6 dígitos enviados por e-mail.
 *
 * Regras (valem no servidor, independente do cliente):
 *  - o código nunca é gravado em texto: só um HMAC com o JWT_SECRET (vazamento do banco não revela códigos);
 *  - vale 10 minutos e aceita no máximo 5 tentativas (contadas de forma atômica no banco);
 *  - reenvio só depois de 60 s e no máximo 5 envios por desafio;
 *  - cada e-mail recebe no máximo 8 códigos por hora (ninguém usa o site para mandar spam a terceiros);
 *  - um desafio novo invalida o anterior do mesmo tipo para a mesma conta/e-mail;
 *  - depois de usado, o desafio é consumido e não vale de novo.
 */

export const CODE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60_000;
const MAX_SENDS = 5;
const MAIL_LIMIT = { max: 8, windowMs: 60 * 60_000 };

type Fail = { ok: false; error: string };

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be set and have at least 32 characters.");
  return value;
}

export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** HMAC amarrado ao desafio e ao "slot" (código do e-mail atual x do e-mail novo). */
export function hashCode(challengeId: string, code: string, slot: "a" | "b" = "a"): string {
  return createHmac("sha256", secret()).update(`${slot}:${challengeId}:${code}`).digest("base64url");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const KIND: Record<ChallengePurpose, CodeEmailKind> = {
  SIGNUP: "signup",
  LOGIN: "login",
  PASSWORD_CHANGE: "password_change",
  PASSWORD_RESET: "password_reset",
  EMAIL_ADD: "email_add",
  EMAIL_CHANGE: "email_change_old",
};

async function allowMail(email: string): Promise<Fail | null> {
  const limit = await consumeRateLimit(`mail:${hashKey(email)}`, MAIL_LIMIT.max, MAIL_LIMIT.windowMs);
  return limit.allowed
    ? null
    : { ok: false, error: `Muitos códigos enviados para este e-mail. Tente novamente em ${Math.ceil(limit.retryAfter / 60)} min.` };
}

type Delivery = { email: string; code: string; kind: CodeEmailKind };

async function deliver(list: Delivery[], username?: string): Promise<void> {
  await Promise.all(list.map((d) => sendMail({ to: d.email, ...codeEmail(d.kind, d.code, username) })));
}

export type CreateChallengeInput = {
  purpose: ChallengePurpose;
  userId: string | null;
  /** Para onde vai o código principal. */
  email: string;
  /** Troca de e-mail: segundo código, enviado ao e-mail novo. */
  secondEmail?: string;
  payload?: Prisma.InputJsonValue;
  /** Só para a saudação do e-mail. */
  username?: string;
};

export async function createChallenge(input: CreateChallengeInput): Promise<{ ok: true; id: string } | Fail> {
  for (const email of [input.email, input.secondEmail]) {
    if (!email) continue;
    const blocked = await allowMail(email);
    if (blocked) return blocked;
  }

  const now = new Date();
  // Limpeza oportunista (barata, coberta pelo índice de expiresAt) + invalida o desafio anterior do mesmo tipo.
  await prisma.authChallenge.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
  await prisma.authChallenge.updateMany({
    where: {
      purpose: input.purpose,
      consumedAt: null,
      ...(input.userId ? { userId: input.userId } : { userId: null, email: input.email }),
    },
    data: { consumedAt: now },
  });

  const id = randomUUID();
  const code = generateCode();
  const second = input.secondEmail ? generateCode() : null;

  await prisma.authChallenge.create({
    data: {
      id,
      purpose: input.purpose,
      userId: input.userId,
      email: input.email,
      codeHash: hashCode(id, code, "a"),
      secondCodeHash: second ? hashCode(id, second, "b") : null,
      payload: input.payload ?? Prisma.JsonNull,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    },
  });

  const list: Delivery[] = [{ email: input.email, code, kind: KIND[input.purpose] }];
  if (input.secondEmail && second) list.push({ email: input.secondEmail, code: second, kind: "email_change_new" });

  try {
    await deliver(list, input.username);
  } catch (err) {
    // Sem e-mail entregue o desafio não serve para nada: some do banco e o usuário vê um erro claro.
    await prisma.authChallenge.delete({ where: { id } }).catch(() => {});
    console.error("[auth-challenge] falha ao enviar e-mail:", err);
    return { ok: false, error: "Não foi possível enviar o e-mail agora. Tente novamente em instantes." };
  }
  return { ok: true, id };
}

type Scope = { purposes: ChallengePurpose[]; userId?: string | null };

function inScope(ch: Pick<AuthChallenge, "purpose" | "userId">, scope: Scope): boolean {
  if (!scope.purposes.includes(ch.purpose)) return false;
  return scope.userId === undefined || ch.userId === scope.userId;
}

/** Gera códigos novos para o mesmo desafio (reseta tentativas e validade). */
export async function resendChallenge(
  id: string,
  scope: Scope,
  username?: string,
): Promise<{ ok: true; message: string } | (Fail & { notFound?: true })> {
  const ch = await prisma.authChallenge.findUnique({ where: { id } });
  const now = Date.now();
  if (!ch) return { ok: false, error: "Este código não vale mais. Recomece a operação.", notFound: true };
  if (!inScope(ch, scope) || ch.consumedAt) {
    return { ok: false, error: "Este código não vale mais. Recomece a operação." };
  }
  const wait = ch.lastSentAt.getTime() + RESEND_COOLDOWN_MS - now;
  if (wait > 0) return { ok: false, error: `Aguarde ${Math.ceil(wait / 1000)}s para reenviar.` };
  if (ch.sendCount >= MAX_SENDS) return { ok: false, error: "Limite de reenvios atingido. Recomece a operação." };

  const secondEmail = ch.purpose === "EMAIL_CHANGE" ? readNewEmail(ch.payload) : null;
  for (const email of [ch.email, secondEmail]) {
    if (!email) continue;
    const blocked = await allowMail(email);
    if (blocked) return blocked;
  }

  const code = generateCode();
  const second = secondEmail ? generateCode() : null;
  // Condicionado ao lastSentAt lido: dois cliques simultâneos não geram dois envios.
  const updated = await prisma.authChallenge.updateMany({
    where: { id, consumedAt: null, lastSentAt: ch.lastSentAt },
    data: {
      codeHash: hashCode(id, code, "a"),
      secondCodeHash: second ? hashCode(id, second, "b") : null,
      attempts: 0,
      sendCount: { increment: 1 },
      lastSentAt: new Date(now),
      expiresAt: new Date(now + CODE_TTL_MS),
    },
  });
  if (updated.count === 0) return { ok: false, error: "Aguarde alguns segundos para reenviar." };

  const list: Delivery[] = [{ email: ch.email, code, kind: KIND[ch.purpose] }];
  if (secondEmail && second) list.push({ email: secondEmail, code: second, kind: "email_change_new" });
  try {
    await deliver(list, username);
  } catch (err) {
    console.error("[auth-challenge] falha ao reenviar e-mail:", err);
    return { ok: false, error: "Não foi possível enviar o e-mail agora. Tente novamente em instantes." };
  }
  return { ok: true, message: "Enviamos um novo código." };
}

function readNewEmail(payload: Prisma.JsonValue): string | null {
  if (payload && typeof payload === "object" && !Array.isArray(payload) && typeof payload.newEmail === "string") {
    return payload.newEmail;
  }
  return null;
}

/**
 * Confere o código e, se certo, consome o desafio (uso único). Cada chamada gasta uma tentativa
 * ANTES da comparação, numa escrita atômica: requisições paralelas não ganham tentativas extras.
 */
export async function verifyChallenge(
  id: string,
  code: string,
  scope: Scope,
  secondCode?: string,
): Promise<{ ok: true; challenge: AuthChallenge } | Fail> {
  const now = new Date();
  const [ch] = await prisma.authChallenge.updateManyAndReturn({
    where: {
      id,
      purpose: { in: scope.purposes },
      consumedAt: null,
      expiresAt: { gt: now },
      attempts: { lt: MAX_ATTEMPTS },
      ...(scope.userId !== undefined ? { userId: scope.userId } : {}),
    },
    data: { attempts: { increment: 1 } },
  });

  if (!ch) {
    const current = await prisma.authChallenge.findUnique({
      where: { id },
      select: { purpose: true, userId: true, attempts: true, expiresAt: true, consumedAt: true },
    });
    if (current && inScope(current, scope) && !current.consumedAt && current.attempts >= MAX_ATTEMPTS) {
      return { ok: false, error: "Tentativas esgotadas. Peça um novo código." };
    }
    return { ok: false, error: "Código expirado. Peça um novo código." };
  }

  const firstOk = sameHash(hashCode(id, code, "a"), ch.codeHash);
  const secondOk = ch.secondCodeHash === null || (!!secondCode && sameHash(hashCode(id, secondCode, "b"), ch.secondCodeHash));
  if (!firstOk || !secondOk) {
    const left = MAX_ATTEMPTS - ch.attempts;
    return {
      ok: false,
      error: left > 0 ? `Código incorreto. ${left} tentativa${left === 1 ? "" : "s"} restante${left === 1 ? "" : "s"}.` : "Tentativas esgotadas. Peça um novo código.",
    };
  }

  const consumed = await prisma.authChallenge.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: now } });
  if (consumed.count === 0) return { ok: false, error: "Este código já foi usado." };
  return { ok: true, challenge: ch };
}

/** Segundos até poder reenviar (para o contador da tela). */
export function resendWaitSeconds(): number {
  return Math.ceil(RESEND_COOLDOWN_MS / 1000);
}
