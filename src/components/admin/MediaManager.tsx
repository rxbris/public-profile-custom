"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Check,
  ChevronDown,
  FolderPen,
  WandSparkles,
  ImageUp,
  Info,
  Loader2,
  Music,
  Music2,
  Pencil,
  Trash,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PremiumIcon } from "@/components/icons/WidgetIcons";
import { discardStagedUpload, saveMediaChanges, saveTracks } from "@/actions/admin";
import { MB, acceptFor, maxBytesFor, mimeOfFile } from "@/lib/media-rules";
import { cn, formatTime } from "@/lib/utils";
import { CURSOR_DISPLAY_PX, CustomCursor } from "@/components/public/CustomCursor";
import { NoticeLine, Switch } from "./AdminControls";
import { inputClass, type Notice } from "./ui";
import { useAdminTab } from "./AdminTabs";
import { AppearanceEditors, useLeaveGuard } from "./CardAppearance";
import { BackgroundEffect } from "@/components/public/BackgroundEffect";
import {
  BACKGROUND_EFFECTS,
  BACKGROUND_EFFECT_INFO,
  type BackgroundEffect as BackgroundEffectId,
} from "@/lib/background-effects";
import type { CardSurface, PresenceSurface } from "@/lib/card-surface";
import { FREE_TRACKS, MAX_TRACKS, tracksLimit, type ActionResult, type AdminTrack, type BackgroundKind, type UploadKind } from "@/types";

type Media = {
  backgroundType: BackgroundKind;
  backgroundUrl: string | null;
  backgroundEffect: BackgroundEffectId;
  avatarUrl: string | null;
  hasHaloEffect: boolean;
  customCursorUrl: string | null;
};

const BACKGROUND_HINT = "MP4/WebM até 30 MB · JPG/PNG/WebP/GIF até 20 MB";
/** Acima disso o vídeo de fundo ainda é aceito, mas o painel avisa que vai pesar para quem visita. */
const LIGHT_VIDEO_MB = 15;

// Limites e tipos vêm de @/lib/media-rules, o mesmo módulo que a rota /api/upload usa para validar.
function clientLimit(file: File): number {
  return maxBytesFor(mimeOfFile(file));
}

/**
 * Redesenha a imagem num canvas com o maior lado limitado a `maxDim` (sem ampliar) e a exporta em `type`.
 * Devolve null (o chamador mantém o original) quando `keep(scale)` diz que não vale a pena ou algo falha.
 */
async function redrawImage(
  file: File,
  opts: { maxDim: number; type: "image/png" | "image/webp"; quality?: number; keep: (scale: number) => boolean },
): Promise<{ blob: Blob; scale: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, opts.maxDim / Math.max(bitmap.width, bitmap.height));
      if (opts.keep(scale)) return null;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, opts.type, opts.quality));
      return blob ? { blob, scale } : null;
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

const renamed = (file: File, blob: Blob, ext: string, type: string) =>
  new File([blob], file.name.replace(/\.[^.]*$/, "") + ext, { type });

/**
 * PNG de cursor maior que 32×32 é reduzido (mantendo a proporção) antes do envio: assim o perfil
 * usa o cursor nativo do sistema, sem atraso. GIF/WebP vão como estão para não perder a animação.
 * Se não der para processar, envia o original (o perfil limita a 32 px na exibição de qualquer jeito).
 */
async function shrinkCursor(file: File): Promise<File> {
  if (mimeOfFile(file) !== "image/png") return file;
  const out = await redrawImage(file, { maxDim: CURSOR_DISPLAY_PX, type: "image/png", keep: (scale) => scale === 1 });
  return out ? renamed(file, out.blob, ".png", "image/png") : file;
}

/**
 * Redimensiona e comprime avatar/capa estáticos (JPG/PNG/WebP) para WebP antes do upload:
 * reduz arquivos de vários MB para dezenas de KB sem perda perceptível e preserva GIFs animados.
 */
async function optimizeImageUpload(file: File, maxDim: number): Promise<File> {
  const mime = mimeOfFile(file);
  if (mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/webp") return file;
  const out = await redrawImage(file, {
    maxDim,
    type: "image/webp",
    quality: 0.86,
    // Já está compacto e dentro das dimensões: mantém o original.
    keep: (scale) => scale === 1 && file.size <= 120 * 1024,
  });
  if (!out || (out.scale === 1 && out.blob.size >= file.size)) return file;
  return renamed(file, out.blob, ".webp", "image/webp");
}

/** Fluxo seguro: sign (servidor valida tipo/tamanho) -> PUT direto com progresso -> commit (servidor valida magic bytes). */
/** Resposta do commit com `stage: true`: a mídia ainda não está no perfil (só entra ao salvar). */
export type StagedUpload = { url: string; key: string; token: string; backgroundType: BackgroundKind | null };

async function uploadFile(
  kind: UploadKind,
  file: File,
  onProgress: (pct: number) => void,
  trackId?: string,
  stage = false,
): Promise<StagedUpload | null> {
  const signRes = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "sign", kind, contentType: mimeOfFile(file), size: file.size }),
  });
  const sign = (await signRes.json()) as {
    key?: string;
    token?: string;
    url?: string;
    headers?: Record<string, string>;
    error?: string;
  };
  if (!signRes.ok || !sign.key || !sign.token || !sign.url) throw new Error(sign.error ?? "Falha ao preparar upload.");

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", sign.url!);
    for (const [k, v] of Object.entries(sign.headers ?? {})) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Falha no envio do arquivo.")));
    xhr.onerror = () => reject(new Error("Falha de rede no envio."));
    xhr.send(file);
  });

  const commitRes = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "commit", kind, key: sign.key, token: sign.token, trackId, stage }),
  });
  if (!commitRes.ok) {
    const body = (await commitRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Arquivo rejeitado.");
  }
  return stage ? ((await commitRes.json()) as StagedUpload) : null;
}

/**
 * Estado de upload por "slot": o tipo de mídia do perfil (ex.: "avatar") ou, para faixas,
 * "audio:<trackId>" / "audioCover:<trackId>" — assim cada música tem progresso e aviso próprios.
 */
function useUploader(onDone: (slot: string, staged: StagedUpload | null) => void) {
  const [progress, setProgress] = useState<Record<string, number | undefined>>({});
  const [notice, setNotice] = useState<Record<string, Notice>>({});

  /** `stage`: só prepara (fundo/avatar/cursor da aba Mídia); a mídia entra no perfil ao salvar. */
  const upload = async (slot: string, kind: UploadKind, original: File, trackId?: string, stage = false) => {
    setNotice((n) => ({ ...n, [slot]: null }));
    const file =
      kind === "cursor"
        ? await shrinkCursor(original)
        : kind === "avatar" || kind === "audioCover"
          ? await optimizeImageUpload(original, kind === "avatar" ? 512 : 320)
          : original;
    if (file.size > clientLimit(file)) {
      setNotice((n) => ({ ...n, [slot]: { kind: "error", text: `Arquivo excede ${clientLimit(file) / MB} MB.` } }));
      return;
    }
    setProgress((p) => ({ ...p, [slot]: 0 }));
    try {
      const staged = await uploadFile(kind, file, (pct) => setProgress((p) => ({ ...p, [slot]: pct })), trackId, stage);
      setNotice((n) => ({ ...n, [slot]: { kind: "ok", text: stage ? "Pronto. Salve para aplicar." : "Enviado." } }));
      onDone(slot, staged);
    } catch (err) {
      setNotice((n) => ({ ...n, [slot]: { kind: "error", text: err instanceof Error ? err.message : "Erro no upload." } }));
    } finally {
      setProgress((p) => ({ ...p, [slot]: undefined }));
    }
  };

  return { progress, notice, setNotice, upload };
}

type Uploader = ReturnType<typeof useUploader>;
const PROFILE_MEDIA_KINDS = ["background", "avatar", "cursor"] as const;
type ProfileMediaKind = (typeof PROFILE_MEDIA_KINDS)[number];
const isProfileMediaKind = (v: string): v is ProfileMediaKind => (PROFILE_MEDIA_KINDS as readonly string[]).includes(v);
const MEDIA_URL_FIELD = {
  background: "backgroundUrl",
  avatar: "avatarUrl",
  cursor: "customCursorUrl",
} as const satisfies Record<ProfileMediaKind, keyof Media>;

/**
 * Rascunho da aba Mídia. Mídia: ausente = sem mudança; null = remover; StagedUpload = trocar pelo arquivo
 * preparado. Auréola e efeito: ausente = sem mudança.
 */
type MediaDraft = Partial<Record<ProfileMediaKind, StagedUpload | null>> & {
  hasHaloEffect?: boolean;
  backgroundEffect?: BackgroundEffectId;
};

/** O que a aba mostra: o que está salvo com o rascunho por cima. */
function applyDraft(media: Media, draft: MediaDraft): Media {
  const view = { ...media };
  for (const kind of PROFILE_MEDIA_KINDS) {
    const change = draft[kind];
    if (change === undefined) continue;
    view[MEDIA_URL_FIELD[kind]] = change?.url ?? null;
    if (kind === "background" && change?.backgroundType) view.backgroundType = change.backgroundType;
  }
  if (draft.hasHaloEffect !== undefined) view.hasHaloEffect = draft.hasHaloEffect;
  if (draft.backgroundEffect !== undefined) view.backgroundEffect = draft.backgroundEffect;
  return view;
}

/** Só o que difere do salvo, no formato de saveMediaChanges (voltar ao valor salvo não conta). */
function draftChanges(media: Media, draft: MediaDraft) {
  const out: Partial<Record<ProfileMediaKind, { key: string; token: string } | null>> & {
    hasHaloEffect?: boolean;
    backgroundEffect?: BackgroundEffectId;
  } = {};
  for (const kind of PROFILE_MEDIA_KINDS) {
    const change = draft[kind];
    if (change === undefined) continue;
    if (change === null) {
      if (media[MEDIA_URL_FIELD[kind]]) out[kind] = null;
    } else out[kind] = { key: change.key, token: change.token };
  }
  if (draft.hasHaloEffect !== undefined && draft.hasHaloEffect !== media.hasHaloEffect) out.hasHaloEffect = draft.hasHaloEffect;
  if (draft.backgroundEffect !== undefined && draft.backgroundEffect !== media.backgroundEffect) {
    out.backgroundEffect = draft.backgroundEffect;
  }
  return out;
}

/** Tudo que a aba prepara antes de salvar (mídias do perfil e arquivos das músicas). */
type StageKind = ProfileMediaKind | "audio" | "audioCover";

/**
 * Música no rascunho do gerenciador de áudio. `key` = id da faixa salva ou "new-N" para uma nova.
 * `audio`/`cover`: arquivo preparado que troca o salvo; cover null = remover a capa salva.
 */
type TrackDraft = {
  key: string;
  id: string | null;
  title: string;
  artist: string;
  audioUrl: string | null;
  coverUrl: string | null;
  audio?: StagedUpload;
  cover?: StagedUpload | null;
};

const trackFromServer = (t: AdminTrack): TrackDraft => ({ key: t.id, ...t });

/** Mesma playlist que a salva (ordem, textos e nenhum arquivo trocado)? */
const sameTracks = (a: TrackDraft[], b: TrackDraft[]) =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i];
    return (
      x.id === y.id &&
      x.title.trim() === y.title.trim() &&
      x.artist.trim() === y.artist.trim() &&
      x.audio === undefined &&
      x.cover === undefined
    );
  });

/** Extensão do arquivo a partir da URL pública (ex.: ".MP4"), para o selo do tile. */
function extensionOf(url: string | null): string | null {
  if (!url) return null;
  const ext = url.split(/[?#]/)[0].split("/").pop()?.split(".").pop();
  return ext && ext.length <= 5 ? `.${ext.toUpperCase()}` : null;
}

export default function MediaManager({
  media,
  tracks,
  shuffleTracks,
  cardSurface,
  presenceSurface,
  storageEnabled,
  premium,
}: {
  media: Media;
  tracks: AdminTrack[];
  shuffleTracks: boolean;
  cardSurface: CardSurface;
  presenceSurface: PresenceSurface;
  storageEnabled: boolean;
  /** Premium da própria conta: até 6 músicas (2 sem) e a auréola. */
  premium: boolean;
}) {
  const [, selectTab] = useAdminTab();
  // Rascunho da aba: nada aqui vai para o perfil até "Salvar" na barra flutuante (com o card e o Discord).
  const [draft, setDraft] = useState<MediaDraft>({});
  // Todo arquivo preparado nesta edição. Ao salvar ou redefinir, os que não ficaram no perfil saem do
  // armazenamento (trocou o fundo duas vezes antes de salvar: o primeiro arquivo é apagado).
  const [stagedFiles, setStagedFiles] = useState<{ kind: StageKind; key: string; token: string }[]>([]);
  const trackStaged = (kind: StageKind, staged: StagedUpload) =>
    setStagedFiles((list) => [...list, { kind, key: staged.key, token: staged.token }]);

  const stageMedia = (kind: ProfileMediaKind, staged: StagedUpload) => {
    setDraft((d) => ({ ...d, [kind]: staged }));
    trackStaged(kind, staged);
  };

  // Playlist e "embaralhar": também rascunho. `afterSave` guarda o que o último "Salvar" devolveu até
  // o servidor mandar a versão nova (router.refresh); um rascunho nunca é apagado por essa atualização.
  const [afterSave, setAfterSave] = useState<{ source: AdminTrack[]; tracks: AdminTrack[]; shuffle: boolean } | null>(null);
  const fresh = afterSave?.source === tracks ? afterSave : null;
  const savedTracks = (fresh?.tracks ?? tracks).map(trackFromServer);
  const savedShuffle = fresh?.shuffle ?? shuffleTracks;
  const [trackDraft, setTrackDraft] = useState<TrackDraft[] | null>(null);
  const [shuffleDraft, setShuffleDraft] = useState<boolean | null>(null);
  const viewTracks = trackDraft ?? savedTracks;
  const viewShuffle = shuffleDraft ?? savedShuffle;
  const tracksDirty = (trackDraft !== null && !sameTracks(trackDraft, savedTracks)) || viewShuffle !== savedShuffle;
  const newTrackSeq = useRef(0);

  const editTracks = (fn: (list: TrackDraft[]) => TrackDraft[]) => setTrackDraft((d) => fn(d ?? savedTracks));
  const patchTrack = (key: string, data: Partial<TrackDraft>) =>
    editTracks((list) => list.map((t) => (t.key === key ? { ...t, ...data } : t)));
  const audioEditor: AudioEditor = {
    tracks: viewTracks,
    shuffle: viewShuffle,
    setShuffle: setShuffleDraft,
    add: (staged, title) => {
      trackStaged("audio", staged);
      const key = `new-${++newTrackSeq.current}`;
      editTracks((list) => [
        ...list,
        { key, id: null, title, artist: "", audioUrl: staged.url, coverUrl: null, audio: staged },
      ]);
      return key;
    },
    patch: patchTrack,
    remove: (key) => editTracks((list) => list.filter((t) => t.key !== key)),
    removeCover: (key) => {
      const saved = savedTracks.find((t) => t.key === key);
      // Capa salva: marca para remover. Só uma capa preparada: volta a não ter mudança.
      patchTrack(key, saved?.coverUrl ? { cover: null, coverUrl: null } : { cover: undefined, coverUrl: null });
    },
  };

  /** Apaga os arquivos preparados que não estão em `keep` (chaves que agora fazem parte do perfil). */
  const dropStagedFiles = (keep: Set<string>) => {
    for (const f of stagedFiles) {
      if (!keep.has(f.key)) void discardStagedUpload(f.kind, { key: f.key, token: f.token });
    }
    setStagedFiles([]);
  };

  // Slots: "background"/"avatar"/"cursor" ou "audio:<key>"/"audioCover:<key>" (arquivo de uma música).
  const uploader = useUploader((slot, staged) => {
    if (!staged) return;
    if (isProfileMediaKind(slot)) return stageMedia(slot, staged);
    const [kind, key] = slot.split(":");
    if (kind === "audio") {
      trackStaged("audio", staged);
      patchTrack(key, { audio: staged, audioUrl: staged.url });
    } else if (kind === "audioCover") {
      trackStaged("audioCover", staged);
      patchTrack(key, { cover: staged, coverUrl: staged.url });
    }
  });
  const { progress, notice, setNotice, upload } = uploader;
  const [audioOpen, setAudioOpen] = useState(false);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const view = applyDraft(media, draft);
  const effectBadge =
    view.backgroundEffect !== "none" ? BACKGROUND_EFFECT_INFO[view.backgroundEffect].label.toUpperCase() : null;

  const remove = (kind: ProfileMediaKind) => {
    setNotice((n) => ({ ...n, [kind]: null }));
    setDraft((d) => {
      // Nada salvo nesse campo: remover só desfaz o arquivo preparado.
      if (!media[MEDIA_URL_FIELD[kind]]) {
        const next = { ...d };
        delete next[kind];
        return next;
      }
      return { ...d, [kind]: null };
    });
  };

  const mediaChanges = draftChanges(media, draft);
  const mediaDirty = Object.keys(mediaChanges).length > 0;
  const mediaEditor = {
    dirty: mediaDirty || tracksDirty,
    save: async (): Promise<ActionResult> => {
      const keep = new Set<string>();
      if (mediaDirty) {
        const res = await saveMediaChanges(mediaChanges);
        if (!res.ok) return res;
        for (const k of PROFILE_MEDIA_KINDS) if (draft[k]) keep.add(draft[k].key);
        setDraft({});
      }
      if (tracksDirty) {
        const res = await saveTracks({
          tracks: viewTracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            ...(t.audio && { audio: { key: t.audio.key, token: t.audio.token } }),
            ...(t.cover !== undefined && { cover: t.cover && { key: t.cover.key, token: t.cover.token } }),
          })),
          shuffleTracks: viewShuffle,
        });
        // A mídia acima já foi salva: os arquivos dela ficam (o servidor nunca apaga um arquivo em uso).
        if (!res.ok) return res;
        for (const t of viewTracks) {
          if (t.audio) keep.add(t.audio.key);
          if (t.cover) keep.add(t.cover.key);
        }
        setAfterSave({ source: tracks, tracks: res.data ?? [], shuffle: viewShuffle });
        setTrackDraft(null);
        setShuffleDraft(null);
      }
      dropStagedFiles(keep);
      setNotice({});
      return { ok: true };
    },
    discard: () => {
      dropStagedFiles(new Set());
      setDraft({});
      setTrackDraft(null);
      setShuffleDraft(null);
      setNotice({});
    },
  };

  const tileProps = (kind: ProfileMediaKind, url: string | null) => ({
    kind,
    badge: extensionOf(url),
    progress: progress[kind],
    notice: notice[kind] ?? null,
    onFile: (f: File) => void upload(kind, kind, f, undefined, true),
    onRemove: url ? () => remove(kind) : undefined,
    disabled: !storageEnabled,
  });

  const withFile = viewTracks.filter((t) => t.audioUrl).length;
  // Faixa sem arquivo (upload interrompido): não aparece na bio, então não conta como áudio.
  const pendingTracks = viewTracks.length - withFile;
  const audioBadge = [
    withFile > 0 && `${withFile} ${withFile === 1 ? "ÁUDIO" : "ÁUDIOS"}`,
    pendingTracks > 0 && `${pendingTracks} ${pendingTracks === 1 ? "PENDENTE" : "PENDENTES"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-3">
      {!storageEnabled && (
        <p className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          Armazenamento não configurado: defina as variáveis R2_* para habilitar uploads.
        </p>
      )}

      {/* Linha "Envio de mídias": no máximo 4 blocos por linha. */}
      <div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Plano de fundo: o clique abre o pop-up (trocar, remover e efeitos de fundo) */}
        <MediaTile
          {...tileProps("background", view.backgroundUrl)}
          onRemove={undefined}
          onOpen={() => setBackgroundOpen(true)}
          badge={[extensionOf(view.backgroundUrl), effectBadge].filter(Boolean).join(" · ") || null}
          title="Plano de fundo"
          hint={BACKGROUND_HINT}
        >
          {view.backgroundUrl &&
            (view.backgroundType === "VIDEO" ? (
              <video key={view.backgroundUrl} src={view.backgroundUrl} muted playsInline preload="metadata" className="size-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- preview de mídia do usuário
              <img src={view.backgroundUrl} alt="Plano de fundo atual" decoding="async" className="size-full object-cover" />
            ))}
        </MediaTile>

        {/* 2. Avatar */}
        <MediaTile
          {...tileProps("avatar", view.avatarUrl)}
          title="Avatar do perfil"
          hint="WebP/PNG/JPG/GIF até 20 MB"
          aside={
            premium ? (
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-neutral-400">
                Auréola
                <Switch
                  checked={view.hasHaloEffect}
                  onChange={(value) => setDraft((d) => ({ ...d, hasHaloEffect: value }))}
                  label="Auréola dourada"
                  size="sm"
                />
              </label>
            ) : (
              // Auréola é do Premium: sem ele, o atalho leva aos planos (a escolha salva fica guardada).
              <button
                type="button"
                onClick={() => selectTab("premium")}
                title="A auréola dourada é um recurso Premium"
                className="flex items-center gap-1.5 text-[11px] text-neutral-500 transition hover:text-amber-200"
              >
                <PremiumIcon className="size-3 text-amber-300" aria-hidden />
                Auréola · Premium
              </button>
            )
          }
        >
          {view.avatarUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- preview de mídia do usuário
            <img src={view.avatarUrl} alt="Avatar atual" className="size-full object-cover" />
          )}
        </MediaTile>

        {/* 3. Áudio: o tile abre o gerenciador em pop-up */}
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex min-h-6 items-center">
            <h3 className="text-[15px] font-medium text-white">Áudio</h3>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setAudioOpen(true)}
              aria-haspopup="dialog"
              className="flex aspect-[9/4] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] text-neutral-400 transition hover:border-white/25 hover:bg-white/[0.06] hover:text-neutral-300"
            >
              <FolderPen className="size-7 text-white" aria-hidden />
              <span className="px-4 text-center text-xs">Clique para abrir o gerenciador de áudios</span>
            </button>
            {audioBadge && (
              <span className="pointer-events-none absolute top-2.5 right-2.5">
                <TileBadge>{audioBadge}</TileBadge>
              </span>
            )}
          </div>
        </div>

        {/* 4. Cursor */}
        <MediaTile
          {...tileProps("cursor", view.customCursorUrl)}
          title="Cursor personalizado"
          hint="PNG/GIF/WebP até 20 MB (ideal 32×32)"
          cursorUrl={view.customCursorUrl}
        >
          {view.customCursorUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- preview de mídia do usuário
            <img src={view.customCursorUrl} alt="Cursor atual" className="size-full object-cover" />
          )}
        </MediaTile>
      </div>

      {/* Aparência dos blocos do card público e, à parte, da caixa do Discord */}
      <AppearanceEditors
        card={cardSurface}
        presence={presenceSurface}
        background={{ type: view.backgroundType, url: view.backgroundUrl }}
        extra={mediaEditor}
      />

      {backgroundOpen && (
        <BackgroundDialog
          onClose={() => setBackgroundOpen(false)}
          media={view}
          progress={progress.background}
          notice={notice.background ?? null}
          disabled={!storageEnabled}
          onFile={(f) => void upload("background", "background", f, undefined, true)}
          onRemove={() => remove("background")}
          onEffect={(value) => setDraft((d) => ({ ...d, backgroundEffect: value }))}
        />
      )}

      {audioOpen && (
        <AudioManagerDialog
          onClose={() => setAudioOpen(false)}
          editor={audioEditor}
          storageEnabled={storageEnabled}
          uploader={uploader}
          limit={tracksLimit(premium)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tile de mídia (plano de fundo, avatar, cursor)
// ---------------------------------------------------------------------------

function MediaTile({
  kind,
  title,
  hint,
  badge,
  progress,
  notice,
  disabled,
  onFile,
  onRemove,
  onOpen,
  aside,
  cursorUrl,
  children,
}: {
  kind: UploadKind;
  title: string;
  hint: string;
  badge: string | null;
  progress: number | undefined;
  notice: Notice;
  disabled: boolean;
  onFile: (file: File) => void;
  onRemove?: () => void;
  /** Com isto, o clique no tile abre um pop-up (que cuida de enviar/trocar/remover) em vez do seletor de arquivo. */
  onOpen?: () => void;
  aside?: ReactNode;
  cursorUrl?: string | null;
  children?: ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const tileRef = useRef<HTMLDivElement>(null);
  const uploading = progress !== undefined;
  const hasMedia = Boolean(children);

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 className="truncate text-[15px] font-medium text-white">{title}</h3>
        {aside}
      </div>

      <div
        ref={tileRef}
        className="group relative aspect-[9/4] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/25"
      >
        {/* Prévia: o cursor enviado aparece ao passar o mouse sobre o quadro */}
        {cursorUrl && <CustomCursor url={cursorUrl} scopeRef={tileRef} />}
        <FileTriggerInput inputRef={inputRef} kind={kind} label={`Arquivo para ${title}`} onFile={onFile} />

        {/* Área clicável inteira: envia ou troca o arquivo */}
        <button
          type="button"
          onClick={() => (onOpen ? onOpen() : inputRef.current?.click())}
          disabled={(!onOpen && disabled) || uploading}
          aria-haspopup={onOpen ? "dialog" : undefined}
          title={onOpen ? `Gerenciar ${title.toLowerCase()} · ${hint}` : `${hasMedia ? "Trocar" : "Enviar"} ${title.toLowerCase()} · ${hint}`}
          aria-label={onOpen ? `Gerenciar ${title.toLowerCase()}` : `${hasMedia ? "Trocar" : "Enviar"} ${title.toLowerCase()}`}
          className="absolute inset-0 size-full disabled:cursor-not-allowed"
        >
          {hasMedia ? (
            <span className="block size-full">{children}</span>
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-2 px-4 text-center text-neutral-500 transition group-hover:text-neutral-300">
              <ImageUp className="size-6" aria-hidden />
              <span className="text-xs">Clique para enviar</span>
              <span className="text-[10px] text-neutral-600">{hint}</span>
            </span>
          )}
          {hasMedia && !uploading && (
            <span className="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
              {onOpen ? <WandSparkles className="size-4" aria-hidden /> : <Upload className="size-4" aria-hidden />}
              {onOpen ? "Trocar, remover e efeitos" : "Trocar arquivo"}
            </span>
          )}
        </button>

        {(badge || onRemove) && !uploading && (
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
            {badge && <TileBadge>{badge}</TileBadge>}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                disabled={disabled}
                aria-label={`Remover ${title.toLowerCase()}`}
                className="flex size-7 items-center justify-center rounded-full bg-neutral-950/80 text-red-400 backdrop-blur-sm transition hover:bg-neutral-900 hover:text-red-300 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        )}

        {uploading && <UploadOverlay progress={progress} label={title} />}
      </div>

      {notice && <NoticeLine notice={notice} />}
    </div>
  );
}

function TileBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-neutral-950/80 px-2.5 py-1 text-[11px] font-medium text-neutral-200 backdrop-blur-sm">
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Plano de fundo (pop-up): prévia, trocar, remover e efeitos de fundo
// ---------------------------------------------------------------------------

function BackgroundDialog({
  onClose,
  media,
  progress,
  notice,
  disabled,
  onFile,
  onRemove,
  onEffect,
}: {
  onClose: () => void;
  /** Mídia com o rascunho aplicado (o que vai para o perfil ao salvar). */
  media: Media;
  progress: number | undefined;
  notice: Notice;
  disabled: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  onEffect: (effect: BackgroundEffectId) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const effect = media.backgroundEffect;
  // Tamanho (MB) do último vídeo escolhido, quando passa do recomendado: vira um aviso abaixo dos botões.
  const [heavyVideoMb, setHeavyVideoMb] = useState<number | null>(null);
  const uploading = progress !== undefined;
  const hasMedia = Boolean(media.backgroundUrl);

  const pickFile = (file: File) => {
    const isVideo = mimeOfFile(file).startsWith("video/");
    setHeavyVideoMb(isVideo && file.size > LIGHT_VIDEO_MB * MB ? Math.round(file.size / MB) : null);
    onFile(file);
  };

  // <dialog> nativo: foco preso, Esc fecha e o fundo fica inerte. Montado apenas quando aberto.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const chooseEffect = (value: BackgroundEffectId) => {
    if (value !== effect) onEffect(value);
  };

  const requestClose = () => {
    if (!uploading) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(e) => uploading && e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && requestClose()}
      aria-labelledby="background-dialog-title"
      className="m-auto max-h-[88dvh] w-[min(92vw,36rem)] overflow-hidden rounded-[2rem] border border-white/10 bg-neutral-950/95 p-0 text-neutral-100 shadow-2xl shadow-black/60 backdrop:bg-black/75 open:animate-[dialog-in_260ms_cubic-bezier(0.22,1,0.36,1)] open:backdrop:animate-[backdrop-in_260ms_ease-out]"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between gap-3 px-6 pt-6">
          <h2 id="background-dialog-title" className="font-heading text-xl font-semibold text-white">
            Plano de fundo
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={uploading}
            title={uploading ? "Aguarde o envio terminar" : undefined}
            aria-label="Fechar"
            className="flex size-9 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-col gap-4 overflow-y-auto px-6 pt-4 pb-6">
          {/* Prévia: o fundo atual com o efeito escolhido por cima */}
          <div className="relative aspect-video shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900">
            {hasMedia ? (
              media.backgroundType === "VIDEO" ? (
                <video key={media.backgroundUrl} src={media.backgroundUrl!} muted loop autoPlay playsInline className="absolute inset-0 size-full object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- preview de mídia do usuário
                <img src={media.backgroundUrl!} alt="Plano de fundo atual" className="absolute inset-0 size-full object-cover" />
              )
            ) : (
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500">
                <ImageUp className="size-6" aria-hidden />
                <span className="text-xs">Nenhum plano de fundo enviado</span>
              </span>
            )}
            <div className="absolute inset-0 bg-black/30" />
            <BackgroundEffect effect={effect} />
            {uploading && <UploadOverlay progress={progress} label="plano de fundo" />}
          </div>

          {/* Trocar / remover */}
          <FileTriggerInput inputRef={inputRef} kind="background" label="Arquivo para o plano de fundo" onFile={pickFile} />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={disabled || uploading}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm font-medium text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="size-4" aria-hidden />
              {hasMedia ? "Trocar" : "Enviar"}
            </button>
            <button
              type="button"
              onClick={onRemove}
              disabled={!hasMedia || disabled || uploading}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300 transition hover:bg-red-500/15 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash className="size-4" aria-hidden />
              Remover
            </button>
          </div>
          <p className="-mt-1 text-center text-[11px] text-neutral-500">{BACKGROUND_HINT}</p>
          {/* Dica de desempenho para vídeo: quem visita baixa o arquivo inteiro, inclusive no celular */}
          <p className="flex items-start gap-2 rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100/90">
            <Info className="mt-0.5 size-3.5 shrink-0 text-amber-300" aria-hidden />
            <span>
              {heavyVideoMb !== null ? (
                <>
                  Esse vídeo tem <strong className="font-semibold text-amber-200">{heavyVideoMb} MB</strong>. Ele vai funcionar, mas
                  pode deixar seu perfil lento para quem abre pelo celular ou em internet fraca.{" "}
                </>
              ) : (
                <>Vídeo de fundo: quanto menor o arquivo, mais rápido seu perfil abre para quem visita. </>
              )}
              Recomendado: até {LIGHT_VIDEO_MB} MB, em 720p ou 1080p e com poucos segundos (ele fica em loop).
            </span>
          </p>
          {notice && <NoticeLine notice={notice} />}

          {/* Efeitos de fundo: menu que abre/fecha abaixo do botão */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setEffectsOpen((o) => !o)}
              aria-expanded={effectsOpen}
              aria-controls="background-effects-menu"
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-white/[0.04]"
            >
              <WandSparkles className="size-4 shrink-0 text-amber-300" aria-hidden />
              <span className="flex-1">
                <span className="block text-sm font-medium text-white">Efeitos de fundo</span>
                <span className="block text-xs text-neutral-400">{BACKGROUND_EFFECT_INFO[effect].label}</span>
              </span>
              <ChevronDown
                className={cn("size-4 text-neutral-400 transition duration-300", effectsOpen && "rotate-180")}
                aria-hidden
              />
            </button>

            <div
              id="background-effects-menu"
              role="radiogroup"
              aria-label="Efeitos de fundo"
              inert={!effectsOpen}
              className={cn(
                "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
                effectsOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="overflow-hidden">
                <ul className="grid grid-cols-1 gap-2 border-t border-white/10 p-2 sm:grid-cols-2">
                  {BACKGROUND_EFFECTS.map((id) => {
                    const info = BACKGROUND_EFFECT_INFO[id];
                    const selected = id === effect;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => chooseEffect(id)}
                          className={cn(
                            "flex h-full w-full items-center gap-3 rounded-xl border p-2 text-left transition",
                            selected ? "border-amber-300/40 bg-amber-300/10" : "border-transparent hover:bg-white/[0.06]",
                          )}
                        >
                          {/* Miniatura com o próprio efeito rodando */}
                          <span className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-neutral-600 via-neutral-800 to-neutral-950">
                            {/* Meia escala: na miniatura de 40px os flocos/gotas ficam visíveis */}
                            <BackgroundEffect effect={id} className="h-[200%] w-[200%] origin-top-left scale-50" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-white">{info.label}</span>
                            <span className="line-clamp-2 block text-[11px] leading-snug text-neutral-400">{info.description}</span>
                          </span>
                          {selected && <Check className="size-4 shrink-0 text-amber-300" aria-hidden />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------------------
// Gerenciador de áudio (pop-up)
// ---------------------------------------------------------------------------

/** O que o gerenciador de áudio edita: a playlist do rascunho da aba Mídia (nada é salvo daqui). */
type AudioEditor = {
  tracks: TrackDraft[];
  shuffle: boolean;
  setShuffle: (value: boolean) => void;
  /** Áudio novo já enviado (preparado): entra no fim da lista. Devolve a key da música. */
  add: (staged: StagedUpload, title: string) => string;
  patch: (key: string, data: Partial<TrackDraft>) => void;
  remove: (key: string) => void;
  removeCover: (key: string) => void;
};

function AudioManagerDialog({
  onClose,
  editor,
  storageEnabled,
  uploader,
  limit,
}: {
  onClose: () => void;
  editor: AudioEditor;
  storageEnabled: boolean;
  uploader: Uploader;
  /** Máximo de músicas do plano (2 sem Premium, 6 com). */
  limit: number;
}) {
  const { tracks } = editor;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [adding, setAdding] = useState<number | undefined>(undefined);
  const uploadingNew = adding !== undefined;

  // Fechar a aba no meio do envio perderia o arquivo: o navegador pede confirmação.
  useLeaveGuard(uploadingNew);

  /** Durante o envio de um novo áudio o pop-up não fecha (Esc, clique fora ou botão X). */
  const requestClose = () => {
    if (!uploadingNew) onClose();
  };

  // <dialog> nativo: foco preso, Esc fecha e o fundo fica inerte. Montado apenas quando aberto.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const selected = tracks.find((t) => t.key === selectedKey) ?? tracks.find((t) => t.audioUrl) ?? null;
  const full = tracks.length >= limit;

  /** Adicionar áudio = escolher o arquivo; ele é enviado (preparado) e entra na lista com o nome do arquivo. */
  const addFromFile = async (file: File) => {
    setNotice(null);
    if (file.size > clientLimit(file)) {
      setNotice({ kind: "error", text: `Arquivo excede ${clientLimit(file) / MB} MB.` });
      return;
    }
    setAdding(0);
    try {
      const staged = await uploadFile("audio", file, setAdding, undefined, true);
      if (!staged) throw new Error("Falha no envio do arquivo.");
      const key = editor.add(staged, file.name.replace(/\.[^.]+$/, "").slice(0, 60));
      setSelectedKey(key);
      setNotice({ kind: "ok", text: "Áudio adicionado. Salve para aplicar." });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Erro no upload." });
    } finally {
      setAdding(undefined);
    }
  };

  const removeTrack = (track: TrackDraft) => {
    if (editingKey === track.key) setEditingKey(null);
    if (selectedKey === track.key) setSelectedKey(null);
    editor.remove(track.key);
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(e) => uploadingNew && e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && requestClose()}
      aria-labelledby="audio-manager-title"
      className="m-auto max-h-[88dvh] w-[min(92vw,34rem)] overflow-hidden rounded-[2rem] border border-white/10 bg-neutral-950/95 p-0 text-neutral-100 shadow-2xl shadow-black/60 backdrop:bg-black/75 open:animate-[dialog-in_260ms_cubic-bezier(0.22,1,0.36,1)] open:backdrop:animate-[backdrop-in_260ms_ease-out]"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between gap-3 px-6 pt-6">
          <h2 id="audio-manager-title" className="font-heading text-xl font-semibold text-white">
            Gerenciador de áudio
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={uploadingNew}
            title={uploadingNew ? "Aguarde o envio terminar" : undefined}
            aria-label="Fechar gerenciador de áudio"
            className="flex size-9 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-col gap-4 overflow-y-auto px-6 pt-3 pb-6">
          <p className="text-sm text-neutral-300">
            Para ouvir um áudio, selecione-o clicando. As mudanças só valem depois de salvar na barra da aba.
          </p>

          {/* Prévia do áudio selecionado */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            {selected?.audioUrl ? (
              <div className="space-y-2">
                <p className="truncate text-xs text-neutral-400">
                  Tocando: <span className="text-neutral-200">{selected.title || "Sem título"}</span>
                </p>
                <audio key={selected.audioUrl} src={selected.audioUrl} controls preload="metadata" className="h-9 w-full" />
              </div>
            ) : (
              <p className="py-2 text-center text-xs text-neutral-500">Nenhum áudio para ouvir ainda.</p>
            )}
          </div>

          <section className="space-y-2.5">
            <h3 className="text-sm font-medium text-neutral-200">
              Áudios ({tracks.length}/{limit})
            </h3>
            {limit < MAX_TRACKS && (
              <p className="text-xs text-amber-200/80">
                No plano grátis o player tem até {FREE_TRACKS} músicas. Com o Premium, até {MAX_TRACKS}.
                {tracks.length > limit && ` Só as ${limit} primeiras tocam no perfil: remova as outras para salvar.`}
              </p>
            )}

            {tracks.length === 0 && (
              <p className="rounded-2xl border border-dashed border-white/10 py-6 text-center text-xs text-neutral-500">
                Nenhum áudio ainda. Use “Adicionar áudio” abaixo.
              </p>
            )}

            <ul className="space-y-2.5">
              {tracks.map((t, i) => (
                <TrackItem
                  key={t.key}
                  track={t}
                  index={i}
                  selected={t.key === selected?.key}
                  editing={t.key === editingKey}
                  storageEnabled={storageEnabled}
                  uploader={uploader}
                  editor={editor}
                  onSelect={() => setSelectedKey(t.key)}
                  onEdit={() => setEditingKey(editingKey === t.key ? null : t.key)}
                  onDelete={() => removeTrack(t)}
                />
              ))}
            </ul>
          </section>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-white">Embaralhar áudios</span>
              <span className="block text-xs text-neutral-400">
                Reproduz um áudio aleatório da sua lista sempre que alguém visitar sua página
              </span>
            </span>
            <input
              type="checkbox"
              checked={editor.shuffle}
              onChange={(e) => editor.setShuffle(e.target.checked)}
              className="size-5 shrink-0 cursor-pointer accent-amber-400"
            />
          </label>

          <FileTriggerInput
            inputRef={addInputRef}
            kind="audio"
            label="Arquivo do novo áudio"
            onFile={(file) => void addFromFile(file)}
          />
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            disabled={!storageEnabled || full || uploadingNew}
            className="relative flex items-center justify-center gap-2 overflow-hidden rounded-full bg-[#ecebe6] py-3 text-sm font-medium text-neutral-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploadingNew && (
              <span
                className="absolute inset-y-0 left-0 bg-amber-300/40 transition-[width]"
                style={{ width: `${adding}%` }}
                aria-hidden
              />
            )}
            <span className="relative flex items-center gap-2">
              {uploadingNew ? <Loader2 className="size-4 animate-spin" /> : <Music className="size-4" />}
              {uploadingNew ? `Enviando… ${adding}%` : full ? `Limite de ${limit} áudios` : "Adicionar áudio"}
            </span>
          </button>
          <p className="-mt-2 text-center text-[11px] text-neutral-500">MP3/OGG/M4A até 10 MB por áudio</p>

          {notice && <NoticeLine notice={notice} />}
        </div>
      </div>
    </dialog>
  );
}

/** Duração lida dos metadados do arquivo (não fica salva no banco). */
function useAudioDuration(url: string | null): string | null {
  const [duration, setDuration] = useState<{ url: string; value: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    const audio = new Audio();
    audio.preload = "metadata";
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration({ url, value: formatTime(audio.duration) });
    };
    audio.addEventListener("loadedmetadata", onMeta);
    audio.src = url;
    return () => {
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeAttribute("src");
      audio.load();
    };
  }, [url]);
  return duration && duration.url === url ? duration.value : null;
}

function TrackItem({
  track,
  index,
  selected,
  editing,
  storageEnabled,
  uploader,
  editor,
  onSelect,
  onEdit,
  onDelete,
}: {
  track: TrackDraft;
  index: number;
  selected: boolean;
  editing: boolean;
  storageEnabled: boolean;
  uploader: Uploader;
  editor: AudioEditor;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const duration = useAudioDuration(track.audioUrl);
  const subtitle = [track.artist, duration].filter(Boolean).join(" · ");

  return (
    <li
      className={cn(
        "rounded-2xl border bg-white/[0.03] transition",
        selected ? "border-amber-300/40 ring-1 ring-amber-300/25" : "border-white/10",
      )}
    >
      <div className="flex items-center gap-3 p-3">
        <button
          type="button"
          onClick={onSelect}
          disabled={!track.audioUrl}
          aria-pressed={selected}
          className="flex min-w-0 flex-1 items-center gap-4 text-left disabled:cursor-default"
        >
          <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/[0.06]">
            {track.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- capa enviada pelo usuário
              <img src={track.coverUrl} alt="" className="size-full object-cover" />
            ) : (
              <Music2 className="size-5 text-neutral-500" aria-hidden />
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-semibold text-white">{track.title || "Sem título"}</span>
            <span className="block truncate text-xs text-neutral-400">
              {track.audioUrl ? subtitle || "—" : <span className="text-red-300">Sem arquivo · não aparece na bio</span>}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5 self-start">
          <button
            type="button"
            onClick={onEdit}
            aria-expanded={editing}
            aria-label={`Editar áudio ${index + 1}`}
            className={cn(
              "flex size-8 items-center justify-center rounded-full transition",
              editing ? "bg-white/15 text-white" : "bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-white",
            )}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Remover áudio ${index + 1}`}
            className="flex size-8 items-center justify-center rounded-full bg-white/5 text-red-400 transition hover:bg-red-500/15 disabled:opacity-50"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      {editing && (
        <div className="border-t border-white/10 p-3">
          <TrackEditor track={track} index={index} storageEnabled={storageEnabled} uploader={uploader} editor={editor} />
        </div>
      )}
    </li>
  );
}

function TrackEditor({
  track,
  index,
  storageEnabled,
  uploader,
  editor,
}: {
  track: TrackDraft;
  index: number;
  storageEnabled: boolean;
  uploader: Uploader;
  editor: AudioEditor;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const audioSlot = `audio:${track.key}`;
  const coverSlot = `audioCover:${track.key}`;
  const audioProgress = uploader.progress[audioSlot];
  const uploading = audioProgress !== undefined;
  // Sem storage não dá para ENVIAR arquivos, mas remover a capa e editar textos continuam funcionando.
  const uploadDisabled = !storageEnabled;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <CoverPicker
          url={track.coverUrl}
          progress={uploader.progress[coverSlot]}
          uploadDisabled={uploadDisabled}
          removeDisabled={false}
          onFile={(f) => void uploader.upload(coverSlot, "audioCover", f, undefined, true)}
          onRemove={track.coverUrl ? () => editor.removeCover(track.key) : undefined}
        />
        <div className="grid min-w-0 flex-1 gap-2">
          <input
            value={track.title}
            onChange={(e) => editor.patch(track.key, { title: e.target.value })}
            maxLength={60}
            placeholder="Nome do áudio"
            aria-label={`Nome do áudio ${index + 1}`}
            className={inputClass}
          />
          <input
            value={track.artist}
            onChange={(e) => editor.patch(track.key, { artist: e.target.value })}
            maxLength={60}
            placeholder="Banda / artista"
            aria-label={`Banda ou artista do áudio ${index + 1}`}
            className={inputClass}
          />
        </div>
      </div>

      {uploading && (
        <UploadProgressBar value={audioProgress} label={`Enviando áudio ${index + 1}`} className="h-1.5 bg-white/10" />
      )}

      <div className="flex items-center gap-2">
        <FileTriggerInput
          inputRef={fileRef}
          kind="audio"
          label={`Arquivo do áudio ${index + 1}`}
          onFile={(file) => void uploader.upload(audioSlot, "audio", file, undefined, true)}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploadDisabled || uploading}
          className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.06] py-2.5 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
          {uploading ? `Enviando… ${audioProgress}%` : track.audioUrl ? "Trocar arquivo" : "Enviar arquivo"}
        </button>
      </div>

      {uploader.notice[audioSlot] && <NoticeLine notice={uploader.notice[audioSlot]} />}
      {uploader.notice[coverSlot] && <NoticeLine notice={uploader.notice[coverSlot]} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças internas
// ---------------------------------------------------------------------------

function CoverPicker({
  url,
  progress,
  uploadDisabled,
  removeDisabled,
  onFile,
  onRemove,
}: {
  url: string | null;
  progress: number | undefined;
  uploadDisabled: boolean;
  removeDisabled: boolean;
  onFile: (file: File) => void;
  onRemove?: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={uploadDisabled || progress !== undefined}
        aria-label="Enviar capa do áudio"
        title="Capa do áudio"
        className="group flex size-[76px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/15 bg-white/[0.04] text-neutral-500 transition hover:border-amber-300/50 disabled:opacity-60"
      >
        {progress !== undefined ? (
          <span className="text-xs tabular-nums text-amber-200">{progress}%</span>
        ) : url ? (
          // eslint-disable-next-line @next/next/no-img-element -- preview de mídia do usuário
          <img src={url} alt="Capa atual" className="size-full object-cover" />
        ) : (
          <span className="text-[10px]">Capa</span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={removeDisabled || progress !== undefined}
          aria-label="Remover capa"
          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-neutral-900 text-red-300 ring-1 ring-white/15 hover:text-red-200 disabled:opacity-50"
        >
          <Trash2 className="size-3" />
        </button>
      )}
      <FileTriggerInput inputRef={ref} kind="audioCover" label="Arquivo da capa" onFile={onFile} />
    </div>
  );
}

/** <input type="file"> oculto, aberto por outro botão; limpa o valor para permitir reenviar o mesmo arquivo. */
function FileTriggerInput({
  inputRef,
  kind,
  label,
  onFile,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  kind: UploadKind;
  label: string;
  onFile: (file: File) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={acceptFor(kind)}
      className="hidden"
      aria-label={label}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) onFile(file);
        e.target.value = "";
      }}
    />
  );
}

/** Barra de progresso do envio. Com `label`, é ela mesma a região de progresso acessível. */
function UploadProgressBar({ value, label, className }: { value: number | undefined; label?: string; className?: string }) {
  const a11y = label
    ? { role: "progressbar" as const, "aria-valuenow": value, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": label }
    : { "aria-hidden": true };
  return (
    <div className={cn("overflow-hidden rounded-full", className)} {...a11y}>
      <div className="h-full rounded-full bg-amber-300 transition-[width]" style={{ width: `${value ?? 0}%` }} />
    </div>
  );
}

/** Cobre a prévia enquanto o arquivo sobe: porcentagem + barra. */
function UploadOverlay({ progress, label }: { progress: number; label: string }) {
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/70"
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`Enviando ${label}`}
    >
      <span className="text-xs tabular-nums text-white">Enviando… {progress}%</span>
      <UploadProgressBar value={progress} className="h-1 w-2/3 bg-white/15" />
    </div>
  );
}
