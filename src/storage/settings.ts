import { ENTITY_TYPES, type EntityType } from '../core/types';
import type { Lang } from '../i18n';
import type { ReplaceStyle } from '../pipeline/alias';

export interface Settings {
  /** Master switch. */
  active: boolean;
  /** Protection is paused until this time (ms since epoch); 0 = not paused. See src/storage/pause.ts. */
  pausedUntil: number;
  /** Ids of supported sites (chatgpt, claude...) where SendSure is switched off. */
  siteOff: string[];
  /** Which kinds of data to look for. */
  enabled: Record<EntityType, boolean>;
  /**
   * Use the on-device ML model (openai/privacy-filter) in addition to rules. OFF for new installs (it is a ~0.9 GB
   * download, so the popup offers it once); installs that existed before keep what they had (see loadSettings).
   */
  useMl: boolean;
  /**
   * How a hidden value is written into the prompt: 'tag' ([PERSON_1], the default: clear, and the AI knows something was
   * hidden) or 'realistic' (a made-up value of the same kind, so the conversation reads naturally). Text prompts only.
   */
  replaceStyle: ReplaceStyle;
  /**
   * Read the text in pictures on the device with OCR. OFF until the user turns it on: the engine and its Thai and English
   * models ship inside the extension (about 8 MB) but are only loaded when a picture is checked.
   */
  useOcr: boolean;
  /** The one-time offer to turn the AI model on has been answered (or does not apply: an existing install). */
  aiOfferSeen: boolean;
  /** Minimum ML confidence. */
  mlThreshold: number;
  /**
   * Replace sensitive data the moment it is pasted, without asking. Off by default: ThaiGuard asks once, at send.
   */
  autoRedactPaste: boolean;
  /**
   * Ask at paste time when the pasted text holds personal data, so the original never enters the site's page
   * unless the user chooses. One question covers the message: answered values are not asked about again.
   */
  askOnPaste: boolean;
  /** Show the real value when pointing at a placeholder in the conversation (in ThaiGuard's own layer only). */
  rehydrate: boolean;
  /**
   * Optional model mirror (e.g. http://127.0.0.1:8787/ from `npm run serve-model`) instead of Hugging Face,
   * for offline demos and tests. Empty = huggingface.co.
   */
  modelHost: string;
  /** Interface language of the extension (the popup, the review window, messages). Thai is the default. */
  lang: Lang;
  /** Settings schema version, for one-off migrations of saved settings. */
  version: number;
}

export const DEFAULT_SETTINGS: Settings = {
  active: true,
  pausedUntil: 0,
  siteOff: [],
  enabled: Object.fromEntries(ENTITY_TYPES.map((t) => [t, true])) as Record<EntityType, boolean>,
  useMl: false,
  aiOfferSeen: false,
  replaceStyle: 'tag',
  useOcr: false,
  mlThreshold: 0.5,
  autoRedactPaste: false,
  askOnPaste: true,
  rehydrate: true,
  modelHost: '',
  lang: 'th',
  version: 3,
};

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  const s = (got[KEY] ?? {}) as Partial<Settings>;
  // v2: "ask once at send" replaced silent replace-on-paste, so a saved `true` from v1 is reset to the new default.
  if ((s.version ?? 1) < 2) s.autoRedactPaste = false;
  // v3: the AI model became opt-in. Someone who saved settings before keeps what they effectively had (the model was
  // on by default), and is not shown the offer to turn it on.
  if (got[KEY] && (s.version ?? 1) < 3) {
    if (s.useMl === undefined) s.useMl = true;
    s.aiOfferSeen = true;
  }
  return { ...DEFAULT_SETTINGS, ...s, version: 3, enabled: { ...DEFAULT_SETTINGS.enabled, ...(s.enabled ?? {}) } };
}

/** First extension version in which the AI model is opt-in. Installs older than this had it on by default. */
export const AI_OPT_IN_VERSION = '0.2.0';

/** True when dotted version `a` is older than `b` ("0.1.9" < "0.2.0"). Missing or odd parts count as 0. */
export function versionLess(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

/**
 * Runs when the extension is installed or updated. Someone who updates from a version where the AI model was on by
 * default, and who never saved any settings (so nothing records that they had it), must keep it on and not be shown the
 * offer. A fresh install, or an update from a version that already had the new default, is left alone.
 */
export async function migrateOnUpdate(reason: string, previousVersion: string | undefined): Promise<void> {
  if (reason !== 'update' || !previousVersion || !versionLess(previousVersion, AI_OPT_IN_VERSION)) return;
  const got = await chrome.storage.local.get(KEY);
  if (!got[KEY]) await chrome.storage.local.set({ [KEY]: { useMl: true, aiOfferSeen: true, version: 3 } });
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) void loadSettings().then(cb);
  });
}

/**
 * Where model weights may come from: Hugging Face (empty), or a mirror over https, or plain http on this
 * machine only (npm run serve-model). Anything else is refused, so a typo or a hostile setting cannot route
 * the model download over an unencrypted network.
 */
export function isAllowedModelHost(host: string): boolean {
  if (!host.trim()) return true;
  try {
    const u = new URL(host.trim());
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]');
  } catch {
    return false;
  }
}
