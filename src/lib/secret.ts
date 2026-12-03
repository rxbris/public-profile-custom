import "server-only";
import { timingSafeEqual } from "node:crypto";

/** JWT_SECRET validado (mínimo de 32 caracteres). Base das sessões, dos códigos e dos tokens de upload. */
export function jwtSecret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be set and have at least 32 characters.");
  return value;
}

/** O mesmo segredo em bytes, para o `jose` (HS256). */
export function jwtSecretKey(): Uint8Array {
  return new TextEncoder().encode(jwtSecret());
}

/** Compara dois textos em tempo constante (tamanhos diferentes = falso, sem vazar onde difere). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
