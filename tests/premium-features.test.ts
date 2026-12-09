import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LAYOUT,
  SLOTS,
  SLOT_LIMITS,
  WIDGETS,
  canPlace,
  hiddenWidgets,
  mobileHidden,
  mobileOrder,
  placeMobile,
  placeOf,
  placePart,
  placeTablet,
  placeWidget,
  sanitizeLayout,
  serializeLayout,
  setColumns,
  shift,
  tabletColumns,
  tabletHidden,
  type ProfileLayout,
} from "@/lib/profile-layout";
import { readFileSync } from "node:fs";
import { TABLET_QUERY } from "@/lib/devices";
import {
  FREE_FAVORITE_GAMES,
  favoriteGamesLimit,
  gameUrl,
  isSgdbImageUrl,
  isSteamImageUrl,
  MAX_FAVORITE_GAMES,
  mergeGameResults,
  sanitizeFavoriteGames,
} from "@/lib/games";
import { commentBodySchema, COMMENT_MAX } from "@/lib/comments";

// Recursos Premium: layout (beta), jogos favoritos e mural de comentários.

/** Cada peça aparece uma única vez (num bloco ou nos ocultos) e nenhum bloco passa do limite. */
function assertConsistent(layout: ProfileLayout) {
  const shown = SLOTS.flatMap((s) => layout.slots[s]);
  assert.equal(new Set(shown).size, shown.length);
  assert.deepEqual([...shown, ...hiddenWidgets(layout)].sort(), [...WIDGETS].sort());
  for (const s of SLOTS) assert.ok(layout.slots[s].length <= SLOT_LIMITS[s], `${s} passou do limite`);
  assert.notEqual(placeOf(layout, "profile"), "hidden");
}

test("layout: lixo ou nada vira a arrumação padrão", () => {
  for (const raw of [null, undefined, "x", 42, [], {}]) assert.deepEqual(sanitizeLayout(raw), DEFAULT_LAYOUT);
});

test("layout: peças únicas, valores desconhecidos somem, limites respeitados", () => {
  const layout = sanitizeLayout({
    avatar: "side",
    card: ["links", "links", "bogus", "identity"],
    slots: { top: ["player", "games"], left: ["player", "nope", "comments", "stats", "games"], main: [] },
    hidden: ["profile"],
  });
  assert.equal(layout.avatar, "side");
  assert.deepEqual(layout.card, ["links", "identity", "activity"]);
  assert.deepEqual(layout.slots.top, ["player"]); // o topo só aceita 1
  assert.deepEqual(layout.slots.left, ["comments", "stats", "games"]); // até 3
  // O card não pode ficar oculto nem sumir: volta ao centro.
  assert.deepEqual(layout.slots.main, ["profile"]);
  assertConsistent(layout);
});

test("layout: oculto continua oculto depois de salvar e ler de novo", () => {
  const hidden = placeWidget(DEFAULT_LAYOUT, "stats", "hidden", 0);
  assert.equal(placeOf(hidden, "stats"), "hidden");
  const roundTrip = sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(hidden))));
  assert.deepEqual(hiddenWidgets(roundTrip), ["stats"]);
  assert.deepEqual(roundTrip, hidden);
});

test("layout: qualquer peça vai para qualquer bloco, até o limite", () => {
  // O card do perfil pode ir para a lateral, e o player para o centro.
  let layout = placeWidget(DEFAULT_LAYOUT, "profile", "left", 0);
  assert.deepEqual(layout.slots.left, ["profile", "stats"]);
  layout = placeWidget(layout, "player", "main", 0);
  assert.deepEqual(layout.slots.main, ["player"]);
  layout = placeWidget(layout, "games", "left", 99); // índice grande: vai para o fim
  assert.deepEqual(layout.slots.left, ["profile", "stats", "games"]);
  // Bloco cheio: nada muda.
  assert.equal(canPlace(layout, "comments", "left"), false);
  assert.equal(placeWidget(layout, "comments", "left", 0), layout);
  // Reordenar dentro do bloco cheio continua valendo.
  assert.deepEqual(placeWidget(layout, "games", "left", 0).slots.left, ["games", "profile", "stats"]);
  // Topo: 1 só. O card nunca vai para ocultos.
  layout = placeWidget(layout, "comments", "top", 0);
  assert.equal(canPlace(layout, "player", "top"), false);
  assert.equal(canPlace(layout, "profile", "hidden"), false);
  assertConsistent(layout);
  assert.deepEqual(shift(layout.slots.left, "stats", 1), ["profile", "games", "stats"]);
});

test("layout: 2 colunas leva o centro para as laterais e volta sem perder nada", () => {
  const two = setColumns(DEFAULT_LAYOUT, 2);
  assert.equal(two.columns, 2);
  assert.deepEqual(two.slots.main, []);
  assert.deepEqual(two.slots.below, []);
  assert.equal(canPlace(two, "player", "main"), false); // bloco que o modo não tem
  assertConsistent(two);
  const back = setColumns(two, 3);
  assert.equal(back.columns, 3);
  assertConsistent(back);
  // Guardado e lido de novo, o modo de 2 colunas se mantém.
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(two)))), two);
});

test("layout: parte do card só reordena dentro do card", () => {
  assert.deepEqual(placePart(DEFAULT_LAYOUT, "links", 0).card, ["links", "identity", "activity"]);
  assert.deepEqual(placePart(DEFAULT_LAYOUT, "identity", 5).card, ["activity", "links", "identity"]);
});

test("jogos: só capas dos CDNs da Steam", () => {
  assert.equal(isSteamImageUrl("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/x/header.jpg?t=1"), true);
  assert.equal(isSteamImageUrl("http://shared.akamai.steamstatic.com/a.jpg"), false);
  assert.equal(isSteamImageUrl("https://evil.example/steamstatic.com/a.jpg"), false);
  assert.equal(isSteamImageUrl("https://shared.akamai.steamstatic.com.evil.example/a.jpg"), false);
  assert.equal(isSteamImageUrl("javascript:alert(1)"), false);
});

test("jogos: lista guardada é limpa, sem repetidos e no máximo 6", () => {
  const img = (id: number) => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`;
  const raw = [
    { appId: 1, name: "A", imageUrl: img(1) },
    { appId: 1, name: "A de novo", imageUrl: img(1) },
    { appId: 2, name: "B", imageUrl: "https://evil.example/b.jpg" },
    { appId: -3, name: "C", imageUrl: img(3) },
    "lixo",
    ...Array.from({ length: 10 }, (_, i) => ({ appId: 100 + i, name: `G${i}`, imageUrl: img(100 + i) })),
  ];
  const games = sanitizeFavoriteGames(raw);
  assert.equal(games.length, MAX_FAVORITE_GAMES);
  assert.equal(games[0].name, "A");
  // Itens antigos ({ appId }) são jogos da Steam.
  assert.ok(games.every((g) => g.source === "steam" && g.id > 0 && g.id !== 2));
  assert.deepEqual(sanitizeFavoriteGames("não é lista"), []);
});

test("jogos: capas do SteamGridDB só do CDN dele e no formato dele", () => {
  assert.equal(isSgdbImageUrl("https://cdn2.steamgriddb.com/grid/f033ab37c30201f73f142449d037028d.png"), true);
  assert.equal(isSgdbImageUrl("https://cdn2.steamgriddb.com/thumb/f033ab37c30201f73f142449d037028d.jpg"), true);
  assert.equal(isSgdbImageUrl("https://s3.amazonaws.com/steamgriddb/thumb/f033ab37c30201f73f142449d037028d.png"), false);
  assert.equal(isSgdbImageUrl("https://s3.amazonaws.com/outro-bucket/grid/f033ab37c30201f73f142449d037028d.png"), false);
  assert.equal(isSgdbImageUrl("http://cdn2.steamgriddb.com/grid/f033ab37c30201f73f142449d037028d.png"), false);
  assert.equal(isSgdbImageUrl("https://cdn2.steamgriddb.com/grid/f033ab37c30201f73f142449d037028d.png?x=1"), false);
  assert.equal(isSgdbImageUrl("https://cdn2.steamgriddb.com.evil.example/grid/f033ab37c30201f73f142449d037028d.png"), false);
  // Uma capa da Steam não vale como jogo do SteamGridDB (e vice-versa); a IGDB saiu.
  const grid = "https://cdn2.steamgriddb.com/grid/f033ab37c30201f73f142449d037028d.png";
  const steam = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/header.jpg";
  const games = sanitizeFavoriteGames([
    { source: "sgdb", id: 7, name: "Valorant", imageUrl: grid },
    { source: "sgdb", id: 8, name: "Errado", imageUrl: steam },
    { source: "steam", id: 7, name: "Mesmo número, outra fonte", imageUrl: steam },
    { source: "igdb", id: 9, name: "Fonte antiga", imageUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg" },
  ]);
  assert.deepEqual(games.map((g) => `${g.source}:${g.id}`), ["sgdb:7", "steam:7"]);
  assert.equal(gameUrl(games[0]), "https://www.steamgriddb.com/game/7");
  assert.equal(gameUrl(games[1]), "https://store.steampowered.com/app/7/");
});

test("jogos: busca junta Steam e SteamGridDB sem repetir e com o nome mais parecido primeiro", () => {
  const steam = [
    { source: "steam" as const, id: 1, name: "Valorant Bot Simulator", thumbUrl: null },
    { source: "steam" as const, id: 2, name: "Counter-Strike® 2", thumbUrl: null },
  ];
  const grid = [
    { source: "sgdb" as const, id: 10, name: "Counter Strike 2", thumbUrl: null },
    { source: "sgdb" as const, id: 11, name: "Valorant", thumbUrl: null },
  ];
  const merged = mergeGameResults("valorant", steam, grid);
  assert.deepEqual(merged.map((g) => `${g.source}:${g.id}`), ["sgdb:11", "steam:1", "steam:2"]);
});

test("comentários: texto limpo, sem HTML, com limites", () => {
  assert.equal(commentBodySchema.parse("  oi <b>tudo</b> bem?  "), "oi tudo bem?");
  assert.equal(commentBodySchema.safeParse("a").success, false);
  assert.equal(commentBodySchema.safeParse("<img src=x>").success, false); // vira vazio
  assert.equal(commentBodySchema.safeParse("x".repeat(COMMENT_MAX)).success, true);
  assert.equal(commentBodySchema.safeParse("x".repeat(COMMENT_MAX + 1)).success, false);
});

test("layout: celular segue o computador até ganhar ordem própria", () => {
  // Sem ordem própria: topo, centro, embaixo, esquerda, direita (sem as ocultas).
  const hidden = placeWidget(DEFAULT_LAYOUT, "stats", "hidden", 0);
  assert.deepEqual(mobileOrder(hidden), ["profile", "player", "comments", "games"]);
  // Mexer no celular não mexe no computador.
  let phone = placeMobile(hidden, "games", "phone", 0);
  assert.deepEqual(mobileOrder(phone), ["games", "profile", "player", "comments"]);
  assert.deepEqual(phone.slots, hidden.slots);
  phone = placeMobile(phone, "player", "hidden", 0);
  // stats foi removida no computador (some de todos os aparelhos); player está oculto só no celular.
  assert.deepEqual(mobileHidden(phone), ["player"]);
  assert.equal(placeMobile(phone, "profile", "hidden", 0), phone); // o card nunca some
  // Guardado e lido de novo, igual.
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(phone)))), phone);
});

test("layout: ordem do celular guardada é limpa e ganha peças novas no fim", () => {
  const layout = sanitizeLayout({ mobile: ["games", "games", "nope", "comments"], mobileHidden: ["profile", "stats"] });
  // profile não pode ficar oculto e player não foi citado: os dois entram no fim.
  assert.deepEqual(layout.mobile, ["games", "comments", "profile", "player"]);
  assert.deepEqual(sanitizeLayout({}).mobile, null);
});

test("layout: tablet segue o computador, sem deixar o card no fim da tela", () => {
  // Padrão: esquerda e direita com 1 peça cada (empate, card no centro): o centro vai para a esquerda.
  assert.deepEqual(tabletColumns(DEFAULT_LAYOUT), { left: ["profile", "player", "comments", "stats"], right: ["games"] });
  // Card na esquerda, empate: o centro vai para a direita e o card fica no topo.
  let aside = placeWidget(DEFAULT_LAYOUT, "profile", "left", 0);
  aside = placeWidget(aside, "stats", "right", 0);
  aside = placeWidget(aside, "games", "main", 0);
  assert.deepEqual(tabletColumns(aside), { left: ["profile"], right: ["games", "player", "comments", "stats"] });
  // Coluna com menos peças leva o centro.
  const moreLeft = placeWidget(aside, "stats", "left", 1);
  assert.deepEqual(tabletColumns(moreLeft).right, ["games", "player", "comments"]);
  // Só as peças que existem (ex.: sem músicas não há player).
  assert.deepEqual(tabletColumns(aside, (w) => w !== "player").right, ["games", "comments", "stats"]);
  // Removida no computador: some do tablet também (não é "oculta só no tablet").
  const removed = placeWidget(DEFAULT_LAYOUT, "stats", "hidden", 0);
  assert.deepEqual(tabletHidden(removed), []);
  assert.ok(![...tabletColumns(removed).left, ...tabletColumns(removed).right].includes("stats"));
});

test("layout: tablet ganha colunas próprias sem mexer no computador nem no celular", () => {
  let tablet = placeTablet(DEFAULT_LAYOUT, "games", "left", 0);
  assert.deepEqual(tablet.tablet, { left: ["games", "profile", "player", "comments", "stats"], right: [] });
  assert.deepEqual(tablet.slots, DEFAULT_LAYOUT.slots);
  assert.equal(tablet.mobile, null);
  tablet = placeTablet(tablet, "profile", "right", 0);
  tablet = placeTablet(tablet, "comments", "hidden", 0);
  assert.deepEqual(tabletColumns(tablet), { left: ["games", "player", "stats"], right: ["profile"] });
  assert.deepEqual(tabletHidden(tablet), ["comments"]);
  assert.equal(placeTablet(tablet, "profile", "hidden", 0), tablet); // o card nunca some
  // Guardado e lido de novo, igual (o oculto continua oculto).
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(tablet)))), tablet);
});

test("layout: colunas do tablet guardadas são limpas e ganham peças novas", () => {
  const layout = sanitizeLayout({
    tablet: { left: ["games", "games", "nope"], right: ["games", "stats"], middle: ["player"] },
    tabletHidden: ["profile", "comments"],
  });
  // games uma vez só; profile não pode ficar oculto e player não foi citado: entram na coluna mais curta.
  assert.deepEqual(layout.tablet, { left: ["games", "profile"], right: ["stats", "player"] });
  assert.deepEqual(tabletHidden(layout), ["comments"]);
  assert.equal(sanitizeLayout({}).tablet, null);
});

test("aparelhos: a variante tablet do CSS usa a mesma consulta do JavaScript", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const block = css.match(/@custom-variant tablet \{\s*@media ([^{]+)\{/);
  assert.ok(block, "variante tablet não encontrada no globals.css");
  assert.equal(block[1].trim(), TABLET_QUERY);
});

test("layout: removida no computador some de todos os aparelhos e volta ao lugar ao recolocar", () => {
  let layout = placeMobile(DEFAULT_LAYOUT, "stats", "phone", 0); // celular com ordem própria, stats em 1º
  layout = placeTablet(layout, "stats", "right", 0); // tablet com colunas próprias
  layout = placeWidget(layout, "stats", "hidden", 0);
  assert.ok(!mobileOrder(layout).includes("stats"));
  const cols = tabletColumns(layout);
  assert.ok(![...cols.left, ...cols.right].includes("stats"));
  assert.deepEqual(mobileHidden(layout), []);
  assert.deepEqual(tabletHidden(layout), []);
  // Enquanto removida, não se move no celular nem no tablet.
  assert.equal(placeMobile(layout, "stats", "phone", 0), layout);
  assert.equal(placeTablet(layout, "stats", "left", 0), layout);
  // Guardada e lida de novo, continua removida.
  const back = sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(layout))));
  assert.deepEqual(back, layout);
  assert.ok(!mobileOrder(back).includes("stats"));
  // Recolocada no computador: volta ao lugar guardado no celular e no tablet.
  const restored = placeWidget(layout, "stats", "left", 0);
  assert.equal(mobileOrder(restored)[0], "stats");
  assert.equal(tabletColumns(restored).right[0], "stats");
});

test("layout: removida antes de tablet e celular terem layout próprio volta no fim ao recolocar", () => {
  let layout = placeWidget(DEFAULT_LAYOUT, "stats", "hidden", 0);
  layout = placeMobile(layout, "games", "phone", 0);
  layout = placeTablet(layout, "games", "left", 0);
  // Mover entre as visíveis não arrasta a removida de volta.
  assert.ok(!mobileOrder(layout).includes("stats"));
  const restored = placeWidget(layout, "stats", "right", 0);
  assert.equal(mobileOrder(restored).at(-1), "stats");
  assert.deepEqual(tabletColumns(restored).right, ["stats"]);
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(restored)))), restored);
});

test("layout: removida continua removida mesmo se a arrumação chegar sem a lista de removidas", () => {
  const removed = placeWidget(DEFAULT_LAYOUT, "stats", "hidden", 0);
  // O que o editor tinha na memória (sem `hidden`) e o formato do banco dão o mesmo resultado.
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(removed))), removed);
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(serializeLayout(removed)))), removed);
  // O card nunca fica de fora, mesmo ausente de todos os blocos.
  const noCard = sanitizeLayout({ slots: { main: [], below: ["player"], left: ["stats"], right: ["games"] } });
  assert.notEqual(placeOf(noCard, "profile"), "hidden");
  assert.deepEqual(hiddenWidgets(noCard), ["comments"]);
});

test("jogos: 2 na vitrine sem Premium, 6 com", () => {
  assert.equal(FREE_FAVORITE_GAMES, 2);
  assert.equal(favoriteGamesLimit(false), 2);
  assert.equal(favoriteGamesLimit(true), MAX_FAVORITE_GAMES);
  assert.ok(FREE_FAVORITE_GAMES < MAX_FAVORITE_GAMES);
});

test("músicas: 2 no player sem Premium, 6 com", async () => {
  const { FREE_TRACKS, MAX_TRACKS, tracksLimit } = await import("@/types");
  assert.equal(tracksLimit(false), FREE_TRACKS);
  assert.equal(FREE_TRACKS, 2);
  assert.equal(tracksLimit(true), MAX_TRACKS);
  assert.equal(MAX_TRACKS, 6);
});

test("estatísticas: aparelho pelo user-agent (reserva) e robôs fora da contagem", async () => {
  const { deviceFromUserAgent, isBotUserAgent } = await import("@/lib/visit-stats");
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const androidPhone = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
  const androidTablet = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
  const ipad = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
  assert.equal(deviceFromUserAgent(iphone), "PHONE");
  assert.equal(deviceFromUserAgent(androidPhone), "PHONE");
  assert.equal(deviceFromUserAgent(androidTablet), "TABLET");
  assert.equal(deviceFromUserAgent(ipad), "TABLET");
  assert.equal(deviceFromUserAgent(windows), "DESKTOP");
  assert.equal(isBotUserAgent(""), true);
  assert.equal(isBotUserAgent("Discordbot/2.0"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1"), true);
  assert.equal(isBotUserAgent(windows), false);
});

test("estatísticas: dias do período no fuso de Brasília, terminando hoje", async () => {
  const { lastDays, STATS_RANGES } = await import("@/lib/visit-stats-shared");
  // 02:00 UTC de 1º de janeiro ainda é 31 de dezembro em Brasília (UTC-3).
  const days = lastDays(3, new Date("2027-01-01T02:00:00Z"));
  assert.deepEqual(days, ["2026-12-29", "2026-12-30", "2026-12-31"]);
  for (const n of STATS_RANGES) assert.equal(lastDays(n).length, n);
  assert.equal(new Set(lastDays(90)).size, 90);
});

test("troca de usuário: mesmo formato de um nome novo", async () => {
  const { changeUsernameSchema } = await import("@/lib/validators");
  assert.equal(changeUsernameSchema.safeParse({ newUsername: "novo_nome" }).success, true);
  assert.equal(changeUsernameSchema.safeParse({ newUsername: "ab" }).success, false);
  assert.equal(changeUsernameSchema.safeParse({ newUsername: ".comeca" }).success, false);
  assert.equal(changeUsernameSchema.safeParse({ newUsername: "a..b" }).success, false);
  assert.equal(changeUsernameSchema.safeParse({ newUsername: "ok", extra: 1 }).success, false);
});

test("troca de usuário: uma a cada 30 dias", async () => {
  const { nextUsernameChangeAt, USERNAME_CHANGE_COOLDOWN_DAYS } = await import("@/lib/usernames");
  const now = new Date("2026-12-08T12:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  assert.equal(USERNAME_CHANGE_COOLDOWN_DAYS, 30);
  assert.equal(nextUsernameChangeAt(null, now), null);
  const recent = new Date(now.getTime() - 2 * day);
  assert.deepEqual(nextUsernameChangeAt(recent, now), new Date(recent.getTime() + 30 * day));
  assert.equal(nextUsernameChangeAt(new Date(now.getTime() - 30 * day), now), null);
});

test("estatísticas: 7 dias para todos, 30 e 90 só no Premium", async () => {
  const { canSeeRange, FREE_STATS_DAYS } = await import("@/lib/visit-stats-shared");
  assert.equal(FREE_STATS_DAYS, 7);
  assert.equal(canSeeRange(7, false), true);
  assert.equal(canSeeRange(30, false), false);
  assert.equal(canSeeRange(90, false), false);
  assert.equal(canSeeRange(90, true), true);
});
