/**
 * Mural de comentários do perfil (recurso Premium do dono do perfil). Só regras: compartilhado por
 * servidor, cliente e testes.
 *
 * Quem comenta: qualquer conta logada com e-mail confirmado, menos o próprio dono. Nada aparece no
 * perfil sozinho: o comentário nasce pendente e o dono aprova ou recusa (recusar apaga) no painel.
 * O mural só aceita comentários enquanto o dono for Premium e estiver com ele ligado.
 */
import { z } from "zod";
import { sanitizeText } from "@/lib/validators";

export const COMMENT_MAX = 280;
/** Comentários pendentes de uma mesma conta num mesmo perfil (evita encher a caixa do dono). */
export const MAX_PENDING_PER_AUTHOR = 3;
/** Quantos comentários aprovados o perfil público mostra (os mais recentes). */
export const PUBLIC_COMMENTS_LIMIT = 20;

export const commentBodySchema = z
  .string()
  .transform(sanitizeText)
  .pipe(
    z
      .string()
      .min(2, "Escreva pelo menos 2 caracteres.")
      .max(COMMENT_MAX, `Máximo de ${COMMENT_MAX} caracteres.`),
  );

export type CommentAuthor = { username: string; displayName: string; avatarUrl: string | null };

/** Comentário aprovado, como aparece no perfil público. */
export type PublicComment = { id: string; body: string; createdAt: string; author: CommentAuthor };

/** Comentário na caixa do dono (pendente ou aprovado). */
export type InboxComment = PublicComment & { status: "PENDING" | "APPROVED" };

/** Por que quem está vendo não pode comentar (null = pode). */
export type CommentBlock = "guest" | "own" | "no-email" | "closed";

export const COMMENT_BLOCK_TEXT: Record<CommentBlock, string> = {
  guest: "Entre na sua conta para comentar.",
  own: "Este é o seu mural: os comentários chegam na aba Comentários do painel.",
  "no-email": "Confirme um e-mail na sua conta para comentar.",
  closed: "Este mural não está recebendo comentários agora.",
};

/** Data curta em português ("8 dez. 2026"), igual no servidor e no navegador. */
export function formatCommentDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" });
}
