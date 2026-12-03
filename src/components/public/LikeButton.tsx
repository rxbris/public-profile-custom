"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { cn, formatCount } from "@/lib/utils";

type LikeState = { likes: number; liked: boolean; blocked: "guest" | "own" | "no-email" | null };

const BLOCKED_TEXT = {
  guest: "Entre na sua conta para curtir.",
  own: "Você não pode curtir o próprio perfil.",
  "no-email": "Confirme um e-mail na sua conta para curtir.",
} as const;

/**
 * Botão de curtir do card público. O HTML da página é cacheado e igual para todos, então o estado
 * de quem está vendo (curtiu? está logado?) é buscado em /api/likes depois de carregar.
 */
export function LikeButton({ username, initialLikes }: { username: string; initialLikes: number }) {
  const [state, setState] = useState<LikeState | null>(null);
  const [pending, setPending] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [pop, setPop] = useState(0);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/likes?username=${encodeURIComponent(username)}`, { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<LikeState>) : null))
      .then((data) => data && setState(data))
      .catch(() => undefined);
    return () => {
      controller.abort();
      clearTimeout(hintTimer.current);
    };
  }, [username]);

  const showHint = (text: string) => {
    setHint(text);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 4000);
  };

  const likes = state?.likes ?? initialLikes;
  const liked = state?.liked ?? false;

  const toggle = async () => {
    if (!state || pending) return;
    if (state.blocked) return showHint(BLOCKED_TEXT[state.blocked]);

    const next = !state.liked;
    const previous = state;
    // Otimista: a tela muda na hora e volta se o servidor recusar.
    setState({ ...state, liked: next, likes: Math.max(0, state.likes + (next ? 1 : -1)) });
    if (next) setPop((n) => n + 1);
    setPending(true);
    try {
      const res = await fetch("/api/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, liked: next }),
      });
      const data = (await res.json().catch(() => null)) as (LikeState & { error?: string }) | null;
      if (res.ok && data) {
        setState({ likes: data.likes, liked: data.liked, blocked: null });
      } else {
        setState(res.status === 401 ? { ...previous, blocked: "guest" } : previous);
        showHint(data?.error ?? "Não foi possível curtir agora.");
      }
    } catch {
      setState(previous);
      showHint("Sem conexão. Tente de novo.");
    } finally {
      setPending(false);
    }
  };

  const label = `${likes} curtida${likes === 1 ? "" : "s"}`;

  return (
    <span className="relative flex items-center">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={liked}
        aria-label={liked ? `Descurtir (${label})` : `Curtir (${label})`}
        title={state?.blocked === "own" ? BLOCKED_TEXT.own : label}
        className={cn(
          "group flex items-center gap-[7px] rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/60",
          liked ? "text-rose-400" : "hover:text-rose-300",
          state?.blocked === "own" && "cursor-default hover:text-inherit",
        )}
      >
        <Heart
          key={pop}
          aria-hidden
          className={cn(
            "size-4 transition-transform group-active:scale-90",
            liked && "fill-current motion-safe:animate-[like-pop_0.35s_cubic-bezier(0.22,1,0.36,1)]",
          )}
        />
        <span>{formatCount(likes)}</span>
      </button>
      {hint && (
        <span
          role="status"
          className="absolute right-0 bottom-[calc(100%+10px)] z-10 w-max max-w-[240px] rounded-xl border border-white/10 bg-neutral-950/95 px-3 py-2 text-left text-[13px] leading-snug text-neutral-200 shadow-xl"
        >
          {hint}
          {state?.blocked === "guest" && (
            <Link href="/login" className="ml-1 font-medium text-white underline underline-offset-2">
              Entrar
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
