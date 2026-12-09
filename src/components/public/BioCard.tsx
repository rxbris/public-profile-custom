import type { ReactNode } from "react";
import { MapPin } from "lucide-react";
import ActivityWidget from "@/components/public/ActivityWidget";
import { DisplayName } from "@/components/public/DisplayName";
import { LikeButton } from "@/components/public/LikeButton";
import { ViewsCounter } from "@/components/public/ViewsCounter";
import { TrackedLink } from "@/components/public/TrackedLink";
import { PLATFORM_LABELS, SocialIcon } from "@/components/icons/SocialIcons";
import { cardSurfaceStyle, glassLayers } from "@/lib/card-surface";
import type { CardPart } from "@/lib/profile-layout";
import { cn } from "@/lib/utils";
import type { PublicProfile } from "@/types";

// ---------------------------------------------------------------------------
// Cartão central (Server Component; apenas ilhas interativas hidratam no cliente)
// ---------------------------------------------------------------------------

export default function BioCard({ profile, className }: { profile: PublicProfile; className?: string }) {
  // Desfoque do card numa camada à parte: assim o vidro da caixa do Discord (dentro do card) desfoca o
  // fundo de verdade. Ver glassLayers em src/lib/card-surface.ts. A entrada usa `backwards`, nunca
  // `both`: uma animação de opacidade que continua "valendo" depois do fim também prende o desfoque.
  const { box, glass } = glassLayers(cardSurfaceStyle(profile.cardSurface));
  // Layout Premium (beta): avatar ao lado do nome e ordem das partes. Sem Premium, é o padrão.
  const sideAvatar = profile.layout.avatar === "side";

  const identity = (
    <div className="flex flex-col items-center gap-[7px] text-center">
      <DisplayName
        name={profile.displayName}
        font={profile.displayNameFont}
        effect={profile.displayNameEffect}
        badges={profile.badges}
        // Começa num tamanho fluido (sem JS ainda) e o ajuste fino acontece antes de pintar.
        className="text-[clamp(28px,9vw,46px)] leading-tight"
        fit={{ min: 16, max: 46 }}
        // Badges acompanham a largura do card (cqi), não a da tela: num card estreito eles encolhem.
        badgeClassName="size-[clamp(18px,7cqi,30px)]"
      />
      {profile.bio && (
        // whitespace-pre-line: as quebras de linha digitadas no painel aparecem no card.
        <p className="w-full min-w-0 max-w-[442px] text-[16px] leading-relaxed @max-[330px]:text-[14px] whitespace-pre-line text-(--card-text-1) break-words [overflow-wrap:anywhere]">
          {profile.bio}
        </p>
      )}
      {profile.location && (
        <p className="flex max-w-full min-w-0 items-center gap-[4.5px] text-[14px] text-(--card-text-2) @max-[330px]:text-[12.5px]">
          <MapPin className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{profile.location}</span>
        </p>
      )}
    </div>
  );

  const parts: Record<CardPart, ReactNode> = {
    identity: sideAvatar ? (
      // Avatar ao lado do nome. Computador: sempre, e avatar, espaço e texto encolhem com a largura do
      // card (unidades cqi = % da largura do card, não da tela). Tablet: só se o card for largo.
      // Celular (ou card estreito no tablet): o avatar volta para cima do nome.
      <div className="flex flex-col items-center gap-5 md:@[380px]:flex-row xl:flex-row xl:gap-[clamp(10px,5cqi,20px)]">
        <Avatar profile={profile} size="side" />
        <div className="min-w-0 flex-1">{identity}</div>
      </div>
    ) : (
      identity
    ),
    activity: (
      <ActivityWidget
        discordUserId={profile.showDiscordStatus ? profile.discordUserId : null}
        lastOnlineAt={profile.discordLastOnlineAt}
        username={profile.username}
        manualActivityType={profile.manualActivityType}
        manualStatusText={profile.manualStatusText}
        fallbackAvatarUrl={profile.avatarUrl}
        fallbackName={profile.displayName}
        surface={profile.presenceSurface}
      />
    ),
    links:
      profile.socialLinks.length > 0 ? (
        <nav aria-label="Redes sociais" className="flex flex-wrap items-center justify-center gap-[4px]">
          {profile.socialLinks.map((link) => {
            const label = link.label || PLATFORM_LABELS[link.platform] || "Link";
            return (
              <TrackedLink
                key={link.id}
                linkId={link.id}
                href={link.url}
                label={label}
                className="flex size-[40px] items-center justify-center rounded-[14px] text-[32px] text-white/85 transition duration-200 hover:scale-110 hover:text-white hover:drop-shadow-[0_0_10px_rgba(255,255,255,0.55)] focus-visible:scale-110 focus-visible:outline-2 focus-visible:outline-white/60"
              >
                <SocialIcon name={link.iconName} />
              </TrackedLink>
            );
          })}
        </nav>
      ) : null,
  };
  const shown = profile.layout.card.filter((part) => parts[part] !== null);

  return (
    <section
      className={cn(
        "@container relative isolate mx-auto w-[calc(100%-16px)] max-w-[668px] rounded-[27.5px] border border-white/10 p-[27.5px] shadow-2xl motion-safe:animate-[card-in_0.45s_cubic-bezier(0.22,1,0.36,1)_backwards]",
        !sideAvatar && "pt-[64.5px]",
        className,
      )}
      style={box}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" style={glass} />
      {/* Avatar com auréola, flutuando acima do card */}
      {!sideAvatar && (
        <div className="absolute -top-[64.5px] left-1/2 -translate-x-1/2">
          <Avatar profile={profile} size="top" />
        </div>
      )}

      {shown.map((part, i) => (
        <div key={part} className={i > 0 ? "mt-[23px]" : undefined}>
          {parts[part]}
        </div>
      ))}

      {/* Rodapé: visualizações num canto, curtidas no outro */}
      <div className="mt-[23px] flex items-center justify-between text-[14px] text-neutral-400">
        <ViewsCounter username={profile.username} initialViews={profile.viewsCount} />
        <LikeButton username={profile.username} initialLikes={profile.likesCount} />
      </div>
    </section>
  );
}

function Avatar({ profile, size }: { profile: PublicProfile; size: "top" | "side" }) {
  return (
    <div className="relative shrink-0">
      {profile.hasHaloEffect && (
        <svg
          viewBox="0 0 100 30"
          aria-hidden
          className={cn(
            "absolute left-1/2 -translate-x-1/2 will-change-transform motion-safe:animate-[halo-float_3.2s_ease-in-out_infinite]",
            size === "top"
              ? "-top-[23px] w-[92px]"
              : "-top-[19px] w-[78px] xl:top-[calc(-1*clamp(10px,5cqi,19px))] xl:w-[clamp(42px,21cqi,78px)]",
          )}
          // Brilho dourado estático: a camada é desenhada uma vez e só se move (transform), sem refazer o filtro por quadro.
          style={{ filter: "drop-shadow(0 0 12px rgba(255, 215, 0, 0.7))" }}
        >
          <ellipse cx="50" cy="15" rx="40" ry="9" fill="none" stroke="#ffd700" strokeWidth="4.5" />
          <ellipse cx="50" cy="15" rx="40" ry="9" fill="none" stroke="#fff6c2" strokeWidth="1.2" opacity="0.9" />
        </svg>
      )}
      <div
        className={cn(
          "overflow-hidden rounded-full border-2 border-white/15 bg-neutral-800 shadow-xl",
          size === "top" ? "size-[110px]" : "size-[96px] xl:size-[clamp(52px,26cqi,96px)]",
        )}
        style={profile.hasHaloEffect ? { boxShadow: "0 0 28px rgba(255, 215, 0, 0.25)" } : undefined}
      >
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- avatar pode ser GIF/URL arbitrária do R2
          <img src={profile.avatarUrl} alt={profile.displayName} decoding="async" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center font-display text-[41.5px] text-white/80">
            {profile.displayName.slice(0, 1)}
          </span>
        )}
      </div>
    </div>
  );
}
