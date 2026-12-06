import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  Crown,
  Film,
  Gamepad2,
  Headphones,
  Link2,
  ListMusic,
  LogIn,
  MessageCircle,
  Palette,
  Pause,
  PenLine,
  Share2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkle,
  Sparkles,
} from "lucide-react";
import { getShowcaseProfiles } from "@/lib/showcase";
import { BRAND_NAME } from "@/lib/brand";
import { HeroBackground } from "@/components/landing/HeroBackground";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { AboutCreator } from "@/components/AboutCreator";
import { ProfileShowcase } from "@/components/landing/ProfileShowcase";
import { ClaimUsername } from "@/components/landing/ClaimUsername";
import { SocialIcon } from "@/components/icons/SocialIcons";
import { GlowBorder } from "@/components/landing/GlowBorder";

export const metadata: Metadata = {
  title: `${BRAND_NAME} · sua identidade online, do seu jeito`,
  description:
    "O seu espaço na internet com a sua estética: música, fundo personalizado, cosméticos, status ao vivo do Discord e todas as suas redes em um só lugar.",
};

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <Film className="size-5" />,
    title: "Fundo em vídeo ou imagem",
    text: "MP4, WebM, GIF ou foto cobrindo a página inteira.",
  },
  {
    icon: <ListMusic className="size-5" />,
    title: "Playlist de músicas",
    text: "Até 5 músicas com capa, player na página e modo aleatório.",
  },
  {
    icon: <MessageCircle className="size-5" />,
    title: "Status do Discord",
    text: "Mostra o que você está jogando ou ouvindo em tempo real, ou um status manual.",
  },
  {
    icon: <Link2 className="size-5" />,
    title: "Conexões e redes sociais",
    text: "Instagram, GitHub, YouTube, TikTok, Twitch e links próprios, na ordem que quiser.",
  },
  {
    icon: <Sparkles className="size-5" />,
    title: "Cosméticos e detalhes",
    text: "Avatar com auréola, fontes e efeitos no nome, insígnias, cursor e contador de visualizações.",
  },
  {
    icon: <SlidersHorizontal className="size-5" />,
    title: "Painel sem código",
    text: "Tudo é editado pelo painel: envie arquivos, escreva a bio e pronto.",
  },
];

const STEPS = [
  { icon: <LogIn className="size-4" />, title: "Entre no painel", text: "Crie sua conta ou faça login e abra a personalização." },
  { icon: <Palette className="size-4" />, title: "Monte sua página", text: "Fundo, avatar, músicas, links e cosméticos." },
  { icon: <Share2 className="size-4" />, title: "Compartilhe", text: "Um link próprio, pronto para a bio das redes." },
];

/** Card escuro padrão das seções. */
const card = "relative rounded-2xl border border-white/[0.07] bg-[#111111]";

/** Etiqueta pequena acima dos títulos (e no topo do hero). */
function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-neutral-300 backdrop-blur-md">
      <Sparkle className="size-3.5 fill-amber-300 text-amber-300" aria-hidden />
      {children}
    </span>
  );
}

/** Cabeçalho de seção: alinhado à esquerda, título em dois tons e, opcionalmente, um link à direita. */
function SectionHeader({
  id,
  eyebrow,
  title,
  muted,
  text,
  action,
}: {
  id: string;
  eyebrow: string;
  title: string;
  muted: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="reveal mb-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-4xl">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2
          id={id}
          className="mt-4 font-heading text-3xl leading-[1.1] font-semibold tracking-[-0.03em] text-white sm:text-[2.6rem]"
        >
          {title} <span className="text-white/40">{muted}</span>
        </h2>
        <p className="mt-3 max-w-2xl text-neutral-400">{text}</p>
      </div>
      {action}
    </div>
  );
}

/** Link discreto "→" no canto do cabeçalho da seção. */
function HeaderLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-neutral-300 transition hover:text-white"
    >
      {children}
      <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/** Bloco de diferencial: prévia ilustrativa em cima (como uma vitrine), texto embaixo. */
function Highlight({
  eyebrow,
  title,
  text,
  points,
  preview,
  delay = 0,
}: {
  delay?: number;
  eyebrow: string;
  title: string;
  text: string;
  points: { icon: ReactNode; text: string }[];
  preview: ReactNode;
}) {
  return (
    <article className={`${card} reveal group flex flex-col overflow-hidden p-2 transition hover:border-amber-300/25`}>
      <GlowBorder delay={delay} />
      {/* Ilustração estática (sem dados reais): só mostra o jeito que aparece no perfil */}
      <div
        aria-hidden
        className="relative flex min-h-72 items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_top,rgba(252,211,77,0.12),transparent_65%)] p-5 sm:p-8"
      >
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)] bg-[size:18px_18px]" />
        <div className="relative w-full max-w-sm transition duration-500 group-hover:-translate-y-1">
          <div className="float-y" style={{ animationDelay: `${-delay}s` }}>
            {preview}
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-xs font-semibold tracking-wider text-amber-300 uppercase">{eyebrow}</p>
        <h3 className="mt-2 font-heading text-xl font-semibold tracking-[-0.02em] text-white">{title}</h3>
        <p className="mt-2 text-sm text-neutral-400">{text}</p>
        <ul className="mt-4 flex flex-wrap gap-2 text-xs text-neutral-300">
          {points.map((p) => (
            <li key={p.text} className="flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1.5">
              {p.icon}
              {p.text}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

/** Prévia do status do Discord: os três jeitos de aparecer no perfil. */
function DiscordPreview() {
  const rows = [
    { icon: <Gamepad2 className="size-5" />, label: "Jogando", title: "Valorant", sub: "Competitivo · 1h 12min" },
    {
      icon: <SocialIcon name="spotify" className="text-lg" />,
      label: "Ouvindo no Spotify",
      title: "Nome da música",
      sub: "Artista · 2:41 / 3:58",
    },
    { icon: <PenLine className="size-5" />, label: "Status manual", title: "estudando pra prova 📚", sub: "Definido por você" },
  ];
  return (
    <div className="rounded-2xl border border-white/10 bg-neutral-950/90 p-4 shadow-2xl shadow-black/60">
      <div className="flex items-center gap-3 border-b border-white/10 pb-3">
        <span className="relative">
          <span className="block size-10 rounded-full bg-gradient-to-br from-amber-300/70 to-orange-600/60" />
          <span className="absolute -right-0.5 -bottom-0.5 size-3.5 animate-ping rounded-full bg-emerald-400/60 motion-reduce:hidden" />
          <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-neutral-950 bg-emerald-400" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">seu-nome</p>
          <p className="flex items-center gap-1.5 text-xs text-neutral-400">
            <SocialIcon name="discord" className="text-[13px]" /> Online agora
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-neutral-200">
              {r.icon}
            </span>
            <span className="min-w-0 text-left">
              <span className="block text-[11px] tracking-wide text-neutral-500 uppercase">{r.label}</span>
              <span className="block truncate text-sm font-medium text-white">{r.title}</span>
              <span className="block truncate text-xs text-neutral-400">{r.sub}</span>
            </span>
            {r.label.startsWith("Ouvindo") && (
              <span className="ml-auto flex h-4 shrink-0 items-end gap-0.5 pr-1">
                {[0, 0.3, 0.15, 0.45].map((d) => (
                  <span key={d} className="eq-bar block h-full w-0.5 rounded-full bg-emerald-400" style={{ animationDelay: `${-d}s` }} />
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Prévia de música + cosméticos: avatar com auréola, nome com efeito, insígnias e o mini player. */
function MusicPreview() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#2a1608] via-neutral-950 to-[#1a1206] p-4 shadow-2xl shadow-black/60">
      <div className="flex flex-col items-center pt-2 text-center">
        <span className="relative">
          <span className="absolute -inset-1.5 animate-pulse rounded-full bg-amber-300/40 blur-md" />
          <span className="relative block size-16 rounded-full border-2 border-amber-200/80 bg-gradient-to-br from-amber-200/70 to-orange-700/70" />
        </span>
        <p className="mt-3 bg-gradient-to-r from-amber-200 via-white to-amber-300 bg-clip-text font-heading text-lg font-semibold text-transparent">
          seu-nome
        </p>
        <div className="mt-1.5 flex gap-1.5">
          {[Crown, Sparkles, Gamepad2].map((Icon, i) => (
            <span key={i} className="flex size-6 items-center justify-center rounded-full bg-amber-300/15 text-amber-300">
              <Icon className="size-3.5" />
            </span>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-black/50 p-2.5">
        <span className="size-11 shrink-0 rounded-lg bg-gradient-to-br from-orange-500/80 to-amber-300/80" />
        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-sm font-medium text-white">A sua música favorita</p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="progress-run h-full w-full rounded-full bg-amber-300" />
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-neutral-300">
          <SkipBack className="size-4" />
          <span className="flex size-8 items-center justify-center rounded-full bg-white text-neutral-950">
            <Pause className="size-4" />
          </span>
          <SkipForward className="size-4" />
        </div>
      </div>
    </div>
  );
}

export default async function LandingPage() {
  // Perfis escolhidos para o carrossel (em cache; contas banidas ficam de fora).
  const showcase = await getShowcaseProfiles();

  return (
    <div className="relative min-h-dvh overflow-x-clip text-neutral-100">
      {/* Fumaça animada atrás da página toda */}
      <HeroBackground interactive />

      <div className="relative pt-4">
        <Navbar />

        {/* Hero: slogan e campo do nome sobre a fumaça; logo abaixo, os perfis num painel escuro e largo */}
        <section className="px-2 sm:px-4">
          <div className="flex flex-col items-center px-4 pt-14 pb-10 text-center sm:pt-20">
            <Eyebrow>Seu cartão de visitas digital</Eyebrow>
            <h1 className="mt-6 max-w-[13em] font-heading text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.04em] text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.55)] sm:text-6xl lg:text-7xl">
              Sua identidade online, <span className="text-white/50 sm:block">do seu jeito.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base text-neutral-200 drop-shadow-[0_1px_8px_rgba(0,0,0,0.8)] sm:text-lg">
              O seu espaço na internet com a sua estética — junte música, fundo personalizado, cosméticos, status ao
              vivo do Discord e todas as suas redes em um só lugar.
            </p>

            <ClaimUsername id="criar-hero" className="mt-8" />
          </div>

          {/* Painel escuro, quase de ponta a ponta: espaço para as cartas dos lados aparecerem inteiras */}
          {showcase.length > 0 && (
            <div className="relative mx-auto max-w-[1680px] overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a]/90 py-10 shadow-[0_0_60px_-20px_rgba(252,211,77,0.25)] sm:rounded-[2rem] sm:py-12">
              <GlowBorder duration={12} />
              <ProfileShowcase profiles={showcase} />
            </div>
          )}
        </section>

        <main className="mx-auto max-w-7xl px-4 sm:px-6">
          {/* Diferenciais: Discord ao vivo + música e cosméticos */}
          <section id="diferenciais" aria-labelledby="diferenciais-titulo" className="scroll-mt-24 pt-24 pb-12 sm:pt-32">
            <SectionHeader
              id="diferenciais-titulo"
              eyebrow="Diferenciais"
              title="O que deixa o seu perfil"
              muted="vivo."
              text="Não é só uma lista de links: quem abre o seu perfil vê o que você está fazendo agora e ouve a sua música."
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Highlight
                eyebrow="Discord Rich Presence"
                title="Seu status do Discord, em tempo real"
                text="O perfil mostra o que você está jogando ou ouvindo no momento. Prefere controlar? Defina um status manual."
                points={[
                  { icon: <Gamepad2 className="size-3.5 text-amber-300" />, text: "Jogando agora" },
                  { icon: <Headphones className="size-3.5 text-amber-300" />, text: "Ouvindo música" },
                  { icon: <PenLine className="size-3.5 text-amber-300" />, text: "Status manual" },
                ]}
                preview={<DiscordPreview />}
              />
              <Highlight
                eyebrow="Música e cosméticos"
                title="Com a sua trilha sonora e a sua estética"
                text="Coloque suas músicas no player, escolha um fundo em vídeo ou imagem e capriche nos detalhes do avatar e do nome."
                points={[
                  { icon: <ListMusic className="size-3.5 text-amber-300" />, text: "Playlist" },
                  { icon: <Film className="size-3.5 text-amber-300" />, text: "Fundo em vídeo/imagem" },
                  { icon: <Sparkles className="size-3.5 text-amber-300" />, text: "Avatar e auréola" },
                  { icon: <Crown className="size-3.5 text-amber-300" />, text: "Cosméticos" },
                ]}
                preview={<MusicPreview />}
              delay={3}
              />
            </div>
          </section>

          {/* Recursos completos (alvo do link "Personalização") */}
          <section id="recursos" aria-labelledby="recursos-titulo" className="scroll-mt-24 py-12">
            <SectionHeader
              id="recursos-titulo"
              eyebrow="Personalização"
              title="Tudo o que dá para colocar"
              muted="no seu perfil."
              text="Os recursos da plataforma, todos editáveis pelo painel."
              action={<HeaderLink href="/login?criar=">Começar agora</HeaderLink>}
            />
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <li key={f.title} className={`${card} reveal group p-6 transition hover:border-amber-300/25 hover:bg-[#141414]`}>
                  <GlowBorder delay={i * 1.3} duration={8} />
                  <span className="mb-5 flex size-10 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10 text-amber-300 transition duration-300 group-hover:scale-110 group-hover:-rotate-6">
                    {f.icon}
                  </span>
                  <h3 className="font-medium text-white">{f.title}</h3>
                  <p className="mt-1.5 text-sm text-neutral-400">{f.text}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* Como funciona: os três passos numa faixa só */}
          <section id="como-funciona" aria-labelledby="como-funciona-titulo" className="scroll-mt-24 py-12">
            <SectionHeader
              id="como-funciona-titulo"
              eyebrow="Como funciona"
              title="Do zero ao link na bio"
              muted="em três passos."
              text="Sem código e sem instalar nada."
            />
            <div className={`${card} reveal`}>
            <GlowBorder duration={10} />
            <ol className="grid grid-cols-1 divide-y divide-white/[0.07] md:grid-cols-3 md:divide-x md:divide-y-0">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex items-start gap-4 p-5 sm:p-6">
                  <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200">
                    {s.icon}
                    <span className="absolute -top-1.5 -left-1.5 flex size-5 items-center justify-center rounded-full bg-amber-300 text-[11px] font-bold text-neutral-950 tabular-nums">
                      {i + 1}
                    </span>
                  </span>
                  <span>
                    <span className="block text-xs font-semibold text-amber-300 tabular-nums">Passo 0{i + 1}</span>
                    <span className="mt-0.5 block font-medium text-white">{s.title}</span>
                    <span className="mt-1 block text-sm text-neutral-400">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          </section>

          {/* Fechamento: chamada final para criar o perfil */}
          <section aria-labelledby="fechamento-titulo" className="py-12">
            <div className="reveal relative flex flex-col items-center overflow-hidden rounded-[2rem] border border-white/10 bg-[#0d0d0d] px-5 py-20 text-center sm:py-24">
              <GlowBorder duration={10} delay={2} />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)] bg-[size:22px_22px]"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-[radial-gradient(ellipse_at_bottom,rgba(252,211,77,0.16),transparent_65%)]"
              />
              <Eyebrow>É grátis</Eyebrow>
              <h2
                id="fechamento-titulo"
                className="relative mt-6 max-w-[12em] font-heading text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-white sm:text-6xl"
              >
                Seu nome ainda <span className="text-white/45 sm:block">está livre?</span>
              </h2>
              <p className="relative mt-4 max-w-lg text-neutral-400">
                Garanta o seu endereço agora e monte o perfil com a sua cara em poucos minutos.
              </p>
              <ClaimUsername id="criar-final" className="relative mt-8" />
              <p className="relative mt-2 text-sm text-neutral-500">
                Já tem conta?{" "}
                <Link href="/login" className="font-medium text-neutral-200 underline-offset-4 hover:underline">
                  Entrar
                </Link>
              </p>
            </div>
          </section>

          {/* Quem somos */}
          <section id="quem-somos" aria-labelledby="quem-somos-titulo" className="scroll-mt-24 py-12">
            <SectionHeader
              id="quem-somos-titulo"
              eyebrow="Quem somos"
              title="Um projeto pessoal,"
              muted="feito com carinho."
              text={`Quem está por trás do ${BRAND_NAME}.`}
            />
            <AboutCreator className="reveal relative max-w-none" />
          </section>
        </main>

        {/* "Fale comigo" (alvo do link "Contato") e o rodapé */}
        <Footer />
      </div>
    </div>
  );
}
