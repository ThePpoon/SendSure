import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Wordmark } from '../src/ui/Logo';
import { SITE, installHref } from './config';
import { localize, useHref, useLang, useT } from './i18n';

/** Shared building blocks: links, sections, macOS-style windows, nav, footer and the page shell. */

export const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type BtnKind = 'primary' | 'ghost' | 'light' | 'ghost-light';

/** A button-styled link. Internal paths ("/pricing/") are localized; http(s) links open as is. */
export function Btn({ children, kind = 'primary', href }: { children: ReactNode; kind?: BtnKind; href: string }) {
  const to = useHref();
  const external = /^https?:/.test(href);
  return (
    <a className={`btn btn-${kind}`} href={external ? href : to(href)} {...(external ? { rel: 'noopener' } : {})}>
      {children}
    </a>
  );
}

/** Plain internal link, localized. */
export function A({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const to = useHref();
  return (
    <a href={/^(https?:|mailto:)/.test(href) ? href : to(href)} className={className}>
      {children}
    </a>
  );
}

export function InstallBtn({ kind = 'primary', children }: { kind?: BtnKind; children?: ReactNode }) {
  const t = useT();
  return (
    <Btn kind={kind} href={installHref()}>
      {children ?? t('ติดตั้งฟรี', 'Install free')}
    </Btn>
  );
}

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return el?.classList.add('in');
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (el.classList.add('in'), io.disconnect()), { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

export function Section({ id, className = '', children }: { id?: string; className?: string; children: ReactNode }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section id={id} ref={ref} className={`sec reveal ${className}`}>
      {children}
    </section>
  );
}

/** A window in the macOS style: traffic lights, centred title, optional toolbar on the right. */
export function MacWindow({ title, children, className = '', tools }: { title: string; children: ReactNode; className?: string; tools?: ReactNode }) {
  return (
    <div className={`win ${className}`}>
      <div className="win-bar">
        <span className="lights" aria-hidden="true">
          <i className="l-close" />
          <i className="l-min" />
          <i className="l-zoom" />
        </span>
        <span className="win-title">{title}</span>
        <span className="win-tools">{tools}</span>
      </div>
      <div className="win-body">{children}</div>
    </div>
  );
}

// ------------------------------------------------------------------ nav

function LangSwitch() {
  const { lang, path } = useLang();
  const other = lang === 'th' ? 'en' : 'th';
  return (
    <a className="lang-switch" href={localize(other, path)} hrefLang={other} lang={other} aria-label={other === 'en' ? 'EN: English' : 'ไทย: ภาษาไทย'}>
      {other === 'en' ? 'EN' : 'ไทย'}
    </a>
  );
}

export function Nav({ overHero = false }: { overHero?: boolean }) {
  const t = useT();
  const to = useHref();
  const { path } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!overHero) return;
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [overHero]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const solid = !overHero || scrolled || open;
  const links: Array<[string, string]> = [
    ['/#how', t('วิธีทำงาน', 'How it works')],
    ['/pricing/', t('ราคา', 'Pricing')],
    ['/business/', t('สำหรับองค์กร', 'Business')],
    ['/security/', t('ความปลอดภัย', 'Security')],
    ['/docs/', t('คู่มือ', 'Docs')],
  ];
  return (
    <>
    <a className="skip-link" href="#main">
      {t('ข้ามไปยังเนื้อหา', 'Skip to content')}
    </a>
    <header className={`nav${solid ? ' solid' : ''}${open ? ' open' : ''}`}>
      <div className="wrap nav-in">
        <a href={to('/')} className="nav-brand" aria-label={t('SendSure หน้าแรก', 'SendSure home')}>
          <Wordmark height={26} light={!solid} />
        </a>
        <nav className="nav-links" id="nav-links" aria-label={t('เมนูหลัก', 'Main')}>
          {links.map(([href, text]) => (
            <a key={href} href={to(href)} aria-current={path === href || (href !== '/#how' && path.startsWith(href)) ? 'page' : undefined} onClick={() => setOpen(false)}>
              {text}
            </a>
          ))}
          <LangSwitch />
        </nav>
        <InstallBtn kind={solid ? 'primary' : 'light'} />
        <button
          className="nav-menu"
          aria-expanded={open}
          aria-controls="nav-links"
          aria-label={open ? t('ปิดเมนู', 'Close menu') : t('เปิดเมนู', 'Open menu')}
          onClick={() => setOpen((v) => !v)}
        >
          <span />
          <span />
        </button>
      </div>
    </header>
    </>
  );
}

// ------------------------------------------------------------------ footer

export function Footer() {
  const t = useT();
  const cols: Array<[string, Array<[string, string]>]> = [
    [
      t('ผลิตภัณฑ์', 'Product'),
      [
        ['/#demo', t('ลองใช้', 'Try it')],
        ['/pricing/', t('ราคา', 'Pricing')],
        ['/business/', t('สำหรับองค์กร', 'For business')],
        ['/blog/', t('บล็อก', 'Blog')],
        ['/sites/', t('เว็บที่รองรับ', 'Supported sites')],
        ['/templates/', t('แม่แบบกฎ', 'Rule templates')],
        ['/changelog/', t('มีอะไรใหม่', 'Changelog')],
      ],
    ],
    [
      t('คู่มือ', 'Docs'),
      [
        ['/docs/install/', t('ติดตั้ง', 'Install')],
        ['/docs/usage/', t('วิธีใช้', 'Using SendSure')],
        ['/docs/admin/', t('คู่มือผู้ดูแลระบบ', 'Admin guide')],
        ['/security/', t('ความปลอดภัย', 'Security')],
      ],
    ],
    [
      t('บริษัท', 'Company'),
      [
        ['/contact/', t('ติดต่อเรา / ขอเดโม', 'Contact / demo')],
        [SITE.githubUrl, 'GitHub'],
      ],
    ],
    [
      t('กฎหมาย', 'Legal'),
      [
        ['/legal/privacy/', t('นโยบายความเป็นส่วนตัว', 'Privacy policy')],
        ['/legal/terms/', t('ข้อตกลงการใช้งาน', 'Terms of service')],
        ['/legal/refund/', t('นโยบายการคืนเงิน', 'Refund policy')],
      ],
    ],
  ];
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-brand">
            <Wordmark height={22} />
            <p className="dim">{t('ปิดข้อมูลส่วนตัวก่อนถึง AI', 'Hide personal data before it reaches AI')}</p>
            <LangSwitch />
          </div>
          {cols.map(([title, items]) => (
            <nav className="foot-col" key={title} aria-label={title}>
              <h2>{title}</h2>
              {items.map(([href, text]) => (
                <A key={href} href={href}>
                  {text}
                </A>
              ))}
            </nav>
          ))}
        </div>
        <div className="foot-bottom">
          <p className="dim">© {new Date().getFullYear()} SendSure</p>
          <p className="dim">
            {t(
              'ไม่มีคุกกี้ ไม่มีระบบวิเคราะห์ผู้เข้าชม ตัวอย่างทุกรายการบนเว็บนี้ใช้ข้อมูลสมมติ',
              'No cookies. No analytics. Every example on this site uses fabricated data.',
            )}
          </p>
        </div>
      </div>
    </footer>
  );
}

// ------------------------------------------------------------------ page shells

/** Shell for every page except the home page: solid nav, a quiet header, content, footer. */
export function Page({ eyebrow, title, lead, children, className = '' }: { eyebrow?: string; title: ReactNode; lead?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <>
      <Nav />
      <main id="main" tabIndex={-1} className={`page ${className}`}>
        <header className="page-head">
          <div className="wrap">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
            {lead && <p className="sub page-lead">{lead}</p>}
          </div>
        </header>
        {children}
      </main>
      <Footer />
    </>
  );
}

/** Long-form text (docs, legal) with an optional sticky table of contents. */
export function Prose({ children, toc }: { children: ReactNode; toc?: ReactNode }) {
  return (
    <div className={`wrap prose-grid${toc ? '' : ' no-toc'}`}>
      {toc && <aside className="toc">{toc}</aside>}
      <article className="prose">{children}</article>
    </div>
  );
}

/** A placeholder value that must be filled in before launch: visible, and marked for the eye. */
export function Todo({ children }: { children: ReactNode }) {
  return <span className="todo">{children}</span>;
}
