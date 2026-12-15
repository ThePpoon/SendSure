# Security audit: website, API and console

Reviewed 14 December 2026 against the **OWASP Top 10 (2021)** and **OWASP ASVS 4.0 level 2**, on the
`master` branch as merged from `ton-website` (commit `1ba179d`). Scope: the static site, the console (`/app/`),
the API (`server/`, `functions/api`), the Supabase schema (`supabase/migrations`) and the build/CI setup. The
browser extension's detection logic is out of scope here (see the Security page's review table).

How: read every route, policy, grant and SQL function; wrote tests that fail on each finding before fixing it
(`tests/unit/server/security.test.ts`, `tests/unit/db/schema.test.ts`, `tests/site/csp.spec.ts`); ran
`npm audit` (read-only), a secret scan of the git history, and a real-Postgres backup/restore drill
(`npm run db:drill`). Not covered: penetration testing against production (it does not exist yet), Supabase's, Stripe's
and Cloudflare's own platforms, and a formal code review by an independent party. This document is our own
review, not a certification.

Status: **Fixed** = changed and tested in this branch. **Setting** = fixed in code/config, but a hosted
setting must be switched on by the owner (listed in `docs/LAUNCH.md`). **Accepted** = left on purpose, reason given.

## Findings, ranked

| ID | Severity | OWASP / ASVS | Finding | Status | Fixed by (backlog item) |
|---|---|---|---|---|---|
| S-01 | **High** | A01, A04 · V4.1, V4.2, V5.1 | Owners and admins could update their organisation (name, language and the buyer details printed on tax invoices) **directly from the browser** through a row-level-security policy. That path skipped API validation, left no audit trail and could not ask for a fresh sign-in. | Fixed | Migration `20261216000000_security.sql` revokes browser `UPDATE` on `orgs`; `PATCH /api/orgs/:id` validates every field, needs a fresh MFA check for buyer details and writes the audit log (items 7, 8, 9) |
| S-02 | **High** | A07 · V2.1, V2.5 | **Unconfirmed email addresses.** `enable_confirmations = false` plus `getUser` ignoring confirmation meant anyone could sign up through Supabase's public API with a victim's address (no inbox needed) and then accept an invitation addressed to the victim. | Fixed (code, `config.toml`) · **Setting** on the hosted project | `getUser` refuses an unconfirmed address (`email_unconfirmed`); `config.toml` turns confirmation on; `docs/LAUNCH.md` §13 (item 1) |
| S-03 | **High** | A07 · V2.8, V4.2 | **No second factor for the accounts that matter.** An owner's or admin's mailbox alone gave the licence key (deployable to every employee), rules, billing, and for staff the whole back office. | Fixed | TOTP via Supabase MFA, required in the API (`member()`, `staff()`), in RLS (`is_aal2()` on invites, licences, stats, audit log, member changes) and in the console (`MfaGate`); optional for members (item 2) |
| S-04 | Medium | A05 · V14.4, V14.5 | CSP allowed `style-src 'unsafe-inline'`, weakening the main defence for a console that keeps its sign-in token in `localStorage`. | Fixed | Every inline style removed; `style-src 'self'`; Playwright loads every page under the real headers and fails on any violation (item 5) |
| S-05 | Medium | A05 · V14.5, V13.2 | **CORS `*` on `/api/ext/*`**. No cookies are involved, but any web page could call sync or stats with a leaked key and read the answer. | Fixed · needs `EXTENSION_ORIGINS` set | Allowlist of the extension's own origin with `Vary: Origin`; unset = closed; foreign origins get 403 on preflight (item 9) |
| S-06 | Medium | A05 · V14.4 | **API responses had no security headers.** Cloudflare Pages applies `_headers` to static files only, not to Functions, so JSON from `/api/*` had no `nosniff`, CSP, HSTS or referrer policy. | Fixed | Headers set by the API itself on every response, errors and preflights included (items 5, 9) |
| S-07 | Medium | A04, A07 · V11.1.4, V2.2 | **No rate limits** on licence sync, stats upload, checkout, invites, key issue or organisation creation. | Fixed (per user / licence) · **Setting** (per IP) | `rate_hit()` counters keyed by user or licence id, never IP; Cloudflare and Supabase Auth limits documented in `docs/LAUNCH.md` §12 (item 6) |
| S-08 | Medium | A09 · V7.1, V7.2 | **No audit trail** of rules, keys, plan, members or billing, so an incident could not be reconstructed. | Fixed | `audit_log` (ids, counts, versions; never content), written by the API and by the member SQL functions, visible to org admins at MFA level (item 7) |
| S-09 | Medium | A02, A08 · V6.4, V10.3 | The **development licence key `dev1`** was trusted by every build, including store builds, while its private half lives in a developer's `.env`. | Fixed | Store builds trust `PRODUCTION_KEYS` only; several keys by id, rotation tested (items 3, 4) |
| S-10 | Medium | A07 · V2.1, V3.7 | **A stolen session could read the licence key**, change buyer details, open the billing portal or (now) delete the organisation, with no further check. | Fixed | Those actions need a second-factor check from the last 5 minutes (`reauth_required`; the console asks for a fresh code) (item 8) |
| S-11 | Low | A04 · V8.3 | There was no way to delete an organisation, and a naive delete would have cascaded to **issued receipts and tax invoices**, which Thai tax rules require us to keep. | Fixed | `DELETE /api/orgs/:id`: owner only, fresh MFA check, typed name, refused while the subscription still charges; invoices survive with `org_id = null` (items 7, 8) |
| S-12 | Low | A04 · V11.1 | `acceptInvite` could be called without limit (tokens are 256-bit and stored as hashes, so guessing is infeasible, but it is cheap to bound). | Fixed | 20 per hour per user |
| S-13 | Low | A06 · V14.2 | **No automated dependency or code scanning.** | Fixed | Dependabot (weekly, grouped; vite and wxt ignored on purpose) and the CodeQL workflow `.github/workflows/codeql.yml` (item 10). CodeQL is free while the repository stays public |
| S-14 | Low | A05 · — | `security.txt` expired more than a year out (RFC 9116 asks for at most one year); no vulnerability-disclosure policy beyond one paragraph. | Fixed | `Expires` 2027-11-30, `SECURITY.md`, full policy on `/security/#report` (item 10) |
| S-15 | Low | A06 · V14.2 | `npm audit`: **0 vulnerabilities in production dependencies; 13 in dev tooling** (5 critical, 3 high). All sit under `wxt`/`web-ext-run` (Firefox launcher), `vitest` or the Hugging Face eval tools, which run only on developer machines and CI, never in the shipped extension or the site. The fixes need `wxt` 0.21 or `vitest` 5 (major upgrades). | **Accepted** | Rule 4 forbids upgrading wxt/vite. Dependabot proposes vitest and other non-pinned updates; review the wxt advisories monthly (`docs/LAUNCH.md` §16) |
| S-16 | Info | A02, A08 · V3.2 | The console's sign-in token is kept in `localStorage` (Supabase default), so an XSS bug would expose it. | **Accepted** | There is no `innerHTML` of user data (React escapes; the only `dangerouslySetInnerHTML` is our own static logo SVG), and the strict CSP (S-04) now blocks injected script. A cookie-based session would add CSRF handling and a server; disclosed in the Privacy Policy |
| S-17 | Info | A08 · V10.3 | GitHub Actions were referenced by tag (`@v4`), not pinned to a commit SHA. | Fixed | Every action is pinned to a full commit SHA with its version as a comment; Dependabot's `github-actions` ecosystem (weekly) proposes updates to the SHAs |
| S-18 | Info | A05 · V14.1 | The contact-form token reused a server secret (the Supabase service-role key) as HMAC key material. | Fixed | Own secret `CONTACT_FORM_SECRET` (required by the API at start-up, in `.env.example`, generate with `openssl rand -hex 32`); tokens signed with the old key stop validating, which only makes an open form fetch a new one |

## Controls verified as sound (no change needed)

- **Hard rule 1.** No table has a column that could hold user text, files or detected values; a schema test fails if one
  appears (`no table has a column for message content…`), and another that none holds an IP address or user agent.
  `server/http.ts` never logs request bodies; errors log type and message only.
- **Stripe webhook:** signature over the raw body, 5-minute tolerance, constant-time compare, event-id idempotency, live
  events refused unless `ALLOW_LIVE_PAYMENTS=true`; Stripe keys must be `sk_test_`/`rk_test_` in test mode.
- **Invitations:** 256-bit random token, only its SHA-256 stored, 7-day expiry, bound to one address, one open invite per address.
- **Authorisation:** every org route resolves the caller's role from the database (never from the request); outsiders get 404
  so organisations cannot be probed; the last owner can never be removed or demoted; seat counts cannot go below members.
- **Injection:** the Supabase client and PostgREST parameterise everything; no string-built SQL; email templates escape
  every interpolated value; no `eval`/`innerHTML` of untrusted data on the site or console.
- **CSRF:** state-changing browser calls must come from our own origin (`checkOrigin`) and carry a bearer token; there are no cookies.
- **Secrets:** `.env` is git-ignored; the git history holds no `sk_`, `whsec_`, `re_` or JWT-shaped values; the service-role
  key is used only server-side; the browser holds the anon key.
- **SSRF:** the server fetches only fixed hosts (Supabase, Stripe, Resend). The extension's `apiBase` policy accepts only
  `https://` or `http://localhost`.
- **Licences:** Ed25519, verified offline; the server re-checks signature, row, revocation and plan on every sync.
- **Free use unchanged:** without a licence key the extension contacts no server (tests in `extension-sync.test.ts`).

## ASVS level 2: coverage summary

| Chapter | Result | Notes |
|---|---|---|
| V1 Architecture | Pass | Threat model in `docs/SendSure.md` and the Security page; trust boundaries: extension ⇄ API (licence only), console ⇄ Supabase (RLS + MFA), Stripe webhook |
| V2 Authentication | Pass after S-02, S-03, S-10 | Passwordless (email link, Google) + TOTP; no passwords stored by us; sign-in throttling is Supabase's (`[auth.rate_limit]`) |
| V3 Session management | Pass | Supabase JWT, 1 h expiry, refresh-token rotation, sign-out; no cookies; fresh-check for sensitive actions. `localStorage`: see S-16 |
| V4 Access control | Pass after S-01 | Deny by default (RLS on every table, `revoke` of client writes), role checks server-side, MFA level checked in the database too |
| V5 Validation, encoding | Pass | Every endpoint validates type, length and format (tests cover each field); JSON only, 32 KB default body limit |
| V6 Cryptography | Pass | Ed25519 (WebCrypto), HMAC-SHA-256, SHA-256, `crypto.getRandomValues`; no custom primitives; key rotation documented |
| V7 Logging | Pass after S-08 | Audit log of sensitive actions; no content logged anywhere |
| V8 Data protection | Pass | Minimal data, 13-month stats retention, 24-month audit retention, 5-year invoices, deletion path (S-11) |
| V9 Communications | Pass | HTTPS only, HSTS (API and site), TLS by Cloudflare/Supabase |
| V10 Malicious code | Partial | CodeQL and Dependabot added; Actions pinned to commit SHAs (S-13, S-17) |
| V11 Business logic | Pass after S-07, S-12 | Seat, plan and licence rules enforced server-side; idempotent webhooks and stats batches |
| V12 Files | N/A | The server accepts no uploads |
| V13 API | Pass after S-05, S-06 | JSON content type enforced, CORS allowlist, method checks, no verbose errors |
| V14 Configuration | Pass after S-04, S-06 | Strict CSP and headers, dependency scanning, secrets outside the repo; S-15 accepted |

## What needs the owner (cannot be done from the code)

1. Turn on **email confirmation** and **TOTP MFA** on the hosted Supabase project; set Auth rate limits (`docs/LAUNCH.md` §13).
2. Set `EXTENSION_ORIGINS` in Cloudflare Pages once the Chrome Web Store ID exists.
3. Create the Cloudflare rate-limiting rules (`docs/LAUNCH.md` §12): the Free plan allows one rule.
4. Generate the production licence key and add it to `PRODUCTION_KEYS`; until then a store build accepts no licences.
5. Enable GitHub's private vulnerability reporting; keep the repository public (or buy Advanced Security) for CodeQL.
6. Rehearse a restore on a hosted Supabase project and note the date (`docs/LAUNCH.md` §15).
7. Set `CONTACT_FORM_SECRET` (a new random value) in Cloudflare Pages and in `.env`.
