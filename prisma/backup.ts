/**
 * Cópia de segurança de todas as tabelas em JSON (sem depender de pg_dump).
 *
 *   npm run db:backup
 *
 * Grava backups/backup-<data>.json, fora do git. Rode antes de qualquer mudança de schema, em
 * especial antes de migrar a produção. Não é um restore automático: é a garantia de que nenhum
 * dado se perde, e qualquer tabela pode ser reinserida a partir dele.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Lista as tabelas do schema "public" no próprio banco: funciona antes e depois de qualquer migração.
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\_prisma%' ORDER BY tablename`;

  const dump: Record<string, unknown[]> = {};
  for (const { tablename } of tables) {
    // Nome vindo do catálogo do Postgres (não de entrada do usuário), entre aspas por causa das maiúsculas.
    dump[tablename] = await prisma.$queryRawUnsafe(`SELECT * FROM "${tablename.replaceAll('"', '""')}"`);
  }

  const dir = join(process.cwd(), "backups");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `backup-${new Date().toISOString().replaceAll(":", "-")}.json`);
  writeFileSync(file, JSON.stringify(dump, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));

  for (const [name, rows] of Object.entries(dump)) console.log(`${name}: ${rows.length}`);
  console.log(`Backup salvo em ${file}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
