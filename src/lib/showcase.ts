import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { notBannedWhere } from "@/lib/roles";
import { isPremiumUser, premiumUserSelect } from "@/lib/premium";
import { sanitizeBadges } from "@/lib/badges";
import { DISPLAY_NAME_EFFECT_DEFAULT, DISPLAY_NAME_FONT_DEFAULT, isDisplayNameEffect, isDisplayNameFont } from "@/lib/display-name";
import type { ShowcaseProfile } from "@/types";

/** Perfis escolhidos para o carrossel da página inicial, na ordem em que aparecem. */
export const SHOWCASE_USERNAMES = ["rubris", "otosaka", "correa", "grciadavi", "alan", "zyjoao"] as const;

/**
 * Versão da miniatura: muda quando o fundo muda, então a URL da miniatura pode ficar em cache
 * "para sempre" no navegador e na CDN sem nunca mostrar um fundo antigo.
 */
export function showcaseThumbVersion(backgroundUrl: string): string {
  return createHash("sha256").update(backgroundUrl).digest("hex").slice(0, 12);
}

function thumbUrlFor(username: string, type: string, backgroundUrl: string | null): string | null {
  // Vídeo não tem quadro parado gerado aqui: a carta usa o degradê até ir para o meio.
  if (!backgroundUrl || type === "VIDEO") return null;
  return `/api/showcase/thumb/${encodeURIComponent(username.toLowerCase())}?v=${showcaseThumbVersion(backgroundUrl)}`;
}

async function fetchShowcaseProfiles(): Promise<ShowcaseProfile[]> {
  const rows = await prisma.profile.findMany({
    // Conta banida some do carrossel (a página dela responde 404).
    where: { user: { username: { in: [...SHOWCASE_USERNAMES], mode: "insensitive" }, ...notBannedWhere() } },
    // Duplicatas antigas de caixa ("Admin"/"admin"): fica a mais antiga, igual à página pública.
    orderBy: { user: { createdAt: "asc" } },
    select: {
      user: { select: { username: true, ...premiumUserSelect() } },
      displayName: true,
      displayNameFont: true,
      displayNameEffect: true,
      badges: true,
      bio: true,
      avatarUrl: true,
      hasHaloEffect: true,
      backgroundType: true,
      backgroundUrl: true,
      viewsCount: true,
      likesCount: true,
      cardOpacity: true,
      cardBlur: true,
      cardBgColor: true,
      cardNameColor: true,
      cardTextColor: true,
      // Só a primeira faixa com arquivo, na ordem do player: é a da prévia.
      tracks: {
        where: { audioUrl: { not: null } },
        orderBy: { orderIndex: "asc" },
        take: 1,
        select: { title: true, artist: true, audioUrl: true, coverUrl: true },
      },
    },
  });

  const byName = new Map<string, ShowcaseProfile>();
  for (const p of rows) {
    const key = p.user.username.toLowerCase();
    if (byName.has(key)) continue;
    const first = p.tracks[0];
    // Só campos públicos (os mesmos que a página do perfil já mostra).
    byName.set(key, {
      username: p.user.username,
      displayName: p.displayName,
      displayNameFont: isDisplayNameFont(p.displayNameFont) ? p.displayNameFont : DISPLAY_NAME_FONT_DEFAULT,
      displayNameEffect: isDisplayNameEffect(p.displayNameEffect) ? p.displayNameEffect : DISPLAY_NAME_EFFECT_DEFAULT,
      badges: sanitizeBadges(p.badges),
      bio: p.bio,
      avatarUrl: p.avatarUrl,
      // Auréola só com Premium, igual à página do perfil.
      hasHaloEffect: isPremiumUser(p.user) && p.hasHaloEffect,
      backgroundType: p.backgroundType,
      backgroundUrl: p.backgroundUrl,
      viewsCount: p.viewsCount,
      likesCount: p.likesCount,
      thumbUrl: thumbUrlFor(p.user.username, p.backgroundType, p.backgroundUrl),
      track: first?.audioUrl ? { ...first, audioUrl: first.audioUrl } : null,
      cardSurface: {
        opacity: p.cardOpacity,
        blur: p.cardBlur,
        bgColor: p.cardBgColor,
        nameColor: p.cardNameColor,
        textColor: p.cardTextColor,
      },
    });
  }
  return SHOWCASE_USERNAMES.flatMap((name) => byName.get(name) ?? []);
}

/**
 * Em cache por 5 min. Salvar qualquer perfil no painel invalida "landing-example" (ver
 * revalidateProfilePages), então a carta de quem mudou algo se atualiza na hora.
 */
export const getShowcaseProfiles = unstable_cache(fetchShowcaseProfiles, ["landing-showcase-v2"], {
  revalidate: 300,
  tags: ["landing-example", "profiles"],
});
