import { revalidatePath, revalidateTag } from "next/cache";

/**
 * Invalida as páginas e os caches de dados afetados por uma alteração de perfil.
 * A rota pública fica no route group (public), então o caminho do arquivo precisa incluí-lo
 * (revalidatePath("/[username]", "page") geraria uma tag que não casa com nenhuma rota).
 */
export function revalidateProfilePages(username?: string | null): void {
  revalidatePath("/(public)/[username]", "page");
  if (username) {
    const normalized = username.toLowerCase();
    revalidatePath(`/${normalized}`);
    // Conta antiga com maiúsculas: a URL digitada com a caixa original também tem cache próprio.
    if (username !== normalized) revalidatePath(`/${username}`);
    revalidateTag(`profile:${normalized}`, { expire: 0 });
  } else {
    revalidateTag("profiles", { expire: 0 });
  }
  revalidateTag("landing-example", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/customize");
}
