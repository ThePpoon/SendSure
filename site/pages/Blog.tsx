import { POSTS, postPath, type Post } from '../blog/posts';
import { useLang, useT } from '../i18n';
import { A, Page } from '../ui';

const fmt = (iso: string, lang: 'th' | 'en') => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Blog index. */
export default function Blog() {
  const t = useT();
  const { lang } = useLang();
  return (
    <Page
      eyebrow={t('บล็อก', 'Blog')}
      title={t('ใช้ AI อย่างปลอดภัย และเรื่อง PDPA', 'Using AI safely, and the PDPA')}
      lead={t('บทความสั้นสำหรับทีมที่อยากใช้ AI โดยไม่ทำให้ข้อมูลหลุด ตัวอย่างทั้งหมดเป็นข้อมูลสมมติ', 'Short reads for teams that want to use AI without leaking data. All examples are fabricated.')}
    >
      <div className="wrap narrow">
        <p>
          <a href={lang === 'th' ? '/blog/rss.xml' : '/en/blog/rss.xml'}>RSS</a>
        </p>
        {POSTS.map((p: Post) => (
          <article key={p.slug} className="blog-item">
            <p className="meta-line">
              <time dateTime={p.date}>{fmt(p.date, lang)}</time>
            </p>
            <h2>
              <A href={postPath(p.slug)}>{p[lang].title}</A>
            </h2>
            <p>{p[lang].summary}</p>
          </article>
        ))}
      </div>
    </Page>
  );
}
