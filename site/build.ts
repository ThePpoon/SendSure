/**
 * Static build of the website: `npm run site:build` → site/dist, ready for any static host.
 *
 *   1. client bundle (vite build)
 *   2. server bundle of the same pages (vite build --ssr), used only here
 *   3. every route rendered to HTML in Thai (/) and English (/en/), with its own title, description,
 *      canonical, hreflang and Open Graph tags; plus 404.html, sitemap.xml and robots.txt
 *
 * Stays on the pinned Vite 7 (see README: Windows Smart App Control); no SSG framework needed.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { SITE } from './config';
import { localize, type Lang } from './i18n';
import { POSTS, plainText, postPath } from './blog/posts';
import { HOME_FAQ, PRICING_FAQ, type FaqItem } from './faq';
import type { Meta, Route } from './routes';

const root = dirname(fileURLToPath(import.meta.url));
const configFile = join(root, 'vite.config.ts');
const dist = join(root, 'dist');
const ssrOut = join(root, 'dist-ssr');
const LANGS: Lang[] = ['th', 'en'];
const LOCALE: Record<Lang, string> = { th: 'th_TH', en: 'en_US' };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const abs = (p: string) => SITE.url + p;

function head(meta: Meta, lang: Lang, path: string | null, extra = ''): string {
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="SendSure" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:image" content="${abs('/og.png')}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:locale" content="${LOCALE[lang]}" />`,
    `<meta property="og:locale:alternate" content="${LOCALE[lang === 'th' ? 'en' : 'th']}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  if (path) {
    const url = abs(localize(lang, path));
    tags.push(
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      ...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${abs(localize(l, path))}" />`),
      `<link rel="alternate" hreflang="x-default" href="${abs(path)}" />`,
    );
  } else {
    tags.push(`<meta name="robots" content="noindex" />`);
  }
  return tags.join('\n    ') + extra;
}

/** Structured data for the home page: a free browser extension. */
function jsonLd(lang: Lang): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'SendSure',
    applicationCategory: 'SecurityApplication',
    operatingSystem: 'Google Chrome',
    url: abs(localize(lang, '/')),
    inLanguage: lang,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'THB' },
  };
  return `\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

const ldScript = (data: unknown) => `\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/** FAQPage structured data from the very same content the page shows. */
function faqLd(items: FaqItem[], lang: Lang) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q[lang], acceptedAnswer: { '@type': 'Answer', text: f.link ? `${f.a[lang]} ${f.link.label[lang]}` : f.a[lang] } })),
  };
}

/** The Team plan as a product. It isn't on sale yet, so the offer is a pre-order, not an in-stock price. */
function teamProductLd(lang: Lang) {
  const live = SITE.pricing.paidPlansLive;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: 'SendSure Team',
    description: lang === 'th' ? 'คอนโซลกลางสำหรับจัดการกฎขององค์กร แจกคีย์ใบอนุญาต และดูสถิติแบบไม่มีเนื้อหา' : 'A central console to manage organisation rules, hand out licence keys and see content-free stats.',
    brand: { '@type': 'Brand', name: 'SendSure' },
    image: abs('/og.png'),
    url: abs(localize(lang, '/pricing/')),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'THB',
      price: SITE.pricing.teamMonthly,
      availability: live ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder',
      url: abs(localize(lang, '/pricing/')),
      priceSpecification: { '@type': 'UnitPriceSpecification', price: SITE.pricing.teamMonthly, priceCurrency: 'THB', unitText: 'user per month', referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' } },
    },
  };
}

/** Extra <head> tags for a route: the product's structured data on the home page; the feed link and Article data on the blog. */
function routeExtra(route: Route, lang: Lang): string {
  let extra = route.path === '/' ? jsonLd(lang) + ldScript(faqLd(HOME_FAQ, lang)) : '';
  if (route.path === '/pricing/') extra += ldScript(teamProductLd(lang)) + ldScript(faqLd(PRICING_FAQ, lang));
  if (route.path.startsWith('/blog/')) {
    extra += `\n    <link rel="alternate" type="application/rss+xml" title="SendSure" href="${abs(localize(lang, '/blog/') + 'rss.xml')}" />`;
    const post = POSTS.find((p) => postPath(p.slug) === route.path);
    if (post) {
      const data = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post[lang].title,
        description: post[lang].summary,
        datePublished: post.date,
        dateModified: post.date,
        inLanguage: lang,
        mainEntityOfPage: abs(localize(lang, route.path)),
        author: { '@type': 'Organization', name: 'SendSure' },
        publisher: { '@type': 'Organization', name: 'SendSure', logo: { '@type': 'ImageObject', url: abs('/favicon-32.png') } },
        image: abs('/og.png'),
      };
      extra += `\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
    }
  }
  return extra;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** RSS 2.0 feed of the blog in one language. */
function rss(lang: Lang): string {
  const self = abs(localize(lang, '/blog/') + 'rss.xml');
  const items = POSTS.map((p) => {
    const url = abs(localize(lang, postPath(p.slug)));
    return `    <item>
      <title>${xml(p[lang].title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${p.date}T09:00:00+07:00`).toUTCString()}</pubDate>
      <description>${xml(p[lang].summary)}</description>
      <content:encoded><![CDATA[${plainText(p[lang].body).split('\n').map((l) => `<p>${xml(l)}</p>`).join('')}]]></content:encoded>
    </item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>SendSure${lang === 'th' ? ' บล็อก' : ' blog'}</title>
    <link>${abs(localize(lang, '/blog/'))}</link>
    <atom:link href="${self}" rel="self" type="application/rss+xml" />
    <description>${xml(lang === 'th' ? 'ใช้ AI อย่างปลอดภัยและเรื่อง PDPA' : 'Using AI safely, and the PDPA')}</description>
    <language>${lang}</language>
${items}
  </channel>
</rss>
`;
}

async function main() {
  const { SITES_STATUS, validateSites } = await import('./sitesStatus');
  const bad = validateSites(SITES_STATUS);
  if (bad.length) throw new Error(`site/supported-sites.json is invalid:\n  ${bad.join('\n  ')}`);
  await build({ configFile, logLevel: 'warn' });
  await build({
    configFile,
    logLevel: 'warn',
    build: { ssr: join(root, 'entry-server.tsx'), outDir: ssrOut, emptyOutDir: true, copyPublicDir: false },
  });

  const server = (await import(pathToFileURL(join(ssrOut, 'entry-server.js')).href)) as {
    render: (route: Omit<Route, 'path'> & { path?: string }, lang: Lang) => Promise<string>;
    ROUTES: Route[];
    NOT_FOUND: Omit<Route, 'path'>;
  };
  const template = await readFile(join(dist, 'index.html'), 'utf8');
  const page = (lang: Lang, headTags: string, html: string) =>
    template.replace('<html lang="th">', `<html lang="${lang}">`).replace('<!--head-->', headTags).replace('<!--app-->', html);

  let count = 0;
  for (const route of server.ROUTES) {
    for (const lang of LANGS) {
      const html = await server.render(route, lang);
      const file = join(dist, localize(lang, route.path), 'index.html');
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, page(lang, head(route.meta[lang], lang, route.noindex ? null : route.path, routeExtra(route, lang)), html));
      count++;
    }
  }
  await writeFile(join(dist, '404.html'), page('th', head(server.NOT_FOUND.meta.th, 'th', null), await server.render(server.NOT_FOUND, 'th')));

  const today = new Date().toISOString().slice(0, 10);
  const urls = server.ROUTES.filter((r) => !r.noindex).flatMap((r) =>
    LANGS.map(
      (lang) => `  <url>
    <loc>${abs(localize(lang, r.path))}</loc>
    <lastmod>${today}</lastmod>
    <priority>${(r.priority ?? 0.5).toFixed(1)}</priority>
${LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${abs(localize(l, r.path))}" />`).join('\n')}
  </url>`,
    ),
  );
  await writeFile(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`,
  );
  for (const lang of LANGS) {
    const file = join(dist, localize(lang, '/blog/'), 'rss.xml');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, rss(lang));
  }
  await writeFile(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /app/\n\nSitemap: ${abs('/sitemap.xml')}\n`);
  await rm(ssrOut, { recursive: true, force: true });
  console.log(`site: ${count} pages (incl. /app/ console shell) + 404.html, sitemap.xml (${urls.length} URLs), robots.txt → site/dist`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
