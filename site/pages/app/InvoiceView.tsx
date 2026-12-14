import { useT } from '../../i18n';
import type { Invoice } from './client';

/**
 * A printable receipt, or a full tax invoice (ใบเสร็จรับเงิน/ใบกำกับภาษี) once the seller is VAT-registered,
 * built from the snapshot taken when the payment cleared, so later edits never change an issued
 * document. A full tax invoice carries what Revenue Code s.86/4 asks for: the words "ใบกำกับภาษี",
 * seller name, address, tax ID and branch, buyer name, address, tax ID and branch, a running number,
 * what was sold with quantity and value, VAT shown separately, and the date of issue.
 */

const baht = (minor: number) => (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function InvoiceView({ invoice: i }: { invoice: Invoice }) {
  const t = useT();
  const tax = i.kind === 'tax_invoice';
  const day = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Bangkok' }) : '—';
  const s = i.seller;

  return (
    <div className="invoice-wrap">
      <div className="invoice-tools">
        <a href="#/billing">← {t('กลับไปหน้าการชำระเงิน', 'Back to billing')}</a>
        <button className="btn btn-primary" type="button" onClick={() => print()}>
          {t('พิมพ์ / บันทึกเป็น PDF', 'Print / save as PDF')}
        </button>
      </div>

      <article className="invoice" lang="th">
        <header className="invoice-head">
          <div>
            <p className="invoice-seller">{s.legalNameTh}</p>
            <p>{s.legalNameEn}</p>
            <p>{s.addressTh}</p>
            <p>
              เลขประจำตัวผู้เสียภาษี {s.taxId} · {s.branch ?? 'สำนักงานใหญ่'}
            </p>
          </div>
          <div className="invoice-title">
            <h1>{tax ? 'ใบเสร็จรับเงิน/ใบกำกับภาษี' : 'ใบเสร็จรับเงิน'}</h1>
            <p>{tax ? 'Receipt / Tax invoice' : 'Receipt'}</p>
            <p className="invoice-original">ต้นฉบับ · Original</p>
          </div>
        </header>

        <dl className="invoice-meta">
          <div>
            <dt>เลขที่ / No.</dt>
            <dd>{i.number}</dd>
          </div>
          <div>
            <dt>วันที่ / Date</dt>
            <dd>{day(i.paid_at)}</dd>
          </div>
          <div>
            <dt>รอบบริการ / Service period</dt>
            <dd>
              {day(i.period_start)} – {day(i.period_end)}
            </dd>
          </div>
        </dl>

        <section className="invoice-buyer">
          <h2>ลูกค้า / Customer</h2>
          <p>{i.buyer.name}</p>
          {i.buyer.address && <p>{i.buyer.address}</p>}
          {i.buyer.tax_id && (
            <p>
              เลขประจำตัวผู้เสียภาษี {i.buyer.tax_id}
              {i.buyer.branch ? ` · ${i.buyer.branch}` : ''}
            </p>
          )}
        </section>

        <table className="invoice-lines">
          <thead>
            <tr>
              <th>รายการ / Description</th>
              <th className="num">จำนวน / Qty</th>
              <th className="num">จำนวนเงิน (บาท) / Amount (THB)</th>
            </tr>
          </thead>
          <tbody>
            {i.lines.map((l, n) => (
              <tr key={n}>
                <td>{l.description}</td>
                <td className="num">{l.quantity}</td>
                <td className="num">{baht(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {tax && (
              <>
                <tr>
                  <td colSpan={2}>มูลค่าก่อนภาษี / Subtotal</td>
                  <td className="num">{baht(i.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={2}>ภาษีมูลค่าเพิ่ม 7% / VAT 7%</td>
                  <td className="num">{baht(i.tax)}</td>
                </tr>
              </>
            )}
            <tr className="total">
              <td colSpan={2}>รวมทั้งสิ้น / Total</td>
              <td className="num">{baht(i.total)}</td>
            </tr>
          </tfoot>
        </table>

        <p className="invoice-note">
          ชำระแล้วผ่าน Stripe · Paid via Stripe
          {!tax && ' · ผู้ขายไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม ไม่สามารถออกใบกำกับภาษีได้ · Seller is not VAT-registered'}
        </p>
      </article>
    </div>
  );
}
