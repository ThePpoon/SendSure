import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adapterFor, SITES } from '../../src/sites/sites';

describe('site adapters', () => {
  it('route each host to its own adapter, and only supported hosts', () => {
    expect(adapterFor('copilot.microsoft.com')?.id).toBe('copilot');
    expect(adapterFor('www.perplexity.ai')?.id).toBe('perplexity');
    expect(adapterFor('perplexity.ai')?.id).toBe('perplexity');
    expect(adapterFor('chat.deepseek.com')?.id).toBe('deepseek');
    expect(adapterFor('www.deepseek.com')).toBeNull();
    expect(adapterFor('evil-copilot.microsoft.com.example.org')).toBeNull();
    expect(adapterFor('example.com')).toBeNull();
  });

  it('has unique ids, and a prompt box selector for every AI chat', () => {
    expect(new Set(SITES.map((s) => s.id)).size).toBe(SITES.length);
    for (const s of SITES.filter((x) => x.kind === 'ai')) expect(s.composerSelectors.length, s.id).toBeGreaterThan(0);
  });

  it('every adapter\'s host is in the manifest (host permission, content script and font access), so no site is half-added', () => {
    const wxt = readFileSync('wxt.config.ts', 'utf8');
    const content = readFileSync('entrypoints/content/index.tsx', 'utf8');
    for (const s of SITES) {
      const host = ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'perplexity.ai', 'chat.deepseek.com', 'facebook.com', 'instagram.com', 'messenger.com'].find((h) => s.matches(h) || s.matches(`www.${h}`));
      expect(host, `${s.id} has a known host`).toBeTruthy();
      expect(wxt, `${s.id} in wxt.config.ts`).toContain(host!);
      expect(content, `${s.id} in the content script's matches`).toContain(host!);
    }
  });
});
