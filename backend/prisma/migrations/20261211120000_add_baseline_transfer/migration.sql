-- Baselines moved between branches (083): two nullable columns without a default and an index
-- (ADR-0003). Postgres adds the columns without rewriting the table; baselines taken before keep
-- null, which means an ordinary approval, so nothing that reads them changes.
ALTER TABLE "Baseline" ADD COLUMN "transferredFromBranch" TEXT;
ALTER TABLE "Baseline" ADD COLUMN "sourceBaselineId" TEXT;

-- "already the same" and "branch transferred" look baselines up by the baseline they were copied from
CREATE INDEX "Baseline_sourceBaselineId_idx" ON "Baseline"("sourceBaselineId");
