"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { TABLET_QUERY } from "@/lib/devices";

/**
 * O perfil vem com duas montagens no HTML: a do tablet e a do computador/celular. O CSS já mostra só a
 * certa (sem piscar, mesmo antes do JavaScript); isto desmonta a outra logo depois de carregar, para
 * não ficar com player, Discord e mural em dobro. Se o aparelho mudar (janela redimensionada), troca.
 */
const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(TABLET_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

export function DeviceOnly({ tablet, children }: { tablet: boolean; children: ReactNode }) {
  // null no servidor e na hidratação: as duas montagens ficam (o HTML precisa bater).
  const isTablet = useSyncExternalStore(subscribe, () => window.matchMedia(TABLET_QUERY).matches, () => null);
  return isTablet === null || isTablet === tablet ? children : null;
}
