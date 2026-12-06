-- Migração: Premium deixa de ser cargo e vira concessão (PremiumGrant); cargo MODERATOR; log de
-- auditoria; tabelas de apoio do Stripe.
--
--   npm run db:backup
--   npx prisma db execute --file prisma/sql/2026-12-03-privileges.sql --schema prisma/schema.prisma
--   npx prisma db push          (deve responder que o banco já está em sincronia)
--
-- Por que um SQL e não só "db push": o push trocaria o enum Role sem saber o que fazer com quem é
-- PREMIUM hoje. Aqui, antes da troca, cada conta PREMIUM ganha uma concessão MANUAL (ninguém perde o
-- Premium) e só então volta a ser MEMBER no cargo.
--
-- Tudo numa transação: se qualquer passo falhar (ou o script já tiver sido aplicado), nada muda.

BEGIN;

CREATE TYPE "PremiumSource" AS ENUM ('MANUAL', 'STRIPE_MONTHLY', 'STRIPE_LIFETIME');
CREATE TYPE "AuditAction" AS ENUM ('USER_CREATE', 'USER_DELETE', 'ROLE_CHANGE', 'PREMIUM_GRANT', 'PREMIUM_REVOKE', 'BAN', 'UNBAN', 'BADGES_CHANGE');

ALTER TABLE "User" ADD COLUMN "stripeCustomerId" TEXT;
CREATE UNIQUE INDEX "User_stripeCustomerId_key" ON "User"("stripeCustomerId");

CREATE TABLE "PremiumGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "PremiumSource" NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "grantedById" TEXT,
    "reason" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripeCheckoutSessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PremiumGrant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PremiumGrant_stripeSubscriptionId_key" ON "PremiumGrant"("stripeSubscriptionId");
CREATE UNIQUE INDEX "PremiumGrant_stripeCheckoutSessionId_key" ON "PremiumGrant"("stripeCheckoutSessionId");
CREATE INDEX "PremiumGrant_userId_revokedAt_idx" ON "PremiumGrant"("userId", "revokedAt");
ALTER TABLE "PremiumGrant" ADD CONSTRAINT "PremiumGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PremiumGrant" ADD CONSTRAINT "PremiumGrant_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Quem é PREMIUM hoje vira uma concessão MANUAL sem prazo (o Premium continua igual).
INSERT INTO "PremiumGrant" ("id", "userId", "source", "reason", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'MANUAL', 'Migrado do antigo cargo Premium', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "User" WHERE "role"::text = 'PREMIUM';

-- Troca do enum Role: PREMIUM sai (vira MEMBER no cargo), MODERATOR entra.
CREATE TYPE "Role_new" AS ENUM ('MEMBER', 'MODERATOR', 'ULTRA');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new"
  USING (CASE WHEN "role"::text = 'PREMIUM' THEN 'MEMBER' ELSE "role"::text END)::"Role_new";
ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "Role_old";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'MEMBER';

CREATE TABLE "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorUsername" TEXT NOT NULL,
    "actorRole" "Role" NOT NULL,
    "action" "AuditAction" NOT NULL,
    "targetId" TEXT,
    "targetUsername" TEXT,
    "reason" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");
CREATE INDEX "AuditLog_targetId_createdAt_idx" ON "AuditLog"("targetId", "createdAt");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
