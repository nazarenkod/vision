/**
 * Moving accepted baselines from one branch into another (083): which screens can move, in
 * what state, and which branches to offer. Pure functions; BaselineTransferService loads the
 * rows and writes the result.
 */

export type TransferState = 'new' | 'updated' | 'conflict' | 'same';

/** What travels with the picture and can make a conflict: element rules of a check are shared by every branch (019). */
export interface ScreenSettings {
  ignoreAreas: string | null;
  comment: string | null;
}

/** The run a source baseline was accepted from: what it was compared with, and that variation's settings then. */
export interface AcceptedRun {
  baselineName: string | null;
  baselineBranchName: string | null;
  ignoreAreas: string | null;
  comment: string | null;
}

export interface SourceBaseline {
  id: string;
  testRun: AcceptedRun | null;
}

/** The baseline of another branch the source last started from (REQ-083-14). */
export interface TransferBase {
  baselineName: string | null;
  branchName: string;
  settings: ScreenSettings;
}

export interface TargetVariation {
  id: string;
  branchName: string;
  baselineName: string | null;
  updatedAt: Date;
  settings: ScreenSettings;
}

export interface ScreenChanges {
  // false when the base is unknown: nothing can be said about what changed
  baseKnown: boolean;
  target: { image: boolean; ignoreAreas: boolean; comment: boolean };
  source: { ignoreAreas: boolean; comment: boolean };
}

export interface ScreenInput {
  source: { latestBaselineId: string; settings: ScreenSettings };
  // the target's own variation of the screen, if it has one
  own: TargetVariation | null;
  // the variation the target compares with now: its own or the one it falls back to (`find`)
  compared: TargetVariation | null;
  // the source baseline the target's latest own baseline was copied from, if it came by a transfer
  ownLatestSourceBaselineId: string | null;
  base: TransferBase | null;
}

export interface ScreenVerdict {
  state: TransferState;
  changes: ScreenChanges;
  fingerprint: string;
}

/**
 * The base: walking the source's history from the newest baseline, the first run compared with a
 * baseline of another branch. A later acceptance against a newer target baseline (the feature
 * compares with main again once main is newer) moves the base, since the conflict was settled in
 * the source. No such run — a baseline from an old merge, a deleted run — leaves it unknown.
 */
export function transferBase(sourceBranch: string, newestFirst: SourceBaseline[]): TransferBase | null {
  for (const baseline of newestFirst) {
    const run = baseline.testRun;
    if (!run || !run.baselineBranchName) continue;
    if (run.baselineBranchName === sourceBranch) continue;
    return {
      baselineName: run.baselineName ?? null,
      branchName: run.baselineBranchName,
      settings: { ignoreAreas: run.ignoreAreas, comment: run.comment },
    };
  }
  return null;
}

/** Ignore areas compared by where they are, whatever order or ids they were saved with. */
export function sameIgnoreAreas(a: string | null, b: string | null): boolean {
  return areasKey(a) === areasKey(b);
}

function areasKey(value: string | null): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value ?? '[]');
  } catch {
    return value ?? '';
  }
  if (!Array.isArray(parsed)) return '[]';
  return JSON.stringify(
    parsed
      .map((area: { x?: number; y?: number; width?: number; height?: number }) => [
        area?.x ?? 0,
        area?.y ?? 0,
        area?.width ?? 0,
        area?.height ?? 0,
      ])
      .sort((p, q) => p.join(',').localeCompare(q.join(',')))
  );
}

const commentOf = (comment: string | null): string => (comment ?? '').trim();

export function sameSettings(a: ScreenSettings, b: ScreenSettings): boolean {
  return sameIgnoreAreas(a.ignoreAreas, b.ignoreAreas) && commentOf(a.comment) === commentOf(b.comment);
}

/**
 * What the transfer checks again before it writes (REQ-083-21): a newer source baseline or any
 * change of the baseline the target compares with makes the screen's preview stale.
 */
export function transferFingerprint(sourceLatestBaselineId: string, compared: TargetVariation | null): string {
  if (!compared) return `${sourceLatestBaselineId}|-`;
  return [sourceLatestBaselineId, compared.id, compared.baselineName ?? '-', compared.updatedAt.toISOString()].join('|');
}

export function classifyScreen(input: ScreenInput): ScreenVerdict {
  const { source, own, compared, base } = input;
  const fingerprint = transferFingerprint(source.latestBaselineId, compared);
  const changes = changesOf(input);
  const verdict = (state: TransferState): ScreenVerdict => ({ state, changes, fingerprint });

  if (!compared) return verdict('new');
  if (own && input.ownLatestSourceBaselineId === source.latestBaselineId && sameSettings(own.settings, source.settings)) {
    return verdict('same');
  }
  if (!base) return verdict('conflict');
  if (changes.target.image) return verdict('conflict');
  // settings both branches agree on are no conflict: an area added while reviewing the feature
  // branch is written to the variation it compared with, the target's
  const settingsMoved = changes.target.ignoreAreas || changes.target.comment;
  if (settingsMoved && !sameSettings(compared.settings, source.settings)) return verdict('conflict');
  return verdict('updated');
}

function changesOf({ source, compared, base }: ScreenInput): ScreenChanges {
  if (!base || !compared) {
    return {
      baseKnown: !!base,
      target: { image: false, ignoreAreas: false, comment: false },
      source: base
        ? {
            ignoreAreas: !sameIgnoreAreas(source.settings.ignoreAreas, base.settings.ignoreAreas),
            comment: commentOf(source.settings.comment) !== commentOf(base.settings.comment),
          }
        : { ignoreAreas: false, comment: false },
    };
  }
  return {
    baseKnown: true,
    target: {
      image: (compared.baselineName ?? null) !== (base.baselineName ?? null),
      ignoreAreas: !sameIgnoreAreas(compared.settings.ignoreAreas, base.settings.ignoreAreas),
      comment: commentOf(compared.settings.comment) !== commentOf(base.settings.comment),
    },
    source: {
      ignoreAreas: !sameIgnoreAreas(source.settings.ignoreAreas, base.settings.ignoreAreas),
      comment: commentOf(source.settings.comment) !== commentOf(base.settings.comment),
    },
  };
}

/** One screen of a branch with a baseline of its own, for the branch lists. */
export interface BranchScreen {
  branchName: string;
  latestBaselineId: string;
  latestAt: Date;
  latestBy: { id: string; name: string } | null;
  featureName: string | null;
}

export interface SourceBranch {
  branchName: string;
  // screens whose latest baseline no transfer has taken yet
  pendingCount: number;
  screens: number;
  lastChangeAt: string;
  lastChangeBy: string | null;
  lastChangeById: string | null;
  features: string[];
}

export interface SourceBranches {
  pending: SourceBranch[];
  // every screen transferred, and the project's main branch
  others: SourceBranch[];
  withoutBaselines: number;
}

/**
 * The branches to transfer from (REQ-083-33, REQ-083-36): those with untransferred baselines,
 * newest change first; the rest behind a link; branches that only ever had builds just counted.
 */
export function transferSources(
  screens: BranchScreen[],
  transferredBaselineIds: Set<string>,
  mainBranch: string,
  allBranches: string[]
): SourceBranches {
  const byBranch = new Map<string, BranchScreen[]>();
  for (const screen of screens) {
    const list = byBranch.get(screen.branchName) ?? [];
    list.push(screen);
    byBranch.set(screen.branchName, list);
  }
  const pending: SourceBranch[] = [];
  const others: SourceBranch[] = [];
  for (const [branchName, list] of byBranch) {
    const waiting = list.filter((screen) => !transferredBaselineIds.has(screen.latestBaselineId));
    // the newest change among what still waits; a transferred branch shows its newest of all
    const shown = waiting.length ? waiting : list;
    const latest = shown.reduce((a, b) => (b.latestAt > a.latestAt ? b : a));
    const features = Array.from(
      new Set(shown.map((screen) => screen.featureName?.trim()).filter((name): name is string => !!name))
    ).sort((a, b) => a.localeCompare(b));
    const branch: SourceBranch = {
      branchName,
      pendingCount: waiting.length,
      screens: list.length,
      lastChangeAt: latest.latestAt.toISOString(),
      lastChangeBy: latest.latestBy?.name ?? null,
      lastChangeById: latest.latestBy?.id ?? null,
      features,
    };
    if (waiting.length && branchName !== mainBranch) pending.push(branch);
    else others.push(branch);
  }
  const newestFirst = (a: SourceBranch, b: SourceBranch) => b.lastChangeAt.localeCompare(a.lastChangeAt);
  pending.sort(newestFirst);
  others.sort(newestFirst);
  const withoutBaselines = new Set(allBranches.filter((name) => !byBranch.has(name))).size;
  return { pending, others, withoutBaselines };
}

export interface TargetBranch {
  branchName: string;
  main: boolean;
  // how many branches were transferred into it
  transferredBranches: number;
}

/**
 * The branches to transfer into (REQ-083-37): the project's main branch, then those that received
 * transfers, most used first; any other one by search among all branches.
 */
export function transferTargets(
  mainBranch: string,
  transfers: { targetBranch: string; fromBranch: string }[],
  allBranches: string[]
): { pinned: TargetBranch[]; all: string[] } {
  const into = new Map<string, Set<string>>();
  for (const { targetBranch, fromBranch } of transfers) {
    const from = into.get(targetBranch) ?? new Set<string>();
    from.add(fromBranch);
    into.set(targetBranch, from);
  }
  const pinned: TargetBranch[] = [
    { branchName: mainBranch, main: true, transferredBranches: into.get(mainBranch)?.size ?? 0 },
  ];
  const used = Array.from(into.entries())
    .filter(([name]) => name !== mainBranch)
    .map(([branchName, from]) => ({ branchName, main: false, transferredBranches: from.size }))
    .sort((a, b) => b.transferredBranches - a.transferredBranches || a.branchName.localeCompare(b.branchName));
  pinned.push(...used);
  const all = Array.from(new Set([mainBranch, ...allBranches])).sort((a, b) => a.localeCompare(b));
  return { pinned, all };
}
