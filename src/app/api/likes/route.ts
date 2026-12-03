import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifySession } from "@/lib/auth";
import { isSameOrigin } from "@/lib/http";
import { notBannedWhere } from "@/lib/roles";
import { usernameSchema } from "@/lib/validators";
import { consumeRateLimit } from "@/lib/rate-limit";

/**
 * Curtidas do perfil público. A página é cacheada (ISR) e igual para todos, então o estado de quem
 * está vendo ("eu curti?") vem daqui, consultado pelo navegador depois de carregar.
 *
 * Regras: só conta logada, com e-mail confirmado, curte; ninguém curte o próprio perfil; cada conta
 * curte um perfil uma vez (unique no banco). O total em Profile.likesCount muda na mesma transação.
 */

type LikeState = {
  likes: number;
  liked: boolean;
  /** "guest": precisa entrar; "own": é o dono; "no-email": conta sem e-mail confirmado; null: pode curtir. */
  blocked: "guest" | "own" | "no-email" | null;
};

const NO_STORE = { "Cache-Control": "no-store" };
const bodySchema = z.object({ username: usernameSchema, liked: z.boolean() });

async function findProfile(username: string) {
  return prisma.profile.findFirst({
    where: { user: { username: { equals: username, mode: "insensitive" }, ...notBannedWhere() } },
    orderBy: { user: { createdAt: "asc" } },
    select: { id: true, userId: true, likesCount: true },
  });
}

async function stateFor(profile: { id: string; userId: string; likesCount: number }): Promise<LikeState> {
  const session = await verifySession();
  if (!session) return { likes: profile.likesCount, liked: false, blocked: "guest" };
  const liked = !!(await prisma.profileLike.findUnique({
    where: { profileId_userId: { profileId: profile.id, userId: session.userId } },
    select: { id: true },
  }));
  const blocked = session.userId === profile.userId ? "own" : !session.email ? "no-email" : null;
  return { likes: profile.likesCount, liked, blocked };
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
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });

  const session = await verifySession();
  if (!session) return NextResponse.json({ error: "Entre na sua conta para curtir." }, { status: 401 });
  if (!session.email) return NextResponse.json({ error: "Confirme um e-mail na sua conta para curtir." }, { status: 403 });

  const profile = await findProfile(body.data.username);
  if (!profile) return NextResponse.json({ error: "Perfil não encontrado." }, { status: 404 });
  if (profile.userId === session.userId) {
    return NextResponse.json({ error: "Você não pode curtir o próprio perfil." }, { status: 403 });
  }

  // Curtir/descurtir sem parar não infla nada (o unique garante 1 por conta), mas gera escrita à toa.
  const limit = await consumeRateLimit(`likes:${session.userId}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Muitas curtidas seguidas. Espere um pouco." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const pair = { profileId: profile.id, userId: session.userId };
  let likes: number;
  if (body.data.liked) {
    try {
      const [, updated] = await prisma.$transaction([
        prisma.profileLike.create({ data: pair }),
        prisma.profile.update({ where: { id: profile.id }, data: { likesCount: { increment: 1 } }, select: { likesCount: true } }),
      ]);
      likes = updated.likesCount;
    } catch (err) {
      // Já curtido (clique duplo, outra aba): nada muda.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      likes = (await prisma.profile.findUniqueOrThrow({ where: { id: profile.id }, select: { likesCount: true } })).likesCount;
    }
  } else {
    likes = await prisma.$transaction(async (tx) => {
      const removed = await tx.profileLike.deleteMany({ where: pair });
      const updated = removed.count
        ? await tx.profile.update({
            where: { id: profile.id },
            data: { likesCount: { decrement: removed.count } },
            select: { likesCount: true },
          })
        : await tx.profile.findUniqueOrThrow({ where: { id: profile.id }, select: { likesCount: true } });
      return Math.max(0, updated.likesCount);
    });
  }

  const state: LikeState = { likes, liked: body.data.liked, blocked: null };
  return NextResponse.json(state, { headers: NO_STORE });
}
