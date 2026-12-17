import { TEMPLATES } from '../../src/org/templates';
import { useLang, useT } from '../i18n';
import { Preview, RuleList } from '../TemplateList';
import { A, Page } from '../ui';

/** Public preview of the rule template library (the console imports them with one click). */
export default function Templates() {
  const t = useT();
  const { lang } = useLang();
  return (
    <Page
      eyebrow={t('แม่แบบกฎ', 'Rule templates')}
      title={t('เริ่มจากกฎที่องค์กรแบบคุณใช้กัน', 'Start from rules organisations like yours use')}
      lead={t(
        'แม่แบบสำหรับโรงพยาบาล ธนาคาร โรงเรียน ฝ่ายบุคคล สำนักงานกฎหมาย และหน่วยงานราชการ ในคอนโซลของแผน Team นำเข้าได้ในคลิกเดียว แล้วปรับให้ตรงกับรูปแบบเลขจริงขององค์กร',
        'Templates for hospitals, banks, schools, HR, law firms and government agencies. In the Team console, import one in a click, then adjust it to your real number formats.',
      )}
    >
      <div className="wrap">
        <p className="callout">
          {t(
            'รูปแบบเลขและตัวอย่างทั้งหมดเป็นข้อมูลสมมติ องค์กรของคุณอาจใช้รูปแบบต่างกัน ให้ถือเป็นจุดเริ่มต้น แล้วทดสอบกับข้อมูลจริงที่ไม่เป็นความลับก่อนแจกทั้งองค์กร ',
            'Every number format and sample here is fabricated. Your organisation’s formats may differ, so treat these as a starting point and test them on non-secret text before rolling out. ',
          )}
          <A href="/docs/admin/">{t('คู่มือผู้ดูแลระบบ', 'Admin guide')}</A>
        </p>
        <div className="tpl-grid">
          {TEMPLATES.map((tpl) => (
            <section key={tpl.id} id={tpl.id} className="card tpl-card" aria-labelledby={`h-${tpl.id}`}>
              <h2 id={`h-${tpl.id}`}>{tpl.name[lang]}</h2>
              <p>{tpl.summary[lang]}</p>
              <h3>{t('กฎในแม่แบบ', 'Rules inside')}</h3>
              <RuleList tpl={tpl} />
              <h3>{t('ตัวอย่าง: ส่วนที่ถูกปิด', 'Preview: what gets hidden')}</h3>
              <Preview tpl={tpl} />
            </section>
          ))}
        </div>
        <p>
          <A href="/pricing/">{t('ดูแผน Team', 'See the Team plan')}</A> · <A href="/business/">{t('สำหรับองค์กร', 'For business')}</A>
        </p>
      </div>
    </Page>
  );
}
