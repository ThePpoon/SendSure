/**
 * Public keys that sign SendSure licences, by key id. Public by design: they can only verify, not sign.
 * The matching private key lives only in the server's secrets (LICENSE_SIGNING_KEY).
 *
 * dev1 is the development key (its private half is in the developer's local .env). Before launch, make a
 * production key with `npx tsx scripts/license-keygen.ts`, add it here, and remove dev1.
 */
export const LICENSE_PUBLIC_KEYS: Record<string, string> = {
  dev1: 'Nj6YOJKD0-IydQLjFpEiLpvoC4Cts2UdcHEXzIuXIcs',
};
