import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isSameOrigin } from "@/lib/http";
import { getAuthorizedProfile } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { revalidateProfilePages } from "@/lib/revalidate";
import {
  ALLOWED_BY_KIND,
  backgroundTypeFor,
  maxBytesFor,
  buildObjectKey,
  createUploadTarget,
  deleteByPublicUrl,
  deleteObject,
  isValidObjectKey,
  kindFromKey,
  mimeFromKey,
  normalizeMime,
  inspectUpload,
  publicUrlFor,
  signUploadToken,
  storageMode,
  verifyUploadToken,
  writeLocalObject,
} from "@/lib/storage";
import type { UploadKind } from "@/types";

/**
 * Upload em duas fases (o arquivo não trafega pela função serverless — limite de 4,5 MB na Vercel):
 *  1. POST {action:"sign"}   -> valida sessão, tipo e tamanho; devolve URL pré-assinada com chave UUID
 *                               e um token HMAC que amarra a chave a ESTE perfil e a ESTE tipo de mídia.
 *  2. PUT direto no R2       -> navegador envia o arquivo.
 *  3. POST {action:"commit"} -> confere o token (posse), lê os magic bytes; se inválido, apaga; se válido, grava no perfil.
 *     Com `stage: true` (o painel sempre usa), só valida e devolve a URL: a mídia entra no perfil quando
 *     a pessoa clica em "Salvar" (saveMediaChanges / saveTracks em src/actions/admin.ts), que conferem o
 *     token e o arquivo de novo. Nada do perfil muda e o arquivo antigo não é apagado até lá.
 * Em desenvolvimento sem R2, o passo 2 usa PUT nesta mesma rota (com o mesmo token) e grava em public/uploads.
 */

const KINDS = ["background", "audio", "audioCover", "avatar", "cursor"] as const;

// Mídias do perfil; "audio" e "audioCover" pertencem a uma faixa da playlist (trackId obrigatório).
const PROFILE_FIELD_BY_KIND = {
  background: "backgroundUrl",
  avatar: "avatarUrl",
  cursor: "customCursorUrl",
} as const satisfies Partial<Record<UploadKind, string>>;

const TRACK_FIELD_BY_KIND = {
  audio: "audioUrl",
  audioCover: "coverUrl",
} as const satisfies Partial<Record<UploadKind, string>>;

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sign"),
    kind: z.enum(KINDS),
    contentType: z.string().max(100),
    size: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("commit"),
    kind: z.enum(KINDS),
    key: z.string().max(200),
    token: z.string().max(200),
    trackId: z.uuid().optional(),
    stage: z.boolean().optional(),
  }),
]);

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

// Cada "sign" gera uma URL de upload: limitado para impedir que alguém encha o bucket de arquivos
// que nunca passam pelo "commit" (os órfãos restantes são expirados pela regra de lifecycle do R2).
const SIGN_LIMIT = { max: 30, windowMs: 10 * 60_000 };

/** Sessão válida + perfil próprio + e-mail confirmado (conta sem e-mail só pode cadastrar um). */
async function authorizedProfile() {
  const auth = await getAuthorizedProfile();
  if (!auth?.session.email) return null;
  return { ...auth.profile, username: auth.session.username };
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return error("Origem não permitida.", 403);
  const profile = await authorizedProfile();
  if (!profile) return error("Não autorizado.", 401);
  if (storageMode() === "disabled") return error("Armazenamento não configurado.", 503);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return error("JSON inválido.", 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return error("Requisição inválida.", 400);
  const body = parsed.data;

  if (body.action === "sign") {
    const limit = await consumeRateLimit(`upload:sign:${profile.id}`, SIGN_LIMIT.max, SIGN_LIMIT.windowMs);
    if (!limit.allowed) return error(`Muitos envios seguidos. Tente novamente em ${limit.retryAfter}s.`, 429);

    const mime = normalizeMime(body.contentType);
    if (!mime || !ALLOWED_BY_KIND[body.kind].includes(mime)) {
      return error("Tipo de arquivo não permitido para este campo.", 415);
    }
    const maxBytes = maxBytesFor(mime);
    if (body.size > maxBytes) {
      return error(`Arquivo excede o limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`, 413);
    }
    const key = buildObjectKey(body.kind, mime);
    const token = signUploadToken(profile.id, body.kind, key);
    const target = await createUploadTarget(key, mime, body.size, token);
    return NextResponse.json({ key, token, ...target }, { headers: { "Cache-Control": "no-store" } });
  }

  // commit — posse primeiro: sem o token emitido para este perfil/tipo, a chave não é tocada (nem apagada).
  if (!isValidObjectKey(body.key, body.kind)) return error("Chave inválida.", 400);
  if (!verifyUploadToken(body.token, profile.id, body.kind, body.key)) return error("Upload não autorizado.", 403);

  // Preparado (stage): só valida e devolve a URL; a faixa recebe o arquivo ao salvar (saveTracks).
  const isTrackMedia = (body.kind === "audio" || body.kind === "audioCover") && !body.stage;
  const track =
    isTrackMedia && body.trackId
      ? await prisma.track.findFirst({ where: { id: body.trackId, profileId: profile.id } })
      : null;
  if (isTrackMedia && !track) {
    // O arquivo é do próprio usuário (token válido): sem faixa para recebê-lo, vira órfão e sai do bucket.
    await deleteObject(body.key);
    return error("Música não encontrada.", 404);
  }

  const inspected = await inspectUpload(body.key, body.kind);
  if (inspected.status === "missing") return error("Arquivo não encontrado no armazenamento.", 404);
  if (inspected.status === "invalid") {
    await deleteObject(body.key);
    return error("Conteúdo do arquivo não corresponde a um formato permitido.", 422);
  }
  const sniffed = inspected.mime;

  const url = publicUrlFor(body.key);
  if (body.stage) {
    // Preparado: o painel mostra a prévia e guarda chave + token até a pessoa salvar ou descartar.
    return NextResponse.json(
      {
        url,
        key: body.key,
        token: body.token,
        backgroundType: body.kind === "background" ? backgroundTypeFor(sniffed) : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const data: Record<string, unknown> = {};

  if (track && (body.kind === "audio" || body.kind === "audioCover")) {
    const field = TRACK_FIELD_BY_KIND[body.kind];
    // Commit repetido com a mesma chave apagaria o arquivo que acabou de ser gravado.
    if (track[field] === url) return error("Este arquivo já foi salvo.", 409);
    await prisma.track.update({ where: { id: track.id }, data: { [field]: url } });
    await deleteByPublicUrl(track[field]);
  } else if (body.kind === "background" || body.kind === "avatar" || body.kind === "cursor") {
    const field = PROFILE_FIELD_BY_KIND[body.kind];
    if (profile[field] === url) return error("Este arquivo já foi salvo.", 409);
    data[field] = url;
    if (body.kind === "background") data.backgroundType = backgroundTypeFor(sniffed);
    await prisma.profile.update({ where: { id: profile.id }, data });
    await deleteByPublicUrl(profile[field]);
  }

  revalidateProfilePages(profile.username);
  return NextResponse.json(
    { url, backgroundType: data.backgroundType ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Driver local de desenvolvimento: recebe o arquivo quando o R2 não está configurado. */
export async function PUT(request: NextRequest) {
  if (storageMode() !== "local") return error("Não encontrado.", 404);
  if (!isSameOrigin(request)) return error("Origem não permitida.", 403);
  const profile = await authorizedProfile();
  if (!profile) return error("Não autorizado.", 401);

  const key = request.nextUrl.searchParams.get("key") ?? "";
  const kind = kindFromKey(key);
  if (!kind) return error("Chave inválida.", 400);
  if (!verifyUploadToken(request.nextUrl.searchParams.get("token"), profile.id, kind, key)) {
    return error("Upload não autorizado.", 403);
  }

  // Limite da categoria da própria chave (imagens: 20 MB), não o maior limite (vídeo) para tudo.
  const mime = mimeFromKey(key);
  if (!mime) return error("Chave inválida.", 400);
  const maxBytes = maxBytesFor(mime);

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isInteger(declaredLength) || declaredLength <= 0 || declaredLength > maxBytes) {
    return error("Tamanho inválido.", 413);
  }

  const data = new Uint8Array(await request.arrayBuffer());
  if (data.byteLength !== declaredLength) return error("Tamanho inválido.", 413);

  try {
    await writeLocalObject(key, data);
  } catch {
    return error("Falha ao gravar arquivo.", 409);
  }
  return new NextResponse(null, { status: 200 });
}
