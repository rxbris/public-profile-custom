import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isSameOrigin } from "@/lib/http";
import { notBannedWhere } from "@/lib/roles";
import { verifySession } from "@/lib/auth";
import { consumeRateLimit, hashKey, trustedClientIp } from "@/lib/rate-limit";
import { deviceFromUserAgent, deviceSchema, isBotUserAgent } from "@/lib/visit-stats";

const bodySchema = z.object({ linkId: z.uuid(), device: deviceSchema.optional() });
/** O mesmo navegador clicando várias vezes no mesmo link conta uma vez a cada 30 min. */
const PER_IP_WINDOW_MS = 30 * 60_000;
const NO_IP_CLICKS_PER_HOUR = 300;

const done = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * Registra um clique num link de rede social do perfil (estatísticas do dono). Não guarda quem clicou:
 * só o link, o aparelho e a hora. Requisições cross-site, bots e o próprio dono são ignorados.
 */
export async function POST(request: NextRequest) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const ua = request.headers.get("user-agent") ?? "";
  if (!isSameOrigin(request) || isBotUserAgent(ua)) return done();

  const link = await prisma.socialLink.findFirst({
    where: { id: body.data.linkId, isActive: true, profile: { user: notBannedWhere() } },
    select: { id: true, profileId: true, profile: { select: { userId: true } } },
  });
  if (!link) return done();

  const session = await verifySession();
  if (session?.userId === link.profile.userId) return done();

  const ip = await trustedClientIp();
  const limit = ip
    ? await consumeRateLimit(`click:${link.id}:${hashKey(ip)}`, 1, PER_IP_WINDOW_MS)
    : await consumeRateLimit(`click:${link.profileId}:noip`, NO_IP_CLICKS_PER_HOUR, 60 * 60_000);
  if (!limit.allowed) return done();

  await prisma.linkClick.create({
    data: { profileId: link.profileId, linkId: link.id, device: body.data.device ?? deviceFromUserAgent(ua) },
  });
  return done();
}
