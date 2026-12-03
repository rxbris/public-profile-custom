import Link from "next/link";
import type { ReactNode } from "react";
import { BackNavbar } from "@/components/landing/BackNavbar";
import { HeroBackground } from "@/components/landing/HeroBackground";

/** Moldura das páginas de texto legal (Privacidade e Termos): mesmo fundo e navbar do login. */
export function LegalPage({
  eyebrow,
  title,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-dvh overflow-x-clip text-neutral-100">
      <HeroBackground />
      <div className="relative flex min-h-dvh flex-col pt-4">
        <BackNavbar />
        <main className="mx-auto w-full max-w-3xl px-4 py-12">
          <article className="rounded-[2rem] border border-white/10 bg-neutral-950/80 p-7 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-12">
            <p className="font-mono text-[11px] tracking-[0.2em] text-neutral-500 uppercase">{eyebrow}</p>
            <h1 className="mt-3 font-heading text-4xl font-semibold text-white sm:text-5xl">{title}</h1>
            <p className="mt-3 text-sm text-neutral-500">Última atualização: {updated}</p>
            <div className="mt-8 space-y-8 text-[15px] leading-relaxed text-neutral-300">{children}</div>
            <p className="mt-10 border-t border-white/10 pt-6 text-sm text-neutral-500">
              Veja também:{" "}
              <Link href="/privacidade" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
                Política de Privacidade
              </Link>{" "}
              ·{" "}
              <Link href="/termos" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
                Termos de Uso
              </Link>
            </p>
          </article>
        </main>
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-heading text-xl font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-neutral-600">{children}</ul>;
}

/** Strong branco usado nos textos legais. */
export function B({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-white">{children}</strong>;
}
