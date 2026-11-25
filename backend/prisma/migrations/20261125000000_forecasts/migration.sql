-- CreateTable
CREATE TABLE "forecasts" (
    "id" BIGSERIAL NOT NULL,
    "uko_id" BIGINT NOT NULL,
    "series" VARCHAR(32) NOT NULL,
    "target_date" DATE NOT NULL,
    "as_of" DATE NOT NULL,
    "value" DECIMAL(24,6) NOT NULL,
    "lower" DECIMAL(24,6) NOT NULL,
    "upper" DECIMAL(24,6) NOT NULL,
    "model" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_forecasts_series" ON "forecasts"("uko_id", "series");

-- AddForeignKey
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_uko_id_fkey" FOREIGN KEY ("uko_id") REFERENCES "ukos"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
