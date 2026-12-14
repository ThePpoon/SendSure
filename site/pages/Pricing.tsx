import { useState, type ReactNode } from 'react';
import { SITE, isPlaceholder } from '../config';
import { useT } from '../i18n';
import { A, Btn, InstallBtn, Page, Todo } from '../ui';

/**
 * Free stays free: everything the extension does today, local organisation rules and Chrome-policy
 * deployment included. Team and Enterprise sell only what needs a server: the console, syncing rules to
 * a team, content-free stats, billing and support.
 */

function Price({ value }: { value: string }) {
  return <>{isPlaceholder(value) ? <Todo>{value}</Todo> : value}</>;
}

type Cell = boolean | string;

export default function Pricing() {
  const t = useT();
  const [yearly, setYearly] = useState(false);
  const live = SITE.pricing.paidPlansLive;
  const soon = !live && <span className="badge">{t('เร็วๆ นี้', 'Coming soon')}</span>;

  const plans: Array<{ name: string; price: ReactNode; note: string; items: string[]; cta: ReactNode; featured?: boolean; badge?: ReactNode }> = [
    {
      name: t('ฟรี', 'Free'),
      price: (
        <>
          ฿0 <small>{t('ตลอดไป', 'forever')}</small>
        </>
      ),
      note: t('สำหรับทุกคน ไม่ต้องสมัคร ไม่ต้องใช้บัญชี', 'For everyone. No sign-up, no account.'),
      items: [
        t('ตรวจข้อความ ไฟล์ PDF และโพสต์บนโซเชียลในเครื่อง', 'Checks text, PDFs and social posts on your device'),
        t('ตัวตรวจภาษาไทยเชิงลึก และโมเดล AI ที่เลือกเปิดได้', 'Thai-depth detection and the optional AI model'),
        t('กฎขององค์กร: คำ รูปแบบเลข และ regex', 'Organisation rules: words, number patterns and regex'),
        t('แจกกฎทั้งองค์กรผ่าน Chrome policy (ไฟล์ JSON)', 'Roll rules out with Chrome policy (JSON)'),
        t('ทำงานได้แม้ไม่มีอินเทอร์เน็ต', 'Works offline'),
      ],
      cta: <InstallBtn kind="ghost" />,
    },
    {
      name: 'Team',
      featured: true,
      badge: soon,
      price: (
        <>
          ฿<Price value={yearly ? SITE.pricing.teamYearly : SITE.pricing.teamMonthly} /> <small>{t('/ผู้ใช้/เดือน', '/user/month')}</small>
        </>
      ),
      note: yearly ? t('เรียกเก็บรายปี', 'Billed yearly') : t('เรียกเก็บรายเดือน ยกเลิกได้ทุกเมื่อ', 'Billed monthly. Cancel any time.'),
      items: [
        t('ทุกอย่างในแบบฟรี', 'Everything in Free'),
        t('คอนโซลกลางสำหรับจัดการกฎขององค์กร', 'A central console for organisation rules'),
        t('ส่งกฎถึงทุกคนในทีม โดยไม่ต้องใช้ Google Admin', 'Rules reach the whole team, no Google Admin needed'),
        t('จัดการสมาชิกและจำนวนผู้ใช้', 'Manage members and seats'),
        t('สถิติแบบไม่มีเนื้อหา (เลือกเปิด): ประเภทและจำนวนเท่านั้น', 'Content-free stats (opt-in): types and counts only'),
        t('จ่ายด้วยบัตรหรือพร้อมเพย์ พร้อมใบเสร็จในนามบริษัท', 'Pay by card or PromptPay, with company receipts'),
      ],
      cta: (
        <Btn href={live ? '/app/' : '/contact/?plan=team'}>{live ? t('เริ่มใช้ Team', 'Start Team') : t('ขอใช้ก่อนใคร', 'Get early access')}</Btn>
      ),
    },
    {
      name: 'Enterprise',
      price: <>{t('ติดต่อเรา', 'Let’s talk')}</>,
      note: t('สำหรับองค์กรที่ต้องการใบเสนอราคา การติดตั้ง และซัพพอร์ต', 'For organisations that need quotes, rollout help and support.'),
      items: [
        t('ทุกอย่างใน Team', 'Everything in Team'),
        t('ช่วยติดตั้งผ่าน Google Admin, GPO หรือ MDM', 'Rollout help with Google Admin, GPO or MDM'),
        t('ช่วยออกแบบกฎให้ตรงกับข้อมูลขององค์กร', 'Help writing rules for your organisation’s data'),
        t('ใบเสนอราคา ใบสั่งซื้อ และชำระผ่านการโอน', 'Quotes, purchase orders and bank transfer'),
        t('เอกสารด้านความปลอดภัยสำหรับฝ่ายจัดซื้อ', 'Security documents for procurement'),
        t('ซัพพอร์ตทางอีเมลพร้อมเวลาตอบกลับที่ตกลงกัน', 'Email support with an agreed response time'),
      ],
      cta: (
        <Btn kind="ghost" href="/contact/?plan=enterprise">
          {t('ติดต่อฝ่ายขาย', 'Contact sales')}
        </Btn>
      ),
    },
  ];

  const rows: Array<[string, Cell, Cell, Cell] | [string]> = [
    [t('การตรวจ', 'Detection')],
    [t('ข้อความ ไฟล์ PDF และไฟล์ข้อความ', 'Text, PDFs and text files'), true, true, true],
    [t('ChatGPT, Claude, Gemini, Facebook, Instagram, Messenger', 'ChatGPT, Claude, Gemini, Facebook, Instagram, Messenger'), true, true, true],
    [t('ภาษาไทยเชิงลึก + โมเดล AI ในเครื่อง', 'Thai depth + on-device AI model'), true, true, true],
    [t('ทำงานออฟไลน์', 'Works offline'), true, true, true],
    [t('กฎขององค์กร', 'Organisation rules')],
    [t('กฎในเครื่อง: คำ รูปแบบเลข regex ห้ามส่ง ไม่ต้องถาม', 'Local rules: words, patterns, regex, never-send, allow-list'), true, true, true],
    [t('นำเข้า/ส่งออก JSON และแจกผ่าน Chrome policy', 'JSON import/export and Chrome policy rollout'), true, true, true],
    [t('คอนโซลกลางบนเว็บ', 'Central web console'), false, true, true],
    [t('ส่งกฎถึงทั้งทีมโดยไม่ต้องใช้ Google Admin', 'Rules reach the team without Google Admin'), false, true, true],
    [t('การจัดการ', 'Management')],
    [t('สมาชิกและจำนวนผู้ใช้', 'Members and seats'), false, true, true],
    [t('สถิติแบบไม่มีเนื้อหา (เลือกเปิด)', 'Content-free stats (opt-in)'), false, true, true],
    [t('ใบเสนอราคา ใบสั่งซื้อ การโอน', 'Quotes, purchase orders, bank transfer'), false, false, true],
    [t('ช่วยติดตั้งและออกแบบกฎ', 'Rollout and rule-writing help'), false, false, true],
    [t('ซัพพอร์ต', 'Support'), 'GitHub', t('อีเมล', 'Email'), t('อีเมล + SLA', 'Email + SLA')],
  ];
  const cell = (c: Cell) => (typeof c === 'string' ? c : <span className={c ? 'yes' : 'no'} role="img" aria-label={c ? t('มี', 'Included') : t('ไม่มี', 'Not included')} />);

  const faq: Array<[string, ReactNode]> = [
    [
      t('ทำไมแบบฟรีถึงฟรีตลอดไป?', 'Why is Free free forever?'),
      t(
        'การตรวจทั้งหมดเกิดในเครื่องของคุณ เราจึงไม่มีค่า server สำหรับสิ่งนี้ สิ่งที่ส่วนขยายทำได้วันนี้จะใช้ฟรีต่อไป แผนแบบชำระเงินขายเฉพาะสิ่งใหม่ที่ต้องมี server คือคอนโซล การส่งกฎ และสถิติ',
        'All checking happens on your device, so it costs us no servers. Everything the extension does today stays free. Paid plans sell only new things that need a server: the console, rule syncing and stats.',
      ),
    ],
    [
      t('คอนโซลเห็นข้อความของพนักงานไหม?', 'Can the console see what employees type?'),
      t(
        'ไม่เห็น ข้อความ ไฟล์ และค่าที่ตรวจพบไม่เคยถูกส่งออกจากเครื่อง ถ้าองค์กรเปิดสถิติ จะส่งเฉพาะประเภทข้อมูลและจำนวน เช่น “เบอร์โทร: 3” ไม่มีเนื้อหาใดๆ',
        'No. Text, files and detected values never leave the device. If your organisation turns stats on, only the data type and a count are sent, like “phone: 3”, never any content.',
      ),
    ],
    [
      t('ถ้าไม่ต่ออายุ จะเกิดอะไรขึ้น?', 'What happens if we don’t renew?'),
      t(
        'เฉพาะฟีเจอร์ของ Team หยุดทำงาน การตรวจและกฎในเครื่องทำงานต่อตามปกติ ไม่มีวันไหนที่ SendSure หยุดปกป้องข้อมูลเพราะเรื่องใบอนุญาต',
        'Only Team features switch off. Checking and local rules keep working as before. SendSure never stops protecting data because of a licence.',
      ),
    ],
    [
      t('จ่ายเงินแบบไหนได้บ้าง?', 'How can we pay?'),
      t(
        'บัตรเครดิต/เดบิต (ต่ออายุอัตโนมัติ) หรือพร้อมเพย์ (ชำระตามใบแจ้งหนี้แต่ละรอบ) Enterprise ชำระผ่านการโอนตามใบแจ้งหนี้ได้',
        'Credit or debit card (renews automatically) or PromptPay (paid per invoice each period). Enterprise can pay by bank transfer against an invoice.',
      ),
    ],
    [
      t('ยกเลิกหรือขอคืนเงินได้ไหม?', 'Can we cancel or get a refund?'),
      <>
        {t('ยกเลิกได้ทุกเมื่อ ใช้ได้จนจบรอบที่จ่ายแล้ว ดูรายละเอียดใน', 'Cancel any time and keep access until the end of the paid period. See the')}{' '}
        <A href="/legal/refund/">{t('นโยบายการคืนเงิน', 'refund policy')}</A>
      </>,
    ],
  ];

  return (
    <Page
      eyebrow={t('ราคา', 'Pricing')}
      title={t('ใช้ฟรี จนกว่าทีมของคุณต้องการศูนย์กลาง', 'Free for everyone. Pay only for central control.')}
      lead={t(
        'ทุกคนใช้ SendSure ได้ฟรีโดยไม่ต้องสมัคร องค์กรที่ต้องการจัดการกฎจากที่เดียวและดูสถิติแบบไม่มีเนื้อหา เลือก Team หรือ Enterprise',
        'Anyone can use SendSure free, without signing up. Organisations that want to manage rules in one place and see content-free stats choose Team or Enterprise.',
      )}
    >
      <section className="sec sec-flush">
        <div className="wrap">
          <div className="billing" role="group" aria-label={t('รอบการเรียกเก็บเงิน', 'Billing period')}>
            <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
              {t('รายเดือน', 'Monthly')}
            </button>
            <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
              {t('รายปี', 'Yearly')}
            </button>
          </div>
          <div className="plans">
            {plans.map((p) => (
              <div className={`plan${p.featured ? ' featured' : ''}`} key={p.name}>
                <div className="plan-name">
                  {p.name}
                  {p.badge}
                </div>
                <div className="plan-price">{p.price}</div>
                <p className="plan-note">{p.note}</p>
                <ul>
                  {p.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
                {p.cta}
              </div>
            ))}
          </div>
          <p className="note">
            {SITE.seller.vatRegistered
              ? t('ราคายังไม่รวมภาษีมูลค่าเพิ่ม 7%', 'Prices exclude 7% VAT.')
              : t('ราคาเป็นเงินบาท', 'Prices in Thai baht.')}{' '}
            {!live &&
              t(
                'แผน Team และ Enterprise กำลังจะเปิด ขอใช้ก่อนใครแล้วเราจะติดต่อกลับ',
                'Team and Enterprise are coming soon. Ask for early access and we’ll get in touch.',
              )}
          </p>
        </div>
      </section>

      <section className="sec soft">
        <div className="wrap">
          <h2>{t('สิ่งที่ฟรีจะฟรีตลอดไป', 'What’s free stays free')}</h2>
          <p className="sub">
            {t(
              'ทุกอย่างที่ส่วนขยายทำได้วันนี้ รวมถึงกฎขององค์กรในเครื่องและการแจกกฎผ่าน Chrome policy จะใช้ฟรีต่อไป และไม่มีวันต้องสมัครเพื่อใช้งานส่วนตัว',
              'Everything the extension does today, including local organisation rules and Chrome-policy rollout, stays free, and personal use will never need an account.',
            )}
          </p>
          <div className="table-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">{t('ฟีเจอร์', 'Feature')}</span>
                  </th>
                  <th>{t('ฟรี', 'Free')}</th>
                  <th>Team</th>
                  <th>Enterprise</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) =>
                  r.length === 1 ? (
                    <tr className="grp" key={r[0]}>
                      <td colSpan={4}>{r[0]}</td>
                    </tr>
                  ) : (
                    <tr key={r[0]}>
                      <td>{r[0]}</td>
                      <td>{cell(r[1])}</td>
                      <td>{cell(r[2])}</td>
                      <td>{cell(r[3])}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap narrow">
          <h2>{t('คำถามเรื่องราคา', 'Pricing questions')}</h2>
          <div className="qs">
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </Page>
  );
}
