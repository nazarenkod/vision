import { TestVariation } from '@prisma/client';
import { ElementRule } from '../ui-tree/comparison-inputs';
import { HistoryEntry } from './baseline-history';

export interface BaselineNow {
  variationId: string;
  name: string;
  tags: string;
  device: string;
  os: string;
  browser: string;
  viewport: string;
  branch: string;
  hasBaseline: boolean;
  // the picture comparisons use now; its signature comes with the answer (043)
  baselineName: string | null;
  hasUiTree: boolean;
  featureName: string | null;
  comment: string | null;
  ignoreAreas: unknown[];
  // who, when and from which run: the current entry of the history
  version: HistoryEntry | null;
  // as the comparison applies them: the check's own and the whole project's
  rules: { screen: ElementRule[]; project: ElementRule[] };
}

function parseAreas(value: string | null): unknown[] {
  try {
    const parsed = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** What the baseline of a check holds now (REQ-084-06), or that there is none yet (REQ-084-07). */
export function baselineNow(
  variation: TestVariation,
  history: HistoryEntry[],
  rules: { screen: ElementRule[]; project: ElementRule[] }
): BaselineNow {
  const hasBaseline = !!variation.baselineName;
  return {
    variationId: variation.id,
    name: variation.name,
    tags: variation.customTags,
    device: variation.device,
    os: variation.os,
    browser: variation.browser,
    viewport: variation.viewport,
    branch: variation.branchName,
    hasBaseline,
    baselineName: variation.baselineName ?? null,
    hasUiTree: !!variation.baselineUiTreeName,
    featureName: variation.featureName ?? null,
    comment: variation.comment ?? null,
    ignoreAreas: parseAreas(variation.ignoreAreas),
    version: hasBaseline ? (history.find((entry) => entry.current) ?? null) : null,
    rules,
  };
}
