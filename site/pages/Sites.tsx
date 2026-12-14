import { useLang, useT } from '../i18n';
import { SITES_STATUS, type SiteStatus } from '../sitesStatus';
import { A, Page } from '../ui';

/** Which AI and social sites SendSure works on, and how recently each was checked. Data: site/supported-sites.json. */
export default function Sites() {
  const t = useT();
  const { lang } = useLang();
  const label: Record<SiteStatus, string> = {
    working: t('ใช้งานได้ (ตรวจบนเว็บจริงแล้ว)', 'Working (checked on the live site)'),
    mock_tested: t('ผ่านการทดสอบบนหน้าจำลอง', 'Tested on a mock page'),
    degraded: t('ใช้ได้บางส่วน', 'Partly working'),
    broken: t('ใช้ไม่ได้ชั่วคราว', 'Not working right now'),
  };
  const cls: Record<SiteStatus, string> = { working: 'fixed', mock_tested: 'warn', degraded: 'warn', broken: 'open' };
  const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const yes = (v: boolean) => (v ? t('ได้', 'Yes') : '—');
  return (
    <Page
      eyebrow={t('เว็บไซต์ที่รองรับ', 'Supported sites')}
      title={t('ใช้ได้กับเว็บไหนบ้าง และตรวจล่าสุดเมื่อไร', 'Where SendSure works, and when we last checked')}
      lead={t(
        'เว็บเหล่านี้เปลี่ยนหน้าตาโดยไม่บอกล่วงหน้า หน้านี้บอกสถานะตามจริง รวมถึงว่าเรายังไม่ได้ตรวจบนเว็บจริงเมื่อไร',
        'These sites change without notice. This page tells you the actual status, including when we have not checked the live site.',
      )}
    >
      <div className="wrap">
        <p className="meta-line">{t(`อัปเดตหน้านี้ล่าสุด ${date(SITES_STATUS.updated)}`, `Page last updated ${date(SITES_STATUS.updated)}`)}</p>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">{t('สถานะการรองรับแต่ละเว็บ', 'Support status for each site')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('เว็บ', 'Site')}</th>
                <th scope="col">{t('สถานะ', 'Status')}</th>
                <th scope="col">{t('ตรวจบนเว็บจริงล่าสุด', 'Last live check')}</th>
                <th scope="col">{t('พิมพ์/วาง', 'Typing / paste')}</th>
                <th scope="col">{t('ไฟล์แนบ', 'Files')}</th>
                <th scope="col">{t('ปิดบางส่วน', 'Partial masking')}</th>
                <th scope="col">{t('หมายเหตุ', 'Notes')}</th>
              </tr>
            </thead>
            <tbody>
              {SITES_STATUS.sites.map((s) => (
                <tr key={s.id} id={s.id}>
                  <th scope="row">
                    {s.name}
                    <br />
                    <span className="dim">{s.url}</span>
                  </th>
                  <td>
                    <span className={`status ${cls[s.status]}`}>{label[s.status]}</span>
                  </td>
                  <td>{s.lastLiveCheck ? date(s.lastLiveCheck) : t('ยังไม่ได้ตรวจ', 'Not yet')}</td>
                  <td>{yes(s.features.typing && s.features.paste)}</td>
                  <td>{yes(s.features.files)}</td>
                  <td>{yes(s.features.partialMasking)}</td>
                  <td>{s.notes[lang]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2 className="h-sm">{t('ถ้าเว็บเปลี่ยนจนใช้ไม่ได้', 'If a site changes and it stops working')}</h2>
        <p>
          {t(
            'กดไอคอน SendSure แล้วเลือก “ทดสอบระบบบนหน้านี้” ถ้าไม่ผ่าน ส่วนขยายจะบอกว่าขั้นไหนพัง และการป้องกันจะไม่ทำงานเงียบๆ เราตรวจและอัปเดตหน้านี้เมื่อแก้ไขแล้ว แจ้งเราได้ที่',
            'Click the SendSure icon and choose “Test on this page”. If it fails it tells you which step broke, so protection never stops silently. We update this page when we fix it. Tell us at',
          )}{' '}
          <A href="/contact/">{t('หน้าติดต่อเรา', 'Contact')}</A>.
        </p>
      </div>
    </Page>
  );
}
