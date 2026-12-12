import { getComposerText } from './adapter';

/**
 * Writing into rich editors (ProseMirror on ChatGPT/Claude, Quill on Gemini) must go through events the
 * editor understands, otherwise its internal state and the DOM drift apart and the old text gets sent.
 * We dispatch a synthetic paste (editors handle it natively) and fall back to execCommand('insertText').
 */
let syntheticPaste = false;

/** True while ThaiGuard itself is pasting, so the paste interceptor lets it through. */
export const isSyntheticPaste = () => syntheticPaste;

function selectAll(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  // Lexical (Facebook, Instagram) reads the selection on "selectionchange", which the browser fires later:
  // tell it now, or the paste below lands at the old caret instead of replacing everything.
  document.dispatchEvent(new Event('selectionchange'));
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

export async function writeComposer(el: HTMLElement, text: string, mode: 'replace' | 'insert'): Promise<boolean> {
  el.focus();

  if (el instanceof HTMLTextAreaElement) {
    const start = mode === 'replace' ? 0 : el.selectionStart;
    const end = mode === 'replace' ? el.value.length : el.selectionEnd;
    el.setRangeText(text, start, end, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  if (mode === 'replace') selectAll(el);
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  syntheticPaste = true;
  let handled = false;
  try {
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    handled = ev.defaultPrevented; // editors call preventDefault when they consume a paste
  } finally {
    syntheticPaste = false;
  }
  if (!handled) document.execCommand('insertText', false, text);

  if (mode === 'replace') {
    const done = () => squash(getComposerText(el)) === squash(text);
    // Some editors (Lexical: Facebook, Instagram) apply a paste a moment later: wait for it before
    // deciding it was ignored, or the fallback below writes the text a second time.
    for (let i = 0; i < 8 && !done(); i++) await new Promise((r) => setTimeout(r, 16));
    if (!done()) {
      // Last resort for editors that ignored both paths.
      selectAll(el);
      document.execCommand('insertText', false, text);
      for (let i = 0; i < 8 && !done(); i++) await new Promise((r) => setTimeout(r, 16));
    }
    return done();
  }
  return true;
}
