import { ENTITY_TYPES, type EntityType } from '../core/types';
import type { Lang } from '../i18n';

export interface Settings {
  /** Master switch. */
  active: boolean;
  /** Which kinds of data to look for. */
  enabled: Record<EntityType, boolean>;
  /** Use the on-device ML model (openai/privacy-filter) in addition to rules. */
  useMl: boolean;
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
  enabled: Object.fromEntries(ENTITY_TYPES.map((t) => [t, true])) as Record<EntityType, boolean>,
  useMl: true,
  mlThreshold: 0.5,
  autoRedactPaste: false,
  askOnPaste: true,
  rehydrate: true,
  modelHost: '',
  lang: 'th',
  version: 2,
};

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  const s = (got[KEY] ?? {}) as Partial<Settings>;
  // v2: "ask once at send" replaced silent replace-on-paste, so a saved `true` from v1 is reset to the new default.
  if ((s.version ?? 1) < 2) s.autoRedactPaste = false;
  return { ...DEFAULT_SETTINGS, ...s, version: 2, enabled: { ...DEFAULT_SETTINGS.enabled, ...(s.enabled ?? {}) } };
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
