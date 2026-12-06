import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { notBannedWhere } from "@/lib/roles";
import { isValidObjectKey, keyFromPublicUrl } from "@/lib/storage";
import { SHOWCASE_USERNAMES, showcaseThumbVersion } from "@/lib/showcase";

/**
 * Miniatura do fundo de um perfil do carrossel da página inicial: o primeiro quadro, reduzido e em
 * WebP (dezenas de KB em vez dos MB de um GIF). Só atende os perfis do carrossel e só lê arquivos do
 * nosso próprio storage. A URL leva a versão do fundo (?v=), então a resposta certa fica em cache
 * para sempre no navegador e na CDN; um fundo novo gera outra URL.
 */

const THUMB_WIDTH = 720;
const THUMB_HEIGHT = 800;
/** Um pouco acima do limite de envio de imagem (20 MB). */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

/** Cache em memória por instância (fundo → miniatura): evita refazer a cada visita sem CDN na frente. */
const memory = new Map<string, Buffer>();
const MEMORY_ENTRIES = 12;

const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=60" } });

/**
 * Domínio público do bucket. Aceito mesmo sem as chaves de escrita do R2 (ex.: ambiente local com os
 * dados de produção importados): só leitura de um arquivo público nosso.
 */
function publicBucketPrefix(): string | null {
  const domain = process.env.R2_PUBLIC_DOMAIN?.replace(/\/+$/, "");
  if (!domain) return null;
  return `${domain.startsWith("http") ? domain : `https://${domain}`}/`;
}

async function readSource(url: string): Promise<Buffer | null> {
  const prefix = publicBucketPrefix();
  const bucketKey = prefix && url.startsWith(prefix) ? url.slice(prefix.length) : null;
  const key = keyFromPublicUrl(url) ?? (bucketKey && isValidObjectKey(bucketKey) ? bucketKey : null);
  if (!key) return null;
  if (url.startsWith("/uploads/")) {
    // Storage local (desenvolvimento): o arquivo está em public/uploads.
    return readFile(path.join(process.cwd(), "public", "uploads", ...key.split("/"))).catch(() => null);
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok) return null;
  if (Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) return null;
  const data = Buffer.from(await res.arrayBuffer());
  return data.byteLength > MAX_SOURCE_BYTES ? null : data;
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/showcase/thumb/[username]">) {
  const name = (await ctx.params).username.toLowerCase();
  if (!(SHOWCASE_USERNAMES as readonly string[]).includes(name)) return notFound();

  const profile = await prisma.profile.findFirst({
    where: { user: { username: { equals: name, mode: "insensitive" }, ...notBannedWhere() } },
    orderBy: { user: { createdAt: "asc" } },
    select: { backgroundType: true, backgroundUrl: true },
  });
  const url = profile?.backgroundUrl;
  if (!url || profile.backgroundType === "VIDEO") return notFound();

  let thumb = memory.get(url);
  if (!thumb) {
    const source = await readSource(url);
    if (!source) return notFound();
    try {
      thumb = await sharp(source, { animated: false, limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: THUMB_WIDTH, height: THUMB_HEIGHT, fit: "cover", withoutEnlargement: true })
        .webp({ quality: 68 })
        .toBuffer();
    } catch {
      return notFound();
    }
    if (memory.size >= MEMORY_ENTRIES) memory.delete(memory.keys().next().value!);
    memory.set(url, thumb);
  }

  // Versão certa: pode guardar para sempre. Versão velha (fundo trocado no meio do caminho): só um minuto.
  const current = req.nextUrl.searchParams.get("v") === showcaseThumbVersion(url);
  return new Response(new Uint8Array(thumb), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": current ? "public, max-age=31536000, immutable" : "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
