import Link from "next/link";

const linkClass = "text-neutral-300 underline-offset-4 hover:text-white hover:underline";

/** Aviso de aceite dos Termos e da Privacidade, embaixo do botão de criar conta (e-mail e Google). */
export function SignupTermsNote() {
  return (
    <p className="text-center text-xs text-neutral-500">
      Ao criar a conta, você concorda com os{" "}
      <Link href="/termos" target="_blank" className={linkClass}>
        Termos de Uso
      </Link>{" "}
      e a{" "}
      <Link href="/privacidade" target="_blank" className={linkClass}>
        Política de Privacidade
      </Link>
      .
    </p>
  );
}
