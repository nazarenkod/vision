import {
  BranchScreen,
  classifyScreen,
  ScreenInput,
  TargetVariation,
  transferBase,
  transferSources,
  transferTargets,
} from './baseline-transfer';

const at = (iso: string) => new Date(iso);
const settings = (ignoreAreas = '[]', comment: string | null = null) => ({ ignoreAreas, comment });

const main = (over: Partial<TargetVariation> = {}): TargetVariation => ({
  id: 'main-1',
  branchName: 'main',
  baselineName: 'main-b0.png',
  updatedAt: at('2026-12-01T10:00:00Z'),
  settings: settings(),
  ...over,
});

const screen = (over: Partial<ScreenInput> = {}): ScreenInput => ({
  source: { latestBaselineId: 'f-2', settings: settings() },
  own: main(),
  compared: main(),
  ownLatestSourceBaselineId: null,
  base: { baselineName: 'main-b0.png', branchName: 'main', settings: settings() },
  ...over,
});

describe('transferBase', () => {
  it('takes the newest run compared with another branch', () => {
    const base = transferBase('feature/x', [
      // the latest acceptance compared with the feature's own baseline
      {
        id: 'f-3',
        testRun: { baselineName: 'f-2.png', baselineBranchName: 'feature/x', ignoreAreas: '[]', comment: null },
      },
      {
        id: 'f-2',
        testRun: { baselineName: 'main-b1.png', baselineBranchName: 'main', ignoreAreas: '[{"x":1}]', comment: 'c' },
      },
      {
        id: 'f-1',
        testRun: { baselineName: 'main-b0.png', baselineBranchName: 'main', ignoreAreas: '[]', comment: null },
      },
    ]);
    expect(base).toEqual({
      baselineName: 'main-b1.png',
      branchName: 'main',
      settings: { ignoreAreas: '[{"x":1}]', comment: 'c' },
    });
  });

  it('knows no base when no run compared with another branch', () => {
    expect(transferBase('feature/x', [{ id: 'f-1', testRun: null }])).toBeNull();
  });
});

describe('classifyScreen', () => {
  it('marks a screen the target does not have as new', () => {
    expect(classifyScreen(screen({ own: null, compared: null, base: null })).state).toBe('new');
  });

  it('marks a screen the target did not touch since the base as updated', () => {
    expect(classifyScreen(screen()).state).toBe('updated');
  });

  it('marks a screen whose target picture changed after the base as a conflict', () => {
    const verdict = classifyScreen(screen({ compared: main({ baselineName: 'main-b1.png' }) }));
    expect(verdict.state).toBe('conflict');
    expect(verdict.changes.target.image).toBe(true);
  });

  it('treats a screen without a known base as a conflict', () => {
    const verdict = classifyScreen(screen({ base: null }));
    expect(verdict.state).toBe('conflict');
    expect(verdict.changes.baseKnown).toBe(false);
  });

  it('marks a settings-only change of the target as a conflict', () => {
    const verdict = classifyScreen(
      screen({ compared: main({ settings: settings('[{"x":0,"y":0,"width":10,"height":10}]') }) })
    );
    expect(verdict.state).toBe('conflict');
    expect(verdict.changes.target).toEqual({ image: false, ignoreAreas: true, comment: false });
  });

  it('sees no conflict when the target changed its settings to what the source has', () => {
    const areas = '[{"x":0,"y":0,"width":10,"height":10}]';
    const verdict = classifyScreen(
      screen({ source: { latestBaselineId: 'f-2', settings: settings(areas) }, compared: main({ settings: settings(areas) }) })
    );
    expect(verdict.state).toBe('updated');
  });

  it('marks a screen transferred before with the same settings as the same', () => {
    expect(classifyScreen(screen({ ownLatestSourceBaselineId: 'f-2' })).state).toBe('same');
    // a newer acceptance in the source makes it move again
    expect(classifyScreen(screen({ ownLatestSourceBaselineId: 'f-1' })).state).toBe('updated');
  });

  it('names what changed in each branch', () => {
    const verdict = classifyScreen(
      screen({
        source: { latestBaselineId: 'f-2', settings: settings('[]', 'new card') },
        compared: main({ baselineName: 'main-b1.png', settings: settings('[{"x":5,"y":5,"width":1,"height":1}]') }),
      })
    );
    expect(verdict.changes).toEqual({
      baseKnown: true,
      target: { image: true, ignoreAreas: true, comment: false },
      source: { ignoreAreas: false, comment: true },
    });
  });

  it('compares ignore areas by where they are, not by order or ids', () => {
    const a = '[{"id":"1","x":0,"y":0,"width":1,"height":1},{"id":"2","x":5,"y":5,"width":1,"height":1}]';
    const b = '[{"x":5,"y":5,"width":1,"height":1},{"x":0,"y":0,"width":1,"height":1}]';
    expect(classifyScreen(screen({ compared: main({ settings: settings(b) }), base: { ...screen().base, settings: settings(a) } })).state).toBe(
      'updated'
    );
  });

  it('changes the fingerprint when the target baseline changes', () => {
    const before = classifyScreen(screen()).fingerprint;
    const after = classifyScreen(screen({ compared: main({ updatedAt: at('2026-12-02T10:00:00Z') }) })).fingerprint;
    expect(after).not.toBe(before);
  });

  it('classifies 500 screens well under a second', () => {
    const started = Date.now();
    for (let i = 0; i < 500; i++) {
      classifyScreen(screen({ source: { latestBaselineId: `f-${i}`, settings: settings('[{"x":1,"y":2,"width":3,"height":4}]') } }));
    }
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

const branchScreen = (branchName: string, id: string, iso: string, over: Partial<BranchScreen> = {}): BranchScreen => ({
  branchName,
  latestBaselineId: id,
  latestAt: at(iso),
  latestBy: { id: 'u1', name: 'Dmytro N.' },
  featureName: null,
  ...over,
});

describe('transferSources', () => {
  it('lists source branches with untransferred baselines, newest first', () => {
    const sources = transferSources(
      [
        branchScreen('feature/old', 'o1', '2026-11-01T00:00:00Z'),
        branchScreen('feature/new', 'n1', '2026-12-10T00:00:00Z', { featureName: 'Cards' }),
        branchScreen('feature/new', 'n2', '2026-12-09T00:00:00Z', { featureName: ' Limits ' }),
        branchScreen('main', 'm1', '2026-12-11T00:00:00Z'),
      ],
      new Set(),
      'main',
      []
    );
    expect(sources.pending.map((b) => [b.branchName, b.pendingCount])).toEqual([
      ['feature/new', 2],
      ['feature/old', 1],
    ]);
    expect(sources.pending[0]).toMatchObject({
      lastChangeAt: '2026-12-10T00:00:00.000Z',
      lastChangeBy: 'Dmytro N.',
      lastChangeById: 'u1',
      features: ['Cards', 'Limits'],
    });
    // the main branch is where things go, not a branch waiting to be moved
    expect(sources.others.map((b) => b.branchName)).toEqual(['main']);
  });

  it('hides transferred branches and counts branches without baselines', () => {
    const sources = transferSources(
      [branchScreen('feature/done', 'd1', '2026-12-01T00:00:00Z'), branchScreen('feature/half', 'h1', '2026-12-02T00:00:00Z'), branchScreen('feature/half', 'h2', '2026-12-03T00:00:00Z')],
      new Set(['d1', 'h2']),
      'main',
      ['feature/done', 'feature/half', 'feature/only-builds', 'bugfix/no-baselines', 'bugfix/no-baselines']
    );
    expect(sources.pending.map((b) => [b.branchName, b.pendingCount])).toEqual([['feature/half', 1]]);
    expect(sources.others.map((b) => b.branchName)).toEqual(['feature/done']);
    expect(sources.withoutBaselines).toBe(2);
  });
});

describe('transferTargets', () => {
  it('pins the main branch and the branches that received transfers', () => {
    const targets = transferTargets(
      'main',
      [
        { targetBranch: 'develop', fromBranch: 'feature/a' },
        { targetBranch: 'develop', fromBranch: 'feature/b' },
        { targetBranch: 'release/1', fromBranch: 'develop' },
        { targetBranch: 'main', fromBranch: 'develop' },
      ],
      ['feature/a', 'develop', 'zeta']
    );
    expect(targets.pinned).toEqual([
      { branchName: 'main', main: true, transferredBranches: 1 },
      { branchName: 'develop', main: false, transferredBranches: 2 },
      { branchName: 'release/1', main: false, transferredBranches: 1 },
    ]);
    expect(targets.all).toEqual(['develop', 'feature/a', 'main', 'zeta']);
  });
});
