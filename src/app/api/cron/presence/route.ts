import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { safeEqual } from "@/lib/secret";
import { syncDiscordLastOnline } from "@/lib/discord-presence";
import { notBannedWhere } from "@/lib/roles";
import { pruneOldStats } from "@/lib/visit-stats";

/**
 * Checagem periódica do "visto por último" de todos os perfis com Discord ligado, para o "Offline há X"
 * ficar preciso mesmo quando ninguém está vendo o perfil. Chame a cada ~5 min por um agendador externo
 * (ex.: cron-job.org) com o header `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const profiles = await prisma.profile.findMany({
    // Contas banidas ficam de fora (não consulta a Lanyard à toa).
    where: { showDiscordStatus: true, discordUserId: { not: null }, user: notBannedWhere() },
    select: { id: true, discordUserId: true, discordLastOnlineAt: true },
  });

  let online = 0;
  const BATCH_SIZE = 5;
  for (let i = 0; i < profiles.length; i += BATCH_SIZE) {
    const results = await Promise.all(
      profiles.slice(i, i + BATCH_SIZE).map(async (profile) => {
        const before = profile.discordLastOnlineAt?.getTime();
        const after = (await syncDiscordLastOnline(profile))?.getTime();
        return Boolean(after && after !== before);
      }),
    );
    online += results.filter(Boolean).length;
  }

  // Aproveita a passada: estatísticas de visitas com mais de 90 dias saem do banco.
  await pruneOldStats();

  return NextResponse.json({ checked: profiles.length, online }, { headers: { "Cache-Control": "no-store" } });
}
