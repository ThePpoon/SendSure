import type { Session } from '@supabase/supabase-js';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import { api, type Subscription } from './client';
import { Msg, useDate, useErrorText } from './shared';

/**
 * Back office for SendSure staff (#/admin): MRR and customers, coupons (Stripe promotion codes, test mode),
 * demo requests from the contact form. Shown only to users in public.staff; the API checks that again.
 */

interface CustomerRow {
  id: string;
  name: string;
  created_at: string;
  members: number;
  mrr: number;
  subscription: Subscription | null;
}
interface Overview {
  mrr: number;
  counts: { organisations: number; paying: number; seats: number; past_due: number; cancelling: number };
  customers: CustomerRow[];
}
interface Demo {
  id: string;
  topic: string;
  name: string;
  email: string;
  company: string | null;
  company_size: string | null;
  message: string;
  status: string;
  created_at: string;
}
interface Promo {
  id: string;
  code: string;
  active: boolean;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
  coupon: { percent_off: number | null; amount_off: number | null; duration: string; duration_in_months: number | null };
}

const baht = (minor: number) => `฿${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export function BackOffice({ session }: { session: Session }) {
  const t = useT();
  const date = useDate();
  const errText = useErrorText();
  const [ov, setOv] = useState<Overview | null>(null);
  const [demo, setDemo] = useState<Demo[]>([]);
  const [promos, setPromos] = useState<Promo[] | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    try {
      const [o, dm] = await Promise.all([api<Overview>(session, '/admin/overview', {}, 'GET'), api<{ requests: Demo[] }>(session, '/admin/demo', {}, 'GET')]);
      setOv(o);
      setDemo(dm.requests);
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    }
    try {
      setPromos((await api<{ coupons: Promo[] }>(session, '/admin/coupons', {}, 'GET')).coupons);
    } catch {
      setPromos([]); // Stripe not configured yet
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createCoupon(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    try {
      await api(session, '/admin/coupons', {
        code: f.code,
        percent_off: f.kind === 'percent' ? Number(f.value) : null,
        amount_off: f.kind === 'amount' ? Math.round(Number(f.value) * 100) : null,
        duration: f.duration,
        duration_in_months: Number(f.months || 3),
        max_redemptions: f.max ? Number(f.max) : null,
        expires_at: f.expires || null,
      });
      form.reset();
      setMsg({ kind: 'ok', text: t('สร้างคูปองแล้ว', 'Coupon created') });
      void load();
    } catch (x) {
      setMsg({ kind: 'err', text: errText(x) });
    }
  }

  const status = (s: Subscription | null) => (s ? `${s.status}${s.cancel_at_period_end ? ' · cancelling' : ''}` : 'free');

  return (
    <div className="backoffice">
      {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}
      {ov && (
        <div className="grid-4 console-grid">
          <div className="card">
            <h3>MRR</h3>
            <p className="big">{baht(ov.mrr)}</p>
          </div>
          <div className="card">
            <h3>{t('ลูกค้าที่จ่ายเงิน', 'Paying customers')}</h3>
            <p className="big">
              {ov.counts.paying} <small>/ {ov.counts.organisations}</small>
            </p>
          </div>
          <div className="card">
            <h3>{t('ที่นั่ง', 'Seats')}</h3>
            <p className="big">{ov.counts.seats}</p>
          </div>
          <div className="card">
            <h3>{t('ค้างชำระ / กำลังยกเลิก', 'Past due / cancelling')}</h3>
            <p className="big">
              {ov.counts.past_due} / {ov.counts.cancelling}
            </p>
          </div>
        </div>
      )}

      <section className="card console-card">
        <h2>{t('ลูกค้า', 'Customers')}</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('องค์กร', 'Organisation')}</th>
                <th>{t('สถานะ', 'Status')}</th>
                <th className="num">{t('ที่นั่ง', 'Seats')}</th>
                <th className="num">{t('สมาชิก', 'Members')}</th>
                <th className="num">MRR</th>
                <th>{t('สร้างเมื่อ', 'Created')}</th>
              </tr>
            </thead>
            <tbody>
              {ov?.customers.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{status(c.subscription)}</td>
                  <td className="num">{c.subscription?.seats ?? '—'}</td>
                  <td className="num">{c.members}</td>
                  <td className="num">{c.mrr ? baht(c.mrr) : '—'}</td>
                  <td>{date(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card console-card">
        <h2>{t('คูปอง (Stripe test mode)', 'Coupons (Stripe test mode)')}</h2>
        <form className="form coupon-form" onSubmit={createCoupon}>
          <div className="field">
            <label htmlFor="c-code">{t('โค้ด', 'Code')}</label>
            <input id="c-code" name="code" required pattern="[A-Za-z0-9_-]{3,40}" placeholder="LAUNCH20" />
          </div>
          <div className="field">
            <label htmlFor="c-kind">{t('ส่วนลด', 'Discount')}</label>
            <div className="inline-pair">
              <input id="c-value" name="value" type="number" min={1} step="any" required placeholder="20" aria-label={t('จำนวน', 'Amount')} />
              <select id="c-kind" name="kind" defaultValue="percent">
                <option value="percent">%</option>
                <option value="amount">THB</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="c-dur">{t('ระยะเวลา', 'Duration')}</label>
            <div className="inline-pair">
              <select id="c-dur" name="duration" defaultValue="repeating">
                <option value="once">{t('ครั้งเดียว', 'Once')}</option>
                <option value="repeating">{t('หลายเดือน', 'Months')}</option>
                <option value="forever">{t('ตลอดไป', 'Forever')}</option>
              </select>
              <input name="months" type="number" min={1} max={36} defaultValue={3} aria-label={t('จำนวนเดือน', 'Months')} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="c-max">{t('ใช้ได้สูงสุด (ครั้ง)', 'Max redemptions')}</label>
            <input id="c-max" name="max" type="number" min={1} placeholder="—" />
          </div>
          <div className="field">
            <label htmlFor="c-exp">{t('หมดอายุ', 'Expires')}</label>
            <input id="c-exp" name="expires" type="date" />
          </div>
          <button className="btn btn-primary" type="submit">
            {t('สร้างคูปอง', 'Create coupon')}
          </button>
        </form>
        {promos && promos.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('โค้ด', 'Code')}</th>
                  <th>{t('ส่วนลด', 'Discount')}</th>
                  <th className="num">{t('ใช้ไป', 'Used')}</th>
                  <th scope="col"><span className="sr-only">{t('จัดการ', 'Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {promos.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'pending'}>
                    <td className="mono">{p.code}</td>
                    <td>
                      {p.coupon.percent_off ? `${p.coupon.percent_off}%` : baht(p.coupon.amount_off ?? 0)} · {p.coupon.duration}
                      {p.coupon.duration_in_months ? ` ${p.coupon.duration_in_months}m` : ''}
                    </td>
                    <td className="num">
                      {p.times_redeemed}
                      {p.max_redemptions ? ` / ${p.max_redemptions}` : ''}
                    </td>
                    <td className="actions">
                      <button type="button" className="linkish" onClick={() => void api(session, `/admin/coupons/${p.id}`, { active: !p.active }).then(load)}>
                        {p.active ? t('ปิด', 'Deactivate') : t('เปิด', 'Activate')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {promos && promos.length === 0 && <p>{t('ยังไม่มีคูปอง หรือยังไม่ได้ตั้งค่า Stripe', 'No coupons yet, or Stripe isn’t configured.')}</p>}
      </section>

      <section className="card console-card">
        <h2>{t('คำขอเดโม / ติดต่อ', 'Demo requests / contact')}</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('วันที่', 'Date')}</th>
                <th>{t('จาก', 'From')}</th>
                <th>{t('เรื่อง', 'Topic')}</th>
                <th>{t('สถานะ', 'Status')}</th>
              </tr>
            </thead>
            <tbody>
              {demo.map((r) => (
                <Fragment key={r.id}>
                  <tr onClick={() => setOpen(open === r.id ? null : r.id)} className="clickable">
                    <td>{date(r.created_at)}</td>
                    <td>
                      {r.name} <span className="faint">&lt;{r.email}&gt;</span>
                      {r.company && <div className="faint">{r.company} · {r.company_size ?? '—'}</div>}
                    </td>
                    <td>{r.topic}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        value={r.status}
                        aria-label={t('สถานะ', 'Status')}
                        onChange={(e) => void api(session, `/admin/demo/${r.id}`, { status: e.target.value }).then(load)}
                      >
                        {['new', 'contacted', 'won', 'lost', 'spam'].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr>
                      <td colSpan={4} className="demo-msg">
                        {r.message}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {demo.length === 0 && (
                <tr>
                  <td colSpan={4}>{t('ยังไม่มีคำขอ', 'No requests yet.')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
