-- Migração: recursos Premium — jogos favoritos, layout do perfil (beta) e mural de comentários.
--
--   npm run db:backup
--   npx prisma db execute --file prisma/sql/2026-12-08-premium-features.sql --schema prisma/schema.prisma
--   npx prisma db push          (deve responder que o banco já está em sincronia)
--
-- Só acrescenta (colunas com valor padrão e uma tabela nova): nenhum dado existente muda.
-- Tudo numa transação: se qualquer passo falhar (ou o script já tiver sido aplicado), nada muda.

BEGIN;

-- CreateEnum
CREATE TYPE "CommentStatus" AS ENUM ('PENDING', 'APPROVED');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "commentsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "favoriteGames" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "layout" JSONB;

-- CreateTable
CREATE TABLE "ProfileComment" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProfileComment_profileId_status_createdAt_idx" ON "ProfileComment"("profileId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ProfileComment_authorId_profileId_idx" ON "ProfileComment"("authorId", "profileId");

-- AddForeignKey
ALTER TABLE "ProfileComment" ADD CONSTRAINT "ProfileComment_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfileComment" ADD CONSTRAINT "ProfileComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


COMMIT;
