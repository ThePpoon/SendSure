import { useT } from '../../i18n';
import { A } from '../../ui';
import { DocsLayout } from './DocsLayout';

export default function DocsIndex() {
  const t = useT();
  const guides: Array<[string, string, string]> = [
    ['/docs/install/', t('ติดตั้ง', 'Install'), t('ติดตั้งบน Chrome และตรวจว่าทำงานบนเว็บ AI ที่คุณใช้', 'Install in Chrome and check it works on the AI sites you use.')],
    [
      '/docs/usage/',
      t('วิธีใช้', 'Using SendSure'),
      t('พิมพ์ วาง ส่ง แนบไฟล์ ดูค่าจริงในคำตอบ และใช้บน Facebook/Instagram', 'Typing, pasting, sending, attaching files, real values in replies, and Facebook/Instagram.'),
    ],
    [
      '/docs/admin/',
      t('คู่มือผู้ดูแลระบบ', 'Admin guide'),
      t('เขียนกฎขององค์กรและแจกให้ทุกเครื่องผ่าน Chrome enterprise policy', 'Write organisation rules and roll them out with Chrome enterprise policy.'),
    ],
  ];
  return (
    <DocsLayout
      title={t('คู่มือ SendSure', 'SendSure docs')}
      lead={t('ทุกอย่างที่ต้องรู้ ตั้งแต่ติดตั้งจนถึงแจกให้ทั้งองค์กร', 'Everything you need, from installing to rolling out across an organisation.')}
    >
      <div className="grid-3" style={{ marginTop: 0 }}>
        {guides.map(([href, h, p]) => (
          <A href={href} key={href} className="card card-link">
            <h3>{h}</h3>
            <p>{p}</p>
          </A>
        ))}
      </div>
      <h2>{t('หลักการสั้นๆ', 'The short version')}</h2>
      <ul>
        <li>{t('SendSure ตรวจในเบราว์เซอร์ของคุณ ไม่มีข้อความหรือไฟล์ถูกส่งมาที่เรา', 'SendSure checks inside your browser. No text or file is ever sent to us.')}</li>
        <li>{t('ระหว่างพิมพ์จะไม่แก้อะไรเอง แค่ขีดเส้นใต้สิ่งที่พบ', 'While you type, it changes nothing; it only underlines what it finds.')}</li>
        <li>{t('ก่อนส่งจะถามครั้งเดียว แล้วแทนค่าจริงด้วยรหัสอย่าง [PERSON_1]', 'Before sending, it asks once, then replaces real values with placeholders like [PERSON_1].')}</li>
        <li>{t('ชี้ที่รหัสในคำตอบของ AI เพื่อดูค่าจริง ซึ่งแสดงบนจอของคุณเท่านั้น', 'Hover a placeholder in the AI’s reply to see the real value, on your screen only.')}</li>
      </ul>
      <p>
        {t('มีคำถามที่ไม่มีในคู่มือ?', 'Question not covered here?')} <A href="/contact/">{t('ติดต่อเรา', 'Get in touch')}</A>
      </p>
    </DocsLayout>
  );
}
