import Image from "next/image";
import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { ArrowRight } from "lucide-react";
import { getCurrentUserNav } from "@/lib/auth";
import { MobileMenu } from "./MobileMenu";
import { NAV_LINKS } from "./nav-links";
import { UserMenu } from "./UserMenu";

/** Navbar flutuante em cápsula: logo, menu central e área do usuário. */
export async function Navbar() {
  const user = await getCurrentUserNav();

  return (
    // O wrapper reserva só a altura da navbar fechada (h-[4.375rem]). A <nav> fica absoluta por cima:
    // quando o menu mobile abre, ela cresce sobre o conteúdo sem empurrar a página
    // (empurrar a página cancelava a rolagem suave até as seções).
    <div className="sticky top-4 z-40 h-[4.375rem]">
      <nav className="absolute inset-x-4 top-0 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 rounded-[2.2rem] border border-white/10 bg-neutral-950/80 py-2.5 pr-2.5 pl-6.5 shadow-lg shadow-black/30 backdrop-blur-md lg:flex-nowrap lg:rounded-full">
        {/* Tela estreita demais para o logo inteiro + o botão do menu na mesma linha: fica só o "m."
            (o mesmo do ícone da aba). Medido: logado (só a foto) até ~297px; deslogado ("Menu") até ~381px. */}
        <Link href="/" aria-label={`${BRAND_NAME}, página inicial`} className="shrink-0">
          <Image
            src="/logo.png"
            alt={BRAND_NAME}
            width={743}
            height={158}
            priority
            className={`h-[2.2rem] w-auto ${user ? "max-[299px]:hidden" : "max-[389px]:hidden"}`}
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG pequeno e estático; o otimizador não trata SVG */}
          <img
            src="/logo-mark.svg"
            alt={BRAND_NAME}
            width={35}
            height={35}
            className={`hidden size-[2.2rem] ${user ? "max-[299px]:block" : "max-[389px]:block"}`}
          />
        </Link>

        <ul className="hidden items-center gap-0.5 text-[1.05rem] text-neutral-400 lg:flex xl:gap-1 xl:text-[1.1rem]">
          {NAV_LINKS.map((l) => (
            <li key={l.label}>
              <a href={l.href} className="rounded-full px-3 py-2 whitespace-nowrap transition hover:bg-white/5 hover:text-white xl:px-4">
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        {/* Desktop: links ficam no centro; à direita, Login + Criar perfil ou o menu da conta */}
        <div className="hidden lg:block">
          {user ? (
            <UserMenu username={user.username} avatarUrl={user.avatarUrl} />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-full px-3.5 py-2.5 text-[1.1rem] font-medium whitespace-nowrap text-neutral-300 transition hover:bg-white/5 hover:text-white"
              >
                Login
              </Link>
              {/* Destaque: abre direto o "Criar conta" */}
              <Link
                href="/login?criar="
                className="group flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-[1.1rem] font-semibold whitespace-nowrap text-neutral-950 transition hover:bg-neutral-200"
              >
                Criar perfil
                <ArrowRight className="size-[1.25rem] transition group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </div>
          )}
        </div>

        {/* Telas menores: um botão que expande a própria navbar com seções + conta */}
        <MobileMenu user={user} />
      </nav>
    </div>
  );
}
