import { describe, expect, it } from 'vitest';
import { clearPerf, numbersOnly, perf, perfEntries, timed } from '../../src/perf';

describe('timing log: numbers only, never content', () => {
  it('drops anything that is not a finite number, even if a caller passes it by mistake', () => {
    const smuggled = { chars: 12, secret: '081-555-0142', name: 'สมชาย', nested: { a: 1 }, nan: NaN, inf: Infinity, ok: 3.14159 } as unknown as Record<string, number>;
    expect(numbersOnly(smuggled)).toEqual({ chars: 12, ok: 3.1 });
  });

  it('keeps a bounded ring and a short stage name', () => {
    clearPerf();
    for (let i = 0; i < 300; i++) perf('s'.repeat(100), i, { i });
    const all = perfEntries();
    expect(all).toHaveLength(200);
    expect(all[0]!.stage.length).toBeLessThanOrEqual(40);
    expect(JSON.stringify(all)).not.toMatch(/[ก-๙]/);
  });

  it('times an async step and still records it when the step throws', async () => {
    clearPerf();
    await expect(timed('boom', async () => Promise.reject(new Error('x')), { chars: 5 })).rejects.toThrow('x');
    expect(perfEntries().at(-1)).toMatchObject({ stage: 'boom', meta: { chars: 5 } });
  });
});
