import { NextResponse, type NextRequest } from "next/server";
import { consumeRateLimit, hashKey, trustedClientIp } from "@/lib/rate-limit";

/**
 * Ícone de um aplicativo do Discord (jogo), para o widget de atividade do perfil.
 *
 * Jogos detectados pelo Discord sem Rich Presence (Fortnite, muitas vezes o Roblox...) não mandam
 * imagem na presença, então a Lanyard não traz nada para mostrar. O Discord, nesses casos, usa o
 * ícone do aplicativo: o hash dele vem do endpoint público /applications/{id}/rpc. Aqui o servidor
 * busca esse hash (com cache de um dia) e redireciona para a imagem no CDN do Discord, que já está
 * liberado no CSP. Sem ícone: 404, e o widget mostra o ícone genérico.
 */

const SNOWFLAKE = /^\d{5,25}$/;
const IMAGE_HASH = /^(a_)?[0-9a-f]{32}$/i;
const DAY = 86_400;

async function iconHash(appId: string): Promise<string | null> {
  try {
    const res = await fetch(`https://discord.com/api/v10/applications/${appId}/rpc`, {
      next: { revalidate: DAY },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { icon?: unknown };
    return typeof data.icon === "string" && IMAGE_HASH.test(data.icon) ? data.icon : null;
  } catch {
    return null;
  }
}

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/discord/app-icon/[id]">) {
  const { id } = await ctx.params;
  if (!SNOWFLAKE.test(id)) return new NextResponse(null, { status: 400 });

  // Ids inventados viram chamadas ao Discord: um teto por IP evita usar o site como repetidor.
  const ip = await trustedClientIp();
  if (ip) {
    const limit = await consumeRateLimit(`app-icon:${hashKey(ip)}`, 60, 60_000);
    if (!limit.allowed) return new NextResponse(null, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  const hash = await iconHash(id);
  if (!hash) {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  }
  const res = NextResponse.redirect(`https://cdn.discordapp.com/app-icons/${id}/${hash}.png?size=128`, 302);
  res.headers.set("Cache-Control", `public, max-age=${DAY}, s-maxage=${DAY}`);
  return res;
}
