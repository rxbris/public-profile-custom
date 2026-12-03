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
import { AboutCreator } from "@/components/AboutCreator";
import { CustomCursor } from "@/components/public/CustomCursor";
import { CreateYoursPopup } from "@/components/public/CreateYoursPopup";
import { CREATOR_USERNAME } from "@/lib/brand";
import type { PublicProfile } from "@/types";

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
      user: { select: { username: true } },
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
    hasHaloEffect: profile.hasHaloEffect,
    customCursorUrl: profile.customCursorUrl,
    backgroundType: profile.backgroundType,
    backgroundUrl: profile.backgroundUrl,
    // Valor desconhecido no banco (ex.: efeito removido do código) vira "nenhum".
    backgroundEffect: isBackgroundEffect(profile.backgroundEffect) ? profile.backgroundEffect : BACKGROUND_EFFECT_DEFAULT,
    // Só faixas com arquivo entram no player.
    shuffleTracks: profile.shuffleTracks,
    tracks: profile.tracks.flatMap((t) => (t.audioUrl ? [{ ...t, audioUrl: t.audioUrl }] : [])),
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
  };
}

/** Memoizado por requisição e cacheado por usuário com invalidação imediata via revalidateProfilePages. */
const getPublicProfile = cache(async (username: string): Promise<PublicProfile | null> => {
  const key = username.toLowerCase();
  return unstable_cache(() => fetchPublicProfile(key), ["public-profile", key], {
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

  if (profile.showDiscordStatus && profile.discordUserId) {
    preconnect("https://api.lanyard.rest");
    preconnect("https://cdn.discordapp.com", { crossOrigin: "anonymous" });
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-0 pt-24 pb-10">
      {/* Cursor do dono: imagem de até 32×32 que segue o mouse (anima GIF/WebP) */}
      {profile.customCursorUrl && <CustomCursor url={profile.customCursorUrl} />}
      <BackgroundMedia
        type={profile.backgroundType}
        url={profile.backgroundUrl}
        effect={profile.backgroundEffect}
        hasMusic={profile.tracks.length > 0}
      />
      {/* Telas largas: [jogo | card | favoritos]. Menores: card em cima e os dois blocos embaixo. */}
      <div className="grid w-full max-w-[668px] grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:max-w-[1240px] xl:grid-cols-[minmax(0,1fr)_668px_minmax(0,1fr)] xl:items-center">
        <div className="sm:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-start-1">
          <BioCard profile={profile} />
          {profile.tracks.length > 0 && <AudioPlayer tracks={profile.tracks} shuffle={profile.shuffleTracks} surface={profile.cardSurface} />}
          {/* Sobre o criador do site, só no perfil dele; no celular vem antes dos blocos "em breve" */}
          {profile.username.toLowerCase() === CREATOR_USERNAME && <AboutCreator variant="compact" />}
        </div>
        {/* TEMPORÁRIO: blocos "em breve" (informações de jogo e jogos favoritos) */}
        <ComingSoonPanel kind="stats" surface={profile.cardSurface} className="mx-2 xl:col-start-1 xl:row-start-1 xl:mx-0" />
        <ComingSoonPanel kind="games" surface={profile.cardSurface} className="mx-2 xl:col-start-3 xl:row-start-1 xl:mx-0" />
      </div>
      {/* Só existe quando há música: o clique de entrada é o que libera o som no navegador. */}
      {profile.tracks.length > 0 && <EnterScreen />}
      {/* Convite para visitantes criarem a própria página (leva à página inicial) */}
      <CreateYoursPopup />
    </main>
  );
}
