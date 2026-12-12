import { findBySelector } from '../ui-tree/comparison-inputs';
import { InspectorNode, inspectorTree } from '../ui-tree/inspector-tree';
import { diffTrees, StructuralChange } from '../ui-tree/structure-diff';
import { UiTree } from '../ui-tree/ui-tree.types';

// enough to see what changed on any real screen, few enough for an assistant's context
export const MAX_TREE_CHANGES = 500;
const MAX_NAMED_NODES = 200;
const SELECTOR = /^(id|class|text|xpath):/;

export interface TreeQuery {
  // keys, selectors (id:, class:, text:, xpath:) or plain text
  nodes?: string[];
  full?: boolean;
}

export type TreeView =
  | { present: false }
  | {
      present: true;
      format: UiTree['format'];
      positioned: boolean;
      nodeCount: number;
      // the element changes from `before` to `after`; null when the other tree is missing
      changes?: StructuralChange[] | null;
      truncated?: boolean;
      nodes?: InspectorNode[];
      // what the asked names found nothing for, and why a selector could not be read
      notFound?: Array<{ name: string; problem?: 'selector' }>;
    };

/**
 * One tree for an assistant (REQ-084-04, 05, 09, 20, 21). Asked nothing, it gives
 * the node count and the changes between the pair, not the whole tree, which
 * may be thousands of nodes; named nodes come alone, the whole tree only on request.
 */
export function treeView(
  viewed: UiTree | null,
  pair: { before: UiTree | null; after: UiTree | null },
  query: TreeQuery = {}
): TreeView {
  if (!viewed) return { present: false };
  const head = {
    present: true as const,
    format: viewed.format,
    positioned: viewed.positioned !== false,
    nodeCount: viewed.nodes.length,
  };
  if (query.full) return { ...head, nodes: inspectorTree(viewed).nodes };
  if (query.nodes?.length) return { ...head, ...namedNodes(viewed, query.nodes) };
  if (!pair.before || !pair.after) return { ...head, changes: null };
  const changes = diffTrees(pair.before, pair.after, MAX_TREE_CHANGES + 1);
  return { ...head, changes: changes.slice(0, MAX_TREE_CHANGES), truncated: changes.length > MAX_TREE_CHANGES };
}

function namedNodes(tree: UiTree, names: string[]): Pick<Extract<TreeView, { present: true }>, 'nodes' | 'notFound'> {
  const inspector = inspectorTree(tree).nodes;
  const picked = new Set<number>();
  const notFound: Array<{ name: string; problem?: 'selector' }> = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    let found: number[];
    if (SELECTOR.test(name)) {
      const nodes = findBySelector(tree, name);
      if (!nodes) {
        notFound.push({ name, problem: 'selector' });
        continue;
      }
      found = nodes.map((node) => node.index);
    } else {
      const lower = name.toLowerCase();
      const byKey = inspector.filter((node) => node.key === name);
      found = (
        byKey.length
          ? byKey
          : inspector.filter(
              (node) => node.text.toLowerCase().includes(lower) || node.name.toLowerCase().includes(lower)
            )
      ).map((node) => node.index);
    }
    if (!found.length) notFound.push({ name });
    for (const index of found) picked.add(index);
  }
  const nodes = inspector.filter((node) => picked.has(node.index)).slice(0, MAX_NAMED_NODES);
  return { nodes, ...(notFound.length ? { notFound } : {}) };
}
