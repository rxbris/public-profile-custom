import "server-only";
import { isSteamImageUrl, type FavoriteGame, type GameSearchResult } from "@/lib/games";

/**
 * Busca de jogos na loja da Steam (API pública da loja, sem chave). Só o servidor chama a Steam:
 * o navegador de quem edita nunca fala com ela, e o que chega ao perfil é só nome + capa validada.
 */

const TIMEOUT_MS = 5000;
// Respostas da loja mudam pouco: o cache do fetch evita repetir a mesma busca.
const CACHE = { next: { revalidate: 3600 } } as const;

/** Até 10 jogos cujo nome combina com o termo. Falha da Steam = lista vazia (quem chama avisa). */
export async function searchSteamGames(term: string): Promise<GameSearchResult[] | null> {
  const url = new URL("https://store.steampowered.com/api/storesearch/");
  url.searchParams.set("term", term);
  url.searchParams.set("l", "portuguese");
  url.searchParams.set("cc", "BR");
  try {
    const res = await fetch(url, { ...CACHE, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: { type?: string; id?: number; name?: string; tiny_image?: string }[] };
    return (data.items ?? [])
      .filter((i) => i.type === "app" && Number.isInteger(i.id) && typeof i.name === "string")
      .slice(0, 10)
      .map((i) => ({ source: "steam" as const, id: i.id!, name: i.name!, thumbUrl: isSteamImageUrl(i.tiny_image) ? i.tiny_image : null }));
  } catch {
    return null;
  }
}

/** Nome e capa (header 460×215) de um jogo pelo id. null = não existe ou a Steam não respondeu. */
export async function steamGameDetails(appId: number): Promise<FavoriteGame | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&filters=basic&l=portuguese`;
  try {
    const res = await fetch(url, { ...CACHE, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, { success?: boolean; data?: { name?: string; header_image?: string } }>;
    const entry = data[String(appId)];
    const name = entry?.data?.name?.trim();
    const imageUrl = entry?.data?.header_image;
    if (!entry?.success || !name || !isSteamImageUrl(imageUrl)) return null;
    return { source: "steam", id: appId, name: name.slice(0, 80), imageUrl };
  } catch {
    return null;
  }
}
