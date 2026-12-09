"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Search, X } from "lucide-react";
import { GamesIcon, PremiumIcon } from "@/components/icons/WidgetIcons";
import { saveFavoriteGames, searchGames } from "@/actions/premium";
import { FREE_FAVORITE_GAMES, MAX_FAVORITE_GAMES, favoriteGamesLimit, gameKey, type FavoriteGame, type GameSearchResult, type GameSource } from "@/lib/games";
import { shift } from "@/lib/profile-layout";
import { cn } from "@/lib/utils";
import { SaveBar, useSaveBarEffects } from "./CardAppearance";
import { useAdminTab } from "./AdminTabs";
import { SectionHeading } from "./SectionHeading";
import { cardClass, inputClass, panelClass, type Notice } from "./ui";

/** Jogo na lista em edição: os recém-adicionados ainda não têm a capa grande (vem ao salvar). */
type DraftGame = { source: GameSource; id: number; name: string; imageUrl: string | null };

const SEARCH_DELAY_MS = 400;

/**
 * Aba Jogos (para todos): busca na Steam e no SteamGridDB e monta a vitrine de favoritos, com até 2
 * jogos no plano grátis e 6 no Premium. Mudanças são salvas pela barra flutuante (como nas outras abas).
 */
export default function FavoriteGamesEditor({ initial, premium }: { initial: FavoriteGame[]; premium: boolean }) {
  const [games, setGames] = useState<DraftGame[]>(initial);
  const [saved, setSaved] = useState<DraftGame[]>(initial);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<GameSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, startSaving] = useTransition();
  const latest = useRef("");

  // Busca enquanto digita (com uma pausa), descartando respostas de buscas antigas.
  useEffect(() => {
    const q = term.trim();
    latest.current = q;
    if (q.length < 2) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await searchGames(q);
      if (latest.current !== q) return;
      setSearching(false);
      if (res.ok) {
        setResults(res.data ?? []);
        setSearchError(res.data?.length ? null : "Nenhum jogo encontrado com esse nome.");
      } else {
        setResults([]);
        setSearchError(res.error);
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const limit = favoriteGamesLimit(premium);
  const full = games.length >= limit;
  // Quem perdeu o Premium pode ter mais jogos que o limite: só os primeiros aparecem no perfil.
  const over = games.length - limit;
  const dirty = games.map(gameKey).join(",") !== saved.map(gameKey).join(",");
  useSaveBarEffects(dirty, notice, setNotice);

  const edit = (fn: (list: DraftGame[]) => DraftGame[]) => {
    setGames(fn);
    setNotice(null);
  };
  const add = (r: GameSearchResult) => {
    if (full || games.some((g) => gameKey(g) === gameKey(r))) return;
    edit((list) => [...list, { source: r.source, id: r.id, name: r.name, imageUrl: r.thumbUrl }]);
  };

  const save = () =>
    startSaving(async () => {
      const res = await saveFavoriteGames(games.map((g) => ({ source: g.source, id: g.id })));
      if (res.ok && res.data) {
        setGames(res.data);
        setSaved(res.data);
      }
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "Salvo." } : { kind: "error", text: res.error });
    });

  return (
    <section id="jogos" aria-labelledby="jogos-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="Jogos"
        id="jogos-titulo"
        title="Jogos favoritos"
        text={`Monte a vitrine do seu perfil com até ${limit} jogos, da Steam ou de fora dela (LoL, Valorant, Fortnite...). Cada capa leva à página do jogo.`}
      />
      {!premium && <PremiumHint />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Busca */}
        <div>
          <label className="relative block">
            <span className="sr-only">Buscar jogo</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-neutral-500" aria-hidden />
            <input
              value={term}
              onChange={(e) => {
                const value = e.target.value.slice(0, 60);
                setTerm(value);
                // Busca curta demais: limpa a lista na hora (a busca em si só roda com 2+ letras).
                if (value.trim().length < 2) {
                  setResults([]);
                  setSearchError(null);
                  setSearching(false);
                }
              }}
              placeholder="Buscar jogo (ex.: Valorant, Counter-Strike)"
              className={cn(inputClass, "pl-11")}
            />
            {searching && <Loader2 className="absolute top-1/2 right-4 size-4 -translate-y-1/2 animate-spin text-neutral-500" aria-hidden />}
          </label>
          {searchError && <p className="mt-3 text-sm text-neutral-400">{searchError}</p>}
          <ul className="mt-3 space-y-1.5" aria-label="Resultados da busca">
            {results.map((r) => {
              const added = games.some((g) => gameKey(g) === gameKey(r));
              return (
                <li key={gameKey(r)}>
                  <button
                    type="button"
                    onClick={() => add(r)}
                    disabled={added || full}
                    className={cn(
                      cardClass,
                      "flex w-full items-center gap-3 p-2 text-left transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50",
                    )}
                  >
                    <GameThumb url={r.thumbUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-white">{r.name}</span>
                      <span className="block text-[11px] text-neutral-500">
                        {r.source === "steam" ? "Steam" : "SteamGridDB"}
                        {r.year ? ` · ${r.year}` : ""}
                      </span>
                    </span>
                    <span className="flex size-8 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300">
                      {added ? <span className="text-xs">✓</span> : <Plus className="size-4" aria-hidden />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11px] text-neutral-600">Jogos e capas da Steam e do SteamGridDB (capas feitas pela comunidade).</p>
        </div>

        {/* Vitrine em edição */}
        <div className={`${cardClass} p-4`}>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium text-white">Sua vitrine</p>
            <span className="text-xs text-neutral-500 tabular-nums">
              {games.length}/{limit}
            </span>
          </div>
          {games.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-neutral-500">
              <GamesIcon className="size-8 text-neutral-600" aria-hidden />
              Busque um jogo e toque nele para adicionar.
            </div>
          ) : (
            <ol className="space-y-1.5">
              {games.map((g, i) => (
                <li key={gameKey(g)} className={cn("flex items-center gap-3 rounded-xl bg-white/[0.03] p-2", i >= limit && "opacity-50")}>
                  <GameThumb url={g.imageUrl} />
                  <span className="min-w-0 flex-1 truncate text-sm text-white">
                    {g.name}
                    {i >= limit && <span className="block text-[11px] text-neutral-500">Não aparece no perfil sem Premium</span>}
                  </span>
                  <IconButton label="Subir" disabled={i === 0} onClick={() => edit((l) => shift(l, g, -1))}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton label="Descer" disabled={i === games.length - 1} onClick={() => edit((l) => shift(l, g, 1))}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton label="Remover" onClick={() => edit((l) => l.filter((x) => gameKey(x) !== gameKey(g)))}>
                    <X className="size-4" />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
          {over > 0 && (
            <p className="mt-3 text-xs text-amber-200/80">
              Sem Premium, só os {limit} primeiros aparecem no perfil. Para salvar mudanças, deixe no máximo {limit} (ou assine
              o Premium para usar até {MAX_FAVORITE_GAMES}).
            </p>
          )}
        </div>
      </div>
      <SaveBar
        section="jogos"
        state={saving ? "saving" : notice?.kind === "error" ? "error" : dirty ? "dirty" : (notice?.kind ?? null)}
        message={notice?.text}
        onSave={save}
        onDiscard={() => edit(() => saved)}
      />
    </section>
  );
}

/** Convite para o Premium no plano grátis: mais jogos na vitrine. */
function PremiumHint() {
  const [, setTab] = useAdminTab();
  return (
    <p className="-mt-2 mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] px-4 py-3 text-sm text-amber-100/90">
      <PremiumIcon className="size-4 shrink-0 text-amber-300" aria-hidden />
      No plano grátis a vitrine tem até {FREE_FAVORITE_GAMES} jogos. Com o Premium, até {MAX_FAVORITE_GAMES}.
      <button type="button" onClick={() => setTab("premium")} className="font-medium text-amber-300 underline-offset-4 hover:underline">
        Conhecer o Premium
      </button>
    </p>
  );
}

function GameThumb({ url }: { url: string | null }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- capa do CDN da Steam ou do SteamGridDB (liberados no CSP)
    <img src={url} alt="" referrerPolicy="no-referrer" className="h-9 w-[77px] shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="flex h-9 w-[77px] shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
      <GamesIcon className="size-4 text-neutral-500" aria-hidden />
    </span>
  );
}

export function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}
