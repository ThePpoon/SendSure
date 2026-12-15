# Launch checklist

Everything that has to change between the local test setup and real customers. Work top to bottom; each item
says where the setting lives. Nothing here is needed for local development.

Free use of the extension never depends on any of this: without a licence key it makes no network requests
except the optional AI-model download.

---

## 1. Licence signing key (replace `dev1`)

`dev1` is a development key. Its private half sits in a developer's `.env`, so it must never sign real licences.

1. Generate the production key on a trusted machine:
   ```
   npx tsx scripts/license-keygen.ts prod1
   ```
2. Put the **private** key and the key id in the production secrets only (Cloudflare Pages → Settings →
   Environment variables, type *Secret*): `LICENSE_SIGNING_KEY`, `LICENSE_KEY_ID=prod1`. Never commit it,
   never put it in `.env.example`.
3. Put the **public** key in `PRODUCTION_KEYS` in `src/license/key.ts` as `prod1`. Store builds
   (`npm run build`, `npm run zip`) already ignore the development key `dev1`, so a store extension trusts
   only `PRODUCTION_KEYS` (empty until you add this line: it accepts no licence at all until then).
4. Rebuild and publish the extension (`npm run build`), deploy the API.
5. Keep a backup of the private key somewhere offline (password manager / vault). Losing it means every
   licence must be re-issued after shipping a new public key.

Rotation later: see §11, "Rotating the licence signing key".

## 2. Real domain (replace `sendsure.example`)

| Where | What |
|---|---|
| `site/config.ts` | `url`, and the `contactEmail`, `salesEmail`, `privacyEmail`, `securityEmail` addresses |
| `src/team/store.ts` | `DEFAULT_API_BASE`, where extensions with a licence sync (rebuild the extension) |
| `site/public/.well-known/security.txt` | contact, canonical, policy and acknowledgments URLs. **Renew `Expires` every year** (RFC 9116 asks for at most one year ahead; it is set to 2027-11-30) |
| `SECURITY.md` | the contact address |
| `public/managed_schema.json` | the example URL in the `apiBase` description |
| `server/email.ts` | the fallback `from` address |
| Production env vars | `SITE_URL`, `EMAIL_FROM`, `SALES_INBOX` |

Check nothing is left: `git grep -n "sendsure\.example" -- ':!tests'`.

## 3. Hosting: Supabase project and Cloudflare Pages

1. **Supabase:** create a project (region: Singapore is closest to Thailand). Apply the schema with
   `npx supabase link --project-ref <ref>` then `npx supabase db push`.
2. Supabase → Authentication → URL configuration: Site URL `https://<domain>/app/`, redirect URLs
   `https://<domain>/app/` and `https://<domain>/en/app/`.
3. Supabase → Authentication → SMTP: set a custom SMTP server (Resend, see §6). Supabase's built-in mailer
   sends only a few emails an hour, which isn't enough for sign-in links.
4. **Cloudflare Pages:** build command `npm run site:build`, output `site/dist`. The API is
   `functions/api/[[path]].ts`. Set every variable from `.env.example` (secrets as *Secret*; generate `CONTACT_FORM_SECRET` with `openssl rand -hex 32`), plus
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the build. Set **`EXTENSION_ORIGINS`** to
   `chrome-extension://<extension id>` (the ID Chrome Web Store gives you; separate several with commas, e.g.
   a staging build). With it empty, the extension's sync and stats calls are refused by browsers (CORS).
   Leave `ALLOW_LIVE_PAYMENTS` unset until §4.
5. **Rate limits per IP address:** these must be set in Cloudflare, see §12. The API itself never stores IP
   addresses (see `server/spam.ts`), so it limits per user or licence only.
6. **Daily job:** GitHub → repository Settings → Secrets and variables → Actions → add
   `SENDSURE_API_URL` (`https://<domain>`) and `CRON_SECRET` (the same value as the API's). The workflow
   `.github/workflows/daily-jobs.yml` then calls `POST /api/cron/daily` every day at 09:00 Bangkok time.
   Run it once by hand (Actions → Daily jobs → Run workflow) and check it's green. Note: GitHub pauses
   scheduled workflows in repositories with no activity for 60 days; re-enable it if that happens.

## 4. Stripe live mode

Test mode is enforced in code: the API refuses `sk_live_` keys unless `ALLOW_LIVE_PAYMENTS=true`.

1. Activate the Stripe account (business details, Thai bank account for payouts).
2. Settings → Payment methods: turn on Cards and **PromptPay**.
3. Settings → Billing → Customer portal: allow updating payment methods and viewing invoices. Seat changes
   and cancellation go through the console, so you can leave those off in the portal.
4. Settings → Public details: statement descriptor (e.g. `SENDSURE`), support email, logo.
5. If VAT-registered: create a 7 % tax rate (inclusive) and set `STRIPE_TAX_RATE_ID`; also set
   `vatRegistered: true` in `site/config.ts` so documents become tax invoices. Ask the accountant first (§9).
6. Create the live product and prices from `site/config.ts`, with the live key only in your shell:
   ```
   STRIPE_SECRET_KEY=sk_live_… ALLOW_LIVE_PAYMENTS=true npm run stripe:setup
   ```
   It writes the live price ids into `.env`. Copy them to the production env vars, then put your test
   values back in `.env` (or run the script once more with the test key).
7. Developers → Webhooks → Add endpoint: URL `https://<domain>/api/stripe/webhook`, **API version
   `2025-08-27.basil`** (the version the API is written for), events:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`,
   `invoice.paid`, `invoice.payment_failed`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
8. Production env: `STRIPE_SECRET_KEY=sk_live_…`, `ALLOW_LIVE_PAYMENTS=true`.
9. In `site/config.ts` set `pricing.paidPlansLive: true` so the pricing page sells instead of asking for
   early access.
10. Do one real purchase with your own card at 1 seat, check the receipt, then refund it from the dashboard.

## 5. Google sign-in

**Local (optional):**

1. Google Cloud Console → APIs & Services → OAuth consent screen: app name "SendSure", your support email,
   scopes `openid`, `email`, `profile`. While testing, keep it in *Testing* and add your own Google account
   as a test user.
2. Credentials → Create credentials → OAuth client ID → type *Web application*.
   - Authorized JavaScript origins: `http://localhost:5180`
   - Authorized redirect URI (exactly): `http://127.0.0.1:54321/auth/v1/callback`
3. Put the client ID and secret in the **project-root** `.env` as `SUPABASE_AUTH_GOOGLE_CLIENT_ID` and
   `SUPABASE_AUTH_GOOGLE_SECRET` (`supabase/config.toml` reads them from there).
4. Restart Supabase: `npm run db:stop && npm run db:start`. The console's "Continue with Google" then works.

**Production:**

1. Make a separate OAuth client (or add to the same one):
   - Authorized JavaScript origins: `https://<domain>`
   - Authorized redirect URI (exactly): `https://<project-ref>.supabase.co/auth/v1/callback`
     (or `https://<your custom auth domain>/auth/v1/callback` if you set up a Supabase custom domain)
2. Supabase dashboard → Authentication → Providers → Google: enable, paste client ID and secret.
3. OAuth consent screen: add the privacy-policy and terms URLs and your domain, then **Publish app**. With
   only `openid/email/profile` Google doesn't require a security review, but branding verification can take
   a few days.

## 6. Email (Resend)

Until `RESEND_API_KEY` is set the API only logs the recipient and subject of each email (welcome, invites,
receipts, expiry notices) to the console. Nothing is sent.

1. Sign up at resend.com → Domains → Add domain (`<domain>`, or a subdomain like `mail.<domain>`).
2. Add the DNS records it shows (SPF `TXT`, DKIM `TXT`, and optionally DMARC
   `_dmarc TXT "v=DMARC1; p=none; rua=mailto:<you>"`) at your DNS host. Wait until Resend shows *Verified*.
3. API Keys → Create API key, permission *Sending access*, limited to that domain.
4. Set `RESEND_API_KEY`, `EMAIL_FROM="SendSure <no-reply@<domain>>"` and `SALES_INBOX=<sales address>`, in
   `.env` locally (restart `npm run api:dev`) and in the production env vars.
5. For Supabase sign-in emails (§3.3) use Resend's SMTP: host `smtp.resend.com`, port `465`, user `resend`,
   password = an API key, sender = the same `no-reply@<domain>`.
6. Test: create an organisation in the console and check the welcome email arrives and isn't in spam.

## 7. Prices and seller details

`site/config.ts`:

- `pricing.teamMonthly` / `teamYearly`: currently a **test price** (฿300 / ฿250 per user per month). After
  changing, run `npm run stripe:setup` (test) and the live command in §4.6. It creates new prices and moves the
  lookup keys; existing subscribers stay on their old price until changed in Stripe.
- `seller`: legal name (Thai and English), registered address, tax ID, branch. These are printed on every
  receipt and tax invoice.
- `legalEffectiveDate`: the date the legal pages take effect.
- `chromeWebStoreUrl`: the store listing, once published.

Check no placeholder is left: `git grep -n "\[[A-Z ]*\]" site/config.ts`. Placeholders render visibly in
brackets on the site.

## 8. Legal review

Have a lawyer familiar with Thailand's PDPA review, against what the code actually does:

- Privacy policy (`site/pages/legal/PrivacyPolicy.tsx`): the Team-plan section (licence sync sends only the
  key; opt-in stats send date + data type + count), the retention table (stats 13 months), processors
  (Supabase, Stripe, Resend, Cloudflare) and cross-border transfers.
- Terms of service and refund policy: seat changes are charged pro rata, cancellation takes effect at period
  end, and 14 days of grace apply after a failed payment.
- The DPA / data-processing terms Enterprise customers will ask for.

## 9. Accountant

- Whether and when to register for VAT (threshold ฿1.8M a year). This decides `vatRegistered`, the tax rate
  in Stripe (§4.5), and whether documents are receipts or full tax invoices (ใบกำกับภาษีเต็มรูป).
- Check a sample receipt / tax invoice from the console (Billing → receipts) for the required fields and
  numbering (`RC-YYYY-NNNNNN` / tax invoice series).
- Withholding tax: Thai companies may deduct 3 % on service payments. Decide how to handle 50 ทวิ
  certificates for card and PromptPay payments.
- Stripe fees and THB payouts in the books.

## 10. Before announcing

- [ ] Everything in §11–§14 done: signing key, rate limits, Supabase auth settings, backups
- [ ] `docs/SECURITY-AUDIT.md`: every finding is *fixed* or has an owner and a date

- [ ] `npm test`, `npm run build`, `npm run site:build` pass on the release commit
- [ ] Extension published on the Chrome Web Store with the production licence key (no `dev1`)
- [ ] A real purchase → licence → extension sync → stats round trip on production
- [ ] Back-office staff rows added: `insert into public.staff (user_id) select id from auth.users where email = '<you>';`
- [ ] Footer and privacy page still true ("No cookies. No analytics.")

## 11. Rotating the licence signing key

Several public keys can be trusted at once (`PRODUCTION_KEYS` in `src/license/key.ts`, by key id), so the key
that signs licences can change without breaking licences already in use. Routine rotation (yearly), or at once
if the private key may have leaked:

1. **Make the new pair** on a trusted machine: `npx tsx scripts/license-keygen.ts prod2`. The key id is in
   every licence, so never reuse one.
2. **Ship the public key first:** add `prod2: '…'` to `PRODUCTION_KEYS` (keep `prod1`), run `npm test`, build
   and publish the extension. Chrome updates extensions within hours to a day or two. Until most devices have
   updated, do **not** switch the server.
3. **Switch the server:** set `LICENSE_SIGNING_KEY` (new private key) and `LICENSE_KEY_ID=prod2` in Cloudflare
   Pages (secrets) and redeploy. From now on new and renewed licences are signed with `prod2`; whenever a
   device syncs it is handed its licence re-signed with `prod2`. An extension that does not know `prod2` yet
   keeps using its old licence (tested: `extension-sync.test.ts`, "a renewal signed by a key this extension
   does not know yet never replaces a working licence").
4. **Retire the old key** in a later release, once no licence signed by it can still be in use. Licences last
   at most one billing period + 14 days, and every sync renews them, so wait at least 45 days after step 3
   and check Stats in the back office that devices are still syncing.
5. **If `prod1` leaked** (someone could forge licences): do steps 1–3 the same day, then remove `prod1` from
   `PRODUCTION_KEYS` immediately in an extension release (forged licences stop verifying once devices update),
   and use "Rotate" in each organisation's console only if its own key leaked.

Revoking a single organisation's key does not need any of this: Console → Deploy → "Rotate" or "Revoke all
keys". The server then refuses that key's syncs (`revoked`); devices keep the rules they already have and the
old key still verifies offline until it expires, which is by design (the extension never needs a server).

## 12. Rate limits: what to set in Cloudflare and Supabase

The API limits per **user, licence or organisation id** (table `rate_limits`, no addresses). Limits per
**IP address** are set at the edge, because we store no IPs.

| Where | Limit | Set by |
|---|---|---|
| API, per user | checkout 10/h · billing changes 30/h · invites 30/h · rules saves 60/h · licence key 20/h · new organisations 5/day | built in (`server/api.ts`, `server/team.ts`) |
| API, per licence | extension sync 30/h · stats upload 30/h | built in |
| Contact form | 3 per address per day, links, honeypot, timing | built in (`server/spam.ts`) |
| Sign-in (Supabase Auth) | emails 4/h (raise it once custom SMTP is set), sign-ups and sign-ins 30 per 5 min per IP, token checks 30 per 5 min per IP | `supabase/config.toml` `[auth.rate_limit]` locally; **hosted: Supabase dashboard → Authentication → Rate Limits** (set the same numbers) |
| Everything per IP | see the rules below | **you, in Cloudflare** |

**Cloudflare rules** (Dashboard → Security → WAF → Rate limiting rules; "Block" for the period shown):

1. `Contact form`: `(http.request.uri.path eq "/api/contact" and http.request.method eq "POST")`, 5 requests per 10 minutes per IP.
2. `Extension calls`: `(starts_with(http.request.uri.path, "/api/ext/"))`, 60 per minute per IP. A company office shares one IP, so keep this generous.
3. `Checkout`: `(http.request.uri.path contains "/billing/checkout")`, 10 per 10 minutes per IP.
4. `API general`: `(starts_with(http.request.uri.path, "/api/"))`, 300 per minute per IP.

The **Free plan allows only one rate-limiting rule with a 10-second period**: put the contact form first and
upgrade (a paid plan) when you want the others; until then rely on the per-user and per-licence limits above.
Also turn on Cloudflare "Bot Fight Mode" if you see automated sign-up abuse. Check the numbers against real
traffic after launch.

## 13. Supabase settings that the code relies on

Set these on the hosted project (they are in `supabase/config.toml` for local development):

- Authentication → Providers → Email: **Confirm email ON** (nobody can use an invite meant for someone else).
- Authentication → Multi-Factor: **TOTP enrol and verify ON**. The console requires it for owners, admins and staff.
- Authentication → Rate Limits: as in §12.
- Authentication → Sessions: access-token lifetime 3600 s (default). Do not raise it: "sign in again" prompts rely on short tokens.
- Never put the **service-role key** anywhere except Cloudflare secrets. The browser has only the anon key.
- Database → Backups: see §15.

## 14. Incident response plan

Applies to anything that could expose accounts, billing data, licence keys, the contact-form inbox or the
signing key, or that makes the service misbehave. (User text, files and detected values never reach our
servers, so a breach of our systems cannot expose them. Say so, accurately, in every notice.)

**Roles** (fill in names before launch): *Incident lead* decides and keeps the log; *Communications* talks to
customers and authorities; *Engineer* investigates and fixes. One person can hold all three while the team is small.

**1. Detect and report.** Sources: security@ mailbox, Stripe/Supabase/Cloudflare alerts, GitHub CodeQL and
Dependabot alerts, customer reports, the audit log (Console → Activity) showing unexpected actions. Anyone who
suspects an incident tells the incident lead at once. Open a private incident log (a dated document) and write
down every step and the time it happened: you will need it for the notification.

**2. Contain** (first hour). Pick what applies:
- *A staff or customer account is compromised:* remove the user's sessions in Supabase (Authentication → Users →
  the user → Sign out everywhere / delete factors), reset their MFA, then check Console → Activity for what they did.
- *A customer's licence key leaked:* Console → Deploy → "Rotate" (or the back office), which revokes every older key.
- *The signing key leaked:* §11, step 5.
- *A secret leaked* (Stripe, Resend, service-role, cron secret): rotate it at the provider, update Cloudflare
  secrets, redeploy. Stripe webhook secret: roll it in the Stripe dashboard.
- *The API is abused:* tighten the Cloudflare rules in §12; as a last resort, set the Pages project to maintenance.
- *Bad data written or deleted:* stop writes, then restore (§15).

**3. Assess** (within 24 hours). Which data, whose, how many people, since when, is it still happening? Categories we
hold: account email addresses, organisation and billing details (names, tax IDs, addresses), receipts, licence
IDs, rules written by admins (can contain project names), content-free stats, the contact-form inbox. Decide
whether it is *likely to result in a risk to the rights and freedoms of individuals* (PDPA s.37(4)).

**4. Notify.** Under Thailand's PDPA (s.37(4) and the PDPC's breach-notification rules):
- If the breach is likely to risk individuals' rights and freedoms: notify the **Office of the Personal Data
  Protection Committee (PDPC) without delay and within 72 hours** of becoming aware of it, where feasible. The
  72 hours start when we are *aware*, not when the investigation ends; send what you know and add details later.
  Use the PDPC's notification channel and keep the receipt.
- If the risk is **high**: also tell the affected people **without delay**, with the remedial steps.
- If our customers are the controllers of the data in question (for example their member lists), tell them
  immediately so they can meet their own duties.
- Notice contents: what happened and when; categories and approximate number of people and records; likely
  consequences; what we have done and are doing; a contact (the privacy address).
- Keep a record of every breach, notified or not, and the reason for not notifying. *Have a Thai lawyer confirm
  the current PDPC form and channel before launch; this plan is not legal advice.*

**5. Recover and learn.** Fix the cause, rotate anything that touched it, restore if needed (§15), add a test so
it cannot recur, and write a short post-mortem (what, why, what changed) within 5 working days. Update
`docs/SECURITY-AUDIT.md` if it was a code weakness.

**Drill once a year**: pick a scenario (a leaked key, a deleted table), walk this plan, and run `npm run db:drill`.

## 15. Backups and restore

**What exists:** the database (Supabase Postgres) holds accounts, organisations, subscriptions, receipts,
licences, rules, stats and the audit log. Nothing else needs backing up: the code is in git, secrets are in
Cloudflare, user content never reaches us.

1. **Supabase's own backups:** Project → Database → Backups. Daily backups are included on the Pro plan
   (7 days); point-in-time recovery is a **paid add-on**. The free plan has no backups, so do not launch on the
   free plan. Confirm the plan and that the backup list is not empty.
2. **Your own copy** (independent of Supabase, weekly and before any risky change): a custom-format dump of the
   `public` schema, plus `auth.users` because members point to it:
   ```
   pg_dump "$DATABASE_URL" -Fc --no-owner -n public -f public-$(date +%F).dump
   pg_dump "$DATABASE_URL" -Fc --no-owner -t auth.users -f users-$(date +%F).dump
   ```
   `DATABASE_URL` is Project → Connect → connection string (use the direct or session-pooler one, with the
   database password). Store the files encrypted, off the machine (they hold billing details and email addresses),
   and delete copies older than 90 days. Never commit them.
3. **Restore into a new project** (or after dropping the damaged data), in this order:
   ```
   # new Supabase project, empty. auth.users first (data only), then public (schema, policies, grants and data):
   pg_restore --data-only -d "$NEW_DATABASE_URL" users-DATE.dump
   psql "$NEW_DATABASE_URL" -c 'drop schema public cascade'
   pg_restore --no-owner -d "$NEW_DATABASE_URL" public-DATE.dump
   psql "$NEW_DATABASE_URL" -c 'grant usage on schema public to anon, authenticated, service_role'
   ```
   Then: point `SUPABASE_URL`, the two keys and the `VITE_*` values at the new project, redeploy, re-apply §13, and
   check Console → Activity. Users must be restorable first: restoring `auth.users` alone does not restore
   passwords or factors (we use email links, Google and TOTP): people sign in again and re-enrol their authenticator.
4. **Test it.** `npm run db:drill` does steps 2–3 against a real Postgres (the Supabase image, in Docker) with
   fabricated data, and checks that every table has the same row count and content fingerprint afterwards, that row-level
   security still holds (members see only their own organisation, admin data needs MFA), and that identity
   sequences and receipt numbers continue without a gap or repeat. **What it does not test:** a real Supabase
   project (hosted roles, `supabase_admin`, extensions), the dashboard backups, or connection strings. Do one
   rehearsal restore into a scratch Supabase project before launch and again each year, and note the date here:
   _last rehearsal on a hosted project: not done yet_.
5. **Recovery targets:** lose at most one day of data (daily backup), be back within a working day. Stripe holds
   the payment record, so receipts can be rebuilt from it if the database is lost entirely.

## 16. Dependencies and scanners

- Dependabot (`.github/dependabot.yml`) opens weekly grouped PRs. `vite`, `wxt` and their plugin are ignored on
  purpose (see README: pinned). Review security advisories for those by hand each month (`npm audit` read-only,
  never `npm audit fix --force`) and note any accepted risk in `docs/SECURITY-AUDIT.md`.
- CodeQL (`docs/ci/codeql.yml`; **move it to `.github/workflows/` to turn it on**, see the note at the top of the file) scans on every PR to master and weekly. It is free while the repository is
  public; on a private repository it needs GitHub Advanced Security (paid). Turn on GitHub → Settings → Code
  security → Private vulnerability reporting too, so researchers can reach you privately.
- Renew `security.txt` before 2027-11-30, then every year.

## 17. Performance and SEO check

Measured with Lighthouse 12 (mobile and desktop presets) against `site/dist` served with Brotli and the real cache
headers, on 12 key pages in Thai and English (home, pricing, business, security, docs, templates, supported sites,
blog index and an article, contact, privacy): **performance 92–100, accessibility 100, SEO 100, best practices
96–100** (the 96 on home and contact is a console error because the check server had no `/api`; it is 100 with the
API behind it). Lowest: `/en/security/` on mobile (92, layout shift 0.15). Re-run after big changes:
`npm run site:build`, serve `site/dist` with compression, then `npx lighthouse <url> --preset=desktop`.
Measure again on the real domain after launch: Cloudflare's network and the Thai fonts will move the numbers.
`tests/site/seo.spec.ts` guards titles, descriptions, canonicals, hreflang, one `h1`, unique metadata, `robots`,
and the structured data (SoftwareApplication, FAQPage and a Team Product marked as a pre-order until
`paidPlansLive` is switched on in `site/config.ts`).
