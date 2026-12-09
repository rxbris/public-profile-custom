"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword, requireAuth, setSessionCookie, signSession, verifyPassword } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { createChallenge, invalidateOpenChallenges, resendChallenge, verifyChallenge } from "@/lib/auth-challenge";
import { maskEmail, sendSecurityNotice } from "@/lib/email";
import { consumeRateLimit, hashKey } from "@/lib/rate-limit";
import { forgetTrustedDevices } from "@/lib/trusted-device";
import { revalidateProfilePages } from "@/lib/revalidate";
import { normalizeUsername, nextUsernameChangeAt, USERNAME_CHANGE_COOLDOWN_DAYS } from "@/lib/usernames";
import { usernameStatus } from "@/lib/username-status";
import {
  changeEmailSchema,
  changeUsernameSchema,
  changePasswordSchema,
  confirmEmailChangeSchema,
  fieldErrorsOf,
  idSchema,
  passwordMatchesIdentity,
  setPasswordSchema,
  verifyCodeSchema,
} from "@/lib/validators";
import type { ActionResult } from "@/types";

/**
 * Segurança da própria conta (qualquer conta logada). A conta é sempre a da sessão, nunca um id vindo
 * do cliente, e toda mudança sensível só vale depois de um código enviado ao e-mail da conta.
 */

export type AccountCodeStep = { challengeId: string; maskedEmail: string; maskedNewEmail?: string };

// Por conta: 5 pedidos/15 min. Freia quem pegou uma sessão aberta e tenta adivinhar a senha atual.
const REQUEST_LIMIT = { max: 5, windowMs: 15 * 60_000 };
const CONFIRM_LIMIT = { max: 15, windowMs: 15 * 60_000 };

async function limitedFor(kind: string, userId: string, limit: { max: number; windowMs: number }) {
  const r = await consumeRateLimit(`${kind}:${hashKey(userId)}`, limit.max, limit.windowMs);
  return r.allowed ? null : `Muitas tentativas. Tente novamente em ${r.retryAfter}s.`;
}

const accountSelect = { id: true, username: true, email: true, passwordHash: true } as const;

// ---------------------------------------------------------------------------
// Senha: pedido (confere a senha atual e manda o código) e confirmação (código)
// ---------------------------------------------------------------------------

const passwordPayload = z.object({ newHash: z.string(), oldHash: z.string().nullable() });

export async function requestPasswordChange(input: unknown): Promise<ActionResult<AccountCodeStep>> {
  return runAction<AccountCodeStep>("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("pwchange", session.userId, REQUEST_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: accountSelect });
    if (!user) return { ok: false, error: "Sessão expirada. Faça login novamente." };
    if (!user.email) return { ok: false, error: "Cadastre um e-mail na conta antes de trocar a senha." };

    // Conta criada pelo Google ainda sem senha: define a primeira (sem "senha atual").
    let newPassword: string;
    if (user.passwordHash) {
      const parsed = changePasswordSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
      }
      if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
        return { ok: false, error: "Senha atual incorreta.", fieldErrors: { currentPassword: ["Senha atual incorreta."] } };
      }
      newPassword = parsed.data.newPassword;
    } else {
      const raw = (input ?? {}) as Record<string, unknown>;
      const parsed = setPasswordSchema.safeParse({ newPassword: raw.newPassword, confirmPassword: raw.confirmPassword });
      if (!parsed.success) {
        return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
      }
      newPassword = parsed.data.newPassword;
    }
    if (passwordMatchesIdentity(newPassword, user.username, user.email)) {
      const msg = "A senha não pode ser igual ao usuário ou ao e-mail.";
      return { ok: false, error: msg, fieldErrors: { newPassword: [msg] } };
    }

    // O hash novo fica no desafio até o código chegar; o antigo trava a troca contra corridas.
    const { passwordHash: oldHash } = user;
    const ch = await createChallenge({
      purpose: "PASSWORD_CHANGE",
      userId: user.id,
      email: user.email,
      username: user.username,
      payload: async () => ({ newHash: await hashPassword(newPassword), oldHash }),
    });
    if (!ch.ok) return ch;
    return { ok: true, data: { challengeId: ch.id, maskedEmail: maskEmail(user.email) } };
  });
}

export async function confirmPasswordChange(input: unknown): Promise<ActionResult> {
  return runAction("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("pwconfirm", session.userId, CONFIRM_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const parsed = verifyCodeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Verifique o código.", fieldErrors: fieldErrorsOf(parsed.error) };

    const v = await verifyChallenge(parsed.data.challengeId, parsed.data.code, {
      purposes: ["PASSWORD_CHANGE"],
      userId: session.userId,
    });
    if (!v.ok) return v;
    const { newHash, oldHash } = passwordPayload.parse(v.challenge.payload);

    // Grava o hash novo e revoga as sessões na mesma escrita; o where pelo hash antigo impede
    // que outra troca concluída no meio do caminho seja sobrescrita.
    const updated = await prisma.user.updateManyAndReturn({
      where: { id: session.userId, passwordHash: oldHash },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
      select: { tokenVersion: true, email: true, username: true },
    });
    if (updated.length === 0) return { ok: false, error: "A senha foi alterada em outra sessão. Faça login novamente." };

    await forgetTrustedDevices(session.userId);
    // Códigos pedidos antes da troca (ex.: troca de e-mail) não valem mais.
    await invalidateOpenChallenges(session.userId);
    await setSessionCookie(await signSession(session.userId, updated[0].tokenVersion));
    await sendSecurityNotice(updated[0].email, "password_changed", updated[0].username);
    revalidatePath("/customize");
    return { ok: true, message: "Senha alterada. As outras sessões foram desconectadas." };
  });
}

// ---------------------------------------------------------------------------
// E-mail: cadastrar o primeiro (conta antiga) ou trocar (código no atual E no novo)
// ---------------------------------------------------------------------------

const emailPayload = z.object({ newEmail: z.string() });

export async function requestEmailChange(input: unknown): Promise<ActionResult<AccountCodeStep>> {
  return runAction<AccountCodeStep>("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("emailchange", session.userId, REQUEST_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const parsed = changeEmailSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: accountSelect });
    if (!user) return { ok: false, error: "Sessão expirada. Faça login novamente." };

    const { newEmail, currentPassword } = parsed.data;
    // Trocar um e-mail existente exige a senha (quando a conta tem uma), além dos dois códigos.
    if (user.email && user.passwordHash && !(await verifyPassword(currentPassword, user.passwordHash))) {
      return { ok: false, error: "Senha atual incorreta.", fieldErrors: { currentPassword: ["Senha atual incorreta."] } };
    }
    if (newEmail === user.email) {
      return { ok: false, error: "Este já é o e-mail da conta.", fieldErrors: { newEmail: ["Este já é o e-mail da conta."] } };
    }
    if (await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } })) {
      const msg = "Este e-mail já está vinculado a outra conta.";
      return { ok: false, error: msg, fieldErrors: { newEmail: [msg] } };
    }

    const ch = user.email
      ? await createChallenge({
          purpose: "EMAIL_CHANGE",
          userId: user.id,
          email: user.email,
          secondEmail: newEmail,
          username: user.username,
          payload: { newEmail },
        })
      : await createChallenge({
          purpose: "EMAIL_ADD",
          userId: user.id,
          email: newEmail,
          username: user.username,
          payload: { newEmail },
        });
    if (!ch.ok) return ch;
    return {
      ok: true,
      data: user.email
        ? { challengeId: ch.id, maskedEmail: maskEmail(user.email), maskedNewEmail: maskEmail(newEmail) }
        : { challengeId: ch.id, maskedEmail: maskEmail(newEmail) },
    };
  });
}

export async function confirmEmailChange(input: unknown): Promise<ActionResult> {
  return runAction("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("emailconfirm", session.userId, CONFIRM_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const parsed = confirmEmailChangeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Verifique os códigos.", fieldErrors: fieldErrorsOf(parsed.error) };

    const v = await verifyChallenge(
      parsed.data.challengeId,
      parsed.data.code,
      { purposes: ["EMAIL_ADD", "EMAIL_CHANGE"], userId: session.userId },
      parsed.data.newEmailCode,
    );
    if (!v.ok) return v;
    const { newEmail } = emailPayload.parse(v.challenge.payload);
    const isChange = v.challenge.purpose === "EMAIL_CHANGE";
    // Trava contra corrida: só troca se o e-mail ainda for o mesmo de quando o código foi pedido.
    const expected = isChange ? v.challenge.email : null;

    try {
      // Troca de e-mail = troca de identidade da conta: derruba as outras sessões (tokenVersion++) e
      // desvincula o Google antigo (o dono daquele Google não entra mais por ele). Cadastrar o primeiro
      // e-mail (EMAIL_ADD) não mexe em nada disso.
      const updated = await prisma.user.updateManyAndReturn({
        where: { id: session.userId, email: expected },
        data: isChange ? { email: newEmail, googleId: null, tokenVersion: { increment: 1 } } : { email: newEmail },
        select: { username: true, tokenVersion: true },
      });
      if (updated.length === 0) return { ok: false, error: "O e-mail da conta mudou no meio do caminho. Recomece." };
      await invalidateOpenChallenges(session.userId);
      if (isChange) {
        await forgetTrustedDevices(session.userId);
        await setSessionCookie(await signSession(session.userId, updated[0].tokenVersion));
        await sendSecurityNotice(expected, "email_changed", updated[0].username);
      }
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        return { ok: false, error: "Este e-mail acabou de ser vinculado a outra conta." };
      }
      throw err;
    }

    revalidatePath("/customize");
    return {
      ok: true,
      message: isChange
        ? "E-mail alterado. As outras sessões e o login pelo Google antigo foram desconectados."
        : "E-mail confirmado e vinculado à conta.",
    };
  });
}

// ---------------------------------------------------------------------------
// Nome de usuário: o do login E o do endereço do perfil (/<usuário>). Só vale com o código do e-mail.
// ---------------------------------------------------------------------------

export type UsernameCodeStep = AccountCodeStep & { newUsername: string };

const usernamePayload = z.object({ newUsername: z.string(), oldUsername: z.string() });

const formatDay = (d: Date) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(d);

/** Mensagem de "ainda não pode trocar" (null = pode). */
function usernameCooldownError(lastChangedAt: Date | null): string | null {
  const next = nextUsernameChangeAt(lastChangedAt);
  return next
    ? `O nome de usuário só pode ser trocado a cada ${USERNAME_CHANGE_COOLDOWN_DAYS} dias. A próxima troca fica liberada em ${formatDay(next)}.`
    : null;
}

export async function requestUsernameChange(input: unknown): Promise<ActionResult<UsernameCodeStep>> {
  return runAction<UsernameCodeStep>("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("unamechange", session.userId, REQUEST_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const parsed = changeUsernameSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { ...accountSelect, usernameChangedAt: true },
    });
    if (!user) return { ok: false, error: "Sessão expirada. Faça login novamente." };
    if (!user.email) return { ok: false, error: "Cadastre um e-mail na conta antes de trocar o nome de usuário." };
    const cooldown = usernameCooldownError(user.usernameChangedAt);
    if (cooldown) return { ok: false, error: cooldown };

    const newUsername = normalizeUsername(parsed.data.newUsername);
    if (newUsername === user.username) {
      const msg = "Este já é o seu nome de usuário.";
      return { ok: false, error: msg, fieldErrors: { newUsername: [msg] } };
    }
    // A própria conta pode trocar só a caixa ("Admin" → "admin"): ela mesma não conta como ocupada.
    const status = await usernameStatus(newUsername, user.id);
    if (!status.available) return { ok: false, error: status.message, fieldErrors: { newUsername: [status.message] } };

    const ch = await createChallenge({
      purpose: "USERNAME_CHANGE",
      userId: user.id,
      email: user.email,
      username: user.username,
      payload: { newUsername, oldUsername: user.username },
    });
    if (!ch.ok) return ch;
    return { ok: true, data: { challengeId: ch.id, maskedEmail: maskEmail(user.email), newUsername } };
  });
}

export async function confirmUsernameChange(input: unknown): Promise<ActionResult<{ username: string }>> {
  return runAction<{ username: string }>("account action", async () => {
    const session = await requireAuth();
    const blocked = await limitedFor("unameconfirm", session.userId, CONFIRM_LIMIT);
    if (blocked) return { ok: false, error: blocked };

    const parsed = verifyCodeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Verifique o código.", fieldErrors: fieldErrorsOf(parsed.error) };

    const v = await verifyChallenge(parsed.data.challengeId, parsed.data.code, {
      purposes: ["USERNAME_CHANGE"],
      userId: session.userId,
    });
    if (!v.ok) return v;
    const { newUsername, oldUsername } = usernamePayload.parse(v.challenge.payload);

    // Alguém pode ter pegado o nome nos minutos entre o pedido e o código.
    const status = await usernameStatus(newUsername, session.userId);
    if (!status.available) return { ok: false, error: `${status.message} Recomece com outro nome.` };

    try {
      // Trava contra corrida: só troca se o nome ainda for o de quando o código foi pedido e se nenhuma
      // outra troca entrou nos últimos 30 dias (dois códigos pedidos juntos não viram duas trocas).
      const now = new Date();
      const cutoff = new Date(now.getTime() - USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
      const updated = await prisma.user.updateManyAndReturn({
        where: {
          id: session.userId,
          username: oldUsername,
          OR: [{ usernameChangedAt: null }, { usernameChangedAt: { lte: cutoff } }],
        },
        data: { username: newUsername, usernameChangedAt: now },
        select: { email: true },
      });
      if (updated.length === 0) {
        const current = await prisma.user.findUnique({ where: { id: session.userId }, select: { usernameChangedAt: true } });
        return {
          ok: false,
          error: usernameCooldownError(current?.usernameChangedAt ?? null) ?? "O nome de usuário mudou no meio do caminho. Recomece.",
        };
      }
      await invalidateOpenChallenges(session.userId);
      await sendSecurityNotice(updated[0].email, "username_changed", newUsername);
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        return { ok: false, error: "Este nome de usuário acabou de ser usado por outra conta. Escolha outro." };
      }
      throw err;
    }

    // O endereço antigo deixa de existir e o novo passa a mostrar o perfil (e o título da aba).
    revalidateProfilePages(oldUsername);
    revalidateProfilePages(newUsername);
    return {
      ok: true,
      data: { username: newUsername },
      message: `Pronto! Agora você entra com ${newUsername} e o seu perfil fica em /${newUsername}.`,
    };
  });
}

/** "Esquecer dispositivos confiáveis": o próximo login com senha em qualquer navegador volta a pedir código. */
export async function forgetMyTrustedDevices(): Promise<ActionResult> {
  return runAction("account action", async () => {
    const session = await requireAuth();
    const count = await forgetTrustedDevices(session.userId);
    return {
      ok: true,
      message:
        count === 0
          ? "Nenhum dispositivo confiável."
          : `${count} dispositivo${count === 1 ? "" : "s"} esquecido${count === 1 ? "" : "s"}.`,
    };
  });
}

/** Reenvio dos códigos dos fluxos do painel (sempre da própria conta). */
export async function resendAccountCode(challengeId: unknown): Promise<ActionResult> {
  return runAction("account action", async () => {
    const session = await requireAuth();
    const id = idSchema.safeParse(challengeId);
    if (!id.success) return { ok: false, error: "Código inválido. Recomece a operação." };
    const r = await resendChallenge(
      id.data,
      { purposes: ["PASSWORD_CHANGE", "EMAIL_ADD", "EMAIL_CHANGE", "USERNAME_CHANGE"], userId: session.userId },
      session.username,
    );
    return r.ok ? { ok: true, message: r.message } : { ok: false, error: r.error };
  });
}
