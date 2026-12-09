"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  Columns2,
  Columns3,
  EyeOff,
  FlaskConical,
  Monitor,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Smartphone,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import { CommentsIcon, GamesIcon, PlayerIcon, StatsIcon } from "@/components/icons/WidgetIcons";
import { saveProfileLayout } from "@/actions/premium";
import {
  CARD_PART_LABELS,
  DEFAULT_LAYOUT,
  SLOT_LABELS,
  SLOT_LIMITS,
  SLOTS_BY_COLUMNS,
  WIDGET_LABELS,
  canPlace,
  hiddenWidgets,
  mobileHidden,
  mobileOrder,
  placeMobile,
  placeOf,
  placePart,
  placeWidget,
  placeTablet,
  serializeLayout,
  setColumns,
  tabletColumns,
  tabletHidden,
  type CardPart,
  type Columns,
  type Place,
  type ProfileLayout,
  type Slot,
  type TabletColumn,
  type WidgetId,
} from "@/lib/profile-layout";
import { cn } from "@/lib/utils";
import { SectionHeading } from "./SectionHeading";
import { SaveBar, useSaveBarEffects } from "./CardAppearance";
import { cardClass, panelClass, secondaryButton, type Notice } from "./ui";

/**
 * Aba Layout (Premium, beta): uma miniatura do perfil montada como quebra-cabeça, com um layout para
 * cada aparelho: computador (3 ou 2 colunas de blocos), tablet (2 colunas) e celular (1 coluna).
 * Tablet e celular têm prévia em pé e deitado (o layout é o mesmo; muda o formato da tela).
 * Cada peça (card do perfil, player, informações de jogo, jogos favoritos, mural) é arrastada inteira
 * para qualquer bloco, até o limite de cada um. A miniatura muda enquanto arrasta. Abaixo, as opções do
 * card (avatar e ordem das partes).
 * Teclado: setas para cima/baixo reordenam; setas para os lados levam a peça ao próximo bloco livre.
 */

type DragItem = { kind: "widget"; id: WidgetId } | { kind: "part"; id: CardPart };
/**
 * Lugar de soltar: um bloco do computador, uma coluna do tablet ("left"/"right"), a coluna do celular
 * ou "oculto" (do aparelho em edição).
 */
type DropPlace = Place | "phone";
type Device = "desktop" | "tablet" | "phone";
type Orientation = "portrait" | "landscape";
const TABLET_PLACES: (TabletColumn | "hidden")[] = ["left", "right", "hidden"];
const TABLET_LABELS: Record<TabletColumn, string> = { left: "Coluna da esquerda", right: "Coluna da direita" };
type DragState = { item: DragItem; x: number; y: number; dx: number; dy: number; width: number };

const same = (a: ProfileLayout, b: ProfileLayout) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (item: DragItem) => `${item.kind}:${item.id}`;
const PLACE_LABELS: Record<Place, string> = { ...SLOT_LABELS, hidden: "Removidos do perfil" };

/** Posição de inserção numa lista vertical: antes do primeiro item cujo meio fica abaixo do ponteiro. */
function indexAt(container: Element, x: number, y: number, skip: string, horizontal = false): number {
  const items = [...container.querySelectorAll<HTMLElement>("[data-drag-key]")].filter((el) => el.dataset.dragKey !== skip);
  const i = items.findIndex((el) => {
    const r = el.getBoundingClientRect();
    return horizontal ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2) : y < r.top + r.height / 2;
  });
  return i === -1 ? items.length : i;
}

function inside(el: Element, x: number, y: number, pad = 10): boolean {
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

export default function LayoutEditor({ initial }: { initial: ProfileLayout }) {
  const [layout, setLayout] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, startSaving] = useTransition();
  const [drag, setDrag] = useState<DragState | null>(null);
  /** Bloco sob o ponteiro durante o arrasto (para destacar). */
  const [over, setOver] = useState<DropPlace | null>(null);
  /** Qual layout está sendo editado: computador, tablet ou celular. */
  const [device, setDevice] = useState<Device>("desktop");
  /** Prévia do tablet e do celular em pé ou deitado (só muda o formato da tela). */
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const canvasRef = useRef<HTMLDivElement>(null);
  // Mover pelo teclado recria a peça em outro bloco: o foco volta para ela depois de redesenhar.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    canvasRef.current?.querySelector<HTMLElement>(`[data-drag-key="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [layout]);

  const update = (next: ProfileLayout) => {
    setLayout(next);
    setNotice(null);
  };

  // Onde o ponteiro está, para o item arrastado: aplica na hora (prévia ao vivo).
  const dropAt = (item: DragItem, x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const skip = keyOf(item);
    // Lê a posição no DOM agora e aplica sobre o estado mais recente (sem repetir se nada mudou).
    const apply = (fn: (current: ProfileLayout) => ProfileLayout) =>
      setLayout((current) => {
        const next = fn(current);
        return same(next, current) ? current : next;
      });
    if (item.kind === "part") {
      const card = canvas.querySelector("[data-card-parts]");
      if (card && inside(card, x, y, 40)) {
        const index = indexAt(card, x, y, skip);
        apply((current) => placePart(current, item.id, index));
      }
      return;
    }
    for (const zoneEl of canvas.querySelectorAll<HTMLElement>("[data-drop-zone]")) {
      if (!inside(zoneEl, x, y)) continue;
      const place = zoneEl.dataset.dropZone as DropPlace;
      setOver(place);
      const index = indexAt(zoneEl, x, y, skip, place === "hidden");
      if (device === "phone") apply((current) => placeMobile(current, item.id, place === "hidden" ? "hidden" : "phone", index));
      else if (device === "tablet") {
        if (place === "left" || place === "right" || place === "hidden") apply((current) => placeTablet(current, item.id, place, index));
      } else if (place !== "phone") apply((current) => placeWidget(current, item.id, place, index));
      return;
    }
    setOver(null);
  };

  const startDrag = (item: DragItem) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    setNotice(null);
    setDrag({ item, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, width: r.width });
  };

  // Enquanto arrasta: acompanha o ponteiro na janela toda (funciona com mouse e toque).
  useEffect(() => {
    if (!drag) return;
    const item = drag.item;
    const move = (e: PointerEvent) => {
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
      dropAt(item, e.clientX, e.clientY);
    };
    const end = () => {
      setDrag(null);
      setOver(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reinicia ao começar outro arrasto
  }, [drag && keyOf(drag.item)]);

  const places: Place[] = [...SLOTS_BY_COLUMNS[layout.columns], "hidden"];
  const listOf = (place: Place) => (place === "hidden" ? hiddenWidgets(layout) : layout.slots[place]);

  // Teclado: mesmo resultado do arrastar, sem mouse.
  const onWidgetKey = (widget: WidgetId) => (e: KeyboardEvent) => {
    refocus.current = keyOf({ kind: "widget", id: widget });
    if (device === "phone") {
      const order = mobileOrder(layout);
      const i = order.indexOf(widget);
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && i >= 0) {
        e.preventDefault();
        update(placeMobile(layout, widget, "phone", Math.max(0, i + (e.key === "ArrowUp" ? -1 : 1))));
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        update(placeMobile(layout, widget, i >= 0 ? "hidden" : "phone", Number.MAX_SAFE_INTEGER));
      }
      return;
    }
    if (device === "tablet") {
      const cols = tabletColumns(layout);
      const col = TABLET_PLACES.find((p) => p !== "hidden" && cols[p].includes(widget)) ?? "hidden";
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && col !== "hidden") {
        e.preventDefault();
        const i = cols[col].indexOf(widget);
        update(placeTablet(layout, widget, col, Math.max(0, i + (e.key === "ArrowUp" ? -1 : 1))));
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const n = TABLET_PLACES.length;
        let j = TABLET_PLACES.indexOf(col);
        // O card nunca vai para "oculto": pula para a coluna seguinte.
        do j = (j + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
        while (widget === "profile" && TABLET_PLACES[j] === "hidden");
        update(placeTablet(layout, widget, TABLET_PLACES[j], Number.MAX_SAFE_INTEGER));
      }
      return;
    }
    const place = placeOf(layout, widget);
    const i = listOf(place).indexOf(widget);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (place === "hidden") return;
      e.preventDefault();
      update(placeWidget(layout, widget, place, Math.max(0, i + (e.key === "ArrowUp" ? -1 : 1))));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : places.length - 1;
      // Próximo lugar com espaço (pula blocos cheios).
      let j = places.indexOf(place);
      for (let n = 1; n < places.length; n++) {
        j = (j + step) % places.length;
        if (canPlace(layout, widget, places[j])) {
          update(placeWidget(layout, widget, places[j], Number.MAX_SAFE_INTEGER));
          return;
        }
      }
    }
  };
  const onPartKey = (part: CardPart) => (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    refocus.current = keyOf({ kind: "part", id: part });
    const i = layout.card.indexOf(part);
    update(placePart(layout, part, Math.max(0, i + (e.key === "ArrowUp" ? -1 : 1))));
  };

  // Qualquer mudança (inclusive "Padrão") sobe a barra flutuante de salvar, como nas outras abas.
  const dirty = !same(layout, saved);
  useSaveBarEffects(dirty, notice, setNotice);

  const save = () =>
    startSaving(async () => {
      // Envia o formato do banco (com a lista de removidas): sem ela, o servidor acharia que a peça
      // removida é nova e a devolveria ao bloco padrão.
      const res = await saveProfileLayout(serializeLayout(layout));
      if (res.ok && res.data) {
        setLayout(res.data);
        setSaved(res.data);
      }
      setNotice(res.ok ? { kind: "ok", text: res.message ?? "Salvo." } : { kind: "error", text: res.error });
    });

  const dragged = drag?.item ?? null;
  const draggingWidget = dragged?.kind === "widget" ? dragged.id : null;
  const isDragged = (item: DragItem) => !!dragged && keyOf(dragged) === keyOf(item);

  const tabletCols = tabletColumns(layout);
  const whereOf = (widget: WidgetId) => {
    if (device === "phone") return mobileOrder(layout).includes(widget) ? "Celular" : "Ocultos só no celular";
    if (device === "tablet") {
      const col = (["left", "right"] as const).find((c) => tabletCols[c].includes(widget));
      return col ? `Tablet, ${TABLET_LABELS[col].toLowerCase()}` : "Ocultos só no tablet";
    }
    return PLACE_LABELS[placeOf(layout, widget)];
  };
  const tile = (widget: WidgetId, compact = false) => (
    <WidgetTile
      key={widget}
      widget={widget}
      layout={layout}
      compact={compact}
      where={whereOf(widget)}
      ghost={isDragged({ kind: "widget", id: widget })}
      onPointerDown={startDrag({ kind: "widget", id: widget })}
      onKeyDown={onWidgetKey(widget)}
    />
  );

  const slotBox = (slot: Slot, className?: string) => {
    const list = layout.slots[slot];
    // Durante o arrasto: o bloco aceita a peça? (cheio ou não)
    const accepts = draggingWidget ? canPlace(layout, draggingWidget, slot) : true;
    return (
      <DropZone
        place={slot}
        title={SLOT_LABELS[slot]}
        count={`${list.length}/${SLOT_LIMITS[slot]}`}
        state={!draggingWidget ? "idle" : !accepts ? "full" : over === slot ? "over" : "open"}
        className={className}
      >
        {list.map((w) => tile(w))}
      </DropZone>
    );
  };

  const ownLayout = device === "phone" ? layout.mobile !== null : layout.tablet !== null;

  return (
    <section id="layout" aria-labelledby="layout-titulo" className={`${panelClass} p-5 sm:p-10`}>
      <SectionHeading
        eyebrow="Premium · Layout"
        id="layout-titulo"
        title="Monte o seu perfil"
        text="Arraste cada peça para o bloco que quiser: qualquer peça vai em qualquer bloco, até 3 por bloco (1 no topo). A prévia já mostra como fica; salve quando gostar."
        aside={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-sky-300/10 px-3 py-1 text-xs font-medium text-sky-200">
            <FlaskConical className="size-3.5" aria-hidden /> Beta · acesso antecipado
          </span>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Segmented label="Aparelho" value={device} onChange={setDevice} options={DEVICE_OPTIONS} />
        {device === "desktop" ? (
          <Segmented label="Colunas" value={layout.columns} onChange={(c) => update(setColumns(layout, c))} options={COLUMN_OPTIONS} />
        ) : (
          <>
            <Segmented label="Prévia em pé ou deitado" value={orientation} onChange={setOrientation} options={ORIENTATION_OPTIONS} />
            <button
              type="button"
              onClick={() => update(device === "phone" ? { ...layout, mobile: null } : { ...layout, tablet: null })}
              disabled={!ownLayout}
              className="text-xs text-neutral-400 underline-offset-4 hover:text-white hover:underline disabled:pointer-events-none disabled:no-underline disabled:opacity-60"
            >
              {ownLayout ? "Voltar a seguir o computador" : "Seguindo o computador"}
            </button>
          </>
        )}
      </div>

      {/* Miniatura do perfil no aparelho escolhido */}
      <div className="overflow-x-auto pb-2">
        <div ref={canvasRef} className={cn("min-w-[640px] rounded-3xl border border-white/10 bg-black/40 p-4 sm:p-5", drag && "select-none")}>
          {device === "phone" ? (
            // Celular: uma coluna, ordem livre, sem limite. Deitado, a coluna fica no meio da tela larga.
            <DeviceFrame kind="phone" orientation={orientation}>
              <DropZone
                place="phone"
                title={orientation === "portrait" ? "Celular em pé" : "Celular deitado"}
                state={!draggingWidget ? "idle" : over === "phone" ? "over" : "open"}
                className={cn("flex-1", orientation === "landscape" && "mx-auto w-[72%]")}
              >
                {mobileOrder(layout).map((w) => tile(w))}
              </DropZone>
            </DeviceFrame>
          ) : device === "tablet" ? (
            // Tablet: duas colunas, ordem livre, sem limite (só uma com peças: ela fica no meio).
            <DeviceFrame kind="tablet" orientation={orientation}>
              <div className="grid flex-1 grid-cols-2 gap-3">
                {(["left", "right"] as const).map((col) => (
                  <DropZone
                    key={col}
                    place={col}
                    title={TABLET_LABELS[col]}
                    state={!draggingWidget ? "idle" : over === col ? "over" : "open"}
                    className="h-full"
                  >
                    {tabletCols[col].map((w) => tile(w))}
                  </DropZone>
                ))}
              </div>
            </DeviceFrame>
          ) : layout.columns === 3 ? (
            <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-3">
              {slotBox("left", "h-full")}
              <div className="flex flex-col gap-3">
                {slotBox("top")}
                {slotBox("main")}
                {slotBox("below")}
              </div>
              {slotBox("right", "h-full")}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="mx-auto w-full max-w-[60%]">{slotBox("top")}</div>
              <div className="grid grid-cols-2 gap-3">
                {slotBox("left", "h-full")}
                {slotBox("right", "h-full")}
              </div>
            </div>
          )}

          <DropZone
            place="hidden"
            title={
              device === "phone" ? "Ocultos só no celular" : device === "tablet" ? "Ocultos só no tablet" : "Removidos do perfil (somem de todos os aparelhos)"
            }
            state={!draggingWidget ? "idle" : draggingWidget === "profile" ? "full" : over === "hidden" ? "over" : "open"}
            horizontal
            className="mt-4"
          >
            {(device === "phone" ? mobileHidden(layout) : device === "tablet" ? tabletHidden(layout) : hiddenWidgets(layout)).map((w) =>
              tile(w, true),
            )}
          </DropZone>

          {device !== "desktop" && hiddenWidgets(layout).length > 0 && (
            <p className="mt-2 text-[11px] text-neutral-500">
              Removidos do perfil na aba Computador (não aparecem em nenhum aparelho):{" "}
              {hiddenWidgets(layout)
                .map((w) => WIDGET_LABELS[w])
                .join(", ")}
              .
            </p>
          )}

          {/* Opções do card do perfil */}
          <div className="mt-4 grid gap-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.03] p-4 sm:grid-cols-[auto_1fr]">
            <div>
              <p className="mb-2 text-[10px] tracking-[0.2em] text-amber-200/70 uppercase">Avatar</p>
              <Segmented
                label="Posição do avatar"
                value={layout.avatar}
                onChange={(avatar) => update({ ...layout, avatar })}
                options={AVATAR_OPTIONS}
              />
            </div>
            <div>
              <p className="mb-2 text-[10px] tracking-[0.2em] text-amber-200/70 uppercase">Ordem dentro do card</p>
              <div data-card-parts className="flex flex-col gap-2">
                {layout.card.map((part) => {
                  const item: DragItem = { kind: "part", id: part };
                  return (
                    <button
                      key={part}
                      type="button"
                      data-drag-key={keyOf(item)}
                      onPointerDown={startDrag(item)}
                      onKeyDown={onPartKey(part)}
                      aria-label={`${CARD_PART_LABELS[part]}. Arraste para cima ou para baixo (ou use as setas).`}
                      className={cn(
                        "cursor-grab touch-none rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left text-xs font-medium text-neutral-100 transition hover:border-white/25 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none active:cursor-grabbing",
                        isDragged(item) && "border-dashed border-amber-300/50 bg-amber-300/[0.06] text-transparent",
                      )}
                    >
                      {CARD_PART_LABELS[part]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5">
        <button type="button" onClick={() => update(DEFAULT_LAYOUT)} disabled={saving || same(layout, DEFAULT_LAYOUT)} className={secondaryButton}>
          <RotateCcw className="size-4" aria-hidden /> Voltar ao padrão
        </button>
      </div>
      <p className={`${cardClass} mt-4 px-4 py-3 text-xs text-neutral-400`}>
        {device === "phone"
          ? "No celular o perfil é uma coluna só, em pé ou deitado: a ordem aqui de cima para baixo é a do perfil. Enquanto você não mexer, ela segue a do computador."
          : device === "tablet"
            ? "No tablet o perfil tem 2 colunas, em pé ou deitado. Enquanto você não mexer, ele segue o computador: a esquerda continua à esquerda e a direita à direita; topo, centro e embaixo entram em cima da coluna com menos peças (no empate, a que não tem o card). Se só uma coluna tiver peças, ela fica no meio."
            : "Peça em \"Removidos\" não aparece em nenhum aparelho (computador, tablet e celular); recolocada, volta ao lugar de antes em cada um. Tablet e celular têm layout próprio nas abas acima; enquanto você não mexer neles, seguem este."}{" "}
        Peças sem conteúdo (ex.: player sem músicas) não aparecem no perfil.
      </p>

      <SaveBar
        section="layout"
        state={saving ? "saving" : notice?.kind === "error" ? "error" : dirty ? "dirty" : (notice?.kind ?? null)}
        message={notice?.text}
        onSave={save}
        onDiscard={() => update(saved)}
      />

      {/* A peça "na mão" enquanto arrasta */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[100] rounded-xl border border-amber-300/60 bg-neutral-900/95 px-3 py-2 text-xs font-medium text-white shadow-2xl shadow-black/60"
          style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.width, transform: "rotate(-1.5deg) scale(1.03)" }}
        >
          {drag.item.kind === "widget" ? <TileFace widget={drag.item.id} layout={layout} /> : CARD_PART_LABELS[drag.item.id]}
        </div>
      )}
    </section>
  );
}

type Option<T> = { value: T; label: string; icon?: LucideIcon };
const DEVICE_OPTIONS: Option<Device>[] = [
  { value: "desktop", label: "Computador", icon: Monitor },
  { value: "tablet", label: "Tablet", icon: Tablet },
  { value: "phone", label: "Celular", icon: Smartphone },
];
const COLUMN_OPTIONS: Option<Columns>[] = [
  { value: 3, label: "3 colunas", icon: Columns3 },
  { value: 2, label: "2 colunas", icon: Columns2 },
];
const ORIENTATION_OPTIONS: Option<Orientation>[] = [
  { value: "portrait", label: "Em pé", icon: RectangleVertical },
  { value: "landscape", label: "Deitado", icon: RectangleHorizontal },
];
const AVATAR_OPTIONS: Option<ProfileLayout["avatar"]>[] = [
  { value: "top", label: "Em cima do card" },
  { value: "side", label: "Ao lado do nome" },
];

/** Grupo de botões em que só um fica marcado (aparelho, colunas, posição, avatar). */
function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl border border-white/10 bg-black/30 p-1">
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition",
            value === v ? "bg-white/15 text-white" : "text-neutral-400 hover:text-white",
          )}
        >
          {Icon && <Icon className="size-4" aria-hidden />}
          {text}
        </button>
      ))}
    </div>
  );
}

/** Moldura do tablet ou do celular, em pé ou deitado (as proporções aproximadas da tela). */
function DeviceFrame({ kind, orientation, children }: { kind: "tablet" | "phone"; orientation: Orientation; children: ReactNode }) {
  const portrait = orientation === "portrait";
  return (
    <div
      className={cn(
        "mx-auto flex border-neutral-700 bg-black/50 shadow-xl transition-all",
        kind === "phone" ? "rounded-[2rem] border-4 p-3" : "rounded-[1.6rem] border-[10px] p-4",
        kind === "phone" && (portrait ? "min-h-[440px] w-[300px] flex-col" : "min-h-[260px] w-[560px] flex-row"),
        kind === "tablet" && (portrait ? "min-h-[600px] w-[440px] flex-col" : "min-h-[420px] w-[600px] flex-row"),
      )}
    >
      {/* Alto-falante/câmera: em cima em pé, à esquerda deitado */}
      <div
        className={cn("shrink-0 self-center rounded-full bg-neutral-700", portrait ? "mb-3 h-1.5 w-16" : "mr-3 h-16 w-1.5")}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function DropZone({
  place,
  title,
  count,
  state,
  horizontal = false,
  className,
  children,
}: {
  place: DropPlace;
  title: string;
  count?: string;
  /** idle: sem arrasto; open: aceita; over: ponteiro em cima; full: não aceita (cheio). */
  state: "idle" | "open" | "over" | "full";
  horizontal?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const empty = Array.isArray(children) && children.length === 0;
  return (
    <div className={cn("flex flex-col", className)}>
      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] tracking-[0.2em] text-neutral-500 uppercase">
        {place === "hidden" && <EyeOff className="size-3" aria-hidden />}
        {title}
        {count && <span className={cn("ml-auto tracking-normal", state === "full" ? "text-red-300/80" : "text-neutral-600")}>{count}</span>}
      </p>
      <div
        data-drop-zone={place}
        className={cn(
          "flex-1 rounded-2xl border border-dashed p-2 transition",
          horizontal ? "flex min-h-14 flex-wrap gap-2" : "flex min-h-24 flex-col gap-2",
          state === "idle" && "border-white/10",
          state === "open" && "border-amber-300/35 bg-amber-300/[0.03]",
          state === "over" && "border-amber-300/80 bg-amber-300/[0.08]",
          state === "full" && "border-red-400/30 bg-red-400/[0.03] opacity-60",
        )}
      >
        {children}
        {empty && (
          <p className="flex min-h-10 flex-1 items-center justify-center text-[11px] text-neutral-600">
            {state === "full" ? "Não cabe aqui" : "Solte aqui"}
          </p>
        )}
      </div>
    </div>
  );
}

const WIDGET_ICONS = { player: PlayerIcon, stats: StatsIcon, games: GamesIcon, comments: CommentsIcon } as const;

/** O desenho de cada peça: um resumo visual do elemento do perfil (não um ícone de alça). */
function TileFace({ widget, layout, compact = false }: { widget: WidgetId; layout: ProfileLayout; compact?: boolean }) {
  if (widget === "profile") {
    const side = layout.avatar === "side";
    return (
      <div className={cn("flex items-center gap-2", !side && !compact && "flex-col")}>
        <span className="size-6 shrink-0 rounded-full border border-amber-200/70 bg-gradient-to-br from-neutral-400 to-neutral-700" />
        <div className={cn("flex min-w-0 flex-col gap-1", !side && !compact && "items-center")}>
          <span className="truncate text-xs font-semibold text-white">{WIDGET_LABELS.profile}</span>
          {!compact && (
            <>
              <span className="h-1.5 w-16 rounded-full bg-white/20" />
              <span className="h-4 w-24 rounded-md bg-white/10" />
              <span className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="size-2 rounded-sm bg-white/30" />
                ))}
              </span>
            </>
          )}
        </div>
      </div>
    );
  }
  const Icon = WIDGET_ICONS[widget];
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-white/[0.08]">
          <Icon className="size-3.5 text-amber-300" aria-hidden />
        </span>
        <span className="truncate text-xs font-semibold text-white">{WIDGET_LABELS[widget]}</span>
      </span>
      {!compact && widget === "player" && <span className="h-1 w-full rounded-full bg-white/15" />}
      {!compact && widget === "games" && (
        <span className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-4 flex-1 rounded bg-white/10" />
          ))}
        </span>
      )}
      {!compact && widget === "comments" && <span className="h-3 w-3/4 rounded-md bg-white/10" />}
      {!compact && widget === "stats" && <span className="h-3 w-1/2 rounded-md bg-white/10" />}
    </div>
  );
}

function WidgetTile({
  widget,
  layout,
  compact,
  where,
  ghost,
  onPointerDown,
  onKeyDown,
}: {
  widget: WidgetId;
  layout: ProfileLayout;
  /** Na faixa de ocultos: só o nome, lado a lado. */
  compact: boolean;
  /** Onde a peça está (para leitores de tela). */
  where: string;
  ghost: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  return (
    <button
      type="button"
      data-drag-key={`widget:${widget}`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      aria-label={`${WIDGET_LABELS[widget]}, em ${where}. Arraste para outro bloco. Setas: cima e baixo reordenam, lados levam ao próximo bloco.`}
      title="Arraste para outro bloco"
      className={cn(
        "cursor-grab touch-none rounded-xl border px-3 py-2.5 text-left transition hover:border-white/30 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none active:cursor-grabbing",
        // Dentro de um bloco, as peças dividem a altura dele por igual (sem vão embaixo), com o conteúdo no meio.
        compact ? "w-auto" : "flex w-full flex-1 flex-col justify-center",
        widget === "profile" ? "border-amber-300/30 bg-amber-300/[0.07]" : "border-white/10 bg-neutral-800/80",
        ghost && "border-dashed border-amber-300/50 bg-amber-300/[0.06] [&_*]:opacity-0",
      )}
    >
      <TileFace widget={widget} layout={layout} compact={compact} />
    </button>
  );
}
