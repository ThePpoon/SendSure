import type { AliasMap } from '../pipeline/alias';

/**
 * Uses the CSS Custom Highlight API: we colour text ranges without adding elements to the page,
 * so React-driven sites (ChatGPT) don't fight with us over their DOM.
 */
const PII = 'thaiguard-pii';
const REHYDRATED = 'thaiguard-rehydrated';
const STYLE_ID = 'thaiguard-highlight-style';

type HighlightCtor = new (...ranges: Range[]) => { add(r: Range): void; clear(): void; size: number };
const HighlightImpl = (globalThis as unknown as { Highlight?: HighlightCtor }).Highlight;
const registry = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;

export function ensureHighlightStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    ::highlight(${PII}) { background-color: rgba(128, 128, 128, 0.16); text-decoration: underline dashed currentColor 1.5px; }
    ::highlight(${REHYDRATED}) { background-color: rgba(128, 128, 128, 0.18); text-decoration: underline dotted currentColor 1.5px; }
  `;
  document.head.appendChild(style);
}

function textNodes(root: Node): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = walker.nextNode())) out.push(n as Text);
  return out;
}

/** Highlights every occurrence of the given strings inside `root` (strings split across nodes are skipped). */
export function highlightStrings(root: HTMLElement | null, needles: string[]) {
  if (!registry || !HighlightImpl) return;
  if (!root || needles.length === 0) {
    registry.delete(PII);
    return;
  }
  const hl = new HighlightImpl();
  for (const node of textNodes(root)) {
    const value = node.nodeValue ?? '';
    for (const needle of needles) {
      if (!needle) continue;
      let i = value.indexOf(needle);
      while (i !== -1) {
        const r = new Range();
        r.setStart(node, i);
        r.setEnd(node, i + needle.length);
        hl.add(r);
        i = value.indexOf(needle, i + needle.length);
      }
    }
  }
  registry.set(PII, hl);
}

/** Placeholders shown in the conversation, with the real value each stands for. */
export interface PlaceholderMark {
  range: Range;
  alias: string;
}

// Bracketed placeholders only: a bare "PERSON_1" in code or prose is left alone.
const PLACEHOLDER = /\[([A-Z_]+_\d+)\]/g;

/**
 * Marks placeholders like [PERSON_1] in rendered messages, WITHOUT touching the page's text: the real value is
 * shown only in ThaiGuard's closed shadow root when the user points at one (see Controller.onPointer), so the
 * site's own scripts never get to read it back from the DOM.
 */
export function markPlaceholders(roots: Element[], map: AliasMap): PlaceholderMark[] {
  const marks: PlaceholderMark[] = [];
  for (const root of roots) {
    if ((root as HTMLElement).isContentEditable || root.querySelector('[contenteditable="true"]')) continue;
    for (const node of textNodes(root)) {
      const value = node.nodeValue ?? '';
      if (value.includes('[')) {
        for (const m of value.matchAll(PLACEHOLDER)) {
          if (map.byAlias[m[1]!] === undefined) continue;
          const r = new Range();
          r.setStart(node, m.index!);
          r.setEnd(node, m.index! + m[0].length);
          marks.push({ range: r, alias: m[1]! });
        }
      }
      // Realistic style: the made-up values the AI repeats, matched exactly as written.
      for (const [fake, alias] of Object.entries(map.byFake ?? {})) {
        if (!fake || map.byAlias[alias] === undefined) continue;
        for (let i = value.indexOf(fake); i >= 0; i = value.indexOf(fake, i + fake.length)) {
          const r = new Range();
          r.setStart(node, i);
          r.setEnd(node, i + fake.length);
          marks.push({ range: r, alias });
        }
      }
    }
  }
  if (registry && HighlightImpl) {
    if (marks.length) registry.set(REHYDRATED, new HighlightImpl(...marks.map((x) => x.range)));
    else registry.delete(REHYDRATED);
  }
  return marks;
}

/** The mark under a screen point, if any. */
export function markAt(marks: PlaceholderMark[], x: number, y: number): PlaceholderMark | null {
  for (const m of marks) {
    if (!m.range.startContainer.isConnected) continue;
    for (const r of m.range.getClientRects()) {
      if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return m;
    }
  }
  return null;
}
