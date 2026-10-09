-- AlterTable
ALTER TABLE "users" ADD COLUMN     "uko_id" BIGINT;

-- CreateTable
CREATE TABLE "ukos" (
    "id" BIGSERIAL NOT NULL,
    "area_id" BIGINT NOT NULL,
    "region_id" BIGINT NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ukos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ukos_code_key" ON "ukos"("code");

-- CreateIndex
CREATE INDEX "ix_ukos_area" ON "ukos"("area_id");

-- CreateIndex
CREATE INDEX "ix_ukos_region" ON "ukos"("region_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_ukos_id_scope" ON "ukos"("id", "area_id", "region_id");

-- CreateIndex
CREATE INDEX "ix_users_uko" ON "users"("uko_id");

-- AddForeignKey
ALTER TABLE "ukos" ADD CONSTRAINT "fk_ukos_area" FOREIGN KEY ("area_id", "region_id") REFERENCES "areas"("id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "fk_users_uko" FOREIGN KEY ("uko_id", "area_id", "region_id") REFERENCES "ukos"("id", "area_id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;


-- Hand-written: constructs Prisma schema cannot express

-- AddCheckConstraint: only operational users belong to a UKO (NOT VALID so existing rows can be backfilled)
ALTER TABLE "users" ADD CONSTRAINT "ck_users_uko_scope" CHECK (
    ("role" = 'operational' AND "uko_id" IS NOT NULL) OR
    ("role" <> 'operational' AND "uko_id" IS NULL)
) NOT VALID;
