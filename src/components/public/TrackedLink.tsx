"use client";

import type { ReactNode } from "react";
import { currentDevice } from "@/lib/devices";

/** Avisa o clique (estatísticas do dono) sem atrasar a abertura do link: keepalive sobrevive à troca de aba. */
function trackClick(linkId: string) {
  fetch("/api/links/click", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ linkId, device: currentDevice() }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Link de rede social do perfil que conta cliques (botão esquerdo, do meio e teclado). */
export function TrackedLink({
  linkId,
  href,
  label,
  className,
  children,
}: {
  linkId: string;
  href: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={label}
      title={label}
      className={className}
      onClick={() => trackClick(linkId)}
      onAuxClick={(e) => e.button === 1 && trackClick(linkId)}
    >
      {children}
    </a>
  );
}
