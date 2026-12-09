"use client";

import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { History, ImageIcon, LayoutGrid, LayoutTemplate, Link2, ShieldCheck, UserRound } from "lucide-react";
import { CommentsIcon, GamesIcon, PremiumIcon } from "@/components/icons/WidgetIcons";
import { can, type Permission, type Role } from "@/lib/roles";

/**
 * Abas do painel: cada uma mostra só a sua seção. Abas com `permission` só aparecem para quem tem
 * essa permissão (o conteúdo nem é renderizado para os outros, e as ações conferem no servidor).
 * Abas com `premium` aparecem para todos, mas só funcionam com Premium (quem não tem vê uma prévia
 * com o convite para assinar). `beta` = recurso em teste, liberado antes para o Premium.
 */
export const ADMIN_SECTIONS = [
  { id: "admin", label: "Admin", icon: ShieldCheck, permission: "users.view" },
  { id: "auditoria", label: "Auditoria", icon: History, permission: "audit.view" },
  { id: "inicio", label: "Visão geral", icon: LayoutGrid },
  { id: "midia", label: "Mídia", icon: ImageIcon },
  { id: "identidade", label: "Identidade", icon: UserRound },
  { id: "redes", label: "Redes", icon: Link2 },
  { id: "jogos", label: "Jogos", icon: GamesIcon },
  { id: "comentarios", label: "Comentários", icon: CommentsIcon, premium: true },
  { id: "layout", label: "Layout", icon: LayoutTemplate, premium: true, beta: true },
  { id: "premium", label: "Premium", icon: PremiumIcon },
] as const;

export type SectionId = (typeof ADMIN_SECTIONS)[number]["id"];

/** Aba que só funciona com Premium / recurso em teste (beta). */
export function sectionFlags(id: SectionId): { premium: boolean; beta: boolean } {
  const section = ADMIN_SECTIONS.find((s) => s.id === id);
  return { premium: !!section && "premium" in section, beta: !!section && "beta" in section };
}

/** A aba aparece para este cargo? */
export function canSeeSection(id: SectionId, role: Role): boolean {
  const section = ADMIN_SECTIONS.find((s) => s.id === id);
  const permission = section && "permission" in section ? (section.permission as Permission) : null;
  return permission === null || can(role, permission);
}

const DEFAULT: SectionId = "inicio";
const EVENT = "admin-tab-change";

function readHash(): SectionId {
  const hash = window.location.hash.slice(1);
  return ADMIN_SECTIONS.some((s) => s.id === hash) ? (hash as SectionId) : DEFAULT;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

/** Aba ativa, guardada no #hash da URL (recarregar a página mantém a aba). */
export function useAdminTab(): [SectionId, (id: SectionId) => void] {
  const active = useSyncExternalStore(subscribe, readHash, () => DEFAULT);
  const select = useCallback((id: SectionId) => {
    const url = id === DEFAULT ? window.location.pathname + window.location.search : `#${id}`;
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new Event(EVENT));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }, []);
  return [active, select];
}

/** Conteúdo de uma aba: continua montado quando oculto, para não perder rascunhos ao trocar de aba. */
export function AdminTabPanel({ id, children }: { id: SectionId; children: ReactNode }) {
  const [active] = useAdminTab();
  return (
    <div id={`aba-${id}`} hidden={active !== id}>
      {children}
    </div>
  );
}
