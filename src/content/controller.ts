import { digitsOnly } from '../core/normalize';
import { familyOf, isLocked, labelOf, type EntityType, type Span } from '../core/types';
import { readFileText, isImage, isReadable, MAX_IMAGE_SIZE, unreadReason, type FileText } from '../files/read';
import { boxesFor, locate } from '../ocr/layout';
import { burnBoxes } from '../ocr/burn';
import { setLang, tr } from '../i18n';
import { isProtecting, pauseState } from '../storage/pause';
import { applyChosen, leftovers, planRedaction, propagate, type ManualBox } from '../files/redactPlan';
import { OFFICE_MIME, readOffice, redactOffice } from '../files/office';
import { maskText, maskValue, SOCIAL_TYPES } from '../pipeline/mask';
import { canvasMeasure, fromBase64 } from '../files/pdf';
import { aliasFor, aliasKey, findAliases, placeholder, type AliasMap } from '../pipeline/alias';
import { combine, detectLocal, filterEnabled } from '../pipeline/detect';
import { redact, type Replacement } from '../pipeline/redact';
import { requestOcrPdfRedact, requestPdfRedact, requestPdfRender, sendToBackground, type MlScanResponse, type ModelStatus, type OcrBoxes } from '../messaging/protocol';
import { editableFrom, findComposer, findMainComposer, getComposerText, type SiteAdapter } from '../sites/adapter';
import { findSendButtonNear, isNear, isSendButton, isSubmitLike, pressButton } from '../sites/send';
import { isSyntheticPaste, writeComposer } from '../sites/editor';
import { loadAliasMap, loadKept, saveAliasMap, saveKept } from '../storage/aliasStore';
import { appendAudit } from '../storage/audit';
import { loadSettings, onSettingsChanged, type Settings } from '../storage/settings';
import { compileOrg, type CompiledOrg } from '../org/rules';
import { loadOrg, onOrgChanged } from '../org/store';
import { initPerfDebug, perf } from '../perf';
import { MlClient } from './mlClient';
import { ensureHighlightStyle, highlightStrings, markAt, markPlaceholders, type PlaceholderMark } from '../ui/highlight';
import { ui, type ReviewDecision } from '../ui/store';
import { runSelfTest, type SelfTestResult } from './selftest';

// Short on purpose: the user is waiting on Enter. Slower answers are treated as "AI could not check" (asked).
/** How long to watch for the sent message to appear in the thread, to verify what the site received. */
const VERIFY_MS = 10_000;
/** Words on a button that submits what was typed next to it ("Send" / "Save" under an edited message). */

const fromOurUi = (e: Event) => e.composedPath().some((n) => (n as Element).tagName === 'THAIGUARD-UI');

/** How a caught send continues once the user has decided. */
/** Where held attachments came from, to hand them back the same way. */
type FileOrigin =
  | { kind: 'input'; input: HTMLInputElement }
  | { kind: 'drop'; target: EventTarget | null; x: number; y: number }
  | { kind: 'paste'; target: EventTarget | null };

interface SendRoute {
  /** The site's main composer: re-sent with its own send button. */
  main: boolean;
  /** The button the user clicked, re-clicked for other boxes ("edit message" Send/Save). */
  button?: HTMLElement;
}

/**
 * Wires ThaiGuard into an AI chat page:
 *  - paste: if the pasted text holds personal data, ask once before it enters the page (or replace silently,
 *    if the user turned that on);
 *  - send (Enter / send button) in ANY box on the page: scanned (rules, plus AI for the main composer); if
 *    anything is found the user picks what to replace, the text is rewritten, and only then is it sent;
 *  - after a send: the message the site shows is checked for any value that should have been replaced;
 *  - replies: placeholders are marked, and the real value shows in ThaiGuard's closed layer on pointing.
 * Only trusted (real user) events are acted on, so page scripts cannot drive it, and our own re-send passes.
 */
export class Controller {
  private settings!: Settings;
  /** Organisation rules + allow-list, compiled once per change. */
  private org: CompiledOrg = compileOrg({ rules: [], allow: [] });
  private model: ModelStatus = { state: 'idle', progress: 0 };
  private map!: AliasMap;
  private mapKey = '';
  private gating = false;
  private typingTimer = 0;
  private revealTimer = 0;
  private lastUrl = location.href;
  /** The last box the user typed in, for submit buttons that sit next to it. */
  private lastEditable: HTMLElement | null = null;
  private marks: PlaceholderMark[] = [];
  private peekTimer = 0;
  /** While the self-test runs: no real send, no audit entries, and its synthetic events are accepted. */
  selfTestActive = false;

  /** The AI scan: pre-scans while typing, estimates the wait from the text length, cancels abandoned scans. */
  private ml = new MlClient({
    send: (m) => sendToBackground<MlScanResponse>(m),
    cancel: (scanId) => void sendToBackground({ type: 'ML_CANCEL', scanId }).catch(() => {}),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t as number),
    now: () => performance.now(),
  });

  constructor(private site: SiteAdapter) {}

  async start() {
    initPerfDebug();
    // Settings and organisation rules load together: every ms before the listeners exist is a window
    // in which a fast Enter would go out unchecked.
    const [settings, org] = await Promise.all([loadSettings(), loadOrg()]);
    this.settings = settings;
    setLang(settings.lang);
    this.refreshPaused();
    this.org = compileOrg(org);
    onSettingsChanged((s) => {
      this.settings = s;
      setLang(s.lang);
      this.refreshPaused();
      this.liveText = null; // switched off, or kinds of data changed: recount (or clear) the pill
      this.scheduleLiveCheck();
      this.scheduleReveal();
    });
    onOrgChanged(() =>
      void loadOrg().then((cfg) => {
        this.org = compileOrg(cfg);
        this.liveText = null;
        this.scheduleLiveCheck();
      }),
    );
    await this.syncConversation(true);
    ensureHighlightStyle();

    // Capture phase on window: we run before the site's own handlers.
    window.addEventListener('paste', (e) => this.onPaste(e), true);
    window.addEventListener('keydown', (e) => this.onKeydown(e), true);
    // The send button is caught at the moment of the press, whichever event the site acts on: pointer, mouse, touch or click.
    for (const type of PRESS_EVENTS) window.addEventListener(type, (e) => this.onPress(e), true);
    window.addEventListener('submit', (e) => this.onSubmit(e), true);
    document.addEventListener('input', (e) => this.onInput(e), true);
    document.addEventListener('focusin', (e) => {
      if (!e.isTrusted || fromOurUi(e)) return;
      const box = editableFrom(e.target);
      if (box) this.lastEditable = box;
    }, true);
    document.addEventListener('pointermove', (e) => this.onPointer(e), { passive: true, capture: true });
    // Attachments: held back before the site sees them (sites like ChatGPT upload on attach, not on send),
    // read, and released only as the user decides. Capture on window runs before every page handler.
    window.addEventListener('input', (e) => this.onFileInput(e), true);
    window.addEventListener('change', (e) => this.onFileInput(e), true);
    window.addEventListener('drop', (e) => this.onDrop(e), true);

    new MutationObserver(() => {
      this.scheduleReveal();
      this.scheduleLiveCheck(); // the site may have cleared or replaced the composer (e.g. right after sending)
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(() => void this.syncConversation(false), 1000);
    void this.pollModel();

    // "Keep" choices edited in the popup apply at once.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'session' && changes[`kept:${this.mapKey}`]) {
        void loadKept(this.mapKey).then((k) => {
          this.kept = k;
          this.liveText = null;
          this.scheduleLiveCheck();
        });
      }
    });

    // Self-test from the popup ("ทดสอบระบบบนหน้านี้"): checks this page with fake data, never sends.
    chrome.runtime.onMessage.addListener((msg: { type?: string }, _sender, sendResponse) => {
      if (msg?.type !== 'TG_SELFTEST') return false;
      void runSelfTest(this).then(sendResponse, (e: unknown) =>
        sendResponse([{ name: tr('การทดสอบ', 'Self-test'), ok: false, detail: String((e as Error)?.message ?? e) }] satisfies SelfTestResult[]),
      );
      return true;
    });
  }

  /** While a press is being handled (and a moment after), the rest of it is swallowed. */
  private pressUntil = 0;
  /** Our own re-send (a click on the send button, which may submit a form) is let through until then. */
  private passUntil = 0;
  private resumeTimer = 0;

  /** Shows (or clears) the "protection is paused" indicator, and schedules the end of a timed pause. */
  private refreshPaused() {
    clearTimeout(this.resumeTimer);
    const st = pauseState(this.settings, this.site.id, Date.now());
    ui.set({ paused: st.on ? null : { why: st.why, site: this.site.id, until: st.why === 'timed' ? st.until : undefined } });
    if (!st.on && st.why === 'timed' && st.until) {
      // When the pause ends, look again: the indicator goes away and the live count comes back.
      this.resumeTimer = window.setTimeout(() => {
        this.refreshPaused();
        this.liveText = null;
        this.scheduleLiveCheck();
        ui.toast({ tone: 'info', message: tr('SendSure กลับมาปกป้องแล้ว', 'SendSure is protecting again') }, 4000);
      }, Math.max(0, st.until - Date.now()) + 50);
    }
  }

  // ---------------------------------------------------------------- hooks for the self-test

  get siteAdapter() { return this.site; }
  get currentSettings() { return this.settings; }
  /** Protection is on for this page right now (master switch, timed pause and per-site switch all considered). */
  get on() { return isProtecting(this.settings, this.site.id, Date.now()); }
  get modelStatus() { return this.model; }
  get isGating() { return this.gating; }
  snapshotMap(): AliasMap { return structuredClone(this.map); }
  async restoreMap(m: AliasMap) {
    this.map = m;
    await this.persistMap();
  }

  private audit(entry: Parameters<typeof appendAudit>[0]) {
    if (!this.selfTestActive) return appendAudit(entry);
  }

  /** Real user input only (plus the self-test's own synthetic events). */
  private trusted(e: Event) {
    return e.isTrusted || this.selfTestActive;
  }

  // ---------------------------------------------------------------- conversation / alias map

  private keyFor(url: URL) {
    const id = this.site.conversationId(url);
    return id ? `${this.site.id}:${id}` : `${this.site.id}:new:${sessionId}`;
  }

  private async syncConversation(initial: boolean) {
    if (!initial && location.href === this.lastUrl) return;
    const prevKey = this.mapKey;
    const nextKey = this.keyFor(new URL(location.href));
    this.lastUrl = location.href;
    if (nextKey === prevKey) return;
    if (prevKey.includes(':new:') && !nextKey.includes(':new:')) {
      // A new chat just got its id: carry the placeholders and the user's "keep" choices over.
      if (this.map && Object.keys(this.map.byAlias).length) await saveAliasMap(nextKey, this.map);
      if (this.kept.size) await saveKept(nextKey, this.kept);
    }
    this.mapKey = nextKey;
    this.map = await loadAliasMap(nextKey);
    this.kept = await loadKept(nextKey);
    this.liveText = null; // another chat: recount from scratch
    this.scheduleLiveCheck();
    this.scheduleReveal();
  }

  private async persistMap() {
    await saveAliasMap(this.mapKey, this.map);
  }

  // ---------------------------------------------------------------- "ask once": values the user chose to keep

  /** Values the user decided to send as they are, in this conversation: never asked about again. */
  private kept = new Set<string>();

  private isKept(s: Span, text: string): boolean {
    return !isLocked(s) && this.kept.has(aliasKey(familyOf(s), text.slice(s.start, s.end)));
  }

  private async keep(spans: Span[], text: string) {
    let added = false;
    for (const s of spans) {
      if (isLocked(s)) continue; // secrets and blocked organisation data are never remembered as allowed
      this.kept.add(aliasKey(familyOf(s), text.slice(s.start, s.end)));
      added = true;
    }
    if (added && !this.selfTestActive) await saveKept(this.mapKey, this.kept);
  }

  // ---------------------------------------------------------------- detection

  private async pollModel() {
    try {
      this.model = await sendToBackground<ModelStatus>({ type: 'MODEL_STATUS' });
    } catch {
      /* extension reloaded */
    }
    ui.set({ modelLabel: modelLabel(this.model) });
    setTimeout(() => void this.pollModel(), this.model.state === 'ready' ? 15000 : 2000);
  }

  private async scanMl(text: string): Promise<{ spans: Span[]; note?: string; incomplete?: boolean }> {
    if (!this.settings.useMl) return { spans: [] };
    if (this.model.state !== 'ready') return { spans: [], note: tr(`โมเดล AI ยังไม่พร้อม (${modelLabel(this.model)}) — ใช้กฎภาษาไทยอย่างเดียว`, `The AI model is not ready (${modelLabel(this.model)}). Using the rules only`) };
    // A long text takes a while on-device: say so (the "checking…" pill) instead of looking frozen.
    const slow = this.ml.isSlow(text.length);
    if (slow) ui.set({ scanning: true });
    let res: MlScanResponse;
    try {
      res = await this.ml.scan(text, this.settings.mlThreshold);
    } finally {
      if (slow) ui.set({ scanning: false });
    }
    if (!res.ok) {
      const secs = Math.round(this.ml.timeoutMs(text.length) / 1000);
      const why = res.error === 'timeout' ? tr(`ตรวจไม่ทันใน ${secs} วินาที`, `did not finish in ${secs} seconds`) : tr('ตรวจไม่สำเร็จ', 'failed');
      return { spans: [], note: tr(`โมเดล AI ${why} — ผลด้านล่างมาจากกฎภาษาไทยอย่างเดียว`, `The AI model ${why}. The results below come from the rules only`), incomplete: true };
    }
    return { spans: res.spans };
  }

  /** Placeholders and kept values are never findings. */
  private notAsked(spans: Span[], text: string): Span[] {
    const placeholders = findAliases(text, this.map);
    return spans.filter((s) => !placeholders.some((p) => s.start < p.end && p.start < s.end) && !this.isKept(s, text));
  }

  /** Social sites (people read what is sent): only serious data, partially masked; see src/pipeline/mask.ts. */
  private get social() {
    return this.site.kind === 'social';
  }

  private scope(spans: Span[]): Span[] {
    return this.social ? spans.filter((s) => SOCIAL_TYPES.has(s.type)) : spans;
  }

  /** Placeholders (AI sites) or partial masks (social sites) for the chosen spans. */
  private replace(text: string, chosen: Span[]) {
    return this.social ? maskText(text, chosen) : redact(text, chosen, this.map, undefined, this.settings.replaceStyle);
  }

  /** Rules only, merged: instant, for decisions that must be made inside an event handler. */
  private localSpans(text: string): Span[] {
    return this.notAsked(this.scope(combine(detectLocal(text, { enabled: this.settings.enabled, org: this.org }))), text);
  }

  /** All layers (the AI model only on AI sites: on social sites the rules decide, instantly). */
  private async detectAll(text: string, withMlIn: boolean) {
    const withMl = withMlIn && !this.social;
    const tl = performance.now();
    const local = detectLocal(text, { enabled: this.settings.enabled, org: this.org });
    perf('content.rules', performance.now() - tl, { chars: text.length, spans: local.length });
    const ml = withMl ? await this.scanMl(text) : { spans: [] as Span[] };
    const spans = this.notAsked(this.scope(filterEnabled(combine(local, ml.spans, text, { org: this.org }), this.settings.enabled)), text);
    return { spans, note: ml.note, usedMl: ml.spans.length > 0 || (withMl && !ml.note), mlIncomplete: !!ml.incomplete };
  }

  private review(text: string, spans: Span[], trigger: 'send' | 'paste', note?: string, mlIncomplete = false): Promise<ReviewDecision> {
    // Preview the placeholders without committing them to the map yet.
    const preview: AliasMap = structuredClone(this.map);
    const aliases = this.social
      ? spans.map((s) => maskValue(s.type, text.slice(s.start, s.end)))
      : spans.map((s) => aliasFor(preview, s.type, text.slice(s.start, s.end), s.tag, this.settings.replaceStyle));
    const shown = this.social ? undefined : aliases.map((a) => placeholder(a, preview));
    return ui.review({ text, spans, aliases, shown, mlNote: note, trigger, mlIncomplete, mode: this.site.kind });
  }

  // ---------------------------------------------------------------- paste: ask before it enters the page

  private onPaste(e: ClipboardEvent) {
    if (this.resumingFiles || !this.on || isSyntheticPaste() || fromOurUi(e)) return;
    const pasted = [...(e.clipboardData?.files ?? [])];
    if (pasted.length && this.shouldHold(pasted)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      void this.holdFiles(pasted, { kind: 'paste', target: e.target });
      return;
    }
    if (!this.trusted(e)) return;
    const editor = editableFrom(e.target);
    if (!editor) return;
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    const mlReady = this.settings.useMl && this.model.state === 'ready';

    if (this.settings.autoRedactPaste) {
      // Opt-in: replace without asking.
      if (this.localSpans(text).length === 0 && !mlReady) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void this.redactPasteSilently(editor, text, mlReady);
      return;
    }
    if (!this.settings.askOnPaste || this.localSpans(text).length === 0) return; // AI findings are asked at send
    e.preventDefault();
    e.stopImmediatePropagation();
    void this.askPaste(editor, text, mlReady);
  }

  private async askPaste(editor: HTMLElement, text: string, withMl: boolean) {
    if (this.gating) return;
    this.gating = true;
    const caret = saveCaret(editor);
    try {
      const { spans, note, usedMl } = await this.detectAll(text, withMl);
      const insert = (t: string) => {
        restoreCaret(editor, caret);
        writeComposer(editor, t, 'insert');
      };
      if (spans.length === 0) return insert(text);
      const decision = await this.review(text, spans, 'paste', note);
      const base = { ts: Date.now(), site: this.site.id, trigger: 'paste' as const, counts: countTypes(spans), usedMl };
      if (decision.action === 'cancel') {
        void this.audit({ ...base, action: 'cancelled' });
        return; // nothing pasted
      }
      if (decision.action === 'original') {
        await this.keep(spans, text);
        void this.audit({ ...base, action: 'sent_original' });
        return insert(text);
      }
      const chosen = spans.filter((_, i) => decision.selected[i]);
      await this.keep(spans.filter((_, i) => !decision.selected[i]), text);
      const r = this.replace(text, chosen);
      await this.persistMap();
      void this.audit({ ...base, counts: countTypes(chosen), action: chosen.length ? 'redacted' : 'sent_original' });
      insert(r.text);
    } catch (err) {
      console.warn('[SendSure] paste check failed:', (err as Error)?.message ?? err); // no content
      ui.toast({ tone: 'warn', message: tr('SendSure ตรวจข้อความที่วางไม่สำเร็จ ยังไม่ได้วาง ลองวางอีกครั้ง', 'SendSure could not check the pasted text. Nothing was pasted. Try pasting again') }, 6000);
    } finally {
      this.gating = false;
    }
  }

  private async redactPasteSilently(editor: HTMLElement, text: string, withMl: boolean) {
    const { spans, usedMl } = await this.detectAll(text, withMl);
    if (spans.length === 0) return void (await writeComposer(editor, text, 'insert'));
    const r = this.replace(text, spans);
    await writeComposer(editor, r.text, 'insert');
    await this.persistMap();
    void this.audit({ ts: Date.now(), site: this.site.id, trigger: 'paste', action: 'redacted', counts: countTypes(spans), usedMl });
    ui.toast({ tone: 'success', message: tr(`แทนที่ข้อมูลส่วนตัว ${r.replacements.length} รายการก่อนวาง`, `Replaced ${r.replacements.length} item${r.replacements.length === 1 ? '' : 's'} of personal data before pasting`), detail: r.replacements.map((x) => x.alias).join(' · ') });
  }

  // ---------------------------------------------------------------- attachments: hold, read, ask, release

  /** True while we hand files back to the page ourselves: our own events must pass. */
  private resumingFiles = false;
  /** Files the user already decided about: a page re-dispatching its own events is not asked again. */
  private decidedFiles = new WeakSet<File>();

  /** Worth holding back: a file we can read. Pictures only if the user turned OCR on (and not on social sites, where photos are what the site is for). */
  private holdable(f: File): boolean {
    return isReadable(f) || (this.settings.useOcr && !this.social && isImage(f) && f.size <= MAX_IMAGE_SIZE);
  }

  private shouldHold(files: File[]): boolean {
    if (files.every((f) => this.decidedFiles.has(f))) return false;
    if (files.some((f) => this.holdable(f))) return true;
    // Photos and videos are what social sites are for: no "not checked" notice on every upload there.
    if (!this.social) this.noteUnread(files.map((f) => ({ name: f.name, kind: 'unread', reason: isImage(f) ? 'ocr_off' : 'type' })));
    files.forEach((f) => this.decidedFiles.add(f));
    return false;
  }

  /**
   * File pickers fire "input" then "change". Both are stopped before the page sees them; the files are
   * checked once, on "change". Synthetic events are held too: what matters is that no file reaches the
   * site unchecked, and the panel can only be answered by a real click in our closed shadow root.
   */
  private onFileInput(e: Event) {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.files?.length) return;
    if (this.resumingFiles || !this.on) return;
    const files = [...input.files];
    if (e.type === 'input') {
      if (files.some((f) => this.holdable(f)) && !files.every((f) => this.decidedFiles.has(f))) e.stopImmediatePropagation();
      return;
    }
    if (!this.shouldHold(files)) return;
    e.stopImmediatePropagation();
    void this.holdFiles(files, { kind: 'input', input });
  }

  private onDrop(e: DragEvent) {
    if (this.resumingFiles || !this.on || fromOurUi(e)) return;
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.length || !this.shouldHold(files)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void this.holdFiles(files, { kind: 'drop', target: e.target, x: e.clientX, y: e.clientY });
  }

  private async holdFiles(files: File[], origin: FileOrigin) {
    ui.set({ scanning: true });
    let checked: Array<{ file: File; read: FileText; spans: Span[] }>;
    try {
      checked = await Promise.all(
        files.map(async (file) => {
          const tf = performance.now();
          const read = await readFileText(file, { ocr: this.settings.useOcr });
          perf('files.read', performance.now() - tf, { bytes: file.size, chars: read.kind === 'unread' ? 0 : read.text.length, pdf: read.kind === 'pdf' ? 1 : 0 });
          return { file, read, spans: read.kind === 'unread' ? [] : this.localSpans(read.text) };
        }),
      );
    } finally {
      ui.set({ scanning: false });
    }
    files.forEach((f) => this.decidedFiles.add(f));
    // PDFs stay open in the offscreen page for the previews; close them once the user has decided.
    const closePdfs = () => {
      for (const c of checked) {
        const docId = c.read.kind === 'pdf' ? c.read.docId : c.read.kind === 'image' ? c.read.pdf?.docId : undefined;
        if (docId) void sendToBackground({ type: 'PDF_CLOSE', docId }).catch(() => {});
      }
    };
    const flagged = checked.filter((c) => c.spans.length > 0);
    const unread = checked.filter((c) => c.read.kind === 'unread');
    if (unread.length) this.noteUnread(unread.map((c) => c.read));
    if (!flagged.length) {
      closePdfs();
      this.noteOfficeLimits(checked.map((c) => c.read));
      return this.releaseFiles(origin, files);
    }

    // Where "paste as text" goes: the main prompt box, or the box the user last typed in.
    const composer =
      findMainComposer(this.site) ?? (this.lastEditable?.isConnected ? this.lastEditable : null) ?? findComposer(this.site);
    // Preview placeholders on a copy of the map, in the same order the real replacement will use.
    const preview: AliasMap = structuredClone(this.map);
    const decision = await ui.fileReview({
      canPaste: !!composer,
      files: checked.map(({ file, read, spans }) => {
        const text = read.kind === 'unread' ? '' : read.text;
        return {
          name: file.name,
          kind: read.kind,
          pages: read.kind === 'pdf' ? read.pages : read.kind === 'image' && read.pdf ? read.pages.length : undefined,
          pageStarts: read.kind === 'pdf' ? read.pageStarts : read.kind === 'image' && read.pdf ? read.pageStarts : undefined,
          text,
          spans,
          aliases: spans.map((sp) => aliasFor(preview, sp.type, text.slice(sp.start, sp.end), sp.tag)),
          note: read.kind === 'unread' ? unreadReason(read.reason) : undefined,
          pdf: read.kind === 'pdf' ? { docId: read.docId, sizes: read.sizes, items: read.items } : undefined,
          ocr: read.kind === 'image' ? this.ocrView(read, spans) : undefined,
          office: read.kind === 'office' ? { format: read.format, places: spans.map((sp) => read.doc.placeAt(sp.start)), warnings: read.warnings } : undefined,
        };
      }),
    });

    const all = flagged.flatMap((c) => c.spans);
    const base = { ts: Date.now(), site: this.site.id, trigger: 'file' as const, counts: countTypes(all), usedMl: false };
    const clean = files.filter((f) => !flagged.some((c) => c.file === f));
    if (decision.action === 'attach') {
      closePdfs();
      if (!this.selfTestActive) void this.audit({ ...base, action: 'sent_original' });
      return this.releaseFiles(origin, files);
    }
    if (decision.action === 'file') {
      try {
        const out = await this.redactFiles(files, checked, decision.selected, decision.manual);
        if (!this.selfTestActive) void this.audit({ ...base, action: 'redacted' });
        this.releaseFiles(origin, out);
      } catch (e) {
        const why = String((e as Error)?.message ?? e);
        ui.toast(
          {
            tone: 'warn',
            message: tr('สร้างไฟล์ที่ปิดข้อมูลไม่สำเร็จ ยังไม่ได้แนบไฟล์นั้น', 'Could not create the redacted file. The file was not attached'),
            detail: why.startsWith('verify')
              ? tr('ตรวจซ้ำแล้วยังพบค่าจริงในไฟล์ใหม่ จึงไม่แนบ — ลองเลือก "วางเป็นข้อความแทน"', 'The re-check still found real values in the new file, so it was not attached. Try "Paste as text instead"')
              : tr(`(${why.slice(0, 80)}) ลองแนบใหม่ หรือเลือก "วางเป็นข้อความแทน"`, `(${why.slice(0, 80)}) Try attaching again, or choose "Paste as text instead"`),
          },
          12000,
        );
        this.releaseFiles(origin, clean);
      } finally {
        closePdfs();
      }
      return;
    }
    closePdfs();
    if (decision.action === 'text' && composer) {
      let replaced = 0;
      const blocks: string[] = [];
      for (const [i, c] of checked.entries()) {
        if (!c.spans.length || c.read.kind === 'unread') continue;
        const chosen = c.spans.filter((sp, k) => decision.selected[i]?.[k] !== false || isLocked(sp));
        const left = c.spans.filter((sp) => !chosen.includes(sp));
        if (left.length) await this.keep(left, c.read.text); // asked once: not asked again at send
        const r = redact(c.read.text, chosen, this.map);
        replaced += r.replacements.length;
        blocks.push(`[${tr('ไฟล์', 'file')} ${c.file.name}]\n${r.text}`);
      }
      await this.persistMap();
      await writeComposer(composer, `${blocks.join('\n\n')}\n`, 'insert');
      ui.toast({ tone: 'success', message: tr(`วางเนื้อหาไฟล์แบบแทนที่แล้ว ${replaced} ตำแหน่ง`, `Pasted the file’s content with ${replaced} place${replaced === 1 ? '' : 's'} replaced`), detail: tr('ไฟล์ต้นฉบับไม่ได้ถูกแนบ', 'The original file was not attached') });
      if (!this.selfTestActive) void this.audit({ ...base, action: 'redacted' });
    } else if (!this.selfTestActive) {
      void this.audit({ ...base, action: 'cancelled' });
    }
    this.releaseFiles(origin, clean);
  }

  /**
   * Redacted copies of the files with findings, same type and order; clean files pass as they are.
   * PDFs: built in the offscreen document (pages with findings re-drawn with the values burned out, see
   * entrypoints/offscreen/redact.ts). Text files: the same text with placeholders. Every other occurrence
   * of a chosen value in the file is replaced too.
   */
  private async redactFiles(files: File[], checked: Array<{ file: File; read: FileText; spans: Span[] }>, selected: boolean[][], manual: ManualBox[][] = []): Promise<File[]> {
    const progress = ++this.fileJob;
    ui.toast({ tone: 'info', message: tr('กำลังสร้างไฟล์ที่ปิดข้อมูล…', 'Creating the redacted file…'), detail: tr('ทำในเครื่อง ไฟล์ยังไม่ถูกส่ง', 'Done on this device. The file has not been sent') }, 4000);
    const out: File[] = [];
    let replaced = 0;
    for (const file of files) {
      const i = checked.findIndex((c) => c.file === file);
      const c = checked[i];
      const drawn = manual[i] ?? [];
      if (!c || (!c.spans.length && !drawn.length) || c.read.kind === 'unread') {
        out.push(file);
        continue;
      }
      const text = c.read.text;
      const pick = c.spans.filter((sp, k) => selected[i]?.[k] !== false || isLocked(sp));
      const left = c.spans.filter((sp) => !pick.includes(sp));
      if (left.length) await this.keep(left, text); // asked once: not asked again at send
      const chosen = propagate(
        text,
        pick.map((sp) => ({ start: sp.start, end: sp.end, alias: aliasFor(this.map, sp.type, text.slice(sp.start, sp.end), sp.tag) })),
      );
      replaced += chosen.length;
      const dot = file.name.lastIndexOf('.');
      const stem = dot > 0 ? file.name.slice(0, dot) : file.name;
      const ext = dot > 0 ? file.name.slice(dot) : '';
      let made: File;
      if (c.read.kind === 'pdf') {
        if (c.read.sizes.length !== c.read.pages) throw new Error(tr('ไฟล์ยาวเกินกว่าที่ตรวจได้ทั้งหมด', 'The file is too long to check in full'));
        const plan = planRedaction(text, c.read.items, c.read.pages, chosen, canvasMeasure(), drawn);
        const r = await requestPdfRedact(c.read.docId, plan);
        if (!r.ok) throw new Error(r.error);
        made = new File([fromBase64(r.data)], `${stem}-redacted${ext || '.pdf'}`, { type: 'application/pdf' });
      } else if (c.read.kind === 'image') {
        // A picture: the same picture as a PNG with a black box burned over every chosen place (this also drops
        // the metadata: GPS position, camera, time), then read again to check the values are not legible any more.
        const forbidden = [...new Set(chosen.map((s) => text.slice(s.start, s.end)))];
        const perPage: OcrBoxes[] = c.read.pages.map(() => []);
        for (const s of chosen) {
          const { page, local } = locate(c.read.pageStarts, s.start);
          for (const b of boxesFor(c.read.pages[page]!, local, local + (s.end - s.start))) perPage[page]!.push({ ...b, alias: s.alias });
        }
        if (c.read.pdf) {
          // A scanned PDF: rebuilt in the offscreen page, which also reads each redrawn page again to check.
          const r = await requestOcrPdfRedact(c.read.pdf.docId, perPage, forbidden);
          if (!r.ok) throw new Error(r.error);
          made = new File([fromBase64(r.data)], `${stem}-redacted.pdf`, { type: 'application/pdf' });
        } else {
          const png = await burnBoxes(c.read.file, perPage[0]!);
          const again = await readFileText(new File([png], 'check.png', { type: 'image/png' }), { ocr: true });
          const left = again.kind === 'image' ? leftovers(again.text, forbidden) : ['unread'];
          if (left.length) throw new Error(`verify: ${left.length} value(s) still legible`);
          made = new File([png], `${stem}-redacted.png`, { type: 'image/png' });
        }
      } else if (c.read.kind === 'office') {
        // Word / Excel: the same file with the chosen text replaced inside its XML, then read back to prove it is gone.
        const bytes = await redactOffice(c.read.doc, chosen.map((s) => ({ start: s.start, end: s.end, text: `[${s.alias}]` })));
        const left = leftovers((await readOffice(bytes, c.read.format)).text, [...new Set(chosen.map((s) => text.slice(s.start, s.end)))]);
        if (left.length) throw new Error(`verify: ${left.length} value(s) remain`);
        made = new File([new Uint8Array(bytes)], `${stem}-redacted${ext || `.${c.read.format}`}`, { type: OFFICE_MIME[c.read.format] });
      } else {
        made = new File([applyChosen(text, chosen)], `${stem}-redacted${ext}`, { type: file.type || 'text/plain' });
      }
      this.decidedFiles.add(made); // ours: never held again
      out.push(made);
    }
    await this.persistMap();
    if (progress === this.fileJob)
      ui.toast({ tone: 'success', message: tr(`แนบไฟล์ที่ปิดข้อมูลแล้ว ${replaced} ตำแหน่ง`, `Attached the redacted file (${replaced} place${replaced === 1 ? '' : 's'} hidden)`), detail: tr('ไฟล์ต้นฉบับไม่ได้ถูกส่ง', 'The original file was not sent') });
    return out;
  }
  private fileJob = 0;

  /** Hands files back to the page as if the user had just picked/dropped/pasted them. Empty = nothing reaches it. */
  private releaseFiles(origin: FileOrigin, files: File[]) {
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    this.resumingFiles = true;
    try {
      if (origin.kind === 'input') {
        const { input } = origin;
        if (!files.length) {
          input.value = '';
          return;
        }
        // Different files (fewer, or redacted copies): put exactly these in the input before the page reads it.
        const now = [...(input.files ?? [])];
        if (files.length !== now.length || files.some((f, i) => f !== now[i])) input.files = dt.files;
        input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (origin.kind === 'drop') {
        const target = origin.target instanceof Node && origin.target.isConnected ? origin.target : document.body;
        if (!files.length) {
          target.dispatchEvent(new DragEvent('dragleave', { bubbles: true, composed: true })); // let the site drop its "drop here" overlay
          return;
        }
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: origin.x, clientY: origin.y }));
      } else if (files.length) {
        const target = origin.target instanceof Node && origin.target.isConnected ? origin.target : (findMainComposer(this.site) ?? document.body);
        target.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: dt }));
      }
    } finally {
      this.resumingFiles = false;
    }
  }

  /** What the review window needs to draw the findings on a picture read by OCR. */
  private ocrView(read: Extract<FileText, { kind: 'image' }>, spans: Span[]): NonNullable<import('../ui/store').FileFinding['ocr']> {
    const placed = spans.map((sp) => {
      const { page, local } = locate(read.pageStarts, sp.start);
      return { page, boxes: boxesFor(read.pages[page]!, local, local + (sp.end - sp.start)) };
    });
    const bitmaps = new Map<number, Promise<ImageBitmap | null>>();
    const load = (page: number): Promise<ImageBitmap | null> =>
      read.pdf
        ? // a scanned PDF: the page as the offscreen page draws it
          requestPdfRender(read.pdf.docId, page, 1100).then((r) => (r.ok ? createImageBitmap(new Blob([fromBase64(r.data)], { type: r.mime })) : null)).catch(() => null)
        : createImageBitmap(read.file).catch(() => null);
    return {
      boxes: placed.map((p) => p.boxes),
      page: placed.map((p) => p.page),
      size: read.pages.map((p) => [p.width, p.height] as [number, number]),
      // Decoded when first drawn, in this page's own memory (never sent anywhere).
      bitmap: (page) => {
        if (!bitmaps.has(page)) bitmaps.set(page, load(page));
        return bitmaps.get(page)!;
      },
    };
  }

  /** A Word or Excel file with nothing found, but with parts we cannot read (pictures, charts...): say so. */
  private noteOfficeLimits(reads: FileText[]) {
    const pics = reads.filter((r): r is Extract<FileText, { kind: 'image' }> => r.kind === 'image');
    if (pics.length && this.on) {
      ui.toast(
        {
          tone: 'info',
          message: tr(`อ่านข้อความในรูป ${pics.map((r) => r.name).join(', ')} แล้ว ไม่พบข้อมูลส่วนตัว`, `Read the text in ${pics.map((r) => r.name).join(', ')}: no personal data found`),
          detail: tr('OCR อ่านลายมือและข้อความเอียงหรือเบลอมากไม่ได้ ดูรูปเองด้วย', 'OCR can miss handwriting and text that is very tilted or blurred. Look at the picture yourself too'),
        },
        8000,
      );
    }
    const lim = reads.filter((r): r is Extract<FileText, { kind: 'office' }> => r.kind === 'office' && r.warnings.some((w) => w !== 'links' && w !== 'comments'));
    if (!lim.length || !this.on) return;
    ui.toast(
      {
        tone: 'info',
        message: tr(`ตรวจข้อความใน ${lim.map((r) => r.name).join(', ')} แล้ว ไม่พบข้อมูลส่วนตัว`, `Checked the text in ${lim.map((r) => r.name).join(', ')}: no personal data found`),
        detail: tr('รูปภาพ แผนภูมิ และวัตถุฝังในไฟล์ไม่ได้ถูกตรวจ', 'Pictures, charts and embedded objects in the file are not checked'),
      },
      8000,
    );
  }

  private noteUnread(files: FileText[]) {
    const unread = files.filter((f): f is Extract<FileText, { kind: 'unread' }> => f.kind === 'unread');
    if (!unread.length || !this.on) return;
    const reasons = [...new Set(unread.map((f) => unreadReason(f.reason)))];
    ui.toast({ tone: 'info', message: tr(`ยังไม่ได้ตรวจ ${unread.map((f) => f.name).join(', ')}`, `Not checked: ${unread.map((f) => f.name).join(', ')}`), detail: `${reasons.join(' · ')} — ${tr('ตรวจเองว่าไม่มีข้อมูลส่วนตัวก่อนส่ง', 'check yourself that it holds no personal data before sending')}` }, 9000);
  }

  // ---------------------------------------------------------------- send gate (every box on the page)

  private onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (!this.on || !this.trusted(e)) return; // our own re-sends are synthetic, so they pass
    if (ui.get().review) {
      // Enter inside our own review panel confirms it (the focused button); anywhere else it must not send.
      if (fromOurUi(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (fromOurUi(e)) return;
    const editor = editableFrom(e.composedPath()[0] ?? e.target);
    if (!editor) return;
    const text = getComposerText(editor);
    if (!text.trim()) return;
    const main = editor === findMainComposer(this.site);
    // Other boxes ("edit message"): decided instantly with the rules, so a clean message is never held up.
    if (!main && this.localSpans(text).length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void this.gate(editor, { main });
  }

  /**
   * A press on a button, in any of the events a site may act on. If it is the send button of a box that holds text, the press is stopped
   * before the site sees it and the message is checked (the review window opens). The decision is made from the element that was
   * hit, now: the button may not have existed a moment ago, and may be replaced on every keystroke. The rest of the same press
   * (mouse up, click) is swallowed too, so the site cannot send on a later event of the same press, and the message is
   * checked once.
   */
  private onPress(e: Event) {
    if (!this.on || !this.trusted(e) || fromOurUi(e)) return;
    const target = (e.composedPath()[0] ?? e.target) as Element | null;
    const button = target?.closest?.<HTMLElement>('button, [role="button"], input[type="submit"]');
    if (!button) return;
    const holding = this.gating || !!ui.get().review || Date.now() < this.pressUntil;

    const main = this.social ? null : (findMainComposer(this.site) ?? findComposer(this.site));
    if (main && isSendButton(this.site, button, main)) {
      if (!holding && !getComposerText(main).trim()) return; // nothing to send: the button is a microphone or does nothing
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!holding) {
        this.pressUntil = Date.now() + PRESS_MS;
        void this.gate(main, { main: true });
      }
      return;
    }

    // A Send/Save button next to another box the user typed in (e.g. under an edited message, or a social comment box).
    const editor = this.lastEditable;
    if (!editor?.isConnected || editor === findMainComposer(this.site) || !isSubmitLike(button) || !isNear(button, editor, this.social ? 12 : 6)) return;
    if (holding) {
      if (this.gating || ui.get().review || Date.now() < this.pressUntil) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    const text = getComposerText(editor);
    if (!text.trim() || this.localSpans(text).length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.pressUntil = Date.now() + PRESS_MS;
    void this.gate(editor, { main: false, button });
  }

  /** A form submitted by the user (the button may carry no label at all): if its box holds text, it is checked first. */
  private onSubmit(e: Event) {
    if (!this.on || !this.trusted(e) || Date.now() < this.passUntil) return; // our own re-send passes
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || fromOurUi(e)) return;
    const main = this.social ? null : (findMainComposer(this.site) ?? findComposer(this.site));
    if (!main || !form.contains(main) || !getComposerText(main).trim()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!this.gating && !ui.get().review && Date.now() >= this.pressUntil) {
      this.pressUntil = Date.now() + PRESS_MS;
      void this.gate(main, { main: true });
    }
  }

  private async gate(editor: HTMLElement, route: SendRoute) {
    if (this.gating) return;
    this.gating = true;
    ui.set({ scanning: true }); // instant feedback: the send was caught and is being checked
    try {
      const text = getComposerText(editor);
      // The AI layer runs for the main composer; other boxes were already found to hold something by the rules.
      const { spans, note, usedMl, mlIncomplete } = await this.detectAll(text, route.main);
      ui.set({ scanning: false });
      const base = { ts: Date.now(), site: this.site.id, trigger: 'send' as const, counts: countTypes(spans), usedMl };

      if (spans.length === 0) {
        if (mlIncomplete) {
          // The AI could not check in time: nothing found is not the same as nothing there. Ask once.
          const d = await this.review(text, [], 'send', note, true);
          if (d.action === 'cancel') return;
        } else if (note) ui.toast({ tone: 'info', message: note }, 3000);
        return this.resend(editor, route, []);
      }

      const decision = await this.review(text, spans, 'send', note, mlIncomplete);
      if (decision.action === 'cancel') {
        void this.audit({ ...base, action: 'cancelled' });
        return;
      }
      if (decision.action === 'original') {
        await this.keep(spans, text); // the user answered once: don't ask about these values again in this chat
        void this.audit({ ...base, action: 'sent_original' });
        return this.resend(editor, route, []);
      }
      const chosen = spans.filter((_, i) => decision.selected[i]);
      await this.keep(spans.filter((_, i) => !decision.selected[i]), text);
      if (chosen.length === 0) {
        void this.audit({ ...base, action: 'sent_original' });
        return this.resend(editor, route, []);
      }
      const r = this.replace(text, chosen);
      if (!(await writeComposer(editor, r.text, 'replace'))) {
        ui.toast({ tone: 'warn', message: tr('แทนที่ข้อความในช่องพิมพ์ไม่สำเร็จ — ยังไม่ได้ส่ง กรุณาตรวจข้อความก่อนส่งเอง', 'Could not replace the text in the message box. Nothing was sent. Please check the text before sending') }, 8000);
        return;
      }
      await this.persistMap();
      void this.audit({ ...base, counts: countTypes(chosen), action: 'redacted' });
      highlightStrings(null, []);
      this.resend(editor, route, r.replacements);
    } catch (e) {
      // Never fail silently, and never fall back to sending the original: tell the user instead.
      console.warn('[SendSure] send check failed:', (e as Error)?.message ?? e); // no prompt content
      ui.toast({ tone: 'warn', message: tr('SendSure ตรวจข้อความไม่สำเร็จ ยังไม่ได้ส่ง ลองกดส่งอีกครั้ง', 'SendSure could not check the message. Nothing was sent. Try sending again') }, 6000);
    } finally {
      this.gating = false;
      ui.set({ scanning: false });
    }
  }

  /** Continue the send the user started. Our clicks and keys are synthetic, so our own handlers let them pass. */
  private resend(editor: HTMLElement, route: SendRoute, replacements: Replacement[]) {
    if (this.selfTestActive) return; // the self-test never sends anything
    if (!route.main) {
      if (route.button) {
        this.passUntil = Date.now() + 1500; // the button may submit a form: our own, not to be caught again
        setTimeout(() => pressButton(route.button!), 80);
      }
      else ui.toast({ tone: 'info', message: tr('ตรวจแล้ว กด Enter อีกครั้งเพื่อส่ง', 'Checked. Press Enter again to send') }, 4000);
      return;
    }
    const userSel = this.site.userMessageSelectors.join(',');
    const before = userSel ? document.querySelectorAll(userSel).length : 0;
    setTimeout(() => {
      const button = findSendButtonNear(this.site, editor);
      this.passUntil = Date.now() + 1500; // a form submitted by our own click is ours: it must not be caught again
      if (button && !(button as HTMLButtonElement).disabled) pressButton(button);
      else {
        editor.focus();
        for (const type of ['keydown', 'keypress', 'keyup'] as const) {
          editor.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        }
      }
      // The message is gone: drop the pill and underlines now, then re-read whatever the composer holds.
      ui.set({ pending: 0 });
      highlightStrings(null, []);
      this.liveText = null;
      this.scheduleLiveCheck();
      if (replacements.length && userSel) void this.verifySent(userSel, before, replacements);
    }, 80); // give the editor a tick to commit the rewritten text
  }

  /**
   * After a send, read the message as the site shows it and make sure no replaced value is in it. This catches
   * an editor that ignored our rewrite (its state still holding the original) — the one failure we cannot see
   * from the composer alone.
   */
  private async verifySent(selector: string, before: number, replacements: Replacement[]) {
    const end = Date.now() + VERIFY_MS;
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 300));
      const list = document.querySelectorAll(selector);
      if (list.length <= before) continue;
      const shown = list[list.length - 1]!.textContent ?? '';
      const shownDigits = digitsOnly(shown);
      const leaked = replacements.filter((x) => {
        const d = digitsOnly(x.original);
        return d.length >= 6 ? shownDigits.includes(d) : shown.includes(x.original.trim());
      });
      if (leaked.length) {
        ui.toast(
          {
            tone: 'warn',
            message: tr('ข้อมูลจริงอาจหลุดไปกับข้อความที่ส่ง', 'Real data may have gone out with the message you sent'),
            detail: `${leaked.map((x) => x.alias).join(' · ')} — ${tr('ควรลบข้อความนั้นในแชท และแจ้งทีม SendSure', 'delete that message in the chat and tell the SendSure team')}`,
          },
          20000,
        );
        void this.audit({ ts: Date.now(), site: this.site.id, trigger: 'send', action: 'leak', counts: countTypes(leaked.map((x) => x.span)), usedMl: false });
      }
      return;
    }
  }

  // ---------------------------------------------------------------- live highlighting while typing

  private onInput(e: Event) {
    const composer = findComposer(this.site);
    if (!composer || !composer.contains(e.target as Node)) return;
    this.scheduleLiveCheck();
  }

  /** Text the pill and underlines were last computed for; null forces a recheck. */
  private liveText: string | null = null;

  /**
   * Re-counts what the composer holds. Runs on typing AND on any page change, because sites clear or swap the
   * composer themselves after sending (no `input` event), and the pill must then go away.
   */
  private scheduleLiveCheck() {
    clearTimeout(this.typingTimer);
    this.typingTimer = window.setTimeout(() => this.liveCheck(), 250);
  }

  private liveCheck() {
    const composer = findComposer(this.site);
    const text = composer && this.on ? getComposerText(composer) : '';
    if (text === this.liveText) return; // nothing changed (most page mutations are the reply streaming in)
    this.liveText = text;
    if (!composer || !text.trim()) {
      highlightStrings(null, []);
      ui.set({ pending: 0 });
      return;
    }
    // Merged, so one name found by two rules counts once; values the user chose to keep are not flagged again.
    const live = this.localSpans(text);
    highlightStrings(composer, live.map((s) => text.slice(s.start, s.end)));
    ui.set({ pending: live.length });
    // Typing paused: scan with the AI now, so the answer is already there when Enter is pressed.
    if (this.settings.useMl && this.model.state === 'ready' && !this.social) this.ml.prefetch(text, this.settings.mlThreshold);
  }

  // ---------------------------------------------------------------- real values in replies, in our own layer

  private scheduleReveal() {
    clearTimeout(this.revealTimer);
    this.revealTimer = window.setTimeout(() => {
      if (!this.settings?.rehydrate || !this.map || Object.keys(this.map.byAlias).length === 0) {
        this.marks = markPlaceholders([], this.map ?? { byAlias: {}, byKey: {} });
        return;
      }
      const roots = this.site.messageSelectors.flatMap((sel) => Array.from(document.querySelectorAll(sel)));
      this.marks = markPlaceholders(roots, this.map);
    }, 200);
  }

  private onPointer(e: PointerEvent) {
    if (!this.marks.length || fromOurUi(e)) return; // over our tooltip: keep it
    const m = markAt(this.marks, e.clientX, e.clientY);
    clearTimeout(this.peekTimer);
    if (m) {
      const r = m.range.getBoundingClientRect();
      const value = this.map.byAlias[m.alias];
      if (value !== undefined && ui.get().peek?.alias !== m.alias) ui.set({ peek: { alias: m.alias, value, x: r.left, y: r.bottom } });
    } else if (ui.get().peek) {
      this.peekTimer = window.setTimeout(() => {
        if (!ui.get().peekHold) ui.set({ peek: null });
      }, 300);
    }
  }
}

const PRESS_EVENTS = ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click'] as const;
const PRESS_MS = 1000;

const sessionId = Math.random().toString(36).slice(2, 8);

function countTypes(spans: Span[]): Partial<Record<EntityType, number>> {
  const c: Partial<Record<EntityType, number>> = {};
  for (const s of spans) c[s.type] = (c[s.type] ?? 0) + 1;
  return c;
}

type Caret = { start: number; end: number } | Range | null;

function saveCaret(el: HTMLElement): Caret {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
  const sel = window.getSelection();
  return sel && sel.rangeCount && el.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null;
}

function restoreCaret(el: HTMLElement, caret: Caret) {
  el.focus();
  if (!caret) return;
  if (caret instanceof Range) {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(caret);
  } else if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    el.setSelectionRange(caret.start, caret.end);
  }
}

export function modelLabel(m: ModelStatus): string {
  if (m.state === 'ready') return `${tr('AI พร้อม', 'AI ready')} · ${m.device === 'webgpu' ? 'GPU' : 'CPU'}`;
  if (m.state === 'loading') return tr(`กำลังโหลดโมเดล ${Math.round(m.progress)}%`, `Loading the model ${Math.round(m.progress)}%`);
  if (m.state === 'error') return tr('โมเดลโหลดไม่สำเร็จ', 'Model failed to load');
  return tr('โมเดลยังไม่เริ่ม', 'Model not started');
}
