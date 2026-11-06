-- AlterEnum
ALTER TYPE "ews_rule" ADD VALUE 'forecast';

-- AlterTable
ALTER TABLE "ews_alerts" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "ix_ews_alerts_uko_active" ON "ews_alerts"("uko_id", "is_active");
