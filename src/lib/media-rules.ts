/**
 * Regras de mídia puras (sem `server-only`): compartilhadas entre a rota de upload (servidor)
 * e o MediaManager (cliente), para os limites exibidos e validados nunca divergirem.
 */
import type { UploadKind } from "@/types";

export type MediaMime =
  | "video/mp4"
  | "video/webm"
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "audio/mpeg"
  | "audio/ogg"
  | "audio/mp4";

export type MediaCategory = "video" | "image" | "audio";

/** Avatar padrão servido de /public (perfil sem avatar enviado). */
export const DEFAULT_AVATAR = "/default-avatar.webp";

export const MB = 1024 * 1024;
const VIDEO: MediaMime[] = ["video/mp4", "video/webm"];
const IMAGE: MediaMime[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const AUDIO: MediaMime[] = ["audio/mpeg", "audio/ogg", "audio/mp4"];

const MAX_BYTES: Record<MediaCategory, number> = {
  video: 30 * MB,
  image: 20 * MB, // inclui GIF
  audio: 10 * MB,
};

/** Limite de tamanho para um MIME (o mesmo no cliente e no servidor). */
export function maxBytesFor(mime: string): number {
  return MAX_BYTES[categoryOfFileType(mime)];
}

export const ALLOWED_BY_KIND: Record<UploadKind, MediaMime[]> = {
  background: [...VIDEO, ...IMAGE],
  audio: AUDIO,
  audioCover: IMAGE,
  avatar: IMAGE,
  cursor: ["image/png", "image/gif", "image/webp"],
};

/** Categoria pelo MIME informado pelo navegador (pode vir vazio ou com aliases). */
function categoryOfFileType(type: string): MediaCategory {
  return type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "audio" : "image";
}

const MIME_BY_EXTENSION: Record<string, MediaMime> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
};

/**
 * Tipo do arquivo escolhido: o MIME informado pelo navegador ou, quando ele vem vazio (alguns sistemas
 * não associam .ogg/.webp), um palpite pela extensão. É só para o cliente escolher o limite e assinar o
 * upload: o servidor confere o conteúdo real pelos magic bytes no commit.
 */
export function mimeOfFile(file: { type: string; name: string }): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[ext] ?? "";
}

/**
 * Valor do atributo `accept` do <input type="file">: inclui os aliases audio/mp3 e audio/x-m4a de alguns
 * navegadores e a extensão .m4a (o Windows às vezes não associa MIME a ela).
 */
export function acceptFor(kind: UploadKind): string {
  const list: string[] = [...ALLOWED_BY_KIND[kind]];
  if (list.includes("audio/mpeg")) list.splice(list.indexOf("audio/mpeg") + 1, 0, "audio/mp3");
  if (list.includes("audio/mp4")) list.push("audio/x-m4a", ".m4a");
  return list.join(",");
}
