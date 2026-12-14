import { describe, expect, it } from 'vitest';
import { GRACE_DAYS, isEntitled } from '../../../server/entitlement';
import { assertStripeTestMode } from '../../../server/env';
import { formEncode, signStripePayload, verifyStripeEvent } from '../../../server/stripe';

describe('Stripe webhook signatures', () => {
  const secret = 'whsec_test';
  const body = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', data: { object: { id: 'in_1' } } });
  const now = 1_800_000_000;

  it('accepts a correct signature', async () => {
    const sig = await signStripePayload(body, secret, now);
    expect((await verifyStripeEvent(body, sig, secret, now)).id).toBe('evt_1');
  });

  it('accepts when any of several v1 signatures matches (secret rotation)', async () => {
    const good = (await signStripePayload(body, secret, now)).split(',')[1];
    expect((await verifyStripeEvent(body, `t=${now},v1=${'0'.repeat(64)},${good}`, secret, now)).id).toBe('evt_1');
  });

  it('rejects a changed body, a wrong secret, a missing header and old timestamps', async () => {
    const sig = await signStripePayload(body, secret, now);
    await expect(verifyStripeEvent(body.replace('in_1', 'in_2'), sig, secret, now)).rejects.toThrow('bad_signature');
    await expect(verifyStripeEvent(body, sig, 'whsec_other', now)).rejects.toThrow('bad_signature');
    await expect(verifyStripeEvent(body, null, secret, now)).rejects.toThrow('missing_signature');
    await expect(verifyStripeEvent(body, sig, '', now)).rejects.toThrow('missing_signature');
    await expect(verifyStripeEvent(body, 'v1=abc', secret, now)).rejects.toThrow('bad_signature_header');
    await expect(verifyStripeEvent(body, sig, secret, now + 301)).rejects.toThrow('signature_too_old');
  });

  it('ignores v0 (test-only) signatures', async () => {
    const v1 = (await signStripePayload(body, secret, now)).split('v1=')[1];
    await expect(verifyStripeEvent(body, `t=${now},v0=${v1}`, secret, now)).rejects.toThrow('bad_signature_header');
  });
});

describe('Stripe form encoding', () => {
  it('encodes nested objects and arrays the way Stripe expects', () => {
    expect(formEncode({ a: 1, b: { c: 'x y' }, items: [{ price: 'p', quantity: 2 }], skip: undefined, n: null })).toBe(
      'a=1&b%5Bc%5D=x%20y&items%5B0%5D%5Bprice%5D=p&items%5B0%5D%5Bquantity%5D=2',
    );
  });
});

describe('test mode only', () => {
  it('refuses live keys unless explicitly allowed', () => {
    expect(() => assertStripeTestMode({ STRIPE_SECRET_KEY: 'sk_test_1' })).not.toThrow();
    expect(() => assertStripeTestMode({ STRIPE_SECRET_KEY: 'sk_live_1' })).toThrow(/live/);
    expect(() => assertStripeTestMode({ STRIPE_SECRET_KEY: '' })).toThrow();
    expect(() => assertStripeTestMode({ STRIPE_SECRET_KEY: 'sk_live_1', ALLOW_LIVE_PAYMENTS: 'true' })).not.toThrow();
  });
});

describe('entitlement', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  const day = 86_400_000;
  it('active and trialing are on; canceled and unpaid are off', () => {
    expect(isEntitled({ status: 'active', past_due_since: null }, now)).toBe(true);
    expect(isEntitled({ status: 'trialing', past_due_since: null }, now)).toBe(true);
    for (const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']) expect(isEntitled({ status, past_due_since: null }, now)).toBe(false);
    expect(isEntitled(null, now)).toBe(false);
  });
  it(`past_due stays on for ${GRACE_DAYS} days after the first failure`, () => {
    const since = new Date(now - (GRACE_DAYS - 1) * day).toISOString();
    expect(isEntitled({ status: 'past_due', past_due_since: since }, now)).toBe(true);
    expect(isEntitled({ status: 'past_due', past_due_since: since }, now + 2 * day)).toBe(false);
  });
});
