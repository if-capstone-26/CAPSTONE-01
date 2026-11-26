-- CreateTable
CREATE TABLE "ingest_fingerprints" (
    "job" VARCHAR(32) NOT NULL,
    "input_hash" VARCHAR(64) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ingest_fingerprints_pkey" PRIMARY KEY ("job")
);
