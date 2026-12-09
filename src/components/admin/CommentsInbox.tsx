"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Inbox, Loader2, Trash2 } from "lucide-react";
import { CommentsIcon } from "@/components/icons/WidgetIcons";
import { reviewComment, setCommentsEnabled } from "@/actions/premium";
import { formatCommentDate, type InboxComment } from "@/lib/comments";
import { DEFAULT_AVATAR } from "@/lib/media-rules";
import { cn } from "@/lib/utils";
import { SaveBar, useSaveBarEffects } from "./CardAppearance";
import { SectionHeading } from "./SectionHeading";
import { cardClass, panelClass, primaryButton, secondaryButton, type Notice } from "./ui";

type View = "pending" | "approved";

/**
 * Aba Comentários (Premium): a caixa de entrada do mural. Nada vai para o perfil sem passar por
 * aqui: aprovar publica, remover apaga (vale também para os já aprovados). Abrir ou fechar o mural é
 * uma configuração: muda na hora só aqui e vai para o perfil pela barra flutuante de salvar.
 */
export default function CommentsInbox({
  username,
  pending: initialPending,
  approved: initialApproved,
  enabled: initialEnabled,
}: {
  username: string;
  pending: InboxComment[];
  approved: InboxComment[];
  enabled: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(initialPending);
  const [approved, setApproved] = useState(initialApproved);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [savedEnabled, setSavedEnabled] = useState(initialEnabled);
  /** Aviso da barra de salvar (separado do aviso de aprovar/remover). */
  const [barNotice, setBarNotice] = useState<Notice>(null);
  const [view, setView] = useState<View>("pending");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [toggling, startToggle] = useTransition();

  const decide = async (comment: InboxComment, decision: "approve" | "remove") => {
    setBusy(comment.id);
    setNotice(null);
    const res = await reviewComment({ id: comment.id, decision });
    setBusy(null);
    if (!res.ok) {
      setNotice({ kind: "error", text: res.error });
      return;
    }
    setPending((list) => list.filter((c) => c.id !== comment.id));
    setApproved((list) => {
      const rest = list.filter((c) => c.id !== comment.id);
      return decision === "approve" ? [{ ...comment, status: "APPROVED" }, ...rest] : rest;
    });
    setNotice({ kind: "ok", text: res.message ?? "Pronto." });
    // Atualiza o número de pendentes na barra lateral.
    router.refresh();
  };

  const dirty = enabled !== savedEnabled;
  useSaveBarEffects(dirty, barNotice, setBarNotice);
  const toggle = () => {
    setEnabled((e) => !e);
    setBarNotice(null);
  };
  const saveEnabled = () =>
    startToggle(async () => {
      const res = await setCommentsEnabled(enabled);
      if (res.ok) setSavedEnabled(enabled);
      setBarNotice(res.ok ? { kind: "ok", text: res.message ?? "Salvo." } : { kind: "error", text: res.error });
    });

  const list = view === "pending" ? pending : approved;

  return (
    <section id="comentarios" aria-labelledby="comentarios-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="Premium · Comentários"
        id="comentarios-titulo"
        title="Mural de comentários"
        text="Quem tem conta pode deixar um recado no seu perfil. Nada aparece lá sem a sua aprovação."
        aside={
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={toggle}
            disabled={toggling}
            className={cn(cardClass, "flex items-center gap-3 px-4 py-2.5 text-sm text-white transition hover:bg-white/[0.06]")}
          >
            <span
              className={cn(
                "relative h-5 w-9 rounded-full transition",
                enabled ? "bg-emerald-400/80" : "bg-white/15",
              )}
            >
              <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", enabled ? "left-[18px]" : "left-0.5")} />
            </span>
            {enabled ? "Recebendo recados" : "Mural fechado"}
          </button>
        }
      />

      <div role="tablist" aria-label="Comentários" className="mb-5 inline-flex rounded-full border border-white/10 bg-white/[0.03] p-1">
        {(
          [
            ["pending", `Esperando (${pending.length})`],
            ["approved", `No perfil (${approved.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm transition",
              view === id ? "bg-white/10 font-medium text-white" : "text-neutral-400 hover:text-white",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <p role="status" className={cn("mb-4 text-sm", notice.kind === "ok" ? "text-emerald-300" : "text-red-300")}>
          {notice.text}
        </p>
      )}

      {list.length === 0 ? (
        <div className={`${cardClass} flex flex-col items-center gap-2 px-6 py-14 text-center`}>
          {view === "pending" ? (
            <Inbox className="size-8 text-neutral-600" aria-hidden />
          ) : (
            <CommentsIcon className="size-8 text-neutral-600" aria-hidden />
          )}
          <p className="text-sm text-neutral-300">
            {view === "pending" ? "Nenhum recado esperando." : "Nenhum recado aprovado ainda."}
          </p>
          <p className="text-xs text-neutral-500">
            Compartilhe <span className="text-neutral-300">mypfp.me/{username}</span> para receber recados.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {list.map((c) => (
            <li key={c.id} className={`${cardClass} flex flex-col gap-3 p-4 sm:flex-row sm:items-start`}>
              <div className="flex min-w-0 flex-1 gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- avatar do autor (R2 ou padrão) */}
                <img
                  src={c.author.avatarUrl ?? DEFAULT_AVATAR}
                  alt=""
                  className="size-10 shrink-0 rounded-full border border-white/10 object-cover"
                />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <a href={`/${c.author.username}`} target="_blank" rel="noopener" className="font-semibold text-white hover:underline">
                      {c.author.displayName}
                    </a>
                    <span className="text-xs text-neutral-500">
                      @{c.author.username} · {formatCommentDate(c.createdAt)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-neutral-200 break-words [overflow-wrap:anywhere]">
                    {c.body}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2 sm:flex-col">
                {c.status === "PENDING" && (
                  <button type="button" onClick={() => decide(c, "approve")} disabled={busy !== null} className={cn(primaryButton, "px-4 py-2")}>
                    {busy === c.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
                    Aprovar
                  </button>
                )}
                <button type="button" onClick={() => decide(c, "remove")} disabled={busy !== null} className={cn(secondaryButton, "px-4 py-2")}>
                  <Trash2 className="size-4" aria-hidden />
                  {c.status === "PENDING" ? "Recusar" : "Remover"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <SaveBar
        section="comentarios"
        state={toggling ? "saving" : barNotice?.kind === "error" ? "error" : dirty ? "dirty" : (barNotice?.kind ?? null)}
        message={barNotice?.text}
        onSave={saveEnabled}
        onDiscard={() => {
          setEnabled(savedEnabled);
          setBarNotice(null);
        }}
      />
    </section>
  );
}
