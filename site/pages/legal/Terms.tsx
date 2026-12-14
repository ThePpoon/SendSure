import { SITE } from '../../config';
import { useT } from '../../i18n';
import { A, Page, Prose, Todo } from '../../ui';
import { LegalHeader, Seller } from './legal';

/** Terms of service. DRAFT: have it reviewed by a Thai lawyer before launch. */
export default function Terms() {
  const t = useT();
  const s: Array<[string, string]> = [
    ['agreement', t('ข้อตกลง', 'Agreement')],
    ['service', t('บริการ', 'The service')],
    ['free', t('การใช้แบบฟรี', 'Free use')],
    ['limits', t('สิ่งที่ SendSure ไม่ใช่', 'What SendSure isn’t')],
    ['use', t('การใช้งานที่ยอมรับได้', 'Acceptable use')],
    ['accounts', t('บัญชี', 'Accounts')],
    ['paid', t('แผนแบบชำระเงิน', 'Paid plans')],
    ['licence', t('ใบอนุญาตและการหมดอายุ', 'Licences and expiry')],
    ['data', t('ข้อมูลขององค์กร', 'Your organisation’s data')],
    ['ip', t('ทรัพย์สินทางปัญญา', 'Intellectual property')],
    ['liability', t('การรับประกันและความรับผิด', 'Warranty and liability')],
    ['end', t('การยกเลิก', 'Termination')],
    ['law', t('กฎหมายที่ใช้บังคับ', 'Governing law')],
  ];
  return (
    <Page eyebrow={t('กฎหมาย', 'Legal')} title={t('ข้อตกลงการใช้งาน', 'Terms of service')}>
      <Prose
        toc={
          <>
            <b>{t('ในหน้านี้', 'On this page')}</b>
            {s.map(([id, text]) => (
              <a key={id} href={`#${id}`}>
                {text}
              </a>
            ))}
          </>
        }
      >
        <LegalHeader />

        <h2 id="agreement">1. {t('ข้อตกลง', 'Agreement')}</h2>
        <p>
          {t(
            'ข้อตกลงนี้ใช้กับการใช้ส่วนขยาย SendSure เว็บไซต์นี้ และแผนแบบชำระเงิน (รวมเรียกว่า “บริการ”) ซึ่งให้บริการโดย',
            'These terms cover the SendSure extension, this website and the paid plans (together, the “service”), provided by',
          )}
        </p>
        <Seller />
        <p>
          {t(
            'การติดตั้ง ใช้งาน หรือสมัครแผนแบบชำระเงิน ถือว่าคุณยอมรับข้อตกลงนี้ ถ้าคุณสมัครในนามองค์กร คุณยืนยันว่ามีอำนาจผูกพันองค์กรนั้น',
            'By installing, using or subscribing, you accept these terms. If you subscribe for an organisation, you confirm you have authority to bind it.',
          )}
        </p>

        <h2 id="service">2. {t('บริการ', 'The service')}</h2>
        <ul>
          <li>
            <b>{t('ฟรี', 'Free')}</b>:{' '}
            {t(
              'ส่วนขยายและทุกความสามารถในตัวส่วนขยาย รวมถึงกฎขององค์กรในเครื่องและการแจกผ่าน Chrome policy ไม่ต้องสมัคร',
              'the extension and everything it does, including local organisation rules and Chrome-policy rollout. No sign-up.',
            )}
          </li>
          <li>
            <b>Team</b>: {t('คอนโซลกลาง การส่งกฎถึงสมาชิก การจัดการสมาชิก และสถิติแบบไม่มีเนื้อหา', 'the central console, rule delivery to members, member management and content-free stats.')}
          </li>
          <li>
            <b>Enterprise</b>: {t('ทุกอย่างใน Team พร้อมบริการเพิ่มเติมตามที่ตกลงในใบเสนอราคาหรือสัญญา', 'everything in Team, plus services agreed in a quote or contract.')}
          </li>
        </ul>

        <h2 id="free">3. {t('การใช้แบบฟรี', 'Free use')}</h2>
        <p>
          {t(
            'คุณใช้ส่วนขยายได้ฟรีทั้งเพื่อการส่วนตัวและการทำงาน ซอร์สโค้ดเปิดให้ตรวจสอบได้บน GitHub การนำโค้ดไปใช้ซ้ำเป็นไปตามสัญญาอนุญาตที่ระบุใน repository',
            'You may use the extension free, personally and at work. The source code is open for inspection on GitHub; reuse of the code is governed by the licence stated in the repository.',
          )}{' '}
          <a href={SITE.githubUrl}>GitHub</a>
        </p>

        <h2 id="limits">4. {t('สิ่งที่ SendSure ไม่ใช่', 'What SendSure is not')}</h2>
        <p>
          {t(
            'SendSure เป็นเครื่องมือช่วยลดความเสี่ยง ไม่สามารถรับประกันว่าจะพบข้อมูลส่วนบุคคลทุกรายการ คุณยังคงต้องรับผิดชอบต่อสิ่งที่คุณส่ง ควรตรวจหน้ารีวิวและตัวอย่างไฟล์ก่อนส่งทุกครั้ง',
            'SendSure helps reduce risk. It can’t guarantee it will find every piece of personal data, and you remain responsible for what you send. Check the review panel and file previews before sending.',
          )}
        </p>
        <p>
          {t(
            'การใช้ SendSure ไม่ได้ทำให้องค์กรของคุณปฏิบัติตาม PDPA หรือกฎหมายอื่นครบถ้วนโดยอัตโนมัติ และข้อมูลบนเว็บไซต์นี้ไม่ใช่คำแนะนำทางกฎหมาย',
            'Using SendSure doesn’t by itself make your organisation compliant with the PDPA or any other law, and nothing on this site is legal advice.',
          )}
        </p>
        <p>
          {t(
            'ChatGPT, Claude, Gemini, Facebook, Instagram และ Messenger เป็นบริการของบุคคลอื่น ซึ่งอาจเปลี่ยนแปลงจนทำให้ SendSure ทำงานไม่ได้ชั่วคราว เราจะพยายามแก้ไขโดยเร็ว',
            'ChatGPT, Claude, Gemini, Facebook, Instagram and Messenger belong to others and may change in ways that temporarily stop SendSure working. We will work to fix such breakage promptly.',
          )}
        </p>

        <h2 id="use">5. {t('การใช้งานที่ยอมรับได้', 'Acceptable use')}</h2>
        <p>{t('คุณตกลงว่าจะไม่:', 'You agree not to:')}</p>
        <ul>
          <li>{t('ใช้บริการเพื่อการกระทำที่ผิดกฎหมาย', 'use the service for anything unlawful')}</li>
          <li>{t('หลบเลี่ยงการตรวจสอบใบอนุญาต หรือแบ่งปันใบอนุญาตเกินจำนวนผู้ใช้ที่ซื้อ', 'circumvent licence checks or share a licence beyond the seats purchased')}</li>
          <li>{t('โจมตี ทดสอบเจาะระบบโดยไม่ได้รับอนุญาต หรือทำให้บริการทำงานผิดปกติ', 'attack, probe without permission, or disrupt the service')}</li>
          <li>{t('ขายต่อหรือให้บุคคลอื่นเข้าถึงคอนโซลโดยไม่ได้รับความยินยอมจากเรา', 'resell or provide console access to others without our consent')}</li>
        </ul>
        <p>
          {t('การรายงานช่องโหว่อย่างรับผิดชอบยินดีเสมอ ดู', 'Responsible vulnerability reports are always welcome; see')}{' '}
          <A href="/security/#report">{t('การแจ้งช่องโหว่', 'reporting a vulnerability')}</A>
        </p>

        <h2 id="accounts">6. {t('บัญชี', 'Accounts')}</h2>
        <p>
          {t(
            'แผนแบบชำระเงินต้องมีบัญชี คุณต้องให้ข้อมูลที่ถูกต้องและรักษาการเข้าถึงอีเมลของคุณให้ปลอดภัย ผู้ดูแลขององค์กรรับผิดชอบการเพิ่มหรือลบสมาชิก และเนื้อหาของกฎขององค์กร',
            'Paid plans need an account. Give accurate information and keep access to your email secure. Your organisation’s admins are responsible for adding and removing members and for the content of organisation rules.',
          )}
        </p>

        <h2 id="paid">7. {t('แผนแบบชำระเงิน', 'Paid plans')}</h2>
        <ul>
          <li>
            {t('ราคาตามหน้า', 'Prices are on the')} <A href="/pricing/">{t('ราคา', 'pricing page')}</A>{' '}
            {t('คิดต่อผู้ใช้ เรียกเก็บรายเดือนหรือรายปีล่วงหน้า', 'per user, billed monthly or yearly in advance.')}
          </li>
          <li>
            {t(
              'ชำระด้วยบัตรเครดิต/เดบิตผ่าน Stripe ซึ่งต่ออายุอัตโนมัติจนกว่าจะยกเลิก หรือพร้อมเพย์ตามใบแจ้งหนี้แต่ละรอบ',
              'Pay by card through Stripe, which renews automatically until cancelled, or by PromptPay against an invoice each period.',
            )}
          </li>
          <li>
            {t(
              'เพิ่มผู้ใช้ระหว่างรอบ: คิดเงินตามสัดส่วนของรอบที่เหลือ ลดผู้ใช้: มีผลในรอบถัดไป',
              'Adding seats mid-period is charged pro rata for the rest of the period. Removing seats takes effect at the next renewal.',
            )}
          </li>
          <li>
            {t(
              'ชำระเงินไม่สำเร็จ: เราจะลองเรียกเก็บใหม่และแจ้งทางอีเมล หากยังไม่สำเร็จภายใน 14 วัน ฟีเจอร์ของแผนจะหยุดทำงาน ส่วนฟีเจอร์ฟรียังใช้ได้ตามปกติ',
              'Failed payments: we retry and notify you by email. If payment still fails after 14 days, paid features stop; free features keep working.',
            )}
          </li>
          <li>{t('หากเปลี่ยนราคา เราจะแจ้งล่วงหน้าอย่างน้อย 30 วัน และมีผลในรอบถัดไป', 'We give at least 30 days’ notice of price changes, which apply from the next period.')}</li>
          <li>
            {t('การยกเลิกและการคืนเงินเป็นไปตาม', 'Cancellations and refunds follow the')} <A href="/legal/refund/">{t('นโยบายการคืนเงิน', 'refund policy')}</A>
          </li>
        </ul>

        <h2 id="licence">8. {t('ใบอนุญาตและการหมดอายุ', 'Licences and expiry')}</h2>
        <p>
          {t(
            'แผนแบบชำระเงินออกใบอนุญาตที่ลงนามดิจิทัล ซึ่งส่วนขยายตรวจสอบได้แบบออฟไลน์ เมื่อใบอนุญาตหมดอายุหรือถูกยกเลิก เฉพาะฟีเจอร์ของแผนจะหยุดทำงาน การตรวจและการปกป้องข้อมูลในเครื่องยังทำงานต่อเสมอ',
            'Paid plans issue digitally signed licences that the extension verifies offline. When a licence expires or is cancelled, only the plan’s features stop. On-device checking and protection always keep working.',
          )}
        </p>

        <h2 id="data">9. {t('ข้อมูลขององค์กร', 'Your organisation’s data')}</h2>
        <p>
          {t(
            'กฎขององค์กรและข้อมูลบัญชีเป็นของคุณ เราใช้ข้อมูลเหล่านี้เพื่อให้บริการเท่านั้น ตาม',
            'Organisation rules and account data belong to you. We use them only to provide the service, as described in the',
          )}{' '}
          <A href="/legal/privacy/">{t('นโยบายความเป็นส่วนตัว', 'privacy policy')}</A>.{' '}
          {t('คุณส่งออกกฎเป็น JSON ได้ทุกเมื่อ หลังยกเลิกเราจะลบภายใน 90 วัน', 'You can export rules as JSON at any time; after cancellation we delete them within 90 days.')}
        </p>

        <h2 id="ip">10. {t('ทรัพย์สินทางปัญญา', 'Intellectual property')}</h2>
        <p>
          {t('ชื่อ SendSure โลโก้ และเว็บไซต์นี้เป็นของ', 'The SendSure name, logo and this website belong to')} {t(SITE.seller.legalNameTh, SITE.seller.legalNameEn)}.
        </p>

        <h2 id="liability">11. {t('การรับประกันและความรับผิด', 'Warranty and liability')}</h2>
        <p>
          {t(
            'บริการให้ไว้ “ตามสภาพ” เท่าที่กฎหมายอนุญาต ความรับผิดรวมของเราต่อแผนแบบชำระเงินจำกัดไม่เกินค่าบริการที่คุณชำระใน 12 เดือนก่อนเกิดเหตุ และเราไม่รับผิดต่อความเสียหายทางอ้อม ทั้งนี้ไม่จำกัดความรับผิดที่กฎหมายไม่อนุญาตให้จำกัด รวมถึงความรับผิดจากการกระทำโดยจงใจหรือประมาทเลินเล่ออย่างร้ายแรง',
            'The service is provided “as is” to the extent the law allows. For paid plans, our total liability is limited to the fees you paid in the 12 months before the claim, and we are not liable for indirect losses. Nothing here limits liability that the law does not allow to be limited, including for wilful misconduct or gross negligence.',
          )}
        </p>

        <h2 id="end">12. {t('การยกเลิก', 'Termination')}</h2>
        <p>
          {t(
            'คุณยกเลิกได้ทุกเมื่อ เราอาจระงับแผนแบบชำระเงินหากมีการละเมิดข้อตกลงนี้อย่างร้ายแรง โดยจะแจ้งให้ทราบก่อนเมื่อทำได้ คุณถอนการติดตั้งส่วนขยายได้เสมอ',
            'You may cancel any time. We may suspend a paid plan for a serious breach of these terms, with notice where possible. You can always uninstall the extension.',
          )}
        </p>

        <h2 id="law">13. {t('กฎหมายที่ใช้บังคับ', 'Governing law')}</h2>
        <p>
          {t(
            'ข้อตกลงนี้อยู่ภายใต้กฎหมายไทย และอยู่ในเขตอำนาจของศาลไทย เราอาจแก้ไขข้อตกลงนี้โดยปรับวันที่มีผลด้านบน และจะแจ้งผู้มีบัญชีทางอีเมลล่วงหน้าสำหรับการเปลี่ยนแปลงสำคัญ',
            'These terms are governed by Thai law, and Thai courts have jurisdiction. We may update them by changing the effective date above, and will email account holders in advance about significant changes.',
          )}
        </p>
        <p className="dim">
          {t('ฉบับภาษาไทยเป็นฉบับหลัก หากมีความแตกต่างระหว่างสองภาษา', 'If the Thai and English versions differ, the Thai version prevails.')} <Todo>DRAFT</Todo>
        </p>
      </Prose>
    </Page>
  );
}
