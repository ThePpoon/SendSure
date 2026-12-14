/**
 * Everything about the business that the site needs, in one place. Values in [BRACKETS] are placeholders
 * to fill in before launch; `isPlaceholder()` lets the UI fall back gracefully while they are unset.
 * No secrets here: this file ships to the browser. Secrets go in .env (see .env.example).
 */
export const SITE = {
  /** Public origin, no trailing slash. Used for canonical URLs, Open Graph and sitemap.xml. */
  url: 'https://sendsure.example',
  name: 'SendSure',

  /** Chrome Web Store listing. Until it's set, "Install" buttons lead to the install guide instead. */
  chromeWebStoreUrl: 'https://chromewebstore.google.com/detail/sendsure/[EXTENSION_ID]',
  /** The extension's ID in the Chrome Web Store (32 letters a–p). Used in the admin guide's policy examples. */
  extensionId: '[EXTENSION_ID]',
  githubUrl: 'https://github.com/ThePpoon/SendSure',

  contactEmail: 'hello@sendsure.example',
  salesEmail: 'sales@sendsure.example',
  privacyEmail: 'privacy@sendsure.example',
  securityEmail: 'security@sendsure.example',

  /**
   * Contact form target (server/api.ts). Empty, or the API unreachable: the form opens the visitor's
   * mail app with the message filled in instead.
   */
  contactEndpoint: '/api/contact',

  /** Seller, shown on the legal pages and (later) on receipts and tax invoices. */
  seller: {
    legalNameTh: '[ชื่อนิติบุคคล]',
    legalNameEn: '[COMPANY LEGAL NAME]',
    addressTh: '[ที่อยู่จดทะเบียน]',
    addressEn: '[REGISTERED ADDRESS]',
    taxId: '[TAX ID]',
    /** Printed on tax invoices next to the tax ID. */
    branch: 'สำนักงานใหญ่',
    /** Whether prices include 7% VAT. Depends on VAT registration: confirm before launch. */
    vatRegistered: false,
  },

  /** Legal pages: date the current versions take effect. */
  legalEffectiveDate: '[EFFECTIVE DATE]',

  pricing: {
    /** THB per user per month, billed monthly. Test price: confirm before launch, then run `npm run stripe:setup`. */
    teamMonthly: '300',
    /** THB per user per month, billed yearly. */
    teamYearly: '250',
    /** Team and Enterprise aren't on sale yet (Phase 2): their buttons ask for early access. */
    paidPlansLive: false,
  },
} as const;

export const isPlaceholder = (v: string) => /\[[^\]]+\]/.test(v);

/** Where "Install" goes: the store listing once it exists, the install guide until then. */
export const installHref = (lang: 'th' | 'en') =>
  isPlaceholder(SITE.chromeWebStoreUrl) ? (lang === 'th' ? '/docs/install/' : '/en/docs/install/') : SITE.chromeWebStoreUrl;
