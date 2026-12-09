/**
 * Arrumação do perfil público (recurso Premium, em beta). Só regras: compartilhado por servidor,
 * cliente e testes.
 *
 * O perfil é um quebra-cabeça de blocos. Cada "widget" (o card do perfil, o player, as informações de
 * jogo, os jogos favoritos e o mural) vai para qualquer bloco, sem restrição de qual para onde; só
 * existe um limite de quantos cabem em cada bloco. Em telas largas há dois modos:
 *
 *   3 colunas                       2 colunas
 *   ┌──────┬────────┬──────┐       ┌───────────────┐
 *   │      │  topo  │      │       │     topo      │
 *   │ esq. ├────────┤ dir. │       ├───────┬───────┤
 *   │      │ centro │      │       │ esq.  │ dir.  │
 *   │      ├────────┤      │       │       │       │
 *   │      │ embaixo│      │       └───────┴───────┘
 *   └──────┴────────┴──────┘
 *
 * Tablet (em pé ou deitado) tem duas colunas próprias (`tablet`) ou, sem elas, segue o computador: a
 * esquerda continua à esquerda e a direita à direita; topo, centro e embaixo entram em cima da coluna
 * com menos peças (ver tabletColumns). No celular (em pé ou deitado) tudo vira uma coluna, com ordem própria (`mobile`) ou,
 * sem ela, a ordem de SLOTS_BY_COLUMNS. Qual aparelho é qual: ver src/lib/devices.ts.
 * Removido na aba do computador (fora de todos os blocos) não aparece em nenhum aparelho: tablet e
 * celular guardam a posição dela e ela volta para lá se for recolocada. Tablet e celular ainda podem
 * ocultar peças só neles. O card do perfil nunca fica oculto. Dentro dele, a ordem do nome, da atividade e dos links também
 * muda, e o avatar pode ficar em cima (padrão) ou ao lado do nome.
 */

/** Partes de dentro do card, na ordem em que aparecem. */
export const CARD_PARTS = ["identity", "activity", "links"] as const;
export type CardPart = (typeof CARD_PARTS)[number];

/** As peças do quebra-cabeça. */
export const WIDGETS = ["profile", "player", "stats", "games", "comments"] as const;
export type WidgetId = (typeof WIDGETS)[number];

/** Blocos do perfil (onde as peças encaixam). */
export const SLOTS = ["top", "main", "below", "left", "right"] as const;
export type Slot = (typeof SLOTS)[number];
/** Um bloco ou "oculto" (fora do perfil). */
export type Place = Slot | "hidden";

export type Columns = 2 | 3;

/** Quantas peças cabem em cada bloco. */
export const SLOT_LIMITS: Record<Slot, number> = { top: 1, main: 3, below: 3, left: 3, right: 3 };

/** Blocos de cada modo, já na ordem em que empilham nas telas pequenas. */
export const SLOTS_BY_COLUMNS: Record<Columns, readonly Slot[]> = {
  3: ["top", "main", "below", "left", "right"],
  2: ["top", "left", "right"],
};

/** As duas colunas do tablet. */
export const TABLET_COLUMNS = ["left", "right"] as const;
export type TabletColumn = (typeof TABLET_COLUMNS)[number];
export type TabletLayout = Record<TabletColumn, WidgetId[]>;

export type ProfileLayout = {
  columns: Columns;
  avatar: "top" | "side";
  /** Ordem das partes dentro do card. */
  card: CardPart[];
  /** Peças de cada bloco, na ordem (de cima para baixo). Blocos fora do modo atual ficam vazios. */
  slots: Record<Slot, WidgetId[]>;
  /** Ordem no celular (as que não estão aqui ficam ocultas no celular). null: segue o computador. */
  mobile: WidgetId[] | null;
  /** Colunas no tablet (as que não estão em nenhuma ficam ocultas no tablet). null: segue o computador. */
  tablet: TabletLayout | null;
};

export const CARD_PART_LABELS: Record<CardPart, string> = {
  identity: "Nome, bio e local",
  activity: "Atividade (Discord)",
  links: "Redes sociais",
};

export const WIDGET_LABELS: Record<WidgetId, string> = {
  profile: "Card do perfil",
  player: "Player de música",
  stats: "Informações de jogo",
  games: "Jogos favoritos",
  comments: "Mural de comentários",
};

export const SLOT_LABELS: Record<Slot, string> = {
  top: "Topo",
  main: "Centro",
  below: "Embaixo",
  left: "Esquerda",
  right: "Direita",
};

/** A arrumação de sempre (é o que todo perfil sem Premium usa). */
export const DEFAULT_LAYOUT: ProfileLayout = {
  columns: 3,
  avatar: "top",
  card: ["identity", "activity", "links"],
  slots: { top: [], main: ["profile"], below: ["player", "comments"], left: ["stats"], right: ["games"] },
  mobile: null,
  tablet: null,
};

/** Para onde vai uma peça sem lugar: o bloco padrão dela e, se não couber, o primeiro com espaço. */
const FALLBACK_ORDER: readonly Slot[] = ["main", "below", "left", "right", "top"];
const DEFAULT_SLOT = Object.fromEntries(
  SLOTS.flatMap((slot) => DEFAULT_LAYOUT.slots[slot].map((w) => [w, slot])),
) as Record<WidgetId, Slot>;

const emptySlots = (): Record<Slot, WidgetId[]> => ({ top: [], main: [], below: [], left: [], right: [] });

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Lê a arrumação guardada (JSON vindo do banco ou do cliente) e devolve uma válida: valores
 * desconhecidos são descartados, cada peça aparece uma única vez, nenhum bloco passa do limite e
 * blocos fora do modo atual ficam vazios. Peça sem lugar (nova, que sobrou de um bloco cheio ou de
 * um bloco que o modo não tem) vai para o lugar padrão ou o primeiro bloco com espaço. O card do
 * perfil nunca fica oculto.
 */
export function sanitizeLayout(raw: unknown): ProfileLayout {
  if (!raw || typeof raw !== "object") return structuredClone(DEFAULT_LAYOUT);
  const input = raw as {
    columns?: unknown;
    avatar?: unknown;
    card?: unknown;
    slots?: unknown;
    hidden?: unknown;
    mobile?: unknown;
    mobileHidden?: unknown;
    tablet?: unknown;
    tabletHidden?: unknown;
  };
  const columns: Columns = input.columns === 2 ? 2 : 3;
  const active = SLOTS_BY_COLUMNS[columns];

  const card: CardPart[] = [];
  for (const part of Array.isArray(input.card) ? input.card : []) {
    if (isOneOf(CARD_PARTS, part) && !card.includes(part)) card.push(part);
  }
  for (const part of CARD_PARTS) if (!card.includes(part)) card.push(part);

  const slots = emptySlots();
  const placed = new Set<WidgetId>();
  const rawSlots = (input.slots && typeof input.slots === "object" ? input.slots : {}) as Record<string, unknown>;
  for (const slot of active) {
    const list = rawSlots[slot];
    for (const w of Array.isArray(list) ? list : []) {
      if (isOneOf(WIDGETS, w) && !placed.has(w) && slots[slot].length < SLOT_LIMITS[slot]) {
        slots[slot].push(w);
        placed.add(w);
      }
    }
  }
  // Sem a lista de removidas (ex.: a arrumação crua, sem passar por serializeLayout), o que não está em
  // bloco nenhum conta como removido, em vez de voltar ao bloco padrão. Com a lista, só as citadas nela.
  const hiddenList = Array.isArray(input.hidden) ? input.hidden : input.slots ? [...WIDGETS] : [];
  for (const w of hiddenList) {
    if (isOneOf(WIDGETS, w) && w !== "profile" && !placed.has(w)) placed.add(w);
  }
  for (const w of WIDGETS) {
    if (placed.has(w)) continue;
    const target = [DEFAULT_SLOT[w], ...FALLBACK_ORDER].find((s) => active.includes(s) && slots[s].length < SLOT_LIMITS[s]);
    // Sem espaço em lugar nenhum: fica oculta (não acontece com o card: sempre há espaço para ele).
    if (target) slots[target].push(w);
  }

  // Removidas do perfil (fora de todos os blocos): não entram nas listas do celular e do tablet.
  const removed = new Set(WIDGETS.filter((w) => !SLOTS.some((s) => slots[s].includes(w))));

  // Celular: ordem guardada; peça nova (nem na ordem nem nas ocultas) entra no fim; o card sempre aparece.
  let mobile: WidgetId[] | null = null;
  if (Array.isArray(input.mobile)) {
    mobile = [];
    for (const w of input.mobile) if (isOneOf(WIDGETS, w) && !mobile.includes(w)) mobile.push(w);
    const hiddenOnPhone = new Set(Array.isArray(input.mobileHidden) ? input.mobileHidden : []);
    for (const w of WIDGETS) {
      if (!mobile.includes(w) && !removed.has(w) && (w === "profile" || !hiddenOnPhone.has(w))) mobile.push(w);
    }
  }

  // Tablet: colunas guardadas; peça nova entra no fim da coluna com menos peças; o card sempre aparece.
  let tablet: TabletLayout | null = null;
  if (input.tablet && typeof input.tablet === "object") {
    const rawTablet = input.tablet as Record<string, unknown>;
    tablet = { left: [], right: [] };
    const seen = new Set<WidgetId>();
    for (const col of TABLET_COLUMNS) {
      const list = rawTablet[col];
      for (const w of Array.isArray(list) ? list : []) {
        if (isOneOf(WIDGETS, w) && !seen.has(w)) {
          tablet[col].push(w);
          seen.add(w);
        }
      }
    }
    const hiddenOnTablet = new Set(Array.isArray(input.tabletHidden) ? input.tabletHidden : []);
    for (const w of WIDGETS) {
      if (seen.has(w) || removed.has(w) || (w !== "profile" && hiddenOnTablet.has(w))) continue;
      tablet[tablet.right.length < tablet.left.length ? "right" : "left"].push(w);
    }
  }

  return { columns, avatar: input.avatar === "side" ? "side" : "top", card, slots, mobile, tablet };
}

/** Peças removidas do perfil (as que não estão em nenhum bloco): não aparecem em nenhum aparelho. */
export function hiddenWidgets(layout: ProfileLayout): WidgetId[] {
  const shown = new Set(SLOTS.flatMap((s) => layout.slots[s]));
  return WIDGETS.filter((w) => !shown.has(w));
}

/** Formato guardado no banco: a arrumação mais as ocultas (para "oculta" não virar "padrão" ao ler). */
export function serializeLayout(layout: ProfileLayout) {
  return {
    columns: layout.columns,
    avatar: layout.avatar,
    card: layout.card,
    slots: layout.slots,
    hidden: hiddenWidgets(layout),
    mobile: layout.mobile,
    mobileHidden: layout.mobile ? mobileHidden(layout) : [],
    tablet: layout.tablet,
    tabletHidden: layout.tablet ? tabletHidden(layout) : [],
  };
}

const removedSet = (layout: ProfileLayout) => new Set(hiddenWidgets(layout));

/**
 * Põe `widget` na lista guardada `raw` na posição `index` da lista visível `visible` (as removidas do
 * perfil ficam guardadas na lista mas não aparecem, então a posição é contada só entre as visíveis).
 */
function insertAmong(raw: readonly WidgetId[], visible: readonly WidgetId[], widget: WidgetId, index: number): WidgetId[] {
  const list = raw.filter((w) => w !== widget);
  const shown = visible.filter((w) => w !== widget);
  const at = index < shown.length ? list.indexOf(shown[Math.max(0, index)]) : list.length;
  list.splice(at < 0 ? list.length : at, 0, widget);
  return list;
}

/**
 * Colunas guardadas do tablet: as próprias ou, sem elas, as do computador (esquerda à esquerda, direita
 * à direita; topo, centro e embaixo em cima da coluna com menos peças; no empate, a que não tem o card,
 * e sem card nos lados, a esquerda). `keep` diz quais peças contam ao decidir a coluna.
 */
function tabletRaw(layout: ProfileLayout, keep: (w: WidgetId) => boolean = () => true): TabletLayout {
  if (layout.tablet) return layout.tablet;
  const of = (slots: readonly Slot[]) => slots.flatMap((s) => layout.slots[s]).filter(keep);
  const left = of(["left"]);
  const right = of(["right"]);
  const center = layout.columns === 3 ? of(["top", "main", "below"]) : of(["top"]);
  // Empate: vai para a coluna sem o card, para o card não descer para o fim da tela.
  const toRight = right.length < left.length || (right.length === left.length && left.includes("profile"));
  return toRight ? { left, right: [...center, ...right] } : { left: [...center, ...left], right };
}

/**
 * Colunas do tablet como aparecem: sem as removidas do perfil. `exists` filtra também as peças que
 * não existem para o perfil (ex.: sem músicas não há player).
 */
export function tabletColumns(layout: ProfileLayout, exists: (w: WidgetId) => boolean = () => true): TabletLayout {
  const removed = removedSet(layout);
  const keep = (w: WidgetId) => exists(w) && !removed.has(w);
  const raw = tabletRaw(layout, keep);
  return { left: raw.left.filter(keep), right: raw.right.filter(keep) };
}

/** Peças ocultas só no tablet (as removidas do perfil não entram: essas somem de todos os aparelhos). */
export function tabletHidden(layout: ProfileLayout): WidgetId[] {
  const { left, right } = tabletRaw(layout);
  const removed = removedSet(layout);
  return WIDGETS.filter((w) => !left.includes(w) && !right.includes(w) && !removed.has(w));
}

/**
 * Tablet: solta uma peça numa coluna, na posição `index` (contada entre as visíveis, sem ela), ou em
 * "oculto". A partir daí o tablet tem colunas próprias. O card nunca fica oculto; peça removida do
 * perfil não se move aqui (é recolocada na aba do computador).
 */
export function placeTablet(layout: ProfileLayout, widget: WidgetId, place: TabletColumn | "hidden", index: number): ProfileLayout {
  if ((place === "hidden" && widget === "profile") || removedSet(layout).has(widget)) return layout;
  const raw = tabletRaw(layout);
  const tablet: TabletLayout = { left: raw.left.filter((w) => w !== widget), right: raw.right.filter((w) => w !== widget) };
  if (place !== "hidden") tablet[place] = insertAmong(tablet[place], tabletColumns(layout)[place], widget, index);
  return { ...layout, tablet };
}

/** Ordem guardada do celular: a própria ou, sem ela, a do computador empilhada. */
const mobileRaw = (layout: ProfileLayout): WidgetId[] =>
  layout.mobile ?? SLOTS_BY_COLUMNS[layout.columns].flatMap((s) => layout.slots[s]);

/** Ordem no celular como aparece: sem as removidas do perfil. */
export function mobileOrder(layout: ProfileLayout): WidgetId[] {
  const removed = removedSet(layout);
  return mobileRaw(layout).filter((w) => !removed.has(w));
}

/** Peças ocultas só no celular (as removidas do perfil não entram: essas somem de todos os aparelhos). */
export function mobileHidden(layout: ProfileLayout): WidgetId[] {
  const raw = mobileRaw(layout);
  const removed = removedSet(layout);
  return WIDGETS.filter((w) => !raw.includes(w) && !removed.has(w));
}

/**
 * Celular: solta uma peça na coluna, na posição `index` (contada entre as visíveis, sem ela), ou em
 * "oculto". A partir daí o celular tem ordem própria. O card nunca fica oculto; peça removida do
 * perfil não se move aqui (é recolocada na aba do computador).
 */
export function placeMobile(layout: ProfileLayout, widget: WidgetId, place: "phone" | "hidden", index: number): ProfileLayout {
  if ((place === "hidden" && widget === "profile") || removedSet(layout).has(widget)) return layout;
  const raw = mobileRaw(layout);
  const mobile = place === "phone" ? insertAmong(raw, mobileOrder(layout), widget, index) : raw.filter((w) => w !== widget);
  return { ...layout, mobile };
}

/** Onde a peça está ("hidden" se em nenhum bloco). */
export function placeOf(layout: ProfileLayout, widget: WidgetId): Place {
  return SLOTS.find((s) => layout.slots[s].includes(widget)) ?? "hidden";
}

/** A peça pode ir para esse lugar? (bloco do modo atual e com espaço; o card nunca vai para "oculto"). */
export function canPlace(layout: ProfileLayout, widget: WidgetId, place: Place): boolean {
  if (place === "hidden") return widget !== "profile";
  if (!SLOTS_BY_COLUMNS[layout.columns].includes(place)) return false;
  const list = layout.slots[place];
  return list.includes(widget) || list.length < SLOT_LIMITS[place];
}

/**
 * Solta uma peça num bloco, na posição `index` (contada sem a própria peça), ou em "oculto".
 * Se não pode ir para lá (bloco cheio, fora do modo, card para oculto), nada muda.
 * É o que o arrastar do editor faz a cada movimento (prévia ao vivo) e ao soltar.
 */
export function placeWidget(layout: ProfileLayout, widget: WidgetId, place: Place, index: number): ProfileLayout {
  if (!canPlace(layout, widget, place)) return layout;
  const slots = emptySlots();
  for (const s of SLOTS) slots[s] = layout.slots[s].filter((w) => w !== widget);
  if (place !== "hidden") slots[place].splice(Math.max(0, Math.min(index, slots[place].length)), 0, widget);
  // Recolocada no perfil: volta também ao tablet e ao celular (no lugar guardado ou, sem ele, no fim).
  let { mobile, tablet } = layout;
  if (place !== "hidden" && placeOf(layout, widget) === "hidden") {
    if (mobile && !mobile.includes(widget)) mobile = [...mobile, widget];
    if (tablet && !tablet.left.includes(widget) && !tablet.right.includes(widget)) {
      tablet = tablet.right.length < tablet.left.length ? { ...tablet, right: [...tablet.right, widget] } : { ...tablet, left: [...tablet.left, widget] };
    }
  }
  return { ...layout, slots, mobile, tablet };
}

/**
 * Troca entre 3 e 2 colunas. O que estava num bloco que o novo modo não tem (centro e embaixo, ao ir
 * para 2 colunas) vai para o primeiro bloco com espaço; o resto fica onde estava.
 */
export function setColumns(layout: ProfileLayout, columns: Columns): ProfileLayout {
  if (layout.columns === columns) return layout;
  return sanitizeLayout({ ...serializeLayout(layout), columns });
}

/** Solta uma parte do card na posição `index` (contada sem a própria parte). Só reordena o card. */
export function placePart(layout: ProfileLayout, part: CardPart, index: number): ProfileLayout {
  const card = layout.card.filter((p) => p !== part);
  card.splice(Math.max(0, Math.min(index, card.length)), 0, part);
  return { ...layout, card };
}

/** Sobe (-1) ou desce (+1) um item dentro da própria lista. Fora dos limites, nada muda. */
export function shift<T>(list: readonly T[], item: T, delta: -1 | 1): T[] {
  const i = list.indexOf(item);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
