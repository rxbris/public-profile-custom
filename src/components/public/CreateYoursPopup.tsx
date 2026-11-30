"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { BRAND_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "mypfp:cta-dismissed";
const SHOW_DELAY_MS = 1500;

/** Post do X que anuncia o acesso antecipado; aparece num modal ao clicar no convite. */
const ANNOUNCEMENT_TWEET_ID = "2126495971144036766";
const ANNOUNCEMENT_TWEET_URL = `https://x.com/ruubris/status/${ANNOUNCEMENT_TWEET_ID}`;
const WIDGETS_SRC = "https://platform.x.com/widgets.js";

type TwttrWidgets = {
  widgets: {
    createTweet: (id: string, el: HTMLElement, opts?: Record<string, unknown>) => Promise<HTMLElement | undefined>;
  };
};

declare global {
  interface Window {
    twttr?: TwttrWidgets;
  }
}

let widgetsPromise: Promise<TwttrWidgets> | null = null;

/** Carrega o widgets.js do X uma única vez (só quando o modal abre). */
function loadWidgets(): Promise<TwttrWidgets> {
  if (window.twttr?.widgets) return Promise.resolve(window.twttr);
  if (widgetsPromise) return widgetsPromise;
  widgetsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = WIDGETS_SRC;
    script.async = true;
    script.charset = "utf-8";
    script.onload = () => (window.twttr?.widgets ? resolve(window.twttr) : reject(new Error("twttr indisponível")));
    script.onerror = () => {
      widgetsPromise = null;
      script.remove();
      reject(new Error("falha ao carregar widgets.js"));
    };
    document.body.appendChild(script);
  });
  return widgetsPromise;
}

/**
 * Pílula discreta no rodapé do perfil público convidando o visitante a criar a própria página.
 * Clicar abre o post de divulgação do acesso antecipado; o X fecha e não volta nesta aba (sessionStorage).
 */
export function CreateYoursPopup() {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      // Armazenamento bloqueado: só mostra normalmente.
    }
    if (dismissed) return;
    const t = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Sem armazenamento: some só nesta visita.
    }
  };

  return (
    <>
      <div
        inert={!visible || open}
        className={cn(
          "fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 transition duration-500 ease-out",
          visible && !open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
        )}
      >
        {/* Justo ao conteúdo; um pulo a cada 2 s (só transform, sem desfoque: barato para a GPU; parado com "reduzir movimento") */}
        <div className="relative flex max-w-full items-center gap-3 rounded-full border border-white/10 bg-neutral-900/95 shadow-2xl shadow-black/50 will-change-transform motion-safe:animate-[cta-hop_2s_ease-out_infinite]">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            className="flex min-w-0 items-center gap-3 rounded-full py-2.5 pr-2 pl-4 text-left transition hover:bg-white/[0.04]"
          >
            {/* Logo sem fundo, direto sobre a pílula */}
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático do próprio site */}
            <img src="/icon.svg" alt="" className="size-[38px] shrink-0" />
            <span className="min-w-0 space-y-0.5 leading-tight">
              <span className="block truncate text-[14.7px] font-semibold text-white">
                {BRAND_NAME}/<span className="text-amber-300">user</span>
              </span>
              <span className="block truncate text-[12.6px] text-neutral-400">Faça você mesmo o seu.</span>
            </span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Fechar convite"
            className="mr-3 flex size-[29px] shrink-0 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="size-[15px]" aria-hidden />
          </button>
        </div>
      </div>

      {open && <AnnouncementModal onClose={() => setOpen(false)} />}
    </>
  );
}

function AnnouncementModal({ onClose }: { onClose: () => void }) {
  const tweetRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const host = tweetRef.current;
    if (!host) return;
    // Container próprio por execução: se o efeito rodar de novo (StrictMode), o post antigo sai junto.
    const el = document.createElement("div");
    host.appendChild(el);
    let cancelled = false;
    loadWidgets()
      .then((twttr) => (cancelled ? undefined : twttr.widgets.createTweet(ANNOUNCEMENT_TWEET_ID, el, { theme: "dark", dnt: true, align: "center", lang: "pt" })))
      .then((node) => !cancelled && setStatus(node ? "ready" : "error"))
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
      el.remove();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acesso antecipado"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-[560px] overflow-y-auto rounded-2xl border border-white/10 bg-neutral-950 p-4 pt-12 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          autoFocus
          className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" aria-hidden />
        </button>

        {status === "loading" && (
          <div className="flex justify-center py-10 text-neutral-400">
            <Loader2 className="size-6 animate-spin" aria-label="Carregando" />
          </div>
        )}
        {status === "error" && (
          <p className="py-8 text-center text-sm text-neutral-300">
            Não deu para carregar o post.{" "}
            <a href={ANNOUNCEMENT_TWEET_URL} target="_blank" rel="noopener noreferrer" className="text-amber-300 underline">
              Abrir no X
            </a>
          </p>
        )}
        <div ref={tweetRef} className="flex justify-center [&_iframe]:!m-0 [&>div]:w-full" />

        <p className="mt-3 text-center text-xs text-neutral-500">
          Ou conheça o{" "}
          <Link href="/" className="text-amber-300 hover:underline">
            {BRAND_NAME}
          </Link>
        </p>
      </div>
    </div>
  );
}
