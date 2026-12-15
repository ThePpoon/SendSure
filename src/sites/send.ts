import type { SiteAdapter } from './adapter';

/**
 * Which button sends the message in the main prompt box, and how to find it when the site's own selectors no longer match.
 *
 * Real sites make this hard: the "send" button may not exist while the box is empty (a microphone is shown instead), it is
 * often a new element on every keystroke, its label is in the user's language ("ส่งพรอมต์", not "Send prompt"), it may carry no
 * label at all (an icon inside a <button type="submit">), and some sites act on pointerdown or on the form's submit event rather
 * than on click. So the decision is made AT THE TIME of the event, from the element that was hit, never from a list built earlier.
 */

/** Words that make a button look like "send" in the main prompt box. Thai and English; deliberately not "save/post/share/comment". */
const SEND_WORDS = /send|submit|ask|ส่ง|ถาม|ยืนยัน|ค้นหา|search/i;

/** Words that make a button look like a submit button on any box (edit forms, social comment boxes). */
export const SUBMIT_WORDS = /send|submit|save|update|post|share|comment|reply|publish|ส่ง|บันทึก|ตกลง|อัปเดต|โพสต์|แชร์|แสดงความคิดเห็น|ตอบกลับ|เผยแพร่/i;

/** Does this label say "send" (Thai or English)? Pure, so the rule is testable without a page. */
export const looksLikeSend = (label: string): boolean => SEND_WORDS.test(label);

const labelOf = (b: Element) => `${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('data-testid') ?? ''} ${b.getAttribute('title') ?? ''} ${b.textContent ?? ''}`;

export function isSubmitLike(b: HTMLElement): boolean {
  return (b as HTMLButtonElement).type === 'submit' || SUBMIT_WORDS.test(labelOf(b));
}

/** The button sits within a few levels of the box (same edit form), not anywhere on the page. */
export function isNear(button: Element, editor: Element, levels = 6): boolean {
  // In the same dialog (a Facebook post composer: the Post button sits in the dialog's footer).
  const dialog = editor.closest('[role="dialog"]');
  if (dialog && dialog.contains(button)) return true;
  let a: Element | null = editor;
  for (let i = 0; i < levels && a; i++) {
    a = a.parentElement;
    if (a?.contains(button)) return true;
  }
  return false;
}

/**
 * Is this the button that sends the message in `editor`, the main prompt box? True for the adapter's own selectors, and, when
 * they miss, for a submit button inside the box's form or a button near it whose label says "send" in either language.
 * Buttons like attach, voice and model pickers do not match: they have no such label and are not type="submit".
 */
export function isSendButton(a: SiteAdapter, button: Element, editor: HTMLElement | null): boolean {
  if (a.sendButtonSelectors.length && button.matches(a.sendButtonSelectors.join(','))) return true;
  if (!editor || !(button instanceof HTMLElement)) return false;
  if ((button as HTMLButtonElement).type === 'submit' && editor.closest('form')?.contains(button)) return true;
  return looksLikeSend(labelOf(button)) && isNear(button, editor, 8);
}

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** The send button right now: by selector, else the most likely button near the box. Null when there is none (yet). */
export function findSendButtonNear(a: SiteAdapter, editor: HTMLElement | null): HTMLElement | null {
  for (const sel of a.sendButtonSelectors) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el?.isConnected) return el;
  }
  if (!editor) return null;
  let scope: Element | null = editor;
  for (let i = 0; i < 8 && scope; i++) {
    scope = scope.parentElement;
    if (!scope) break;
    const hit = [...scope.querySelectorAll<HTMLElement>('button, [role="button"], input[type="submit"]')].find((b) => isSendButton(a, b, editor) && visible(b) && !(b as HTMLButtonElement).disabled);
    if (hit) return hit;
  }
  return null;
}

/** Resolves with the send button as soon as one exists (a MutationObserver, not a poll), or null after `ms`. */
export function waitForSendButton(a: SiteAdapter, editor: HTMLElement | null, ms: number): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const now = findSendButtonNear(a, editor);
    if (now) return resolve(now);
    const done = (v: HTMLElement | null) => {
      obs.disconnect();
      clearTimeout(timer);
      resolve(v);
    };
    const obs = new MutationObserver(() => {
      const el = findSendButtonNear(a, editor);
      if (el) done(el);
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = setTimeout(() => done(null), ms);
  });
}

/**
 * Presses a button the way a hand does: pointer, mouse and click events, in order. A site that sends on pointerdown ignores a bare
 * click(), so re-sending with only a click would leave the message unsent. These events are synthetic (isTrusted false), so
 * SendSure's own capture handlers let them through.
 */
export function pressButton(b: HTMLElement): void {
  const r = b.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
    b.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, { ...init, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(t, init));
  }
}
