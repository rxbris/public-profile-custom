"use client";

import type { BillingState } from "@/lib/billing";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AdminTabPanel, canSeeSection, useAdminTab, type SectionId } from "./AdminTabs";
import { WelcomePanel } from "./WelcomePanel";
import { eyebrowClass, panelClass } from "./ui";
import type { AdminTrack, AdminUserRow, AuditLogRow, BackgroundKind } from "@/types";
import type { BackgroundEffect } from "@/lib/background-effects";
import type { CardSurface, PresenceSurface } from "@/lib/card-surface";
import type { BadgeId } from "@/lib/badges";
import type { DisplayNameEffect, DisplayNameFont } from "@/lib/display-name";
import type { Role } from "@/lib/roles";
import type { FavoriteGame } from "@/lib/games";
import type { ProfileLayout } from "@/lib/profile-layout";
import type { InboxComment } from "@/lib/comments";
import { PremiumGate } from "./PremiumGate";

function TabLoading() {
  return (
    <div className={`${panelClass} flex min-h-56 items-center justify-center p-10 text-neutral-400`}>
      <Loader2 className="size-6 animate-spin" aria-label="Carregando seção" />
    </div>
  );
}

const MediaManager = dynamic(() => import("./MediaManager"), { loading: () => <TabLoading /> });
const ProfileEditor = dynamic(() => import("./ProfileEditor"), { loading: () => <TabLoading /> });
const SocialLinksEditor = dynamic(() => import("./SocialLinksEditor"), { loading: () => <TabLoading /> });
const UsersAdmin = dynamic(() => import("./UsersAdmin").then((m) => m.UsersAdmin), { loading: () => <TabLoading /> });
const PremiumPlans = dynamic(() => import("./PremiumPlans"), { loading: () => <TabLoading /> });
const FavoriteGamesEditor = dynamic(() => import("./FavoriteGamesEditor"), { loading: () => <TabLoading /> });
const CommentsInbox = dynamic(() => import("./CommentsInbox"), { loading: () => <TabLoading /> });
const VisitStatsPanel = dynamic(() => import("./VisitStatsPanel"), { loading: () => <TabLoading /> });
const LayoutEditor = dynamic(() => import("./LayoutEditor"), { loading: () => <TabLoading /> });
const AuditLogPanel = dynamic(() => import("./AuditLogPanel").then((m) => m.AuditLogPanel), { loading: () => <TabLoading /> });

type Props = {
  username: string;
  role: Role;
  /** Premium (ou Ultra) da própria conta. */
  premium: boolean;
  /** Pagamentos da própria conta (aba Premium). */
  billing: BillingState;
  /** Lista de contas: vazia para quem não é da equipe. */
  users: AdminUserRow[];
  /** Primeira página do log de auditoria: null para quem não pode ver. */
  audit: { rows: AuditLogRow[]; hasMore: boolean } | null;
  storageEnabled: boolean;
  badges: BadgeId[];
  nextNameChangeAt: string | null;
  /** ISO de quando a próxima troca do nome de usuário fica liberada; null = pode trocar agora. */
  nextUsernameChangeAt: string | null;
  welcome: {
    displayName: string;
    avatarUrl: string;
    hasHalo: boolean;
    views: number;
    links: number;
    tracks: number;
  };
  media: {
    backgroundType: BackgroundKind;
    backgroundUrl: string | null;
    backgroundEffect: BackgroundEffect;
    avatarUrl: string | null;
    hasHaloEffect: boolean;
    customCursorUrl: string | null;
  };
  shuffleTracks: boolean;
  cardSurface: CardSurface;
  presenceSurface: PresenceSurface;
  tracks: AdminTrack[];
  identity: {
    displayName: string;
    displayNameFont: DisplayNameFont;
    displayNameEffect: DisplayNameEffect;
    bio: string;
    location: string;
    discordUserId: string;
    manualMode: boolean;
    manualActivityType: "PLAYING" | "LISTENING";
    manualStatusText: string;
    viewsCount: number;
  };
  socialLinks: {
    id: string;
    platform: string;
    label: string | null;
    url: string;
    iconName: string;
    isActive: boolean;
  }[];
  /** Jogos (para todos) e recursos Premium (os dados chegam mesmo sem Premium, para a prévia bloqueada). */
  favoriteGames: FavoriteGame[];
  layout: ProfileLayout;
  comments: { pending: InboxComment[]; approved: InboxComment[]; enabled: boolean };
};

/**
 * Monta e baixa o JS de cada aba do painel sob demanda (apenas quando acessada) e mantém
 * as abas já visitadas montadas em segundo plano para preservar rascunhos sem pesar na carga inicial.
 */
export function AdminWorkspace({
  username,
  role,
  premium,
  billing,
  users,
  audit,
  storageEnabled,
  badges,
  nextNameChangeAt,
  nextUsernameChangeAt,
  welcome,
  media,
  shuffleTracks,
  cardSurface,
  presenceSurface,
  tracks,
  identity,
  socialLinks,
  favoriteGames,
  layout,
  comments,
}: Props) {
  const [active] = useAdminTab();
  const [lastActive, setLastActive] = useState<SectionId>(active);
  const [visited, setVisited] = useState<Partial<Record<SectionId, true>>>(() => ({ [active]: true }));

  if (lastActive !== active) {
    setLastActive(active);
    if (!visited[active]) setVisited((v) => ({ ...v, [active]: true }));
  }

  const mounted = (id: SectionId) => id === active || Boolean(visited[id]);

  return (
    <main className="min-w-0 flex-1 pb-20 lg:pt-16">
      {canSeeSection("admin", role) && mounted("admin") && (
        <AdminTabPanel id="admin">
          <UsersAdmin users={users} viewerRole={role} />
        </AdminTabPanel>
      )}

      {audit && canSeeSection("auditoria", role) && mounted("auditoria") && (
        <AdminTabPanel id="auditoria">
          <AuditLogPanel initial={audit} />
        </AdminTabPanel>
      )}

      {mounted("inicio") && (
        <AdminTabPanel id="inicio">
          <WelcomePanel
            username={username}
            role={role}
            premium={premium}
            displayName={welcome.displayName}
            avatarUrl={welcome.avatarUrl}
            hasHalo={welcome.hasHalo}
            views={welcome.views}
            links={welcome.links}
            tracks={welcome.tracks}
          />
          {/* Estatísticas: o básico para todos, os detalhes no Premium. */}
          <div className="mt-6">
            <VisitStatsPanel premium={premium} />
          </div>
        </AdminTabPanel>
      )}

      {mounted("midia") && (
        <AdminTabPanel id="midia">
          <section id="midia" aria-labelledby="midia-titulo" className={`${panelClass} p-5 sm:p-10`}>
            <header className="mb-8">
              <p className={eyebrowClass}>01 · Mídia</p>
              <h2 id="midia-titulo" className="mt-2 font-heading text-2xl font-semibold text-white sm:text-3xl">
                Envio de mídias
              </h2>
              <p className="mt-2 text-sm text-neutral-400">Fundo, música, avatar, cursor e aparência dos blocos da sua bio.</p>
            </header>
            <MediaManager
              storageEnabled={storageEnabled}
              media={media}
              shuffleTracks={shuffleTracks}
              cardSurface={cardSurface}
              presenceSurface={presenceSurface}
              tracks={tracks}
              premium={premium}
            />
          </section>
        </AdminTabPanel>
      )}

      {mounted("identidade") && (
        <AdminTabPanel id="identidade">
          <ProfileEditor
            username={username}
            premium={premium}
            badges={badges}
            nextNameChangeAt={nextNameChangeAt}
            nextUsernameChangeAt={nextUsernameChangeAt}
            profile={identity}
          />
        </AdminTabPanel>
      )}

      {mounted("redes") && (
        <AdminTabPanel id="redes">
          <SocialLinksEditor links={socialLinks} />
        </AdminTabPanel>
      )}

      {mounted("jogos") && (
        <AdminTabPanel id="jogos">
          {/* Para todos: 2 jogos no plano grátis, 6 no Premium. */}
          <FavoriteGamesEditor initial={favoriteGames} premium={premium} />
        </AdminTabPanel>
      )}

      {mounted("comentarios") && (
        <AdminTabPanel id="comentarios">
          <PremiumGate premium={premium} feature="O mural de comentários">
            <CommentsInbox username={username} pending={comments.pending} approved={comments.approved} enabled={comments.enabled} />
          </PremiumGate>
        </AdminTabPanel>
      )}

      {mounted("layout") && (
        <AdminTabPanel id="layout">
          <PremiumGate premium={premium} feature="O layout do perfil">
            <LayoutEditor initial={layout} />
          </PremiumGate>
        </AdminTabPanel>
      )}

      {mounted("premium") && (
        <AdminTabPanel id="premium">
          <PremiumPlans premium={premium} billing={billing} />
        </AdminTabPanel>
      )}
    </main>
  );
}
