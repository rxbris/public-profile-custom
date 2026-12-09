import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isSameOrigin } from "@/lib/http";
import { usernameSchema } from "@/lib/validators";
import { notBannedWhere } from "@/lib/roles";
import { secureCookies, verifySession } from "@/lib/auth";
import { consumeRateLimit, hashKey, trustedClientIp } from "@/lib/rate-limit";
import { deviceFromUserAgent, deviceSchema, isBotUserAgent, recordVisit } from "@/lib/visit-stats";

/** Um cookie por perfil: visitar um perfil não impede de contar a visita em outro. */
const viewedCookie = (profileId: string) => `bl_viewed_${profileId}`;
// device: computador, tablet ou celular pela mesma regra do layout (vem do navegador; sem ele, o user-agent).
const bodySchema = z.object({ username: usernameSchema, device: deviceSchema.optional() });
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_IP_VIEWS_PER_HOUR = 120;

/**
 * Incrementa o contador de visualizações de forma atômica, no máximo uma vez a cada 24h por navegador
 * (cookie HttpOnly) E por IP (hash do IP + perfil, quando a plataforma informa um IP confiável) — um script
 * que ignora cookies não infla o contador. Requisições cross-site e user-agents de bots apenas leem o valor.
 */
export async function POST(request: NextRequest) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ views: 0 }, { status: 400 });

  const profile = await prisma.profile.findFirst({
    where: { user: { username: { equals: body.data.username, mode: "insensitive" }, ...notBannedWhere() } },
    // Duplicatas antigas de caixa ("Admin"/"admin"): sempre o mesmo perfil que a página pública mostra.
    orderBy: { user: { createdAt: "asc" } },
    select: { id: true, userId: true, viewsCount: true },
  });
  if (!profile) return NextResponse.json({ views: 0 }, { status: 404 });

  const sameOrigin = isSameOrigin(request);
  const ua = request.headers.get("user-agent") ?? "";
  const alreadyCounted = request.cookies.has(viewedCookie(profile.id));

  const readOnly = () =>
    NextResponse.json({ views: profile.viewsCount, counted: false }, { headers: { "Cache-Control": "no-store" } });

  if (!sameOrigin || alreadyCounted || isBotUserAgent(ua)) return readOnly();

  const ip = await trustedClientIp();
  if (ip) {
    const perIp = await consumeRateLimit(`views:${profile.id}:${hashKey(ip)}`, 1, DAY_MS);
    if (!perIp.allowed) return readOnly();
  } else {
    // Sem IP confiável, Origin/User-Agent/cookie são forjáveis por script: teto por perfil (fail-closed).
    const perProfile = await consumeRateLimit(`views:${profile.id}:noip`, NO_IP_VIEWS_PER_HOUR, 60 * 60_000);
    if (!perProfile.allowed) return readOnly();
  }

  const updated = await prisma.profile.update({
    where: { id: profile.id },
    data: { viewsCount: { increment: 1 } },
    select: { viewsCount: true },
  });
  // Estatísticas: quem visitou (se estava logado) e de qual aparelho. O dono não entra.
  const session = await verifySession();
  await recordVisit({
    profileId: profile.id,
    ownerId: profile.userId,
    visitorId: session?.userId ?? null,
    device: body.data.device ?? deviceFromUserAgent(ua),
  });

  const response = NextResponse.json(
    { views: updated.viewsCount, counted: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(viewedCookie(profile.id), "1", {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "strict",
    path: "/",
    maxAge: DAY_MS / 1000,
  });
  return response;
}
