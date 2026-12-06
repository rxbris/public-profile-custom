import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthorizedProfile } from "@/lib/auth";
import { BRAND_NAME } from "@/lib/brand";
import { googleConfigured } from "@/lib/google-oauth";
import { BackNavbar } from "@/components/landing/BackNavbar";
import { HeroBackground } from "@/components/landing/HeroBackground";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: `Entrar · ${BRAND_NAME}`,
  robots: { index: false, follow: false },
};

/** Erros que voltam do login com Google (?erro=...). Só códigos conhecidos viram texto. */
const GOOGLE_ERRORS: Record<string, string> = {
  google_indisponivel: "O login com Google ainda não está disponível.",
  google_cancelado: "Login com Google cancelado.",
  google_expirado: "O login com Google expirou. Tente novamente.",
  google_conflito: "Este e-mail já pertence a uma conta vinculada a outro Google.",
  google_falhou: "Não foi possível entrar com o Google. Tente novamente.",
  banido: "Esta conta está suspensa ou banida.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { erro, criar } = await searchParams;
  const initialError = typeof erro === "string" ? GOOGLE_ERRORS[erro] : undefined;
  // ?criar=nome vem do campo "mypfp.me/seu-nome" da página inicial. Só um rascunho: o formulário
  // checa a disponibilidade e o servidor valida de novo ao criar a conta.
  const initialUsername =
    typeof criar === "string" ? criar.trim().replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 30) : undefined;

  // Já logado (validado no banco, não só pela assinatura do JWT)? Vai direto para o painel.
  // Cookie órfão (usuário/perfil inexistente, sessão revogada) apenas mostra o formulário: sem loop.
  if (await getAuthorizedProfile()) redirect("/customize");

  return (
    <div className="relative min-h-dvh overflow-x-clip text-neutral-100">
      {/* Mesmo fundo animado da página inicial */}
      <HeroBackground />

      <div className="relative flex min-h-dvh flex-col pt-4">
        <BackNavbar />

        <main className="flex flex-1 items-center justify-center px-4 py-12">
          {/* Mesmo painel do hero da página inicial: escuro, translúcido, com desfoque leve */}
          <section className="w-full max-w-md rounded-[2rem] border border-white/10 bg-neutral-950/75 p-8 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-12">
            <LoginForm googleEnabled={googleConfigured()} initialError={initialError} initialUsername={initialUsername} />
          </section>
        </main>
      </div>
    </div>
  );
}
