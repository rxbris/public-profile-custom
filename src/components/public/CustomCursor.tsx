"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

/** Tamanho máximo do cursor na tela (px); a imagem mantém a proporção dentro disso. */
export const CURSOR_DISPLAY_PX = 32;

/** GIF e WebP podem ser animados: o `cursor` do CSS mostraria só o primeiro quadro. */
function mayBeAnimated(url: string): boolean {
  return /\.(gif|webp)(?:$|[?#])/i.test(url);
}

/** Escapa ( ) ' " \ para a URL não fechar o `url("...")` antes da hora. */
function cssUrl(url: string): string {
  return encodeURI(url).replace(/[()'"\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

type Mode = "off" | "native" | "follow";

/**
 * Cursor personalizado do perfil, sempre com até 32×32 px e clicando na ponta (canto superior esquerdo).
 *
 *  - Imagem estática de até 32 px (o painel já reduz PNGs no envio): vira o cursor nativo do sistema,
 *    via CSS — sem nenhum atraso.
 *  - GIF/WebP (podem ser animados) ou imagem antiga maior que 32 px: o cursor do sistema fica oculto
 *    e uma <img> limitada a 32 px segue o mouse. O CSS não anima GIF e, com imagens grandes, clicava
 *    longe do desenho (os ícones das redes pareciam "não clicáveis").
 *
 * A <img> tem `pointer-events: none` (nunca recebe cliques). Só liga com mouse; em toque não há cursor.
 * Sem `scopeRef`, vale para a página inteira; com ele, só dentro daquele elemento.
 */
export function CustomCursor({ url, scopeRef }: { url: string; scopeRef?: RefObject<HTMLElement | null> }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [mode, setMode] = useState<Mode>("off");

  // Decide o modo: só com mouse; estática pequena = nativo; o resto = imagem que segue o mouse.
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    let cancelled = false;
    const decide = () => {
      if (!mq.matches) return setMode("off");
      if (mayBeAnimated(url)) return setMode("follow");
      const probe = new Image();
      probe.onload = () => {
        if (cancelled) return;
        const small = probe.naturalWidth <= CURSOR_DISPLAY_PX && probe.naturalHeight <= CURSOR_DISPLAY_PX;
        setMode(small ? "native" : "follow");
      };
      probe.onerror = () => !cancelled && setMode("off");
      probe.src = url;
    };
    decide();
    mq.addEventListener("change", decide);
    return () => {
      cancelled = true;
      mq.removeEventListener("change", decide);
    };
  }, [url]);

  useEffect(() => {
    const scope = scopeRef ? scopeRef.current : document.documentElement;
    if (mode === "off" || !scope) return;

    scope.classList.add("custom-cursor");
    if (mode === "native") {
      scope.style.setProperty("--custom-cursor", `url("${cssUrl(url)}") 0 0, auto`);
      return () => {
        scope.classList.remove("custom-cursor");
        scope.style.removeProperty("--custom-cursor");
      };
    }

    const img = imgRef.current;
    if (!img) return;
    let raf = 0;
    let latestX = 0;
    let latestY = 0;
    let dirty = false;
    const flush = () => {
      raf = 0;
      if (!dirty) return;
      dirty = false;
      img.style.transform = `translate3d(${latestX}px, ${latestY}px, 0)`;
      if (img.style.opacity !== "1") img.style.opacity = "1";
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      latestX = e.clientX;
      latestY = e.clientY;
      dirty = true;
      if (!raf) raf = requestAnimationFrame(flush);
    };
    const hide = () => {
      dirty = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      img.style.opacity = "0";
    };
    // pointerrawupdate (Chrome/Edge) captura a posição mais recente, aplicada 1x por quadro via rAF.
    const moveEvent = "onpointerrawupdate" in window ? "pointerrawupdate" : "pointermove";
    scope.addEventListener(moveEvent, move as EventListener, { passive: true });
    scope.addEventListener("pointerleave", hide);
    // Página inteira: o mouse saindo da janela não dispara pointerleave em todo navegador.
    document.addEventListener("mouseleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      scope.classList.remove("custom-cursor");
      scope.removeEventListener(moveEvent, move as EventListener);
      scope.removeEventListener("pointerleave", hide);
      document.removeEventListener("mouseleave", hide);
      window.removeEventListener("blur", hide);
    };
  }, [mode, url, scopeRef]);

  if (mode !== "follow") return null;

  // Portal no <body>: um ancestral com transform/backdrop-filter prenderia o `fixed` dentro dele.
  return createPortal(
    // eslint-disable-next-line @next/next/no-img-element -- imagem do usuário (GIF animado incluso), fora do next/image
    <img
      ref={imgRef}
      src={url}
      alt=""
      aria-hidden
      draggable={false}
      className="pointer-events-none fixed top-0 left-0 z-[2147483647] h-auto w-auto opacity-0 select-none"
      style={{ maxWidth: CURSOR_DISPLAY_PX, maxHeight: CURSOR_DISPLAY_PX, willChange: "transform" }}
    />,
    document.body,
  );
}
