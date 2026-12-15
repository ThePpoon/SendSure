import type { Settings } from './settings';

/**
 * Whether SendSure is protecting this page right now, and if not, why. Three things can switch it off: the master
 * switch (`active`), a timed pause (`pausedUntil`, from "pause 10 minutes" or the keyboard shortcut) and a per-site
 * switch (`siteOff`). One function, used by the content script, the toolbar badge, the popup and the shortcut, so they
 * can never disagree about it.
 */
export const PAUSE_MS = 10 * 60_000;

export type PauseSettings = Pick<Settings, 'active' | 'pausedUntil' | 'siteOff'>;
export type PauseState = { on: true } | { on: false; why: 'off' | 'timed' | 'site'; until?: number };

export function pauseState(s: PauseSettings, siteId: string | null, now: number): PauseState {
  if (!s.active) return { on: false, why: 'off' };
  if (s.pausedUntil > now) return { on: false, why: 'timed', until: s.pausedUntil };
  if (siteId && s.siteOff.includes(siteId)) return { on: false, why: 'site' };
  return { on: true };
}

export const isProtecting = (s: PauseSettings, siteId: string | null, now: number): boolean => pauseState(s, siteId, now).on;

/** Protection is off everywhere for now (master switch or timed pause), whatever the site. */
export const isPausedEverywhere = (s: PauseSettings, now: number): boolean => !s.active || s.pausedUntil > now;

/**
 * The keyboard shortcut: pauses for 10 minutes, and pressed again resumes at once. A pause that ends by itself, so
 * one press can never leave a person unprotected by accident for days.
 */
export function togglePatch(s: PauseSettings, now: number): Partial<Settings> {
  return isPausedEverywhere(s, now) ? { active: true, pausedUntil: 0 } : { pausedUntil: now + PAUSE_MS };
}

export const resumePatch = (): Partial<Settings> => ({ active: true, pausedUntil: 0 });
export const pauseForPatch = (now: number, ms = PAUSE_MS): Partial<Settings> => ({ pausedUntil: now + ms });
export const setSiteOffPatch = (s: PauseSettings, siteId: string, off: boolean): Partial<Settings> => ({
  siteOff: off ? [...new Set([...s.siteOff, siteId])] : s.siteOff.filter((x) => x !== siteId),
});

/** "7 min" / "7 นาที": whole minutes left, at least 1. */
export const minutesLeft = (until: number, now: number): number => Math.max(1, Math.ceil((until - now) / 60_000));
