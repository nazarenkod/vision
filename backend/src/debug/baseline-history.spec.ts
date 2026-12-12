import { baselineHistory, UndoneRow, VersionRow } from './baseline-history';

const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00Z`);
const anna = { id: 'anna', firstName: 'Anna', lastName: 'K', email: 'anna@example.com', apiKey: 'secret' } as never;

const version = (id: string, day: number, over: Partial<VersionRow> = {}): VersionRow => ({
  id,
  createdAt: at(day),
  baselineName: `${id}.png`,
  uiTreeName: `${id}.json.gz`,
  transferredFromBranch: null,
  user: anna,
  testRun: { id: `run-${id}`, status: 'approved', diffPercent: 0.5, build: { number: day } },
  ...over,
});

describe('baselineHistory', () => {
  it('lists versions newest first with who, how, build and run', () => {
    const entries = baselineHistory(
      [
        version('v1', 1),
        version('v3', 3, {
          transferredFromBranch: 'release',
          testRun: null,
          sourceRun: { id: 'run-src', status: 'approved', diffPercent: 2, build: { number: 30 } },
        }),
        version('v2', 2, { testRun: null, user: null }),
      ],
      []
    );
    expect(entries.map((e) => [e.baselineId, e.kind, e.current])).toEqual([
      ['v3', 'transferred', true],
      ['v2', 'approved', false],
      ['v1', 'approved', false],
    ]);
    expect(entries[0]).toMatchObject({
      fromBranch: 'release',
      buildNumber: 30,
      run: { id: 'run-src' },
      runGone: false,
    });
    // the run was deleted with its build; the person too
    expect(entries[1]).toMatchObject({ run: null, runGone: true, by: null, buildNumber: null });
    expect(entries[2]).toMatchObject({
      at: at(1),
      by: { id: 'anna', name: 'Anna K' },
      buildNumber: 1,
      run: { id: 'run-v1', status: 'approved', diffPercent: 0.5 },
      baselineName: 'v1.png',
      hasUiTree: true,
    });
  });

  it('puts undone approvals in time order, marked and never current', () => {
    const undone: UndoneRow = {
      baselineId: 'gone',
      testRunId: 'run-x',
      buildNumber: 5,
      approvedAt: at(5),
      undoneAt: at(5),
      approvedBy: anna,
      testRun: { id: 'run-x', status: 'unresolved', diffPercent: 4, build: { number: 5 } },
    };
    const entries = baselineHistory([version('v1', 1), version('v2', 3)], [undone]);
    expect(entries.map((e) => [e.baselineId, e.kind, e.current])).toEqual([
      ['gone', 'undone', false],
      ['v2', 'approved', true],
      ['v1', 'approved', false],
    ]);
    expect(entries[0]).toMatchObject({
      by: { id: 'anna', name: 'Anna K' },
      buildNumber: 5,
      run: { id: 'run-x', diffPercent: 4 },
      undoneAt: at(5),
      baselineName: null,
    });
  });

  it('names people by name and id only', () => {
    const [entry] = baselineHistory([version('v1', 1)], []);
    expect(entry.by).toEqual({ id: 'anna', name: 'Anna K' });
    expect(JSON.stringify(entry)).not.toMatch(/anna@example.com|secret/);
  });
});
