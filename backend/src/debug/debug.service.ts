import { Injectable, NotFoundException } from '@nestjs/common';
import { Role, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { parseUiTreeSettings } from '../ui-tree/comparison-inputs';
import { StructureInfo, UiTreeService } from '../ui-tree/ui-tree.service';
import { HistoryEntry, HistoryRun, baselineHistory } from './baseline-history';
import { BaselineNow, baselineNow } from './baseline-now';
import { FindFilters, FoundCheck, MAX_FOUND, findWhere, foundChecks } from './find-checks';
import { PERSON_SELECT } from './people';
import { RunSummary, runSummary } from './run-summary';
import { TreeQuery, TreeView, treeView } from './tree-view';

export type DebugStructure = Omit<StructureInfo, 'elements' | 'baselineElements'> & {
  elementCount: number;
  baselineElementCount: number;
};

const RUN_SELECT = {
  id: true,
  status: true,
  diffPercent: true,
  build: { select: { number: true } },
} as const;

/**
 * Read-only answers for debugging a check through MCP (084): what came to the
 * comparison, what the baseline holds and how it became so. Loads rows and tree
 * files, the pure functions next to it shape them; nothing here writes (REQ-084-17).
 */
@Injectable()
export class DebugService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly uiTreeService: UiTreeService,
    private readonly projectAccess: ProjectAccessService
  ) {}

  async run(id: string): Promise<RunSummary & { structure: DebugStructure }> {
    const run = await this.prismaService.testRun.findUnique({
      where: { id },
      include: { build: { select: { id: true, number: true, createdAt: true } } },
    });
    if (!run) throw new NotFoundException(`No check run ${id}`);
    const versions = run.testVariationId
      ? await this.prismaService.baseline.findMany({
          where: { testVariationId: run.testVariationId },
          select: { id: true, baselineName: true },
        })
      : [];
    const { build, ...row } = run;
    // every element of both screenshots is for picking a rule by a click: thousands of nodes an
    // assistant asks for through the tree instead (REQ-084-04)
    const { elements, baselineElements, ...structure } = await this.uiTreeService.structure(row);
    return {
      ...runSummary(row, build, versions),
      structure: { ...structure, elementCount: elements.length, baselineElementCount: baselineElements.length },
    };
  }

  async history(variationId: string): Promise<{ variationId: string; entries: HistoryEntry[] }> {
    await this.variation(variationId);
    return { variationId, entries: await this.entries(variationId) };
  }

  async baseline(variationId: string): Promise<BaselineNow> {
    const variation = await this.variation(variationId);
    const project = await this.prismaService.project.findUnique({ where: { id: variation.projectId } });
    const settings = parseUiTreeSettings(project?.uiTreeSettings);
    const screen = await this.uiTreeService.checkRules(variation, settings);
    return baselineNow(variation, await this.entries(variationId), { screen, project: settings.elementRules });
  }

  async runTree(id: string, side: 'current' | 'baseline', query: TreeQuery): Promise<TreeView> {
    const run = await this.prismaService.testRun.findUnique({
      where: { id },
      select: { uiTreeName: true, baselineUiTreeName: true },
    });
    if (!run) throw new NotFoundException(`No check run ${id}`);
    const [current, baseline] = await Promise.all([
      this.uiTreeService.load(run.uiTreeName),
      this.uiTreeService.load(run.baselineUiTreeName),
    ]);
    // the changes always read from the baseline to the run, whichever side is viewed
    return treeView(side === 'current' ? current : baseline, { before: baseline, after: current }, query);
  }

  /**
   * One version's tree; asked nothing, the changes from `against` (by default the
   * version before it) to this one (REQ-084-09).
   */
  async versionTree(variationId: string, baselineId: string, against: string | undefined, query: TreeQuery) {
    const versions = await this.prismaService.baseline.findMany({
      where: { testVariationId: variationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, uiTreeName: true },
    });
    const at = versions.findIndex((version) => version.id === baselineId);
    if (at < 0) throw new NotFoundException(`No version ${baselineId} in the history of baseline ${variationId}`);
    const other = against ? versions.find((version) => version.id === against) : versions[at + 1];
    if (against && !other)
      throw new NotFoundException(`No version ${against} in the history of baseline ${variationId}`);
    const [tree, otherTree] = await Promise.all([
      this.uiTreeService.load(versions[at].uiTreeName),
      this.uiTreeService.load(other?.uiTreeName ?? null),
    ]);
    return {
      baselineId,
      againstId: other?.id ?? null,
      ...treeView(tree, { before: otherTree, after: tree }, query),
    };
  }

  async find(filters: FindFilters, user: User): Promise<{ checks: FoundCheck[]; more: boolean }> {
    const granted = user.role === Role.admin ? null : [...(await this.projectAccess.grantedTo(user.id))];
    const rows = await this.prismaService.testVariation.findMany({
      where: findWhere(filters, granted),
      orderBy: [{ name: 'asc' }, { branchName: 'asc' }, { device: 'asc' }, { os: 'asc' }],
      take: MAX_FOUND + 1,
      select: {
        id: true,
        name: true,
        customTags: true,
        device: true,
        os: true,
        browser: true,
        viewport: true,
        branchName: true,
        featureName: true,
        baselineName: true,
        project: { select: { id: true, name: true } },
        testRuns: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, createdAt: true, build: { select: { number: true } } },
        },
      },
    });
    return foundChecks(rows);
  }

  private async variation(id: string) {
    const variation = await this.prismaService.testVariation.findUnique({ where: { id } });
    if (!variation) throw new NotFoundException(`No baseline ${id}`);
    return variation;
  }

  private async entries(variationId: string): Promise<HistoryEntry[]> {
    const [versions, undone] = await Promise.all([
      this.prismaService.baseline.findMany({
        where: { testVariationId: variationId },
        select: {
          id: true,
          createdAt: true,
          baselineName: true,
          uiTreeName: true,
          transferredFromBranch: true,
          sourceBaselineId: true,
          user: { select: PERSON_SELECT },
          testRun: { select: RUN_SELECT },
        },
      }),
      this.prismaService.undoneApproval.findMany({ where: { testVariationId: variationId } }),
    ]);
    // a transferred version tells the run its source version was approved from (083)
    const sourceIds = versions.map((v) => v.sourceBaselineId).filter((id): id is string => !!id);
    const sources = sourceIds.length
      ? await this.prismaService.baseline.findMany({
          where: { id: { in: sourceIds } },
          select: { id: true, testRun: { select: RUN_SELECT } },
        })
      : [];
    const sourceRun = new Map<string, HistoryRun | null>(sources.map((s) => [s.id, s.testRun]));
    // traces have no foreign keys: people and runs are looked up and may be gone
    const people = await this.prismaService.user.findMany({
      where: { id: { in: undone.map((u) => u.approvedById).filter((id): id is string => !!id) } },
      select: PERSON_SELECT,
    });
    const runs = await this.prismaService.testRun.findMany({
      where: { id: { in: undone.map((u) => u.testRunId).filter((id): id is string => !!id) } },
      select: RUN_SELECT,
    });
    return baselineHistory(
      versions.map((v) => ({
        ...v,
        sourceRun: v.sourceBaselineId ? (sourceRun.get(v.sourceBaselineId) ?? null) : null,
      })),
      undone.map((u) => ({
        ...u,
        approvedBy: people.find((p) => p.id === u.approvedById) ?? null,
        testRun: runs.find((r) => r.id === u.testRunId) ?? null,
      }))
    );
  }
}
