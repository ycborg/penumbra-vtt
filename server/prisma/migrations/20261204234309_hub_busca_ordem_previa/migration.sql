-- DropIndex
DROP INDEX "table_members_userId_idx";

-- AlterTable
ALTER TABLE "table_members" ADD COLUMN     "lastOpenedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "tables" ADD COLUMN     "mapImage" TEXT,
ALTER COLUMN "inviteCode" SET DATA TYPE VARCHAR(64);

-- CreateIndex
CREATE INDEX "table_members_userId_lastOpenedAt_idx" ON "table_members"("userId", "lastOpenedAt");
