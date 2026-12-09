/**
 * Jogos favoritos do perfil: todos podem mostrar até 2; o Premium, até 6. Só regras: compartilhado por
 * servidor, cliente e testes.
 * Os jogos vêm de duas fontes: a loja da Steam (src/lib/steam.ts) e o SteamGridDB (src/lib/steamgriddb.ts),
 * base de capas feita pela comunidade que tem também os jogos de fora da Steam (LoL, Valorant...).
 * O servidor busca nome e capa pelo id; o cliente nunca escolhe a URL da imagem. No banco fica só a
 * lista escolhida, não a base de jogos.
 */

/** Máximo de jogos na vitrine (Premium). */
export const MAX_FAVORITE_GAMES = 6;
/** Máximo de jogos na vitrine sem Premium. */
export const FREE_FAVORITE_GAMES = 2;

/** Quantos jogos a vitrine mostra para este plano. Quem perde o Premium mantém a lista, mas só os primeiros aparecem. */
export function favoriteGamesLimit(premium: boolean): number {
  return premium ? MAX_FAVORITE_GAMES : FREE_FAVORITE_GAMES;
}

export const GAME_SOURCES = ["steam", "sgdb"] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

export type FavoriteGame = {
  source: GameSource;
  /** Id do jogo na fonte (appid da Steam ou id do SteamGridDB). */
  id: number;
  name: string;
  imageUrl: string;
};

/** Resultado de busca mostrado no painel (a capa grande só vem ao salvar). */
export type GameSearchResult = { source: GameSource; id: number; name: string; thumbUrl: string | null; year?: number };

/** Chave única de um jogo (o mesmo número pode existir nas duas fontes). */
export const gameKey = (g: { source: GameSource; id: number }) => `${g.source}:${g.id}`;

/** Imagens só dos CDNs da Steam (os mesmos liberados no CSP de img-src, em next.config.ts). */
export const STEAM_IMAGE_HOSTS = [
  "shared.akamai.steamstatic.com",
  "shared.cloudflare.steamstatic.com",
  "shared.fastly.steamstatic.com",
  "cdn.akamai.steamstatic.com",
  "cdn.cloudflare.steamstatic.com",
] as const;

/** CDN das capas do SteamGridDB (também liberado no CSP) e formato do caminho: /grid|thumb/<hash>.<ext> */
export const SGDB_IMAGE_HOST = "cdn2.steamgriddb.com";
const SGDB_IMAGE_PATH = /^\/(?:grid|thumb)\/[a-z0-9]{8,64}\.(?:png|jpe?g|webp)$/;

function parseHttps(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 400) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function isSteamImageUrl(value: unknown): value is string {
  const url = parseHttps(value);
  return !!url && (STEAM_IMAGE_HOSTS as readonly string[]).includes(url.hostname);
}

export function isSgdbImageUrl(value: unknown): value is string {
  const url = parseHttps(value);
  return !!url && !url.search && url.hostname === SGDB_IMAGE_HOST && SGDB_IMAGE_PATH.test(url.pathname);
}

/** A imagem pertence ao CDN da fonte do jogo? */
export const isGameImageUrl = (source: GameSource, value: unknown): value is string =>
  source === "steam" ? isSteamImageUrl(value) : isSgdbImageUrl(value);

/** Página do jogo (o card leva até ela): loja da Steam ou página do jogo no SteamGridDB. */
export function gameUrl(game: FavoriteGame): string {
  if (game.source === "sgdb") return `https://www.steamgriddb.com/game/${game.id}`;
  return `https://store.steampowered.com/app/${game.id}/`;
}

/**
 * Lê a lista guardada (JSON do banco) e descarta o que estiver inválido ou repetido. Itens antigos,
 * de antes da segunda fonte (`{ appId, name, imageUrl }`), são jogos da Steam.
 */
export function sanitizeFavoriteGames(raw: unknown): FavoriteGame[] {
  if (!Array.isArray(raw)) return [];
  const games: FavoriteGame[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const source: GameSource = rec.source === "sgdb" ? "sgdb" : "steam";
    const id = rec.id ?? rec.appId;
    const { name, imageUrl } = rec;
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) continue;
    if (typeof name !== "string" || !name.trim() || !isGameImageUrl(source, imageUrl)) continue;
    if (games.some((g) => g.source === source && g.id === id)) continue;
    games.push({ source, id, name: name.trim().slice(0, 80), imageUrl });
    if (games.length === MAX_FAVORITE_GAMES) break;
  }
  return games;
}

/** Nome comparável entre fontes ("Counter-Strike® 2" e "Counter Strike 2" viram o mesmo). */
export const normalizeGameName = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");

/**
 * Junta as buscas das duas fontes: o mesmo jogo nas duas fica só com a versão da Steam (capa oficial e
 * link da loja), e os nomes mais parecidos com o que foi digitado vêm primeiro.
 */
export function mergeGameResults(term: string, steam: GameSearchResult[], other: GameSearchResult[], limit = 12): GameSearchResult[] {
  const steamNames = new Set(steam.map((g) => normalizeGameName(g.name)));
  const all = [...steam, ...other.filter((g) => !steamNames.has(normalizeGameName(g.name)))];
  const q = normalizeGameName(term);
  const score = (g: GameSearchResult) => {
    const n = normalizeGameName(g.name);
    return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
  };
  return all
    .map((g, i) => ({ g, i, s: score(g) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, limit)
    .map(({ g }) => g);
}
