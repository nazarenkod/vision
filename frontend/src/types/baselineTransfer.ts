/** Moving accepted baselines from one branch into another (083). */

export type TransferState = "new" | "updated" | "conflict";
export type TransferDecision = "source" | "target";

export interface TransferChanges {
  // false: the base is unknown, nothing can be said about what changed
  baseKnown: boolean;
  target: { image: boolean; ignoreAreas: boolean; comment: boolean };
  source: { ignoreAreas: boolean; comment: boolean };
}

export interface TransferScreen {
  sourceVariationId: string;
  name: string;
  browser: string;
  device: string;
  os: string;
  viewport: string;
  customTags: string;
  featureName: string | null;
  state: TransferState;
  fingerprint: string;
  changes: TransferChanges;
  source: {
    baselineName: string;
    ignoreAreas: string | null;
    comment: string | null;
  };
  target: {
    baselineName: string | null;
    branchName: string;
    updatedAt: string;
  } | null;
  base: { baselineName: string | null; branchName: string } | null;
}

export interface TransferPreview {
  fromBranch: string;
  toBranch: string;
  targetExists: boolean;
  items: TransferScreen[];
  sameCount: number;
}

export interface TransferItem {
  sourceVariationId: string;
  fingerprint: string;
  decision?: "source";
}

export type TransferScreenRef = Pick<
  TransferScreen,
  | "sourceVariationId"
  | "name"
  | "browser"
  | "device"
  | "os"
  | "viewport"
  | "customTags"
>;

export interface TransferResult {
  transferred: number;
  same: number;
  conflicts: TransferScreenRef[];
  failed: (TransferScreenRef & {
    reason: "missing-file" | "write-failed" | "not-found" | string;
  })[];
}

export interface SourceBranch {
  branchName: string;
  pendingCount: number;
  screens: number;
  lastChangeAt: string;
  lastChangeBy: string | null;
  lastChangeById: string | null;
  features: string[];
}

export interface TargetBranch {
  branchName: string;
  main: boolean;
  transferredBranches: number;
}

export interface TransferBranches {
  sources: {
    pending: SourceBranch[];
    others: SourceBranch[];
    withoutBaselines: number;
  };
  targets: { pinned: TargetBranch[]; all: string[] };
}
