import "server-only";
import type { DeviceKind } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { DEFAULT_AVATAR } from "@/lib/media-rules";
import { lastDays, type StatsRange, type VisitStats, type VisitStatsDetail } from "@/lib/visit-stats-shared";

export { STATS_RANGES, type StatsRange, type VisitStats } from "@/lib/visit-stats-shared";

/**
 * Estatísticas de visitas do perfil (aba Estatísticas, Premium). Cada visita contada pelo contador de
 * visualizações vira uma linha (com quem visitou, se estava logado, e o aparelho) e cada clique num link
 * de rede social também. Nada de IP ou user-agent fica guardado, e as linhas somem depois de 90 dias.
 */

export const STATS_RETENTION_DAYS = 90;

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|embed|curl|wget|python|headless|lighthouse/i;

/** Sem user-agent ou com cara de robô (pré-visualização de link, crawler, script): não conta. */
export function isBotUserAgent(ua: string): boolean {
  return !ua || BOT_UA.test(ua);
}

export const deviceSchema = z.enum(["DESKTOP", "TABLET", "PHONE"]);

/** Reserva quando o navegador não mandou o aparelho (ex.: JavaScript antigo): o user-agent decide. */
export function deviceFromUserAgent(ua: string): DeviceKind {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "TABLET";
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return "PHONE";
  return "DESKTOP";
}

/** Grava uma visita contada. O dono vendo o próprio perfil não entra nas estatísticas. */
export async function recordVisit(input: {
  profileId: string;
  ownerId: string;
  visitorId: string | null;
  device: DeviceKind;
}): Promise<void> {
  if (input.visitorId === input.ownerId) return;
  await prisma.profileVisit.create({
    data: { profileId: input.profileId, visitorId: input.visitorId, device: input.device },
  });
}

/** Apaga as linhas mais velhas que o prazo (de um perfil, ou de todos quando sem profileId). */
export async function pruneOldStats(profileId?: string): Promise<void> {
  const cutoff = new Date(Date.now() - STATS_RETENTION_DAYS * 24 * 60 * 60_000);
  const where = { createdAt: { lt: cutoff }, ...(profileId ? { profileId } : {}) };
  await prisma.$transaction([prisma.profileVisit.deleteMany({ where }), prisma.linkClick.deleteMany({ where })]);
}

const TIME_ZONE = "America/Sao_Paulo";
type DayRow = { day: string; device: DeviceKind; n: number };

const DEVICES: DeviceKind[] = ["DESKTOP", "PHONE", "TABLET"];
const VISITORS_SHOWN = 30;

/**
 * Resumo das visitas e cliques do perfil nos últimos `days` dias. `detailed` (Premium) inclui quem visitou,
 * os aparelhos e os cliques por link; sem ele essas consultas nem rodam.
 */
export async function getVisitStats(profileId: string, days: StatsRange, detailed: boolean): Promise<VisitStats> {
  await pruneOldStats(profileId);
  const dayList = lastDays(days);
  // Meia-noite de Brasília do primeiro dia (o Brasil está sem horário de verão desde 2019: UTC-3).
  const since = new Date(`${dayList[0]}T00:00:00-03:00`);

  // Agrupado no banco (por dia e aparelho): um perfil popular pode ter milhares de linhas por dia.
  const [visitRows, clickRows] = await Promise.all([
    prisma.$queryRaw<DayRow[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD') AS day,
             device::text AS device, count(*)::int AS n
      FROM "ProfileVisit" WHERE "profileId" = ${profileId} AND "createdAt" >= ${since}
      GROUP BY 1, 2`,
    prisma.$queryRaw<DayRow[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD') AS day,
             device::text AS device, count(*)::int AS n
      FROM "LinkClick" WHERE "profileId" = ${profileId} AND "createdAt" >= ${since}
      GROUP BY 1, 2`,
  ]);

  const daily = new Map(dayList.map((day) => [day, { day, visits: 0, clicks: 0 }]));
  const devices = new Map(DEVICES.map((device) => [device, { device, visits: 0, clicks: 0 }]));
  for (const r of visitRows) {
    const d = daily.get(r.day);
    if (d) d.visits += r.n;
    devices.get(r.device)!.visits += r.n;
  }
  for (const r of clickRows) {
    const d = daily.get(r.day);
    if (d) d.clicks += r.n;
    devices.get(r.device)!.clicks += r.n;
  }

  const dailyList = [...daily.values()];
  return {
    days,
    visits: dailyList.reduce((s, d) => s + d.visits, 0),
    clicks: dailyList.reduce((s, d) => s + d.clicks, 0),
    daily: dailyList,
    detail: detailed ? { ...(await loadDetail(profileId, since)), devices: [...devices.values()] } : null,
  };
}

/** Parte Premium: contas que visitaram e cliques por link. */
async function loadDetail(profileId: string, since: Date): Promise<Omit<VisitStatsDetail, "devices">> {
  const [distinct, linkGroups, visitorGroups, socialLinks] = await Promise.all([
    prisma.$queryRaw<{ n: number }[]>`
      SELECT count(DISTINCT "visitorId")::int AS n
      FROM "ProfileVisit" WHERE "profileId" = ${profileId} AND "createdAt" >= ${since}`,
    prisma.linkClick.groupBy({
      by: ["linkId"],
      where: { profileId, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.profileVisit.groupBy({
      by: ["visitorId"],
      where: { profileId, createdAt: { gte: since }, visitorId: { not: null } },
      _count: { _all: true },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: "desc" } },
      take: VISITORS_SHOWN,
    }),
    prisma.socialLink.findMany({
      where: { profileId },
      orderBy: { orderIndex: "asc" },
      select: { id: true, platform: true, label: true, iconName: true },
    }),
  ]);

  // Links: todos os do perfil (mesmo com 0 cliques), do mais clicado ao menos.
  const clicksByLink = new Map(linkGroups.map((g) => [g.linkId, g._count._all]));
  const links = socialLinks
    .map((l) => ({ ...l, clicks: clicksByLink.get(l.id) ?? 0 }))
    .sort((a, b) => b.clicks - a.clicks);

  const visitorIds = visitorGroups.flatMap((g) => (g.visitorId ? [g.visitorId] : []));
  const [users, lastDevices] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: visitorIds } },
      select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } },
    }),
    prisma.profileVisit.findMany({
      where: { profileId, visitorId: { in: visitorIds } },
      orderBy: { createdAt: "desc" },
      distinct: ["visitorId"],
      select: { visitorId: true, device: true },
    }),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const deviceById = new Map(lastDevices.map((v) => [v.visitorId, v.device]));
  const visitors = visitorGroups.flatMap((g) => {
    const user = g.visitorId ? userById.get(g.visitorId) : undefined;
    if (!user || !g._max.createdAt) return [];
    return [
      {
        username: user.username,
        displayName: user.profile?.displayName || user.username,
        avatarUrl: user.profile?.avatarUrl || DEFAULT_AVATAR,
        device: deviceById.get(user.id) ?? "DESKTOP",
        visits: g._count._all,
        lastVisitAt: g._max.createdAt.toISOString(),
      },
    ];
  });

  return { loggedVisitors: distinct[0]?.n ?? 0, links, visitors };
}
