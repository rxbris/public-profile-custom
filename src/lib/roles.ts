/**
 * Cargos, permissões da equipe e banimento, compartilhados por servidor, cliente e scripts CLI
 * (sem "server-only").
 *
 * Cargo = quem administra o site: MEMBER < MODERATOR < ULTRA. Premium NÃO é cargo (ver
 * src/lib/premium.ts): é uma concessão à parte, para que pagamento nenhum mexa no cargo.
 *
 * Para proteger uma ação da equipe, use `can(role, "permissão")` no servidor (Server Action/rota);
 * no cliente serve só para esconder botões. A checagem que vale é sempre a do servidor.
 */

export type Role = "MEMBER" | "MODERATOR" | "ULTRA";

/** Cargos que a conta Ultra pode dar pelo painel. ULTRA nunca está aqui. */
export const ASSIGNABLE_ROLES = ["MEMBER", "MODERATOR"] as const satisfies readonly Role[];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  MEMBER: "Membro",
  MODERATOR: "Moderador",
  ULTRA: "Ultra",
};

const RANK: Record<Role, number> = { MEMBER: 0, MODERATOR: 1, ULTRA: 2 };

/** true quando `role` é igual ou superior a `required`. */
export function hasPrivilege(role: Role, required: Role): boolean {
  return RANK[role] >= RANK[required];
}

/**
 * O que cada cargo da equipe pode fazer na aba Admin. Para dar ou tirar um poder dos moderadores,
 * basta mudar a lista aqui: servidor e painel leem desta tabela.
 */
export const PERMISSIONS = {
  "users.view": ["MODERATOR", "ULTRA"], // ver a lista de contas
  "users.ban": ["MODERATOR", "ULTRA"], // banir e desbanir
  "users.badges": ["MODERATOR", "ULTRA"], // dar e tirar badges
  "audit.view": ["MODERATOR", "ULTRA"], // ver o log de auditoria
  "users.create": ["ULTRA"], // cadastrar contas
  "users.delete": ["ULTRA"], // excluir contas
  "users.role": ["ULTRA"], // nomear e remover moderadores
  "premium.manage": ["ULTRA"], // dar e tirar Premium manual
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/**
 * Hierarquia de alvos: só se age sobre quem tem cargo MENOR que o seu. Moderador não age sobre
 * outro moderador nem sobre a conta Ultra; ninguém age sobre a conta Ultra.
 */
export function outranks(actor: Role, target: Role): boolean {
  return RANK[actor] > RANK[target];
}

/** Motivo obrigatório das ações da equipe (vai para o log de auditoria). */
export const REASON_MIN = 3;
export const REASON_MAX = 200;

export type BanFields = { bannedAt: Date | null; banExpiresAt: Date | null };

/** Banimento em vigor: banido e (permanente ou ainda dentro do prazo). */
export function isBanActive(ban: BanFields, now: Date = new Date()): boolean {
  if (!ban.bannedAt) return false;
  return ban.banExpiresAt === null || ban.banExpiresAt > now;
}

/** Filtro Prisma para usuários SEM banimento em vigor (o oposto de isBanActive). */
export function notBannedWhere(now: Date = new Date()) {
  return { OR: [{ bannedAt: null }, { banExpiresAt: { lte: now } }] };
}

/** Durações de banimento oferecidas no painel. null = permanente. */
export const BAN_DURATIONS = {
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  perm: null,
} as const satisfies Record<string, number | null>;
export type BanDuration = keyof typeof BAN_DURATIONS;

export const BAN_DURATION_LABELS: Record<BanDuration, string> = {
  "1h": "1 hora",
  "1d": "1 dia",
  "7d": "7 dias",
  "30d": "30 dias",
  perm: "Permanente",
};

/** Data/hora legível, igual no servidor e no navegador (fuso fixo evita diferença de hidratação). */
export function formatBanDate(date: Date | string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(date));
}

/** Mensagem mostrada a quem tenta entrar numa conta com banimento em vigor. */
export function banMessage(ban: BanFields & { banReason: string | null }): string {
  const until = ban.banExpiresAt ? `Conta suspensa até ${formatBanDate(ban.banExpiresAt)}.` : "Conta banida permanentemente.";
  return ban.banReason ? `${until} Motivo: ${ban.banReason}` : until;
}
