import { MapPin } from "lucide-react";
import ActivityWidget from "@/components/public/ActivityWidget";
import { DisplayName } from "@/components/public/DisplayName";
import { LikeButton } from "@/components/public/LikeButton";
import { ViewsCounter } from "@/components/public/ViewsCounter";
import { PLATFORM_LABELS, SocialIcon } from "@/components/icons/SocialIcons";
import { cardSurfaceStyle, glassLayers } from "@/lib/card-surface";
import type { PublicProfile } from "@/types";

// ---------------------------------------------------------------------------
// Cartão central (Server Component; apenas ilhas interativas hidratam no cliente)
// ---------------------------------------------------------------------------

export default function BioCard({ profile }: { profile: PublicProfile }) {
  // Desfoque do card numa camada à parte: assim o vidro da caixa do Discord (dentro do card) desfoca o
  // fundo de verdade. Ver glassLayers em src/lib/card-surface.ts. A entrada usa `backwards`, nunca
  // `both`: uma animação de opacidade que continua "valendo" depois do fim também prende o desfoque.
  const { box, glass } = glassLayers(cardSurfaceStyle(profile.cardSurface));
  return (
    <section
      className="relative isolate mx-auto w-[calc(100%-16px)] max-w-[668px] rounded-[27.5px] border border-white/10 p-[27.5px] pt-[64.5px] shadow-2xl motion-safe:animate-[card-in_0.45s_cubic-bezier(0.22,1,0.36,1)_backwards]"
      style={box}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" style={glass} />
      {/* Avatar com auréola */}
      <div className="absolute -top-[64.5px] left-1/2 -translate-x-1/2">
        <div className="relative">
          {profile.hasHaloEffect && (
            <svg
              viewBox="0 0 100 30"
              aria-hidden
              className="absolute -top-[23px] left-1/2 w-[92px] -translate-x-1/2 will-change-transform motion-safe:animate-[halo-float_3.2s_ease-in-out_infinite]"
              // Brilho dourado estático: a camada é desenhada uma vez e só se move (transform), sem refazer o filtro por quadro.
              style={{ filter: "drop-shadow(0 0 12px rgba(255, 215, 0, 0.7))" }}
            >
              <ellipse cx="50" cy="15" rx="40" ry="9" fill="none" stroke="#ffd700" strokeWidth="4.5" />
              <ellipse cx="50" cy="15" rx="40" ry="9" fill="none" stroke="#fff6c2" strokeWidth="1.2" opacity="0.9" />
            </svg>
          )}
          <div
            className="size-[110px] overflow-hidden rounded-full border-2 border-white/15 bg-neutral-800 shadow-xl"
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
      </div>

      {/* Identidade */}
      <div className="flex flex-col items-center gap-[7px] text-center">
        <DisplayName
          name={profile.displayName}
          font={profile.displayNameFont}
          effect={profile.displayNameEffect}
          badges={profile.badges}
          // Começa num tamanho fluido (sem JS ainda) e o ajuste fino acontece antes de pintar.
          className="text-[clamp(28px,9vw,46px)] leading-tight"
          fit={{ min: 16, max: 46 }}
        />
        {profile.bio && (
          // whitespace-pre-line: as quebras de linha digitadas no painel aparecem no card.
          <p className="w-full min-w-0 max-w-[442px] text-[16px] leading-relaxed whitespace-pre-line text-(--card-text-1) break-words [overflow-wrap:anywhere]">
            {profile.bio}
          </p>
        )}
        {profile.location && (
          <p className="flex max-w-full min-w-0 items-center gap-[4.5px] text-[14px] text-(--card-text-2)">
            <MapPin className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{profile.location}</span>
          </p>
        )}
      </div>

      {/* Atividade */}
      <div className="mt-[23px]">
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
      </div>

      {/* Redes sociais */}
      {profile.socialLinks.length > 0 && (
        <nav aria-label="Redes sociais" className="mt-[23px] flex flex-wrap items-center justify-center gap-[4px]">
          {profile.socialLinks.map((link) => {
            const label = link.label || PLATFORM_LABELS[link.platform] || "Link";
            return (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                aria-label={label}
                title={label}
                className="flex size-[40px] items-center justify-center rounded-[14px] text-[32px] text-white/85 transition duration-200 hover:scale-110 hover:text-white hover:drop-shadow-[0_0_10px_rgba(255,255,255,0.55)] focus-visible:scale-110 focus-visible:outline-2 focus-visible:outline-white/60"
              >
                <SocialIcon name={link.iconName} />
              </a>
            );
          })}
        </nav>
      )}

      {/* Rodapé: visualizações num canto, curtidas no outro */}
      <div className="mt-[23px] flex items-center justify-between text-[14px] text-neutral-400">
        <ViewsCounter username={profile.username} initialViews={profile.viewsCount} />
        <LikeButton username={profile.username} initialLikes={profile.likesCount} />
      </div>
    </section>
  );
}
