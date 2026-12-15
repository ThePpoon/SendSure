import { initPerfDebug, perf, perfEntries } from '../src/perf';
import { uninstallUrl } from '../src/uninstall';
import { isAllowedModelHost, loadSettings, migrateOnUpdate, onSettingsChanged, saveSettings } from '../src/storage/settings';
import { isPausedEverywhere, togglePatch } from '../src/storage/pause';
import { setLang, tr } from '../src/i18n';
import { shouldOpenWelcome, WELCOME_PAGE } from '../src/welcome';
import { onTeamChanged, syncTeam, uploadStats } from '../src/team/store';
import type { BgRequest, MlScanResponse, ModelStatus, OcrImageResponse, OcrPdfRedactResponse, OcrPdfResponse, OffscreenRequest, PdfRedactResponse, PdfRenderResponse, PdfSnapResponse, PdfTextResponse } from '../src/messaging/protocol';

/**
 * Background service worker: routes messages and owns the offscreen document that hosts the ML model.
 * MV3 service workers are killed after ~30 s idle, so the model lives in the offscreen document instead
 * (same pattern LogosGuard and Rescriber use).
 */
let status: ModelStatus = { state: 'idle', progress: 0 };
let creating: Promise<void> | null = null;
let modelHost = '';

async function ensureOffscreen(): Promise<void> {
  if (creating) return void (await creating); // someone is creating it right now: wait, do not race it
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  if (contexts.length > 0) return;
  if (!creating) {
    const wanted = (await loadSettings()).modelHost.trim();
    // Only https mirrors, or http on this machine: anything else falls back to Hugging Face.
    modelHost = isAllowedModelHost(wanted) ? wanted : '';
    creating = chrome.offscreen
      .createDocument({
        // Offscreen documents only get chrome.runtime, so settings travel in the URL.
        url: modelHost ? `offscreen.html?host=${encodeURIComponent(modelHost)}` : 'offscreen.html',
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: 'Runs the on-device privacy model (openai/privacy-filter) and reads PDF attachments, so prompts and files never leave the browser.',
      })
      .catch((e: unknown) => {
        // A racing call may have created it already.
        if (!String(e).includes('Only a single offscreen')) throw e;
      })
      .finally(() => {
        creating = null;
      });
  }
  await creating;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Sends a request to the offscreen page, creating it first if needed. A document can exist (and be seen by another
 * caller) a moment before its script has registered its listener: that one error, "Receiving end does not exist",
 * means "not ready yet", so it is retried for a couple of seconds instead of failing the user's file or scan. With the
 * AI model off by default nothing pre-creates the page at install, so the first PDF read is the one that creates it.
 */
async function toOffscreen<T>(msg: OffscreenRequest): Promise<T> {
  await ensureOffscreen();
  for (let attempt = 0; ; attempt++) {
    try {
      return (await chrome.runtime.sendMessage(msg)) as T;
    } catch (e) {
      if (attempt >= 20 || !/Receiving end does not exist/i.test(String(e))) throw e;
      await sleep(100);
    }
  }
}

const RESUME_ALARM = 'sendsure-resume';
const MENU_CHECK = 'sendsure-check-selection';
const CHECK_MAX_CHARS = 200_000;

/**
 * Opens the "check this text" window for text the user selected. The text is handed over through
 * chrome.storage.session under a random key (never in a URL or the window's history), read once by the window, and
 * removed even if the window never opens.
 */
async function openCheckWindow(text: string): Promise<void> {
  if (!text.trim()) return;
  const key = `check:${crypto.randomUUID()}`;
  await chrome.storage.session.set({ [key]: text.slice(0, CHECK_MAX_CHARS) });
  setTimeout(() => void chrome.storage.session.remove(key), 5 * 60_000);
  await chrome.windows.create({ url: chrome.runtime.getURL(`check.html#${encodeURIComponent(key)}`), type: 'popup', width: 580, height: 760 });
}

const menuTitle = () => tr('ตรวจข้อความที่เลือกด้วย SendSure', 'Check selected text with SendSure');

/**
 * The toolbar badge: "II" on amber while protection is paused or switched off (so it is never a surprise),
 * otherwise the model's progress or a "!" if it failed to load.
 */
function updateBadge() {
  void (async () => {
    const s = await loadSettings();
    const now = Date.now();
    const paused = isPausedEverywhere(s, now);
    const text = paused ? 'II' : status.state === 'loading' ? `${Math.round(status.progress)}%` : status.state === 'error' ? '!' : '';
    void chrome.action.setBadgeText({ text });
    void chrome.action.setBadgeBackgroundColor({ color: paused ? '#92400e' : status.state === 'error' ? '#dc2626' : '#2563eb' });
    void chrome.action.setTitle({ title: paused ? tr('SendSure: หยุดชั่วคราว', 'SendSure: paused') : 'SendSure' });
    // A timed pause ends by itself: look again then, so the badge clears without anyone opening the popup.
    if (s.pausedUntil > now) void chrome.alarms.create(RESUME_ALARM, { when: s.pausedUntil + 100 });
    else void chrome.alarms.clear(RESUME_ALARM);
  })();
}

const hasOffscreen = async () =>
  (await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] })).length > 0;

/** Loads the model, but only if the user wants the AI layer (no ~0.8 GB download otherwise). */
async function warmup() {
  if (!(await loadSettings()).useMl) return;
  try {
    status = await toOffscreen<ModelStatus>({ target: 'offscreen', type: 'WARMUP' });
    updateBadge();
  } catch (e) {
    console.warn('[SendSure] warmup failed', e);
  }
}

/** Team plan: fetch the organisation's rules, then send opt-in counts. No licence → returns at once, sends nothing. */
let teamRun: Promise<void> | null = null;
function runTeam(): Promise<void> {
  teamRun ??= (async () => {
    try {
      await syncTeam();
      await uploadStats();
    } catch (e) {
      console.warn('[SendSure] team sync', e);
    } finally {
      teamRun = null;
    }
  })();
  return teamRun;
}
const TEAM_ALARM = 'sendsure-team';

export default defineBackground(() => {
  initPerfDebug();
  // Let content scripts read/write the per-conversation alias maps kept in session storage.
  void chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

  // Page shown after uninstalling: optional anonymous feedback, no identifiers in the address (src/uninstall.ts).
  try {
    chrome.runtime.setUninstallURL(uninstallUrl());
  } catch {
    // not available: nothing to do
  }
  chrome.runtime.onInstalled.addListener((d) => {
    void migrateOnUpdate(d.reason, d.previousVersion).catch(() => {}).then(warmup);
    // First install: a short welcome with a safe playground (made-up data). Not in the browser-test build, whose tabs it would disturb.
    if (shouldOpenWelcome(d.reason) && import.meta.env.MODE !== 'e2e') void chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME_PAGE) });
  });
  chrome.runtime.onStartup.addListener(() => void warmup());

  void chrome.alarms.create(TEAM_ALARM, { periodInMinutes: 360, delayInMinutes: 1 });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === TEAM_ALARM) void runTeam();
    if (a.name === RESUME_ALARM) updateBadge();
  });
  // The keyboard shortcut (chrome://extensions/shortcuts): pause for 10 minutes, press again to resume.
  chrome.commands.onCommand.addListener((cmd) => {
    if (cmd === 'toggle-protection') void loadSettings().then((s) => saveSettings(togglePatch(s, Date.now())));
  });
  // Right-click on selected text, on any page: see what SendSure would find and copy a redacted version.
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: MENU_CHECK, title: menuTitle(), contexts: ['selection'] }));
  });
  chrome.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId === MENU_CHECK && info.selectionText) void openCheckWindow(info.selectionText);
  });
  void loadSettings().then((s) => {
    setLang(s.lang);
    chrome.contextMenus.update(MENU_CHECK, { title: menuTitle() }, () => void chrome.runtime.lastError);
  });
  onSettingsChanged((s) => {
    setLang(s.lang);
    chrome.contextMenus.update(MENU_CHECK, { title: menuTitle() }, () => void chrome.runtime.lastError);
    updateBadge();
  });
  updateBadge();
  // A licence pasted, removed or pushed by policy: sync now. (Changes the sync itself makes are skipped.)
  let lastLicence = '';
  onTeamChanged(() => {
    void chrome.storage.local.get('teamLicense').then(async (got) => {
      const managed = await chrome.storage.managed.get('license').catch(() => ({}) as Record<string, unknown>);
      const now = `${String(managed.license ?? '')}|${String(got.teamLicense ?? '')}`;
      if (now !== lastLicence) {
        lastLicence = now;
        void runTeam();
      }
    });
  });
  void runTeam();

  // AI switched off: unload the model. Switched on, or the mirror changed: (re)load it.
  onSettingsChanged((s) => {
    void (async () => {
      await creating;
      const open = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
      if (!s.useMl) {
        // Free the model's memory. A document holding no model (only PDFs being previewed) is left alone.
        if (open.length && status.state !== 'idle') await chrome.offscreen.closeDocument();
        status = { state: 'idle', progress: 0 };
        updateBadge();
        return;
      }
      if (!open.length) return void warmup();
      // Compare with the document actually running, not a variable a racing create may not have set yet.
      const running = open[0]?.documentUrl ? (new URL(open[0].documentUrl).searchParams.get('host') ?? '') : null;
      if (running === s.modelHost.trim() || (running === null && s.modelHost.trim() === modelHost)) return void (status.state === 'idle' && warmup());
      if (open.length) await chrome.offscreen.closeDocument();
      status = { state: 'idle', progress: 0 };
      await warmup();
    })();
  });

  chrome.runtime.onMessage.addListener((msg: BgRequest | OffscreenRequest, _sender, sendResponse) => {
    if ('target' in msg) return false; // meant for the offscreen document

    switch (msg.type) {
      case 'MODEL_STATUS_PUSH':
        status = msg.status;
        updateBadge();
        return false;

      case 'MODEL_STATUS':
        // The offscreen document is the source of truth; fall back to the cached copy. Asking for the status
        // must not start a download the user turned off.
        void (async () => {
          if (!(await hasOffscreen()) && !(await loadSettings()).useMl) return sendResponse(status);
          toOffscreen<ModelStatus>({ target: 'offscreen', type: 'STATUS' })
          .then((s) => {
            status = s;
            sendResponse(s);
          })
          .catch(() => sendResponse(status));
        })();
        return true;

      case 'TEAM_SYNC':
        void runTeam().then(() => sendResponse({ ok: true }));
        return true;

      case 'MODEL_WARMUP':
        void warmup().then(() => sendResponse(status));
        return true;

      case 'PDF_TEXT':
        // Needs no model: the offscreen document only loads it when asked (WARMUP / SCAN).
        toOffscreen<PdfTextResponse>({ target: 'offscreen', type: 'PDF_TEXT', data: msg.data })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, reason: 'error', message: String(e) } satisfies PdfTextResponse));
        return true;

      case 'PDF_RENDER':
        toOffscreen<PdfRenderResponse>({ target: 'offscreen', type: 'PDF_RENDER', docId: msg.docId, page: msg.page, width: msg.width })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies PdfRenderResponse));
        return true;

      case 'PDF_SNAP':
        toOffscreen<PdfSnapResponse>({ target: 'offscreen', type: 'PDF_SNAP', docId: msg.docId, page: msg.page, rects: msg.rects })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies PdfSnapResponse));
        return true;

      case 'PDF_REDACT':
        toOffscreen<PdfRedactResponse>({ target: 'offscreen', type: 'PDF_REDACT', docId: msg.docId, plan: msg.plan })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies PdfRedactResponse));
        return true;

      case 'PDF_CLOSE':
        void hasOffscreen().then((open) => open && chrome.runtime.sendMessage({ target: 'offscreen', type: 'PDF_CLOSE', docId: msg.docId }).catch(() => {}));
        return false;

      case 'OCR_IMAGE':
        toOffscreen<OcrImageResponse>({ target: 'offscreen', type: 'OCR_IMAGE', data: msg.data, mime: msg.mime })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies OcrImageResponse));
        return true;

      case 'OCR_PDF':
        toOffscreen<OcrPdfResponse>({ target: 'offscreen', type: 'OCR_PDF', docId: msg.docId })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies OcrPdfResponse));
        return true;

      case 'OCR_REDACT_PDF':
        toOffscreen<OcrPdfRedactResponse>({ target: 'offscreen', type: 'OCR_REDACT_PDF', docId: msg.docId, pages: msg.pages, forbidden: msg.forbidden })
          .then(sendResponse)
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies OcrPdfRedactResponse));
        return true;

      case 'CHECK_SELECTION':
        // Only from the extension's own pages: the right-click menu is the way in from a web page (a content script's
        // sender URL is the web page's).
        if (!_sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
        void openCheckWindow(msg.text);
        return false;

      case 'PERF_DUMP':
        void (async () => {
          const off = (await hasOffscreen()) ? await toOffscreen<unknown[]>({ target: 'offscreen', type: 'PERF' }).catch(() => []) : [];
          sendResponse({ background: perfEntries(), offscreen: off });
        })();
        return true;

      case 'ML_CANCEL':
        void hasOffscreen().then((open) => open && chrome.runtime.sendMessage({ target: 'offscreen', type: 'CANCEL', scanId: msg.scanId }).catch(() => {}));
        return false;

      case 'ML_SCAN': {
        const t0 = performance.now();
        toOffscreen<MlScanResponse>({ target: 'offscreen', type: 'SCAN', text: msg.text, threshold: msg.threshold, scanId: msg.scanId })
          .then((r) => {
            perf('background.ml', performance.now() - t0, { chars: msg.text.length, ok: r.ok ? 1 : 0, infer: r.ok ? r.ms : 0 });
            sendResponse(r);
          })
          .catch((e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies MlScanResponse));
        return true;
      }
    }
    return false;
  });
});
