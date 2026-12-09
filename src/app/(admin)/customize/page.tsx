import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAuthorizedFullProfile } from "@/lib/auth";
import { storageMode } from "@/lib/storage";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminWorkspace } from "@/components/admin/AdminWorkspace";
import { AddEmailGate } from "@/components/admin/AccountEmail";
import { can, isBanActive } from "@/lib/roles";
import { activeGrantWhere, isPremium } from "@/lib/premium";
import { stripeConfigured } from "@/lib/stripe";
import type { BillingState } from "@/lib/billing";
import { queryAuditLog } from "@/lib/audit";
import { BACKGROUND_EFFECT_DEFAULT, isBackgroundEffect } from "@/lib/background-effects";
import { sanitizeBadges } from "@/lib/badges";
import {
  DISPLAY_NAME_EFFECT_DEFAULT,
  DISPLAY_NAME_FONT_DEFAULT,
  isDisplayNameEffect,
  isDisplayNameFont,
  nextNameChangeAt,
} from "@/lib/display-name";
import { DEFAULT_AVATAR } from "@/lib/media-rules";
import { nextUsernameChangeAt } from "@/lib/usernames";
import { sanitizeLayout } from "@/lib/profile-layout";
import { sanitizeFavoriteGames } from "@/lib/games";
import type { InboxComment } from "@/lib/comments";
import type { AdminUserRow } from "@/types";

export default async function AdminPage() {
  // Layout e page compartilham a consulta via React cache() (uma única ida ao banco para o perfil).
  const auth = await getAuthorizedFullProfile();
  if (!auth) redirect("/logout");
  const { session, profile } = auth;

  // Conta antiga sem e-mail: nada do painel aparece até cadastrar e confirmar um.
  if (!session.email) return <AddEmailGate username={session.username} />;

  // Lista de contas e log de auditoria: só são consultados (e só chegam ao navegador) para a equipe.
  const staff = can(session.role, "users.view");
  const [users, audit, billing, comments, account] = await Promise.all([
    staff ? listUsersForAdmin() : [],
    can(session.role, "audit.view") ? queryAuditLog({}) : null,
    billingStateFor(session.userId),
    inboxFor(profile.id),
    prisma.user.findUnique({ where: { id: session.userId }, select: { usernameChangedAt: true } }),
  ]);
  // Troca do nome de usuário: uma a cada 30 dias.
  const nextUsernameChange = nextUsernameChangeAt(account?.usernameChangedAt ?? null)?.toISOString() ?? null;

  return (
    <>
      <AdminSidebar
        username={session.username}
        role={session.role}
        views={profile.viewsCount}
        links={profile.socialLinks}
        tracks={profile.tracks}
        account={{ email: session.email, hasPassword: session.hasPassword }}
        premium={session.premium}
        pendingComments={session.premium ? comments.pending.length : 0}
        nextUsernameChangeAt={nextUsernameChange}
      />

      {/* Uma aba por vez: cada seção pesada é carregada sob demanda ao ser aberta */}
      <AdminWorkspace
        username={session.username}
        role={session.role}
        premium={session.premium}
        billing={billing}
        users={users}
        audit={audit}
        storageEnabled={storageMode() !== "disabled"}
        badges={sanitizeBadges(profile.badges)}
        nextNameChangeAt={nextNameChangeAt(session.premium, profile.displayNameChangedAt)?.toISOString() ?? null}
        nextUsernameChangeAt={nextUsernameChange}
        welcome={{
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl ?? DEFAULT_AVATAR,
          hasHalo: session.premium && profile.hasHaloEffect,
          views: profile.viewsCount,
          links: profile.socialLinks.filter((l) => l.isActive).length,
          tracks: profile.tracks.filter((t) => t.audioUrl).length,
        }}
        media={{
          backgroundType: profile.backgroundType,
          backgroundUrl: profile.backgroundUrl,
          backgroundEffect: isBackgroundEffect(profile.backgroundEffect) ? profile.backgroundEffect : BACKGROUND_EFFECT_DEFAULT,
          avatarUrl: profile.avatarUrl,
          hasHaloEffect: profile.hasHaloEffect,
          customCursorUrl: profile.customCursorUrl,
        }}
        shuffleTracks={profile.shuffleTracks}
        cardSurface={{
          opacity: profile.cardOpacity,
          blur: profile.cardBlur,
          bgColor: profile.cardBgColor,
          nameColor: profile.cardNameColor,
          textColor: profile.cardTextColor,
        }}
        presenceSurface={{
          opacity: profile.presenceOpacity,
          blur: profile.presenceBlur,
          bgColor: profile.presenceBgColor,
          textColor: profile.presenceTextColor,
        }}
        tracks={profile.tracks.map((t) => ({ ...t, title: t.title ?? "", artist: t.artist ?? "" }))}
        identity={{
          displayName: profile.displayName,
          displayNameFont: isDisplayNameFont(profile.displayNameFont) ? profile.displayNameFont : DISPLAY_NAME_FONT_DEFAULT,
          displayNameEffect: isDisplayNameEffect(profile.displayNameEffect) ? profile.displayNameEffect : DISPLAY_NAME_EFFECT_DEFAULT,
          bio: profile.bio ?? "",
          location: profile.location ?? "",
          discordUserId: profile.discordUserId ?? "",
          manualMode: !profile.showDiscordStatus && profile.manualActivityType !== null,
          manualActivityType: profile.manualActivityType === "PLAYING" ? "PLAYING" : "LISTENING",
          manualStatusText: profile.manualStatusText ?? "",
          viewsCount: profile.viewsCount,
        }}
        socialLinks={profile.socialLinks}
        favoriteGames={sanitizeFavoriteGames(profile.favoriteGames)}
        layout={sanitizeLayout(profile.layout)}
        comments={{ ...comments, enabled: profile.commentsEnabled }}
      />
    </>
  );
}

async function listUsersForAdmin(): Promise<AdminUserRow[]> {
  const now = new Date();
  const rows = await prisma.user.findMany({
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      username: true,
      role: true,
      createdAt: true,
      bannedAt: true,
      banExpiresAt: true,
      banReason: true,
      profile: { select: { avatarUrl: true, badges: true } },
      premiumGrants: {
        where: activeGrantWhere(now),
        select: { source: true, expiresAt: true, reason: true },
      },
    },
  });
  return rows.map((u) => {
    const banned = isBanActive(u, now);
    const manual = u.premiumGrants.find((g) => g.source === "MANUAL");
    return {
      id: u.id,
      username: u.username,
      avatarUrl: u.profile?.avatarUrl ?? DEFAULT_AVATAR,
      role: u.role,
      premium: isPremium(u.role, u.premiumGrants.length > 0),
      premiumSources: [...new Set(u.premiumGrants.map((g) => g.source))],
      manualPremium: manual ? { expiresAt: manual.expiresAt?.toISOString() ?? null, reason: manual.reason } : null,
      createdAt: u.createdAt.toISOString(),
      banned,
      banExpiresAt: banned ? (u.banExpiresAt?.toISOString() ?? null) : null,
      banReason: banned ? u.banReason : null,
      badges: sanitizeBadges(u.profile?.badges ?? []),
    };
  });
}

/** Situação dos pagamentos da própria conta, para a aba Premium. */
async function billingStateFor(userId: string): Promise<BillingState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      stripeCustomerId: true,
      premiumGrants: { where: activeGrantWhere(), select: { source: true } },
    },
  });
  return {
    enabled: stripeConfigured(),
    sources: [...new Set(user?.premiumGrants.map((g) => g.source) ?? [])],
    hasCustomer: Boolean(user?.stripeCustomerId),
  };
}

/** Caixa do mural: pendentes (mais antigos primeiro, na ordem em que chegaram) e aprovados (recentes primeiro). */
async function inboxFor(profileId: string): Promise<{ pending: InboxComment[]; approved: InboxComment[] }> {
  const rows = await prisma.profileComment.findMany({
    where: { profileId },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      body: true,
      status: true,
      createdAt: true,
      author: { select: { username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });
  const list: InboxComment[] = rows.map((c) => ({
    id: c.id,
    body: c.body,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
    author: {
      username: c.author.username,
      displayName: c.author.profile?.displayName ?? c.author.username,
      avatarUrl: c.author.profile?.avatarUrl ?? null,
    },
  }));
  return {
    pending: list.filter((c) => c.status === "PENDING").reverse(),
    approved: list.filter((c) => c.status === "APPROVED"),
  };
}
