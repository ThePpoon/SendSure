import { describe, expect, it } from 'vitest';
import { MAX_WAIT_MS, MIN_WAIT_MS, MlClient, PREFETCH_MAX_CHARS, type MlClientDeps } from '../../src/content/mlClient';
import type { MlScanResponse } from '../../src/messaging/protocol';
import { detectMl, ML_CHUNK_CHARS, MlStopped, type Classifier } from '../../src/detectors/ml';

type Pending = { text: string; scanId: number; resolve: (r: MlScanResponse) => void };

function rig() {
  const sent: Pending[] = [];
  const cancelled: number[] = [];
  const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  const deps: MlClientDeps = {
    send: (m) => new Promise((resolve) => sent.push({ text: m.text, scanId: m.scanId, resolve })),
    cancel: (id) => void cancelled.push(id),
    setTimer: (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => void ((t as { live: boolean }).live = false),
    now: () => 0,
  };
  return { client: new MlClient(deps), sent, cancelled, timers };
}
const ok = (ms = 800): MlScanResponse => ({ ok: true, spans: [], ms });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('MlClient: how long to wait', () => {
  it('never less than 3 seconds, grows with the text, and is capped', () => {
    const { client } = rig();
    expect(client.timeoutMs(10)).toBe(MIN_WAIT_MS);
    expect(client.timeoutMs(2000)).toBeGreaterThan(client.timeoutMs(200));
    expect(client.timeoutMs(2_000_000)).toBe(MAX_WAIT_MS);
  });

  it('a 2000-character paste is no longer given the 3 seconds that made it fail (it needs ~2.5-7 s)', () => {
    const { client } = rig();
    expect(client.timeoutMs(2000)).toBeGreaterThan(7000);
  });

  it('learns this device\'s speed: a fast device waits less than the default estimate', () => {
    const { client, sent } = rig();
    const before = client.timeoutMs(4000);
    for (let i = 0; i < 4; i++) {
      const text = 'x'.repeat(1000 + i); // different texts, each a real scan
      void client.scan(text, 0.5);
      sent[sent.length - 1]!.resolve(ok(600 + 1000 * 1.2)); // 1.2 ms per character beyond the fixed cost
    }
    return tick().then(() => expect(client.timeoutMs(4000)).toBeLessThan(before));
  });

  it('flags only the slow scans for the "checking…" pill', () => {
    const { client } = rig();
    expect(client.isSlow(20)).toBe(false);
    expect(client.isSlow(2000)).toBe(true);
  });
});

describe('MlClient: pre-scan, cache and sharing', () => {
  it('a pre-scan at typing pause is the answer at Enter: one request for the same text', async () => {
    const { client, sent } = rig();
    client.prefetch('โทร 081-555-0142', 0.5);
    const p = client.scan('โทร 081-555-0142', 0.5);
    expect(sent).toHaveLength(1);
    sent[0]!.resolve(ok());
    expect((await p).ok).toBe(true);
    // and once more at the next Enter with the same text: still cached
    expect((await client.scan('โทร 081-555-0142', 0.5)).ok).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('a different threshold or text is a different scan', () => {
    const { client, sent } = rig();
    void client.scan('abc', 0.5);
    void client.scan('abc', 0.7);
    void client.scan('abd', 0.7);
    expect(sent).toHaveLength(3);
  });

  it('typing on supersedes the pending pre-scan and cancels it in the offscreen page', () => {
    const { client, sent, cancelled } = rig();
    client.prefetch('first draft', 0.5);
    client.prefetch('first draft, more words', 0.5);
    expect(sent).toHaveLength(2);
    expect(cancelled).toEqual([sent[0]!.scanId]);
  });

  it('does not pre-scan empty text or text longer than the pre-scan limit', () => {
    const { client, sent } = rig();
    client.prefetch('   ', 0.5);
    client.prefetch('x'.repeat(PREFETCH_MAX_CHARS + 1), 0.5);
    expect(sent).toHaveLength(0);
  });

  it('errors and cancellations are not cached: the next ask scans again', async () => {
    const { client, sent } = rig();
    const p = client.scan('hello', 0.5);
    sent[0]!.resolve({ ok: false, error: 'cancelled' });
    expect((await p).ok).toBe(false);
    void client.scan('hello', 0.5);
    expect(sent).toHaveLength(2);
  });
});

describe('MlClient: giving up', () => {
  it('after the wait it returns "timeout" (so the rules-only note appears) and cancels the scan nobody waits for', async () => {
    const { client, sent, cancelled, timers } = rig();
    const p = client.scan('x'.repeat(500), 0.5);
    expect(timers[0]!.ms).toBe(client.timeoutMs(500));
    timers[0]!.fn();
    const res = await p;
    expect(res).toEqual({ ok: false, error: 'timeout' });
    expect(cancelled).toEqual([sent[0]!.scanId]);
    // a later scan of the same text starts fresh instead of waiting on the abandoned one
    void client.scan('x'.repeat(500), 0.5);
    expect(sent).toHaveLength(2);
  });

  it('clears its timer when the answer arrives in time', async () => {
    const { client, sent, timers, cancelled } = rig();
    const p = client.scan('hi', 0.5);
    sent[0]!.resolve(ok());
    await p;
    expect(timers[0]!.live).toBe(false);
    expect(cancelled).toEqual([]);
  });
});

describe('detectMl: chunks that can be cancelled', () => {
  const classify: Classifier = async () => [];

  it('cuts long text into short chunks (so one scan never holds the offscreen page for more than a couple of seconds)', async () => {
    const sizes: number[] = [];
    await detectMl(classify, 'word '.repeat(2000), 0.5, { onChunk: (chars) => sizes.push(chars) });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(ML_CHUNK_CHARS);
    expect(sizes.length).toBeGreaterThan(5);
  });

  it('stops between chunks when told to, and lets the page breathe after each chunk', async () => {
    let calls = 0;
    let yields = 0;
    await expect(
      detectMl(async () => (calls++, []), 'word '.repeat(2000), 0.5, {
        shouldStop: () => calls >= 2,
        yieldToEventLoop: async () => void yields++,
      }),
    ).rejects.toBeInstanceOf(MlStopped);
    expect(calls).toBe(2);
    expect(yields).toBe(2);
  });

  it('keeps spans at their original offsets across chunks', async () => {
    const text = 'a '.repeat(1200) + 'Thaddeus Okonkwo ' + 'b '.repeat(1200);
    const at = text.indexOf('Thaddeus');
    const spans = await detectMl(
      async (chunk) => {
        const i = chunk.indexOf('Thaddeus Okonkwo');
        return i < 0 ? [] : [{ entity_group: 'private_person', score: 0.99, word: 'Thaddeus Okonkwo', start: i, end: i + 16 }];
      },
      text,
      0.5,
    );
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual(['Thaddeus Okonkwo']);
    expect(spans[0]!.start).toBe(at);
  });
});
