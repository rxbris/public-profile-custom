"use client";

import { useState, useTransition, type FormEvent } from "react";
import { History, Loader2, Search } from "lucide-react";
import { loadAuditLog } from "@/actions/users";
import { BADGE_INFO, type BadgeId } from "@/lib/badges";
import { BAN_DURATION_LABELS, ROLE_LABELS, formatBanDate, type BanDuration, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { AuditLogRow } from "@/types";
import { NoticeLine } from "./AdminControls";
import { RoleBadge } from "./RoleBadge";
import { SectionHeading } from "./SectionHeading";
import { cardClass, inputClass, panelClass, secondaryButton, type Notice } from "./ui";

type Page = { rows: AuditLogRow[]; hasMore: boolean };

/**
 * Aba Auditoria (Ultra e moderadores): quem fez o quê, em quem, quando e por quê. Só leitura: o log
 * não pode ser editado nem apagado por ninguém pelo site.
 */
export function AuditLogPanel({ initial }: { initial: Page }) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [query, setQuery] = useState("");
  // Busca ativa ou páginas extras carregadas: enquanto null, mostra a primeira página vinda do servidor
  // (que se atualiza sozinha depois de cada ação na aba Admin).
  const [page, setPage] = useState<(Page & { username: string }) | null>(null);
  const shown = page ?? { ...initial, username: "" };

  const fetchPage = (username: string, before?: string) =>
    startTransition(async () => {
      const res = await loadAuditLog({ username: username || undefined, before });
      if (!res.ok || !res.data) {
        setNotice({ kind: "error", text: res.ok ? "Erro ao carregar." : res.error });
        return;
      }
      setNotice(null);
      const data = res.data;
      setPage((prev) => ({
        username,
        hasMore: data.hasMore,
        rows: before ? [...(prev ?? initial).rows, ...data.rows] : data.rows,
      }));
    });

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const username = query.trim().toLowerCase().replace(/^@/, "");
    if (!username) setPage(null);
    else fetchPage(username);
  };

  const last = shown.rows.at(-1);

  return (
    <section aria-labelledby="auditoria-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="Equipe · Auditoria"
        id="auditoria-titulo"
        title="Log de auditoria"
        text="Tudo o que a equipe fez: quem, quando, em quem e por quê. Ninguém consegue editar ou apagar este histórico."
      />

      <form onSubmit={onSearch} className="mb-4 flex gap-2 sm:max-w-md">
        <label className="relative flex-1">
          <span className="sr-only">Filtrar por usuário</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-500" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por usuário (quem fez ou o alvo)"
            className={cn(inputClass, "pl-10")}
          />
        </label>
        <button type="submit" disabled={pending} className={secondaryButton}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : "Filtrar"}
        </button>
      </form>

      {notice && (
        <div className="mb-3">
          <NoticeLine notice={notice} />
        </div>
      )}

      <ol className="space-y-2">
        {shown.rows.map((row) => (
          <AuditItem key={row.id} row={row} />
        ))}
        {shown.rows.length === 0 && (
          <li className={cn(cardClass, "flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-neutral-500")}>
            <History className="size-5" aria-hidden />
            {shown.username ? `Nenhum registro com @${shown.username}.` : "Nenhuma ação registrada ainda."}
          </li>
        )}
      </ol>

      {shown.hasMore && last && (
        <div className="mt-4 flex justify-center">
          <button type="button" disabled={pending} onClick={() => fetchPage(shown.username, last.id)} className={secondaryButton}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Carregar mais
          </button>
        </div>
      )}
    </section>
  );
}

function AuditItem({ row }: { row: AuditLogRow }) {
  return (
    <li className={cn(cardClass, "p-3 sm:p-4")}>
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-neutral-200">
          <strong className="font-medium text-white">@{row.actorUsername}</strong>
          <RoleBadge role={row.actorRole} className="px-1.5 text-[10px]" />
          <span>{describe(row)}</span>
        </p>
        <time dateTime={row.createdAt} className="shrink-0 text-xs text-neutral-500 tabular-nums">
          {formatBanDate(row.createdAt)}
        </time>
      </div>
      {row.reason && (
        <p className="mt-1.5 border-l-2 border-white/10 pl-2.5 text-xs text-neutral-400">
          <span className="text-neutral-500">Motivo:</span> {row.reason}
        </p>
      )}
    </li>
  );
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function badgeList(v: unknown): string {
  return Array.isArray(v) ? v.map((b) => BADGE_INFO[b as BadgeId]?.label ?? String(b)).join(", ") : "";
}

function roleLabel(v: unknown): string {
  return ROLE_LABELS[v as Role] ?? str(v);
}

/** Frase do que foi feito, a partir da ação e dos detalhes gravados. */
function describe(row: AuditLogRow): string {
  const t = row.targetUsername ? `@${row.targetUsername}` : "uma conta";
  const d = row.details ?? {};
  switch (row.action) {
    case "USER_CREATE":
      return `cadastrou ${t} como ${roleLabel(d.role)}`;
    case "USER_DELETE":
      return `excluiu a conta ${t}`;
    case "ROLE_CHANGE":
      return `mudou o cargo de ${t}: ${roleLabel(d.from)} → ${roleLabel(d.to)}`;
    case "PREMIUM_GRANT":
      return `deu Premium a ${t} (${str(d.duration).toLowerCase() || "sem prazo"})`;
    case "PREMIUM_REVOKE":
      return `tirou o Premium manual de ${t}`;
    case "BAN": {
      if (d.duration === "perm") return `baniu ${t} permanentemente`;
      const duration = BAN_DURATION_LABELS[d.duration as BanDuration];
      return `suspendeu ${t} por ${duration ? duration.toLowerCase() : "um tempo"}`;
    }
    case "UNBAN":
      return `desbaniu ${t}`;
    case "BADGES_CHANGE": {
      const parts = [badgeList(d.added) && `+ ${badgeList(d.added)}`, badgeList(d.removed) && `− ${badgeList(d.removed)}`].filter(Boolean);
      return `alterou os badges de ${t}${parts.length ? ` (${parts.join("; ")})` : ""}`;
    }
  }
}
