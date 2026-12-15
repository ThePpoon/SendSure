import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_OPT_IN_VERSION, DEFAULT_SETTINGS, loadSettings, migrateOnUpdate, saveSettings, versionLess } from '../../src/storage/settings';

/** A tiny in-memory chrome.storage.local. */
let store: Record<string, unknown> = {};
beforeEach(() => {
  store = {};
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (k: string) => (k in store ? { [k]: structuredClone(store[k]) } : {}),
        set: async (o: Record<string, unknown>) => void Object.assign(store, structuredClone(o)),
      },
      onChanged: { addListener: () => {} },
    },
  });
});

describe('the AI model is opt-in for new installs', () => {
  it('a new install has it off, and the offer is waiting', async () => {
    const s = await loadSettings();
    expect(s.useMl).toBe(false);
    expect(s.aiOfferSeen).toBe(false);
    expect(DEFAULT_SETTINGS.useMl).toBe(false);
  });

  it('someone who saved settings before keeps the model on (it was the default) and sees no offer', async () => {
    store.settings = { active: true, mlThreshold: 0.6, version: 2 }; // no useMl key: they had the old default
    const s = await loadSettings();
    expect(s.useMl).toBe(true);
    expect(s.aiOfferSeen).toBe(true);
    expect(s.mlThreshold).toBe(0.6);
  });

  it('someone who had switched it off keeps it off, and is not nagged with the offer', async () => {
    store.settings = { useMl: false, version: 2 };
    const s = await loadSettings();
    expect(s.useMl).toBe(false);
    expect(s.aiOfferSeen).toBe(true);
  });

  it('settings saved by this version are left exactly as the user set them', async () => {
    await saveSettings({ useMl: true, aiOfferSeen: true });
    expect((await loadSettings()).useMl).toBe(true);
    await saveSettings({ useMl: false });
    const s = await loadSettings();
    expect(s.useMl).toBe(false);
    expect(s.aiOfferSeen).toBe(true);
  });
});

describe('updating from a version where the model was on by default', () => {
  it('compares versions numerically', () => {
    expect(versionLess('0.1.0', '0.2.0')).toBe(true);
    expect(versionLess('0.1.9', '0.2.0')).toBe(true);
    expect(versionLess('0.2.0', '0.2.0')).toBe(false);
    expect(versionLess('0.10.0', '0.2.0')).toBe(false);
    expect(versionLess('1', '0.2.0')).toBe(false);
  });

  it('an old install that never saved settings is given the model on, and no offer', async () => {
    await migrateOnUpdate('update', '0.1.0');
    const s = await loadSettings();
    expect(s.useMl).toBe(true);
    expect(s.aiOfferSeen).toBe(true);
  });

  it('does nothing for a fresh install, an update from a current version, or an existing settings object', async () => {
    await migrateOnUpdate('install', undefined);
    await migrateOnUpdate('update', AI_OPT_IN_VERSION);
    await migrateOnUpdate('update', '0.9.0');
    expect(store.settings).toBeUndefined();
    store.settings = { useMl: false, version: 3 };
    await migrateOnUpdate('update', '0.1.0');
    expect(store.settings).toEqual({ useMl: false, version: 3 });
  });
});
