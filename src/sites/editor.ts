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
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

export function writeComposer(el: HTMLElement, text: string, mode: 'replace' | 'insert'): boolean {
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

  if (mode === 'replace' && squash(getComposerText(el)) !== squash(text)) {
    // Last resort for editors that ignored both paths.
    selectAll(el);
    document.execCommand('insertText', false, text);
  }
  return mode !== 'replace' || squash(getComposerText(el)) === squash(text);
}
