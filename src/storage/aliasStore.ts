import { TYPE_LABEL_TH, type EntityType } from '../core/types';
import { emptyAliasMap, type AliasMap } from '../pipeline/alias';

/**
 * Alias maps live in chrome.storage.session: in memory only, wiped when the browser closes.
 * The real values never touch disk and never leave the device.
 */
const PREFIX = 'alias:';

export async function loadAliasMap(key: string): Promise<AliasMap> {
  const k = PREFIX + key;
  const got = await chrome.storage.session.get(k);
  return (got[k] as AliasMap | undefined) ?? emptyAliasMap();
}

export async function saveAliasMap(key: string, map: AliasMap): Promise<void> {
  await chrome.storage.session.set({ [PREFIX + key]: map });
}

/** Values the user chose to send as-is in a conversation (aliasKey form), so they are not asked about again. */
const KEPT = 'kept:';

export async function loadKept(key: string): Promise<Set<string>> {
  const k = KEPT + key;
  const got = await chrome.storage.session.get(k);
  return new Set((got[k] as string[] | undefined) ?? []);
}

export async function saveKept(key: string, kept: Set<string>): Promise<void> {
  await chrome.storage.session.set({ [KEPT + key]: [...kept] });
}

export async function clearAllAliasMaps(): Promise<number> {
  const all = await chrome.storage.session.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(PREFIX) || k.startsWith(KEPT));
  if (keys.length) await chrome.storage.session.remove(keys);
  return keys.length;
}

export interface KeptItem {
  chat: string;
  key: string;
  label: string;
  /** Partly hidden value, e.g. "081•••0142": enough to recognise, not to read off the screen. */
  masked: string;
}

export function mask(v: string): string {
  const t = v.trim();
  if (t.length <= 4) return '•'.repeat(t.length);
  const keep = Math.max(1, Math.floor(t.length / 4));
  return `${t.slice(0, keep)}${'•'.repeat(Math.max(3, t.length - keep * 2))}${t.slice(-keep)}`;
}

/** Every kept value across open chats (session storage only: gone when the browser closes). */
export async function listKept(): Promise<KeptItem[]> {
  const all = await chrome.storage.session.get(null);
  const out: KeptItem[] = [];
  for (const [k, v] of Object.entries(all)) {
    if (!k.startsWith(KEPT)) continue;
    for (const key of (v as string[]) ?? []) {
      const i = key.indexOf(':');
      const type = key.slice(0, i) as EntityType;
      out.push({ chat: k.slice(KEPT.length), key, label: TYPE_LABEL_TH[type] ?? type, masked: mask(key.slice(i + 1)) });
    }
  }
  return out;
}

export async function unkeep(chat: string, key: string): Promise<void> {
  const kept = await loadKept(chat);
  kept.delete(key);
  await saveKept(chat, kept);
}
