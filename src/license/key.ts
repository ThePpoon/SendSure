/**
 * Public keys that verify SendSure licences, by key id (`kid` in the licence). Public by design: they can
 * only verify, never sign. The matching private key lives only in the server's secrets (LICENSE_SIGNING_KEY).
 *
 * Several keys can be trusted at once, which is what makes rotation painless:
 *   1. make a new key pair (`npx tsx scripts/license-keygen.ts`), add its public half to PRODUCTION_KEYS below;
 *   2. release the extension (devices now trust old and new keys);
 *   3. only after that, switch the server to the new private key (LICENSE_SIGNING_KEY, LICENSE_KEY_ID).
 *      Devices that sync get their licence re-signed with the new key; licences signed with the old key keep
 *      verifying offline until they expire;
 *   4. when no old licence can still be in use (they last at most one billing period + 14 days), delete the
 *      old key from this list in a later release.
 * The full procedure is in docs/LAUNCH.md ("Rotating the licence signing key").
 */

/**
 * Keys that sign real licences. Empty until the production key is made: a store build then accepts no
 * licence, which is the safe default (free protection is unaffected).
 */
export const PRODUCTION_KEYS: Record<string, string> = {};

/** The development key (its private half is in the developer's local .env). Never trusted by a production build. */
export const DEVELOPMENT_KEYS: Record<string, string> = {
  dev1: 'Nj6YOJKD0-IydQLjFpEiLpvoC4Cts2UdcHEXzIuXIcs',
};

/**
 * The keys a build trusts. WXT sets import.meta.env.MODE to "production" for store builds (`wxt build`,
 * `wxt zip`); dev, test and e2e modes also trust the development key. Where there is no import.meta.env at
 * all (the server bundle) only production keys are used, plus the server's own signing key.
 */
export function licencePublicKeys(mode: string | undefined): Record<string, string> {
  return mode && mode !== 'production' ? { ...PRODUCTION_KEYS, ...DEVELOPMENT_KEYS } : { ...PRODUCTION_KEYS };
}

export const LICENSE_PUBLIC_KEYS: Record<string, string> = licencePublicKeys((import.meta as unknown as { env?: { MODE?: string } }).env?.MODE);
