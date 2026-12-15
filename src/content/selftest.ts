import { detectLocal } from '../pipeline/detect';
import { tr } from '../i18n';
import { findComposer, getComposerText } from '../sites/adapter';
import { findSendButtonNear, waitForSendButton } from '../sites/send';
import { ui } from '../ui/store';
import { modelLabel, type Controller } from './controller';

/**
 * In-page self-test, started from the popup on the user's own (logged-in, human) browser — where automation
 * would be blocked by the site's bot checks. It checks the parts that break when a site changes its DOM:
 * composer, editor writes, paste replacement, Enter interception, review panel, send button.
 *
 * Safety: fake data only; refuses to run if the composer holds the user's text; never sends (sendNow is
 * disabled and a second Enter guard blocks the key if ThaiGuard failed to catch it); clears the composer and
 * restores the placeholder map afterwards; writes no audit entries.
 */
export interface SelfTestResult {
  name: string;
  ok: boolean;
  detail?: string;
}

// Fabricated: checksum-valid random ID, 555 number, made-up name.
const SAMPLE = 'ทดสอบระบบ SendSure: นายสมชาย ใจดี เลขบัตร 1-1037-02071-81-1 โทร 081-555-0142';
const PLACEHOLDER = /\[(?:THAI_ID|PHONE|PERSON)_\d+\]/;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await sleep(50);
  }
  return cond();
}

function clear(el: HTMLElement) {
  el.focus();
  if (el instanceof HTMLTextAreaElement) {
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  document.dispatchEvent(new Event('selectionchange')); // Lexical takes the selection from this event
  // Lexical (Facebook, Instagram) deletes on a beforeinput event and ignores execCommand at times;
  // editors that don't handle it leave it unprevented, and get execCommand as before.
  const ev = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  if (!ev.defaultPrevented) document.execCommand('delete');
}

function describe(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (el.classList.contains('ProseMirror')) return 'ProseMirror';
  if (el.classList.contains('ql-editor')) return 'Quill';
  return el.isContentEditable ? 'contenteditable' : el.tagName.toLowerCase();
}

export async function runSelfTest(c: Controller): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];
  const add = (name: string, ok: boolean, detail?: string) => out.push({ name, ok, detail });
  const site = c.siteAdapter;

  add(tr('เว็บที่รองรับ', 'Supported site'), true, site.name);
  add(tr('SendSure เปิดอยู่', 'SendSure is on'), c.on, c.on ? undefined : tr('เปิดสวิตช์ใน popup ก่อน (หรือเลิกหยุดชั่วคราว)', 'Turn it on in the popup first (or end the pause)'));
  const found = detectLocal(SAMPLE).length;
  add(tr('ตัวตรวจภาษาไทยทำงาน', 'Thai detectors work'), found >= 3, tr(`${found} รายการจากข้อความตัวอย่าง`, `${found} item${found === 1 ? '' : 's'} from the sample text`));
  const m = c.modelStatus;
  add(tr('โมเดล AI', 'AI model'), m.state === 'ready', m.state === 'ready' ? modelLabel(m) : tr(`${modelLabel(m)} (กฎไทยทำงานแทนไปก่อน)`, `${modelLabel(m)} (the rules work meanwhile)`));

  const composer = findComposer(site);
  if (!composer) {
    add(tr('หาช่องพิมพ์เจอ', 'Message box found'), false, tr(`ไม่ตรงกับ selector: ${site.composerSelectors.join(' , ')}`, `No match for selector: ${site.composerSelectors.join(' , ')}`));
    return out;
  }
  add(tr('หาช่องพิมพ์เจอ', 'Message box found'), true, describe(composer));
  if (!c.on) return out;
  if (getComposerText(composer).trim()) {
    add(tr('ทดสอบการทำงาน', 'Working test'), false, tr('ช่องพิมพ์มีข้อความอยู่ — ลบออกก่อน แล้วกดทดสอบใหม่ (จะไม่แตะข้อความของคุณ)', 'The message box has text: clear it and test again (your text is never touched)'));
    return out;
  }

  const savedMap = c.snapshotMap();
  c.selfTestActive = true;
  try {
    // 1) Paste: personal data never enters the page without the user's say (asked, or replaced silently)
    const s = c.currentSettings;
    if (s.autoRedactPaste || s.askOnPaste) {
      composer.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', SAMPLE);
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      composer.dispatchEvent(ev);
      const held = ev.defaultPrevented && !getComposerText(composer).includes('0142');
      if (!s.autoRedactPaste) {
        const asked = await waitFor(() => !!ui.get().review, 4000);
        add(tr('วางข้อความ → ถามก่อนเข้าเว็บ', 'Paste → asks before the site gets it'), asked && held, asked ? (held ? tr(`ถาม ${ui.get().review!.spans.length} รายการ`, `asked about ${ui.get().review!.spans.length} item${ui.get().review!.spans.length === 1 ? '' : 's'}`) : tr('ค่าจริงเข้าเว็บไปก่อนถาม', 'the real values reached the site before the question')) : tr('ไม่ถาม', 'did not ask'));
        const r = ui.get().review;
        if (r) r.resolve({ action: 'redact', selected: r.spans.map(() => true), send: true });
      }
      // AI sites put placeholders in; social sites mask digits partially (and leave names, which they don't flag).
      const done = site.kind === 'social' ? /x{3}/ : PLACEHOLDER;
      const replaced = await waitFor(() => done.test(getComposerText(composer)), 4000);
      const after = getComposerText(composer);
      // Social masks keep the last 4 digits (xxx-xxx-0142): there, a leak is the full original value.
      const leaked =
        site.kind === 'social'
          ? after.includes('081-555-0142') || after.includes('1-1037-02071-81-1')
          : after.includes('0142') || after.includes('สมชาย') || after.includes('1037');
      add(tr('วางข้อความ → แทนที่ก่อนเว็บเห็น', 'Paste → replaced before the site sees it'), replaced && !leaked, replaced ? (leaked ? tr('ยังเหลือค่าจริงบางส่วน', 'some real values remain') : after.slice(0, 70)) : tr('ข้อความไม่ถูกแทนที่', 'the text was not replaced'));
      await waitFor(() => !c.isGating, 2000);
      clear(composer);
      await sleep(150);
    } else {
      add(tr('วางข้อความ → แทนที่ก่อนเว็บเห็น', 'Paste → replaced before the site sees it'), true, tr('ข้าม: ปิดการตรวจตอนวางไว้', 'Skipped: checking on paste is off'));
    }

    // 2) The editor accepts our writes (needed to rewrite the message before sending)
    composer.focus();
    document.execCommand('insertText', false, SAMPLE);
    const wrote = await waitFor(() => getComposerText(composer).includes('0142'), 1500);
    add(tr('เขียนลงช่องพิมพ์ได้', 'Can write into the message box'), wrote, wrote ? undefined : tr(`editor (${describe(composer)}) ไม่รับ insertText`, `the editor (${describe(composer)}) does not accept insertText`));
    if (!wrote) return out;

    if (site.kind === 'social') {
      add(tr('หาปุ่มส่งเจอ', 'Send button found'), true, tr('โซเชียล: ตรวจปุ่ม Post/Send/Comment ที่อยู่ข้างช่องที่พิมพ์', 'Social: checks the Post/Send/Comment button next to the box'));
    } else {
      // Many sites show a microphone while the box is empty and build the send button once there is text (and rebuild it
      // on every keystroke): the text is already in the box, so wait for the button to appear.
      const button = await waitForSendButton(site, composer, 4000);
      add(tr('หาปุ่มส่งเจอ', 'Send button found'), !!button, button ? undefined : tr('ไม่เจอ — Enter ยังใช้ได้ แต่การคลิกปุ่มส่งจะไม่ถูกดัก', 'Not found: Enter still works, but clicks on the send button are not caught'));
    }

    // 3) Enter is caught before the site. The guard runs only if ThaiGuard let the key through, and then blocks it.
    let leakedEnter = false;
    const guard = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      leakedEnter = true;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', guard, true);
    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    window.removeEventListener('keydown', guard, true);
    add(tr('ดักปุ่ม Enter ก่อนเว็บส่ง', 'Catches Enter before the site sends'), !leakedEnter, leakedEnter ? tr('SendSure ไม่ได้ดัก (ตัวกันของการทดสอบบล็อกไว้แล้ว ไม่มีอะไรถูกส่ง)', 'SendSure did not catch it (the test’s own guard blocked it, so nothing was sent)') : undefined);

    // 4) Review panel opens with the findings
    if (!leakedEnter) {
      const t0 = Date.now();
      const shown = await waitFor(() => !!ui.get().review, 6000);
      const review = ui.get().review;
      add(tr('หน้ารีวิวขึ้น', 'Review window appears'), shown, shown ? tr(`${review!.spans.length} รายการ ใน ${Date.now() - t0} ms`, `${review!.spans.length} item${review!.spans.length === 1 ? '' : 's'} in ${Date.now() - t0} ms`) : tr('ไม่ขึ้นภายใน 6 วินาที', 'did not appear within 6 seconds'));
      if (review) review.resolve({ action: 'cancel' });
      await waitFor(() => !c.isGating, 3000);
    }

    // 5) A click on the send button is caught too: the same text is still in the box. Synthetic events stand in for the mouse (the
    // self-test counts them as the user's); a guard behind SendSure blocks anything that gets past it, so nothing is ever sent.
    if (site.kind !== 'social') {
      if (!getComposerText(composer).includes('0142')) {
        composer.focus();
        document.execCommand('insertText', false, SAMPLE);
      }
      const button = await waitForSendButton(site, composer, 4000);
      if (!button) {
        add(tr('ดักการคลิกปุ่มส่ง', 'Catches a click on the send button'), false, tr('ไม่มีปุ่มส่งให้ทดสอบ — Enter ยังใช้ได้', 'There was no send button to test. Enter still works'));
      } else {
        const passed: string[] = [];
        const guard = (e: Event) => {
          passed.push(e.type);
          e.preventDefault();
          e.stopImmediatePropagation();
        };
        const types = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const;
        for (const t of types) window.addEventListener(t, guard, true);
        const target = findSendButtonNear(site, composer) ?? button; // it may have been rebuilt since
        for (const t of types) {
          const init = { bubbles: true, cancelable: true, composed: true, button: 0 };
          target.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, { ...init, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(t, init));
        }
        for (const t of types) window.removeEventListener(t, guard, true);
        const shown = passed.length === 0 && (await waitFor(() => !!ui.get().review, 6000));
        add(tr('ดักการคลิกปุ่มส่งก่อนเว็บส่ง', 'Catches a click on the send button before the site sends'), passed.length === 0 && shown, passed.length ? tr(`SendSure ไม่ได้ดัก (${passed.join(', ')}) ตัวกันของการทดสอบบล็อกไว้แล้ว ไม่มีอะไรถูกส่ง`, `SendSure did not catch ${passed.join(', ')} (the test’s own guard blocked it, so nothing was sent)`) : shown ? undefined : tr('คลิกแล้วแต่หน้ารีวิวไม่ขึ้น', 'The click was caught but no review window appeared'));
        const r = ui.get().review;
        if (r) r.resolve({ action: 'cancel' });
        await waitFor(() => !c.isGating, 3000);
      }
    }
  } finally {
    clear(composer);
    await sleep(150);
    await c.restoreMap(savedMap);
    c.selfTestActive = false;
  }
  add(tr('ล้างช่องพิมพ์หลังทดสอบ', 'Message box cleared after the test'), getComposerText(composer).trim() === '');
  return out;
}
