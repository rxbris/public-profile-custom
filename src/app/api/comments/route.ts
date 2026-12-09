import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/auth";
import { isSameOrigin } from "@/lib/http";
import { notBannedWhere } from "@/lib/roles";
import { usernameSchema } from "@/lib/validators";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isPremiumUser, premiumUserSelect } from "@/lib/premium";
import { commentBodySchema, MAX_PENDING_PER_AUTHOR, type CommentBlock } from "@/lib/comments";

/**
 * Mural de comentários do perfil público. A página é cacheada (ISR) e igual para todos: os
 * comentários aprovados vêm nela, e o que depende de quem está vendo (pode comentar? quantos
 * comentários dele esperam aprovação?) vem daqui.
 *
 * Regras: só conta logada com e-mail confirmado comenta; ninguém comenta no próprio perfil; o dono
 * precisa ser Premium e estar com o mural ligado. Todo comentário nasce PENDENTE e só aparece no
 * perfil depois que o dono aprova no painel.
 */

type ViewerState = { blocked: CommentBlock | null; pending: number };

const NO_STORE = { "Cache-Control": "no-store" };
const bodySchema = z.object({ username: usernameSchema, body: z.string().max(2000) });

async function findProfile(username: string) {
  const profile = await prisma.profile.findFirst({
    where: { user: { username: { equals: username, mode: "insensitive" }, ...notBannedWhere() } },
    orderBy: { user: { createdAt: "asc" } },
    select: { id: true, userId: true, commentsEnabled: true, user: { select: premiumUserSelect() } },
  });
  if (!profile) return null;
  return { id: profile.id, userId: profile.userId, open: profile.commentsEnabled && isPremiumUser(profile.user) };
}

async function stateFor(profile: { id: string; userId: string; open: boolean }): Promise<ViewerState> {
  const session = await verifySession();
  if (!session) return { blocked: profile.open ? "guest" : "closed", pending: 0 };
  if (session.userId === profile.userId) return { blocked: "own", pending: 0 };
  const pending = await prisma.profileComment.count({
    where: { profileId: profile.id, authorId: session.userId, status: "PENDING" },
  });
  const blocked = !profile.open ? "closed" : !session.email ? "no-email" : null;
  return { blocked, pending };
}

export async function GET(request: NextRequest) {
  const username = usernameSchema.safeParse(request.nextUrl.searchParams.get("username"));
  if (!username.success) return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
  const profile = await findProfile(username.data);
  if (!profile) return NextResponse.json({ error: "Perfil não encontrado." }, { status: 404 });
  return NextResponse.json(await stateFor(profile), { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });

  const session = await verifySession();
  if (!session) return NextResponse.json({ error: "Entre na sua conta para comentar." }, { status: 401 });
  if (!session.email) return NextResponse.json({ error: "Confirme um e-mail na sua conta para comentar." }, { status: 403 });

  const profile = await findProfile(parsed.data.username);
  if (!profile) return NextResponse.json({ error: "Perfil não encontrado." }, { status: 404 });
  if (profile.userId === session.userId) {
    return NextResponse.json({ error: "Você não pode comentar no próprio perfil." }, { status: 403 });
  }
  if (!profile.open) return NextResponse.json({ error: "Este mural não está recebendo comentários agora." }, { status: 403 });

  const body = commentBodySchema.safeParse(parsed.data.body);
  if (!body.success) {
    return NextResponse.json({ error: body.error.issues[0]?.message ?? "Comentário inválido." }, { status: 400 });
  }

  const limit = await consumeRateLimit(`comments:${session.userId}`, 5, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Muitos comentários seguidos. Espere um pouco." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const pending = await prisma.profileComment.count({
    where: { profileId: profile.id, authorId: session.userId, status: "PENDING" },
  });
  if (pending >= MAX_PENDING_PER_AUTHOR) {
    return NextResponse.json(
      { error: `Você já tem ${MAX_PENDING_PER_AUTHOR} comentários esperando aprovação neste perfil.` },
      { status: 429 },
    );
  }

  await prisma.profileComment.create({ data: { profileId: profile.id, authorId: session.userId, body: body.data } });
  const state: ViewerState = { blocked: null, pending: pending + 1 };
  return NextResponse.json(state, { headers: NO_STORE });
}
