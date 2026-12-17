import { useState } from 'react';
import { useLang, useT } from '../../i18n';
import type { StatRow } from '../../../src/report/pdfReport';
import { sb } from './client';
import { Msg } from './shared';

/** Monthly PDPA report: made in the browser from the content-free stats, in Thai or English. */
export function ReportCard({ orgId, orgName, statsEnabled }: { orgId: string; orgName: string; statsEnabled: boolean }) {
  const t = useT();
  const { lang } = useLang();
  const now = new Date();
  const months = Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [month, setMonth] = useState(months[1]!); // last full month
  const [rl, setRl] = useState<'th' | 'en'>(lang);
  const [state, setState] = useState<'idle' | 'busy' | 'err'>('idle');

  async function make() {
    setState('busy');
    try {
      const [y, m] = month.split('-').map(Number) as [number, number];
      const from = `${month}-01`;
      const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      const { data, error } = await sb().from('org_stats').select('day, type, count').eq('org_id', orgId).gte('day', from).lte('day', to);
      if (error) throw error;
      // Loaded only now: the PDF library and fonts are not part of the console's first download.
      const [{ buildReport, monthName }, thai, latin] = await Promise.all([
        import('../../../src/report/pdfReport'),
        fetch((await import('../../../public/fonts/pdf/thai.ttf?url')).default).then((r) => r.arrayBuffer()),
        fetch((await import('../../../public/fonts/pdf/latin.ttf?url')).default).then((r) => r.arrayBuffer()),
      ]);
      const bytes = await buildReport({
        orgName,
        month,
        lang: rl,
        rows: (data ?? []).map((r) => ({ ...r, count: Number(r.count) })) as StatRow[],
        statsEnabled,
        generatedAt: new Date(),
        fonts: { thai: new Uint8Array(thai), latin: new Uint8Array(latin) },
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      a.download = `sendsure-report-${month}-${rl}.pdf`;
      a.click();
      URL.revokeObjectURL(a.href);
      void monthName;
      setState('idle');
    } catch {
      setState('err');
    }
  }

  return (
    <div className="card console-card">
      <h2>{t('รายงานประจำเดือน (PDF)', 'Monthly report (PDF)')}</h2>
      <p>
        {t(
          'สรุปสำหรับ DPO และผู้บริหาร: ปิดข้อมูลไปกี่ครั้ง ประเภทอะไร วันไหน พร้อมคำอธิบายขอบเขตของตัวเลข ทำในเบราว์เซอร์ของคุณจากสถิติที่ไม่มีเนื้อหา ไม่มีอะไรถูกส่งไปที่ใด',
          'A summary for your DPO and management: how often data was hidden, which types and on which days, with a plain explanation of what the numbers mean. Made in your browser from the content-free stats; nothing is sent anywhere.',
        )}
      </p>
      <form
        className="form inline"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <div className="field">
          <label htmlFor="rep-month">{t('เดือน', 'Month')}</label>
          <select id="rep-month" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rep-lang">{t('ภาษารายงาน', 'Report language')}</label>
          <select id="rep-lang" value={rl} onChange={(e) => setRl(e.target.value as 'th' | 'en')}>
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        </div>
        <button className="btn btn-primary" type="submit" disabled={state === 'busy'}>
          {state === 'busy' ? t('กำลังสร้าง…', 'Creating…') : t('ดาวน์โหลดรายงาน', 'Download the report')}
        </button>
      </form>
      {state === 'err' && <Msg kind="err">{t('สร้างรายงานไม่สำเร็จ ลองใหม่อีกครั้ง', 'Couldn’t create the report. Please try again.')}</Msg>}
    </div>
  );
}
