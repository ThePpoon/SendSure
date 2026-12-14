import { SITE } from '../../config';
import { useT } from '../../i18n';
import { A, Page, Prose, Todo } from '../../ui';
import { LegalHeader } from './legal';

/** Refund policy for Team and Enterprise. DRAFT: have it reviewed before launch. */
export default function Refund() {
  const t = useT();
  return (
    <Page eyebrow={t('กฎหมาย', 'Legal')} title={t('นโยบายการคืนเงิน', 'Refund policy')}>
      <Prose>
        <LegalHeader />
        <div className="callout">
          <p>
            {t(
              'SendSure แบบฟรีไม่มีค่าใช้จ่าย นโยบายนี้ใช้กับแผน Team และ Enterprise เท่านั้น',
              'SendSure Free costs nothing; this policy applies to the Team and Enterprise plans only.',
            )}
          </p>
        </div>

        <h2>{t('ยกเลิกได้ทุกเมื่อ', 'Cancel any time')}</h2>
        <p>
          {t(
            'ยกเลิกได้จากคอนโซล การยกเลิกมีผลเมื่อจบรอบที่ชำระแล้ว ระหว่างนั้นยังใช้ฟีเจอร์ของแผนได้ตามปกติ และจะไม่มีการเรียกเก็บเงินรอบถัดไป',
            'Cancel from the console. Cancellation takes effect at the end of the paid period; until then the plan keeps working, and you won’t be charged again.',
          )}
        </p>

        <h2>{t('รายเดือน', 'Monthly billing')}</h2>
        <p>{t('ไม่คืนเงินสำหรับเดือนที่ใช้ไปบางส่วน', 'Partial months are not refunded.')}</p>

        <h2>{t('รายปี', 'Yearly billing')}</h2>
        <ul>
          <li>{t('ขอคืนเงินเต็มจำนวนได้ภายใน 14 วันนับจากการชำระรายปีครั้งแรก', 'A full refund is available within 14 days of your first yearly payment.')}</li>
          <li>{t('หลังจากนั้นไม่คืนเงินตามสัดส่วน แต่ใช้งานได้จนจบรอบปี', 'After that, there are no pro-rata refunds, but the plan runs to the end of the year.')}</li>
        </ul>

        <h2>{t('เปลี่ยนจำนวนผู้ใช้', 'Changing seats')}</h2>
        <ul>
          <li>{t('เพิ่มผู้ใช้: คิดเงินตามสัดส่วนของรอบที่เหลือ', 'Adding seats: charged pro rata for the rest of the period.')}</li>
          <li>{t('ลดผู้ใช้: มีผลในรอบถัดไป ไม่คืนเงินสำหรับรอบปัจจุบัน', 'Removing seats: takes effect at the next renewal; the current period isn’t refunded.')}</li>
        </ul>

        <h2>{t('เรียกเก็บผิดพลาด', 'Billing mistakes')}</h2>
        <p>
          {t(
            'หากถูกเรียกเก็บซ้ำหรือผิดจำนวน เราคืนส่วนที่ผิดพลาดเต็มจำนวน หากฟีเจอร์ของแผนใช้งานไม่ได้เป็นเวลานานจากความผิดของเรา ติดต่อเราเพื่อพิจารณาเครดิตหรือเงินคืน',
            'If you’re charged twice or the wrong amount, we refund the difference in full. If plan features are unavailable for a long time through our fault, contact us about a credit or refund.',
          )}
        </p>

        <h2>Enterprise</h2>
        <p>{t('การยกเลิกและคืนเงินเป็นไปตามใบเสนอราคาหรือสัญญาที่ตกลงกัน', 'Cancellations and refunds follow the agreed quote or contract.')}</p>

        <h2>{t('วิธีขอคืนเงิน', 'How to ask for a refund')}</h2>
        <p>
          {t('ส่งอีเมลมาที่', 'Email')} <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>{' '}
          {t(
            'พร้อมชื่อองค์กรและเลขที่ใบเสร็จ เงินคืนจะเข้าช่องทางเดิมภายใน 5–10 วันทำการหลังอนุมัติ การชำระด้วยพร้อมเพย์จะคืนโดยโอนเข้าบัญชีธนาคารในนามองค์กร หากออกใบกำกับภาษีไปแล้ว เราจะออกใบลดหนี้ให้',
            'with your organisation name and receipt number. Refunds go back to the original payment method within 5–10 business days of approval. PromptPay payments are refunded by bank transfer to an account in the organisation’s name. Where a tax invoice was issued, we issue a credit note.',
          )}
        </p>
        <p>
          {t('ดูเพิ่มเติม:', 'See also:')} <A href="/legal/terms/">{t('ข้อตกลงการใช้งาน', 'Terms of service')}</A>
        </p>
        <p className="dim">
          {t('ฉบับภาษาไทยเป็นฉบับหลัก หากมีความแตกต่างระหว่างสองภาษา', 'If the Thai and English versions differ, the Thai version prevails.')} <Todo>DRAFT</Todo>
        </p>
      </Prose>
    </Page>
  );
}
