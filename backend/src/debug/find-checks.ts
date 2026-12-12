import { Prisma } from '@prisma/client';

export const MAX_FOUND = 50;

export interface FindFilters {
  name: string;
  device?: string;
  os?: string;
  branch?: string;
  tags?: string;
  // a project's name or id
  project?: string;
}

const contains = (value: string | undefined) =>
  value?.trim() ? { contains: value.trim(), mode: 'insensitive' as const } : undefined;

/**
 * The checks a search looks at: by part of the name and the other fields, only
 * in the given projects; null projects means all of them (an admin) (REQ-084-11).
 */
export function findWhere(filters: FindFilters, projectIds: string[] | null): Prisma.TestVariationWhereInput {
  const project = filters.project?.trim();
  return {
    name: contains(filters.name),
    device: contains(filters.device),
    os: contains(filters.os),
    branchName: filters.branch?.trim() || undefined,
    customTags: contains(filters.tags),
    ...(projectIds ? { projectId: { in: projectIds } } : {}),
    ...(project ? { project: { OR: [{ id: project }, { name: { equals: project, mode: 'insensitive' } }] } } : {}),
  };
}

export interface FoundRow {
  id: string;
  name: string;
  customTags: string;
  device: string;
  os: string;
  browser: string;
  viewport: string;
  branchName: string;
  featureName: string | null;
  baselineName: string | null;
  project: { id: string; name: string };
  testRuns: Array<{ id: string; status: string; createdAt: Date; build: { number: number | null } | null }>;
}

export interface FoundCheck {
  variationId: string;
  project: { id: string; name: string };
  name: string;
  tags: string;
  device: string;
  os: string;
  browser: string;
  viewport: string;
  branch: string;
  featureName: string | null;
  hasBaseline: boolean;
  lastRun: { id: string; buildNumber: number | null; status: string; createdAt: Date } | null;
}

/** The first MAX_FOUND of the rows (loaded one more), and whether there are more (REQ-084-12). */
export function foundChecks(rows: FoundRow[]): { checks: FoundCheck[]; more: boolean } {
  return {
    more: rows.length > MAX_FOUND,
    checks: rows.slice(0, MAX_FOUND).map((row) => {
      const last = row.testRuns[0];
      return {
        variationId: row.id,
        project: row.project,
        name: row.name,
        tags: row.customTags,
        device: row.device,
        os: row.os,
        browser: row.browser,
        viewport: row.viewport,
        branch: row.branchName,
        featureName: row.featureName,
        hasBaseline: !!row.baselineName,
        lastRun: last
          ? { id: last.id, buildNumber: last.build?.number ?? null, status: last.status, createdAt: last.createdAt }
          : null,
      };
    }),
  };
}
