import { TestRun } from '@prisma/client';

/** What came to the comparison, field by field, for an assistant to read (REQ-084-01). */
export interface RunSummary {
  id: string;
  name: string;
  tags: string;
  device: string;
  os: string;
  browser: string;
  viewport: string;
  branch: string;
  // the branch whose baseline the run was compared with: the main branch's until the feature branch has its own
  baselineBranch: string | null;
  build: { id: string; number: number | null; createdAt: Date } | null;
  createdAt: Date;
  status: string;
  diffPercent: number | null;
  thresholdPercent: number;
  pixelsDifferent: number | null;
  comment: string | null;
  variationId: string | null;
  // the version of the baseline history the run was compared with; null without a baseline, or when it is gone
  baselineVersionId: string | null;
  hasUiTree: boolean;
  hasBaselineUiTree: boolean;
  // file names: the answer carries their signatures (043)
  imageName: string;
  baselineName: string | null;
  diffName: string | null;
  imageThumbnailName: string | null;
  diffThumbnailName: string | null;
}

export function runSummary(
  run: TestRun,
  build: { id: string; number: number | null; createdAt: Date } | null,
  versions: Array<{ id: string; baselineName: string }>
): RunSummary {
  // every approval copies the picture under a new name, so the name tells the version
  const version = run.baselineName ? versions.find((v) => v.baselineName === run.baselineName) : undefined;
  return {
    id: run.id,
    name: run.name,
    tags: run.customTags ?? '',
    device: run.device ?? '',
    os: run.os ?? '',
    browser: run.browser ?? '',
    viewport: run.viewport ?? '',
    branch: run.branchName,
    baselineBranch: run.baselineBranchName ?? null,
    build,
    createdAt: run.createdAt,
    status: run.status,
    diffPercent: run.diffPercent ?? null,
    thresholdPercent: run.diffTollerancePercent,
    pixelsDifferent: run.pixelMisMatchCount ?? null,
    comment: run.comment ?? null,
    variationId: run.testVariationId ?? null,
    baselineVersionId: version?.id ?? null,
    hasUiTree: !!run.uiTreeName,
    hasBaselineUiTree: !!run.baselineUiTreeName,
    imageName: run.imageName,
    baselineName: run.baselineName ?? null,
    diffName: run.diffName ?? null,
    imageThumbnailName: run.imageThumbnailName ?? null,
    diffThumbnailName: run.diffThumbnailName ?? null,
  };
}
