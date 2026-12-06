"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Reorder, useDragControls } from "framer-motion";
import { Eye, EyeOff, GripVertical, Pencil, Trash2 } from "lucide-react";
import { saveSocialLinks } from "@/actions/admin";
import { PICKER_PLATFORMS, PLATFORM_LABELS, SocialIcon, brandLogoSrc } from "@/components/icons/SocialIcons";
import { cn } from "@/lib/utils";
import type { AdminSocialLink } from "@/types";
import { SaveBar } from "./CardAppearance";
import { cardClass, inputBase, inputErr, inputOk, panelClass, type Notice } from "./ui";
import { SectionHeading } from "./SectionHeading";

/** Item da lista: links salvos (id) e novos (id null até salvar). `key` estável para o React e o arraste. */
type Item = { key: string; id: string | null; platform: string; label: string; url: string; isActive: boolean };

const MAX_LINKS = 20;

const fromServer = (l: AdminSocialLink): Item => ({
  key: l.id,
  id: l.id,
  platform: l.platform,
  label: l.label ?? "",
  url: l.url,
  isActive: l.isActive,
});

/** Aceita "youtube.com/@fulano" e completa com https://. */
function normalizeUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return v;
  if (/^http:\/\//i.test(v)) return v.replace(/^http:/i, "https:");
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
}

const platformName = (p: string) => PLATFORM_LABELS[p] ?? "Link";

/** Mesma lista (ordem, links, rótulos e visibilidade)? Rótulo com espaços sobrando conta como igual. */
const sameList = (a: Item[], b: Item[]) =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i];
    return x.id === y.id && x.platform === y.platform && x.label.trim() === y.label.trim() && x.url.trim() === y.url.trim() && x.isActive === y.isActive;
  });

/** Logo colorida da rede (ou o ícone monocromático, se não houver arquivo). */
function BrandLogo({ platform, className }: { platform: string; className: string }) {
  const src = brandLogoSrc(platform);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- SVG estático de /public
    <img src={src} alt="" className={cn("object-contain", className)} draggable={false} />
  ) : (
    <SocialIcon name={platform} className="text-lg text-white" />
  );
}

/**
 * Aba Redes. Tudo aqui é rascunho: adicionar, editar, ocultar, excluir e arrastar só mudam a lista na
 * tela, e a barra flutuante "modificações não salvas" grava tudo de uma vez (ou desfaz).
 */
export default function SocialLinksEditor({ links: serverLinks }: { links: AdminSocialLink[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Lista devolvida pelo último "Salvar", até o servidor mandar a versão nova (router.refresh).
  const [afterSave, setAfterSave] = useState<{ source: AdminSocialLink[]; list: AdminSocialLink[] } | null>(null);
  const saved = afterSave && afterSave.source === serverLinks ? afterSave.list : serverLinks;
  const savedItems = saved.map(fromServer);
  // null = nada editado (mostra o salvo). Atualizações do servidor nunca apagam um rascunho.
  const [draft, setDraft] = useState<Item[] | null>(null);
  const items = draft ?? savedItems;
  const dirty = draft !== null && !sameList(draft, savedItems);
  const [notice, setNotice] = useState<Notice>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const draftSeq = useRef(0);

  // A mensagem "salvo" some sozinha; sair da página com edições pendentes pede confirmação.
  useEffect(() => {
    if (notice?.kind !== "ok") return;
    const t = setTimeout(() => setNotice(null), 2200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const edit = (fn: (list: Item[]) => Item[]) => {
    setDraft((d) => fn(d ?? savedItems));
    if (notice) setNotice(null);
  };
  const patch = (key: string, data: Partial<Item>) => {
    edit((list) => list.map((it) => (it.key === key ? { ...it, ...data } : it)));
    if (errors[key]) {
      setErrors((e) => {
        const next = { ...e };
        delete next[key];
        return next;
      });
    }
  };

  const counts: Record<string, number> = {};
  for (const it of items) counts[it.platform] = (counts[it.platform] ?? 0) + 1;
  const visible = items.filter((i) => i.isActive).length;
  const full = items.length >= MAX_LINKS;

  /** Clicou num ícone do seletor: cria um retângulo novo, já com o campo de link em foco. */
  const addDraft = (platform: string) => {
    if (full) {
      setNotice({ kind: "error", text: `Limite de ${MAX_LINKS} redes atingido.` });
      return;
    }
    const key = `draft-${++draftSeq.current}`;
    edit((list) => [...list, { key, id: null, platform, label: "", url: "", isActive: true }]);
    setFocusKey(key);
  };

  const remove = (item: Item) => edit((list) => list.filter((i) => i.key !== item.key));

  const discard = () => {
    setDraft(null);
    setErrors({});
    setNotice(null);
  };

  const save = () => {
    const list = items.map((it) => ({ ...it, url: normalizeUrl(it.url), label: it.label.trim() }));
    const missing = Object.fromEntries(list.filter((it) => !it.url).map((it) => [it.key, "Cole o link desta rede."]));
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      setNotice({ kind: "error", text: "Há rede sem link: cole o link ou exclua-a." });
      return;
    }
    setNotice(null);
    startTransition(async () => {
      const res = await saveSocialLinks(
        list.map(({ id, platform, label, url, isActive }) => ({ id, platform, label, url, isActive })),
      );
      if (!res.ok) {
        // Erros por linha chegam como "<posição>.url" / "<posição>.label".
        const rows: Record<string, string> = {};
        for (const [path, messages] of Object.entries(res.fieldErrors ?? {})) {
          const item = list[Number(path.split(".")[0])];
          if (item && messages[0]) rows[item.key] ??= messages[0];
        }
        setErrors(rows);
        setNotice({ kind: "error", text: res.error });
        return;
      }
      setAfterSave({ source: serverLinks, list: res.data ?? [] });
      setDraft(null);
      setErrors({});
      setNotice({ kind: "ok", text: res.message ?? "Redes salvas." });
      router.refresh();
    });
  };

  const barState = pending ? "saving" : notice?.kind === "error" ? "error" : dirty ? "dirty" : (notice?.kind ?? null);

  return (
    <section id="redes" aria-labelledby="redes-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="03 · Redes"
        id="redes-titulo"
        title="Redes sociais"
        text="Escolha uma rede, cole o link e arraste para definir a ordem no seu card."
        aside={
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-neutral-300">
            {visible} de {items.length} visíveis
          </span>
        }
      />

      {/* Bloco principal: todas as redes disponíveis */}
      <div className={cn(cardClass, "p-4 sm:p-5")}>
        <p className="mb-4 text-sm font-semibold text-white">Adicionar rede</p>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] sm:gap-3">
          {PICKER_PLATFORMS.map((p) => {
            const name = platformName(p);
            return (
              <li key={p}>
                <button
                  type="button"
                  onClick={() => addDraft(p)}
                  disabled={full}
                  aria-label={`Adicionar ${name}`}
                  className="group relative flex aspect-square w-full items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] transition hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.08] focus-visible:border-white/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <BrandLogo platform={p} className="size-[46%]" />
                  {/* Nome da rede acima do quadrado ao passar o mouse / focar */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 translate-y-1 rounded-lg border border-white/10 bg-neutral-950/95 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow-lg shadow-black/50 transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
                  >
                    {name}
                  </span>
                  {counts[p] ? (
                    <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-amber-300 text-[10px] font-bold text-neutral-950 tabular-nums">
                      {counts[p]}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Bloco das redes adicionadas: um retângulo por rede, arrastável */}
      <div className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-white">Suas redes</p>
        </div>

        {items.length === 0 ? (
          <p className={`${cardClass} border-dashed px-4 py-10 text-center text-sm text-neutral-500`}>
            Nenhuma rede ainda. Clique em um ícone acima para adicionar.
          </p>
        ) : (
          <>
            <Reorder.Group
              axis="y"
              values={items}
              onReorder={(next: Item[]) => edit(() => next)}
              as="ol"
              className="space-y-3"
            >
              {items.map((item, i) => (
                <LinkRow
                  key={item.key}
                  item={item}
                  position={i + 1}
                  autoFocus={focusKey === item.key}
                  error={errors[item.key] ?? null}
                  onChange={(data) => patch(item.key, data)}
                  onRemove={() => remove(item)}
                />
              ))}
            </Reorder.Group>
            <p className="mt-3 text-[11px] text-neutral-500">
              Arraste pelo <GripVertical className="inline size-3 align-[-2px]" aria-hidden /> para mudar a posição no card.
            </p>
          </>
        )}
      </div>

      <SaveBar section="redes" state={barState} message={notice?.text} onSave={save} onDiscard={discard} />
    </section>
  );
}

function LinkRow({
  item,
  position,
  autoFocus,
  error,
  onChange,
  onRemove,
}: {
  item: Item;
  position: number;
  autoFocus: boolean;
  error: string | null;
  onChange: (data: Partial<Item>) => void;
  onRemove: () => void;
}) {
  const controls = useDragControls();
  const [editingLabel, setEditingLabel] = useState(false);
  // Valor ao abrir o campo: Esc volta a ele.
  const [before, setBefore] = useState({ url: item.url, label: item.label });

  const name = platformName(item.platform);
  const isDraft = !item.id;

  /** Enter fecha o campo; Esc desfaz o que foi digitado nele. */
  const keys = (field: "url" | "label") => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      onChange({ [field]: before[field] });
      e.currentTarget.blur();
    }
  };

  return (
    <Reorder.Item
      value={item}
      as="li"
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.015, boxShadow: "0 20px 40px -12px rgba(0,0,0,0.6)" }}
      className={cn(
        cardClass,
        "relative bg-neutral-950/60 p-3 transition-[border-color,opacity] hover:border-white/20 sm:p-4",
        !item.isActive && "opacity-60",
      )}
    >
      {/* Linha de cima: alça de arraste, rede, rótulo e ações */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          aria-label={`Arrastar ${name} (posição ${position})`}
          onPointerDown={(e) => controls.start(e)}
          className="-ml-1 flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-neutral-500 transition hover:bg-white/5 hover:text-neutral-200 active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05]">
          <BrandLogo platform={item.platform} className="size-[55%]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">
            {item.label || name}
            <span className="ml-2 font-mono text-[10px] text-neutral-500 tabular-nums">#{position}</span>
          </p>
          <p className="truncate text-[11px] text-neutral-500">
            {isDraft && !item.url
              ? "Nova — cole o link abaixo"
              : item.isActive
                ? item.label
                  ? `${name} · visível`
                  : "Visível no perfil"
                : "Oculto no perfil"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <RowButton
            label={editingLabel ? "Fechar rótulo" : "Editar rótulo"}
            onClick={() => setEditingLabel((v) => !v)}
            active={editingLabel}
          >
            <Pencil className="size-3.5" />
          </RowButton>
          <RowButton
            label={item.isActive ? "Ocultar no perfil" : "Mostrar no perfil"}
            onClick={() => onChange({ isActive: !item.isActive })}
          >
            {item.isActive ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
          </RowButton>
          <RowButton label="Excluir" onClick={onRemove} danger>
            <Trash2 className="size-3.5" />
          </RowButton>
        </div>
      </div>

      {/* Rótulo (aberto pelo lápis) */}
      {editingLabel && (
        <input
          value={item.label}
          onChange={(e) => onChange({ label: e.target.value })}
          onFocus={() => setBefore((b) => ({ ...b, label: item.label }))}
          onBlur={() => setEditingLabel(false)}
          onKeyDown={keys("label")}
          maxLength={40}
          autoFocus
          placeholder={`Rótulo (ex.: ${name} pessoal)`}
          aria-label={`Rótulo de ${name}`}
          className={cn(inputBase, inputOk, "mt-3 py-2")}
        />
      )}

      {/* Campo do link */}
      <div className="relative mt-3">
        <input
          value={item.url}
          onChange={(e) => onChange({ url: e.target.value })}
          onFocus={() => setBefore((b) => ({ ...b, url: item.url }))}
          onBlur={() => {
            const next = normalizeUrl(item.url);
            if (next !== item.url) onChange({ url: next });
          }}
          onKeyDown={keys("url")}
          autoFocus={autoFocus}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={`Link do seu ${name} (https://…)`}
          aria-label={`Link de ${name}`}
          aria-invalid={!!error}
          className={cn(inputBase, error ? inputErr : inputOk)}
        />
      </div>
      {error && <p className="mt-1.5 text-xs text-red-300">{error}</p>}
    </Reorder.Item>
  );
}

function RowButton({
  label,
  onClick,
  danger,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "flex size-8 items-center justify-center rounded-full transition",
        danger ? "text-red-300 hover:bg-red-500/10" : "text-neutral-300 hover:bg-white/10 hover:text-white",
        active && "bg-white/10 text-white",
      )}
    >
      {children}
    </button>
  );
}
