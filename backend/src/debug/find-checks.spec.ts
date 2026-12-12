import { findWhere, FoundRow, foundChecks, MAX_FOUND } from './find-checks';

const row = (i: number): FoundRow => ({
  id: `variation-${i}`,
  name: `Payment ${i}`,
  customTags: '',
  device: 'iPhone 15',
  os: 'iOS 18',
  browser: '',
  viewport: '',
  branchName: 'release',
  featureName: null,
  baselineName: i % 2 ? 'b.png' : null,
  project: { id: 'ios', name: 'iOS' },
  testRuns: i % 2 ? [{ id: `run-${i}`, status: 'ok', createdAt: new Date(0), build: { number: 7 } }] : [],
});

describe('find checks', () => {
  it("finds checks by part of the name in the person's projects only", () => {
    expect(findWhere({ name: ' pay ', os: 'iOS', branch: 'release' }, ['ios', 'web'])).toEqual({
      name: { contains: 'pay', mode: 'insensitive' },
      device: undefined,
      os: { contains: 'iOS', mode: 'insensitive' },
      branchName: 'release',
      customTags: undefined,
      projectId: { in: ['ios', 'web'] },
    });
    // an admin: every project, narrowed by name or id when asked
    expect(findWhere({ name: 'pay', project: 'iOS' }, null)).toMatchObject({
      project: { OR: [{ id: 'iOS' }, { name: { equals: 'iOS', mode: 'insensitive' } }] },
    });
    expect(findWhere({ name: 'pay' }, null)).not.toHaveProperty('projectId');
    // given nothing, a person sees nothing
    expect(findWhere({ name: 'pay' }, [])).toMatchObject({ projectId: { in: [] } });

    expect(foundChecks([row(1), row(2)]).checks).toEqual([
      expect.objectContaining({
        variationId: 'variation-1',
        project: { id: 'ios', name: 'iOS' },
        branch: 'release',
        hasBaseline: true,
        lastRun: { id: 'run-1', buildNumber: 7, status: 'ok', createdAt: new Date(0) },
      }),
      expect.objectContaining({ variationId: 'variation-2', hasBaseline: false, lastRun: null }),
    ]);
  });

  it('returns the first 50 and says there are more', () => {
    const rows = Array.from({ length: MAX_FOUND + 1 }, (_, i) => row(i));
    const found = foundChecks(rows);
    expect(found.checks).toHaveLength(50);
    expect(found.more).toBe(true);
    expect(foundChecks(rows.slice(0, 50)).more).toBe(false);
  });
});
