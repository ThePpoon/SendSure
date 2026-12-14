/**
 * Makes an Ed25519 key pair for signing licences.
 *
 *   npx tsx scripts/license-keygen.ts [kid]
 *
 * Prints:
 *   LICENSE_SIGNING_KEY  private key (PKCS#8, base64)  → .env / Cloudflare secret ONLY, never commit
 *   LICENSE_KEY_ID       the key id
 *   public key           → add to PRODUCTION_KEYS in src/license/key.ts (built into the extension) and rebuild
 *
 * Rotation: add the new public key next to the old one, ship the extension, then switch the server to the
 * new private key. Licences signed with the old key keep verifying until they expire. Full steps:
 * docs/LAUNCH.md, "Rotating the licence signing key".
 *
 * The key id must be unique and never reused (it is in every licence): the default is k<today>.
 */
import { b64url } from '../src/license/license';

const kid = process.argv[2] ?? `k${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));

console.log(`LICENSE_SIGNING_KEY=${Buffer.from(pkcs8).toString('base64')}`);
console.log(`LICENSE_KEY_ID=${kid}`);
console.log(`\nsrc/license/key.ts (PRODUCTION_KEYS):  ${kid}: '${b64url(raw)}',`);
