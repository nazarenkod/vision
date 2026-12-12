-- Undone approvals in the baseline history (084, ADR-0032): a new table and its index only
-- (ADR-0003). Nothing reads or writes it but Undo and the debug routes, so existing tables,
-- rows and queries stay as they were; the table starts empty, undos before it leave no trace.
CREATE TABLE "UndoneApproval" (
    "id" TEXT NOT NULL,
    "testVariationId" TEXT NOT NULL,
    "baselineId" TEXT NOT NULL,
    "testRunId" TEXT,
    "buildNumber" INTEGER,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3) NOT NULL,
    "undoneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decisionId" TEXT NOT NULL,

    CONSTRAINT "UndoneApproval_pkey" PRIMARY KEY ("id")
);

-- the baseline history reads them by variation
CREATE INDEX "UndoneApproval_testVariationId_idx" ON "UndoneApproval"("testVariationId");
