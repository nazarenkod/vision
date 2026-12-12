import { TestVariation } from '@prisma/client';
import { HistoryEntry } from './baseline-history';
import { baselineNow } from './baseline-now';

const variation = (over: Partial<TestVariation> = {}): TestVariation =>
  ({
    id: 'variation-1',
    name: 'Payment',
    customTags: '',
    device: 'Pixel 7',
    os: 'Android 14',
    browser: '',
    viewport: '',
    branchName: 'master',
    baselineName: 'v2.png',
    baselineUiTreeName: 'v2.json.gz',
    featureName: 'Payments',
    comment: 'new card form',
    ignoreAreas: '[{"x":0,"y":0,"width":10,"height":10}]',
    ...over,
  }) as TestVariation;

const entry = (baselineId: string, current: boolean): HistoryEntry => ({
  kind: 'approved',
  current,
  at: new Date('2026-12-01T10:00:00Z'),
  baselineId,
  by: { id: 'anna', name: 'Anna K' },
  fromBranch: null,
  buildNumber: 42,
  run: { id: 'run-1', status: 'approved', diffPercent: 1 },
  runGone: false,
  baselineName: `${baselineId}.png`,
  hasUiTree: true,
  undoneAt: null,
});

const rule = (id: string) => ({ id, selector: `id:${id}`, action: 'ignore' as const });

describe('baselineNow', () => {
  it('returns the current version with rules of the project, check and screen', () => {
    const rules = { screen: [rule('clock')], project: [rule('status_bar')] };
    const now = baselineNow(variation(), [entry('v2', true), entry('v1', false)], rules);
    expect(now).toMatchObject({
      hasBaseline: true,
      baselineName: 'v2.png',
      hasUiTree: true,
      featureName: 'Payments',
      comment: 'new card form',
      ignoreAreas: [{ x: 0, y: 0, width: 10, height: 10 }],
      version: { baselineId: 'v2', by: { name: 'Anna K' }, buildNumber: 42, run: { id: 'run-1' } },
      rules,
    });
  });

  it('says there is no baseline before the first approval', () => {
    const now = baselineNow(variation({ baselineName: null, baselineUiTreeName: null }), [], {
      screen: [],
      project: [],
    });
    expect(now).toMatchObject({ hasBaseline: false, baselineName: null, version: null, hasUiTree: false });
  });
});
