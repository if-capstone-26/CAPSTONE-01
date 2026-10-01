-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('operational', 'area', 'regional');

-- CreateEnum
CREATE TYPE "content_source" AS ENUM ('catalog', 'generated');

-- CreateEnum
CREATE TYPE "score_scope" AS ENUM ('user', 'area', 'region', 'global');

-- CreateEnum
CREATE TYPE "run_status" AS ENUM ('pending', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "metric_direction" AS ENUM ('higher_is_better', 'lower_is_better');

-- CreateTable
CREATE TABLE "regions" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "areas" (
    "id" BIGSERIAL NOT NULL,
    "region_id" BIGINT NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" BIGSERIAL NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "role" "user_role" NOT NULL,
    "region_id" BIGINT NOT NULL,
    "area_id" BIGINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "unit" VARCHAR(32),
    "direction" "metric_direction" NOT NULL,
    "default_target" DECIMAL(18,4),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_values" (
    "id" BIGSERIAL NOT NULL,
    "metric_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "area_id" BIGINT NOT NULL,
    "region_id" BIGINT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "value" DECIMAL(18,4) NOT NULL,
    "target_value" DECIMAL(18,4),
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "summary_runs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" BIGINT NOT NULL,
    "area_id" BIGINT NOT NULL,
    "region_id" BIGINT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "status" "run_status" NOT NULL DEFAULT 'pending',
    "summary_text" TEXT,
    "metrics" JSONB,
    "model_version" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "summary_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cluster_templates" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cluster_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" BIGSERIAL NOT NULL,
    "cluster_template_id" BIGINT,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT NOT NULL,
    "base_score" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "source" "content_source" NOT NULL,
    "origin_run_id" BIGINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_clusters" (
    "id" BIGSERIAL NOT NULL,
    "summary_run_id" BIGINT NOT NULL,
    "cluster_template_id" BIGINT,
    "label" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "source" "content_source" NOT NULL,
    "rank" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "run_clusters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_cluster_recommendations" (
    "id" BIGSERIAL NOT NULL,
    "run_cluster_id" BIGINT NOT NULL,
    "recommendation_id" BIGINT NOT NULL,
    "display_score" DECIMAL(12,4) NOT NULL,
    "rank" SMALLINT NOT NULL,

    CONSTRAINT "run_cluster_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_selections" (
    "id" BIGSERIAL NOT NULL,
    "run_cluster_recommendation_id" BIGINT NOT NULL,
    "recommendation_id" BIGINT NOT NULL,
    "summary_run_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "area_id" BIGINT NOT NULL,
    "region_id" BIGINT NOT NULL,
    "note" TEXT,
    "selected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_selections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_scores" (
    "id" BIGSERIAL NOT NULL,
    "recommendation_id" BIGINT NOT NULL,
    "scope" "score_scope" NOT NULL,
    "user_id" BIGINT,
    "area_id" BIGINT,
    "region_id" BIGINT,
    "score" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "selection_count" INTEGER NOT NULL DEFAULT 0,
    "last_selected_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "regions_code_key" ON "regions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "areas_code_key" ON "areas"("code");

-- CreateIndex
CREATE INDEX "ix_areas_region" ON "areas"("region_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_areas_id_region" ON "areas"("id", "region_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "ix_users_area" ON "users"("area_id");

-- CreateIndex
CREATE INDEX "ix_users_region" ON "users"("region_id");

-- CreateIndex
CREATE UNIQUE INDEX "metrics_code_key" ON "metrics"("code");

-- CreateIndex
CREATE INDEX "ix_metric_values_user_period" ON "metric_values"("user_id", "period_start");

-- CreateIndex
CREATE INDEX "ix_metric_values_area_period" ON "metric_values"("area_id", "period_start");

-- CreateIndex
CREATE INDEX "ix_metric_values_region_period" ON "metric_values"("region_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "uq_metric_values_period" ON "metric_values"("metric_id", "user_id", "period_start");

-- CreateIndex
CREATE INDEX "ix_summary_runs_user" ON "summary_runs"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ix_summary_runs_area" ON "summary_runs"("area_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ix_summary_runs_region" ON "summary_runs"("region_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "cluster_templates_code_key" ON "cluster_templates"("code");

-- CreateIndex
CREATE INDEX "ix_recommendations_cluster" ON "recommendations"("cluster_template_id") WHERE "is_active";

-- CreateIndex
CREATE UNIQUE INDEX "uq_run_clusters_rank" ON "run_clusters"("summary_run_id", "rank");

-- CreateIndex
CREATE INDEX "ix_rcr_recommendation" ON "run_cluster_recommendations"("recommendation_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_rcr_item" ON "run_cluster_recommendations"("run_cluster_id", "recommendation_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_rcr_rank" ON "run_cluster_recommendations"("run_cluster_id", "rank");

-- CreateIndex
CREATE INDEX "ix_selections_user" ON "recommendation_selections"("user_id", "selected_at" DESC);

-- CreateIndex
CREATE INDEX "ix_selections_area" ON "recommendation_selections"("area_id", "selected_at" DESC);

-- CreateIndex
CREATE INDEX "ix_selections_region" ON "recommendation_selections"("region_id", "selected_at" DESC);

-- CreateIndex
CREATE INDEX "ix_selections_recommendation" ON "recommendation_selections"("recommendation_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_selections_once" ON "recommendation_selections"("run_cluster_recommendation_id", "user_id");

-- CreateIndex
CREATE INDEX "ix_scores_user_rank" ON "recommendation_scores"("user_id", "score" DESC) WHERE "scope" = 'user';

-- CreateIndex
CREATE UNIQUE INDEX "uq_scores_scope" ON "recommendation_scores"("recommendation_id", "scope", "user_id", "area_id", "region_id") NULLS NOT DISTINCT;

-- AddForeignKey
ALTER TABLE "areas" ADD CONSTRAINT "areas_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "fk_users_area" FOREIGN KEY ("area_id", "region_id") REFERENCES "areas"("id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "metric_values" ADD CONSTRAINT "metric_values_metric_id_fkey" FOREIGN KEY ("metric_id") REFERENCES "metrics"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "metric_values" ADD CONSTRAINT "metric_values_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "metric_values" ADD CONSTRAINT "fk_metric_values_area" FOREIGN KEY ("area_id", "region_id") REFERENCES "areas"("id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "summary_runs" ADD CONSTRAINT "summary_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "summary_runs" ADD CONSTRAINT "fk_summary_runs_area" FOREIGN KEY ("area_id", "region_id") REFERENCES "areas"("id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_cluster_template_id_fkey" FOREIGN KEY ("cluster_template_id") REFERENCES "cluster_templates"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_origin_run_id_fkey" FOREIGN KEY ("origin_run_id") REFERENCES "summary_runs"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "run_clusters" ADD CONSTRAINT "run_clusters_summary_run_id_fkey" FOREIGN KEY ("summary_run_id") REFERENCES "summary_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "run_clusters" ADD CONSTRAINT "run_clusters_cluster_template_id_fkey" FOREIGN KEY ("cluster_template_id") REFERENCES "cluster_templates"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "run_cluster_recommendations" ADD CONSTRAINT "run_cluster_recommendations_run_cluster_id_fkey" FOREIGN KEY ("run_cluster_id") REFERENCES "run_clusters"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "run_cluster_recommendations" ADD CONSTRAINT "run_cluster_recommendations_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_selections" ADD CONSTRAINT "recommendation_selections_run_cluster_recommendation_id_fkey" FOREIGN KEY ("run_cluster_recommendation_id") REFERENCES "run_cluster_recommendations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_selections" ADD CONSTRAINT "recommendation_selections_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_selections" ADD CONSTRAINT "recommendation_selections_summary_run_id_fkey" FOREIGN KEY ("summary_run_id") REFERENCES "summary_runs"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_selections" ADD CONSTRAINT "recommendation_selections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_selections" ADD CONSTRAINT "fk_selections_area" FOREIGN KEY ("area_id", "region_id") REFERENCES "areas"("id", "region_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;


-- Hand-written: constructs Prisma schema cannot express

-- AddCheckConstraints
ALTER TABLE "users" ADD CONSTRAINT "ck_users_role_scope" CHECK (
    ("role" = 'regional' AND "area_id" IS NULL) OR
    ("role" <> 'regional' AND "area_id" IS NOT NULL)
);

ALTER TABLE "metric_values" ADD CONSTRAINT "ck_metric_values_period" CHECK ("period_end" >= "period_start");

ALTER TABLE "summary_runs" ADD CONSTRAINT "ck_summary_runs_period" CHECK ("period_end" >= "period_start");

ALTER TABLE "recommendations" ADD CONSTRAINT "ck_recommendations_origin" CHECK ("source" = 'catalog' OR "origin_run_id" IS NOT NULL);

ALTER TABLE "run_clusters" ADD CONSTRAINT "ck_run_clusters_template" CHECK ("source" = 'generated' OR "cluster_template_id" IS NOT NULL);

ALTER TABLE "recommendation_scores" ADD CONSTRAINT "ck_scores_scope" CHECK (
    ("scope" = 'user'   AND "user_id" IS NOT NULL AND "area_id" IS NULL     AND "region_id" IS NULL) OR
    ("scope" = 'area'   AND "user_id" IS NULL     AND "area_id" IS NOT NULL AND "region_id" IS NULL) OR
    ("scope" = 'region' AND "user_id" IS NULL     AND "area_id" IS NULL     AND "region_id" IS NOT NULL) OR
    ("scope" = 'global' AND "user_id" IS NULL     AND "area_id" IS NULL     AND "region_id" IS NULL)
);

-- CreateFunction: increments the per-user score when an operational user selects a recommendation
CREATE FUNCTION bump_recommendation_score() RETURNS trigger AS $$
BEGIN
    INSERT INTO recommendation_scores (recommendation_id, scope, user_id, score, selection_count, last_selected_at)
    VALUES (NEW.recommendation_id, 'user', NEW.user_id, 1, 1, NEW.selected_at)
    ON CONFLICT (recommendation_id, scope, user_id, area_id, region_id) DO UPDATE
    SET score            = recommendation_scores.score + 1,
        selection_count  = recommendation_scores.selection_count + 1,
        last_selected_at = EXCLUDED.last_selected_at,
        updated_at       = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- CreateTrigger
CREATE TRIGGER trg_selection_score
AFTER INSERT ON recommendation_selections
FOR EACH ROW EXECUTE FUNCTION bump_recommendation_score();
