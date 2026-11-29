"use server";

import { prisma } from "@/lib/db";
import { hashPassword, requireAuth, setSessionCookie, signSession, verifyPassword } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { consumeRateLimit, hashKey } from "@/lib/rate-limit";
import { changePasswordSchema, fieldErrorsOf } from "@/lib/validators";
import type { ActionResult } from "@/types";

// Por conta: 5 tentativas/15 min. Freia quem pegou uma sessão aberta e tenta adivinhar a senha atual.
const CHANGE_LIMIT = { max: 5, windowMs: 15 * 60_000 };

/**
 * Qualquer conta logada troca a própria senha. A conta é sempre a da sessão (nunca um id vindo do
 * cliente) e a senha atual é obrigatória. Depois da troca, todas as outras sessões caem
 * (tokenVersion++) e este dispositivo recebe um token novo para continuar logado.
 */
export async function changePassword(input: unknown): Promise<ActionResult> {
  return runAction("account action", async () => {
    const session = await requireAuth();

    const limit = await consumeRateLimit(`pwchange:${hashKey(session.userId)}`, CHANGE_LIMIT.max, CHANGE_LIMIT.windowMs);
    if (!limit.allowed) return { ok: false, error: `Muitas tentativas. Tente novamente em ${limit.retryAfter}s.` };

    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { passwordHash: true },
    });
    if (!user) return { ok: false, error: "Sessão expirada. Faça login novamente." };

    if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      return { ok: false, error: "Senha atual incorreta.", fieldErrors: { currentPassword: ["Senha atual incorreta."] } };
    }

    // Grava o hash novo e revoga as sessões na mesma escrita; o where pelo hash antigo impede
    // que duas trocas simultâneas se sobreponham sem conferir a senha atual de verdade.
    const newHash = await hashPassword(parsed.data.newPassword);
    const updated = await prisma.user.updateManyAndReturn({
      where: { id: session.userId, passwordHash: user.passwordHash },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
      select: { tokenVersion: true },
    });
    if (updated.length === 0) return { ok: false, error: "A senha foi alterada em outra sessão. Faça login novamente." };

    await setSessionCookie(await signSession(session.userId, updated[0].tokenVersion));
    return { ok: true, message: "Senha alterada. As outras sessões foram desconectadas." };
  });
}
