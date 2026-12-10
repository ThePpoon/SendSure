import type { EntityType } from '../core/types';

/** Audit entries record WHAT KIND of data was caught, never the data itself. */
export interface AuditEntry {
  ts: number;
  site: string;
  trigger: 'paste' | 'send' | 'manual' | 'file';
  action: 'redacted' | 'sent_original' | 'cancelled' | 'edit' | 'leak';
  counts: Partial<Record<EntityType, number>>;
  usedMl: boolean;
}

const KEY = 'audit';
const MAX = 500;

export async function appendAudit(entry: AuditEntry): Promise<void> {
  const got = await chrome.storage.local.get(KEY);
  const list = ((got[KEY] as AuditEntry[] | undefined) ?? []).concat(entry).slice(-MAX);
  await chrome.storage.local.set({ [KEY]: list });
}

export async function loadAudit(): Promise<AuditEntry[]> {
  const got = await chrome.storage.local.get(KEY);
  return (got[KEY] as AuditEntry[] | undefined) ?? [];
}

export async function clearAudit(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
