import { GamesIcon } from "@/components/icons/WidgetIcons";
import { cardSurfaceStyle, type CardSurface } from "@/lib/card-surface";
import { gameKey, gameUrl, type FavoriteGame } from "@/lib/games";
import { cn } from "@/lib/utils";

/** Vitrine dos jogos favoritos (2 no plano grátis, 6 no Premium). Cada capa leva à página do jogo (loja da Steam ou SteamGridDB). */
export function FavoriteGamesPanel({
  games,
  surface,
  className,
}: {
  games: FavoriteGame[];
  surface: CardSurface;
  className?: string;
}) {
  return (
    <aside
      aria-label="Jogos favoritos"
      className={cn(
        "relative overflow-hidden rounded-[27.5px] border border-white/10 p-5 shadow-2xl motion-safe:animate-[card-in_0.45s_cubic-bezier(0.22,1,0.36,1)_0.12s_backwards]",
        className,
      )}
      style={cardSurfaceStyle(surface)}
    >
      <header className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-white/[0.06]">
          <GamesIcon className="size-[18px] text-amber-300" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold text-white">Jogos favoritos</h2>
          <p className="truncate text-xs text-neutral-500">
            {games.length} {games.length === 1 ? "jogo" : "jogos"} na vitrine
          </p>
        </div>
      </header>

      <ul className="mt-4 grid grid-cols-2 gap-2.5">
        {games.map((game) => (
          <li key={gameKey(game)}>
            <a
              href={gameUrl(game)}
              target="_blank"
              rel="noopener noreferrer nofollow"
              title={game.name}
              className="group block overflow-hidden rounded-xl border border-white/10 bg-black/30 transition hover:border-amber-300/40 focus-visible:outline-2 focus-visible:outline-white/60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- capa vinda do CDN da Steam ou do SteamGridDB (liberados no CSP) */}
              <img
                src={game.imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="aspect-[460/215] w-full object-cover transition duration-300 group-hover:scale-[1.04]"
              />
              <span className="block truncate px-2.5 py-1.5 text-xs font-medium text-neutral-200">{game.name}</span>
            </a>
          </li>
        ))}
      </ul>
      {/* Crédito às capas da comunidade quando vêm do SteamGridDB */}
      {games.some((g) => g.source === "sgdb") && <p className="mt-3 text-right text-[10px] text-neutral-500">Capas: SteamGridDB</p>}
    </aside>
  );
}
