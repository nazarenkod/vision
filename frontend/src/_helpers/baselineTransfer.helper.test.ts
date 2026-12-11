import { SourceBranch, TransferBranches, TransferScreen } from "../types";
import {
  canTransfer,
  decideOpenConflicts,
  filterSources,
  inParts,
  isUnknownTarget,
  itemsToSend,
  keptCount,
  openConflicts,
  summarize,
  transferPageUrl,
} from "./baselineTransfer.helper";

const screen = (
  id: string,
  state: TransferScreen["state"] = "updated",
): TransferScreen => ({
  sourceVariationId: id,
  name: id,
  browser: "",
  device: "Pixel 8",
  os: "Android",
  viewport: "",
  customTags: "",
  featureName: null,
  state,
  fingerprint: `fp-${id}`,
  changes: {
    baseKnown: true,
    target: { image: false, ignoreAreas: false, comment: false },
    source: { ignoreAreas: false, comment: false },
  },
  source: { baselineName: `${id}.png`, ignoreAreas: "[]", comment: null },
  target: null,
  base: null,
});

const screens = [
  screen("a"),
  screen("b", "new"),
  screen("c", "conflict"),
  screen("d", "conflict"),
];
const all = new Set(screens.map((s) => s.sourceVariationId));

describe("baseline transfer (083)", () => {
  it("allows the transfer of every chosen screen when no conflict is left", () => {
    const plain = [screen("a"), screen("b", "new")];
    const chosen = new Set(["a", "b"]);
    expect(canTransfer(plain, chosen, {})).toBe(true);
    expect(itemsToSend(plain, chosen, {})).toEqual([
      { sourceVariationId: "a", fingerprint: "fp-a" },
      { sourceVariationId: "b", fingerprint: "fp-b" },
    ]);
  });

  it("leaves out a screen taken off the selection", () => {
    const chosen = new Set(["b"]);
    expect(
      itemsToSend(screens, chosen, {}).map((i) => i.sourceVariationId),
    ).toEqual(["b"]);
    // a conflict not chosen does not hold the transfer back
    expect(canTransfer(screens, chosen, {})).toBe(true);
  });

  it("leaves a conflict without a decision until someone picks one", () => {
    expect(
      openConflicts(screens, all, {}).map((s) => s.sourceVariationId),
    ).toEqual(["c", "d"]);
  });

  it("blocks the transfer while a chosen conflict is open", () => {
    expect(canTransfer(screens, all, { c: "source" })).toBe(false);
    expect(canTransfer(screens, all, { c: "source", d: "target" })).toBe(true);
  });

  it("decides every open conflict at once and keeps a later single choice", () => {
    const decided = decideOpenConflicts(screens, { c: "target" }, "source");
    expect(decided).toEqual({ c: "target", d: "source" });
    expect({ ...decided, d: "target" }).toEqual({ c: "target", d: "target" });
  });

  it("does not send a conflict kept as in the target", () => {
    const decisions = { c: "source" as const, d: "target" as const };
    expect(itemsToSend(screens, all, decisions)).toEqual([
      { sourceVariationId: "a", fingerprint: "fp-a" },
      { sourceVariationId: "b", fingerprint: "fp-b" },
      { sourceVariationId: "c", fingerprint: "fp-c", decision: "source" },
    ]);
    expect(keptCount(screens, all, decisions)).toBe(1);
  });

  it("sends the chosen screens in parts of 25", () => {
    const parts = inParts(Array.from({ length: 60 }, (_, i) => i));
    expect(parts.map((p) => p.length)).toEqual([25, 25, 10]);
  });

  it("sums up transferred, kept, same and failed screens", () => {
    const ref = {
      sourceVariationId: "x",
      name: "x",
      browser: "",
      device: "",
      os: "",
      viewport: "",
      customTags: "",
    };
    const summary = summarize(
      [
        { transferred: 20, same: 0, conflicts: [], failed: [] },
        {
          transferred: 3,
          same: 1,
          conflicts: [ref],
          failed: [{ ...ref, reason: "missing-file" }],
        },
      ],
      2,
      5,
    );
    expect(summary).toEqual({
      transferred: 23,
      kept: 2,
      same: 6,
      conflicts: [ref],
      failed: [{ ...ref, reason: "missing-file" }],
    });
  });

  it("warns about a target branch the project does not have", () => {
    const branches = {
      targets: { pinned: [], all: ["main", "develop"] },
    } as unknown as TransferBranches;
    expect(isUnknownTarget("develop", branches)).toBe(false);
    expect(isUnknownTarget("devlop", branches)).toBe(true);
    expect(isUnknownTarget("", branches)).toBe(false);
  });

  it("opens the transfer page with the branches it was given", () => {
    expect(transferPageUrl("p1", "feature/#1 a&b", "main")).toBe(
      "/variations/p1/transfer?from=feature%2F%231+a%26b&to=main",
    );
    expect(transferPageUrl("p1")).toBe("/variations/p1/transfer");
  });
});

const branch = (
  branchName: string,
  over: Partial<SourceBranch> = {},
): SourceBranch => ({
  branchName,
  pendingCount: 1,
  screens: 1,
  lastChangeAt: "2026-12-10T00:00:00Z",
  lastChangeBy: "Olena K.",
  lastChangeById: "u2",
  features: [],
  ...over,
});

describe("filterSources (083)", () => {
  const branches = [
    branch("feature/new-cards", {
      lastChangeBy: "Dmytro N.",
      lastChangeById: "u1",
      features: ["Cards"],
    }),
    branch("feature/limits-v2"),
    branch("feature/old", {
      lastChangeAt: "2026-10-01T00:00:00Z",
      features: ["Limits"],
    }),
  ];
  const now = Date.parse("2026-12-11T00:00:00Z");

  it("finds a branch by its name, author or feature", () => {
    const names = (query: string) =>
      filterSources(branches, { query, mine: false, recent: false, now }).map(
        (b) => b.branchName,
      );
    expect(names("LIMITS")).toEqual(["feature/limits-v2", "feature/old"]);
    expect(names("dmytro")).toEqual(["feature/new-cards"]);
    expect(names("cards")).toEqual(["feature/new-cards"]);
    expect(names("")).toHaveLength(3);
  });

  it("filters branches changed by me and in the last 30 days", () => {
    expect(
      filterSources(branches, {
        query: "",
        mine: true,
        recent: false,
        userId: "u1",
        now,
      }).map((b) => b.branchName),
    ).toEqual(["feature/new-cards"]);
    expect(
      filterSources(branches, {
        query: "",
        mine: false,
        recent: true,
        now,
      }).map((b) => b.branchName),
    ).toEqual(["feature/new-cards", "feature/limits-v2"]);
  });
});
