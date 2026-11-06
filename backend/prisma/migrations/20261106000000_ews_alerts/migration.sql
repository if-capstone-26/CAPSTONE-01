-- CreateEnum
CREATE TYPE "ews_severity" AS ENUM ('info', 'warning', 'critical');

-- CreateEnum
CREATE TYPE "ews_rule" AS ENUM ('band', 'drift', 'regime');

-- CreateTable
CREATE TABLE "ews_alerts" (
    "id" BIGSERIAL NOT NULL,
    "uko_id" BIGINT NOT NULL,
    "metric" VARCHAR(32) NOT NULL,
    "rule" "ews_rule" NOT NULL,
    "severity" "ews_severity" NOT NULL,
    "detected_on" DATE NOT NULL,
    "last_seen_on" DATE NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "value" DECIMAL(24,6) NOT NULL,
    "z_score" DECIMAL(14,6),
    "sigma_ewma" DECIMAL(14,6),
    "sigma_rolling" DECIMAL(14,6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ews_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_ews_alerts_uko_last_seen" ON "ews_alerts"("uko_id", "last_seen_on");

-- CreateIndex
CREATE UNIQUE INDEX "uq_ews_alerts_episode" ON "ews_alerts"("uko_id", "metric", "rule", "detected_on");

-- AddForeignKey
ALTER TABLE "ews_alerts" ADD CONSTRAINT "ews_alerts_uko_id_fkey" FOREIGN KEY ("uko_id") REFERENCES "ukos"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
