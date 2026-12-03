import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAuthorizedFullProfile } from "@/lib/auth";
import { storageMode } from "@/lib/storage";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminWorkspace } from "@/components/admin/AdminWorkspace";
import { AddEmailGate } from "@/components/admin/AccountEmail";
import { isBanActive } from "@/lib/roles";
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
import type { AdminUserRow } from "@/types";

export default async function AdminPage() {
  // Layout e page compartilham a consulta via React cache() (uma única ida ao banco para o perfil).
  const auth = await getAuthorizedFullProfile();
  if (!auth) redirect("/logout");
  const { session, profile } = auth;

  // Conta antiga sem e-mail: nada do painel aparece até cadastrar e confirmar um.
  if (!session.email) return <AddEmailGate username={session.username} />;

  const account = await prisma.user.findUnique({ where: { id: session.userId }, select: { passwordHash: true } });

  // Lista de contas: só é consultada (e só chega ao navegador) para o privilégio Ultra.
  const isUltra = session.role === "ULTRA";
  const users = isUltra ? await listUsersForAdmin() : [];

  return (
    <>
      <AdminSidebar
        username={session.username}
        isUltra={isUltra}
        views={profile.viewsCount}
        links={profile.socialLinks}
        tracks={profile.tracks}
        account={{ email: session.email, hasPassword: !!account?.passwordHash }}
      />

      {/* Uma aba por vez: cada seção pesada é carregada sob demanda ao ser aberta */}
      <AdminWorkspace
        username={session.username}
        role={session.role}
        isUltra={isUltra}
        users={users}
        storageEnabled={storageMode() !== "disabled"}
        badges={sanitizeBadges(profile.badges)}
        nextNameChangeAt={nextNameChangeAt(session.role, profile.displayNameChangedAt)?.toISOString() ?? null}
        welcome={{
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl ?? DEFAULT_AVATAR,
          hasHalo: profile.hasHaloEffect,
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
    },
  });
  return rows.map((u) => {
    const banned = isBanActive(u, now);
    return {
      id: u.id,
      username: u.username,
      avatarUrl: u.profile?.avatarUrl ?? DEFAULT_AVATAR,
      role: u.role,
      createdAt: u.createdAt.toISOString(),
      banned,
      banExpiresAt: banned ? (u.banExpiresAt?.toISOString() ?? null) : null,
      banReason: banned ? u.banReason : null,
      badges: sanitizeBadges(u.profile?.badges ?? []),
    };
  });
}
