-- Migração: estatísticas de visitas (visitas e cliques nos links, com o tipo de aparelho) e troca do
-- nome de usuário confirmada por código no e-mail.
--
--   npm run db:backup
--   npx prisma db execute --file prisma/sql/2026-12-08-visit-stats-username.sql --schema prisma/schema.prisma
--   npx prisma db push          (deve responder que o banco já está em sincronia)
--
-- Rodar DEPOIS de 2026-12-08-premium-features.sql.
-- Só acrescenta (duas tabelas novas, uma coluna opcional, um tipo novo e um valor novo num tipo
-- existente): nenhum dado muda.
-- Tudo numa transação: se qualquer passo falhar (ou o script já tiver sido aplicado), nada muda.

BEGIN;

-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('DESKTOP', 'TABLET', 'PHONE');

-- AlterEnum
ALTER TYPE "ChallengePurpose" ADD VALUE 'USERNAME_CHANGE';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "usernameChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProfileVisit" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "visitorId" TEXT,
    "device" "DeviceKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkClick" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "device" "DeviceKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LinkClick_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProfileVisit_profileId_createdAt_idx" ON "ProfileVisit"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "ProfileVisit_visitorId_idx" ON "ProfileVisit"("visitorId");

-- CreateIndex
CREATE INDEX "LinkClick_profileId_createdAt_idx" ON "LinkClick"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "LinkClick_linkId_idx" ON "LinkClick"("linkId");

-- AddForeignKey
ALTER TABLE "ProfileVisit" ADD CONSTRAINT "ProfileVisit_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfileVisit" ADD CONSTRAINT "ProfileVisit_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkClick" ADD CONSTRAINT "LinkClick_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkClick" ADD CONSTRAINT "LinkClick_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "SocialLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
