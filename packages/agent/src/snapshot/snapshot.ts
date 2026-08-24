import type { CDPSession, Locator, Page } from 'playwright';

/**
 * The agent's eyes: Chrome's own accessibility tree (the same names a screen reader uses),
 * flattened into compact text with a short ref (`e12`) on every interactive element.
 *
 *   - main
 *     - heading "Home" [level=1]
 *     - button "+ New task" [ref=e5]
 *     - button [ref=e9]                      ← no accessible name: shown as such, never guessed
 *     - textbox "Due date" [ref=e3] [below fold]
 */

export const REF_ATTR = 'data-hallway-ref';
const TAG_ATTR = 'data-hallway-node';

const INTERACTIVE = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'checkbox',
  'radio',
  'combobox',
  'listbox',
  'option',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'tab',
  'switch',
  'slider',
  'spinbutton',
  'treeitem',
  'textfield',
  'PopUpButton',
  'ToggleButton',
]);
/** Kept as structure even without a name. */
const STRUCTURE = new Set([
  'banner',
  'navigation',
  'main',
  'contentinfo',
  'complementary',
  'region',
  'form',
  'search',
  'dialog',
  'alertdialog',
  'alert',
  'status',
  'list',
  'listitem',
  'heading',
  'table',
  'row',
  'cell',
  'columnheader',
  'rowheader',
  'img',
  'image',
  'progressbar',
  'tablist',
  'tabpanel',
  'menu',
  'menubar',
  'group',
  'radiogroup',
  'article',
  'separator',
  'figure',
  'paragraph',
]);
/** Containers whose children still matter even though the node itself is interactive. */
const INTERACTIVE_CONTAINERS = new Set(['listbox', 'combobox', 'menu', 'tablist', 'radiogroup']);
const SKIP = new Set(['InlineTextBox', 'LineBreak', 'ListMarker']);
const STATE_PROPS = [
  'disabled',
  'checked',
  'pressed',
  'expanded',
  'selected',
  'required',
  'invalid',
  'modal',
  'level',
  'focused',
];

interface AXValue {
  value?: unknown;
}
interface AXProperty {
  name: string;
  value: AXValue;
}
interface AXNode {
  nodeId: string;
  ignored?: boolean;
  role?: AXValue;
  name?: AXValue;
  value?: AXValue;
  properties?: AXProperty[];
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
}

export type Placement = 'visible' | 'below_fold' | 'above' | 'offscreen';

interface Line {
  depth: number;
  role: string;
  name: string;
  ref?: string;
  states: string[];
  value?: string;
  text?: string;
  backendId?: number;
  tag?: string;
  placement?: Placement;
  priority: number;
}

export interface SnapshotOptions {
  /** Approximate token cap for the text (4 chars ≈ 1 token). */
  maxTokens?: number;
  maxTextChars?: number;
}

export interface Snapshot {
  text: string;
  url: string;
  title: string;
  refs: ReadonlyMap<string, RefTarget>;
  estimatedTokens: number;
  truncated: boolean;
  /** Snapshot counter. Refs are only valid for the latest snapshot. */
  generation: number;
}

export interface RefTarget {
  ref: string;
  role: string;
  name: string;
}

export class StaleRefError extends Error {
  constructor(ref: string, why: string) {
    super(`Ref "${ref}" ${why}. Take a new snapshot and use a ref from it.`);
    this.name = 'StaleRefError';
  }
}

const str = (v: AXValue | undefined) =>
  typeof v?.value === 'string' ? v.value : v?.value == null ? '' : String(v.value);
const quote = (s: string) => `"${s.replace(/\s+/g, ' ').trim().replace(/"/g, '\\"')}"`;
export const estimateSnapshotTokens = (text: string) => Math.ceil(text.length / 4);

/** Builds snapshots for one page and resolves refs against the latest one. */
export class PageSnapshotter {
  private cdp: CDPSession | undefined;
  private generation = 0;
  private latest: Snapshot | undefined;

  constructor(private readonly page: Page) {}

  get current(): Snapshot | undefined {
    return this.latest;
  }

  private async session(): Promise<CDPSession> {
    if (!this.cdp) {
      this.cdp = await this.page.context().newCDPSession(this.page);
      await this.cdp.send('DOM.enable');
      await this.cdp.send('Accessibility.enable');
    }
    return this.cdp;
  }

  async take(options: SnapshotOptions = {}): Promise<Snapshot> {
    const maxTokens = options.maxTokens ?? 2500;
    const maxTextChars = options.maxTextChars ?? 160;
    const cdp = await this.session();
    await this.page.evaluate(
      ([refAttr, tagAttr]) => {
        for (const el of document.querySelectorAll(`[${refAttr}], [${tagAttr}]`)) {
          el.removeAttribute(refAttr);
          el.removeAttribute(tagAttr);
        }
      },
      [REF_ATTR, TAG_ATTR] as const,
    );
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: AXNode[] };
    const byId = new Map(nodes.map((n) => [n.nodeId, n]));
    const root = nodes.find((n) => !n.parentId) ?? nodes[0];
    const lines: Line[] = [];
    let refCount = 0;
    let tagCount = 0;

    const walk = (
      node: AXNode,
      depth: number,
      insideNamedInteractive: boolean,
      parentName = '',
    ) => {
      const role = str(node.role);
      const name = str(node.name).replace(/\s+/g, ' ').trim();
      const kids = (node.childIds ?? []).map((id) => byId.get(id)).filter((n): n is AXNode => !!n);
      if (SKIP.has(role)) return;
      if (
        node.ignored ||
        role === 'none' ||
        role === 'generic' ||
        role === 'RootWebArea' ||
        role === 'WebArea' ||
        role === ''
      ) {
        for (const k of kids) walk(k, depth, insideNamedInteractive, parentName);
        return;
      }
      if (role === 'StaticText') {
        if (!insideNamedInteractive && name && name !== parentName)
          lines.push({ depth, role: 'text', name: '', states: [], text: name, priority: 1 });
        return;
      }
      const states: string[] = [];
      for (const p of node.properties ?? []) {
        if (!STATE_PROPS.includes(p.name)) continue;
        const v = p.value.value;
        if (p.name === 'level') {
          if (role === 'heading') states.push(`level=${String(v)}`);
        } else if (p.name === 'expanded' || p.name === 'checked' || p.name === 'pressed')
          states.push(`${p.name}=${String(v)}`);
        else if (v === true || v === 'true') states.push(p.name);
      }
      const interactive = INTERACTIVE.has(role);
      const keep = interactive || STRUCTURE.has(role) || name !== '';
      if (!keep) {
        for (const k of kids) walk(k, depth, insideNamedInteractive, parentName);
        return;
      }
      const line: Line = {
        depth,
        role,
        name,
        states,
        priority: interactive
          ? 3
          : role === 'heading' || role === 'dialog' || role === 'alert' || role === 'alertdialog'
            ? 3
            : 2,
      };
      if (node.backendDOMNodeId !== undefined) {
        line.backendId = node.backendDOMNodeId;
        line.tag = `n${++tagCount}`;
      }
      if (interactive && node.backendDOMNodeId !== undefined) line.ref = `e${++refCount}`;
      const value = str(node.value);
      if (
        value &&
        (role === 'textbox' ||
          role === 'searchbox' ||
          role === 'combobox' ||
          role === 'spinbutton' ||
          role === 'slider')
      ) {
        line.value = value;
      }
      lines.push(line);
      const descend = !interactive || INTERACTIVE_CONTAINERS.has(role) || name === '';
      if (descend)
        for (const k of kids)
          walk(k, depth + 1, interactive && name !== '' ? true : insideNamedInteractive, name);
    };
    if (root) walk(root, 0, false);
    tidy(lines);

    // Tag elements so refs resolve to locators and placement can be measured in the page.
    const tagged = lines.filter((l) => l.backendId !== undefined && l.tag);
    if (tagged.length > 0) {
      await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeIds } = (await cdp.send('DOM.pushNodesByBackendIdsToFrontend', {
        backendNodeIds: tagged.map((l) => l.backendId!),
      })) as { nodeIds: number[] };
      await Promise.all(
        tagged.map(async (l, i) => {
          const nodeId = nodeIds[i];
          if (!nodeId) return;
          await cdp
            .send('DOM.setAttributeValue', { nodeId, name: TAG_ATTR, value: l.tag! })
            .catch(() => undefined);
          if (l.ref)
            await cdp
              .send('DOM.setAttributeValue', { nodeId, name: REF_ATTR, value: l.ref })
              .catch(() => undefined);
        }),
      );
      const placements = await this.page.evaluate((tagAttr) => {
        const out: Record<string, string> = {};
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        for (const el of document.querySelectorAll(`[${tagAttr}]`)) {
          const r = el.getBoundingClientRect();
          const tag = el.getAttribute(tagAttr)!;
          if (r.width === 0 && r.height === 0) out[tag] = 'visible';
          else if (r.left >= vw || r.right <= 0) out[tag] = 'offscreen';
          else if (r.top >= vh) out[tag] = 'below_fold';
          else if (r.bottom <= 0) out[tag] = 'above';
          else out[tag] = 'visible';
        }
        return out;
      }, TAG_ATTR);
      for (const l of tagged)
        l.placement = (placements[l.tag!] as Placement | undefined) ?? 'visible';
    }

    this.generation += 1;
    const refs = new Map<string, RefTarget>();
    for (const l of lines) if (l.ref) refs.set(l.ref, { ref: l.ref, role: l.role, name: l.name });
    const url = this.page.url();
    const title = await this.page.title();
    const { text, truncated } = render(lines, { url, title, maxTokens, maxTextChars });
    this.latest = {
      text,
      url,
      title,
      refs,
      estimatedTokens: estimateSnapshotTokens(text),
      truncated,
      generation: this.generation,
    };
    return this.latest;
  }

  /** Locator for a ref from the latest snapshot. Throws StaleRefError when it can't be used. */
  async resolve(ref: string): Promise<Locator> {
    if (!this.latest) throw new StaleRefError(ref, 'cannot be used before the first snapshot');
    if (!this.latest.refs.has(ref)) throw new StaleRefError(ref, 'is not in the latest snapshot');
    const loc = this.page.locator(`[${REF_ATTR}="${ref}"]`);
    if ((await loc.count()) === 0)
      throw new StaleRefError(ref, 'no longer exists on the page (it changed since the snapshot)');
    return loc.first();
  }
}

const LEAF_STRUCTURE = new Set(['img', 'image', 'separator', 'progressbar']);

/** Merges runs of text at the same depth and drops empty unnamed containers. In place. */
function tidy(lines: Line[]): void {
  for (let i = lines.length - 2; i >= 0; i--) {
    const a = lines[i]!;
    const b = lines[i + 1]!;
    if (a.role === 'text' && b.role === 'text' && a.depth === b.depth) {
      a.text = `${a.text ?? ''} ${b.text ?? ''}`;
      lines.splice(i + 1, 1);
    }
  }
  // A label's text right before its own control repeats the control's name.
  for (let i = lines.length - 2; i >= 0; i--) {
    const a = lines[i]!;
    const b = lines[i + 1]!;
    if (a.role === 'text' && b.ref && a.depth === b.depth && a.text && b.name.startsWith(a.text))
      lines.splice(i, 1);
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    const next = lines[i + 1];
    const hasChildren = next !== undefined && next.depth > l.depth;
    if (l.role !== 'text' && !l.ref && !l.name && !hasChildren && !LEAF_STRUCTURE.has(l.role))
      lines.splice(i, 1);
  }
}

function lineText(l: Line, maxTextChars: number): string {
  const pad = '  '.repeat(l.depth);
  if (l.role === 'text') {
    const t = l.text ?? '';
    return `${pad}- text: ${t.length > maxTextChars ? `${t.slice(0, maxTextChars)}…` : t}`;
  }
  const parts = [`${pad}- ${l.role}`];
  if (l.name)
    parts.push(quote(l.name.length > maxTextChars ? `${l.name.slice(0, maxTextChars)}…` : l.name));
  if (l.ref) parts.push(`[ref=${l.ref}]`);
  for (const s of l.states) parts.push(`[${s}]`);
  if (l.value !== undefined) parts.push(`value=${quote(l.value)}`);
  if (l.placement === 'below_fold') parts.push('[below fold]');
  else if (l.placement === 'offscreen') parts.push('[off-screen]');
  else if (l.placement === 'above') parts.push('[scrolled past]');
  return parts.join(' ');
}

function render(
  lines: Line[],
  opts: { url: string; title: string; maxTokens: number; maxTextChars: number },
): { text: string; truncated: boolean } {
  const header = `Page: ${opts.title || '(untitled)'}\nURL: ${opts.url}`;
  const budget = opts.maxTokens * 4;
  const full = [header, ...lines.map((l) => lineText(l, opts.maxTextChars))].join('\n');
  if (full.length <= budget) return { text: full, truncated: false };

  // Over budget. Keep, in order: dialogs and everything in them, the area around focus,
  // interactive elements, headings and landmarks; then text, nearest first.
  const keep = new Array<boolean>(lines.length).fill(false);
  const dialogStart = lines.findIndex(
    (l) => (l.role === 'dialog' || l.role === 'alertdialog') && l.states.includes('modal'),
  );
  const focus = lines.findIndex((l) => l.states.includes('focused'));
  const out: string[] = [];
  let used = header.length + 120;
  const take = (i: number) => {
    if (keep[i]) return;
    const t = lineText(lines[i]!, Math.min(opts.maxTextChars, 80));
    if (used + t.length + 1 > budget) return;
    keep[i] = true;
    used += t.length + 1;
  };
  if (dialogStart >= 0) {
    const d = lines[dialogStart]!.depth;
    for (let i = dialogStart; i < lines.length && (i === dialogStart || lines[i]!.depth > d); i++)
      take(i);
  }
  if (focus >= 0)
    for (let i = Math.max(0, focus - 8); i < Math.min(lines.length, focus + 8); i++) take(i);
  for (const p of [3, 2, 1]) lines.forEach((l, i) => l.priority === p && take(i));
  let dropped = 0;
  lines.forEach((l, i) => {
    if (keep[i]) out.push(lineText(l, Math.min(opts.maxTextChars, 80)));
    else dropped += 1;
  });
  out.push(
    `(snapshot trimmed: ${dropped} less important lines left out; scroll or take a screenshot to see more)`,
  );
  return { text: [header, ...out].join('\n'), truncated: true };
}
