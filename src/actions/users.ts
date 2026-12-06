"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashPassword, requirePermission, revokeSessions, type SessionUser } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { queryAuditLog, writeAudit, type AuditTarget } from "@/lib/audit";
import { invalidateOpenChallenges } from "@/lib/auth-challenge";
import { deleteByPublicUrl } from "@/lib/storage";
import { revalidateProfilePages } from "@/lib/revalidate";
import { BAN_DURATIONS, ROLE_LABELS, outranks, type Permission, type Role } from "@/lib/roles";
import { activeGrantWhere, MANUAL_PREMIUM_DURATIONS, MANUAL_PREMIUM_DURATION_LABELS } from "@/lib/premium";
import { ULTRA_ONLY_BADGES, sanitizeBadges, type BadgeId } from "@/lib/badges";
import { isReservedUsername, normalizeUsername } from "@/lib/usernames";
import {
  adminCreateUserSchema,
  auditQuerySchema,
  badgesSchema,
  banSchema,
  fieldErrorsOf,
  idSchema,
  premiumGrantSchema,
  reasonOnlySchema,
  roleChangeSchema,
} from "@/lib/validators";
import type { ActionResult, AuditLogRow } from "@/types";

/**
 * Ações da aba Admin. Regras de segurança (valem no servidor, independente do que o cliente envie):
 *  - cada ação exige a permissão do cargo (tabela PERMISSIONS em src/lib/roles.ts), com o cargo
 *    relido do banco a cada requisição;
 *  - só se age sobre quem tem cargo MENOR (moderador não mexe em moderador; ninguém mexe na Ultra),
 *    e essa condição vale também na escrita (filtro de cargo no updateMany), não só na leitura;
 *  - ULTRA nunca pode ser atribuído por aqui;
 *  - toda mudança grava o log de auditoria na mesma transação, com o motivo informado;
 *  - os alvos são identificados pelo id (permanente), nunca pelo username.
 * Tudo exportado daqui é uma Server Action chamável pelo navegador: nada sem checagem de permissão.
 */

function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return runAction("users action", fn);
}

type Target = AuditTarget & { role: Role };
type Checked = { ok: false; error: string } | { ok: true; session: SessionUser; target: Target };

/** Cargos abaixo de `role`: filtro da escrita, para a hierarquia valer de forma atômica. */
function rolesBelow(role: Role): Role[] {
  return (["MEMBER", "MODERATOR", "ULTRA"] as const).filter((r) => outranks(role, r));
}

/** Confere permissão, o alvo e a hierarquia. Retorna erro amigável quando o alvo é protegido. */
async function checkTarget(permission: Permission, rawId: unknown): Promise<Checked> {
  const session = await requirePermission(permission);
  const parsed = idSchema.safeParse(rawId);
  if (!parsed.success) return { ok: false, error: "Usuário inválido." };

  const target = await prisma.user.findUnique({
    where: { id: parsed.data },
    select: { id: true, username: true, role: true },
  });
  if (!target) return { ok: false, error: "Usuário não encontrado." };
  if (target.id === session.userId) return { ok: false, error: "Você não pode aplicar isso na própria conta." };
  if (!outranks(session.role, target.role)) {
    return {
      ok: false,
      error: target.role === "ULTRA" ? "A conta Ultra é protegida." : "Só a conta Ultra pode alterar um moderador.",
    };
  }
  return { ok: true, session, target };
}

function refresh(username?: string) {
  revalidateProfilePages(username);
  revalidatePath("/customize");
}

const CHANGED: ActionResult = { ok: false, error: "A conta mudou enquanto isso. Recarregue a página." };
const INVALID = (error: Parameters<typeof fieldErrorsOf>[0]): ActionResult => ({
  ok: false,
  error: "Verifique os campos destacados.",
  fieldErrors: fieldErrorsOf(error),
});

/** Lançado dentro de uma transação para desfazê-la (o registro do log incluído). */
class TargetChangedError extends Error {}

export async function createUser(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const session = await requirePermission("users.create");
    const parsed = adminCreateUserSchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    // Gravado em minúsculas: login e /<usuário> não diferenciam maiúsculas.
    const username = normalizeUsername(parsed.data.username);
    if (isReservedUsername(username)) {
      return { ok: false, error: "Nome reservado pelo site.", fieldErrors: { username: ["Este nome é uma rota do site."] } };
    }
    const taken = await prisma.user.findFirst({
      where: { username: { equals: username, mode: "insensitive" } },
      select: { id: true },
    });
    if (taken) return { ok: false, error: "Usuário já existe.", fieldErrors: { username: ["Este nome já está em uso."] } };

    const passwordHash = await hashPassword(parsed.data.password);
    try {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            username,
            role: parsed.data.role,
            passwordHash,
            profile: { create: { displayName: username, bio: null, location: null } },
          },
          select: { id: true, username: true },
        });
        await writeAudit(tx, { actor: session, action: "USER_CREATE", target: user, details: { role: parsed.data.role } });
      });
    } catch (err) {
      // Duas criações simultâneas com o mesmo nome: a checagem acima passou nas duas, o @unique barra uma.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { ok: false, error: "Usuário já existe.", fieldErrors: { username: ["Este nome já está em uso."] } };
      }
      throw err;
    }

    refresh();
    return { ok: true, message: `Conta "${username}" criada como ${ROLE_LABELS[parsed.data.role]}.` };
  });
}

/**
 * Define os badges de uma conta (a lista inteira, na ordem). A conta Ultra vale para qualquer conta,
 * inclusive a própria (badge é só enfeite). Moderador: só em membros, e sem mexer nos badges
 * exclusivos da Ultra (ULTRA_ONLY_BADGES), que precisam ficar como estavam.
 */
export async function setUserBadges(id: unknown, badges: unknown): Promise<ActionResult> {
  return run(async () => {
    const session = await requirePermission("users.badges");
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return { ok: false, error: "Usuário inválido." };
    const parsed = badgesSchema.safeParse(badges);
    if (!parsed.success) return { ok: false, error: "Badges inválidos." };

    const user = await prisma.user.findUnique({
      where: { id: parsedId.data },
      select: { id: true, username: true, role: true, profile: { select: { id: true, badges: true } } },
    });
    if (!user?.profile) return { ok: false, error: "Usuário não encontrado." };
    const profileId = user.profile.id;

    const isUltra = session.role === "ULTRA";
    if (!isUltra && !outranks(session.role, user.role)) {
      return { ok: false, error: "Moderadores só alteram badges de membros." };
    }

    const before = sanitizeBadges(user.profile.badges);
    const next: BadgeId[] = parsed.data;
    if (!isUltra) {
      const locked = (list: readonly BadgeId[]) => list.filter((b) => ULTRA_ONLY_BADGES.includes(b)).sort().join(",");
      if (locked(before) !== locked(next)) {
        return { ok: false, error: "Esse badge só pode ser dado ou tirado pela conta Ultra." };
      }
    }
    if (before.join(",") === next.join(",")) return { ok: true, message: "Nada mudou." };

    await prisma.$transaction(async (tx) => {
      await tx.profile.update({ where: { id: profileId }, data: { badges: next } });
      await writeAudit(tx, {
        actor: session,
        action: "BADGES_CHANGE",
        target: user,
        details: {
          added: next.filter((b) => !before.includes(b)),
          removed: before.filter((b) => !next.includes(b)),
        },
      });
    });

    refresh(user.username);
    const n = next.length;
    return {
      ok: true,
      message: n ? `@${user.username} agora tem ${n} ${n === 1 ? "badge" : "badges"}.` : `Badges de @${user.username} removidos.`,
    };
  });
}

/** Nomeia ou remove um moderador (só a conta Ultra). */
export async function setUserRole(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const res = await checkTarget("users.role", id);
    if (!res.ok) return res;
    const parsed = roleChangeSchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);
    const { role, reason } = parsed.data;
    if (role === res.target.role) return { ok: true, message: "Nada mudou." };

    const done = await prisma.$transaction(async (tx) => {
      // Filtro de cargo também na escrita: a proteção é atômica, não só na leitura anterior.
      const { count } = await tx.user.updateMany({ where: { id: res.target.id, role: res.target.role }, data: { role } });
      if (count === 0) return false;
      await writeAudit(tx, {
        actor: res.session,
        action: "ROLE_CHANGE",
        target: res.target,
        reason,
        details: { from: res.target.role, to: role },
      });
      return true;
    });
    if (!done) return CHANGED;

    refresh(res.target.username);
    return { ok: true, message: `@${res.target.username} agora é ${ROLE_LABELS[role]}.` };
  });
}

/**
 * Dá Premium manual (só a conta Ultra). Substitui um Premium manual anterior (novo prazo e motivo);
 * nunca toca nas concessões pagas.
 */
export async function grantPremium(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const session = await requirePermission("premium.manage");
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return { ok: false, error: "Usuário inválido." };
    const parsed = premiumGrantSchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    const target = await prisma.user.findUnique({ where: { id: parsedId.data }, select: { id: true, username: true, role: true } });
    if (!target) return { ok: false, error: "Usuário não encontrado." };
    if (target.role === "ULTRA") return { ok: false, error: "A conta Ultra já tem tudo do Premium." };

    const now = new Date();
    const ms = MANUAL_PREMIUM_DURATIONS[parsed.data.duration];
    const expiresAt = ms === null ? null : new Date(now.getTime() + ms);
    const label = MANUAL_PREMIUM_DURATION_LABELS[parsed.data.duration];

    await prisma.$transaction(async (tx) => {
      await tx.premiumGrant.updateMany({
        where: { userId: target.id, source: "MANUAL", ...activeGrantWhere(now) },
        data: { revokedAt: now },
      });
      await tx.premiumGrant.create({
        data: { userId: target.id, source: "MANUAL", expiresAt, grantedById: session.userId, reason: parsed.data.reason },
      });
      await writeAudit(tx, {
        actor: session,
        action: "PREMIUM_GRANT",
        target,
        reason: parsed.data.reason,
        details: { duration: label, until: expiresAt?.toISOString() ?? null },
      });
    });

    refresh(target.username);
    return { ok: true, message: `@${target.username} ganhou Premium (${label.toLowerCase()}).` };
  });
}

/** Tira só o Premium MANUAL (só a conta Ultra). Assinatura ou vitalício pagos continuam valendo. */
export async function revokePremium(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const session = await requirePermission("premium.manage");
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return { ok: false, error: "Usuário inválido." };
    const parsed = reasonOnlySchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    const target = await prisma.user.findUnique({ where: { id: parsedId.data }, select: { id: true, username: true } });
    if (!target) return { ok: false, error: "Usuário não encontrado." };

    const now = new Date();
    const remaining = await prisma.$transaction(async (tx) => {
      const { count } = await tx.premiumGrant.updateMany({
        where: { userId: target.id, source: "MANUAL", ...activeGrantWhere(now) },
        data: { revokedAt: now },
      });
      if (count === 0) return null;
      await writeAudit(tx, { actor: session, action: "PREMIUM_REVOKE", target, reason: parsed.data.reason });
      return tx.premiumGrant.count({ where: { userId: target.id, ...activeGrantWhere(now) } });
    });
    if (remaining === null) return { ok: false, error: "Essa conta não tem Premium manual ativo." };

    refresh(target.username);
    return {
      ok: true,
      message:
        remaining > 0
          ? `Premium manual de @${target.username} removido. A conta continua Premium pelo plano pago.`
          : `Premium de @${target.username} removido.`,
    };
  });
}

export async function banUser(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const res = await checkTarget("users.ban", id);
    if (!res.ok) return res;
    const parsed = banSchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    const now = new Date();
    const ms = BAN_DURATIONS[parsed.data.duration];
    const banExpiresAt = ms === null ? null : new Date(now.getTime() + ms);
    const done = await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: res.target.id, role: { in: rolesBelow(res.session.role) } },
        data: { bannedAt: now, banExpiresAt, banReason: parsed.data.reason },
      });
      if (count === 0) return false;
      await writeAudit(tx, {
        actor: res.session,
        action: "BAN",
        target: res.target,
        reason: parsed.data.reason,
        details: { duration: parsed.data.duration, until: banExpiresAt?.toISOString() ?? null },
      });
      return true;
    });
    if (!done) return CHANGED;
    // Derruba as sessões abertas na hora (todos os dispositivos) e os códigos pendentes.
    await revokeSessions(res.target.id);
    await invalidateOpenChallenges(res.target.id);

    refresh(res.target.username);
    return {
      ok: true,
      message: ms === null ? `@${res.target.username} foi banido permanentemente.` : `@${res.target.username} foi suspenso.`,
    };
  });
}

export async function unbanUser(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const res = await checkTarget("users.ban", id);
    if (!res.ok) return res;
    const parsed = reasonOnlySchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    const done = await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: res.target.id, role: { in: rolesBelow(res.session.role) }, bannedAt: { not: null } },
        data: { bannedAt: null, banExpiresAt: null, banReason: null },
      });
      if (count === 0) return false;
      await writeAudit(tx, { actor: res.session, action: "UNBAN", target: res.target, reason: parsed.data.reason });
      return true;
    });
    if (!done) return { ok: false, error: "Essa conta não está banida." };

    refresh(res.target.username);
    return { ok: true, message: `Banimento de @${res.target.username} removido.` };
  });
}

/** Exclui a conta, o perfil (cascade) e as mídias enviadas por ela. Irreversível. Só a conta Ultra. */
export async function deleteUser(id: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const res = await checkTarget("users.delete", id);
    if (!res.ok) return res;
    const parsed = reasonOnlySchema.safeParse(input);
    if (!parsed.success) return INVALID(parsed.error);

    const profile = await prisma.profile.findUnique({
      where: { userId: res.target.id },
      select: {
        avatarUrl: true,
        backgroundUrl: true,
        customCursorUrl: true,
        tracks: { select: { audioUrl: true, coverUrl: true } },
      },
    });

    const done = await prisma
      .$transaction(async (tx) => {
        // Registro antes da exclusão: ao apagar a conta, targetId vira null, mas o nome copiado fica.
        await writeAudit(tx, {
          actor: res.session,
          action: "USER_DELETE",
          target: res.target,
          reason: parsed.data.reason,
          details: { role: res.target.role },
        });
        const { count } = await tx.user.deleteMany({
          where: { id: res.target.id, role: { in: rolesBelow(res.session.role) } },
        });
        if (count === 0) throw new TargetChangedError(); // desfaz também o registro do log
        return true;
      })
      .catch((err) => {
        if (err instanceof TargetChangedError) return false;
        throw err;
      });
    if (!done) return CHANGED;

    // Depois de apagar do banco: uma falha no storage não deixa a conta "meio excluída".
    if (profile) {
      const urls = [
        profile.avatarUrl,
        profile.backgroundUrl,
        profile.customCursorUrl,
        ...profile.tracks.flatMap((t) => [t.audioUrl, t.coverUrl]),
      ];
      await Promise.all(urls.map((u) => deleteByPublicUrl(u)));
    }

    refresh(res.target.username);
    return { ok: true, message: `Conta @${res.target.username} excluída.` };
  });
}

/** Próximas páginas do log de auditoria (a primeira vem pronta da página). Ultra e moderadores. */
export async function loadAuditLog(input: unknown): Promise<ActionResult<{ rows: AuditLogRow[]; hasMore: boolean }>> {
  return run(async () => {
    await requirePermission("audit.view");
    const parsed = auditQuerySchema.safeParse(input ?? {});
    if (!parsed.success) return { ok: false, error: "Filtro inválido." };
    return { ok: true, data: await queryAuditLog(parsed.data) };
  });
}
