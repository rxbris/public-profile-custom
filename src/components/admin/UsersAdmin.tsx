"use client";

import { useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Ban, Check, Loader2, Lock, Search, ShieldHalf, Sparkles, Trash2, Undo2, UserPlus } from "lucide-react";
import { PremiumIcon } from "@/components/icons/WidgetIcons";
import {
  banUser,
  createUser,
  deleteUser,
  grantPremium,
  revokePremium,
  setUserBadges,
  setUserRole,
  unbanUser,
} from "@/actions/users";
import { Badge, BadgeIcon } from "@/components/badges/BadgeIcon";
import { BADGES_INLINE, BADGE_IDS, BADGE_INFO, ULTRA_ONLY_BADGES, type BadgeId } from "@/lib/badges";
import { NoticeLine } from "@/components/admin/AdminControls";
import {
  ASSIGNABLE_ROLES,
  BAN_DURATION_LABELS,
  BAN_DURATIONS,
  REASON_MAX,
  ROLE_LABELS,
  can,
  formatBanDate,
  outranks,
  type AssignableRole,
  type BanDuration,
  type Role,
} from "@/lib/roles";
import {
  MANUAL_PREMIUM_DURATIONS,
  MANUAL_PREMIUM_DURATION_LABELS,
  PREMIUM_SOURCE_LABELS,
  type ManualPremiumDuration,
} from "@/lib/premium";
import { cn } from "@/lib/utils";
import type { ActionResult, AdminUserRow } from "@/types";
import { RoleBadge } from "./RoleBadge";
import { SectionHeading } from "./SectionHeading";
import { cardClass, inputBase, inputClass, inputErr, inputOk, panelClass, primaryButton, secondaryButton, type Notice } from "./ui";

const DURATIONS = Object.keys(BAN_DURATIONS) as BanDuration[];
const PREMIUM_DURATIONS = Object.keys(MANUAL_PREMIUM_DURATIONS) as ManualPremiumDuration[];
const selectClass = `${inputClass} appearance-none pr-8 [&>option]:bg-neutral-900`;

/**
 * Aba Admin (equipe): lista de contas, badges, banimentos e, só para a conta Ultra, cadastro,
 * cargos (moderadores), Premium manual e exclusão. Os botões seguem a tabela PERMISSIONS de
 * src/lib/roles.ts, mas quem decide é o servidor (src/actions/users.ts): aqui é só a interface.
 * Toda ação pede um motivo, que vai para o log de auditoria.
 */
const PAGE_SIZE = 40;

export function UsersAdmin({ users, viewerRole }: { users: AdminUserRow[]; viewerRole: Role }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? users.filter((u) => u.username.toLowerCase().includes(q)) : users;
  }, [users, query]);
  const visible = filtered.slice(0, limit);

  const counts = {
    total: users.length,
    premium: users.filter((u) => u.premium && u.role === "MEMBER").length,
    mods: users.filter((u) => u.role === "MODERATOR").length,
    banned: users.filter((u) => u.banned).length,
  };
  const isUltra = viewerRole === "ULTRA";

  return (
    <section aria-labelledby="admin-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="00 · Admin"
        id="admin-titulo"
        title="Gerenciar contas"
        text={
          isUltra
            ? "Cadastre contas, nomeie moderadores, dê Premium e aplique banimentos. Tudo fica no log de auditoria."
            : "Como moderador, você pode banir, desbanir e dar badges a membros. Tudo fica no log de auditoria."
        }
        aside={
          <div className="flex flex-wrap gap-2 text-xs text-neutral-400">
            <Stat value={counts.total} label={counts.total === 1 ? "conta" : "contas"} />
            <Stat value={counts.premium} label="premium" />
            <Stat value={counts.mods} label={counts.mods === 1 ? "moderador" : "moderadores"} />
            <Stat value={counts.banned} label={counts.banned === 1 ? "banida" : "banidas"} />
          </div>
        }
      />

      {can(viewerRole, "users.create") && <CreateUserForm />}

      <div className="mt-8">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="font-heading text-lg font-semibold text-white">Contas</h3>
          <label className="relative sm:w-64">
            <span className="sr-only">Buscar usuário</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-500" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar usuário"
              className={cn(inputClass, "pl-10")}
            />
          </label>
        </div>

        <ul className="space-y-2">
          {visible.map((u) => (
            <UserRow key={u.id} user={u} viewerRole={viewerRole} />
          ))}
          {filtered.length === 0 && (
            <li className={cn(cardClass, "px-4 py-6 text-center text-sm text-neutral-500")}>Nenhuma conta encontrada.</li>
          )}
        </ul>
        {filtered.length > visible.length && (
          <div className="mt-4 flex justify-center">
            <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)} className={secondaryButton}>
              Mostrar mais ({filtered.length - visible.length} restantes)
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
      <span className="font-semibold text-white tabular-nums">{value}</span> {label}
    </span>
  );
}

function CreateUserForm() {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [role, setRole] = useState<AssignableRole>("MEMBER");

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const res = await createUser({ username: data.get("username"), password: data.get("password"), role });
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "Conta criada." } : { kind: "error", text: res.error });
      if (res.ok) {
        form.reset();
        setRole("MEMBER");
      }
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} className={cn(cardClass, "p-4 sm:p-5")} noValidate>
      <div className="mb-4 flex items-center gap-2 text-sm font-medium text-white">
        <UserPlus className="size-4 text-amber-300" aria-hidden />
        Cadastrar conta
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-start">
        <Field label="Usuário" error={errors.username?.[0]}>
          <input
            name="username"
            autoComplete="off"
            maxLength={30}
            placeholder="ex.: fulano"
            aria-invalid={!!errors.username}
            className={cn(inputBase, errors.username ? inputErr : inputOk)}
          />
        </Field>
        <Field label="Senha inicial" error={errors.password?.[0]}>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            maxLength={128}
            placeholder="mín. 6 caracteres"
            aria-invalid={!!errors.password}
            className={cn(inputBase, errors.password ? inputErr : inputOk)}
          />
        </Field>
        <Field label="Cargo">
          <RolePicker value={role} onChange={setRole} disabled={pending} />
        </Field>
        <div className="sm:pt-6">
          <button type="submit" disabled={pending} className={cn(primaryButton, "w-full sm:w-auto")}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
            Criar
          </button>
        </div>
      </div>
      {notice && (
        <div className="mt-3">
          <NoticeLine notice={notice} />
        </div>
      )}
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs text-neutral-400">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-300">{error}</span>}
    </label>
  );
}

/** Seletor segmentado Membro / Moderador (Ultra nunca é uma opção). */
function RolePicker({
  value,
  onChange,
  disabled,
}: {
  value: AssignableRole;
  onChange: (role: AssignableRole) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Cargo" className="inline-flex shrink-0 rounded-full border border-white/10 bg-white/[0.04] p-1">
      {ASSIGNABLE_ROLES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          disabled={disabled}
          onClick={() => onChange(r)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition disabled:opacity-50",
            value === r
              ? r === "MODERATOR"
                ? "bg-sky-300/15 text-sky-200"
                : "bg-white/10 text-white"
              : "text-neutral-400 hover:text-white",
          )}
        >
          {ROLE_LABELS[r]}
        </button>
      ))}
    </div>
  );
}

type Mode = "idle" | "badges" | "role" | "premium" | "ban" | "unban" | "delete";

function UserRow({ user, viewerRole }: { user: AdminUserRow; viewerRole: Role }) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [duration, setDuration] = useState<BanDuration>("1d");
  const [premiumDuration, setPremiumDuration] = useState<ManualPremiumDuration>("30d");
  const [role, setRole] = useState<AssignableRole>(user.role === "MODERATOR" ? "MEMBER" : "MODERATOR");

  const isUltraViewer = viewerRole === "ULTRA";
  // Só se age sobre cargo menor que o seu (o servidor confere de novo).
  const above = outranks(viewerRole, user.role);
  const perms = {
    badges: can(viewerRole, "users.badges") && (isUltraViewer || above),
    role: can(viewerRole, "users.role") && above,
    premium: can(viewerRole, "premium.manage") && user.role !== "ULTRA",
    ban: can(viewerRole, "users.ban") && above,
    del: can(viewerRole, "users.delete") && above,
  };
  const protectedRow = !perms.role && !perms.premium && !perms.ban && !perms.del;

  const open = (m: Mode) => {
    setMode(mode === m ? "idle" : m);
    setReasonError(undefined);
  };

  const act = (fn: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const res = await fn();
      setReasonError(res.ok ? undefined : res.fieldErrors?.reason?.[0]);
      setNotice(res.ok ? (res.message ? { kind: "ok", text: res.message } : null) : { kind: "error", text: res.error });
      if (res.ok) {
        setMode("idle");
        setReason("");
      }
    });

  const status = user.banned
    ? user.banExpiresAt
      ? `Suspenso até ${formatBanDate(user.banExpiresAt)}`
      : "Banido permanentemente"
    : null;

  const premiumInfo = user.premiumSources
    .map((s) =>
      s === "MANUAL" && user.manualPremium?.expiresAt
        ? `${PREMIUM_SOURCE_LABELS[s]} até ${formatBanDate(user.manualPremium.expiresAt).split(",")[0]}`
        : PREMIUM_SOURCE_LABELS[s],
    )
    .join(" + ");

  const reasonField = (placeholder: string) => (
    <ReasonInput value={reason} onChange={setReason} error={reasonError} placeholder={placeholder} />
  );

  return (
    <li className={cn(cardClass, "p-3 sm:p-4", user.banned && "border-red-400/20 bg-red-500/[0.04]")}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        {/* Identidade */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- avatar pode ser GIF/URL do R2 */}
          <img src={user.avatarUrl} alt="" loading="lazy" decoding="async" className={cn("size-10 shrink-0 rounded-full object-cover", user.banned && "grayscale")} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/${user.username}`} target="_blank" rel="noopener" className="truncate font-medium text-white hover:underline">
                @{user.username}
              </a>
              <RoleBadge role={user.role} premium={user.premium} />
              {user.badges.length > 0 && (
                <span className="flex items-center gap-1" aria-label={`${user.badges.length} badges`}>
                  {user.badges.map((b) => (
                    <Badge key={b} id={b} className="size-5" />
                  ))}
                </span>
              )}
              {status && (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-200">
                  <Ban className="size-3" aria-hidden />
                  {status}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-neutral-500">
              Desde {formatBanDate(user.createdAt).split(",")[0]}
              {premiumInfo && <> · Premium: {premiumInfo}</>}
              {user.banReason && <> · Motivo do ban: {user.banReason}</>}
            </p>
          </div>
        </div>

        {/* Ações: só as que o cargo de quem vê permite sobre esta conta */}
        <div className="flex flex-wrap items-center gap-2">
          {perms.badges && (
            <ToggleButton active={mode === "badges"} tone="amber" disabled={pending} onClick={() => open("badges")}>
              <Sparkles className="size-3.5" aria-hidden />
              Badges
            </ToggleButton>
          )}
          {perms.role && (
            <ToggleButton active={mode === "role"} tone="sky" disabled={pending} onClick={() => open("role")}>
              <ShieldHalf className="size-3.5" aria-hidden />
              Cargo
            </ToggleButton>
          )}
          {perms.premium && (
            <ToggleButton active={mode === "premium"} tone="amber" disabled={pending} onClick={() => open("premium")}>
              <PremiumIcon className="size-3.5" aria-hidden />
              Premium
            </ToggleButton>
          )}
          {perms.ban &&
            (user.banned ? (
              <ToggleButton active={mode === "unban"} tone="red" disabled={pending} onClick={() => open("unban")}>
                <Undo2 className="size-3.5" aria-hidden />
                Desbanir
              </ToggleButton>
            ) : (
              <ToggleButton active={mode === "ban"} tone="red" disabled={pending} onClick={() => open("ban")}>
                <Ban className="size-3.5" aria-hidden />
                Banir
              </ToggleButton>
            ))}
          {perms.del && (
            <ToggleButton
              active={mode === "delete"}
              tone="red"
              disabled={pending}
              onClick={() => open("delete")}
              className="px-2.5"
              label={`Excluir @${user.username}`}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </ToggleButton>
          )}
          {protectedRow && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-300/20 bg-fuchsia-300/[0.06] px-3 py-1.5 text-xs text-fuchsia-200">
              <Lock className="size-3.5" aria-hidden />
              Conta protegida
            </span>
          )}
          {pending && <Loader2 className="size-4 animate-spin text-neutral-400" aria-hidden />}
        </div>
      </div>

      {/* Badges: escolher quais (e em que ordem) aparecem ao lado do nome */}
      {mode === "badges" && (
        <BadgePicker
          key={user.badges.join(",")}
          initial={user.badges}
          lockedForViewer={isUltraViewer ? [] : ULTRA_ONLY_BADGES}
          pending={pending}
          onCancel={() => setMode("idle")}
          onSave={(badges) => act(() => setUserBadges(user.id, badges))}
        />
      )}

      {/* Cargo: Membro ou Moderador, com motivo */}
      {mode === "role" && (
        <ActionPanel
          pending={pending}
          onCancel={() => setMode("idle")}
          confirm={{
            label: role === "MODERATOR" ? "Nomear moderador" : "Tornar membro",
            disabled: role === user.role,
            onClick: () => act(() => setUserRole(user.id, { role, reason })),
          }}
        >
          <RolePicker value={role} onChange={setRole} disabled={pending} />
          {reasonField(role === "MODERATOR" ? "Por que nomear como moderador" : "Por que remover o cargo")}
        </ActionPanel>
      )}

      {/* Premium manual: dar (ou trocar o prazo) e remover. As concessões pagas não mudam por aqui. */}
      {mode === "premium" && (
        <ActionPanel
          pending={pending}
          onCancel={() => setMode("idle")}
          confirm={{
            label: user.manualPremium ? "Atualizar Premium" : "Dar Premium",
            onClick: () => act(() => grantPremium(user.id, { duration: premiumDuration, reason })),
          }}
          extra={
            user.manualPremium && (
              <button
                type="button"
                disabled={pending}
                onClick={() => act(() => revokePremium(user.id, { reason }))}
                className={dangerButton}
              >
                Remover Premium manual
              </button>
            )
          }
          note={
            user.premiumSources.some((s) => s !== "MANUAL")
              ? "Esta conta também tem Premium pago. Mexer no manual não afeta o pago."
              : undefined
          }
        >
          <select
            value={premiumDuration}
            onChange={(e) => setPremiumDuration(e.target.value as ManualPremiumDuration)}
            aria-label="Prazo do Premium"
            className={cn(selectClass, "sm:w-36")}
          >
            {PREMIUM_DURATIONS.map((d) => (
              <option key={d} value={d}>
                {MANUAL_PREMIUM_DURATION_LABELS[d]}
              </option>
            ))}
          </select>
          {reasonField("Motivo (ex.: ganhou o sorteio de dezembro)")}
        </ActionPanel>
      )}

      {/* Banir: duração + motivo (o motivo aparece para a pessoa no login) */}
      {mode === "ban" && !user.banned && (
        <ActionPanel
          pending={pending}
          onCancel={() => setMode("idle")}
          danger
          confirm={{
            label: duration === "perm" ? "Banir para sempre" : "Suspender",
            onClick: () => act(() => banUser(user.id, { duration, reason })),
          }}
        >
          <select
            value={duration}
            onChange={(e) => setDuration(e.target.value as BanDuration)}
            aria-label="Duração do banimento"
            className={cn(selectClass, "sm:w-40")}
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {BAN_DURATION_LABELS[d]}
              </option>
            ))}
          </select>
          {reasonField("Motivo (aparece para a pessoa no login)")}
        </ActionPanel>
      )}

      {mode === "unban" && user.banned && (
        <ActionPanel
          pending={pending}
          onCancel={() => setMode("idle")}
          confirm={{ label: "Desbanir", onClick: () => act(() => unbanUser(user.id, { reason })) }}
        >
          {reasonField("Por que desbanir")}
        </ActionPanel>
      )}

      {/* Excluir: confirmação com motivo */}
      {mode === "delete" && (
        <ActionPanel
          pending={pending}
          onCancel={() => setMode("idle")}
          danger
          note={`Excluir @${user.username}? Perfil, links, músicas e mídias são apagados. Não dá para desfazer.`}
          confirm={{ label: "Excluir", onClick: () => act(() => deleteUser(user.id, { reason })) }}
        >
          {reasonField("Por que excluir")}
        </ActionPanel>
      )}

      {notice && (
        <div className="mt-2">
          <NoticeLine notice={notice} />
        </div>
      )}
    </li>
  );
}

const TONES = {
  amber: "border-amber-300/40 text-amber-200",
  sky: "border-sky-300/40 text-sky-200",
  red: "border-red-400/40 text-red-200",
} as const;

function ToggleButton({
  active,
  tone,
  disabled,
  onClick,
  className,
  label,
  children,
}: {
  active: boolean;
  tone: keyof typeof TONES;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={active}
      aria-label={label}
      onClick={onClick}
      className={cn(smallButton, active && TONES[tone], className)}
    >
      {children}
    </button>
  );
}

/** Campo do motivo: obrigatório, vai para o log de auditoria. */
function ReasonInput({
  value,
  onChange,
  error,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder: string;
}) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="sr-only">Motivo</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={REASON_MAX}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={cn(inputBase, error ? inputErr : inputOk)}
      />
      {error && <span className="mt-1 block text-xs text-red-300">{error}</span>}
    </label>
  );
}

/** Painel de confirmação de uma ação (campos + motivo + confirmar/cancelar). */
function ActionPanel({
  children,
  pending,
  onCancel,
  confirm,
  danger,
  note,
  extra,
}: {
  children: ReactNode;
  pending: boolean;
  onCancel: () => void;
  confirm: { label: string; onClick: () => void; disabled?: boolean };
  danger?: boolean;
  note?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
      {note && <p className={cn("text-sm", danger ? "text-red-200" : "text-neutral-400")}>{note}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">{children}</div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || confirm.disabled}
          onClick={confirm.onClick}
          className={danger ? dangerButton : primaryButton}
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
          {confirm.label}
        </button>
        {extra}
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/**
 * Seleção de badges de uma conta. A ordem dos cliques é a ordem no card (até 3 ficam na linha do nome;
 * com mais, todos descem juntos). Clicar de novo tira o badge. `lockedForViewer` = badges exclusivos
 * da conta Ultra: para moderadores aparecem travados (não dão nem tiram).
 */
function BadgePicker({
  initial,
  lockedForViewer,
  pending,
  onSave,
  onCancel,
}: {
  initial: BadgeId[];
  lockedForViewer: readonly BadgeId[];
  pending: boolean;
  onSave: (badges: BadgeId[]) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<BadgeId[]>(initial);
  const changed = selected.join(",") !== initial.join(",");
  const toggle = (id: BadgeId) =>
    setSelected((s) => (s.includes(id) ? s.filter((b) => b !== id) : [...s, id]));

  return (
    <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
      <p className="text-xs text-neutral-400">
        Clique para dar ou tirar. A ordem dos cliques é a ordem no card. Até {BADGES_INLINE} badges ficam ao lado do
        nome; com mais de {BADGES_INLINE}, todos vão juntos para a linha de baixo.
        {lockedForViewer.length > 0 && " Os badges com cadeado só a conta Ultra altera."}
      </p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {BADGE_IDS.map((id) => {
          const position = selected.indexOf(id);
          const on = position >= 0;
          const locked = lockedForViewer.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={locked}
                onClick={() => toggle(id)}
                title={locked ? "Só a conta Ultra altera este badge." : BADGE_INFO[id].description}
                className={cn(
                  "relative flex h-full w-full items-center gap-2.5 rounded-xl border p-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                  on ? "border-amber-300/40 bg-amber-300/10" : "border-white/10 bg-white/[0.02] hover:bg-white/[0.06]",
                )}
              >
                <BadgeIcon id={id} className="size-7 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-white">{BADGE_INFO[id].label}</span>
                  <span className="block truncate text-[10px] text-neutral-500">{BADGE_INFO[id].description}</span>
                </span>
                {locked && <Lock className="size-3.5 shrink-0 text-neutral-400" aria-label="Exclusivo da conta Ultra" />}
                {on && (
                  <span
                    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-300 text-[10px] font-bold text-neutral-950"
                    aria-label={`Posição ${position + 1}`}
                  >
                    {position + 1}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || !changed} onClick={() => onSave(selected)} className={primaryButton}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
          Salvar badges
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancelar
        </button>
        <span className="text-xs text-neutral-500">
          {selected.length} {selected.length === 1 ? "selecionado" : "selecionados"}
        </span>
      </div>
    </div>
  );
}

const smallButton =
  "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:bg-white/10 disabled:opacity-50";

const dangerButton =
  "inline-flex items-center justify-center gap-2 rounded-full border border-red-400/40 bg-red-500/15 px-5 py-2.5 text-sm font-medium text-red-100 transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-50";
