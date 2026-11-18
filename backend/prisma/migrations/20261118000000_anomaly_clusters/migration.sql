-- CreateTable
CREATE TABLE "clustering_runs" (
    "id" BIGSERIAL NOT NULL,
    "model_version" VARCHAR(64) NOT NULL,
    "as_of" DATE NOT NULL,
    "k" SMALLINT NOT NULL,
    "metrics" TEXT[],
    "clusters" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clustering_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cluster_assignments" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "uko_id" BIGINT NOT NULL,
    "cluster_id" SMALLINT NOT NULL,
    "office_type" VARCHAR(32) NOT NULL,
    "urgency" "ews_severity" NOT NULL,
    "anomalies" TEXT[],
    "distance" DECIMAL(14,6) NOT NULL,
    "values" JSONB NOT NULL,
    "scores" JSONB NOT NULL,

    CONSTRAINT "cluster_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_cluster_assignments_uko" ON "cluster_assignments"("run_id", "uko_id");

-- CreateIndex
CREATE INDEX "ix_cluster_assignments_cluster" ON "cluster_assignments"("run_id", "cluster_id");

-- CreateIndex
CREATE INDEX "ix_cluster_assignments_uko" ON "cluster_assignments"("uko_id");

-- AddForeignKey
ALTER TABLE "cluster_assignments" ADD CONSTRAINT "cluster_assignments_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "clustering_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "cluster_assignments" ADD CONSTRAINT "cluster_assignments_uko_id_fkey" FOREIGN KEY ("uko_id") REFERENCES "ukos"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
