"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { completeGoogleSignup } from "@/actions/auth";
import { UsernameField } from "@/components/auth/UsernameField";

const inputClass =
  "h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[15px] text-white outline-none transition placeholder:text-neutral-500 focus:border-white/30 focus:bg-white/[0.06] focus:ring-4 focus:ring-white/5";

export function GoogleSignupForm({ maskedEmail }: { maskedEmail: string }) {
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const username = String(new FormData(e.currentTarget).get("username") ?? "");
    startTransition(async () => {
      // Sucesso redireciona no servidor; só erros voltam para cá.
      const res = await completeGoogleSignup({ username });
      if (!res.ok) {
        setError(res.error);
        setFieldError(res.fieldErrors?.username?.[0]);
      }
    });
  };

  return (
    <div className="w-full">
      <p className="font-mono text-[11px] tracking-[0.2em] text-neutral-500 uppercase">Quase lá</p>
      <h1 className="mt-3 font-heading text-4xl font-semibold text-white">Escolha seu usuário</h1>
      <p className="mt-3 text-[15px] text-neutral-300">
        Sua conta Google <strong className="text-white">{maskedEmail}</strong> foi verificada. Agora escolha o nome de usuário:
        ele vira o endereço do seu perfil.
      </p>

      <form method="post" onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
        <UsernameField inputClass={inputClass} error={fieldError} />
        <p role="alert" aria-live="polite" className="min-h-5 text-center text-sm text-red-400">
          {error}
        </p>
        <button
          type="submit"
          disabled={pending}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#ecebe6] text-[15px] font-medium text-neutral-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {pending ? "Criando conta…" : "Criar conta"}
        </button>
        <p className="text-center text-xs text-neutral-500">
          Ao criar a conta, você concorda com os{" "}
          <Link href="/termos" target="_blank" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
            Termos de Uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" target="_blank" className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
            Política de Privacidade
          </Link>
          .
        </p>
      </form>
    </div>
  );
}
