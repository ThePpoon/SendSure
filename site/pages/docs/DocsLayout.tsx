import type { ReactNode } from 'react';
import { useHref, useLang, useT } from '../../i18n';
import { Page, Prose } from '../../ui';

/** Docs pages share a sidebar: the guides, then this page's sections. */
export function DocsLayout({ title, lead, sections, children }: { title: string; lead?: string; sections?: Array<[string, string]>; children: ReactNode }) {
  const t = useT();
  const to = useHref();
  const { path } = useLang();
  const guides: Array<[string, string]> = [
    ['/docs/', t('ภาพรวม', 'Overview')],
    ['/docs/install/', t('ติดตั้ง', 'Install')],
    ['/docs/usage/', t('วิธีใช้', 'Using SendSure')],
    ['/docs/admin/', t('คู่มือผู้ดูแลระบบ', 'Admin guide')],
  ];
  return (
    <Page eyebrow={t('คู่มือ', 'Docs')} title={title} lead={lead}>
      <Prose
        toc={
          <>
            <b>{t('คู่มือ', 'Guides')}</b>
            {guides.map(([href, text]) => (
              <a key={href} href={to(href)} aria-current={path === href ? 'page' : undefined}>
                {text}
              </a>
            ))}
            {sections && sections.length > 0 && <b>{t('ในหน้านี้', 'On this page')}</b>}
            {sections?.map(([id, text]) => (
              <a key={id} href={`#${id}`}>
                {text}
              </a>
            ))}
          </>
        }
      >
        {children}
      </Prose>
    </Page>
  );
}
