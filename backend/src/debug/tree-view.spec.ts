import { parseUiTree } from '../ui-tree/ui-tree.parser';
import { UiTree } from '../ui-tree/ui-tree.types';
import { MAX_TREE_CHANGES, treeView } from './tree-view';

const screen = (welcome: string, extra = '') =>
  parseUiTree(
    `<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
  <android.widget.FrameLayout class="android.widget.FrameLayout" bounds="[0,0][1080,2400]" displayed="true">
    <android.widget.TextView class="android.widget.TextView" resource-id="com.shop.app:id/welcome" text="${welcome}" bounds="[120,700][960,800]" />
    <android.widget.Button class="android.widget.Button" resource-id="com.shop.app:id/sign_in" text="Sign in" clickable="true" bounds="[96,1320][984,1480]" />
    ${extra}
  </android.widget.FrameLayout>
</hierarchy>`,
    { imageWidth: 1080, imageHeight: 2400, densityDpi: 420 }
  );

const view = (result: ReturnType<typeof treeView>) => {
  if (!result.present) throw new Error('no tree');
  return result;
};

describe('treeView', () => {
  it('gives the changes and node count, not the whole tree, by default', () => {
    const before = screen('Welcome back');
    const after = screen('Hello again');
    const result = view(treeView(after, { before, after }));
    expect(result.nodeCount).toBe(after.nodes.length);
    expect(result.nodes).toBeUndefined();
    expect(result.changes).toEqual([
      expect.objectContaining({ kind: 'text', before: 'Welcome back', after: 'Hello again' }),
    ]);
    expect(result.truncated).toBe(false);
  });

  it('compares two baseline versions element by element', () => {
    const older = screen('Welcome back');
    const newer = screen(
      'Welcome back',
      '<android.widget.TextView class="android.widget.TextView" resource-id="com.shop.app:id/promo" text="Sale" bounds="[0,1700][1080,1800]" />'
    );
    const result = view(treeView(newer, { before: older, after: newer }));
    expect(result.changes).toEqual([
      expect.objectContaining({ kind: 'added', element: expect.stringContaining('Sale') }),
    ]);
  });

  it('says how many changes it left out', () => {
    const rows = (prefix: string) =>
      Array.from(
        { length: MAX_TREE_CHANGES + 5 },
        (_, i) =>
          `<android.widget.TextView class="android.widget.TextView" resource-id="com.shop.app:id/row${i}" text="${prefix} ${i}" bounds="[0,${i * 4}][1080,${i * 4 + 3}]" />`
      ).join('\n');
    const before = screen('Welcome back', rows('Old'));
    const after = screen('Welcome back', rows('New'));
    const result = view(treeView(after, { before, after }));
    expect(result.changes).toHaveLength(MAX_TREE_CHANGES);
    expect(result.truncated).toBe(true);
  });

  it('says there is no tree when a side has none', () => {
    const after = screen('Welcome back');
    expect(treeView(null, { before: null, after })).toEqual({ present: false });
    // the tree is there, the other side to compare with is not
    expect(view(treeView(after, { before: null, after })).changes).toBeNull();
  });

  it('returns only the nodes named by key, selector or text', () => {
    const tree = screen('Welcome back');
    const byKey = tree.nodes.find((n) => n.resourceId.endsWith('sign_in'))!.key;
    const result = view(
      treeView(tree, { before: tree, after: tree }, { nodes: [byKey, 'id:welcome', 'nothing here', 'xpath:(('] })
    );
    expect(result.nodes!.map((n) => n.id)).toEqual(['welcome', 'sign_in']);
    expect(result.changes).toBeUndefined();
    expect(result.notFound).toEqual([{ name: 'nothing here' }, { name: 'xpath:((', problem: 'selector' }]);

    const byText = view(treeView(tree, { before: null, after: tree }, { nodes: ['welcome BACK'] }));
    expect(byText.nodes!.map((n) => n.id)).toEqual(['welcome']);
  });

  it('returns the whole tree when asked', () => {
    const tree: UiTree = screen('Welcome back');
    const result = view(treeView(tree, { before: null, after: tree }, { full: true }));
    expect(result.nodes).toHaveLength(tree.nodes.length);
    expect(result.nodes![1]).toMatchObject({ key: tree.nodes[1].key, attributes: expect.any(Array) });
  });
});
