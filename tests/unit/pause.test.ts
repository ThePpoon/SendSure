import { describe, expect, it } from 'vitest';
import { isPausedEverywhere, isProtecting, minutesLeft, pauseForPatch, pauseState, PAUSE_MS, resumePatch, setSiteOffPatch, togglePatch } from '../../src/storage/pause';

const NOW = 1_800_000_000_000;
const base = { active: true, pausedUntil: 0, siteOff: [] as string[] };

describe('pause: is SendSure protecting this page right now?', () => {
  it('yes when the master switch is on, no pause is running and the site is not switched off', () => {
    expect(pauseState(base, 'chatgpt', NOW)).toEqual({ on: true });
  });

  it('no when the master switch is off', () => {
    expect(pauseState({ ...base, active: false }, 'chatgpt', NOW)).toEqual({ on: false, why: 'off' });
  });

  it('no during a timed pause, and yes again the moment it ends (no timer needed)', () => {
    const s = { ...base, pausedUntil: NOW + 5 * 60_000 };
    expect(pauseState(s, 'claude', NOW)).toEqual({ on: false, why: 'timed', until: NOW + 5 * 60_000 });
    expect(isProtecting(s, 'claude', NOW + 5 * 60_000)).toBe(true);
    expect(isProtecting(s, 'claude', NOW + 5 * 60_000 - 1)).toBe(false);
  });

  it('a per-site switch affects only that site', () => {
    const s = { ...base, siteOff: ['facebook'] };
    expect(pauseState(s, 'facebook', NOW)).toEqual({ on: false, why: 'site' });
    expect(isProtecting(s, 'chatgpt', NOW)).toBe(true);
    expect(isProtecting(s, null, NOW)).toBe(true); // a page that is not a supported site
  });

  it('the master switch and the timed pause are reported before the per-site switch', () => {
    expect(pauseState({ active: false, pausedUntil: 0, siteOff: ['chatgpt'] }, 'chatgpt', NOW)).toMatchObject({ why: 'off' });
    expect(pauseState({ active: true, pausedUntil: NOW + 1, siteOff: ['chatgpt'] }, 'chatgpt', NOW)).toMatchObject({ why: 'timed' });
  });
});

describe('pause: the keyboard shortcut and the buttons', () => {
  it('the shortcut pauses for 10 minutes, and pressed again resumes at once', () => {
    const first = togglePatch(base, NOW);
    expect(first).toEqual({ pausedUntil: NOW + PAUSE_MS });
    const paused = { ...base, ...first };
    expect(isPausedEverywhere(paused, NOW + 1000)).toBe(true);
    const second = togglePatch(paused, NOW + 1000);
    expect(second).toEqual({ active: true, pausedUntil: 0 });
    expect(isProtecting({ ...paused, ...second }, 'chatgpt', NOW + 1000)).toBe(true);
  });

  it('the shortcut also turns a switched-off SendSure back on', () => {
    expect(togglePatch({ ...base, active: false }, NOW)).toEqual({ active: true, pausedUntil: 0 });
  });

  it('a pause that has already ended counts as running, so the next press pauses again', () => {
    expect(togglePatch({ ...base, pausedUntil: NOW - 1 }, NOW)).toEqual({ pausedUntil: NOW + PAUSE_MS });
  });

  it('per-site patches add and remove one site without duplicates', () => {
    const on = setSiteOffPatch(base, 'claude', true);
    expect(on.siteOff).toEqual(['claude']);
    expect(setSiteOffPatch({ ...base, ...on }, 'claude', true).siteOff).toEqual(['claude']);
    expect(setSiteOffPatch({ ...base, siteOff: ['claude', 'gemini'] }, 'claude', false).siteOff).toEqual(['gemini']);
  });

  it('resume and pause-for patches, and whole minutes left', () => {
    expect(resumePatch()).toEqual({ active: true, pausedUntil: 0 });
    expect(pauseForPatch(NOW, 60_000)).toEqual({ pausedUntil: NOW + 60_000 });
    expect(minutesLeft(NOW + 61_000, NOW)).toBe(2);
    expect(minutesLeft(NOW + 1, NOW)).toBe(1);
  });
});
