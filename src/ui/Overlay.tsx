import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { isLocked, labelOf } from '../core/types';
import { Logo } from './Logo';
import { tr } from '../i18n';
import { loadSettings, saveSettings } from '../storage/settings';
import { minutesLeft, resumePatch, setSiteOffPatch } from '../storage/pause';
import { useLang } from './useLang';
import { canvasMeasure, fromBase64, rectsFor } from '../files/pdf';
import { padBox, type ManualBox } from '../files/redactPlan';
import { requestPdfRender, requestPdfSnap, type PdfRenderResponse } from '../messaging/protocol';
import { ui, type UiState, type FileDecision, type FileFinding, type FileReviewRequest, type ReviewRequest, type ReviewDecision } from './store';

/** Design: canvas "ThaiGuard UI — minimal" (monochrome, tight type, black preview). */


/**
 * Window title bar in the macOS style: red closes (same as cancel), green fills the screen, yellow is
 * shown greyed out as macOS does for an action that doesn't apply (a pending question can't be minimised).
 */
function TitleBar({ onClose, max, onZoom, right }: { onClose: () => void; max: boolean; onZoom: () => void; right?: ReactNode }) {
  return (
    <div className="tg-top tg-mac">
      <div className="tg-lights">
        <button className="tg-light tg-close" onClick={onClose} aria-label={tr('ปิดหน้าต่าง', 'Close window')} title={tr('ปิด', 'Close')}>
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3 3l4 4M7 3L3 7" />
          </svg>
        </button>
        <span className="tg-light tg-min" aria-hidden="true" title={tr('ใช้ไม่ได้ขณะรอคำตอบ', 'Not available while waiting for an answer')} />
        <button className="tg-light tg-zoom" onClick={onZoom} aria-label={max ? tr('ย่อกลับ', 'Restore size') : tr('ขยายเต็มจอ', 'Full screen')} aria-pressed={max} title={max ? tr('ย่อกลับ', 'Restore size') : tr('ขยายเต็มจอ', 'Full screen')}>
          <svg viewBox="0 0 10 10" aria-hidden="true">
            {max ? <path d="M6 1v3h3M4 9V6H1" /> : <path d="M2.5 6.5v-4h4M7.5 3.5v4h-4" />}
          </svg>
        </button>
      </div>
      <div className="tg-wintitle">
        <Logo size={15} />
        SendSure
      </div>
      <div className="tg-top-right">{right}</div>
    </div>
  );
}

function Alert() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.4v.1" />
    </svg>
  );
}

export function Overlay() {
  useLang(); // the review windows re-render when the interface language changes
  const state = useSyncExternalStore(ui.subscribe, ui.get);
  return (
    <div className="tg-root">
      {state.review && <ReviewPanel req={state.review} modelLabel={state.modelLabel} onDone={state.review.resolve} />}
      {!state.review && state.fileReview && <FileReviewPanel req={state.fileReview} onDone={state.fileReview.resolve} />}
      <div className="tg-toasts">
        {state.toasts.map((t) => (
          <div key={t.id} role="status" className={`tg-toast tg-${t.tone}`}>
            {t.tone === 'warn' ? <Alert /> : <Logo size={18} light />}
            <div className="tg-toast-body">
              <div className="tg-toast-title">{t.message}</div>
              {t.detail && <div className="tg-toast-detail">{t.detail}</div>}
              {t.action && (
                <button className="tg-toast-action" onClick={() => { t.action!.run(); ui.dismiss(t.id); }}>
                  {t.action.label}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {state.peek && !state.review && <Peek peek={state.peek} />}
      {state.paused && <PausedBar paused={state.paused} />}
      {!state.review && !state.fileReview && (state.scanning || state.pending > 0) && (
        <div className={`tg-pill${state.scanning ? ' tg-scanning' : ''}`} role="status">
          <span className="tg-dot" />
          {state.scanning ? tr('กำลังตรวจก่อนส่ง…', 'Checking before sending…') : tr(`พบข้อมูลส่วนตัว ${state.pending} รายการ · จะถามก่อนส่ง`, `${state.pending} item${state.pending === 1 ? '' : 's'} of personal data found · will ask before sending`)}
        </div>
      )}
    </div>
  );
}

/** Always visible while protection is off on this page, with a way back on. */
function PausedBar({ paused }: { paused: NonNullable<UiState['paused']> }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const text =
    paused.why === 'timed'
      ? tr(`SendSure หยุดชั่วคราว · เหลือ ${minutesLeft(paused.until ?? now, now)} นาที`, `SendSure paused · ${minutesLeft(paused.until ?? now, now)} min left`)
      : paused.why === 'site'
        ? tr('SendSure ปิดบนเว็บนี้', 'SendSure is off on this site')
        : tr('SendSure ปิดอยู่', 'SendSure is off');
  const resume = async () => {
    const s = await loadSettings();
    await saveSettings(paused.why === 'site' ? setSiteOffPatch(s, paused.site, false) : resumePatch());
  };
  return (
    <div className="tg-paused" role="status">
      <span className="tg-pause-icon" aria-hidden="true">II</span>
      {text}
      <button onClick={() => void resume()}>{paused.why === 'timed' ? tr('เปิดต่อ', 'Resume') : tr('เปิด', 'Turn on')}</button>
    </div>
  );
}

function ReviewPanel({
  req,
  modelLabel,
  onDone,
}: {
  req: ReviewRequest;
  modelLabel: string;
  onDone: (d: ReviewDecision) => void;
}) {
  const [selected, setSelected] = useState<boolean[]>(() => req.spans.map(() => true));
  const [max, setMax] = useState(false);
  const hasSecret = req.spans.some(isLocked);
  const count = selected.filter(Boolean).length;
  const total = req.spans.length;
  const allOn = count === total;
  const confirm = () => onDone({ action: 'redact', selected, send: true });
  const paste = req.trigger === 'paste';
  const social = req.mode === 'social';
  // Social sites: values are partially masked (aliases hold the masked text), not replaced by placeholders.
  const shown = (i: number) => (social ? req.aliases[i]! : (req.shown?.[i] ?? `[${req.aliases[i]}]`));
  const primaryLabel =
    total === 0
      ? tr('ส่งข้อความนี้', 'Send this message')
      : social
        ? count > 0
          ? paste ? tr(`ปิดบางส่วน ${count} รายการแล้ววาง`, `Mask ${count} and paste`) : tr(`ปิดบางส่วน ${count} รายการแล้วส่ง`, `Mask ${count} and send`)
          : paste ? tr('วางโดยไม่ปิด', 'Paste without masking') : tr('ส่งโดยไม่ปิด', 'Send without masking')
      : paste
        ? count > 0 ? tr(`แทนที่ ${count} รายการแล้ววาง`, `Replace ${count} and paste`) : tr('วางโดยไม่แทนที่', 'Paste without replacing')
        : count > 0 ? tr(`ยืนยัน แทนที่ ${count} รายการและส่ง`, `Confirm: replace ${count} and send`) : tr('ส่งโดยไม่แทนที่', 'Send without replacing');
  // Secrets stay selected: they can never be sent as they are.
  const setAll = (on: boolean) => setSelected(req.spans.map((s) => on || isLocked(s)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone({ action: 'cancel' });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDone]);

  const preview = useMemo(() => {
    const parts: Array<{ text: string; alias?: boolean }> = [];
    let cursor = 0;
    req.spans.forEach((s, i) => {
      if (!selected[i]) return;
      parts.push({ text: req.text.slice(cursor, s.start) });
      parts.push({ text: shown(i), alias: true });
      cursor = s.end;
    });
    parts.push({ text: req.text.slice(cursor) });
    return parts;
  }, [req, selected]);

  const toggle = (i: number) =>
    setSelected((prev) => prev.map((v, j) => (j === i ? (isLocked(req.spans[i]!) ? true : !v) : v)));

  return (
    <div className="tg-backdrop">
      <div className={`tg-panel${max ? ' tg-max' : ''}`} role="dialog" aria-modal="true" aria-label="SendSure review">
        <TitleBar
          onClose={() => onDone({ action: 'cancel' })}
          max={max}
          onZoom={() => setMax((v) => !v)}
          right={
            modelLabel && (
              <div className="tg-model">
                <span className="tg-dot" />
                {modelLabel}
              </div>
            )
          }
        />

        <div className="tg-head">
          <h1 className="tg-title">{total > 0 ? (social ? tr(`พบข้อมูลที่ไม่ควรโพสต์ ${total} รายการ`, `${total} item${total === 1 ? '' : 's'} you probably shouldn’t post`) : tr(`พบข้อมูลส่วนตัว ${total} รายการ`, `${total} item${total === 1 ? '' : 's'} of personal data found`)) : tr('AI ตรวจไม่ทัน', 'The AI check did not finish')}</h1>
          <p className="tg-sub">
            {total === 0
              ? tr('กฎภาษาไทยไม่พบข้อมูลส่วนตัว แต่โมเดล AI ยังตรวจไม่เสร็จ (เช่น ชื่อภาษาอังกฤษ) ตรวจข้อความเองก่อนส่ง', 'The rules found no personal data, but the AI model did not finish (it catches things like English names). Check the text yourself before sending')
              : social
                ? tr('ข้อความนี้คนอื่นจะเห็น รายการที่เลือกจะถูกปิดบางส่วนก่อนส่ง รายการที่ไม่เลือกจะส่งตามจริง และจะไม่ถามซ้ำในหน้านี้', 'People will read this. Selected items are partly masked before sending; unselected ones are sent as they are and not asked about again on this page')
              : paste
                ? tr('เลือกรายการที่จะแทนด้วยรหัสก่อนวาง เว็บจะไม่เห็นค่าจริงของรายการที่เลือก และจะไม่ถามซ้ำตอนส่ง', 'Choose what to replace with placeholders before pasting. The site will not see the real value of selected items, and you will not be asked again on send')
                : tr('เลือกรายการที่จะแทนด้วยรหัสก่อนส่ง รายการที่ไม่เลือกจะส่งตามจริง และจะไม่ถามซ้ำในแชทนี้', 'Choose what to replace with placeholders before sending. Unselected items are sent as they are and not asked about again in this chat')}
          </p>
          {req.mlNote && <p className="tg-note">{req.mlNote}</p>}
        </div>

        {total > 0 && (
        <label className="tg-all">
          <input className="tg-chk" type="checkbox" checked={allOn} onChange={(e) => setAll(e.target.checked)} />
          {tr('เลือกทั้งหมด', 'Select all')}
          <span className="tg-all-count">
            {count}/{total}
          </span>
        </label>
        )}

        <ul className="tg-list">
          {req.spans.map((s, i) => {
            const id = `tg-row-${i}`;
            return (
              <li key={i} className={`tg-row${selected[i] ? '' : ' tg-off'}`}>
                <input
                  id={id}
                  className="tg-chk"
                  type="checkbox"
                  checked={selected[i]}
                  disabled={isLocked(s)}
                  onChange={() => toggle(i)}
                />
                <label htmlFor={id} className="tg-type">
                  {labelOf(s)}
                </label>
                <span className="tg-orig">{req.text.slice(s.start, s.end)}</span>
                <code className="tg-alias">{shown(i)}</code>
                <span className="tg-src" title={s.detector}>
                  {s.source === 'ml' ? 'AI' : s.detector.startsWith('custom:') ? tr('องค์กร', 'Org') : s.source === 'thai' ? tr('ไทย', 'Thai') : tr('กฎ', 'Rule')}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="tg-preview-wrap">
          <div className="tg-label">{paste ? tr('สิ่งที่จะวางลงช่องพิมพ์', 'What will be pasted') : social ? tr('สิ่งที่คนอื่นจะเห็น', 'What others will see') : tr('สิ่งที่ AI จะได้รับ', 'What the AI will receive')}</div>
          <div className="tg-preview">
            {preview.map((p, i) => (p.alias ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
          </div>
        </div>

        {hasSecret && (
          <div className="tg-warn">
            <Alert />
            {req.spans.some((s) => s.type === 'SECRET') ? tr('มีรหัสลับหรือ API key ส่งค่าจริงไม่ได้', 'Contains a secret or API key. The real value cannot be sent') : tr('มีข้อมูลที่องค์กรห้ามส่ง ส่งค่าจริงไม่ได้', 'Contains data your organisation blocks. The real value cannot be sent')}
          </div>
        )}

        <div className="tg-actions">
          <button className="tg-btn tg-text" onClick={() => onDone({ action: 'cancel' })}>
            {paste ? tr('ไม่วาง', 'Don’t paste') : tr('ยกเลิก', 'Cancel')}
          </button>
          <div className="tg-grow" />
          <button className="tg-btn tg-primary" autoFocus onClick={confirm}>
            {primaryLabel}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/** One distinct value found in a file: all its occurrences share one placeholder and one checkbox. */
interface FileGroup {
  alias: string;
  label: string;
  value: string;
  spans: number[];
  locked: boolean;
  page?: number;
  /** Word / Excel: where the first one is ("Sheet1!B3", "paragraph 4"). */
  place?: string;
  before: string;
  after: string;
}

const PREVIEW_CHARS = 8000;
const flat = (t: string) => t.replace(/\s+/g, ' ');

function groupsOf(f: FileFinding): FileGroup[] {
  const byAlias = new Map<string, FileGroup>();
  f.spans.forEach((sp, k) => {
    const alias = f.aliases[k]!;
    const g = byAlias.get(alias);
    if (g) {
      g.spans.push(k);
      g.locked ||= isLocked(sp);
      return;
    }
    const page = f.pageStarts ? f.pageStarts.filter((p) => p <= sp.start).length : undefined;
    const before = flat(f.text.slice(Math.max(0, sp.start - 40), sp.start));
    const after = flat(f.text.slice(sp.end, sp.end + 40));
    byAlias.set(alias, {
      alias,
      label: labelOf(sp),
      value: f.text.slice(sp.start, sp.end),
      spans: [k],
      locked: isLocked(sp),
      page,
      place: f.office?.places[k] || undefined,
      before: (sp.start > 40 ? '…' : '') + before.trimStart(),
      after: after.trimEnd() + (sp.end + 40 < f.text.length ? '…' : ''),
    });
  });
  return [...byAlias.values()];
}

/**
 * Attachments held back before the site gets them: every distinct value found, where it is (page and the
 * text around it), a tick to replace it or not, and the text that would be pasted instead of the file.
 */
function FileReviewPanel({ req, onDone }: { req: FileReviewRequest; onDone: (d: FileDecision) => void }) {
  const groups = useMemo(() => req.files.map(groupsOf), [req]);
  const [on, setOn] = useState<boolean[][]>(() => groups.map((gs) => gs.map(() => true)));
  const [showText, setShowText] = useState(false);
  const [max, setMax] = useState(false);
  /** Boxes the user drew on PDF pages, per file. */
  const [manual, setManual] = useState<ManualBox[][]>(() => req.files.map(() => []));
  const drawn = manual.reduce((n, m) => n + m.length, 0);
  // Which file's pages are shown, and which finding is highlighted (clicked in the list or on the page).
  const [view, setView] = useState(() => req.files.findIndex((f) => (f.pdf || f.office || f.ocr) && f.spans.length));
  const [focus, setFocus] = useState<{ fi: number; gi: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const flagged = req.files.filter((f) => f.spans.length > 0);
  const viewer = view >= 0 ? req.files[view] : undefined;
  const pick = (fi: number, gi: number, fromPage = false) => {
    if (req.files[fi]?.pdf || req.files[fi]?.office || req.files[fi]?.ocr) setView(fi);
    setFocus({ fi, gi });
    if (fromPage) listRef.current?.querySelector(`[data-g="${fi}-${gi}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const allFlagged = flagged.length === req.files.length;
  const locked = groups.some((gs) => gs.some((g) => g.locked));
  const distinct = groups.reduce((n, gs) => n + gs.length, 0);
  const chosen = on.reduce((n, row) => n + row.filter(Boolean).length, 0);
  const allOn = chosen === distinct;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone({ action: 'drop' });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDone]);

  const toggle = (fi: number, gi: number) =>
    setOn((prev) => prev.map((row, a) => (a !== fi ? row : row.map((v, b) => (b === gi ? groups[fi]![gi]!.locked || !v : v)))));
  const setAll = (v: boolean) => setOn(groups.map((gs) => gs.map((g) => v || g.locked)));

  /** Per file, per span: replace it? (from the per-value ticks) */
  const selected = () =>
    req.files.map((f, fi) => {
      const sel = f.spans.map(() => true);
      groups[fi]!.forEach((g, gi) => g.spans.forEach((k) => (sel[k] = on[fi]![gi]!)));
      return sel;
    });

  // What would be pasted: each flagged file's text with the ticked values as placeholders.
  const pasted = useMemo(() => {
    const parts: Array<{ text: string; alias?: boolean }> = [];
    let budget = PREVIEW_CHARS;
    req.files.forEach((f, fi) => {
      if (!f.spans.length || budget <= 0) return;
      const tick = new Map<number, boolean>();
      groups[fi]!.forEach((g, gi) => g.spans.forEach((k) => tick.set(k, on[fi]![gi]!)));
      parts.push({ text: `${parts.length ? '\n\n' : ''}[${tr('ไฟล์', 'file')} ${f.name}]\n` });
      let cursor = 0;
      f.spans.forEach((sp, k) => {
        if (!tick.get(k) || budget <= 0) return;
        const chunk = f.text.slice(cursor, sp.start).slice(0, budget);
        parts.push({ text: chunk });
        budget -= chunk.length;
        if (budget <= 0) return;
        parts.push({ text: `[${f.aliases[k]}]`, alias: true });
        cursor = sp.end;
      });
      if (budget > 0) {
        const rest = f.text.slice(cursor).slice(0, budget);
        parts.push({ text: rest });
        budget -= rest.length;
      }
    });
    const total = req.files.reduce((n, f) => n + (f.spans.length ? f.text.length : 0), 0);
    if (total > PREVIEW_CHARS) parts.push({ text: tr(`\n… (แสดง ${PREVIEW_CHARS.toLocaleString()} จาก ${total.toLocaleString()} ตัวอักษร)`, `\n… (showing ${PREVIEW_CHARS.toLocaleString()} of ${total.toLocaleString()} characters)`) });
    return parts;
  }, [req, groups, on]);

  return (
    <div className="tg-backdrop">
      <div className={`tg-panel tg-files${viewer ? ' tg-wide' : ''}${max ? ' tg-max' : ''}`} role="dialog" aria-modal="true" aria-label="SendSure file review">
        <TitleBar
          onClose={() => onDone({ action: 'drop' })}
          max={max}
          onZoom={() => setMax((v) => !v)}
          right={<div className="tg-model">{tr('ตรวจในเครื่อง · เว็บยังไม่ได้รับไฟล์', 'Checked on this device · the site has not received the file')}</div>}
        />
        <div className="tg-head">
          <h1 className="tg-title">{tr(`พบข้อมูลส่วนตัวในไฟล์แนบ ${distinct} รายการ`, `${distinct} item${distinct === 1 ? '' : 's'} of personal data found in the attachment`)}</h1>
          <p className="tg-sub">
            {tr('SendSure กักไฟล์ไว้ก่อน เว็บจะได้รับไฟล์ก็ต่อเมื่อคุณเลือก "ปิดข้อมูลแล้วแนบ" จะแนบไฟล์ชนิดเดิม ที่รายการที่เลือกถูกลบออกจริงและแทนด้วยรหัส (ไม่ใช่แค่วาดแถบทับ)', 'SendSure holds the file back. The site only receives it if you choose "Hide and attach", which attaches a file of the same type with the selected items really removed and replaced by placeholders (not just covered by a bar).')}
          </p>
        </div>

        {distinct > 1 && (
          <label className="tg-all">
            <input className="tg-chk" type="checkbox" checked={allOn} onChange={(e) => setAll(e.target.checked)} />
            {tr('เลือกทั้งหมด', 'Select all')}
            <span className="tg-all-count">
              {chosen}/{distinct}
            </span>
          </label>
        )}

        <div className={`tg-fbody${viewer ? ' tg-split' : ''}`}>
        <div className="tg-col" ref={listRef}>
        <div className="tg-file-scroll">
          {req.files.map((f, fi) => (
            <section key={fi} className="tg-file">
              <div className="tg-file-head">
                <span className="tg-file-name">{f.name}</span>
                <span className="tg-file-meta">
                  {f.kind === 'unread'
                    ? tr('ตรวจไม่ได้', 'could not be checked')
                    : f.spans.length
                      ? tr(`${groups[fi]!.length} รายการ · ${f.spans.length} ตำแหน่ง`, `${groups[fi]!.length} item${groups[fi]!.length === 1 ? '' : 's'} · ${f.spans.length} place${f.spans.length === 1 ? '' : 's'}`)
                      : tr('ไม่พบข้อมูลส่วนตัว', 'no personal data found')}
                  {f.kind === 'pdf' && f.pages ? tr(` · PDF ${f.pages} หน้า`, ` · PDF, ${f.pages} page${f.pages === 1 ? '' : 's'}`) : ''}
                  {f.office ? (f.office.format === 'docx' ? ' · Word' : ' · Excel') : ''}
                  {f.ocr ? tr(' · รูปภาพ (อ่านด้วย OCR)', ' · picture (read with OCR)') : ''}
                </span>
              </div>
              {f.note && <div className="tg-file-sum">{f.note}</div>}
              {f.office && f.office.warnings.length > 0 && (
                <div className="tg-file-sum">
                  {tr('ส่วนที่ไม่ได้ตรวจ: ', 'Not checked: ')}
                  {f.office.warnings.map((w) => officeWarning(w)).join(tr(' · ', ' · '))}
                </div>
              )}
              {groups[fi]!.length > 0 && (
                <ul className="tg-list tg-flist">
                  {groups[fi]!.map((g, gi) => {
                    const id = `tg-f-${fi}-${gi}`;
                    return (
                      <li
                        key={g.alias}
                        data-g={`${fi}-${gi}`}
                        className={`tg-frow${on[fi]![gi] ? '' : ' tg-off'}${focus?.fi === fi && focus.gi === gi ? ' tg-focus' : ''}`}
                        onClick={() => pick(fi, gi)}
                      >
                        <input id={id} className="tg-chk" type="checkbox" checked={on[fi]![gi]} disabled={g.locked} onChange={() => toggle(fi, gi)} />
                        <label htmlFor={id} className="tg-type">
                          {g.label}
                        </label>
                        <div className="tg-fval">
                          <span className="tg-orig">{g.value}</span>
                          <span className="tg-ctx">
                            {g.before}
                            <mark>{flat(g.value)}</mark>
                            {g.after}
                          </span>
                        </div>
                        <div className="tg-fside">
                          <code className="tg-alias">[{g.alias}]</code>
                          <span className="tg-src">
                            {[g.page ? tr(`หน้า ${g.page}`, `page ${g.page}`) : '', g.place ? placeText(g.place) : '', g.spans.length > 1 ? `×${g.spans.length}` : ''].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>

        {(
          <div className="tg-preview-wrap">
            <button className="tg-fold" onClick={() => setShowText((v) => !v)} aria-expanded={showText}>
              {showText ? '▾' : '▸'} {tr('ข้อความที่ AI จะอ่านได้', 'The text the AI will be able to read')}
            </button>
            {showText && (
              <div className="tg-preview tg-fpreview">
                {pasted.map((p, i) => (p.alias ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
              </div>
            )}
          </div>
        )}

        {locked && (
          <div className="tg-warn">
            <Alert />
            {tr('มีรหัสลับหรือข้อมูลที่องค์กรห้ามส่ง แนบไฟล์ตามเดิมไม่ได้', 'Contains a secret or data your organisation blocks. The file cannot be attached as it is')}
          </div>
        )}
        </div>
        {viewer?.ocr && (
          <div className="tg-col tg-col-pdf">
            <OcrPreview key={view} f={viewer} groups={groups[view]!} on={on[view]!} focus={focus?.fi === view ? focus.gi : null} onPick={(gi) => pick(view, gi, true)} />
          </div>
        )}
        {viewer?.office && (
          <div className="tg-col tg-col-pdf">
            <OfficePreview key={view} f={viewer} groups={groups[view]!} on={on[view]!} focus={focus?.fi === view ? focus.gi : null} onPick={(gi) => pick(view, gi, true)} />
          </div>
        )}
        {viewer?.pdf && (
          <div className="tg-col tg-col-pdf">
            <PdfPreview
              key={view}
              f={viewer}
              groups={groups[view]!}
              on={on[view]!}
              focus={focus?.fi === view ? focus.gi : null}
              onPick={(gi) => pick(view, gi, true)}
              manual={manual[view] ?? []}
              onManual={(boxes) => setManual((m) => m.map((x, i) => (i === view ? boxes : x)))}
            />
          </div>
        )}
        </div>
        <div className="tg-actions">
          <div className="tg-minor">
            <button className="tg-btn tg-text" onClick={() => onDone({ action: 'attach' })} disabled={locked}>
              {tr('แนบตามเดิม', 'Attach as it is')}
            </button>
            {req.canPaste && (
              <button className="tg-btn tg-text" onClick={() => onDone({ action: 'text', selected: selected() })}>
                {tr('วางเป็นข้อความแทน', 'Paste as text instead')}
              </button>
            )}
          </div>
          <div className="tg-grow" />
          <button className="tg-btn tg-ghost" onClick={() => onDone({ action: 'drop' })}>
            {allFlagged ? tr('ไม่แนบไฟล์', 'Don’t attach') : tr('ไม่แนบไฟล์ที่มีข้อมูล', 'Don’t attach files with data')}
          </button>
          {(
            <button className="tg-btn tg-primary" autoFocus onClick={() => onDone({ action: 'file', selected: selected(), manual })} disabled={chosen + drawn === 0}>
              {tr(`ปิด ${chosen + drawn} รายการแล้วแนบไฟล์`, `Hide ${chosen + drawn} and attach`)}
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const officeWarning = (w: 'images' | 'charts' | 'embedded' | 'macros' | 'links' | 'comments'): string =>
  ({
    images: tr('รูปภาพ', 'pictures'),
    charts: tr('แผนภูมิ', 'charts'),
    embedded: tr('วัตถุฝัง', 'embedded objects'),
    macros: tr('มาโคร', 'macros'),
    links: tr('ปลายทางของลิงก์', 'link targets'),
    comments: tr('ความคิดเห็น', 'comments'),
  })[w];

/** "paragraph 4" / "header" / "Sheet1!B3" in the interface language. */
const placeText = (p: string): string => {
  const para = /^paragraph (\d+)$/.exec(p);
  if (para) return tr(`ย่อหน้า ${para[1]}`, p);
  return ({ header: tr('หัวกระดาษ', 'header'), footer: tr('ท้ายกระดาษ', 'footer'), footnote: tr('เชิงอรรถ', 'footnote'), endnote: tr('ท้ายเรื่อง', 'endnote'), comment: tr('ความคิดเห็น', 'comment'), 'unused text': tr('ข้อความที่ไม่แสดงในตาราง', 'text no cell shows') } as Record<string, string>)[p] ?? p;
};

/**
 * A picture read by OCR, with a box over every finding: solid black with its placeholder where the value will be
 * burned out, dashed where it will be sent as it is. Drawn on a canvas inside our closed shadow root, so the page's
 * scripts never see the picture or the boxes.
 */
function OcrPreview({ f, groups, on, focus, onPick }: { f: FileFinding; groups: FileGroup[]; on: boolean[]; focus: number | null; onPick: (gi: number) => void }) {
  const ocr = f.ocr!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const focusBox = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pg, setPg] = useState(0);
  const pages = ocr.size.length;
  const [w, h] = ocr.size[pg] ?? [1, 1];
  // Selecting a finding that is on another page turns to that page.
  useEffect(() => {
    if (focus === null) return;
    const k = groups[focus]?.spans[0];
    const p = k === undefined ? undefined : ocr.page[k];
    if (p !== undefined && p !== pg) setPg(p);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    setState('loading');
    void ocr.bitmap(pg).then((bmp) => {
      if (!alive) return;
      const c = canvas.current;
      if (!bmp || !c) return setState('error');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      setState('ready');
    });
    return () => void (alive = false);
  }, [ocr, pg]);
  useEffect(() => void focusBox.current?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }), [focus]);
  const groupOf = useMemo(() => {
    const m = new Map<number, number>();
    groups.forEach((g, gi) => g.spans.forEach((k) => m.set(k, gi)));
    return m;
  }, [groups]);
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="tg-pdf">
      <div className="tg-pdf-bar">
        <span className="tg-pdf-name">{f.name}</span>
        <div className="tg-grow" />
        {pages > 1 && (
          <>
            <button className="tg-pg" onClick={() => setPg((p) => Math.max(0, p - 1))} disabled={pg === 0} aria-label={tr('หน้าก่อน', 'Previous page')}>
              ‹
            </button>
            <span className="tg-pdf-num tg-pdf-pages">
              {tr('หน้า', 'Page')} {pg + 1} / {pages}
            </span>
            <button className="tg-pg" onClick={() => setPg((p) => Math.min(pages - 1, p + 1))} disabled={pg === pages - 1} aria-label={tr('หน้าถัดไป', 'Next page')}>
              ›
            </button>
          </>
        )}
        <span className="tg-pdf-num">OCR</span>
      </div>
      <div className="tg-pdf-stage">
        <div className="tg-pdf-page" style={{ aspectRatio: `${w} / ${h}` }}>
          <canvas ref={canvas} className="tg-pdf-canvas" />
          {state === 'loading' && <div className="tg-pdf-msg">{tr('กำลังแสดงรูป…', 'Drawing the picture…')}</div>}
          {state === 'error' && <div className="tg-pdf-msg">{tr('แสดงรูปไม่ได้ แต่รายการใช้ได้ตามปกติ', 'Can’t draw the picture, but the list works as usual')}</div>}
          {f.spans.flatMap((_, k) => {
            if (ocr.page[k] !== pg) return [];
            const gi = groupOf.get(k)!;
            const g = groups[gi]!;
            return (ocr.boxes[k] ?? []).map((b, j) => (
              <div
                key={`${k}-${j}`}
                ref={focus === gi && j === 0 ? focusBox : undefined}
                className={`tg-box${on[gi] ? ' tg-box-on' : ''}${focus === gi ? ' tg-box-focus' : ''}`}
                style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) }}
                title={`${g.label}: ${on[gi] ? tr(`แทนด้วย [${g.alias}]`, `replaced by [${g.alias}]`) : tr('ส่งตามจริง', 'sent as it is')}`}
                onClick={() => onPick(gi)}
              >
                {on[gi] && <span>[{g.alias}]</span>}
              </div>
            ));
          })}
        </div>
      </div>
      <div className="tg-pdf-legend">
        <span className="tg-key tg-key-on" /> {tr('แทนด้วยรหัส (AI ไม่เห็นค่าจริง)', 'replaced by a placeholder (the AI never sees the real value)')}
        <span className="tg-key" /> {tr('ส่งตามจริง', 'sent as it is')}
        <span className="tg-grow" />
        <span>{tr('OCR อ่านผิดได้: ดูรูปก่อนส่ง', 'OCR can misread: check the picture')}</span>
      </div>
    </div>
  );
}

const OFFICE_VIEW_CHARS = 150_000;

/**
 * Word / Excel preview: the text of the document as it will be read, with a chip over every finding: solid black with
 * its placeholder where the value will be replaced, outlined where it will be sent as it is. Clicking a chip selects the
 * item in the list, and the item in the list scrolls here. (A page-by-page picture like the PDF one would need a Word
 * or Excel renderer; the text is what is checked, so the text is what is shown.)
 */
function OfficePreview({ f, groups, on, focus, onPick }: { f: FileFinding; groups: FileGroup[]; on: boolean[]; focus: number | null; onPick: (gi: number) => void }) {
  const groupOf = useMemo(() => {
    const m = new Map<number, number>();
    groups.forEach((g, gi) => g.spans.forEach((k) => m.set(k, gi)));
    return m;
  }, [groups]);
  const focusRef = useRef<HTMLElement | null>(null);
  useEffect(() => void focusRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), [focus]);
  const nodes: ReactNode[] = [];
  let cursor = 0;
  const limit = Math.min(f.text.length, OFFICE_VIEW_CHARS);
  f.spans.forEach((sp, k) => {
    if (sp.start >= limit) return;
    nodes.push(f.text.slice(cursor, sp.start));
    const gi = groupOf.get(k)!;
    const isOn = on[gi];
    const isFocus = focus === gi;
    nodes.push(
      <mark
        key={k}
        ref={isFocus ? focusRef : undefined}
        className={`tg-ochip${isOn ? ' on' : ''}${isFocus ? ' focus' : ''}`}
        title={f.office?.places[k] ? placeText(f.office.places[k]!) : undefined}
        onClick={() => onPick(gi)}
      >
        {isOn ? `[${f.aliases[k]}]` : f.text.slice(sp.start, sp.end)}
      </mark>,
    );
    cursor = sp.end;
  });
  nodes.push(f.text.slice(cursor, limit));
  return (
    <div className="tg-office">
      <div className="tg-pdf-bar">
        <span className="tg-pdf-name">{f.name}</span>
        <div className="tg-grow" />
        <span className="tg-pdf-num">{f.office?.format === 'docx' ? 'Word' : 'Excel'}</span>
      </div>
      <pre className="tg-otext" tabIndex={0}>{nodes}</pre>
      {f.text.length > limit && <div className="tg-hint">{tr(`แสดง ${limit.toLocaleString()} จาก ${f.text.length.toLocaleString()} ตัวอักษร`, `Showing ${limit.toLocaleString()} of ${f.text.length.toLocaleString()} characters`)}</div>}
      <div className="tg-pdf-legend">
        <span className="tg-key tg-key-on" /> {tr('แทนด้วยรหัส (AI ไม่เห็นค่าจริง)', 'replaced by a placeholder (the AI never sees the real value)')}
        <span className="tg-key" /> {tr('ส่งตามจริง', 'sent as it is')}
      </div>
    </div>
  );
}

const ZOOMS = [1, 1.5, 2, 3];
/** Page images kept per open PDF (compressed, ~100–400 KB each). */
const PAGE_CACHE = 30;

/**
 * A page of the PDF as it looks, with a box over every finding: solid black with its placeholder where the
 * value will be replaced, dashed where it will be sent as is. Rendered by pdf.js in the offscreen page and
 * drawn on a canvas inside our closed shadow root, so the page's scripts never see it.
 *
 * Sharp: rendered for the size actually shown × screen density × 1.5. Smooth: pages are cached, the next
 * page and the pages with findings are fetched ahead, and the old page stays up until the new one is ready.
 */
function PdfPreview({
  f,
  groups,
  on,
  focus,
  onPick,
  manual,
  onManual,
}: {
  f: FileFinding;
  groups: FileGroup[];
  on: boolean[];
  focus: number | null;
  onPick: (gi: number) => void;
  manual: ManualBox[];
  onManual: (boxes: ManualBox[]) => void;
}) {
  const pdf = f.pdf!;
  const boxes = useMemo(
    () => {
      const measure = canvasMeasure();
      return groups.map((g) => g.spans.flatMap((k) => rectsFor(pdf.items, f.spans[k]!.start, f.spans[k]!.end, f.text, measure)));
    },
    [groups, pdf, f],
  );
  const pagesWith = useMemo(() => [...new Set(boxes.flat().map((r) => r.p))].sort((a, b) => a - b), [boxes]);
  const last = pdf.sizes.length - 1;
  const [page, setPage] = useState(() => pagesWith[0] ?? 0);
  /** The page whose image is on the canvas (boxes follow it, so they never sit on the wrong page). */
  const [shown, setShown] = useState<number | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [why, setWhy] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [stageW, setStageW] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const focusBox = useRef<HTMLDivElement>(null);
  const images = useRef(new Map<string, Promise<Blob>>());

  // Width the page is shown at, in CSS pixels (bucketed so small resizes don't re-render).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStageW(Math.max(200, Math.round((el.clientWidth - 28) / 50) * 50)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pixels = Math.min(3600, Math.round((stageW * zoom * Math.max(1, window.devicePixelRatio || 1) * 1.5) / 100) * 100);

  const image = (p: number, w: number): Promise<Blob> => {
    const key = `${p}@${w}`;
    const cache = images.current;
    let hit = cache.get(key);
    if (!hit) {
      hit = Promise.race([
        requestPdfRender(pdf.docId, p, w),
        new Promise<PdfRenderResponse>((res) => setTimeout(() => res({ ok: false, error: 'timeout' }), 20_000)),
      ]).then((r) => {
        if (!r?.ok) throw new Error(r?.error ?? 'error');
        return new Blob([fromBase64(r.data)], { type: r.mime || 'image/webp' });
      });
      hit.catch(() => cache.delete(key)); // failed renders are retried next time
      cache.set(key, hit);
      while (cache.size > PAGE_CACHE) cache.delete(cache.keys().next().value!);
    }
    return hit;
  };

  useEffect(() => {
    if (!stageW) return;
    let alive = true;
    setState('loading');
    setWhy('');
    image(page, pixels)
      .then(async (blob) => {
        const bmp = await createImageBitmap(blob);
        const c = canvas.current;
        if (!alive || !c) return bmp.close();
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext('2d', { alpha: false })!.drawImage(bmp, 0, 0);
        bmp.close();
        setShown(page);
        setState('ok');
        // Fetch ahead, one at a time: the next and previous pages, then every page with findings.
        for (const q of [page + 1, page - 1, ...pagesWith]) {
          if (!alive) break;
          if (q >= 0 && q <= last && q !== page) await image(q, pixels).catch(() => {});
        }
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const m = String((e as Error)?.message ?? e);
        setWhy(m === 'closed' ? tr('ไฟล์ถูกปิดไปแล้ว ลองแนบใหม่', 'The file was closed. Try attaching again') : m === 'timeout' ? tr('ใช้เวลานานเกินไป', 'It took too long') : `pdf.js: ${m.slice(0, 80)}`);
        setState('error');
      });
    return () => {
      alive = false;
    };
  }, [pdf.docId, page, pixels, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (focus === null) return;
    const first = boxes[focus]?.[0];
    if (first) setPage(first.p);
  }, [focus, boxes]);

  useEffect(() => {
    focusBox.current?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }, [focus, shown]);

  // ← / → turn pages (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.composedPath()[0];
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') setPage((p) => Math.min(last, p + 1));
      else if (e.key === 'ArrowLeft') setPage((p) => Math.max(0, p - 1));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [last]);

  const at = shown ?? page;
  const [pw, ph] = pdf.sizes[at] ?? [595, 842];
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  // Boxes as they will be burned in: padded and grown to whole words on the rendered page (snap.ts), asked
  // of the offscreen document per page. Until they arrive, the padded estimate.
  const onPage = useMemo(() => groups.flatMap((g, gi) => boxes[gi]!.filter((r) => r.p === at).map((r, j) => ({ gi, j, r }))), [groups, boxes, at]);
  const [snapped, setSnapped] = useState<Record<number, Array<{ x: number; y: number; w: number; h: number }>>>({});
  useEffect(() => {
    if (snapped[at] || !onPage.length) return;
    let alive = true;
    void requestPdfSnap(pdf.docId, at, onPage.map((o) => o.r))
      .then((r) => alive && r.ok && setSnapped((m) => ({ ...m, [at]: r.boxes })))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [at, onPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // "ปิดเพิ่มเอง": drag a box over anything the detectors missed.
  const [drawing, setDrawing] = useState(false);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const pageEl = useRef<HTMLDivElement>(null);
  const toPage = (e: { clientX: number; clientY: number }) => {
    const b = pageEl.current!.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * pw, y: ((e.clientY - b.top) / b.height) * ph };
  };
  const down = (e: React.PointerEvent) => {
    if (!drawing || e.button !== 0) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toPage(e);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toPage(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const up = () => {
    if (!drag) return;
    const box = { p: at, x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };
    setDrag(null);
    if (box.w > 4 && box.h > 3) onManual([...manual, box]);
  };
  const zi = ZOOMS.indexOf(zoom);

  return (
    <div className="tg-pdf">
      <div className="tg-pdf-bar">
        <span className="tg-pdf-name">{f.name}</span>
        <div className="tg-grow" />
        <button className="tg-pg" onClick={() => setZoom(ZOOMS[Math.max(0, zi - 1)]!)} disabled={zi <= 0} aria-label={tr('ย่อ', 'Zoom out')}>
          −
        </button>
        <span className="tg-pdf-num tg-pdf-zoom">{Math.round(zoom * 100)}%</span>
        <button className="tg-pg" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)]!)} disabled={zi >= ZOOMS.length - 1} aria-label={tr('ขยาย', 'Zoom in')}>
          +
        </button>
        <span className="tg-pdf-sep" />
        <button className={`tg-draw${drawing ? ' on' : ''}`} onClick={() => setDrawing((v) => !v)} aria-pressed={drawing}>
          {drawing ? tr('เสร็จ', 'Done') : tr('+ ปิดเพิ่มเอง', '+ Hide more')}
        </button>
        <span className="tg-pdf-sep" />
        <button className="tg-pg" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} aria-label={tr('หน้าก่อน', 'Previous page')}>
          ‹
        </button>
        <span className="tg-pdf-num tg-pdf-pages">
          {tr('หน้า', 'Page')} {page + 1} / {pdf.sizes.length}
        </span>
        <button className="tg-pg" onClick={() => setPage((p) => Math.min(last, p + 1))} disabled={page === last} aria-label={tr('หน้าถัดไป', 'Next page')}>
          ›
        </button>
      </div>
      {pagesWith.length > 1 && (
        <div className="tg-pdf-jump">
          {tr('หน้าที่พบข้อมูล', 'Pages with data')}
          {pagesWith.slice(0, 24).map((p) => (
            <button key={p} className={p === page ? 'on' : ''} onClick={() => setPage(p)}>
              {p + 1}
            </button>
          ))}
        </div>
      )}
      <div className="tg-pdf-stage" ref={stage}>
        <div
          ref={pageEl}
          className={`tg-pdf-page${drawing ? ' tg-drawing' : ''}`}
          style={{ aspectRatio: `${pw} / ${ph}`, width: `${zoom * 100}%` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        >
          <canvas ref={canvas} className="tg-pdf-canvas" />
          {shown === null && state === 'loading' && <div className="tg-pdf-msg">{tr('กำลังแสดงหน้า…', 'Drawing the page…')}</div>}
          {state === 'error' && (
            <div className="tg-pdf-msg">
              <div>
                {tr(`แสดงภาพหน้า ${page + 1} ไม่ได้`, `Can’t draw page ${page + 1}`)}{why ? ` (${why})` : ''}
                <br />
                {tr('ตำแหน่งที่พบยังแสดงอยู่ และรายการใช้ได้ตามปกติ', 'The places found are still marked and the list works as usual')}
                <br />
                <button className="tg-pg-retry" onClick={() => setAttempt((n) => n + 1)}>
                  {tr('ลองอีกครั้ง', 'Try again')}
                </button>
              </div>
            </div>
          )}
          {state !== 'error' &&
            onPage.map(({ gi, j, r }, k) => {
              const g = groups[gi]!;
              const b = snapped[at]?.[k] ?? padBox(r);
              return (
                <div
                  key={`${gi}-${j}`}
                  ref={gi === focus && j === 0 ? focusBox : undefined}
                  className={`tg-box${on[gi] ? ' tg-box-on' : ''}${gi === focus ? ' tg-box-focus' : ''}`}
                  style={{ left: pct(b.x, pw), top: pct(b.y, ph), width: pct(b.w, pw), height: pct(b.h, ph) }}
                  title={`${g.label}: ${on[gi] ? tr(`แทนด้วย [${g.alias}]`, `replaced by [${g.alias}]`) : tr('ส่งตามจริง', 'sent as it is')}`}
                  onClick={() => !drawing && onPick(gi)}
                >
                  {on[gi] && <span>{g.alias}</span>}
                </div>
              );
            })}
          {manual
            .map((m, i) => ({ m, i }))
            .filter(({ m }) => m.p === at)
            .map(({ m, i }) => (
              <div key={`m${i}`} className="tg-box tg-box-on tg-box-manual" style={{ left: pct(m.x, pw), top: pct(m.y, ph), width: pct(m.w, pw), height: pct(m.h, ph) }} title={tr('ปิดเอง', 'Hidden by you')}>
                <button
                  className="tg-box-x"
                  aria-label={tr('เอากรอบนี้ออก', 'Remove this box')}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onManual(manual.filter((_, k) => k !== i));
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          {drag && (
            <div
              className="tg-box tg-box-drag"
              style={{
                left: pct(Math.min(drag.x0, drag.x1), pw),
                top: pct(Math.min(drag.y0, drag.y1), ph),
                width: pct(Math.abs(drag.x1 - drag.x0), pw),
                height: pct(Math.abs(drag.y1 - drag.y0), ph),
              }}
            />
          )}
        </div>
        {shown !== null && shown !== page && state === 'loading' && <div className="tg-pdf-loading">{tr('กำลังโหลดหน้า', 'Loading page')} {page + 1}…</div>}
      </div>
      <div className="tg-pdf-legend">
        <span className="tg-key tg-key-on" /> {tr('แทนด้วยรหัส (AI ไม่เห็นค่าจริง)', 'replaced by a placeholder (the AI never sees the real value)')}
        <span className="tg-key" /> {tr('ส่งตามจริง', 'sent as it is')}
        <span className="tg-grow" />
        {drawing && <span className="tg-draw-hint">{tr('ลากบนหน้าเพื่อปิดส่วนที่ระบบไม่เจอ', 'Drag on the page to hide what was missed')}</span>}
        <span>{tr('← → เปลี่ยนหน้า', '← → change page')}</span>
      </div>
    </div>
  );
}

/** The real value behind a placeholder, shown only here (closed shadow root), never written into the page. */
function Peek({ peek }: { peek: NonNullable<ReturnType<typeof ui.get>['peek']> }) {
  const [copied, setCopied] = useState(false);
  const x = Math.min(peek.x, window.innerWidth - 280);
  return (
    <div
      className="tg-peek"
      role="tooltip"
      style={{ left: Math.max(8, x), top: peek.y + 6 }}
      onMouseEnter={() => ui.set({ peekHold: true })}
      onMouseLeave={() => ui.set({ peekHold: false, peek: null })}
    >
      <code className="tg-peek-alias">[{peek.alias}]</code>
      <span className="tg-peek-value">{peek.value}</span>
      <button
        className="tg-peek-copy"
        onClick={() => {
          void navigator.clipboard.writeText(peek.value).then(() => setCopied(true));
        }}
      >
        {copied ? tr('คัดลอกแล้ว', 'Copied') : tr('คัดลอก', 'Copy')}
      </button>
    </div>
  );
}
