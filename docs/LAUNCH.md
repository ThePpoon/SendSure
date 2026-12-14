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
3. Put the **public** key in `src/license/key.ts` as `prod1` and **delete the `dev1` line**. Extensions
   only trust keys listed there, so after this release dev1 licences stop working everywhere.
4. Rebuild and publish the extension (`npm run build`), deploy the API.
5. Keep a backup of the private key somewhere offline (password manager / vault). Losing it means every
   licence must be re-issued after shipping a new public key.

Rotation later: add `prod2` to `key.ts` and ship the extension *first*, then switch `LICENSE_KEY_ID` on the
server; remove `prod1` from `key.ts` once old licences have renewed (≤ one billing period + 14 days).

## 2. Real domain (replace `sendsure.example`)

| Where | What |
|---|---|
| `site/config.ts` | `url`, and the `contactEmail`, `salesEmail`, `privacyEmail`, `securityEmail` addresses |
| `src/team/store.ts` | `DEFAULT_API_BASE`, where extensions with a licence sync (rebuild the extension) |
| `site/public/.well-known/security.txt` | contact, canonical and policy URLs (also update `Expires`) |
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
   `functions/api/[[path]].ts`. Set every variable from `.env.example` (secrets as *Secret*), plus
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the build.
5. **Rate limit for the contact form** (Cloudflare → Security → WAF → Rate limiting rules): for example
   requests to path `/api/contact` with method `POST`, 5 per 10 minutes per IP → Block. This is the per-IP
   part of spam protection. The API itself never stores IP addresses (see `server/spam.ts`).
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

- [ ] `npm test`, `npm run build`, `npm run site:build` pass on the release commit
- [ ] Extension published on the Chrome Web Store with the production licence key (no `dev1`)
- [ ] A real purchase → licence → extension sync → stats round trip on production
- [ ] Back-office staff rows added: `insert into public.staff (user_id) select id from auth.users where email = '<you>';`
- [ ] Footer and privacy page still true ("No cookies. No analytics.")
