/**
 * Premium = ter pelo menos uma concessão ativa (PremiumGrant), ou ser da equipe (Ultra ou moderador).
 * Compartilhado por servidor, cliente e testes (sem "server-only"): só regras, nada de banco.
 *
 * Cada fonte (manual, assinatura, vitalício) é uma linha própria. Encerrar uma (cancelamento,
 * reembolso, remoção manual) nunca afeta as outras: quem assinou e cancelou mas ganhou Premium
 * manual continua Premium, e vice-versa.
 */
import type { Role } from "@/lib/roles";

export type PremiumSource = "MANUAL" | "STRIPE_MONTHLY" | "STRIPE_LIFETIME";

export const PREMIUM_SOURCE_LABELS: Record<PremiumSource, string> = {
  MANUAL: "Manual",
  STRIPE_MONTHLY: "Assinatura mensal",
  STRIPE_LIFETIME: "Vitalício",
};

export type GrantState = { revokedAt: Date | null; expiresAt: Date | null };

/** Concessão em vigor: não encerrada e (sem prazo ou ainda dentro dele). */
export function isGrantActive(grant: GrantState, now: Date = new Date()): boolean {
  return grant.revokedAt === null && (grant.expiresAt === null || grant.expiresAt > now);
}

/** Filtro Prisma das concessões em vigor (o mesmo critério de isGrantActive). */
export function activeGrantWhere(now: Date = new Date()) {
  return { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/**
 * A equipe (Ultra e moderadores) tem tudo do Premium sem precisar de concessão. Moderador removido
 * do cargo perde esse Premium, a menos que tenha uma concessão própria (manual ou paga).
 * Benefícios exclusivos da moderação (além do Premium) devem usar uma permissão em src/lib/roles.ts.
 */
export function isPremium(role: Role, hasActiveGrant: boolean): boolean {
  return role === "ULTRA" || role === "MODERATOR" || hasActiveGrant;
}

/**
 * Campos do User que dizem se ele é Premium (para usar dentro de um select do Prisma). Uma concessão
 * ativa basta: take 1. Usado onde o Premium de OUTRA conta importa (ex.: o dono de um perfil público).
 */
export function premiumUserSelect(now: Date = new Date()) {
  return { role: true, premiumGrants: { where: activeGrantWhere(now), select: { id: true }, take: 1 } } as const;
}

/** Lê o resultado de premiumUserSelect. */
export function isPremiumUser(user: { role: Role; premiumGrants: unknown[] }): boolean {
  return isPremium(user.role, user.premiumGrants.length > 0);
}

/** Prazos oferecidos ao dar Premium manual. null = sem prazo. */
export const MANUAL_PREMIUM_DURATIONS = {
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
  "365d": 365 * 24 * 60 * 60 * 1000,
  perm: null,
} as const satisfies Record<string, number | null>;
export type ManualPremiumDuration = keyof typeof MANUAL_PREMIUM_DURATIONS;

export const MANUAL_PREMIUM_DURATION_LABELS: Record<ManualPremiumDuration, string> = {
  "7d": "7 dias",
  "30d": "30 dias",
  "90d": "90 dias",
  "365d": "1 ano",
  perm: "Sem prazo",
};
