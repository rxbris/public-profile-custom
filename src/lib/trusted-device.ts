import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { secureCookies } from "@/lib/auth";

/**
 * "Confiar neste dispositivo por 30 dias": depois do código certo, o navegador recebe um token
 * aleatório (cookie httpOnly) e o banco guarda só o SHA-256 dele. Nos próximos logins com senha,
 * este navegador dispensa o código. Trocar/redefinir a senha ou trocar o e-mail apaga todos.
 */

const TRUSTED_DEVICE_COOKIE = "trusted_device";
const TRUSTED_DEVICE_DAYS = 30;
const TTL_MS = TRUSTED_DEVICE_DAYS * 24 * 60 * 60_000;

const digest = (token: string) => createHash("sha256").update(token).digest("base64url");

export async function trustThisDevice(userId: string): Promise<void> {
  const store = await cookies();
  // O cookie anterior (de outra conta, ou antigo) deixa de valer: um navegador, um token.
  const previous = store.get(TRUSTED_DEVICE_COOKIE)?.value;
  if (previous) await prisma.trustedDevice.deleteMany({ where: { tokenHash: digest(previous) } });
  await prisma.trustedDevice.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });

  const token = randomBytes(32).toString("base64url");
  await prisma.trustedDevice.create({
    data: { userId, tokenHash: digest(token), expiresAt: new Date(Date.now() + TTL_MS) },
  });
  store.set(TRUSTED_DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}

/** true quando este navegador foi marcado como confiável por ESTA conta e ainda está no prazo. */
export async function isTrustedDevice(userId: string): Promise<boolean> {
  const token = (await cookies()).get(TRUSTED_DEVICE_COOKIE)?.value;
  if (!token || token.length > 100) return false;
  const device = await prisma.trustedDevice.findUnique({
    where: { tokenHash: digest(token) },
    select: { userId: true, expiresAt: true },
  });
  return !!device && device.userId === userId && device.expiresAt > new Date();
}

/** Revoga a confiança de todos os navegadores da conta (troca de senha/e-mail ou pelo painel). */
export async function forgetTrustedDevices(userId: string): Promise<number> {
  const { count } = await prisma.trustedDevice.deleteMany({ where: { userId } });
  return count;
}
