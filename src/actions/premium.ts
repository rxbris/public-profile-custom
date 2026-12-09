"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { EmailRequiredError, getAuthorizedProfile, UnauthorizedError } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { consumeRateLimit } from "@/lib/rate-limit";
import { revalidateProfilePages } from "@/lib/revalidate";
import { sanitizeLayout, serializeLayout, type ProfileLayout } from "@/lib/profile-layout";
import {
  FREE_FAVORITE_GAMES,
  GAME_SOURCES,
  MAX_FAVORITE_GAMES,
  favoriteGamesLimit,
  gameKey,
  mergeGameResults,
  sanitizeFavoriteGames,
  type FavoriteGame,
  type GameSearchResult,
} from "@/lib/games";
import { searchSteamGames, steamGameDetails } from "@/lib/steam";
import { searchSteamGridGames, steamGridConfigured, steamGridGameDetails } from "@/lib/steamgriddb";
import { idSchema } from "@/lib/validators";
import { getVisitStats, STATS_RANGES, type VisitStats } from "@/lib/visit-stats";
import { canSeeRange } from "@/lib/visit-stats-shared";
import type { ActionResult } from "@/types";

/**
 * Recursos do próprio perfil ligados ao Premium: layout (beta) e mural de comentários só com Premium;
 * jogos favoritos para todos (2 no plano grátis, 6 no Premium). Tudo exige sessão e e-mail confirmado;
 * o Premium é relido do banco a cada requisição. Recusar/remover comentários não exige Premium: quem
 * perdeu o Premium ainda limpa o próprio mural.
 */

const PREMIUM_REQUIRED = "Este recurso é do Premium. Assine na aba Premium para usar.";

async function ownProfile(options: { premium: boolean }) {
  const auth = await getAuthorizedProfile();
  if (!auth) throw new UnauthorizedError();
  if (!auth.session.email) throw new EmailRequiredError();
  if (options.premium && !auth.session.premium) return null;
  return auth;
}

function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return runAction("premium action", fn);
}

// ---------------------------------------------------------------------------
// Layout (beta)
// ---------------------------------------------------------------------------

export async function saveProfileLayout(input: unknown): Promise<ActionResult<ProfileLayout>> {
  return run(async () => {
    const auth = await ownProfile({ premium: true });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };
    // Qualquer coisa estranha vira uma arrumação válida (nunca um erro de tela no perfil público).
    const layout = sanitizeLayout(input);
    await prisma.profile.update({
      where: { id: auth.profile.id },
      data: { layout: serializeLayout(layout) as Prisma.InputJsonValue },
    });
    revalidateProfilePages(auth.session.username);
    return { ok: true, message: "Layout salvo. Já está no seu perfil.", data: layout };
  });
}


// ---------------------------------------------------------------------------
// Jogos favoritos (Steam + SteamGridDB)
// ---------------------------------------------------------------------------

const searchSchema = z.string().trim().min(2, "Digite pelo menos 2 letras.").max(60, "Busca longa demais.");

/** Busca nas duas fontes ao mesmo tempo; basta uma responder. */
export async function searchGames(input: unknown): Promise<ActionResult<GameSearchResult[]>> {
  return run(async () => {
    const auth = await ownProfile({ premium: false });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };
    const term = searchSchema.safeParse(input);
    if (!term.success) return { ok: false, error: term.error.issues[0]?.message ?? "Busca inválida." };
    const limit = await consumeRateLimit(`steam-search:${auth.session.userId}`, 30, 60_000);
    if (!limit.allowed) return { ok: false, error: `Muitas buscas seguidas. Espere ${limit.retryAfter}s.` };
    const [steam, grid] = await Promise.all([searchSteamGames(term.data), steamGridConfigured() ? searchSteamGridGames(term.data) : null]);
    if (!steam && !grid) return { ok: false, error: "A busca de jogos não respondeu agora. Tente de novo em instantes." };
    return { ok: true, data: mergeGameResults(term.data, steam ?? [], grid ?? []) };
  });
}

const gamesSchema = z
  .array(z.object({ source: z.enum(GAME_SOURCES), id: z.number().int().positive().max(100_000_000) }))
  .max(MAX_FAVORITE_GAMES, `Até ${MAX_FAVORITE_GAMES} jogos.`)
  .refine((list) => new Set(list.map(gameKey)).size === list.length, "Jogo repetido na lista.");

/**
 * Salva a lista na ordem recebida (até 2 jogos sem Premium, 6 com). Jogos que já estavam salvos mantêm
 * nome e capa; os novos são buscados na fonte pelo id (a URL da capa nunca vem do navegador).
 */
export async function saveFavoriteGames(input: unknown): Promise<ActionResult<FavoriteGame[]>> {
  return run(async () => {
    const auth = await ownProfile({ premium: false });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };
    const parsed = gamesSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Lista inválida." };
    if (parsed.data.length > favoriteGamesLimit(auth.session.premium)) {
      return { ok: false, error: `Sem Premium, a vitrine mostra até ${FREE_FAVORITE_GAMES} jogos. Assine para usar até ${MAX_FAVORITE_GAMES}.` };
    }

    const saved = new Map(sanitizeFavoriteGames(auth.profile.favoriteGames).map((g) => [gameKey(g), g]));
    const missing = parsed.data.filter((g) => !saved.has(gameKey(g)));
    if (missing.length) {
      const limit = await consumeRateLimit(`steam-save:${auth.session.userId}`, 20, 60_000);
      if (!limit.allowed) return { ok: false, error: `Muitas alterações seguidas. Espere ${limit.retryAfter}s.` };
      const steamIds = missing.filter((g) => g.source === "steam").map((g) => g.id);
      const gridIds = missing.filter((g) => g.source === "sgdb").map((g) => g.id);
      const found = await Promise.all([
        ...steamIds.map((id) => steamGameDetails(id)),
        ...gridIds.map((id) => steamGridGameDetails(id)),
      ]);
      for (const game of found) if (game) saved.set(gameKey(game), game);
      if (missing.some((g) => !saved.has(gameKey(g)))) {
        return { ok: false, error: "Não consegui carregar um dos jogos agora. Tente outro ou tente de novo." };
      }
    }

    const games = parsed.data.map((g) => saved.get(gameKey(g))!);
    await prisma.profile.update({ where: { id: auth.profile.id }, data: { favoriteGames: games } });
    revalidateProfilePages(auth.session.username);
    return { ok: true, message: "Jogos favoritos salvos.", data: games };
  });
}

// ---------------------------------------------------------------------------
// Mural de comentários
// ---------------------------------------------------------------------------

export async function setCommentsEnabled(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const auth = await ownProfile({ premium: true });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };
    const enabled = z.boolean().safeParse(input);
    if (!enabled.success) return { ok: false, error: "Valor inválido." };
    await prisma.profile.update({ where: { id: auth.profile.id }, data: { commentsEnabled: enabled.data } });
    revalidateProfilePages(auth.session.username);
    return { ok: true, message: enabled.data ? "Mural aberto para comentários." : "Mural fechado para novos comentários." };
  });
}

const reviewSchema = z.object({ id: idSchema, decision: z.enum(["approve", "remove"]) });

/** Aprova um comentário pendente, ou remove (apaga) um pendente ou aprovado do próprio mural. */
export async function reviewComment(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Comentário inválido." };
    const { id, decision } = parsed.data;
    const auth = await ownProfile({ premium: decision === "approve" });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };

    // Só comentários do próprio mural: o id de outro perfil simplesmente não casa.
    const where = { id, profileId: auth.profile.id };
    const changed =
      decision === "approve"
        ? await prisma.profileComment.updateMany({
            where: { ...where, status: "PENDING" },
            data: { status: "APPROVED", reviewedAt: new Date() },
          })
        : await prisma.profileComment.deleteMany({ where });
    if (changed.count === 0) return { ok: false, error: "Esse comentário não existe mais." };

    revalidateProfilePages(auth.session.username);
    return { ok: true, message: decision === "approve" ? "Comentário aprovado: já aparece no seu perfil." : "Comentário removido." };
  });
}

// ---------------------------------------------------------------------------
// Estatísticas de visitas do próprio perfil: o básico (7 dias) para todos, o resto no Premium
// ---------------------------------------------------------------------------

const rangeSchema = z.literal([...STATS_RANGES]);

export async function getMyVisitStats(days: unknown): Promise<ActionResult<VisitStats>> {
  return run(async () => {
    const auth = await ownProfile({ premium: false });
    if (!auth) return { ok: false, error: PREMIUM_REQUIRED };
    const range = rangeSchema.safeParse(days);
    if (!range.success) return { ok: false, error: "Período inválido." };
    // Sem Premium: só os últimos 7 dias e sem os detalhes (quem visitou, aparelhos, cliques por link).
    const { premium } = auth.session;
    if (!canSeeRange(range.data, premium)) return { ok: false, error: PREMIUM_REQUIRED };
    return { ok: true, data: await getVisitStats(auth.profile.id, range.data, premium) };
  });
}
