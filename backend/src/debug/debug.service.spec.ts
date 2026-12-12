import { NotFoundException } from '@nestjs/common';
import { Role, TestStatus } from '@prisma/client';
import { DebugService } from './debug.service';

const RUN = {
  id: 'run-1',
  name: 'Payment',
  customTags: '',
  device: 'Pixel 7',
  os: 'Android 14',
  branchName: 'master',
  status: TestStatus.unresolved,
  diffTollerancePercent: 0,
  testVariationId: 'variation-1',
  baselineName: 'v1.png',
  imageName: 'image.png',
  uiTreeName: 'current.json.gz',
  baselineUiTreeName: 'baseline.json.gz',
  createdAt: new Date(0),
  build: { id: 'build-1', number: 3, createdAt: new Date(0) },
};

function setup() {
  const prisma: any = {
    testRun: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    testVariation: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    baseline: { findMany: jest.fn().mockResolvedValue([]) },
    undoneApproval: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    project: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const structure = { hasUiTree: true, changes: [{ kind: 'text', key: 'id:title' }] };
  const elements = { elements: [{ key: 'a' }, { key: 'b' }], baselineElements: [{ key: 'a' }] };
  const uiTree: any = {
    structure: jest.fn().mockResolvedValue({ ...structure, ...elements }),
    load: jest.fn().mockResolvedValue(null),
    checkRules: jest.fn().mockResolvedValue([]),
  };
  const access: any = { grantedTo: jest.fn().mockResolvedValue(new Set(['ios'])) };
  return { prisma, uiTree, access, structure, service: new DebugService(prisma, uiTree, access) };
}

describe('DebugService', () => {
  it('returns the structure the comparison shows with the run', async () => {
    const { prisma, uiTree, service, structure } = setup();
    prisma.testRun.findUnique.mockResolvedValue(RUN);
    prisma.baseline.findMany.mockResolvedValue([{ id: 'version-1', baselineName: 'v1.png' }]);

    const answer = await service.run('run-1');

    expect(answer).toMatchObject({ id: 'run-1', baselineVersionId: 'version-1', build: { number: 3 }, structure });
    // the elements for picking rules by a click are counted, not listed
    expect(answer.structure).toMatchObject({ elementCount: 2, baselineElementCount: 1 });
    expect(answer.structure).not.toHaveProperty('elements');
    // the same structure as the comparison: computed from the run row itself
    expect(uiTree.structure).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'run-1', uiTreeName: 'current.json.gz' })
    );
    expect(uiTree.structure.mock.calls[0][0]).not.toHaveProperty('build');
  });

  it('says what was not found', async () => {
    const { prisma, service } = setup();
    prisma.testRun.findUnique.mockResolvedValue(null);
    prisma.testVariation.findUnique.mockResolvedValue(null);
    prisma.baseline.findMany.mockResolvedValue([{ id: 'version-1', uiTreeName: null }]);

    await expect(service.run('run-x')).rejects.toThrow(new NotFoundException('No check run run-x'));
    await expect(service.runTree('run-x', 'current', {})).rejects.toThrow('No check run run-x');
    await expect(service.history('variation-x')).rejects.toThrow('No baseline variation-x');
    await expect(service.baseline('variation-x')).rejects.toThrow('No baseline variation-x');
    await expect(service.versionTree('variation-1', 'version-x', undefined, {})).rejects.toThrow(
      'No version version-x in the history of baseline variation-1'
    );
    await expect(service.versionTree('variation-1', 'version-1', 'version-y', {})).rejects.toThrow(
      'No version version-y in the history of baseline variation-1'
    );
  });

  it('compares a version with the one before it unless told otherwise', async () => {
    const { prisma, uiTree, service } = setup();
    prisma.baseline.findMany.mockResolvedValue([
      { id: 'v3', uiTreeName: 't3' },
      { id: 'v2', uiTreeName: 't2' },
      { id: 'v1', uiTreeName: 't1' },
    ]);
    expect(await service.versionTree('variation-1', 'v3', undefined, {})).toMatchObject({ againstId: 'v2' });
    expect(uiTree.load).toHaveBeenCalledWith('t2');
    expect(await service.versionTree('variation-1', 'v3', 'v1', {})).toMatchObject({ againstId: 'v1' });
    expect(await service.versionTree('variation-1', 'v1', undefined, {})).toMatchObject({ againstId: null });
  });

  it('builds the history from versions, sources of transfers and undone approvals', async () => {
    const { prisma, service } = setup();
    prisma.testVariation.findUnique.mockResolvedValue({ id: 'variation-1' });
    prisma.baseline.findMany
      .mockResolvedValueOnce([
        {
          id: 'v2',
          createdAt: new Date(2000),
          baselineName: 'v2.png',
          uiTreeName: null,
          transferredFromBranch: 'release',
          sourceBaselineId: 'src',
          user: null,
          testRun: null,
        },
      ])
      .mockResolvedValueOnce([
        { id: 'src', testRun: { id: 'run-src', status: 'approved', diffPercent: 1, build: { number: 9 } } },
      ]);
    prisma.undoneApproval.findMany.mockResolvedValue([
      {
        baselineId: 'gone',
        testRunId: 'run-x',
        buildNumber: 4,
        approvedById: 'anna',
        approvedAt: new Date(3000),
        undoneAt: new Date(3001),
      },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 'anna', firstName: 'Anna', lastName: null }]);

    const { entries } = await service.history('variation-1');

    expect(entries.map((e) => [e.kind, e.baselineId])).toEqual([
      ['undone', 'gone'],
      ['transferred', 'v2'],
    ]);
    expect(entries[0]).toMatchObject({ by: { id: 'anna', name: 'Anna' }, runGone: true, buildNumber: 4 });
    expect(entries[1]).toMatchObject({ fromBranch: 'release', buildNumber: 9, run: { id: 'run-src' } });
    // people only by name and id (REQ-084-18)
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ select: { id: true, firstName: true, lastName: true } })
    );
  });

  it("searches only the person's projects, every project for an admin", async () => {
    const { prisma, service } = setup();
    await service.find({ name: 'pay' }, { id: 'editor', role: Role.editor } as never);
    expect(prisma.testVariation.findMany.mock.calls[0][0].where.projectId).toEqual({ in: ['ios'] });
    await service.find({ name: 'pay' }, { id: 'boss', role: Role.admin } as never);
    expect(prisma.testVariation.findMany.mock.calls[1][0].where).not.toHaveProperty('projectId');
  });
});
