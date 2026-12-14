import { postBySlug, postPath } from '../blog/posts';
import { useLang, useT } from '../i18n';
import NotFound from './NotFound';
import { A, Page } from '../ui';

/** One article. The slug comes from the URL (the route is /blog/<slug>/). */
export default function BlogPost() {
  const t = useT();
  const { lang, path } = useLang();
  const slug = /^\/blog\/([a-z0-9-]+)\/$/.exec(path)?.[1] ?? '';
  const post = postBySlug(slug);
  if (!post) return <NotFound />;
  const p = post[lang];
  const date = new Date(`${post.date}T00:00:00Z`).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return (
    <Page eyebrow={t('บล็อก', 'Blog')} title={p.title} lead={p.summary}>
      <article className="wrap narrow prose-article">
        <p className="meta-line">
          <time dateTime={post.date}>{date}</time>
        </p>
        {p.body.map((b, i) =>
          'h2' in b ? (
            <h2 key={i} className="h-sm">
              {b.h2}
            </h2>
          ) : 'p' in b ? (
            <p key={i}>{b.p}</p>
          ) : 'ul' in b ? (
            <ul key={i}>
              {b.ul.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p key={i} className="callout">
              {b.example}
            </p>
          ),
        )}
        <p>
          <A href="/blog/">← {t('บทความทั้งหมด', 'All articles')}</A> · <A href="/docs/install/">{t('ติดตั้ง SendSure ฟรี', 'Install SendSure free')}</A>
        </p>
      </article>
    </Page>
  );
}
export { postPath };
