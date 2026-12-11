import { BadRequestException } from '@nestjs/common';
import { BaselineTransferService } from './baseline-transfer.service';

const PROJECT = 'e0a37894-6f29-478d-b13e-6182fecc715e';
const OLD = new Date('2026-12-01T10:00:00Z');

const identity = (name: string) => ({ name, browser: '', device: 'Pixel 8', os: 'Android', viewport: '', customTags: '' });

/** A screen of feature/x accepted against main's baseline `main-<name>.png`. */
const sourceRow = (name: string, over: Record<string, unknown> = {}) => ({
  id: `src-${name}`,
  ...identity(name),
  featureName: 'Cards',
  baselineName: `feature-${name}.png`,
  baselineUiTreeName: `feature-${name}.json.gz`,
  ignoreAreas: '[{"x":1,"y":1,"width":5,"height":5}]',
  comment: 'new card',
  elementRules: null,
  baselines: [
    {
      id: `fb-${name}`,
      testRun: { baselineName: `main-${name}.png`, baselineBranchName: 'main', ignoreAreas: '[]', comment: null },
    },
  ],
  ...over,
});

const mainRow = (name: string, over: Record<string, unknown> = {}) => ({
  id: `main-${name}`,
  ...identity(name),
  branchName: 'main',
  featureName: 'Old',
  baselineName: `main-${name}.png`,
  ignoreAreas: '[]',
  comment: null,
  updatedAt: OLD,
  baselines: [{ id: `mb-${name}`, sourceBaselineId: null }],
  ...over,
});

function setup(sources: unknown[], targets: unknown[]) {
  const prisma = {
    project: { findUnique: jest.fn(async () => ({ mainBranchName: 'main' })) },
    testVariation: {
      findMany: jest.fn(async ({ where }) => {
        if (where.branchName === 'feature/x') {
          const only: string[] | undefined = where.id?.in;
          return (sources as { id: string }[]).filter((s) => !only || only.includes(s.id));
        }
        return targets;
      }),
      findFirst: jest.fn(async () => null),
      update: jest.fn(async (_args: any) => ({})),
      create: jest.fn(async (_args: any) => ({})),
    },
    build: { findFirst: jest.fn(async () => null) },
  };
  let copies = 0;
  const staticService = {
    copyImage: jest.fn(async (_type: string, name: string) => {
      if (name.includes('gone')) throw new Error(`ENOENT: no such file ${name}`);
      return `baseline-copy-${++copies}.png`;
    }),
    copyFile: jest.fn(async () => `uitree-copy-${++copies}.json.gz`),
    deleteImage: jest.fn(async () => true),
    deleteFile: jest.fn(async () => true),
  };
  const service = new BaselineTransferService(prisma as any, staticService as any);
  return { service, prisma, staticService };
}

async function transferAll(service: BaselineTransferService, decision?: 'source') {
  const preview = await service.preview(PROJECT, 'feature/x', 'main');
  return service.transfer(PROJECT, 'user-1', {
    projectId: PROJECT,
    fromBranch: 'feature/x',
    toBranch: 'main',
    items: preview.items.map((item) => ({ sourceVariationId: item.sourceVariationId, fingerprint: item.fingerprint, decision })),
  });
}

describe('BaselineTransferService', () => {
  it('lists only screens with a baseline of their own in the source branch', async () => {
    const { service, prisma } = setup([sourceRow('home'), sourceRow('empty', { baselines: [] })], [mainRow('home')]);
    const preview = await service.preview(PROJECT, 'feature/x', 'main');
    expect(preview.items.map((i) => [i.name, i.state])).toEqual([['home', 'updated']]);
    expect(prisma.testVariation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: PROJECT, branchName: 'feature/x', baselineName: { not: null } } })
    );
    expect(preview.items[0].source.baselineName).toBe('feature-home.png');
    expect(preview.items[0].target).toMatchObject({ baselineName: 'main-home.png', branchName: 'main' });
  });

  it('writes the baseline straight into the target without a build', async () => {
    const { service, prisma } = setup([sourceRow('home')], [mainRow('home')]);
    const result = await transferAll(service);
    expect(result).toEqual({ transferred: 1, same: 0, conflicts: [], failed: [] });
    expect(prisma.testVariation.update).toHaveBeenCalledTimes(1);
    expect((prisma.build as Record<string, unknown>).create).toBeUndefined();
  });

  it('makes the copied picture the baseline the target compares with', async () => {
    const { service, prisma } = setup([sourceRow('home')], [mainRow('home')]);
    await transferAll(service);
    const { data } = prisma.testVariation.update.mock.calls[0][0];
    expect(data.baselineName).toBe('baseline-copy-1.png');
    expect(data.baselines.create.baselineName).toBe('baseline-copy-1.png');
  });

  it('never writes to the source branch', async () => {
    const { service, prisma } = setup([sourceRow('home')], [mainRow('home')]);
    await transferAll(service);
    expect(prisma.testVariation.update.mock.calls.map((c) => c[0].where)).toEqual([{ id: 'main-home' }]);
    expect(prisma.testVariation.create).not.toHaveBeenCalled();
  });

  it('copies the picture and the UI tree of the latest source baseline', async () => {
    const { service, prisma, staticService } = setup([sourceRow('home')], [mainRow('home')]);
    await transferAll(service);
    expect(staticService.copyImage).toHaveBeenCalledWith('baseline', 'feature-home.png');
    expect(staticService.copyFile).toHaveBeenCalledWith('uitree', 'feature-home.json.gz', 'json.gz');
    const { data } = prisma.testVariation.update.mock.calls[0][0];
    expect(data.baselineUiTreeName).toBe('uitree-copy-2.json.gz');
    expect(data.baselines.create).toMatchObject({ uiTreeName: 'uitree-copy-2.json.gz', sourceBaselineId: 'fb-home' });
  });

  it('replaces ignore areas, screen rules and comment of the target screen', async () => {
    const { service, prisma } = setup([sourceRow('home', { elementRules: '[{"id":"r1"}]' })], [mainRow('home')]);
    await transferAll(service);
    expect(prisma.testVariation.update.mock.calls[0][0].data).toMatchObject({
      ignoreAreas: '[{"x":1,"y":1,"width":5,"height":5}]',
      comment: 'new card',
      elementRules: '[{"id":"r1"}]',
      featureName: 'Cards',
    });
  });

  it('keeps the target feature when the source has none', async () => {
    const { service, prisma } = setup([sourceRow('home', { featureName: null })], [mainRow('home')]);
    await transferAll(service);
    expect(prisma.testVariation.update.mock.calls[0][0].data.featureName).toBe('Old');
  });

  it('creates the target screen when the target has none', async () => {
    const { service, prisma } = setup([sourceRow('limits')], []);
    const preview = await service.preview(PROJECT, 'feature/x', 'main');
    expect(preview.items[0].state).toBe('new');
    await transferAll(service);
    expect(prisma.testVariation.create.mock.calls[0][0].data).toMatchObject({
      project: { connect: { id: PROJECT } },
      branchName: 'main',
      name: 'limits',
      device: 'Pixel 8',
      baselineName: 'baseline-copy-1.png',
    });
  });

  it('records who transferred it and from which branch', async () => {
    const { service, prisma } = setup([sourceRow('home')], [mainRow('home')]);
    await transferAll(service);
    expect(prisma.testVariation.update.mock.calls[0][0].data.baselines.create).toMatchObject({
      transferredFromBranch: 'feature/x',
      user: { connect: { id: 'user-1' } },
    });
  });

  it('leaves a conflict without "take the source" untouched', async () => {
    const changed = mainRow('home', { baselineName: 'main-home-v2.png' });
    const { service, prisma } = setup([sourceRow('home')], [changed]);
    const preview = await service.preview(PROJECT, 'feature/x', 'main');
    expect(preview.items[0].state).toBe('conflict');
    const kept = await transferAll(service);
    expect(kept.conflicts.map((c) => c.name)).toEqual(['home']);
    expect(prisma.testVariation.update).not.toHaveBeenCalled();
    const taken = await transferAll(service, 'source');
    expect(taken.transferred).toBe(1);
  });

  it('skips a screen whose target changed after the preview and transfers the rest', async () => {
    const targets = [mainRow('home'), mainRow('card')];
    const { service, prisma } = setup([sourceRow('home'), sourceRow('card')], targets);
    const preview = await service.preview(PROJECT, 'feature/x', 'main');
    // someone accepts a new main baseline of "home" in the meantime
    targets[0] = mainRow('home', { baselineName: 'main-home-v2.png', updatedAt: new Date('2026-12-05T00:00:00Z') });
    const result = await service.transfer(PROJECT, 'user-1', {
      projectId: PROJECT,
      fromBranch: 'feature/x',
      toBranch: 'main',
      items: preview.items.map((i) => ({ sourceVariationId: i.sourceVariationId, fingerprint: i.fingerprint })),
    });
    expect(result.transferred).toBe(1);
    expect(result.conflicts.map((c) => c.name)).toEqual(['home']);
    expect(prisma.testVariation.update.mock.calls.map((c) => c[0].where)).toEqual([{ id: 'main-card' }]);
  });

  it('reports a screen whose picture is gone and transfers the rest', async () => {
    const { service, staticService } = setup(
      [sourceRow('gone', { baselineName: 'feature-gone.png' }), sourceRow('home')],
      [mainRow('gone'), mainRow('home')]
    );
    const result = await transferAll(service);
    expect(result.transferred).toBe(1);
    expect(result.failed).toEqual([expect.objectContaining({ name: 'gone', reason: 'missing-file' })]);
    expect(staticService.deleteImage).not.toHaveBeenCalled();
  });

  it('removes the copied files when the write fails', async () => {
    const { service, prisma, staticService } = setup([sourceRow('home')], [mainRow('home')]);
    prisma.testVariation.update.mockRejectedValueOnce(new Error('database is away'));
    const result = await transferAll(service);
    expect(result.failed).toEqual([expect.objectContaining({ name: 'home', reason: 'write-failed' })]);
    expect(staticService.deleteImage).toHaveBeenCalledWith('baseline-copy-1.png');
    expect(staticService.deleteFile).toHaveBeenCalledWith('uitree-copy-2.json.gz');
  });

  it('counts a screen transferred before as the same and leaves it out', async () => {
    const transferred = mainRow('home', {
      ignoreAreas: '[{"x":1,"y":1,"width":5,"height":5}]',
      comment: 'new card',
      baselines: [{ id: 'mb-2', sourceBaselineId: 'fb-home' }],
    });
    const { service } = setup([sourceRow('home')], [transferred]);
    const preview = await service.preview(PROJECT, 'feature/x', 'main');
    expect(preview.items).toEqual([]);
    expect(preview.sameCount).toBe(1);
  });

  it('refuses a transfer into the same branch', async () => {
    const { service } = setup([], []);
    await expect(service.preview(PROJECT, 'main', 'main')).rejects.toBeInstanceOf(BadRequestException);
  });
});
