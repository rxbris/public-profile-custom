import { z } from "zod";
import { ACTIVITY_TYPES, MAX_TRACKS, SOCIAL_PLATFORMS } from "@/types";
import { DISCORD_ID_RE } from "@/lib/utils";
import { HEX_COLOR_RE } from "@/lib/card-surface";
import { BACKGROUND_EFFECTS } from "@/lib/background-effects";
import { DISPLAY_NAME_EFFECTS, DISPLAY_NAME_FONTS } from "@/lib/display-name";
import { BADGE_IDS } from "@/lib/badges";
import { ASSIGNABLE_ROLES, BAN_DURATIONS, REASON_MAX, REASON_MIN, type BanDuration } from "@/lib/roles";
import { MANUAL_PREMIUM_DURATIONS, type ManualPremiumDuration } from "@/lib/premium";

// ---------------------------------------------------------------------------
// Primitivas de sanitização
// ---------------------------------------------------------------------------

// Remove tags HTML, caracteres de controle (exceto quebra de linha) e colapsa espaços.
export function sanitizeText(value: string): string {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Texto livre sanitizado com limite de tamanho. */
const safeText = (max: number) =>
  z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().max(max, `Máximo de ${max} caracteres.`));

/** Texto opcional: string vazia vira null. */
const optionalText = (max: number) =>
  z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().max(max, `Máximo de ${max} caracteres.`))
    .transform((v) => (v === "" ? null : v))
    .nullable();

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** URL externa estrita: apenas https://, sem credenciais embutidas. Bloqueia javascript:, data:, http:, etc. */
const httpsUrl = z
  .string()
  .trim()
  .max(2048, "URL muito longa.")
  .refine(isHttpsUrl, "Use uma URL válida começando com https://");

// ---------------------------------------------------------------------------
// Schemas de entrada
// ---------------------------------------------------------------------------

/** Formato de username: login, cadastro e as APIs públicas (/api/views, /api/presence) usam o mesmo. */
export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Usuário deve ter ao menos 3 caracteres.")
  .max(30, "Usuário deve ter no máximo 30 caracteres.")
  .regex(/^[a-zA-Z0-9_.-]+$/, "Usuário contém caracteres inválidos.")
  // Nomes só de pontuação ("...", "---") viram URLs confusas e fáceis de imitar.
  .regex(/[a-zA-Z0-9]/, "Usuário precisa ter ao menos uma letra ou número.");

/**
 * Nome NOVO (cadastro, Admin, checagem de disponibilidade): além do formato, sem ponto no começo/fim
 * nem pontos seguidos (".well-known", "a..b"). Contas antigas continuam entrando com o formato acima.
 */
export const newUsernameSchema = usernameSchema.pipe(
  z
    .string()
    .refine((v) => !v.startsWith(".") && !v.endsWith("."), "Usuário não pode começar nem terminar com ponto.")
    .refine((v) => !v.includes(".."), "Usuário não pode ter pontos seguidos."),
);

/** Troca do próprio nome de usuário pelo painel (o código vai ao e-mail da conta). */
export const changeUsernameSchema = z.object({ newUsername: newUsernameSchema }).strict();

// Senhas mais usadas (vazamentos públicos) que passariam no tamanho mínimo.
const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "12345678", "123456789", "1234567890", "12341234", "11111111", "00000000", "87654321", "123123123",
  "password", "password1", "password123", "qwerty123", "qwertyuiop", "abc12345", "iloveyou", "admin123",
  "senha123", "senha1234", "mudar123", "brasil123", "teste123", "flamengo",
]);

/** Senha nova: 8 a 128 caracteres e fora da lista das mais comuns. */
const newPassword = z
  .string()
  .min(8, "Senha deve ter ao menos 8 caracteres.")
  .max(128, "Senha muito longa.")
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), "Senha muito comum. Escolha outra.");

/** A senha não pode ser o próprio usuário nem o e-mail (sem diferenciar maiúsculas). */
export function passwordMatchesIdentity(password: string, ...identity: (string | null | undefined)[]): boolean {
  const p = password.trim().toLowerCase();
  return identity.some((v) => !!v && (p === v.toLowerCase() || p === v.toLowerCase().split("@")[0]));
}

const IDENTITY_PASSWORD_MSG = "A senha não pode ser igual ao usuário ou ao e-mail.";

export const loginSchema = z.object({
  username: usernameSchema,
  password: newPassword,
});

/** Porcentagem inteira de 0 a 100 (transparência e desfoque do card público). */
const percent = z.number().int().min(0).max(100);

/** Cor #rrggbb, guardada em minúsculas. */
const hexColor = z
  .string()
  .trim()
  .regex(HEX_COLOR_RE, "Use uma cor no formato #rrggbb.")
  .transform((v) => v.toLowerCase());

export const profileUpdateSchema = z
  .object({
    displayName: safeText(32).pipe(z.string().min(1, "Nome é obrigatório.")),
    displayNameFont: z.enum(DISPLAY_NAME_FONTS),
    displayNameEffect: z.enum(DISPLAY_NAME_EFFECTS),
    bio: optionalText(160),
    location: optionalText(60),
    // Avatar, cursor e fundo (URL e tipo) NÃO entram aqui: só por /api/upload, que confere a posse do arquivo.
    hasHaloEffect: z.boolean(),
    backgroundEffect: z.enum(BACKGROUND_EFFECTS),
    discordUserId: z
      .string()
      .trim()
      .refine((v) => v === "" || DISCORD_ID_RE.test(v), "ID do Discord deve ter 17–20 dígitos.")
      .transform((v) => (v === "" ? null : v))
      .nullable(),
    showDiscordStatus: z.boolean(),
    manualStatusText: optionalText(80),
    manualActivityType: z.enum(ACTIVITY_TYPES).nullable(),
    shuffleTracks: z.boolean(),
    cardOpacity: percent,
    cardBlur: percent,
    cardBgColor: hexColor,
    cardNameColor: hexColor.nullable(),
    cardTextColor: hexColor.nullable(),
    presenceOpacity: percent,
    presenceBlur: percent,
    presenceBgColor: hexColor,
    presenceTextColor: hexColor.nullable(),
  })
  .partial()
  .strict()
  .superRefine((data, ctx) => {
    // Modos exclusivos: atividade manual (tipo definido) não pode coexistir com o status do Discord.
    if (data.showDiscordStatus === true && data.manualActivityType) {
      ctx.addIssue({
        code: "custom",
        path: ["manualActivityType"],
        message: "Desative a atividade manual para mostrar o status do Discord.",
      });
    }
    if (data.manualActivityType && "manualStatusText" in data && !data.manualStatusText) {
      ctx.addIssue({ code: "custom", path: ["manualStatusText"], message: "Informe o texto da atividade manual." });
    }
  });

export const socialLinkSchema = z
  .object({
    platform: z.enum(SOCIAL_PLATFORMS),
    label: optionalText(40).optional(),
    url: httpsUrl,
    isActive: z.boolean().optional(),
  })
  .strict();

/**
 * Aba Redes: a lista inteira, na ordem do card. id = link já salvo; null = link novo. O que estava salvo
 * e não veio na lista é apagado (o servidor confere que cada id é do próprio perfil).
 */
export const socialLinksSaveSchema = z
  .array(
    z
      .object({
        id: z.uuid("ID inválido.").nullable(),
        platform: z.enum(SOCIAL_PLATFORMS),
        label: optionalText(40),
        url: httpsUrl,
        isActive: z.boolean(),
      })
      .strict(),
  )
  .max(20, "Limite de 20 redes.")
  .refine((list) => {
    const ids = list.flatMap((l) => (l.id ? [l.id] : []));
    return new Set(ids).size === ids.length;
  }, "Links duplicados.");

/** Arquivo enviado com `stage: true` em /api/upload: chave + token de posse emitidos para este perfil. */
export const stagedUploadSchema = z.object({ key: z.string().max(200), token: z.string().max(200) }).strict();

/**
 * Gerenciador de áudio: a playlist inteira, na ordem, e o "embaralhar". Faixa nova (id null) precisa de
 * um arquivo de áudio preparado; capa: ausente = mantém, null = remove, objeto = troca.
 */
export const tracksSaveSchema = z
  .object({
    tracks: z
      .array(
        z
          .object({
            id: z.uuid("ID inválido.").nullable(),
            title: optionalText(60),
            artist: optionalText(60),
            audio: stagedUploadSchema.optional(),
            cover: stagedUploadSchema.nullable().optional(),
          })
          .strict()
          .refine((t) => t.id !== null || t.audio !== undefined, "Áudio novo sem arquivo."),
      )
      .max(MAX_TRACKS, `Limite de ${MAX_TRACKS} músicas.`)
      .refine((list) => {
        const ids = list.flatMap((t) => (t.id ? [t.id] : []));
        return new Set(ids).size === ids.length;
      }, "Músicas duplicadas."),
    shuffleTracks: z.boolean(),
  })
  .strict();

export const trackUpdateSchema = z
  .object({
    title: optionalText(60),
    artist: optionalText(60),
  })
  .strict();

export const idSchema = z.uuid("ID inválido.");

// ---------------------------------------------------------------------------
// Admin (equipe: Ultra e moderadores)
// ---------------------------------------------------------------------------

/** ULTRA não está entre as opções: o painel nunca consegue atribuí-lo. */
export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES, "Cargo inválido.");

/**
 * Motivo de uma ação da equipe: obrigatório, vai para o log de auditoria ("por quê").
 * No banimento ele também aparece para a pessoa banida no login.
 */
export const reasonSchema = z
  .string("Informe o motivo.")
  .transform(sanitizeText)
  .pipe(
    z
      .string()
      .min(REASON_MIN, `Informe o motivo (mín. ${REASON_MIN} caracteres).`)
      .max(REASON_MAX, `Máximo de ${REASON_MAX} caracteres.`),
  );

export const reasonOnlySchema = z.object({ reason: reasonSchema }).strict();

export const roleChangeSchema = z.object({ role: assignableRoleSchema, reason: reasonSchema }).strict();

export const premiumGrantSchema = z
  .object({
    duration: z.enum(
      Object.keys(MANUAL_PREMIUM_DURATIONS) as [ManualPremiumDuration, ...ManualPremiumDuration[]],
      "Prazo inválido.",
    ),
    reason: reasonSchema,
  })
  .strict();

export const adminCreateUserSchema = loginSchema
  .extend({ username: newUsernameSchema, role: assignableRoleSchema })
  .strict()
  .refine((d) => !passwordMatchesIdentity(d.password, d.username), { path: ["password"], message: IDENTITY_PASSWORD_MSG });

/** Confirmação de senha: o erro aparece no campo de confirmação. */
const PASSWORD_MISMATCH = { path: ["confirmPassword"], message: "As senhas não coincidem." };
const newPasswordConfirmed = (d: { newPassword: string; confirmPassword: string }) =>
  d.newPassword === d.confirmPassword;

/** Troca da própria senha: exige a atual e a nova duas vezes (iguais e diferente da atual). */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha atual.").max(128, "Senha muito longa."),
    newPassword: loginSchema.shape.password,
    confirmPassword: z.string(),
  })
  .strict()
  .refine(newPasswordConfirmed, PASSWORD_MISMATCH)
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ["newPassword"],
    message: "A nova senha precisa ser diferente da atual.",
  });

/** Conta sem senha (criada pelo Google) definindo a primeira: só a nova, duas vezes. */
export const setPasswordSchema = z
  .object({
    newPassword: loginSchema.shape.password,
    confirmPassword: z.string(),
  })
  .strict()
  .refine(newPasswordConfirmed, PASSWORD_MISMATCH);

// ---------------------------------------------------------------------------
// Cadastro, login e verificação por e-mail
// ---------------------------------------------------------------------------

/** E-mail guardado sempre em minúsculas (é único sem diferenciar maiúsculas). */
export const emailSchema = z
  .string("Informe um e-mail.")
  .trim()
  .toLowerCase()
  .min(1, "Informe um e-mail.")
  .max(254, "E-mail muito longo.")
  .pipe(z.email("Informe um e-mail válido."));

/** Login aceita o nome de usuário OU o e-mail da conta. */
export const loginIdentifierSchema = z
  .object({
    identifier: z.string().trim().min(1, "Informe seu usuário ou e-mail.").max(254),
    password: z.string().min(1, "Informe sua senha.").max(128, "Senha muito longa."),
  })
  .strict();

export const signupSchema = z
  .object({
    username: newUsernameSchema,
    email: emailSchema,
    password: loginSchema.shape.password,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((d) => d.password === d.confirmPassword, PASSWORD_MISMATCH)
  .refine((d) => !passwordMatchesIdentity(d.password, d.username, d.email), {
    path: ["password"],
    message: IDENTITY_PASSWORD_MSG,
  });

/** Código de verificação: exatamente 6 dígitos (espaços colados junto são ignorados). */
export const codeSchema = z
  .string("Informe o código.")
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "O código tem 6 dígitos."));

export const verifyCodeSchema = z
  .object({
    challengeId: idSchema,
    code: codeSchema,
    trustDevice: z.boolean().optional(),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    challengeId: idSchema,
    code: codeSchema,
    newPassword: loginSchema.shape.password,
    confirmPassword: z.string(),
  })
  .strict()
  .refine(newPasswordConfirmed, PASSWORD_MISMATCH);

/** Troca/cadastro de e-mail pelo painel. A senha atual é exigida quando a conta tem senha. */
export const changeEmailSchema = z
  .object({
    newEmail: emailSchema,
    currentPassword: z.string().max(128, "Senha muito longa."),
  })
  .strict();

/** Troca de e-mail: um código chega no e-mail atual e outro no novo. */
export const confirmEmailChangeSchema = z
  .object({
    challengeId: idSchema,
    code: codeSchema,
    newEmailCode: codeSchema.optional(),
  })
  .strict();

export const banSchema = z
  .object({
    duration: z.enum(Object.keys(BAN_DURATIONS) as [BanDuration, ...BanDuration[]], "Duração inválida."),
    // Obrigatório: vai para o log de auditoria e aparece para a pessoa no login.
    reason: reasonSchema,
  })
  .strict();

export const reorderSchema = z
  .array(idSchema)
  .min(1)
  .max(50)
  .refine((ids) => new Set(ids).size === ids.length, "IDs duplicados.");

/** Converte erros do Zod em { campo: [mensagens] } para feedback no formulário. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Badges atribuídos pela conta Ultra: ids conhecidos, sem repetição, na ordem escolhida. */
/** Filtro do log de auditoria: página anterior a `before` (id do último registro visto). */
export const auditQuerySchema = z
  .object({
    before: idSchema.optional(),
    username: z.string().trim().toLowerCase().max(30).optional(),
  })
  .strict();

export const badgesSchema = z
  .array(z.enum(BADGE_IDS))
  .max(BADGE_IDS.length)
  .refine((ids) => new Set(ids).size === ids.length, "Badge repetido.");
