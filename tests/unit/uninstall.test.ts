import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../server/api';
import { formToken } from '../../server/spam';
import { uninstallUrl } from '../../src/uninstall';
import { fakeWorld, req } from './server/fakes';

describe('uninstall feedback', () => {
  it('the uninstall address is a plain page on our site with nothing in it', () => {
    const u = new URL(uninstallUrl('https://sendsure.example'));
    expect(u.pathname).toBe('/uninstall/');
    expect(u.search + u.hash + u.username).toBe('');
  });

  let w: ReturnType<typeof fakeWorld>;
  beforeEach(() => (w = fakeWorld()));
  const post = async (b: Record<string, unknown>, tokenAgeMs = 10_000) =>
    handle(req('POST', '/api/feedback', { body: { token: await formToken(w.env.SUPABASE_SERVICE_ROLE_KEY, w.clock.now - tokenAgeMs), ...b } }), w.deps);

  it('stores a reason and a short comment, and nothing else', async () => {
    const r = await post({ reason: 'slow', comment: 'ช้าไปหน่อย', extra: 'ignored', ip: '1.2.3.4' });
    expect(r.status).toBe(201);
    expect(w.db.feedbackRows).toEqual([{ reason: 'slow', comment: 'ช้าไปหน่อย', created_at: expect.any(String) }]);
  });

  it('rejects unknown reasons, needs the form token, drops bots quietly, caps the length', async () => {
    expect((await post({ reason: 'x' })).status).toBe(400);
    expect((await handle(req('POST', '/api/feedback', { body: { reason: 'slow' } }), w.deps)).status).toBe(400);
    expect((await post({ reason: 'slow', website: 'spam.example' })).status).toBe(200);
    expect((await post({ reason: 'slow' }, 500)).status).toBe(200); // too fast: pretend
    expect(w.db.feedbackRows).toHaveLength(0);
    await post({ reason: 'other', comment: 'x'.repeat(900) });
    expect(w.db.feedbackRows[0]!.comment).toHaveLength(500);
  });

  it('has a global hourly cap (no addresses to limit by) and staff-only reading', async () => {
    for (let i = 0; i < 300; i++) await post({ reason: 'slow' });
    expect((await post({ reason: 'slow' })).status).toBe(429);
    expect((await handle(req('GET', '/api/admin/feedback', { token: 'tok-owner' }), w.deps)).status).toBe(403);
    w.db.staffIds.add('u-owner');
    const r = await handle(req('GET', '/api/admin/feedback', { token: 'tok-owner' }), w.deps);
    expect(((await r.json()) as { feedback: unknown[] }).feedback).toHaveLength(300);
  });
});
