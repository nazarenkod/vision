import { TestRun, TestStatus } from '@prisma/client';
import { runSummary } from './run-summary';

const run = (over: Partial<TestRun> = {}): TestRun =>
  ({
    id: 'run-1',
    name: 'Payment',
    customTags: 'dark',
    device: 'Pixel 7',
    os: 'Android 14',
    browser: null,
    viewport: null,
    branchName: 'feature/pay',
    baselineBranchName: 'master',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    status: TestStatus.unresolved,
    diffPercent: 1.25,
    diffTollerancePercent: 0.1,
    pixelMisMatchCount: 3120,
    comment: null,
    testVariationId: 'variation-1',
    baselineName: 'baseline-b.png',
    imageName: 'image.png',
    diffName: 'diff.png',
    imageThumbnailName: 'image.thumb.png',
    diffThumbnailName: null,
    uiTreeName: 'tree.json.gz',
    baselineUiTreeName: null,
    ...over,
  }) as TestRun;

describe('runSummary', () => {
  it('names the check, device, branch, build, status, difference and threshold', () => {
    const build = { id: 'build-1', number: 42, createdAt: new Date('2026-12-01T09:59:00Z') };
    const summary = runSummary(run(), build, [
      { id: 'version-a', baselineName: 'baseline-a.png' },
      { id: 'version-b', baselineName: 'baseline-b.png' },
    ]);
    expect(summary).toMatchObject({
      id: 'run-1',
      name: 'Payment',
      tags: 'dark',
      device: 'Pixel 7',
      os: 'Android 14',
      browser: '',
      branch: 'feature/pay',
      baselineBranch: 'master',
      build,
      status: 'unresolved',
      diffPercent: 1.25,
      thresholdPercent: 0.1,
      pixelsDifferent: 3120,
      variationId: 'variation-1',
      baselineVersionId: 'version-b',
      hasUiTree: true,
      hasBaselineUiTree: false,
      imageName: 'image.png',
      baselineName: 'baseline-b.png',
      diffName: 'diff.png',
    });
  });

  it('has no baseline version for a new check', () => {
    const summary = runSummary(run({ baselineName: null, status: TestStatus.new }), null, []);
    expect(summary.baselineVersionId).toBeNull();
    expect(summary.build).toBeNull();
  });
});
