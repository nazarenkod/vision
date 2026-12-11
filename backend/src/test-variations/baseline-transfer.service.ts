import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StaticService } from '../static/static.service';
import {
  BranchScreen,
  classifyScreen,
  ScreenChanges,
  SourceBranches,
  TargetBranch,
  TargetVariation,
  transferBase,
  transferSources,
  transferTargets,
  TransferState,
} from './baseline-transfer';
import { TransferDto } from './dto/baseline-transfer.dto';

const IDENTITY = { name: true, browser: true, device: true, os: true, viewport: true, customTags: true } as const;

type Identity = { name: string; browser: string; device: string; os: string; viewport: string; customTags: string };

const keyOf = (v: Identity) => [v.name, v.browser, v.device, v.os, v.viewport, v.customTags].join('\u0000');

const SOURCE_SELECT = {
  id: true,
  ...IDENTITY,
  featureName: true,
  baselineName: true,
  baselineUiTreeName: true,
  ignoreAreas: true,
  comment: true,
  elementRules: true,
  baselines: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      testRun: { select: { baselineName: true, baselineBranchName: true, ignoreAreas: true, comment: true } },
    },
  },
} satisfies Prisma.TestVariationSelect;

const TARGET_SELECT = {
  id: true,
  ...IDENTITY,
  branchName: true,
  featureName: true,
  baselineName: true,
  ignoreAreas: true,
  comment: true,
  updatedAt: true,
  baselines: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, sourceBaselineId: true } },
} satisfies Prisma.TestVariationSelect;

type SourceRow = Prisma.TestVariationGetPayload<{ select: typeof SOURCE_SELECT }>;
type TargetRow = Prisma.TestVariationGetPayload<{ select: typeof TARGET_SELECT }>;

/** A screen of the source branch with what the transfer would do to it. */
export interface TransferScreen extends Identity {
  sourceVariationId: string;
  featureName: string | null;
  state: Exclude<TransferState, 'same'>;
  fingerprint: string;
  changes: ScreenChanges;
  // each holds `baselineName`, so the answer carries a signature for every picture (043)
  source: { baselineName: string; ignoreAreas: string | null; comment: string | null };
  target: { baselineName: string | null; branchName: string; updatedAt: string } | null;
  base: { baselineName: string | null; branchName: string } | null;
}

export interface TransferPreview {
  fromBranch: string;
  toBranch: string;
  // false: no build, baseline or transfer has named the target branch yet (REQ-083-27)
  targetExists: boolean;
  items: TransferScreen[];
  sameCount: number;
}

type ScreenRef = Pick<TransferScreen, 'sourceVariationId' | keyof Identity>;

export interface TransferResult {
  transferred: number;
  same: number;
  // changed since the preview, or a conflict sent without a decision: nothing written (REQ-083-21)
  conflicts: ScreenRef[];
  failed: (ScreenRef & { reason: string })[];
}

interface Loaded {
  screen: SourceRow;
  own: TargetRow | null;
  compared: TargetRow | null;
  verdict: ReturnType<typeof classifyScreen>;
  base: ReturnType<typeof transferBase>;
}

const asTarget = (row: TargetRow | null): TargetVariation | null =>
  row && {
    id: row.id,
    branchName: row.branchName,
    baselineName: row.baselineName,
    updatedAt: row.updatedAt,
    settings: { ignoreAreas: row.ignoreAreas, comment: row.comment },
  };

const identityOf = (row: SourceRow): Identity => ({
  name: row.name,
  browser: row.browser,
  device: row.device,
  os: row.os,
  viewport: row.viewport,
  customTags: row.customTags,
});

@Injectable()
export class BaselineTransferService {
  private readonly logger = new Logger(BaselineTransferService.name);

  constructor(
    private prismaService: PrismaService,
    private staticService: StaticService
  ) {}

  async branches(projectId: string): Promise<{ sources: SourceBranches; targets: { pinned: TargetBranch[]; all: string[] } }> {
    const mainBranch = await this.mainBranchOf(projectId);
    const [variations, builds, transfers] = await Promise.all([
      this.prismaService.testVariation.findMany({
        where: { projectId, baselineName: { not: null } },
        select: {
          branchName: true,
          featureName: true,
          baselines: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            // never the whole user row: it holds the password hash, API key and Jira token
            select: { id: true, createdAt: true, user: { select: { id: true, firstName: true, lastName: true } } },
          },
        },
      }),
      this.prismaService.build.findMany({ where: { projectId }, distinct: ['branchName'], select: { branchName: true } }),
      this.prismaService.$queryRaw<{ targetBranch: string; fromBranch: string }[]>`
        SELECT DISTINCT v."branchName" AS "targetBranch", b."transferredFromBranch" AS "fromBranch"
        FROM "Baseline" AS b JOIN "TestVariation" AS v ON v."id" = b."testVariationId"
        WHERE v."projectId" = ${projectId} AND b."transferredFromBranch" IS NOT NULL`,
    ]);
    const screens: BranchScreen[] = variations
      .filter((v) => v.baselines.length)
      .map((v) => {
        const latest = v.baselines[0];
        return {
          branchName: v.branchName,
          latestBaselineId: latest.id,
          latestAt: latest.createdAt,
          latestBy: latest.user ? { id: latest.user.id, name: `${latest.user.firstName} ${latest.user.lastName}`.trim() } : null,
          featureName: v.featureName,
        };
      });
    const transferred = await this.prismaService.baseline.findMany({
      where: { sourceBaselineId: { in: screens.map((s) => s.latestBaselineId) } },
      distinct: ['sourceBaselineId'],
      select: { sourceBaselineId: true },
    });
    const allBranches = Array.from(
      new Set([...variations.map((v) => v.branchName), ...builds.map((b) => b.branchName).filter(Boolean)])
    );
    return {
      sources: transferSources(screens, new Set(transferred.map((t) => t.sourceBaselineId)), mainBranch, allBranches),
      targets: transferTargets(mainBranch, transfers, allBranches),
    };
  }

  async preview(projectId: string, fromBranch: string, toBranch: string): Promise<TransferPreview> {
    this.refuseSameBranch(fromBranch, toBranch);
    const mainBranch = await this.mainBranchOf(projectId);
    const loaded = await this.load(projectId, fromBranch, toBranch, mainBranch);
    const items = loaded
      .filter((l) => l.verdict.state !== 'same')
      .map((l) => this.toScreen(l))
      .sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.name.localeCompare(b.name));
    return {
      fromBranch,
      toBranch,
      targetExists: await this.branchExists(projectId, toBranch, mainBranch),
      items,
      sameCount: loaded.length - items.length,
    };
  }

  async transfer(projectId: string, userId: string | undefined, dto: TransferDto): Promise<TransferResult> {
    this.refuseSameBranch(dto.fromBranch, dto.toBranch);
    const mainBranch = await this.mainBranchOf(projectId);
    const ids = dto.items.map((item) => item.sourceVariationId);
    const loaded = new Map(
      (await this.load(projectId, dto.fromBranch, dto.toBranch, mainBranch, ids)).map((l) => [l.screen.id, l])
    );
    const result: TransferResult = { transferred: 0, same: 0, conflicts: [], failed: [] };
    for (const item of dto.items) {
      const screen = loaded.get(item.sourceVariationId);
      if (!screen) {
        result.failed.push({ ...emptyRef(item.sourceVariationId), reason: 'not-found' });
        continue;
      }
      const ref = { sourceVariationId: screen.screen.id, ...identityOf(screen.screen) };
      const { state, fingerprint } = screen.verdict;
      if (state === 'same') {
        result.same++;
        continue;
      }
      // the target moved since the preview, or a conflict came without "take the source"
      if (fingerprint !== item.fingerprint || (state === 'conflict' && item.decision !== 'source')) {
        result.conflicts.push(ref);
        continue;
      }
      try {
        await this.write(projectId, userId, dto.fromBranch, dto.toBranch, screen);
        result.transferred++;
      } catch (error) {
        this.logger.warn(`Transfer of ${screen.screen.id} into ${dto.toBranch} failed: ${error}`);
        result.failed.push({ ...ref, reason: reasonOf(error) });
      }
    }
    return result;
  }

  private refuseSameBranch(fromBranch: string, toBranch: string) {
    if (fromBranch === toBranch) throw new BadRequestException('The source and the target branch are the same');
  }

  private async mainBranchOf(projectId: string): Promise<string> {
    const project = await this.prismaService.project.findUnique({
      where: { id: projectId },
      select: { mainBranchName: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    return project.mainBranchName;
  }

  private async branchExists(projectId: string, branchName: string, mainBranch: string): Promise<boolean> {
    if (branchName === mainBranch) return true;
    const [variation, build] = await Promise.all([
      this.prismaService.testVariation.findFirst({ where: { projectId, branchName }, select: { id: true } }),
      this.prismaService.build.findFirst({ where: { projectId, branchName }, select: { id: true } }),
    ]);
    return !!(variation || build);
  }

  /** The source's screens with a baseline of their own and the target state of each, in three queries. */
  private async load(
    projectId: string,
    fromBranch: string,
    toBranch: string,
    mainBranch: string,
    onlyIds?: string[]
  ): Promise<Loaded[]> {
    const [sources, targets] = await Promise.all([
      this.prismaService.testVariation.findMany({
        where: { projectId, branchName: fromBranch, baselineName: { not: null }, ...(onlyIds ? { id: { in: onlyIds } } : {}) },
        select: SOURCE_SELECT,
      }),
      this.prismaService.testVariation.findMany({
        where: { projectId, branchName: { in: Array.from(new Set([toBranch, mainBranch])) } },
        select: TARGET_SELECT,
      }),
    ]);
    const own = new Map<string, TargetRow>();
    const main = new Map<string, TargetRow>();
    for (const row of targets) {
      if (row.branchName === toBranch) own.set(keyOf(row), row);
      if (row.branchName === mainBranch) main.set(keyOf(row), row);
    }
    return sources
      .filter((screen) => screen.baselines.length)
      .map((screen) => {
        const key = keyOf(screen);
        const ownRow = own.get(key) ?? null;
        const mainRow = toBranch === mainBranch ? null : main.get(key) ?? null;
        // what the target compares with, as `TestVariationsService.find` chooses it
        const compared = ownRow && mainRow ? (mainRow.updatedAt > ownRow.updatedAt ? mainRow : ownRow) : ownRow ?? mainRow;
        const base = transferBase(fromBranch, screen.baselines);
        const verdict = classifyScreen({
          source: { latestBaselineId: screen.baselines[0].id, settings: { ignoreAreas: screen.ignoreAreas, comment: screen.comment } },
          own: asTarget(ownRow),
          compared: asTarget(compared),
          ownLatestSourceBaselineId: ownRow?.baselines[0]?.sourceBaselineId ?? null,
          base,
        });
        return { screen, own: ownRow, compared, verdict, base };
      });
  }

  private toScreen({ screen, compared, verdict, base }: Loaded): TransferScreen {
    return {
      sourceVariationId: screen.id,
      ...identityOf(screen),
      featureName: screen.featureName,
      state: verdict.state as TransferScreen['state'],
      fingerprint: verdict.fingerprint,
      changes: verdict.changes,
      source: { baselineName: screen.baselineName, ignoreAreas: screen.ignoreAreas, comment: screen.comment },
      target: compared
        ? { baselineName: compared.baselineName, branchName: compared.branchName, updatedAt: compared.updatedAt.toISOString() }
        : null,
      base: base ? { baselineName: base.baselineName, branchName: base.branchName } : null,
    };
  }

  /**
   * Copies the picture and the UI tree, then gives the target's own variation the source's
   * settings and a baseline that remembers where it came from. Files copied for a write that
   * failed go again, so a failure leaks nothing.
   */
  private async write(projectId: string, userId: string | undefined, fromBranch: string, toBranch: string, loaded: Loaded) {
    const { screen, own } = loaded;
    const baselineName = await this.staticService.copyImage('baseline', screen.baselineName);
    let uiTreeName: string | null = null;
    try {
      uiTreeName = screen.baselineUiTreeName
        ? await this.staticService.copyFile('uitree', screen.baselineUiTreeName, 'json.gz')
        : null;
      const baseline = {
        baselineName,
        uiTreeName,
        transferredFromBranch: fromBranch,
        sourceBaselineId: screen.baselines[0].id,
        ...(userId ? { user: { connect: { id: userId } } } : {}),
      };
      const settings = {
        baselineName,
        baselineUiTreeName: uiTreeName,
        ignoreAreas: screen.ignoreAreas,
        comment: screen.comment,
        elementRules: screen.elementRules,
      };
      if (own) {
        await this.prismaService.testVariation.update({
          where: { id: own.id },
          data: {
            ...settings,
            // a source without a feature keeps the target's (REQ-083-13)
            featureName: screen.featureName ?? own.featureName,
            baselines: { create: baseline },
          },
        });
      } else {
        await this.prismaService.testVariation.create({
          data: {
            project: { connect: { id: projectId } },
            branchName: toBranch,
            ...identityOf(screen),
            featureName: screen.featureName,
            ...settings,
            baselines: { create: baseline },
          },
        });
      }
    } catch (error) {
      await this.staticService.deleteImage(baselineName);
      if (uiTreeName) this.staticService.deleteFile(uiTreeName);
      throw error;
    }
  }
}

const stateOrder: Record<TransferScreen['state'], number> = { conflict: 0, updated: 1, new: 2 };

const emptyRef = (sourceVariationId: string): ScreenRef => ({
  sourceVariationId,
  name: '',
  browser: '',
  device: '',
  os: '',
  viewport: '',
  customTags: '',
});

/** A reason the page can name in either language; not the error text, which may hold paths. */
function reasonOf(error: unknown): string {
  const text = String((error as Error)?.message ?? error);
  if (/ENOENT|no such file|not found/i.test(text)) return 'missing-file';
  return 'write-failed';
}
