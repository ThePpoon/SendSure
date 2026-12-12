import { detectLocal } from '../pipeline/detect';
import { findComposer, findSendButton, getComposerText } from '../sites/adapter';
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

  add('เว็บที่รองรับ', true, site.name);
  add('SendSure เปิดอยู่', c.currentSettings.active, c.currentSettings.active ? undefined : 'เปิดสวิตช์ใน popup ก่อน');
  const found = detectLocal(SAMPLE).length;
  add('ตัวตรวจภาษาไทยทำงาน', found >= 3, `${found} รายการจากข้อความตัวอย่าง`);
  const m = c.modelStatus;
  add('โมเดล AI', m.state === 'ready', m.state === 'ready' ? modelLabel(m) : `${modelLabel(m)} (กฎไทยทำงานแทนไปก่อน)`);

  const composer = findComposer(site);
  if (!composer) {
    add('หาช่องพิมพ์เจอ', false, `ไม่ตรงกับ selector: ${site.composerSelectors.join(' , ')}`);
    return out;
  }
  add('หาช่องพิมพ์เจอ', true, describe(composer));
  if (!c.currentSettings.active) return out;
  if (getComposerText(composer).trim()) {
    add('ทดสอบการทำงาน', false, 'ช่องพิมพ์มีข้อความอยู่ — ลบออกก่อน แล้วกดทดสอบใหม่ (จะไม่แตะข้อความของคุณ)');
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
        add('วางข้อความ → ถามก่อนเข้าเว็บ', asked && held, asked ? (held ? `ถาม ${ui.get().review!.spans.length} รายการ` : 'ค่าจริงเข้าเว็บไปก่อนถาม') : 'ไม่ถาม');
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
      add('วางข้อความ → แทนที่ก่อนเว็บเห็น', replaced && !leaked, replaced ? (leaked ? 'ยังเหลือค่าจริงบางส่วน' : after.slice(0, 70)) : 'ข้อความไม่ถูกแทนที่');
      await waitFor(() => !c.isGating, 2000);
      clear(composer);
      await sleep(150);
    } else {
      add('วางข้อความ → แทนที่ก่อนเว็บเห็น', true, 'ข้าม: ปิดการตรวจตอนวางไว้');
    }

    // 2) The editor accepts our writes (needed to rewrite the message before sending)
    composer.focus();
    document.execCommand('insertText', false, SAMPLE);
    const wrote = await waitFor(() => getComposerText(composer).includes('0142'), 1500);
    add('เขียนลงช่องพิมพ์ได้', wrote, wrote ? undefined : `editor (${describe(composer)}) ไม่รับ insertText`);
    if (!wrote) return out;

    if (site.kind === 'social') {
      add('หาปุ่มส่งเจอ', true, 'โซเชียล: ตรวจปุ่ม Post/Send/Comment ที่อยู่ข้างช่องที่พิมพ์');
    } else {
      const button = findSendButton(site);
      add('หาปุ่มส่งเจอ', !!button, button ? undefined : 'ไม่เจอ — Enter ยังใช้ได้ แต่การคลิกปุ่มส่งจะไม่ถูกดัก');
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
    add('ดักปุ่ม Enter ก่อนเว็บส่ง', !leakedEnter, leakedEnter ? 'SendSure ไม่ได้ดัก (ตัวกันของการทดสอบบล็อกไว้แล้ว ไม่มีอะไรถูกส่ง)' : undefined);

    // 4) Review panel opens with the findings
    if (!leakedEnter) {
      const t0 = Date.now();
      const shown = await waitFor(() => !!ui.get().review, 6000);
      const review = ui.get().review;
      add('หน้ารีวิวขึ้น', shown, shown ? `${review!.spans.length} รายการ ใน ${Date.now() - t0} ms` : 'ไม่ขึ้นภายใน 6 วินาที');
      if (review) review.resolve({ action: 'cancel' });
      await waitFor(() => !c.isGating, 3000);
    }
  } finally {
    clear(composer);
    await sleep(150);
    await c.restoreMap(savedMap);
    c.selfTestActive = false;
  }
  add('ล้างช่องพิมพ์หลังทดสอบ', getComposerText(composer).trim() === '');
  return out;
}
