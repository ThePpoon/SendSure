/**
 * Everything site-specific lives in one SiteAdapter. AI chat sites change their DOM often:
 * when something breaks, fix the selectors here (and nowhere else).
 */
export interface SiteAdapter {
  id: 'chatgpt' | 'claude' | 'gemini' | 'copilot' | 'perplexity' | 'deepseek' | 'facebook' | 'instagram' | 'messenger' | 'generic';
  name: string;
  /**
   * ai: an AI chat — values become placeholders the AI answers with, revealed on hover.
   * social: people read what is sent — only serious data is flagged, and it is partially masked.
   */
  kind: 'ai' | 'social';
  matches(host: string): boolean;
  /** Prompt input: a contenteditable (ProseMirror/Quill) or a textarea. */
  composerSelectors: string[];
  sendButtonSelectors: string[];
  /** Rendered chat messages (user + assistant) where placeholders are shown back as real values. */
  messageSelectors: string[];
  /** The user's own sent messages: read after a send to verify what the site actually received. */
  userMessageSelectors: string[];
  /** Stable id for the current conversation, or null on a brand-new chat. */
  conversationId(url: URL): string | null;
  /** Where to look for a prompt box when there is no single main composer (social sites, self-test). */
  fallbackComposerSelectors?: string[];
}

/** The site's main prompt box, by selector only (no focus fallback). */
export function findMainComposer(a: SiteAdapter): HTMLElement | null {
  for (const sel of a.composerSelectors) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el && el.isConnected) return el;
  }
  return null;
}

export function findComposer(a: SiteAdapter): HTMLElement | null {
  const main = findMainComposer(a);
  if (main) return main;
  // Fallback: the focused editable element, then the site's usual prompt boxes.
  const active = document.activeElement as HTMLElement | null;
  if (active && (active.isContentEditable || active instanceof HTMLTextAreaElement)) return active;
  for (const sel of a.fallbackComposerSelectors ?? []) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el && el.isConnected) return el;
  }
  return null;
}

export function findSendButton(a: SiteAdapter): HTMLButtonElement | null {
  if (!a.sendButtonSelectors.length) return null;
  for (const sel of a.sendButtonSelectors) {
    const el = document.querySelector<HTMLButtonElement>(sel);
    if (el && el.isConnected) return el;
  }
  return null;
}

export function getComposerText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value;
  // innerText keeps paragraph breaks the way the user sees them.
  return el.innerText.replace(/\n$/, '');
}

const TEXT_INPUT = /^(?:text|search|email|url|tel)$/i;

/**
 * The editable box an event happened in: a textarea, a text input, or the root of a contenteditable region.
 * Covers every place the user can type on the page (the main composer, "edit message" boxes, canvases…).
 */
export function editableFrom(start: EventTarget | null): HTMLElement | null {
  let el = start instanceof Element ? start : start instanceof Node ? start.parentElement : null;
  while (el) {
    if (el instanceof HTMLTextAreaElement) return el;
    if (el instanceof HTMLInputElement) return TEXT_INPUT.test(el.type) ? el : null;
    if (el instanceof HTMLElement && el.isContentEditable) {
      let root: HTMLElement = el;
      while (root.parentElement?.isContentEditable) root = root.parentElement;
      return root;
    }
    el = el.parentElement;
  }
  return null;
}
