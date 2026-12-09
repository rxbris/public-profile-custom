"use client";

import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Eye,
  Loader2,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Smartphone,
  Tablet,
  Users,
} from "lucide-react";
import { PremiumIcon } from "@/components/icons/WidgetIcons";
import { getMyVisitStats } from "@/actions/premium";
import { PLATFORM_LABELS, SocialIcon } from "@/components/icons/SocialIcons";
import { NoticeLine } from "@/components/admin/AdminControls";
import type { DeviceName } from "@/lib/devices";
import { DEFAULT_AVATAR } from "@/lib/media-rules";
import { cn, formatNumber } from "@/lib/utils";
import {
  FREE_STATS_DAYS,
  STATS_RANGES,
  canSeeRange,
  type StatsRange,
  type VisitStats,
  type VisitStatsDetail,
} from "@/lib/visit-stats-shared";
import { useAdminTab } from "./AdminTabs";
import { PremiumGate } from "./PremiumGate";
import { SectionHeading } from "./SectionHeading";
import { cardClass, panelClass, secondaryButton } from "./ui";

/** Cor das barras: azul do tema escuro, validado contra a superfície do painel (contraste ≥ 3:1). */
const BAR = "#338ced";

const DEVICE_INFO: Record<DeviceName, { label: string; icon: typeof Monitor }> =
  {
    DESKTOP: { label: "Computador", icon: Monitor },
    PHONE: { label: "Celular", icon: Smartphone },
    TABLET: { label: "Tablet", icon: Tablet },
  };

type Metric = "visits" | "clicks";

/**
 * Estatísticas do próprio perfil, na Visão geral. Para todos: visitas e cliques por dia dos últimos 7 dias.
 * Premium: 30 e 90 dias, contas que visitaram, aparelhos, cliques por link e a lista de quem visitou. Sem
 * Premium, essa parte aparece com um exemplo apagado e o convite (o servidor nem consulta esses dados).
 */
export default function VisitStatsPanel({ premium }: { premium: boolean }) {
  const [, selectTab] = useAdminTab();
  const [days, setDays] = useState<StatsRange>(premium ? 30 : FREE_STATS_DAYS);
  const [stats, setStats] = useState<VisitStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    getMyVisitStats(days).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok && res.data) {
        setStats(res.data);
        setError(null);
      } else if (!res.ok) setError(res.error);
    });
    return () => {
      active = false;
    };
  }, [days, reload]);

  const changeRange = (next: StatsRange) => {
    if (!canSeeRange(next, premium)) return selectTab("premium");
    if (next === days) return;
    setDays(next);
    setLoading(true);
  };

  const refresh = () => {
    setLoading(true);
    setReload((n) => n + 1);
  };

  return (
    <section
      aria-labelledby="estatisticas-titulo"
      className={`${panelClass} p-5 sm:p-10`}
    >
      <SectionHeading
        eyebrow="Estatísticas"
        id="estatisticas-titulo"
        title="Visitas do seu perfil"
        text={
          premium
            ? "Quem visitou o seu perfil, de qual aparelho e quantos cliques os seus links receberam."
            : "Visitas e cliques nos seus links nos últimos 7 dias. Com o Premium, veja quem visitou, os aparelhos e até 90 dias."
        }
        aside={
          <div className="flex items-center gap-2">
            <RangePicker
              value={days}
              premium={premium}
              onChange={changeRange}
            />
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              aria-label="Atualizar"
              className={cn(secondaryButton, "px-3")}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-4" aria-hidden />
              )}
            </button>
          </div>
        }
      />

      {error && <NoticeLine notice={{ kind: "error", text: error }} />}

      {!stats ? (
        <div className="flex min-h-56 items-center justify-center text-neutral-400">
          <Loader2
            className="size-6 animate-spin"
            aria-label="Carregando estatísticas"
          />
        </div>
      ) : (
        <div
          className={cn(
            "space-y-5 transition-opacity",
            loading && "opacity-60",
          )}
          aria-busy={loading}
        >
          <div
            className={cn(
              "grid gap-3",
              stats.detail ? "sm:grid-cols-3" : "sm:grid-cols-2",
            )}
          >
            <StatTile
              icon={<Eye className="size-4" aria-hidden />}
              label="Visitas"
              value={stats.visits}
            />
            {stats.detail && (
              <StatTile
                icon={<Users className="size-4" aria-hidden />}
                label="Visitantes com conta"
                value={stats.detail.loggedVisitors}
              />
            )}
            <StatTile
              icon={<MousePointerClick className="size-4" aria-hidden />}
              label="Cliques nos links"
              value={stats.clicks}
            />
          </div>

          <DailyChart stats={stats} />

          {stats.detail ? (
            <DetailCards detail={stats.detail} visits={stats.visits} />
          ) : (
            // Exemplo apagado (dados fictícios) com o convite por cima.
            <PremiumGate premium={false} feature="O detalhe das visitas">
              <DetailCards detail={sampleDetail()} visits={60} />
            </PremiumGate>
          )}

          <p className="text-xs leading-relaxed text-neutral-500">
            Cada navegador conta uma visita a cada 24 horas. As suas próprias
            visitas e cliques não contam.
            {premium &&
              " Quem visita sem estar logado entra nos totais, mas não aparece por nome."}{" "}
            Os dados ficam guardados por 90 dias.
          </p>
        </div>
      )}
    </section>
  );
}

function DetailCards({
  detail,
  visits,
}: {
  detail: VisitStatsDetail;
  visits: number;
}) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <DevicesCard detail={detail} visits={visits} />
        <LinksCard detail={detail} />
      </div>
      <VisitorsCard detail={detail} />
    </div>
  );
}

function RangePicker({
  value,
  premium,
  onChange,
}: {
  value: StatsRange;
  premium: boolean;
  onChange: (v: StatsRange) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Período"
      className="flex rounded-full border border-white/10 bg-white/[0.03] p-1"
    >
      {STATS_RANGES.map((n) => {
        const locked = !canSeeRange(n, premium);
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            title={locked ? "Premium: abre os planos" : undefined}
            className={cn(
              "flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition",
              value === n
                ? "bg-white text-neutral-950"
                : "text-neutral-400 hover:text-white",
            )}
          >
            {n} dias
            {locked && (
              <PremiumIcon className="size-3 text-amber-300" aria-label="Premium" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className={`${cardClass} p-4`}>
      <p className="flex items-center gap-2 text-xs text-neutral-400">
        {icon}
        {label}
      </p>
      <p className="mt-2 font-heading text-3xl font-semibold text-white tabular-nums">
        {formatNumber(value)}
      </p>
    </div>
  );
}

const shortDay = (day: string) => {
  const [, m, d] = day.split("-");
  return `${d}/${m}`;
};

const longDay = (day: string) =>
  new Date(`${day}T12:00:00-03:00`).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "America/Sao_Paulo",
  });

/** Barras por dia (uma métrica por vez: dois números de escalas diferentes não dividem o mesmo eixo). */
function DailyChart({ stats }: { stats: VisitStats }) {
  const [metric, setMetric] = useState<Metric>("visits");
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...stats.daily.map((d) => d[metric]));
  const label = metric === "visits" ? "visitas" : "cliques";
  const point = hover !== null ? stats.daily[hover] : null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const last = stats.daily.length - 1;
    setHover((h) =>
      h === null
        ? last
        : Math.min(last, Math.max(0, h + (e.key === "ArrowRight" ? 1 : -1))),
    );
  };

  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-neutral-200">Por dia</h3>
        <div
          role="radiogroup"
          aria-label="Métrica"
          className="flex gap-1 text-xs"
        >
          {(["visits", "clicks"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={metric === m}
              onClick={() => setMetric(m)}
              className={cn(
                "rounded-full border px-3 py-1 transition",
                metric === m
                  ? "border-white/25 bg-white/10 text-white"
                  : "border-transparent text-neutral-500 hover:text-neutral-200",
              )}
            >
              {m === "visits" ? "Visitas" : "Cliques"}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-6">
        {/* Grade discreta: o topo (máximo) e a metade. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-40"
        >
          <div className="absolute inset-x-0 top-0 border-t border-dashed border-white/[0.07]" />
          <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.07]" />
          <span className="absolute -top-2 right-0 text-[10px] leading-none text-neutral-500 tabular-nums">
            {formatNumber(max)}
          </span>
        </div>

        <div
          tabIndex={0}
          role="img"
          aria-label={`${label} por dia; use as setas para ver cada dia`}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
          onPointerLeave={() => setHover(null)}
          className={cn(
            "relative flex h-40 items-end border-b border-white/15 pr-8 outline-none focus-visible:ring-2 focus-visible:ring-white/30",
            stats.daily.length > 30 ? "gap-px" : "gap-[2px]",
          )}
        >
          {stats.daily.map((d, i) => {
            const v = d[metric];
            return (
              <div
                key={d.day}
                onPointerEnter={() => setHover(i)}
                className="flex h-full min-w-0 flex-1 items-end"
              >
                <div
                  className="w-full rounded-t-[4px] transition-opacity"
                  style={{
                    height: v ? `max(2px, ${(v / max) * 100}%)` : 0,
                    background: BAR,
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
              </div>
            );
          })}
        </div>

        {point && hover !== null && (
          <div
            role="status"
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-xs whitespace-nowrap shadow-xl shadow-black/50"
            style={{
              left: `clamp(4rem, ${((hover + 0.5) / stats.daily.length) * 100}%, calc(100% - 4rem))`,
            }}
          >
            <strong className="block text-sm text-white tabular-nums">
              {formatNumber(point[metric])} {label}
            </strong>
            <span className="text-neutral-400">{longDay(point.day)}</span>
          </div>
        )}

        <div
          aria-hidden
          className="mt-1.5 flex justify-between pr-8 text-[10px] text-neutral-500 tabular-nums"
        >
          <span>{shortDay(stats.daily[0].day)}</span>
          <span>
            {shortDay(stats.daily[Math.floor(stats.daily.length / 2)].day)}
          </span>
          <span>hoje</span>
        </div>
      </div>

      {/* Os mesmos números em tabela, para leitores de tela. */}
      <table className="sr-only">
        <caption>Visitas e cliques por dia</caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">Visitas</th>
            <th scope="col">Cliques</th>
          </tr>
        </thead>
        <tbody>
          {stats.daily.map((d) => (
            <tr key={d.day}>
              <th scope="row">{longDay(d.day)}</th>
              <td>{d.visits}</td>
              <td>{d.clicks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0;

function DevicesCard({
  detail,
  visits,
}: {
  detail: VisitStatsDetail;
  visits: number;
}) {
  const devices = [...detail.devices].sort((a, b) => b.visits - a.visits);
  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <h3 className="text-sm font-medium text-neutral-200">Aparelhos</h3>
      <ul className="mt-4 space-y-4">
        {devices.map((d) => {
          const info = DEVICE_INFO[d.device];
          const share = percent(d.visits, visits);
          return (
            <li key={d.device}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                <span className="flex items-center gap-2 text-neutral-200">
                  <info.icon className="size-4 text-neutral-400" aria-hidden />
                  {info.label}
                </span>
                <span className="text-xs text-neutral-400 tabular-nums">
                  <strong className="text-sm font-semibold text-white">
                    {share}%
                  </strong>{" "}
                  · {formatNumber(d.visits)} visitas · {formatNumber(d.clicks)}{" "}
                  cliques
                </span>
              </div>
              <Meter value={share} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LinksCard({ detail }: { detail: VisitStatsDetail }) {
  const top = Math.max(1, ...detail.links.map((l) => l.clicks));
  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <h3 className="text-sm font-medium text-neutral-200">Cliques por link</h3>
      {detail.links.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">
          Você ainda não tem links de redes sociais no perfil.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {detail.links.map((l) => (
            <li key={l.id}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-neutral-200">
                  <span className="flex text-lg text-neutral-300" aria-hidden>
                    <SocialIcon name={l.iconName} />
                  </span>
                  <span className="truncate">
                    {l.label || PLATFORM_LABELS[l.platform] || "Link"}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-neutral-400 tabular-nums">
                  <strong className="text-sm font-semibold text-white">
                    {formatNumber(l.clicks)}
                  </strong>{" "}
                  {l.clicks === 1 ? "clique" : "cliques"}
                </span>
              </div>
              <Meter value={(l.clicks / top) * 100} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Meter({ value }: { value: number }) {
  return (
    <div
      aria-hidden
      className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${value}%`, background: BAR }}
      />
    </div>
  );
}

const relative = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, "hour");
  return relative.format(-Math.round(hours / 24), "day");
}

function VisitorsCard({ detail }: { detail: VisitStatsDetail }) {
  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <h3 className="text-sm font-medium text-neutral-200">Quem visitou</h3>
      <p className="mt-1 text-xs text-neutral-500">
        Contas logadas, da visita mais recente para a mais antiga.
      </p>
      {detail.visitors.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">
          Nenhuma conta logada visitou o seu perfil neste período.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-white/[0.06]">
          {detail.visitors.map((v) => {
            const info = DEVICE_INFO[v.device];
            return (
              <li key={v.username} className="flex items-center gap-3 py-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- avatar já reduzido, de qualquer origem permitida */}
                <img
                  src={v.avatarUrl}
                  alt=""
                  className="size-10 shrink-0 rounded-full object-cover"
                  loading="lazy"
                />
                <div className="min-w-0 flex-1">
                  <a
                    href={`/${v.username}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-sm font-medium text-white hover:underline"
                  >
                    {v.displayName}
                  </a>
                  <p className="truncate text-xs text-neutral-500">
                    @{v.username}
                  </p>
                </div>
                <div className="shrink-0 text-right text-xs text-neutral-400">
                  <p className="flex items-center justify-end gap-1.5">
                    <info.icon className="size-3.5" aria-label={info.label} />
                    {v.visits === 1 ? "1 visita" : `${v.visits} visitas`}
                  </p>
                  <p className="mt-0.5 text-neutral-500">
                    {timeAgo(v.lastVisitAt)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Exemplo fixo mostrado (apagado, sem interação) no lugar dos detalhes para quem não tem Premium. */
function sampleDetail(): VisitStatsDetail {
  return {
    loggedVisitors: 18,
    devices: [
      { device: "PHONE", visits: 37, clicks: 14 },
      { device: "DESKTOP", visits: 18, clicks: 8 },
      { device: "TABLET", visits: 5, clicks: 2 },
    ],
    links: [
      {
        id: "a",
        platform: "instagram",
        label: null,
        iconName: "instagram",
        clicks: 12,
      },
      {
        id: "b",
        platform: "discord",
        label: null,
        iconName: "discord",
        clicks: 7,
      },
      { id: "c", platform: "steam", label: null, iconName: "steam", clicks: 5 },
    ],
    visitors: (["PHONE", "DESKTOP", "TABLET"] as const).map((device, i) => ({
      username: ["luna", "kai", "nyx"][i],
      displayName: ["Luna", "Kai", "Nyx"][i],
      avatarUrl: DEFAULT_AVATAR,
      device,
      visits: 3 - i,
      // Só aparece depois de carregar (no navegador): pode usar a hora atual.
      lastVisitAt: new Date(
        Date.now() - (i + 1) * 5 * 60 * 60_000,
      ).toISOString(),
    })),
  };
}
