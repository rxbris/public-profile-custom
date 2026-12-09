import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { notFound } from "next/navigation";
import { cache } from "react";
import { preconnect } from "react-dom";
import { prisma } from "@/lib/db";
import { notBannedWhere } from "@/lib/roles";
import { BACKGROUND_EFFECT_DEFAULT, isBackgroundEffect } from "@/lib/background-effects";
import { sanitizeBadges } from "@/lib/badges";
import { DISPLAY_NAME_EFFECT_DEFAULT, DISPLAY_NAME_FONT_DEFAULT, isDisplayNameEffect, isDisplayNameFont } from "@/lib/display-name";
import BackgroundMedia from "@/components/public/BackgroundMedia";
import BioCard from "@/components/public/BioCard";
import AudioPlayer from "@/components/public/AudioPlayer";
import EnterScreen from "@/components/public/EnterScreen";
import { ComingSoonPanel } from "@/components/public/ComingSoonPanel";
import { FavoriteGamesPanel } from "@/components/public/FavoriteGamesPanel";
import { CommentsWall } from "@/components/public/CommentsWall";
import { CustomCursor } from "@/components/public/CustomCursor";
import { CreateYoursPopup } from "@/components/public/CreateYoursPopup";
import { DeviceOnly } from "@/components/public/DeviceOnly";
import { isPremiumUser, premiumUserSelect } from "@/lib/premium";
import { DEFAULT_LAYOUT, mobileOrder, placeOf, sanitizeLayout, tabletColumns, type Slot, type WidgetId } from "@/lib/profile-layout";
import { favoriteGamesLimit, sanitizeFavoriteGames } from "@/lib/games";
import { PUBLIC_COMMENTS_LIMIT } from "@/lib/comments";
import { cn } from "@/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { tracksLimit, type PublicProfile } from "@/types";

// Cache ISR de 2 min + invalidação imediata sob demanda (revalidateProfilePages) ao salvar no painel.
// Mudanças no painel aparecem na hora sem derrubar o servidor batendo no PostgreSQL a cada visita.
export const revalidate = 120;

/**
 * Lista vazia = nenhum perfil é gerado no build; cada um é gerado na primeira visita e a página inteira
 * (HTML pronto) fica em cache até expirar ou ser invalidada. Sem esta função a rota seria renderizada
 * do zero a cada visita, mesmo com `revalidate` (ver generate-static-params nos docs do Next).
 */
export async function generateStaticParams(): Promise<{ username: string }[]> {
  return [];
}

async function fetchPublicProfile(normalizedUsername: string): Promise<PublicProfile | null> {
  const profile = await prisma.profile.findFirst({
    // Conta banida (em vigor) não tem página pública.
    where: { user: { username: { equals: normalizedUsername, mode: "insensitive" }, ...notBannedWhere() } },
    // Duplicatas antigas de caixa ("Admin"/"admin"): escolha determinística, igual às APIs de views/likes/presence.
    orderBy: { user: { createdAt: "asc" } },
    include: {
      user: { select: { username: true, ...premiumUserSelect() } },
      // Só os aprovados pelo dono chegam ao perfil (os pendentes ficam na aba Comentários do painel).
      comments: {
        where: { status: "APPROVED" },
        orderBy: { createdAt: "desc" },
        take: PUBLIC_COMMENTS_LIMIT,
        select: {
          id: true,
          body: true,
          createdAt: true,
          author: { select: { username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
        },
      },
      socialLinks: {
        where: { isActive: true },
        orderBy: { orderIndex: "asc" },
        select: { id: true, platform: true, label: true, url: true, iconName: true },
      },
      tracks: {
        where: { audioUrl: { not: null } },
        orderBy: { orderIndex: "asc" },
        select: { id: true, title: true, artist: true, audioUrl: true, coverUrl: true },
      },
    },
  });
  if (!profile) return null;
  // Recursos Premium só aparecem enquanto o dono for Premium; os dados ficam guardados para quando voltar.
  const premium = isPremiumUser(profile.user);
  const comments = premium
    ? profile.comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        author: {
          username: c.author.username,
          displayName: c.author.profile?.displayName ?? c.author.username,
          avatarUrl: c.author.profile?.avatarUrl ?? null,
        },
      }))
    : [];

  // Somente campos públicos chegam ao cliente (nada de userId/ids internos do perfil).
  return {
    username: profile.user.username,
    displayName: profile.displayName,
    displayNameFont: isDisplayNameFont(profile.displayNameFont) ? profile.displayNameFont : DISPLAY_NAME_FONT_DEFAULT,
    displayNameEffect: isDisplayNameEffect(profile.displayNameEffect) ? profile.displayNameEffect : DISPLAY_NAME_EFFECT_DEFAULT,
    badges: sanitizeBadges(profile.badges),
    bio: profile.bio,
    location: profile.location,
    avatarUrl: profile.avatarUrl,
    // Auréola é do Premium: a escolha fica guardada e volta sozinha se o Premium voltar.
    hasHaloEffect: premium && profile.hasHaloEffect,
    customCursorUrl: profile.customCursorUrl,
    backgroundType: profile.backgroundType,
    backgroundUrl: profile.backgroundUrl,
    // Valor desconhecido no banco (ex.: efeito removido do código) vira "nenhum".
    backgroundEffect: isBackgroundEffect(profile.backgroundEffect) ? profile.backgroundEffect : BACKGROUND_EFFECT_DEFAULT,
    // Só faixas com arquivo entram no player.
    shuffleTracks: profile.shuffleTracks,
    // Até 2 sem Premium, 6 com (quem perde o Premium mantém as faixas; só as primeiras tocam).
    tracks: profile.tracks.flatMap((t) => (t.audioUrl ? [{ ...t, audioUrl: t.audioUrl }] : [])).slice(0, tracksLimit(premium)),
    // Tudo aqui é serializado no HTML (payload RSC): o que está desativado nem chega ao navegador.
    // Com o Discord desligado, o ID não vaza; com ele ligado, a atividade manual não é usada.
    discordUserId: profile.showDiscordStatus ? profile.discordUserId : null,
    showDiscordStatus: profile.showDiscordStatus,
    discordLastOnlineAt: profile.showDiscordStatus ? (profile.discordLastOnlineAt?.toISOString() ?? null) : null,
    manualStatusText: profile.showDiscordStatus ? null : profile.manualStatusText,
    manualActivityType: profile.showDiscordStatus ? null : profile.manualActivityType,
    viewsCount: profile.viewsCount,
    likesCount: profile.likesCount,
    socialLinks: profile.socialLinks,
    cardSurface: {
      opacity: profile.cardOpacity,
      blur: profile.cardBlur,
      bgColor: profile.cardBgColor,
      nameColor: profile.cardNameColor,
      textColor: profile.cardTextColor,
    },
    presenceSurface: {
      opacity: profile.presenceOpacity,
      blur: profile.presenceBlur,
      bgColor: profile.presenceBgColor,
      textColor: profile.presenceTextColor,
    },
    premium,
    layout: premium ? sanitizeLayout(profile.layout) : structuredClone(DEFAULT_LAYOUT),
    // Jogos para todos: 2 sem Premium, 6 com (quem perde o Premium mantém a lista; só os primeiros aparecem).
    favoriteGames: sanitizeFavoriteGames(profile.favoriteGames).slice(0, favoriteGamesLimit(premium)),
    commentsOpen: premium && profile.commentsEnabled,
    comments,
  };
}

/** Memoizado por requisição e cacheado por usuário com invalidação imediata via revalidateProfilePages. */
const getPublicProfile = cache(async (username: string): Promise<PublicProfile | null> => {
  const key = username.toLowerCase();
  // A versão na chave muda quando o formato do perfil muda: o cache antigo não é reaproveitado.
  return unstable_cache(() => fetchPublicProfile(key), ["public-profile-v3", key], {
    revalidate: 120,
    tags: ["profiles", `profile:${key}`],
  })();
});

export async function generateMetadata({ params }: PageProps<"/[username]">): Promise<Metadata> {
  const profile = await getPublicProfile((await params).username);
  if (!profile) return { title: "Perfil não encontrado" };
  return {
    // Nome da aba: "@usuário" (ex.: "@rubris")
    title: `@${profile.username}`,
    description: profile.bio ?? undefined,
    openGraph: {
      title: profile.displayName,
      description: profile.bio ?? undefined,
      images: profile.avatarUrl ? [profile.avatarUrl] : undefined,
    },
  };
}

export default async function ProfilePage({ params }: PageProps<"/[username]">) {
  const profile = await getPublicProfile((await params).username);
  if (!profile) notFound();

  // Cada peça do layout, já sabendo se existe para este perfil (sem música não há player etc.).
  // Todas ocupam a largura do bloco onde estão; o espaço entre elas vem do bloco.
  const fill = "mx-0 mt-0 w-full max-w-none";
  const widgets: Record<WidgetId, ReactNode> = {
    // Avatar em cima "flutua" acima do card: o espaço dele fica reservado no próprio bloco.
    profile: (
      <div className={profile.layout.avatar === "top" ? "pt-[64.5px]" : undefined}>
        <BioCard profile={profile} className={fill} />
      </div>
    ),
    player:
      profile.tracks.length > 0 ? (
        <AudioPlayer tracks={profile.tracks} shuffle={profile.shuffleTracks} surface={profile.cardSurface} className={fill} />
      ) : null,
    stats: profile.premium ? <ComingSoonPanel kind="stats" surface={profile.cardSurface} className={fill} /> : null,
    // Com jogos, a vitrine aparece para todos. Sem jogos: no Premium a peça fica com o aviso "em breve"
    // (como era antes); no plano grátis ela some.
    games:
      profile.favoriteGames.length > 0 ? (
        <FavoriteGamesPanel games={profile.favoriteGames} surface={profile.cardSurface} className={fill} />
      ) : profile.premium ? (
        <ComingSoonPanel kind="games" surface={profile.cardSurface} className={fill} />
      ) : null,
    // O mural aparece aberto, ou fechado mas com recados já aprovados (só leitura).
    comments:
      profile.commentsOpen || profile.comments.length > 0 ? (
        <CommentsWall
          username={profile.username}
          comments={profile.comments}
          open={profile.commentsOpen}
          surface={profile.cardSurface}
          className={fill}
        />
      ) : null,
  };
  const { columns } = profile.layout;
  // Só as peças que existem; bloco sem nenhuma nem é desenhado.
  const exists = (w: WidgetId) => !!widgets[w];
  const items = (slot: Slot) => profile.layout.slots[slot].filter(exists);

  // Duas montagens (ver DeviceOnly): uma para computador e celular, outra para tablet. A primeira só
  // aparece fora do tablet, então nela `xl:` é o computador e `max-xl:` é o celular (em pé ou deitado).
  // Celular: uma coluna com ordem própria. Os blocos viram `display: contents` e cada peça se posiciona
  // pela `order` da coluna (o mesmo HTML do computador, sem player ou Discord em dobro). Peça removida
  // no computador não está em bloco nenhum, então não existe aqui em aparelho nenhum.
  const phone = mobileOrder(profile.layout).filter(exists);
  const piece = (w: WidgetId) => (
    <div
      key={w}
      data-widget={w}
      className={cn("min-w-0", phone.includes(w) ? "max-xl:order-[var(--m-order)]" : "max-xl:hidden")}
      style={{ "--m-order": phone.indexOf(w) } as CSSProperties}
    >
      {widgets[w]}
    </div>
  );
  const slotBox = (slot: Slot, className?: string) =>
    items(slot).length > 0 ? (
      <div key={slot} className={cn("contents xl:flex xl:min-w-0 xl:flex-col xl:gap-4", className)}>
        {items(slot).map(piece)}
      </div>
    ) : null;
  const centerSlots = (["top", "main", "below"] as const).filter((s) => items(s).length > 0);
  const sides = { left: items("left").length > 0, right: items("right").length > 0 };
  const single = "xl:col-span-2 xl:mx-auto xl:w-full xl:max-w-[668px]";
  // Computador com o card numa coluna lateral: as laterais têm no mínimo 360 px e o centro encolhe
  // (de 668 até 440 px) para dar esse espaço; com sobra, o centro volta aos 668 px antes das laterais crescerem.
  const profileAside = ["left", "right"].includes(placeOf(profile.layout, "profile"));
  const desktopGrid = profileAside
    ? "xl:max-w-[1400px] xl:grid-cols-[minmax(360px,1fr)_minmax(440px,668px)_minmax(360px,1fr)] xl:px-6 2xl:max-w-[1560px] 2xl:px-0"
    : "xl:max-w-[1240px] xl:grid-cols-[minmax(0,1fr)_668px_minmax(0,1fr)] xl:px-0 2xl:max-w-[1560px]";

  // Tablet (em pé ou deitado): duas colunas próprias ou, sem elas, as do computador.
  const tablet = tabletColumns(profile.layout, exists);
  const tabletBoth = tablet.left.length > 0 && tablet.right.length > 0;

  if (profile.showDiscordStatus && profile.discordUserId) {
    preconnect("https://api.lanyard.rest");
    preconnect("https://cdn.discordapp.com", { crossOrigin: "anonymous" });
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-0 pt-8 pb-10">
      {/* Cursor do dono: imagem de até 32×32 que segue o mouse (anima GIF/WebP) */}
      {profile.customCursorUrl && <CustomCursor url={profile.customCursorUrl} />}
      <BackgroundMedia
        type={profile.backgroundType}
        url={profile.backgroundUrl}
        effect={profile.backgroundEffect}
        hasMusic={profile.tracks.length > 0}
      />
      {/* Computador: 3 colunas [esquerda | topo, centro, embaixo | direita] ou 2 [topo / esquerda | direita].
          Tablet: 2 colunas do layout de tablet. Celular: uma coluna na ordem do layout de celular. */}
      <DeviceOnly tablet={false}>
        {columns === 3 ? (
          <div
            className={cn(
              "grid w-full max-w-[668px] grid-cols-1 gap-x-6 gap-y-4 px-2 tablet:hidden xl:items-center",
              desktopGrid,
            )}
          >
            {centerSlots.length > 0 && (
              <div key="center" className="contents xl:col-start-2 xl:row-start-1 xl:flex xl:min-w-0 xl:flex-col xl:gap-4">
                {centerSlots.map((s) => slotBox(s))}
              </div>
            )}
            {slotBox("left", "xl:col-start-1 xl:row-start-1")}
            {slotBox("right", "xl:col-start-3 xl:row-start-1")}
          </div>
        ) : (
          <div className="grid w-full max-w-[668px] grid-cols-1 gap-x-6 gap-y-4 px-2 tablet:hidden xl:max-w-[1240px] xl:grid-cols-2 xl:items-start xl:px-0 2xl:max-w-[1560px]">
            {slotBox("top", single)}
            {/* Só um lado com peças: ele fica no meio, com a largura do card. */}
            {slotBox("left", sides.right ? "xl:col-start-1" : single)}
            {slotBox("right", sides.left ? "xl:col-start-2" : `${single} xl:col-start-1`)}
          </div>
        )}
      </DeviceOnly>
      <DeviceOnly tablet>
        {/* Só uma coluna com peças: ela fica no meio, com a largura do card. */}
        <div
          className={cn(
            "hidden w-full gap-x-6 gap-y-4 px-4 tablet:grid",
            tabletBoth ? "max-w-[1100px] grid-cols-2 items-start" : "max-w-[668px] grid-cols-1",
          )}
        >
          {(["left", "right"] as const).map(
            (col) =>
              tablet[col].length > 0 && (
                <div key={col} className="flex min-w-0 flex-col gap-4">
                  {tablet[col].map((w) => (
                    <div key={w} data-widget={w} className="min-w-0">
                      {widgets[w]}
                    </div>
                  ))}
                </div>
              ),
          )}
        </div>
      </DeviceOnly>
      {/* Só existe quando há música: o clique de entrada é o que libera o som no navegador. */}
      {profile.tracks.length > 0 && <EnterScreen />}
      {/* Convite para visitantes criarem a própria página. Perfis Premium ficam sem ele. */}
      {!profile.premium && <CreateYoursPopup />}
    </main>
  );
}
