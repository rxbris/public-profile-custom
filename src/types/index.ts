import type { CardSurface, PresenceSurface } from "@/lib/card-surface";
import type { BackgroundEffect } from "@/lib/background-effects";
import type { BadgeId } from "@/lib/badges";
import type { DisplayNameEffect, DisplayNameFont } from "@/lib/display-name";
import type { Role } from "@/lib/roles";
import type { PremiumSource } from "@/lib/premium";
import type { ProfileLayout } from "@/lib/profile-layout";
import type { FavoriteGame } from "@/lib/games";
import type { PublicComment } from "@/lib/comments";
export const SOCIAL_PLATFORMS = [
  "x",
  "steam",
  "spotify",
  "lastfm",
  "discord",
  "instagram",
  "github",
  "youtube",
  "tiktok",
  "twitch",
  "kick",
  "gitlab",
  "reddit",
  "pinterest",
  "telegram",
  "xbox",
  "roblox",
  "namemc",
  "applemusic",
  "custom",
] as const;

export const ACTIVITY_TYPES = ["LISTENING", "PLAYING"] as const;

export const BACKGROUND_TYPES = ["IMAGE", "GIF", "VIDEO"] as const;
export type BackgroundKind = (typeof BACKGROUND_TYPES)[number];

export type PublicSocialLink = {
  id: string;
  platform: string;
  label: string | null;
  url: string;
  iconName: string;
};

/** Link na aba Redes do painel (inclui os ocultos). */
export type AdminSocialLink = PublicSocialLink & { isActive: boolean };

export type PublicTrack = {
  id: string;
  title: string | null;
  artist: string | null;
  audioUrl: string;
  coverUrl: string | null;
};

export type AdminTrack = {
  id: string;
  title: string;
  artist: string;
  audioUrl: string | null;
  coverUrl: string | null;
};

/** Músicas no player: até 6 no Premium. */
export const MAX_TRACKS = 6;
/** Músicas no player sem Premium. */
export const FREE_TRACKS = 2;

/** Quantas músicas o player aceita para este plano. Quem perde o Premium mantém as faixas, mas só as primeiras tocam. */
export function tracksLimit(premium: boolean): number {
  return premium ? MAX_TRACKS : FREE_TRACKS;
}

/** Dados do perfil seguros para enviar ao cliente (sem userId ou campos internos). */
export type PublicProfile = {
  /** Dono do perfil; a página fica em /<username>. */
  username: string;
  displayName: string;
  displayNameFont: DisplayNameFont;
  displayNameEffect: DisplayNameEffect;
  /** Badges ao lado do nome (até 3 na mesma linha; o resto embaixo). */
  badges: BadgeId[];
  bio: string | null;
  location: string | null;
  avatarUrl: string | null;
  hasHaloEffect: boolean;
  customCursorUrl: string | null;
  backgroundType: BackgroundKind;
  backgroundUrl: string | null;
  backgroundEffect: BackgroundEffect;
  tracks: PublicTrack[];
  shuffleTracks: boolean;
  discordUserId: string | null;
  showDiscordStatus: boolean;
  /** ISO da última vez que o Discord do dono foi visto online (para o "Offline há X"). */
  discordLastOnlineAt: string | null;
  manualStatusText: string | null;
  manualActivityType: string | null;
  viewsCount: number;
  likesCount: number;
  socialLinks: PublicSocialLink[];
  /** Fundo dos blocos do card: opacidade e desfoque, em % (0–100). */
  cardSurface: CardSurface;
  /** Caixa do Discord dentro do card: opacidade, desfoque e cores. */
  presenceSurface: PresenceSurface;
  /** Dono é Premium agora: sem isso, jogos, mural e layout próprio não aparecem (os dados ficam guardados). */
  premium: boolean;
  /** Arrumação dos blocos (a padrão quando o dono não é Premium). */
  layout: ProfileLayout;
  /** Jogos favoritos: até 2 sem Premium, até 6 com (já cortados ao limite do plano). */
  favoriteGames: FavoriteGame[];
  /** Mural de comentários aberto (Premium + ligado pelo dono). */
  commentsOpen: boolean;
  /** Comentários aprovados, mais recentes primeiro (vazio quando o mural não aparece). */
  comments: PublicComment[];
};

/** Carta do carrossel da página inicial: um recorte público do perfil. */
export type ShowcaseProfile = Pick<
  PublicProfile,
  | "username"
  | "displayName"
  | "displayNameFont"
  | "displayNameEffect"
  | "badges"
  | "bio"
  | "avatarUrl"
  | "hasHaloEffect"
  | "backgroundType"
  | "backgroundUrl"
  | "viewsCount"
  | "likesCount"
  | "cardSurface"
> & {
  /** Primeira música do player (null sem músicas): toca uma prévia curta no carrossel. */
  track: Omit<PublicTrack, "id"> | null;
  /** Miniatura leve (WebP, quadro parado) do fundo; null para vídeo ou sem fundo. */
  thumbUrl: string | null;
};

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type UploadKind = "background" | "audio" | "audioCover" | "avatar" | "cursor";

/** Linha da lista de contas na aba Admin (equipe: Ultra e moderadores). Datas em ISO. */
export type AdminUserRow = {
  id: string;
  username: string;
  avatarUrl: string;
  role: Role;
  /** Premium agora (Ultra ou alguma concessão ativa). */
  premium: boolean;
  /** Fontes das concessões ativas (manual, assinatura, vitalício). */
  premiumSources: PremiumSource[];
  /** Premium manual ativo: até quando (null = sem prazo) e por quê. */
  manualPremium: { expiresAt: string | null; reason: string | null } | null;
  createdAt: string;
  /** Banimento em vigor agora. */
  banned: boolean;
  /** ISO do fim do banimento; null com banned = permanente. */
  banExpiresAt: string | null;
  banReason: string | null;
  badges: BadgeId[];
};

/** Ações registradas no log de auditoria (espelho do enum AuditAction do Prisma). */
export type AuditActionName =
  | "USER_CREATE"
  | "USER_DELETE"
  | "ROLE_CHANGE"
  | "PREMIUM_GRANT"
  | "PREMIUM_REVOKE"
  | "BAN"
  | "UNBAN"
  | "BADGES_CHANGE";

/** Linha do log de auditoria (aba Auditoria, Ultra e moderadores). Data em ISO. */
export type AuditLogRow = {
  id: string;
  createdAt: string;
  actorUsername: string;
  actorRole: Role;
  action: AuditActionName;
  targetUsername: string | null;
  reason: string | null;
  details: Record<string, string | string[] | null> | null;
};
