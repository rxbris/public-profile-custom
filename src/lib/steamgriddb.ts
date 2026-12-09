import "server-only";
import { isSgdbImageUrl, type FavoriteGame, type GameSearchResult } from "@/lib/games";

/**
 * Busca de jogos no SteamGridDB (base de capas feita pela comunidade, com jogos de dentro e de fora da
 * Steam: LoL, Valorant, Fortnite...). Só o servidor fala com ele, com a chave STEAMGRIDDB_API_KEY
 * (gerada em steamgriddb.com/profile/preferences/api). Sem a chave, a busca usa só a Steam.
 * Usa capas no formato da vitrine (460×215, a mesma proporção do cabeçalho da Steam).
 */

const API = "https://www.steamgriddb.com/api/v2";
const TIMEOUT_MS = 5000;
/** Quantos resultados da busca ganham miniatura (cada um é uma consulta de capas). */
const THUMBS_PER_SEARCH = 8;
// Capas e nomes mudam pouco: o cache do fetch evita repetir a mesma consulta.
const CACHE = { next: { revalidate: 86_400 } } as const;

export function steamGridConfigured(): boolean {
  return Boolean(process.env.STEAMGRIDDB_API_KEY);
}

async function get<T>(path: string, params?: Record<string, string>): Promise<T | null> {
  if (!steamGridConfigured()) return null;
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, {
      ...CACHE,
      headers: { Authorization: `Bearer ${process.env.STEAMGRIDDB_API_KEY}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { success?: boolean; data?: T };
    return body.success && body.data !== undefined ? body.data : null;
  } catch {
    return null;
  }
}

type SgdbGame = { id?: number; name?: string; release_date?: number };
type SgdbGrid = { url?: string; thumb?: string; width?: number; height?: number; nsfw?: boolean };

/** Capas largas e "limpas" de um jogo, da mais votada para a menos. */
async function gridsOf(gameId: number): Promise<SgdbGrid[]> {
  const grids = await get<SgdbGrid[]>(`/grids/game/${gameId}`, {
    dimensions: "460x215,920x430",
    types: "static",
    nsfw: "false",
    humor: "false",
    epilepsy: "false",
  });
  return (grids ?? []).filter((g) => !g.nsfw && isSgdbImageUrl(g.url));
}

const validGame = (g: SgdbGame): g is Required<Pick<SgdbGame, "id" | "name">> & SgdbGame =>
  Number.isInteger(g.id) && g.id! > 0 && typeof g.name === "string" && !!g.name.trim();

/** Até 10 jogos pelo nome (os primeiros com miniatura). null = sem chave ou sem resposta. */
export async function searchSteamGridGames(term: string): Promise<GameSearchResult[] | null> {
  const games = await get<SgdbGame[]>(`/search/autocomplete/${encodeURIComponent(term)}`);
  if (!games) return null;
  const list = games.filter(validGame).slice(0, 10);
  const thumbs = await Promise.all(list.slice(0, THUMBS_PER_SEARCH).map((g) => gridsOf(g.id!)));
  return list.map((g, i) => {
    const grid = thumbs[i]?.[0];
    const thumb = grid && (isSgdbImageUrl(grid.thumb) ? grid.thumb : grid.url);
    return {
      source: "sgdb" as const,
      id: g.id!,
      name: g.name!.trim().slice(0, 80),
      thumbUrl: thumb ?? null,
      year: g.release_date ? new Date(g.release_date * 1000).getUTCFullYear() : undefined,
    };
  });
}

/** Nome e capa de um jogo pelo id. Jogo sem capa larga fica de fora (null). */
export async function steamGridGameDetails(id: number): Promise<FavoriteGame | null> {
  const [game, grids] = await Promise.all([get<SgdbGame>(`/games/id/${id}`), gridsOf(id)]);
  if (!game || !validGame(game)) return null;
  // A de 460×215 (~35 KB) serve inteira. A de 920×430 pode passar de 300 KB: usa a miniatura dela
  // (419×196, ~35 KB), que basta para a vitrine (cada capa ocupa uns 300 px de largura).
  const small = grids.find((g) => g.width === 460);
  const big = grids[0];
  const imageUrl = small?.url ?? (isSgdbImageUrl(big?.thumb) ? big.thumb : big?.url);
  if (!imageUrl) return null;
  return { source: "sgdb", id, name: game.name!.trim().slice(0, 80), imageUrl };
}
