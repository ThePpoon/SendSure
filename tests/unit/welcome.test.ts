import { describe, expect, it } from 'vitest';
import { shouldOpenWelcome, WELCOME_PAGE } from '../../src/welcome';

describe('welcome page', () => {
  it('opens on a first install only', () => {
    expect(shouldOpenWelcome('install')).toBe(true);
    for (const r of ['update', 'chrome_update', 'shared_module_update']) expect(shouldOpenWelcome(r)).toBe(false);
  });
  it('is a page inside the extension', () => {
    expect(WELCOME_PAGE).toBe('welcome.html');
  });
});
