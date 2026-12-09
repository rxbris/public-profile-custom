import "server-only";
import { BRAND_NAME } from "@/lib/brand";

/**
 * Envio de e-mails transacionais pelo Resend (API HTTP, sem SDK).
 *
 * - Produção: RESEND_API_KEY e EMAIL_FROM são obrigatórios (ex.: EMAIL_FROM="mypfp.me <nao-responda@mypfp.me>").
 *   O domínio do remetente precisa estar verificado no painel do Resend.
 * - Desenvolvimento sem chave: o e-mail (com o código) é impresso no terminal do `next dev`.
 */

type MailMessage = { to: string; subject: string; text: string; html: string };

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export async function sendMail(msg: MailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY e EMAIL_FROM precisam estar definidos para enviar e-mails.");
    }
    console.info(`\n[email:dev] Para: ${msg.to}\n[email:dev] Assunto: ${msg.subject}\n${msg.text}\n`);
    return;
  }

  const res = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Resend HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
  }
}

/** "fabio@gmail.com" -> "fa***@gmail.com": mostra para onde o código foi sem expor o e-mail inteiro. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const visible = user.length <= 2 ? user.slice(0, 1) : user.slice(0, 2);
  return `${visible}***@${domain}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Moldura simples, com estilos inline (clientes de e-mail ignoram <style>). */
function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#0a0a0a;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#e5e5e5">
<div style="max-width:440px;margin:0 auto;background:#141414;border:1px solid #262626;border-radius:20px;padding:32px">
<p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#737373">${escapeHtml(BRAND_NAME)}</p>
<h1 style="margin:0 0 16px;font-size:22px;color:#ffffff">${escapeHtml(title)}</h1>
${bodyHtml}
</div></body></html>`;
}

const paragraph = (text: string) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#d4d4d4">${escapeHtml(text)}</p>`;

export type CodeEmailKind =
  | "signup"
  | "login"
  | "password_change"
  | "password_reset"
  | "email_add"
  | "email_change_old"
  | "email_change_new"
  | "username_change";

const CODE_COPY: Record<CodeEmailKind, { subject: string; title: string; intro: string }> = {
  signup: {
    subject: "Confirme seu cadastro",
    title: "Confirme seu e-mail",
    intro: "Use o código abaixo para concluir a criação da sua conta.",
  },
  login: {
    subject: "Seu código de acesso",
    title: "Código de acesso",
    intro: "Alguém (provavelmente você) entrou com a sua senha. Use o código abaixo para concluir o login.",
  },
  password_change: {
    subject: "Confirme a troca de senha",
    title: "Troca de senha",
    intro: "Recebemos um pedido para trocar a senha da sua conta. Use o código abaixo para confirmar.",
  },
  password_reset: {
    subject: "Redefinição de senha",
    title: "Redefinir senha",
    intro: "Recebemos um pedido para redefinir a senha da sua conta. Use o código abaixo para criar uma nova senha.",
  },
  email_add: {
    subject: "Confirme seu e-mail",
    title: "Confirme seu e-mail",
    intro: "Use o código abaixo para vincular este e-mail à sua conta.",
  },
  email_change_old: {
    subject: "Confirme a troca de e-mail",
    title: "Troca de e-mail",
    intro: "Recebemos um pedido para trocar o e-mail da sua conta. Este é o código enviado ao e-mail ATUAL.",
  },
  email_change_new: {
    subject: "Confirme seu novo e-mail",
    title: "Confirme o novo e-mail",
    intro: "Este é o código enviado ao NOVO e-mail da sua conta. Use-o junto com o código enviado ao e-mail atual.",
  },
  username_change: {
    subject: "Confirme a troca do nome de usuário",
    title: "Troca de nome de usuário",
    intro:
      "Recebemos um pedido para trocar o nome de usuário da sua conta (o do login e o do endereço do perfil). Use o código abaixo para confirmar.",
  },
};

export function codeEmail(kind: CodeEmailKind, code: string, username?: string): Omit<MailMessage, "to"> {
  const copy = CODE_COPY[kind];
  const hello = username ? `Olá, ${username}!` : "Olá!";
  const footer =
    "O código vale por 10 minutos. Se não foi você, ignore este e-mail: sem o código ninguém conclui a operação.";
  return {
    subject: `${copy.subject}: ${code} · ${BRAND_NAME}`,
    text: `${hello}\n\n${copy.intro}\n\nCódigo: ${code}\n\n${footer}`,
    html: layout(
      copy.title,
      paragraph(hello) +
        paragraph(copy.intro) +
        `<p style="margin:20px 0;padding:16px;border-radius:14px;background:#0a0a0a;border:1px solid #262626;text-align:center;font-size:32px;font-weight:bold;letter-spacing:10px;color:#ffffff">${escapeHtml(code)}</p>` +
        `<p style="margin:0;font-size:13px;line-height:1.5;color:#737373">${escapeHtml(footer)}</p>`,
    ),
  };
}

export type SecurityNoticeKind = "password_changed" | "email_changed" | "username_changed" | "signup_attempt";

const NOTICE_COPY: Record<SecurityNoticeKind, { subject: string; body: string; warn: string }> = {
  password_changed: {
    subject: "Sua senha foi alterada",
    body: "A senha da sua conta acabou de ser alterada e as sessões abertas em outros dispositivos foram desconectadas.",
    warn: `Se não foi você, entre em contato com o suporte do ${BRAND_NAME} imediatamente.`,
  },
  email_changed: {
    subject: "O e-mail da sua conta foi alterado",
    body: "O e-mail vinculado à sua conta acabou de ser trocado. As sessões abertas foram desconectadas e, a partir de agora, os códigos de verificação vão para o novo e-mail.",
    warn: `Se não foi você, entre em contato com o suporte do ${BRAND_NAME} imediatamente.`,
  },
  username_changed: {
    subject: "O seu nome de usuário foi alterado",
    body: "O nome de usuário da sua conta acabou de ser trocado. A partir de agora, use o novo nome para entrar, e o seu perfil fica no novo endereço. O endereço antigo deixou de funcionar.",
    warn: `Se não foi você, entre em contato com o suporte do ${BRAND_NAME} imediatamente.`,
  },
  signup_attempt: {
    subject: "Tentativa de cadastro com o seu e-mail",
    body: "Alguém tentou criar uma conta nova usando este e-mail, mas ele já está vinculado à sua conta. Nenhuma conta nova foi criada.",
    warn: "Se foi você, é só entrar normalmente ou usar “Esqueci minha senha”. Se não foi, ignore este aviso.",
  },
};

/** Aviso enviado DEPOIS de uma mudança sensível: quem não reconhece fica sabendo na hora. */
function securityNoticeEmail(kind: SecurityNoticeKind, username: string): Omit<MailMessage, "to"> {
  const copy = NOTICE_COPY[kind];
  return {
    subject: `${copy.subject} · ${BRAND_NAME}`,
    text: `Olá, ${username}!\n\n${copy.body}\n\n${copy.warn}`,
    html: layout(copy.subject, paragraph(`Olá, ${username}!`) + paragraph(copy.body) + paragraph(copy.warn)),
  };
}

/** Avisos de segurança não podem derrubar a operação que já foi concluída: falha só vai para o log. */
export async function sendSecurityNotice(
  to: string | null,
  kind: SecurityNoticeKind,
  username: string,
): Promise<void> {
  if (!to) return;
  try {
    await sendMail({ to, ...securityNoticeEmail(kind, username) });
  } catch (err) {
    console.error("[email] aviso de segurança não enviado:", err);
  }
}
