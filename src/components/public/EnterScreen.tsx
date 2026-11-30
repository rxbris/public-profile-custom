"use client";

import { useEffect, useState } from "react";
import { AUDIO_PLAY_EVENT } from "@/components/public/BackgroundMedia";
import { cn } from "@/lib/utils";

/**
 * Tela "clique para entrar": navegadores só liberam som depois de uma interação do visitante.
 * O clique aqui é essa interação — a música começa no mesmo instante em que a tela some.
 */
export default function EnterScreen() {
  const [phase, setPhase] = useState<"open" | "closing" | "closed">("open");

  useEffect(() => {
    if (phase !== "closing") return;
    // Fallback para ambientes com prefers-reduced-motion onde transitionend pode não disparar.
    const t = window.setTimeout(() => setPhase("closed"), 450);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === "closed") return null;

  const enter = () => {
    if (phase !== "open") return;
    // Disparado dentro do clique (ativação do usuário), senão o navegador recusaria o som.
    window.dispatchEvent(new Event(AUDIO_PLAY_EVENT));
    setPhase("closing");
  };

  return (
    <button
      type="button"
      onClick={enter}
      onTransitionEnd={() => phase === "closing" && setPhase("closed")}
      autoFocus
      aria-label="Clique para entrar"
      className={cn(
        "fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/80 backdrop-blur-sm outline-none transition-opacity duration-400 ease-out",
        phase === "closing" ? "pointer-events-none opacity-0" : "opacity-100",
      )}
    >
      <span className="text-glow text-lg tracking-[0.3em] text-white lowercase select-none motion-safe:animate-[enter-pulse_2.4s_ease-in-out_infinite]">
        clique para entrar
      </span>
    </button>
  );
}
