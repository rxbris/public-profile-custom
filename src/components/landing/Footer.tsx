import Image from "next/image";
import Link from "next/link";
import { ArrowUp, ArrowUpRight, Bug, Mail } from "lucide-react";
import { BRAND_NAME, CREATOR_GITHUB, SUPPORT_EMAIL } from "@/lib/brand";
import { GitHubIcon, SocialIcon } from "@/components/icons/SocialIcons";
import { GlowBorder } from "./GlowBorder";
import { NAV_LINKS } from "./nav-links";

const CONTACT_EMAIL = SUPPORT_EMAIL;
// Convite do servidor do Discord (NEXT_PUBLIC_DISCORD_INVITE, https://). Sem ele, os itens do Discord somem.
const DISCORD_INVITE = process.env.NEXT_PUBLIC_DISCORD_INVITE?.startsWith("https://")
  ? process.env.NEXT_PUBLIC_DISCORD_INVITE
  : null;
const GITHUB_USER = CREATOR_GITHUB;

const CONTACTS = [
  {
    icon: <Mail className="size-5" aria-hidden />,
    title: "E-mail",
    text: CONTACT_EMAIL,
    href: `mailto:${CONTACT_EMAIL}`,
  },
  ...(DISCORD_INVITE
    ? [
        {
          icon: <SocialIcon name="discord" className="text-xl" />,
          title: "Discord",
          text: "Entre no servidor da comunidade",
          href: DISCORD_INVITE,
        },
      ]
    : []),
  {
    icon: <Bug className="size-5" aria-hidden />,
    title: "Achou um problema?",
    text: "Conte pra mim e eu corrijo",
    href: `mailto:${CONTACT_EMAIL}?subject=Problema no ${BRAND_NAME}`,
  },
];

const linkClass = "text-neutral-300 transition hover:text-white";
const columnTitle = "mb-4 font-mono text-[11px] tracking-[0.2em] text-neutral-500 uppercase";

/** Rodapé da página inicial: "Fale comigo" (alvo do link "Contato" da navbar), navegação e créditos. */
export function Footer() {
  return (
    <footer id="contato" aria-labelledby="contato-titulo" className="mt-12 scroll-mt-24">
      {/* Fale comigo */}
      <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="reveal mb-8 max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-neutral-300">
            <Mail className="size-3.5 text-amber-300" aria-hidden />
            Contato
          </span>
          <h2
            id="contato-titulo"
            className="mt-4 font-heading text-3xl leading-[1.1] font-semibold tracking-[-0.03em] text-white sm:text-[2.6rem]"
          >
            Fale comigo <span className="text-white/40">quando quiser.</span>
          </h2>
          <p className="mt-3 text-neutral-400">
            Dúvidas, sugestões de recursos ou quer mostrar o perfil que você montou? Manda uma mensagem.
          </p>
        </div>

        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-4">
          {CONTACTS.map((c, i) => (
            <li key={c.title} className="reveal">
              <a
                href={c.href}
                className="group relative flex h-full items-center gap-4 rounded-2xl border border-white/[0.07] bg-[#111111] p-5 transition hover:border-amber-300/25 hover:bg-[#141414]"
              >
                <GlowBorder delay={i * 2.4} duration={8} />
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10 text-amber-300">
                  {c.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-white">{c.title}</span>
                  <span className="mt-0.5 block text-sm break-words text-neutral-400 group-hover:text-neutral-300">
                    {c.text}
                  </span>
                </span>
                <ArrowUpRight
                  className="size-4 shrink-0 text-neutral-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-amber-300"
                  aria-hidden
                />
              </a>
            </li>
          ))}
        </ul>
      </div>

      {/* Rodapé */}
      <div className="border-t border-white/[0.07] bg-[#080808]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-10 px-4 pt-14 pb-10 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="col-span-2 max-w-xs md:col-span-1">
            <Image src="/logo.png" alt={BRAND_NAME} width={743} height={158} className="h-8 w-auto" />
            <p className="mt-4 text-sm text-neutral-400">
              Sua identidade online, do seu jeito: música, fundo, cosméticos, Discord ao vivo e todas as suas redes
              num link só.
            </p>
            <div className="mt-5 flex gap-2">
              <a
                href={`https://github.com/${GITHUB_USER}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`@${GITHUB_USER} no GitHub`}
                className="flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white transition hover:bg-white/10"
              >
                <GitHubIcon className="size-4" />
              </a>
              {DISCORD_INVITE && (
                <a
                  href={DISCORD_INVITE}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Servidor no Discord"
                  className="flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white transition hover:bg-white/10"
                >
                  <SocialIcon name="discord" />
                </a>
              )}
            </div>
          </div>

          <nav aria-label="Navegação">
            <p className={columnTitle}>Navegação</p>
            <ul className="space-y-2.5 text-sm">
              {NAV_LINKS.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className={linkClass}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Conta">
            <p className={columnTitle}>Conta</p>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link href="/login" className={linkClass}>
                  Entrar
                </Link>
              </li>
              <li>
                <Link href="/login?criar=" className={linkClass}>
                  Criar perfil
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Legal">
            <p className={columnTitle}>Legal</p>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link href="/privacidade" className={linkClass}>
                  Privacidade
                </Link>
              </li>
              <li>
                <Link href="/termos" className={linkClass}>
                  Termos de Uso
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        {/* Linha final */}
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-6 text-xs text-neutral-500 sm:px-6">
          <p>
            © {new Date().getFullYear()} {BRAND_NAME} · projeto pessoal, livre para uso não comercial.
          </p>
          <a href="#" className="flex items-center gap-1 transition hover:text-white">
            Voltar ao topo
            <ArrowUp className="size-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </footer>
  );
}
