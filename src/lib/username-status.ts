import "server-only";
import { prisma } from "@/lib/db";
import { isReservedUsername, normalizeUsername } from "@/lib/usernames";
import { newUsernameSchema } from "@/lib/validators";

export type UsernameStatus = { available: boolean; message: string };

/**
 * Disponibilidade de um nome NOVO (cadastro e troca de usuário). "Indisponível" não diz se a conta
 * está ativa, banida ou é reservada. `exceptUserId`: a própria conta trocando só a caixa do nome.
 */
export async function usernameStatus(raw: unknown, exceptUserId?: string): Promise<UsernameStatus> {
  const parsed = newUsernameSchema.safeParse(raw);
  if (!parsed.success) return { available: false, message: parsed.error.issues[0]?.message ?? "Usuário inválido." };
  const username = normalizeUsername(parsed.data);
  const taken =
    isReservedUsername(username) ||
    !!(await prisma.user.findFirst({
      where: {
        username: { equals: username, mode: "insensitive" },
        ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
      },
      select: { id: true },
    }));
  return taken
    ? { available: false, message: "Este nome de usuário não está disponível. Escolha outro." }
    : { available: true, message: "Usuário disponível." };
}
