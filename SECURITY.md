# Security policy

## Reporting a vulnerability

Email **security@sendsure.example** (placeholder until the real address is set in `site/config.ts`) with
steps to reproduce. The same contact is published at `/.well-known/security.txt` and on the website's
Security page (`/security/#report`).

- Use fabricated data only. Please don't access, change or keep anyone's real data.
- We acknowledge within **3 business days** and aim to give a first assessment within 7 days.
- Fixes for confirmed high-severity issues are our priority; we will tell you when it is fixed and, if you
  wish, credit you (or keep you anonymous).
- Please give us a reasonable time (we ask for 90 days) before publishing details.
- Good-faith research that follows these rules will not be pursued legally by us.

**In scope:** the extension, the website, the console (`/app/`) and the API (`/api/`).
**Out of scope:** denial-of-service or volumetric testing, spam or social engineering of staff or customers,
physical attacks, findings in third-party services (Supabase, Stripe, Cloudflare, Resend: report those to
them), and issues that need a rooted or already-compromised device.

## What we promise about data

User text, files and detected values never reach our servers. See the Security page and
[docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md) for the review and its findings.

## Supported versions

Only the latest release of the extension and the live website and API.
