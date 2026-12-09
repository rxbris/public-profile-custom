import type { DeviceName } from "@/lib/devices";

/** Partes das estatísticas de visitas usadas também no navegador (a aba Estatísticas). */

export const STATS_RANGES = [7, 30, 90] as const;
export type StatsRange = (typeof STATS_RANGES)[number];
/** Plano grátis: só o básico (visitas e cliques por dia) dos últimos 7 dias. */
export const FREE_STATS_DAYS: StatsRange = 7;

/** Detalhes que só o Premium vê. */
export type VisitStatsDetail = {
  /** Contas logadas diferentes que visitaram. */
  loggedVisitors: number;
  devices: { device: DeviceName; visits: number; clicks: number }[];
  links: { id: string; platform: string; label: string | null; iconName: string; clicks: number }[];
  visitors: {
    username: string;
    displayName: string;
    avatarUrl: string;
    device: DeviceName;
    visits: number;
    lastVisitAt: string;
  }[];
};

export type VisitStats = {
  days: StatsRange;
  visits: number;
  clicks: number;
  daily: { day: string; visits: number; clicks: number }[];
  /** null no plano grátis (o servidor nem consulta). */
  detail: VisitStatsDetail | null;
};

/** Pode ver este período? Sem Premium, só os últimos 7 dias. */
export function canSeeRange(days: StatsRange, premium: boolean): boolean {
  return premium || days === FREE_STATS_DAYS;
}

const dayKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Os últimos `days` dias (hoje incluso) em AAAA-MM-DD, no fuso de Brasília. */
export function lastDays(days: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(dayKey.format(new Date(now.getTime() - i * 24 * 60 * 60_000)));
  return out;
}
