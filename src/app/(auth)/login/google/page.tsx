import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BRAND_NAME } from "@/lib/brand";
import { maskEmail } from "@/lib/email";
import { GOOGLE_SIGNUP_COOKIE, readGoogleSignup } from "@/lib/google-oauth";
import { BackNavbar } from "@/components/landing/BackNavbar";
import { HeroBackground } from "@/components/landing/HeroBackground";
import { GoogleSignupForm } from "./GoogleSignupForm";

export const metadata: Metadata = {
  title: `Concluir cadastro · ${BRAND_NAME}`,
  robots: { index: false, follow: false },
};

/**
 * Primeiro acesso pelo Google: a identidade já foi verificada pelo Google (cookie assinado de 15 min);
 * falta só escolher o nome de usuário. Sem o cookie (expirou ou acesso direto), volta ao login.
 */
export default async function GoogleSignupPage() {
  const identity = await readGoogleSignup((await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value);
  if (!identity) redirect("/login?erro=google_expirado");

  return (
    <div className="relative min-h-dvh overflow-x-clip text-neutral-100">
      <HeroBackground />
      <div className="relative flex min-h-dvh flex-col pt-4">
        <BackNavbar />
        <main className="flex flex-1 items-center justify-center px-4 py-12">
          <section className="w-full max-w-md rounded-[2rem] border border-white/10 bg-neutral-950/75 p-8 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-12">
            <GoogleSignupForm maskedEmail={maskEmail(identity.email)} />
          </section>
        </main>
      </div>
    </div>
  );
}
