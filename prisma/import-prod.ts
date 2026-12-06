/**
 * Copia os dados da PRODUÇÃO para o banco LOCAL, para testar com contas reais.
 *
 *   npm run db:backup          (cópia do banco local antes de substituí-lo)
 *   npm run db:import-prod
 *
 * Precisa de PROD_DATABASE_URL no .env (arquivo fora do git). Garantias:
 *  - a produção só é LIDA: a leitura roda numa transação READ ONLY (o Postgres recusa qualquer escrita);
 *  - só grava se DATABASE_URL apontar para localhost, e nunca se as duas URLs forem iguais;
 *  - o banco local é SUBSTITUÍDO (tudo apagado e recriado com os dados de produção), numa transação;
 *  - códigos de e-mail e "dispositivos confiáveis" não são copiados (são da sessão de cada pessoa);
 *  - se a produção ainda tem o cargo antigo PREMIUM, a conta vira MEMBER com Premium manual sem
 *    prazo, exatamente como a migração prisma/sql/2026-12-03-privileges.sql fará lá.
 * Nada aqui altera a produção: o que você testar localmente fica só no seu computador.
 */
import { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const prodUrl = process.env.PROD_DATABASE_URL;
const localUrl = process.env.DATABASE_URL;

function host(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

type Row = Record<string, unknown>;

/** Mantém só as colunas que o schema local conhece (a produção pode ter um schema mais antigo). */
function pick(row: Row, fields: Record<string, string>): Row {
  const out: Row = {};
  for (const f of Object.values(fields)) if (f in row) out[f] = row[f];
  return out;
}

async function main() {
  if (!prodUrl) throw new Error("Defina PROD_DATABASE_URL no .env (a URL do banco de produção).");
  if (!localUrl) throw new Error("DATABASE_URL não definida.");
  if (prodUrl === localUrl) throw new Error("PROD_DATABASE_URL e DATABASE_URL são iguais: abortado.");
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host(localUrl))) {
    throw new Error(`DATABASE_URL não aponta para localhost (${host(localUrl)}): abortado para não sobrescrever outro banco.`);
  }

  const prod = new PrismaClient({ datasourceUrl: prodUrl });
  const local = new PrismaClient({ datasourceUrl: localUrl });

  try {
    // ---- Leitura da produção (somente leitura) -------------------------------------------------
    const data = await prod.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
        const tables = new Set(
          (await tx.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`).map(
            (t) => t.tablename,
          ),
        );
        // Enums lidos como texto: a produção pode ter valores que o schema local não tem (ex.: PREMIUM).
        const read = async (table: string, sql: string): Promise<Row[]> =>
          tables.has(table) ? tx.$queryRawUnsafe<Row[]>(sql) : [];
        return {
          users: await read("User", `SELECT *, "role"::text AS "role" FROM "User"`),
          profiles: await read("Profile", `SELECT *, "backgroundType"::text AS "backgroundType" FROM "Profile"`),
          socialLinks: await read("SocialLink", `SELECT * FROM "SocialLink"`),
          tracks: await read("Track", `SELECT * FROM "Track"`),
          likes: await read("ProfileLike", `SELECT * FROM "ProfileLike"`),
          grants: await read("PremiumGrant", `SELECT *, "source"::text AS "source" FROM "PremiumGrant"`),
          audit: await read("AuditLog", `SELECT *, "actorRole"::text AS "actorRole", "action"::text AS "action" FROM "AuditLog"`),
          stripeEvents: await read("StripeEvent", `SELECT * FROM "StripeEvent"`),
        };
      },
      { timeout: 120_000 },
    );

    // ---- Cargo antigo PREMIUM -> MEMBER + Premium manual -----------------------------------------
    const now = new Date();
    const legacyGrants: Row[] = [];
    const users = data.users.map((u) => {
      if (u.role !== "PREMIUM") return u;
      legacyGrants.push({
        id: randomUUID(),
        userId: u.id,
        source: "MANUAL",
        reason: "Migrado do antigo cargo Premium",
        createdAt: now,
        updatedAt: now,
      });
      return { ...u, role: "MEMBER" };
    });

    // ---- Escrita no banco local (substitui tudo) -------------------------------------------------
    await local.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `TRUNCATE "AuditLog", "PremiumGrant", "StripeEvent", "ProfileLike", "Track", "SocialLink", "Profile", "TrustedDevice", "AuthChallenge", "User" CASCADE`,
        );
        const put = async <T>(rows: Row[], fields: Record<string, string>, create: (d: T[]) => Promise<unknown>) => {
          if (rows.length) await create(rows.map((r) => pick(r, fields)) as T[]);
        };
        await put(users, Prisma.UserScalarFieldEnum, (d: Prisma.UserCreateManyInput[]) => tx.user.createMany({ data: d }));
        await put(data.profiles, Prisma.ProfileScalarFieldEnum, (d: Prisma.ProfileCreateManyInput[]) =>
          tx.profile.createMany({ data: d }),
        );
        await put(data.socialLinks, Prisma.SocialLinkScalarFieldEnum, (d: Prisma.SocialLinkCreateManyInput[]) =>
          tx.socialLink.createMany({ data: d }),
        );
        await put(data.tracks, Prisma.TrackScalarFieldEnum, (d: Prisma.TrackCreateManyInput[]) => tx.track.createMany({ data: d }));
        await put(data.likes, Prisma.ProfileLikeScalarFieldEnum, (d: Prisma.ProfileLikeCreateManyInput[]) =>
          tx.profileLike.createMany({ data: d }),
        );
        await put([...data.grants, ...legacyGrants], Prisma.PremiumGrantScalarFieldEnum, (d: Prisma.PremiumGrantCreateManyInput[]) =>
          tx.premiumGrant.createMany({ data: d }),
        );
        await put(data.audit, Prisma.AuditLogScalarFieldEnum, (d: Prisma.AuditLogCreateManyInput[]) =>
          tx.auditLog.createMany({ data: d }),
        );
        await put(data.stripeEvents, Prisma.StripeEventScalarFieldEnum, (d: Prisma.StripeEventCreateManyInput[]) =>
          tx.stripeEvent.createMany({ data: d }),
        );
      },
      { timeout: 120_000 },
    );

    console.log("Copiado da produção para o banco local:");
    console.table({
      contas: users.length,
      perfis: data.profiles.length,
      redes: data.socialLinks.length,
      músicas: data.tracks.length,
      curtidas: data.likes.length,
      "premium (concessões)": data.grants.length + legacyGrants.length,
      "  vindas do cargo PREMIUM": legacyGrants.length,
      "log de auditoria": data.audit.length,
    });
  } finally {
    await Promise.all([prod.$disconnect(), local.$disconnect()]);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
