"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { noopSubscribe } from "@/hooks/noopSubscribe";
import { Eye } from "lucide-react";
import { formatCount } from "@/lib/utils";
import { currentDevice } from "@/lib/devices";

/** Recontagem a cada 15 min por aba no máximo; o servidor ainda limita a 1x/24h por navegador e IP. */
const RECOUNT_MS = 15 * 60_000;

const viewedKey = (username: string) => `mypfp:viewed:${username.toLowerCase()}`;

/**
 * Até a hidratação o perfil tem as duas árvores (computador/celular e tablet), cada uma com um contador:
 * os dois dividem a mesma requisição, e a visita é registrada uma vez só.
 */
const inflight = new Map<string, Promise<number | null>>();

function registerView(username: string): Promise<number | null> {
  const key = username.toLowerCase();
  let pending = inflight.get(key);
  if (!pending) {
    pending = fetch("/api/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, device: currentDevice() }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { views?: number } | null) => (typeof data?.views === "number" ? data.views : null))
      .catch(() => null)
      .finally(() => setTimeout(() => inflight.delete(key), 1000));
    inflight.set(key, pending);
  }
  return pending;
}

/** Último total que esta aba já mostrou (0 sem storage ou no servidor). */
function readSeen(countKey: string): number {
  try {
    return Number(sessionStorage.getItem(countKey) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/**
 * Registra a visita uma vez por visita/aba (no máx. 1x/24h por navegador, validado no servidor)
 * e atualiza o contador na tela mantendo o restante do BioCard como Server Component.
 */
export function ViewsCounter({ username, initialViews }: { username: string; initialViews: number }) {
  const key = viewedKey(username);
  const countKey = `${key}:count`;
  const [fetched, setFetched] = useState<number | null>(null);
  // A página vem do cache (até 2 min): o número nunca volta para menos do que esta aba já viu.
  const seen = useSyncExternalStore(noopSubscribe, () => readSeen(countKey), () => 0);
  const views = Math.max(fetched ?? initialViews, seen);

  useEffect(() => {
    try {
      const last = Number(sessionStorage.getItem(key) ?? 0);
      if (last && Date.now() - last < RECOUNT_MS) return;
    } catch {
      // Sem sessionStorage: consulta normalmente.
    }
    // Sem abort ao desmontar: a requisição é dividida com o outro contador (ver registerView).
    let active = true;
    registerView(username).then((views) => {
      if (views === null) return;
      try {
        sessionStorage.setItem(key, String(Date.now()));
        sessionStorage.setItem(countKey, String(views));
      } catch {
        // Ignora modo privado sem storage.
      }
      if (active) setFetched(views);
    });
    return () => {
      active = false;
    };
  }, [username, key, countKey]);

  return (
    <span className="flex items-center gap-[7px]" title={`${views} visualizações`}>
      <Eye className="size-4" aria-hidden />
      <span aria-label={`${views} visualizações`}>{formatCount(views)}</span>
    </span>
  );
}
