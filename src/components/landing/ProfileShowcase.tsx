"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion, type PanInfo } from "framer-motion";
import { ArrowUpRight, ChevronLeft, ChevronRight, Eye, Heart, Music, Pause, Play } from "lucide-react";
import { DisplayName } from "@/components/public/DisplayName";
import { cardSurfaceStyle, glassLayers } from "@/lib/card-surface";
import { cn } from "@/lib/utils";
import type { ShowcaseProfile } from "@/types";

/** Tempo de cada perfil no centro antes de passar sozinho para o próximo. */
const AUTOPLAY_MS = 5000;
/** Arrasto mínimo (px) ou velocidade (px/s) para trocar de perfil. */
const SWIPE_DISTANCE = 50;
const SWIPE_VELOCITY = 400;
/** A prévia toca só o começo da música. */
const PREVIEW_SECONDS = 30;
const PREVIEW_VOLUME = 0.6;

/** Distância circular mais curta de `from` até `to`, entre -n/2 e n/2. */
function circularOffset(to: number, from: number, n: number): number {
  const half = Math.floor(n / 2);
  return ((((to - from) % n) + n + half) % n) - half;
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Carrossel da página inicial: o perfil do meio em destaque e os outros em leque dos lados.
 * Troca arrastando (mouse ou dedo), pelas setas, pelos pontos ou pelas setas do teclado, e passa
 * sozinho a cada poucos segundos, sempre. Só para com o botão de pausa, com uma prévia tocando, com a
 * aba em segundo plano ou navegando pelo teclado dentro dele. Com "reduzir movimento" continua
 * trocando, só que sem deslizar. Clicar num perfil do lado traz ele para o meio; clicar no do meio
 * abre a página. Quem tem música mostra uma prévia: só toca quando o visitante aperta o play.
 */
export function ProfileShowcase({ profiles, className }: { profiles: ShowcaseProfile[]; className?: string }) {
  const n = profiles.length;
  // `prev` guarda de onde veio: o perfil que dá a volta no leque troca de lado sem atravessar a tela.
  const [pos, setPos] = useState({ index: 0, prev: 0 });
  /** Pausado pelo botão (fica até apertar de novo). */
  const [paused, setPaused] = useState(false);
  /** Foco de teclado dentro do carrossel: quem navega por Tab não vê o perfil fugir. */
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  /** Dono da prévia tocando agora (username) e quanto dela já tocou (0–1). */
  const [playing, setPlaying] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const reduceMotion = useReducedMotion();
  const richMedia = useSyncExternalStore(subscribeRichMedia, richMediaSnapshot, richMediaServerSnapshot);
  const visible = useSyncExternalStore(subscribeVisibility, pageVisibleSnapshot, pageVisibleServerSnapshot);
  const dragged = useRef(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const stopPreview = useCallback(() => {
    audioRef.current?.pause();
    setPlaying(null);
    setProgress(0);
  }, []);

  // Trocar de perfil encerra a prévia do anterior.
  const goTo = useCallback(
    (next: number) => {
      setPos((p) => (next === p.index ? p : { index: next, prev: p.index }));
      stopPreview();
    },
    [stopPreview],
  );
  const step = useCallback(
    (dir: 1 | -1) => {
      setPos((p) => ({ index: (p.index + dir + n) % n, prev: p.index }));
      stopPreview();
    },
    [n, stopPreview],
  );

  const togglePreview = (i: number) => {
    const audio = audioRef.current;
    const track = profiles[i]?.track;
    if (!audio || !track || dragged.current) return;
    if (playing === profiles[i].username) {
      stopPreview();
      return;
    }
    if (i !== pos.index) goTo(i);
    audio.src = track.audioUrl;
    audio.currentTime = 0;
    audio.volume = PREVIEW_VOLUME;
    setPlaying(profiles[i].username);
    setProgress(0);
    audio.play().catch(() => stopPreview());
  };

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !playing) return;
    const limit = Math.min(PREVIEW_SECONDS, Number.isFinite(audio.duration) ? audio.duration : PREVIEW_SECONDS);
    if (audio.currentTime >= limit) stopPreview();
    else setProgress(audio.currentTime / limit);
  };

  // Aba em segundo plano: não fica tocando à toa (e, por `visible`, nem girando).
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") stopPreview();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stopPreview]);

  // Saiu da página (ex.: abriu um perfil): a prévia não continua tocando.
  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.pause();
  }, []);

  const autoplay = n > 1 && !paused && !keyboardFocus && visible && !playing;
  useEffect(() => {
    if (!autoplay) return;
    const id = window.setTimeout(() => step(1), AUTOPLAY_MS);
    return () => window.clearTimeout(id);
    // pos.index: cada troca (manual ou automática) reinicia a contagem.
  }, [autoplay, step, pos.index]);

  if (n === 0) return null;

  const onPanStart = () => {
    dragged.current = true;
  };
  const onPanEnd = (_: PointerEvent, info: PanInfo) => {
    const { x } = info.offset;
    if (Math.abs(x) > SWIPE_DISTANCE || Math.abs(info.velocity.x) > SWIPE_VELOCITY) step(x < 0 ? 1 : -1);
    // O clique que encerra o arrasto chega depois deste evento: só então libera os cliques.
    window.setTimeout(() => (dragged.current = false), 0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else return;
    e.preventDefault();
  };

  const moved = circularOffset(pos.index, pos.prev, n);
  const current = profiles[pos.index];

  return (
    <div
      role="region"
      aria-roledescription="carrossel"
      aria-label="Perfis em destaque"
      className={cn("relative w-full select-none", className)}
      // Clique do mouse também foca botões; só o foco de teclado (:focus-visible) segura a troca.
      onFocus={(e) => setKeyboardFocus(e.target.matches(":focus-visible"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardFocus(false);
      }}
      onKeyDown={onKeyDown}
    >
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={onTimeUpdate}
        onEnded={stopPreview}
        onError={() => playing && stopPreview()}
        className="hidden"
      />

      <motion.div
        className="relative mx-auto h-[470px] w-full touch-pan-y sm:h-[550px] lg:h-[570px]"
        onPanStart={onPanStart}
        onPanEnd={onPanEnd}
      >
        {profiles.map((profile, i) => {
          const offset = circularOffset(i, pos.index, n);
          const before = circularOffset(i, pos.prev, n);
          // Deu a volta (saiu de um lado e entrou no outro): reposiciona na hora, sem cruzar o leque.
          const wrapped = offset - before !== -moved;
          const distance = Math.abs(offset);
          const hidden = distance > 2;
          const center = offset === 0;
          return (
            <motion.div
              key={profile.username}
              className={cn(
                "group absolute top-0 left-1/2 -ml-[150px] h-[440px] w-[300px] sm:-ml-[220px] sm:h-[520px] sm:w-[440px] lg:-ml-[260px] lg:h-[540px] lg:w-[520px]",
                // Celular: só o do meio e um de cada lado (os de fora nem caberiam na tela).
                distance > 1 && "max-sm:invisible",
              )}
              style={{ zIndex: 10 - distance, pointerEvents: hidden ? "none" : undefined }}
              initial={false}
              animate={{
                x: `${offset * 56}%`,
                y: distance * 14,
                rotate: offset * 4,
                scale: 1 - Math.min(distance, 3) * 0.1,
                opacity: hidden ? 0 : 1,
              }}
              transition={
                reduceMotion || wrapped
                  ? { duration: 0, opacity: { duration: reduceMotion ? 0 : 0.25 } }
                  : { type: "spring", stiffness: 260, damping: 30, mass: 0.9 }
              }
              aria-hidden={!center}
            >
              <ProfileCard profile={profile} active={center} animate={center && richMedia} />

              {/* O card inteiro é o link (ou, dos lados, o botão de trazer para o meio); a prévia fica por cima. */}
              {center ? (
                <Link
                  href={`/${profile.username}`}
                  draggable={false}
                  onClick={(e) => {
                    if (dragged.current) e.preventDefault();
                  }}
                  aria-label={`Abrir o perfil de ${profile.displayName} (@${profile.username})`}
                  className="absolute inset-0 rounded-[28px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
                >
                  {/* Dica pendurada na borda de baixo do card do meio */}
                  <span
                    aria-hidden
                    className="absolute -bottom-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-300/30 bg-neutral-950/90 px-3.5 py-1.5 text-xs font-medium whitespace-nowrap text-neutral-200 shadow-lg shadow-black/50 backdrop-blur-md transition group-hover:border-amber-300/60 group-hover:text-white"
                  >
                    <span className="relative flex size-1.5">
                      <span className="absolute inset-0 animate-ping rounded-full bg-amber-300 opacity-60 motion-reduce:hidden" />
                      <span className="relative size-1.5 rounded-full bg-amber-300" />
                    </span>
                    <span className="pointer-coarse:hidden">Clique para ver o perfil completo</span>
                    <span className="hidden pointer-coarse:inline">Toque para ver o perfil completo</span>
                    <ArrowUpRight className="size-3.5 text-amber-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ) : (
                <div
                  className="absolute inset-0 cursor-pointer"
                  onClick={() => {
                    if (!dragged.current) goTo(i);
                  }}
                />
              )}

              {profile.track && (
                <MusicPreview
                  track={profile.track}
                  playing={playing === profile.username}
                  progress={playing === profile.username ? progress : 0}
                  active={center}
                  onToggle={() => togglePreview(i)}
                />
              )}
            </motion.div>
          );
        })}
      </motion.div>

      {n > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4">
          <ArrowButton label="Perfil anterior" onClick={() => step(-1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </ArrowButton>
          <div className="flex items-center gap-2">
            {profiles.map((p, i) => (
              <button
                key={p.username}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Mostrar o perfil de ${p.displayName}`}
                aria-current={i === pos.index ? "true" : undefined}
                className={cn(
                  "h-2 rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70",
                  i === pos.index ? "w-6 bg-white" : "w-2 bg-white/30 hover:bg-white/60",
                )}
              />
            ))}
          </div>
          <ArrowButton label="Próximo perfil" onClick={() => step(1)}>
            <ChevronRight className="size-5" aria-hidden />
          </ArrowButton>
          <ArrowButton
            label={paused ? "Voltar a trocar sozinho" : "Parar de trocar sozinho"}
            pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play className="ml-0.5 size-4 fill-current" aria-hidden /> : <Pause className="size-4 fill-current" aria-hidden />}
          </ArrowButton>
        </div>
      )}

      {/* Leitor de tela: anuncia o perfil que veio para o meio. */}
      <p className="sr-only" aria-live="polite">
        {`Perfil ${pos.index + 1} de ${n}: ${current.displayName}`}
      </p>
    </div>
  );
}

function ArrowButton({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-neutral-950/60 text-white backdrop-blur-md transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
    >
      {children}
    </button>
  );
}

/** Prévia da música no topo do perfil: capa, nome, play/pause e o quanto dos 30 s já tocou. */
function MusicPreview({
  track,
  playing,
  progress,
  active,
  onToggle,
}: {
  track: NonNullable<ShowcaseProfile["track"]>;
  playing: boolean;
  progress: number;
  active: boolean;
  onToggle: () => void;
}) {
  const title = track.title || "Sem título";
  return (
    <div
      className={cn(
        "absolute top-4 right-4 left-4 flex items-center gap-3 overflow-hidden rounded-2xl border border-white/15 bg-black/45 p-2 pr-2.5 text-left transition-opacity duration-300 sm:top-5 sm:right-5 sm:left-5",
        active ? "backdrop-blur-md" : "opacity-50",
      )}
    >
      <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10 text-white/70">
        {track.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- capa pode ser GIF/URL arbitrária do R2
          <img src={track.coverUrl} alt="" draggable={false} decoding="async" className="size-full object-cover" />
        ) : (
          <Music className="size-5" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-white">{title}</span>
        <span className="block truncate text-xs text-white/60">
          {playing ? "Tocando a prévia" : (track.artist ?? "Ouça uma prévia")}
        </span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        tabIndex={active ? undefined : -1}
        aria-label={playing ? `Parar a prévia de ${title}` : `Ouvir uma prévia de ${title}`}
        aria-pressed={playing}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-950 transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
      >
        {playing ? <Pause className="size-4 fill-current" aria-hidden /> : <Play className="ml-0.5 size-4 fill-current" aria-hidden />}
      </button>
      <span
        aria-hidden
        className="absolute bottom-0 left-0 h-[3px] bg-white/80 transition-[width] duration-200 ease-linear"
        style={{ width: `${progress * 100}%` }}
      />
    </div>
  );
}

/** Um perfil: o fundo dele e, embaixo, o card em miniatura com as cores do próprio dono. */
function ProfileCard({ profile, active, animate }: { profile: ShowcaseProfile; active: boolean; animate: boolean }) {
  // Desfoque numa camada à parte (como no card público): ver glassLayers. Só o perfil do meio desfoca:
  // nos dos lados (apagados e menores) o efeito quase não aparece e é o que mais pesa no celular.
  const { box, glass } = glassLayers(cardSurfaceStyle(profile.cardSurface));
  return (
    <article
      className={cn(
        "relative flex size-full flex-col justify-end overflow-hidden rounded-[28px] border border-white/10 bg-neutral-900 shadow-2xl shadow-black/60 transition-shadow duration-300",
        active && "group-hover:shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8),0_0_0_1px_rgb(255_255_255/0.25)]",
      )}
    >
      <CardBackground profile={profile} animate={animate} />
      {/* Escurece de baixo para cima: o card em miniatura sempre fica legível. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />

      <div className="relative isolate m-4 mt-0 rounded-[22px] border border-white/10 px-5 pt-13 pb-5 text-center sm:m-5 sm:mt-0" style={box}>
        {active && <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" style={glass} />}
        <div className="absolute -top-11 left-1/2 -translate-x-1/2">
          <div
            className="size-[88px] overflow-hidden rounded-full border-2 border-white/15 bg-neutral-800 shadow-xl"
            style={profile.hasHaloEffect ? { boxShadow: "0 0 26px rgba(255, 215, 0, 0.3)" } : undefined}
          >
            {profile.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar pode ser GIF/URL arbitrária do R2
              <img src={profile.avatarUrl} alt="" draggable={false} decoding="async" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center font-display text-4xl text-white/80">
                {profile.displayName.slice(0, 1)}
              </span>
            )}
          </div>
        </div>

        <DisplayName
          as="span"
          name={profile.displayName}
          font={profile.displayNameFont}
          effect={profile.displayNameEffect}
          badges={profile.badges}
          className="block text-[30px] leading-tight"
          badgeClassName="size-[20px] sm:size-[22px]"
          fit={{ min: 16, max: 34 }}
        />
        {profile.bio && (
          <p className="mt-2 line-clamp-3 text-[14px] leading-snug break-words whitespace-pre-line text-(--card-text-1) [overflow-wrap:anywhere] sm:text-[15px]">
            {profile.bio}
          </p>
        )}
        <div className="mt-4 flex items-center justify-between gap-3 text-[13px] text-(--card-text-2)">
          <span className="truncate">@{profile.username}</span>
          <span className="flex shrink-0 items-center gap-3 tabular-nums">
            <span className="flex items-center gap-1" title="Visualizações">
              <Eye className="size-4" aria-hidden />
              {compact.format(profile.viewsCount)}
            </span>
            <span className="flex items-center gap-1" title="Curtidas">
              <Heart className="size-4" aria-hidden />
              {compact.format(profile.likesCount)}
            </span>
          </span>
        </div>
      </div>

      {/* Perfis dos lados ficam mais apagados. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 bg-black transition-opacity duration-300",
          active ? "opacity-0" : "opacity-45",
        )}
      />
    </article>
  );
}

/**
 * Fundo de um perfil. Sempre a miniatura parada (WebP de poucos KB, gerada no servidor); o fundo de
 * verdade (GIF ou vídeo, que podem ter vários MB) só no perfil do meio e só em tela grande sem economia
 * de dados. Imagem parada nunca baixa o original: a miniatura já basta no tamanho da carta.
 */
function CardBackground({ profile, animate }: { profile: ShowcaseProfile; animate: boolean }) {
  const { backgroundType: type, backgroundUrl: url, thumbUrl } = profile;
  const live = animate && url && (type === "GIF" || type === "VIDEO") ? url : null;
  return (
    <>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-neutral-800 to-neutral-950" />
      {thumbUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- miniatura própria, já otimizada no servidor
        <img aria-hidden src={thumbUrl} alt="" draggable={false} decoding="async" className="absolute inset-0 size-full object-cover" />
      )}
      {live && <LiveBackground key={live} url={live} video={type === "VIDEO"} />}
    </>
  );
}

/** O fundo animado aparece por cima da miniatura só depois de carregar, sem piscar. */
function LiveBackground({ url, video }: { url: string; video: boolean }) {
  const [ready, setReady] = useState(false);
  const className = cn("absolute inset-0 size-full object-cover transition-opacity duration-500", ready ? "opacity-100" : "opacity-0");
  if (video) {
    return (
      <video aria-hidden src={url} muted loop autoPlay playsInline preload="auto" onLoadedData={() => setReady(true)} className={className} />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- GIF do perfil (o otimizador de imagens não anima GIF)
  return <img aria-hidden src={url} alt="" draggable={false} decoding="async" onLoad={() => setReady(true)} className={className} />;
}

/** Aba visível (lida na hora, inclusive se a página já abriu em segundo plano). */
function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const pageVisibleSnapshot = () => document.visibilityState === "visible";
const pageVisibleServerSnapshot = () => true;

/** Tela grande e sem "economia de dados": só então o perfil do meio baixa o fundo animado. */
function subscribeRichMedia(onChange: () => void): () => void {
  const query = window.matchMedia("(min-width: 640px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function richMediaSnapshot(): boolean {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  return !saveData && window.matchMedia("(min-width: 640px)").matches;
}
/** No servidor nada anima: a página sai leve e o navegador decide depois. */
const richMediaServerSnapshot = () => false;
