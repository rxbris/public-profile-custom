/**
 * Regras de nome de usuário compartilhadas pelo app e pelos scripts CLI (seed).
 * Sem `import "server-only"`: os scripts rodam fora do Next.js.
 */

/**
 * Caminhos que um perfil em /<usuário> sombrearia (ou seria sombreado por eles):
 * rotas do app, rotas internas do Next.js e arquivos servidos de /public.
 */
const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  // Rotas do app
  "customize",
  "login",
  "logout",
  "api",
  "admin",
  "privacidade",
  "termos",
  // Next.js / metadados
  "_next",
  "favicon.ico",
  "icon.svg",
  "apple-icon.png",
  "opengraph-image",
  "twitter-image",
  "robots.txt",
  "sitemap.xml",
  "manifest.json",
  "manifest.webmanifest",
  // Arquivos de /public
  "uploads",
  "icons",
  "logo.png",
  "default-avatar.webp",
  "default-bg.mp4",
]);

/** Usernames são únicos sem diferenciar maiúsculas: gravamos sempre em minúsculas. */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(normalizeUsername(username));
}

/** Troca do nome de usuário pelo painel: uma a cada 30 dias (todas as contas, Premium inclusive). */
export const USERNAME_CHANGE_COOLDOWN_DAYS = 30;
const USERNAME_COOLDOWN_MS = USERNAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

/** Quando a próxima troca do nome de usuário fica liberada; null = já pode trocar. */
export function nextUsernameChangeAt(lastChangedAt: Date | null, now: Date = new Date()): Date | null {
  if (!lastChangedAt) return null;
  const next = new Date(lastChangedAt.getTime() + USERNAME_COOLDOWN_MS);
  return next > now ? next : null;
}
