import { Person, personOf } from './people';

export interface HistoryRun {
  id: string;
  status: string;
  diffPercent: number | null;
  build: { number: number | null } | null;
}

type User = { id: string; firstName?: string | null; lastName?: string | null } | null;

/** One row of the baseline history as the service loads it. */
export interface VersionRow {
  id: string;
  createdAt: Date;
  baselineName: string;
  uiTreeName: string | null;
  transferredFromBranch: string | null;
  user: User;
  testRun: HistoryRun | null;
  // a transferred version: the run its source version was approved from (083)
  sourceRun?: HistoryRun | null;
}

/** The trace an undo left (ADR-0032). */
export interface UndoneRow {
  baselineId: string;
  testRunId: string | null;
  buildNumber: number | null;
  approvedAt: Date;
  undoneAt: Date;
  approvedBy: User;
  testRun: HistoryRun | null;
}

export interface HistoryEntry {
  kind: 'approved' | 'transferred' | 'undone';
  // the version comparisons use now: the newest one not undone
  current: boolean;
  at: Date;
  baselineId: string;
  by: Person | null;
  fromBranch: string | null;
  buildNumber: number | null;
  run: { id: string; status: string; diffPercent: number | null } | null;
  // the version names a run that no longer exists (its build was deleted)
  runGone: boolean;
  // the version's picture; an undone approval's picture was deleted with it
  baselineName: string | null;
  hasUiTree: boolean;
  undoneAt: Date | null;
}

const runOf = (run: HistoryRun | null | undefined) =>
  run ? { id: run.id, status: run.status, diffPercent: run.diffPercent ?? null } : null;

/**
 * The baseline's chronology, newest first: its versions and the approvals
 * someone undid, each with who, when, how and from which run (REQ-084-08, 10).
 */
export function baselineHistory(versions: VersionRow[], undone: UndoneRow[]): HistoryEntry[] {
  const kept: HistoryEntry[] = versions.map((version) => {
    const transferred = !!version.transferredFromBranch;
    const run = transferred ? version.sourceRun : version.testRun;
    return {
      kind: transferred ? 'transferred' : 'approved',
      current: false,
      at: version.createdAt,
      baselineId: version.id,
      by: personOf(version.user),
      fromBranch: version.transferredFromBranch,
      buildNumber: run?.build?.number ?? null,
      run: runOf(run),
      runGone: !run && !transferred,
      baselineName: version.baselineName,
      hasUiTree: !!version.uiTreeName,
      undoneAt: null,
    };
  });
  const gone: HistoryEntry[] = undone.map((trace) => ({
    kind: 'undone',
    current: false,
    at: trace.approvedAt,
    baselineId: trace.baselineId,
    by: personOf(trace.approvedBy),
    fromBranch: null,
    buildNumber: trace.buildNumber ?? trace.testRun?.build?.number ?? null,
    run: runOf(trace.testRun),
    runGone: !!trace.testRunId && !trace.testRun,
    baselineName: null,
    hasUiTree: false,
    undoneAt: trace.undoneAt,
  }));
  const entries = [...kept, ...gone].sort((a, b) => b.at.getTime() - a.at.getTime());
  const current = entries.find((entry) => entry.kind !== 'undone');
  if (current) current.current = true;
  return entries;
}
