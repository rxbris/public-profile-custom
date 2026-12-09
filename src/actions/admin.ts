"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { EmailRequiredError, getAuthorizedProfile, requireAuth, UnauthorizedError } from "@/lib/auth";
import { runAction } from "@/lib/action-utils";
import { nextNameChangeAt } from "@/lib/display-name";
import {
  backgroundTypeFor,
  deleteByPublicUrl,
  deleteObject,
  inspectUpload,
  isValidObjectKey,
  publicUrlFor,
  verifyUploadToken,
} from "@/lib/storage";
import { BACKGROUND_EFFECTS } from "@/lib/background-effects";
import { revalidateProfilePages } from "@/lib/revalidate";
import {
  fieldErrorsOf,
  profileUpdateSchema,
  socialLinksSaveSchema,
  stagedUploadSchema,
  tracksSaveSchema,
} from "@/lib/validators";
import { FREE_TRACKS, MAX_TRACKS, tracksLimit, type ActionResult, type AdminSocialLink, type AdminTrack, type UploadKind } from "@/types";

// Mídias do perfil: só entram pelo painel como arquivo preparado em /api/upload (posse verificada).
const PROFILE_MEDIA_KINDS = ["background", "avatar", "cursor"] as const;
const MEDIA_FIELD_BY_KIND: Record<(typeof PROFILE_MEDIA_KINDS)[number], "backgroundUrl" | "avatarUrl" | "customCursorUrl"> = {
  background: "backgroundUrl",
  avatar: "avatarUrl",
  cursor: "customCursorUrl",
};
/** Tudo que o painel envia como arquivo preparado (e que "Redefinir" pode descartar). */
const STAGEABLE_KINDS = [...PROFILE_MEDIA_KINDS, "audio", "audioCover"] as const;

/**
 * Executa `fn` numa transação com um lock exclusivo por perfil (advisory lock do PostgreSQL, liberado
 * no fim da transação). Serializa "conta → calcula posição → cria" entre requisições simultâneas.
 */
function withProfileLock<T>(profileId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    // Tagged template: o valor vai como parâmetro ($1), nunca concatenado no SQL.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${profileId}))`;
    return fn(tx);
  });
}

/**
 * Camada 3: toda mutação passa por aqui — sessão válida + perfil do próprio usuário + e-mail confirmado
 * (conta antiga sem e-mail entra sem código: até cadastrar um, só pode fazer isso, nada do painel).
 */
async function authorizedProfile() {
  const auth = await getAuthorizedProfile();
  if (!auth) throw new UnauthorizedError();
  if (!auth.session.email) throw new EmailRequiredError();
  return auth;
}

async function authorizedProfileId(): Promise<string> {
  return (await authorizedProfile()).profile.id;
}

function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return runAction("admin action", fn);
}

/** Perfil do usuário logado (/<usuário>) e o painel. A sessão é memoizada: não repete a consulta. */
async function revalidateAll(): Promise<void> {
  revalidateProfilePages((await requireAuth()).username);
}

export async function updateProfile(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const profileId = await authorizedProfileId();
    const parsed = profileUpdateSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os campos destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }

    const data = parsed.data;

    // Discord e atividade manual são exclusivos. O schema só enxerga o payload (parcial); aqui a regra
    // é aplicada contra o estado salvo, para nenhuma combinação de campos omitidos burlá-la.
    if (data.showDiscordStatus === true) data.manualActivityType = null;
    if (data.manualActivityType) {
      data.showDiscordStatus = false;
      if (!("manualStatusText" in data)) {
        const current = await prisma.profile.findUnique({ where: { id: profileId }, select: { manualStatusText: true } });
        if (!current?.manualStatusText) {
          return {
            ok: false,
            error: "Verifique os campos destacados.",
            fieldErrors: { manualStatusText: ["Informe o texto da atividade manual."] },
          };
        }
      }
    }

    // Nome de exibição: Membros só trocam a cada 14 dias (Premium/Ultra, quando quiserem). Mandar o
    // mesmo nome de novo não conta como troca. O @usuário (login e aba do navegador) não muda aqui.
    let nameChangedAt: Date | undefined;
    if (data.displayName !== undefined) {
      const auth = await getAuthorizedProfile(); // memoizado: mesma consulta do authorizedProfileId
      if (auth && data.displayName !== auth.profile.displayName) {
        const next = nextNameChangeAt(auth.session.premium, auth.profile.displayNameChangedAt);
        if (next) {
          const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(next);
          return {
            ok: false,
            error: "Verifique os campos destacados.",
            fieldErrors: { displayName: [`Você poderá trocar o nome de exibição de novo em ${when}.`] },
          };
        }
        nameChangedAt = new Date();
      }
    }

    await prisma.profile.update({
      where: { id: profileId },
      data: nameChangedAt ? { ...data, displayNameChangedAt: nameChangedAt } : data,
    });

    await revalidateAll();
    return { ok: true, message: "Perfil atualizado." };
  });
}

// ---------------------------------------------------------------------------
// Aba Mídia: tudo é rascunho até "Salvar" (fundo, avatar, cursor, auréola e efeito de fundo)
// ---------------------------------------------------------------------------

/** null = remover a mídia; objeto = trocar pelo arquivo preparado. */
const mediaChangeSchema = z.union([z.null(), stagedUploadSchema]);
const mediaChangesSchema = z
  .object({
    background: mediaChangeSchema.optional(),
    avatar: mediaChangeSchema.optional(),
    cursor: mediaChangeSchema.optional(),
    hasHaloEffect: z.boolean().optional(),
    backgroundEffect: z.enum(BACKGROUND_EFFECTS).optional(),
  })
  .strict();

/**
 * Aplica de uma vez as mudanças da aba Mídia. Cada arquivo preparado é conferido de novo (posse pelo
 * token, chave do tipo certo, conteúdo pelos magic bytes) antes de entrar no perfil; só depois de
 * gravar, os arquivos substituídos ou removidos saem do armazenamento.
 */
export async function saveMediaChanges(input: unknown): Promise<ActionResult> {
  return run(async () => {
    const profileId = await authorizedProfileId();
    const parsed = mediaChangesSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Alterações inválidas." };
    const changes = parsed.data;

    const data: Prisma.ProfileUpdateInput = {};
    for (const kind of PROFILE_MEDIA_KINDS) {
      const change = changes[kind];
      if (change === undefined) continue;
      const field = MEDIA_FIELD_BY_KIND[kind];
      if (change === null) {
        data[field] = null;
        continue;
      }
      if (!isValidObjectKey(change.key, kind) || !verifyUploadToken(change.token, profileId, kind, change.key)) {
        return { ok: false, error: "O envio expirou. Envie o arquivo de novo." };
      }
      const inspected = await inspectUpload(change.key, kind);
      if (inspected.status !== "ok") return { ok: false, error: "Arquivo não encontrado ou inválido. Envie de novo." };
      data[field] = publicUrlFor(change.key);
      if (kind === "background") data.backgroundType = backgroundTypeFor(inspected.mime);
    }
    if (changes.hasHaloEffect !== undefined) data.hasHaloEffect = changes.hasHaloEffect;
    if (changes.backgroundEffect !== undefined) data.backgroundEffect = changes.backgroundEffect;
    if (Object.keys(data).length === 0) return { ok: true, message: "Nada para salvar." };

    const previous = await prisma.profile.findUnique({
      where: { id: profileId },
      select: { backgroundUrl: true, avatarUrl: true, customCursorUrl: true },
    });
    await prisma.profile.update({ where: { id: profileId }, data });

    // Depois de gravar: uma falha no armazenamento nunca deixa o perfil apontando para arquivo apagado.
    for (const kind of PROFILE_MEDIA_KINDS) {
      const field = MEDIA_FIELD_BY_KIND[kind];
      if (field in data && previous?.[field] && previous[field] !== data[field]) await deleteByPublicUrl(previous[field]);
    }

    await revalidateAll();
    return { ok: true, message: "Alterações salvas." };
  });
}

/** Confere um arquivo preparado (posse pelo token, chave do tipo certo, magic bytes). Devolve a URL pública. */
async function checkStagedUpload(
  profileId: string,
  kind: UploadKind,
  file: { key: string; token: string },
): Promise<string | null> {
  if (!isValidObjectKey(file.key, kind) || !verifyUploadToken(file.token, profileId, kind, file.key)) return null;
  const inspected = await inspectUpload(file.key, kind);
  return inspected.status === "ok" ? publicUrlFor(file.key) : null;
}

/** "Redefinir" com um arquivo preparado e não salvo: tira o arquivo do armazenamento. */
export async function discardStagedUpload(kind: unknown, input: unknown): Promise<ActionResult> {
  return run(async () => {
    const profileId = await authorizedProfileId();
    const parsedKind = z.enum(STAGEABLE_KINDS).safeParse(kind);
    const parsed = stagedUploadSchema.safeParse(input);
    if (!parsedKind.success || !parsed.success) return { ok: false, error: "Arquivo inválido." };
    const { key, token } = parsed.data;
    const uploadKind = parsedKind.data;
    // Só com o token de posse; e nunca um arquivo que já está em uso no perfil ou numa música.
    if (!isValidObjectKey(key, uploadKind) || !verifyUploadToken(token, profileId, uploadKind, key)) {
      return { ok: true };
    }
    const url = publicUrlFor(key);
    let inUse: boolean;
    if (uploadKind === "audio" || uploadKind === "audioCover") {
      const where = uploadKind === "audio" ? { profileId, audioUrl: url } : { profileId, coverUrl: url };
      inUse = (await prisma.track.count({ where })) > 0;
    } else {
      const field = MEDIA_FIELD_BY_KIND[uploadKind];
      const current = await prisma.profile.findUnique({
        where: { id: profileId },
        select: { backgroundUrl: true, avatarUrl: true, customCursorUrl: true },
      });
      inUse = current?.[field] === url;
    }
    if (!inUse) await deleteObject(key);
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Aba Redes: a lista inteira é salva de uma vez pela barra "Salvar"
// ---------------------------------------------------------------------------

const SOCIAL_LINK_SELECT = { id: true, platform: true, label: true, url: true, iconName: true, isActive: true } as const;

/**
 * Substitui as redes do perfil pela lista enviada (na ordem do card): atualiza as que já existiam, cria
 * as novas e apaga as que saíram. Tudo numa transação, sob o lock do perfil.
 */
export async function saveSocialLinks(input: unknown): Promise<ActionResult<AdminSocialLink[]>> {
  return run(async () => {
    const profileId = await authorizedProfileId();
    const parsed = socialLinksSaveSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Verifique os links destacados.", fieldErrors: fieldErrorsOf(parsed.error) };
    }
    const links = parsed.data;

    const saved = await withProfileLock(profileId, async (tx) => {
      const current = await tx.socialLink.findMany({ where: { profileId }, select: { id: true } });
      const owned = new Set(current.map((l) => l.id));
      if (links.some((l) => l.id && !owned.has(l.id))) return null;
      const kept = new Set(links.flatMap((l) => (l.id ? [l.id] : [])));
      await tx.socialLink.deleteMany({ where: { profileId, id: { notIn: [...kept] } } });

      const out: AdminSocialLink[] = [];
      for (const [orderIndex, link] of links.entries()) {
        const data = { label: link.label, url: link.url, isActive: link.isActive, orderIndex };
        out.push(
          link.id
            ? await tx.socialLink.update({ where: { id: link.id, profileId }, data, select: SOCIAL_LINK_SELECT })
            : await tx.socialLink.create({
                data: { ...data, profileId, platform: link.platform, iconName: link.platform },
                select: SOCIAL_LINK_SELECT,
              }),
        );
      }
      return out;
    });
    if (!saved) return { ok: false, error: "Um dos links não existe mais. Recarregue a página." };

    await revalidateAll();
    return { ok: true, data: saved, message: "Redes salvas." };
  });
}

// ---------------------------------------------------------------------------
// Gerenciador de áudio: playlist e "embaralhar" salvos junto com a aba Mídia
// ---------------------------------------------------------------------------

/**
 * Substitui a playlist pela lista enviada (na ordem). Arquivos novos chegam preparados (stage) e são
 * conferidos aqui; os arquivos de faixas removidas ou trocadas saem do armazenamento depois de gravar.
 */
export async function saveTracks(input: unknown): Promise<ActionResult<AdminTrack[]>> {
  return run(async () => {
    const auth = await authorizedProfile();
    const profileId = auth.profile.id;
    const parsed = tracksSaveSchema.safeParse(input);
    if (!parsed.success) {
      const first = parsed.error.issues[0]?.message;
      return { ok: false, error: first ? `Áudios: ${first}` : "Áudios inválidos." };
    }
    const { tracks, shuffleTracks } = parsed.data;
    // Sem Premium: até 2 músicas. Quem perdeu o Premium com mais faixas só salva depois de tirar as sobras.
    if (tracks.length > tracksLimit(auth.session.premium)) {
      return { ok: false, error: `Sem Premium, o player aceita até ${FREE_TRACKS} músicas. Assine para usar até ${MAX_TRACKS}.` };
    }

    // Arquivos preparados: conferidos antes da transação (leitura do armazenamento).
    const files: { audioUrl?: string; coverUrl?: string | null }[] = [];
    for (const t of tracks) {
      const f: { audioUrl?: string; coverUrl?: string | null } = {};
      if (t.audio) {
        const url = await checkStagedUpload(profileId, "audio", t.audio);
        if (!url) return { ok: false, error: "O envio de um áudio expirou. Envie o arquivo de novo." };
        f.audioUrl = url;
      }
      if (t.cover === null) f.coverUrl = null;
      else if (t.cover) {
        const url = await checkStagedUpload(profileId, "audioCover", t.cover);
        if (!url) return { ok: false, error: "O envio de uma capa expirou. Envie a imagem de novo." };
        f.coverUrl = url;
      }
      files.push(f);
    }

    const result = await withProfileLock(profileId, async (tx) => {
      const current = await tx.track.findMany({
        where: { profileId },
        select: { id: true, audioUrl: true, coverUrl: true },
      });
      const byId = new Map(current.map((t) => [t.id, t]));
      if (tracks.some((t) => t.id && !byId.has(t.id))) return null;

      const kept = new Set(tracks.flatMap((t) => (t.id ? [t.id] : [])));
      const replaced: (string | null)[] = [];
      const gone = current.filter((t) => !kept.has(t.id));
      if (gone.length > 0) {
        await tx.track.deleteMany({ where: { profileId, id: { in: gone.map((t) => t.id) } } });
        for (const t of gone) replaced.push(t.audioUrl, t.coverUrl);
      }

      const saved: AdminTrack[] = [];
      for (const [orderIndex, t] of tracks.entries()) {
        const f = files[orderIndex];
        const data = {
          title: t.title,
          artist: t.artist,
          orderIndex,
          ...(f.audioUrl !== undefined && { audioUrl: f.audioUrl }),
          ...(f.coverUrl !== undefined && { coverUrl: f.coverUrl }),
        };
        const select = { id: true, title: true, artist: true, audioUrl: true, coverUrl: true } as const;
        let row;
        if (t.id) {
          const prev = byId.get(t.id)!;
          if (f.audioUrl !== undefined && prev.audioUrl !== f.audioUrl) replaced.push(prev.audioUrl);
          if (f.coverUrl !== undefined && prev.coverUrl !== f.coverUrl) replaced.push(prev.coverUrl);
          row = await tx.track.update({ where: { id: t.id, profileId }, data, select });
        } else {
          row = await tx.track.create({ data: { ...data, profileId }, select });
        }
        saved.push({ ...row, title: row.title ?? "", artist: row.artist ?? "" });
      }
      await tx.profile.update({ where: { id: profileId }, data: { shuffleTracks } });
      return { saved, replaced };
    });
    if (!result) return { ok: false, error: "Uma das músicas não existe mais. Recarregue a página." };

    // Depois de gravar: uma falha no armazenamento nunca deixa uma faixa apontando para arquivo apagado.
    for (const url of result.replaced) await deleteByPublicUrl(url);

    await revalidateAll();
    return { ok: true, data: result.saved, message: "Áudios salvos." };
  });
}
