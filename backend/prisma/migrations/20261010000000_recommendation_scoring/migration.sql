-- CreateTable
CREATE TABLE "cluster_template_metrics" (
    "cluster_template_id" BIGINT NOT NULL,
    "metric_id" BIGINT NOT NULL,

    CONSTRAINT "cluster_template_metrics_pkey" PRIMARY KEY ("cluster_template_id","metric_id")
);

-- CreateIndex
CREATE INDEX "ix_ctm_metric" ON "cluster_template_metrics"("metric_id");

-- AddForeignKey
ALTER TABLE "cluster_template_metrics" ADD CONSTRAINT "cluster_template_metrics_cluster_template_id_fkey" FOREIGN KEY ("cluster_template_id") REFERENCES "cluster_templates"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "cluster_template_metrics" ADD CONSTRAINT "cluster_template_metrics_metric_id_fkey" FOREIGN KEY ("metric_id") REFERENCES "metrics"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- Hand-written: constructs Prisma schema cannot express

-- ReplaceFunction: rejects non-operational selections and bumps user, area, region and global scores
CREATE OR REPLACE FUNCTION bump_recommendation_score() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND role = 'operational') THEN
        RAISE EXCEPTION 'only operational users can select recommendations'
            USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO recommendation_scores (recommendation_id, scope, user_id, area_id, region_id, score, selection_count, last_selected_at)
    SELECT NEW.recommendation_id, s.scope, s.user_id, s.area_id, s.region_id, 1, 1, NEW.selected_at
    FROM (VALUES
        ('user'::score_scope,   NEW.user_id,  NULL::bigint, NULL::bigint),
        ('area'::score_scope,   NULL::bigint, NEW.area_id,  NULL::bigint),
        ('region'::score_scope, NULL::bigint, NULL::bigint, NEW.region_id),
        ('global'::score_scope, NULL::bigint, NULL::bigint, NULL::bigint)
    ) AS s(scope, user_id, area_id, region_id)
    ON CONFLICT (recommendation_id, scope, user_id, area_id, region_id) DO UPDATE
    SET score            = recommendation_scores.score + 1,
        selection_count  = recommendation_scores.selection_count + 1,
        last_selected_at = EXCLUDED.last_selected_at,
        updated_at       = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
