import "server-only";
import type { AuditAction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import type { AuditLogRow } from "@/types";

/**
 * Log de auditoria da equipe. Toda ação da aba Admin grava uma linha NA MESMA transação da mudança:
 * ou as duas acontecem, ou nenhuma (não existe ação sem registro). Não há função para editar ou
 * apagar registros, e nenhuma tela oferece isso.
 */

export type AuditTarget = { id: string; username: string };

export type AuditEntry = {
  actor: SessionUser;
  action: AuditAction;
  target?: AuditTarget;
  /** Por que (escrito por quem fez). */
  reason?: string | null;
  /** O que mudou, em dados simples (ex.: { from: "MEMBER", to: "MODERATOR" }). */
  details?: Prisma.InputJsonObject;
};

const AUDIT_PAGE_SIZE = 50;

/**
 * Log, do mais novo para o mais antigo, 50 por vez. `before` = id do último registro já mostrado
 * ("carregar mais"); `username` filtra por quem fez OU quem sofreu a ação.
 * NÃO confere permissão: quem chama (página ou Server Action) já exigiu "audit.view".
 */
export async function queryAuditLog({
  before,
  username,
}: {
  before?: string;
  username?: string;
}): Promise<{ rows: AuditLogRow[]; hasMore: boolean }> {
  const cursor = before
    ? await prisma.auditLog.findUnique({ where: { id: before }, select: { createdAt: true, id: true } })
    : null;
  const and: Prisma.AuditLogWhereInput[] = [];
  if (username) {
    and.push({ OR: [{ actorUsername: { contains: username } }, { targetUsername: { contains: username } }] });
  }
  if (cursor) {
    and.push({ OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] });
  }
  const rows = await prisma.auditLog.findMany({
    where: { AND: and },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_PAGE_SIZE + 1,
  });
  return {
    hasMore: rows.length > AUDIT_PAGE_SIZE,
    rows: rows.slice(0, AUDIT_PAGE_SIZE).map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actorUsername: r.actorUsername,
      actorRole: r.actorRole,
      action: r.action,
      targetUsername: r.targetUsername,
      reason: r.reason,
      details: (r.details ?? null) as AuditLogRow["details"],
    })),
  };
}

export async function writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actor.userId,
      // Cópias do momento da ação: o registro continua legível se a conta mudar de nome ou sumir.
      actorUsername: entry.actor.username,
      actorRole: entry.actor.role,
      action: entry.action,
      targetId: entry.target?.id ?? null,
      targetUsername: entry.target?.username ?? null,
      reason: entry.reason ?? null,
      details: entry.details,
    },
  });
}
