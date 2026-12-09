"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Clock, Loader2, Send } from "lucide-react";
import { COMMENT_BLOCK_TEXT, COMMENT_MAX, type CommentBlock } from "@/lib/comments";
import { cn } from "@/lib/utils";

type ViewerState = { blocked: CommentBlock | null; pending: number };

/**
 * Formulário do mural. O estado de quem está vendo (logado? é o dono? já tem comentário esperando?)
 * vem de /api/comments depois de carregar, igual ao botão de curtir.
 */
export function CommentForm({ username }: { username: string }) {
  const [state, setState] = useState<ViewerState | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/comments?username=${encodeURIComponent(username)}`, { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<ViewerState>) : null))
      .then((data) => data && setState(data))
      .catch(() => undefined);
    return () => controller.abort();
  }, [username]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending || !text.trim()) return;
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, body: text }),
      });
      const data = (await res.json().catch(() => null)) as (ViewerState & { error?: string }) | null;
      if (!res.ok || !data) {
        setMessage({ kind: "error", text: data?.error ?? "Não deu para enviar agora. Tente de novo." });
        return;
      }
      setState({ blocked: data.blocked, pending: data.pending });
      setText("");
      setMessage({ kind: "ok", text: `Enviado! Seu recado aparece aqui quando @${username} aprovar.` });
    } catch {
      setMessage({ kind: "error", text: "Sem conexão. Tente de novo." });
    } finally {
      setPending(false);
    }
  };

  if (!state) return <div className="mt-4 h-11 animate-pulse rounded-2xl bg-white/[0.04]" aria-hidden />;

  if (state.blocked) {
    return (
      <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-center text-sm text-neutral-300">
        {COMMENT_BLOCK_TEXT[state.blocked]}{" "}
        {state.blocked === "guest" && (
          <Link href="/login" className="font-medium text-white underline underline-offset-2">
            Entrar
          </Link>
        )}
        {state.blocked === "own" && (
          <Link href="/customize#comentarios" className="font-medium text-white underline underline-offset-2">
            Abrir
          </Link>
        )}
      </p>
    );
  }

  const left = COMMENT_MAX - text.length;
  return (
    <form onSubmit={submit} className="mt-4">
      <div className="rounded-2xl border border-white/10 bg-black/20 focus-within:border-white/25">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, COMMENT_MAX))}
          rows={2}
          maxLength={COMMENT_MAX}
          placeholder={`Deixe um recado para @${username}`}
          aria-label={`Recado para @${username}`}
          className="block w-full resize-none bg-transparent px-4 pt-3 text-sm text-white outline-none placeholder:text-neutral-500"
        />
        <div className="flex items-center justify-between gap-3 px-3 pb-2.5">
          <span className={cn("text-xs tabular-nums", left < 20 ? "text-amber-300" : "text-neutral-500")}>{left}</span>
          <button
            type="submit"
            disabled={pending || text.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ecebe6] px-3.5 py-1.5 text-xs font-semibold text-neutral-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
            Enviar
          </button>
        </div>
      </div>
      {state.pending > 0 && !message && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-neutral-400">
          <Clock className="size-3.5" aria-hidden />
          {state.pending === 1 ? "1 recado seu esperando aprovação." : `${state.pending} recados seus esperando aprovação.`}
        </p>
      )}
      {message && (
        <p role="status" className={cn("mt-2 text-xs", message.kind === "ok" ? "text-emerald-300" : "text-red-300")}>
          {message.text}
        </p>
      )}
    </form>
  );
}
