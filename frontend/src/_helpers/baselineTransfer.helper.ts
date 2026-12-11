import {
  SourceBranch,
  TransferBranches,
  TransferDecision,
  TransferItem,
  TransferResult,
  TransferScreen,
  TransferScreenRef,
} from "../types";

/** The page sends this many screens a request, so a long transfer shows its progress (REQ-083-30). */
export const TRANSFER_PART = 25;

export type Decisions = Record<string, TransferDecision>;

const isConflict = (screen: TransferScreen) => screen.state === "conflict";

/** Chosen conflicts nobody has decided yet: the transfer waits for them (REQ-083-19). */
export function openConflicts(
  screens: TransferScreen[],
  selected: ReadonlySet<string>,
  decisions: Decisions,
): TransferScreen[] {
  return screens.filter(
    (screen) =>
      isConflict(screen) &&
      selected.has(screen.sourceVariationId) &&
      !decisions[screen.sourceVariationId],
  );
}

/**
 * What goes to the server: the chosen screens, a conflict only with "take the source"; one kept
 * as in the target is not sent at all (REQ-083-06, REQ-083-20).
 */
export function itemsToSend(
  screens: TransferScreen[],
  selected: ReadonlySet<string>,
  decisions: Decisions,
): TransferItem[] {
  return screens
    .filter((screen) => selected.has(screen.sourceVariationId))
    .filter(
      (screen) =>
        !isConflict(screen) || decisions[screen.sourceVariationId] === "source",
    )
    .map((screen) =>
      isConflict(screen)
        ? {
            sourceVariationId: screen.sourceVariationId,
            fingerprint: screen.fingerprint,
            decision: "source" as const,
          }
        : {
            sourceVariationId: screen.sourceVariationId,
            fingerprint: screen.fingerprint,
          },
    );
}

/** The chosen conflicts kept as in the target, for the summary. */
export function keptCount(
  screens: TransferScreen[],
  selected: ReadonlySet<string>,
  decisions: Decisions,
): number {
  return screens.filter(
    (screen) =>
      isConflict(screen) &&
      selected.has(screen.sourceVariationId) &&
      decisions[screen.sourceVariationId] === "target",
  ).length;
}

export function canTransfer(
  screens: TransferScreen[],
  selected: ReadonlySet<string>,
  decisions: Decisions,
): boolean {
  return (
    openConflicts(screens, selected, decisions).length === 0 &&
    itemsToSend(screens, selected, decisions).length > 0
  );
}

/** One choice for every conflict still open; one decided before keeps its choice (REQ-083-18). */
export function decideOpenConflicts(
  screens: TransferScreen[],
  decisions: Decisions,
  decision: TransferDecision,
): Decisions {
  const next = { ...decisions };
  for (const screen of screens) {
    if (isConflict(screen) && !next[screen.sourceVariationId]) {
      next[screen.sourceVariationId] = decision;
    }
  }
  return next;
}

export function inParts<T>(items: T[], size = TRANSFER_PART): T[][] {
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    parts.push(items.slice(i, i + size));
  return parts;
}

export interface TransferSummary {
  transferred: number;
  kept: number;
  same: number;
  conflicts: TransferScreenRef[];
  failed: TransferResult["failed"];
}

/** The answers of every part in one summary (REQ-083-23). */
export function summarize(
  results: TransferResult[],
  kept: number,
  sameBefore: number,
): TransferSummary {
  return results.reduce<TransferSummary>(
    (sum, result) => ({
      transferred: sum.transferred + result.transferred,
      kept: sum.kept,
      same: sum.same + result.same,
      conflicts: [...sum.conflicts, ...result.conflicts],
      failed: [...sum.failed, ...result.failed],
    }),
    { transferred: 0, kept, same: sameBefore, conflicts: [], failed: [] },
  );
}

export interface SourceFilter {
  query: string;
  mine: boolean;
  recent: boolean;
  userId?: string | null;
  now?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** By name, author or feature, case aside; mine; changed in the last 30 days (REQ-083-34, 35). */
export function filterSources(
  branches: SourceBranch[],
  { query, mine, recent, userId, now = Date.now() }: SourceFilter,
): SourceBranch[] {
  const needle = query.trim().toLowerCase();
  return branches.filter((branch) => {
    if (mine && (!userId || branch.lastChangeById !== userId)) return false;
    if (recent && now - Date.parse(branch.lastChangeAt) > 30 * DAY_MS)
      return false;
    if (!needle) return true;
    return [branch.branchName, branch.lastChangeBy ?? "", ...branch.features]
      .join("\n")
      .toLowerCase()
      .includes(needle);
  });
}

/** A target the project has never named: the page warns before it creates baselines there (REQ-083-27). */
export function isUnknownTarget(
  branch: string,
  branches: TransferBranches | null,
): boolean {
  if (!branch || !branches) return false;
  return !branches.targets.all.includes(branch);
}

/** The transfer page's address, with the branches it opens with (REQ-083-38, REQ-083-39). */
export function transferPageUrl(
  projectId: string,
  from?: string | null,
  to?: string | null,
): string {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const search = params.toString();
  return `/variations/${projectId}/transfer${search ? `?${search}` : ""}`;
}
