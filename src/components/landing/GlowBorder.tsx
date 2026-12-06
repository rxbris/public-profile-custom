import type { CSSProperties } from "react";

/**
 * Feixe de luz amarelo contornando a borda do card (CSS .glow-ring em globals.css). O pai precisa de
 * `relative` e de um border-radius. `delay` desencontra os cards para não girarem todos juntos.
 */
export function GlowBorder({ delay = 0, duration = 7 }: { delay?: number; duration?: number }) {
  const style = { "--glow-delay": `${-delay}s`, "--glow-duration": `${duration}s` } as CSSProperties;
  return (
    <span aria-hidden className="glow-ring" style={style}>
      <span />
    </span>
  );
}
