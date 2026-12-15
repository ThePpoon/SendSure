import { SITE } from '../../config';
import { useT } from '../../i18n';
import { A, Page, Prose, Todo } from '../../ui';
import { LegalHeader, Seller } from './legal';

/**
 * Privacy policy under Thailand's PDPA (B.E. 2562), also written to serve as the Chrome Web Store privacy
 * policy (single purpose, limited use, data disclosure). Keep in step with what the extension actually
 * stores (src/storage/*, src/org/store.ts) and with Phase 2–3 when accounts and billing go live.
 * DRAFT: have it reviewed by a Thai lawyer before launch.
 */
export default function PrivacyPolicy() {
  const t = useT();
  const sections: Array<[string, string]> = [
    ['summary', t('สรุปสั้นๆ', 'In short')],
    ['controller', t('ผู้ควบคุมข้อมูล', 'Who we are')],
    ['extension', t('ส่วนขยาย SendSure', 'The SendSure extension')],
    ['website', t('เว็บไซต์', 'This website')],
    ['paid', t('แผน Team และ Enterprise', 'Team and Enterprise')],
    ['sharing', t('การเปิดเผยและโอนข้อมูล', 'Sharing and transfers')],
    ['retention', t('ระยะเวลาเก็บ', 'Retention')],
    ['security', t('การรักษาความปลอดภัย', 'Security')],
    ['rights', t('สิทธิของคุณ', 'Your rights')],
    ['cws', 'Chrome Web Store'],
    ['changes', t('การเปลี่ยนแปลง', 'Changes')],
  ];
  return (
    <Page eyebrow={t('กฎหมาย', 'Legal')} title={t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}>
      <Prose
        toc={
          <>
            <b>{t('ในหน้านี้', 'On this page')}</b>
            {sections.map(([id, text]) => (
              <a key={id} href={`#${id}`}>
                {text}
              </a>
            ))}
          </>
        }
      >
        <LegalHeader />

        <h2 id="summary">{t('สรุปสั้นๆ', 'In short')}</h2>
        <div className="callout">
          <ul>
            <li>
              {t(
                'ข้อความ ไฟล์ และข้อมูลส่วนบุคคลที่ SendSure ตรวจพบ ถูกประมวลผลในเบราว์เซอร์ของคุณเท่านั้น เราไม่ได้รับ ไม่ได้เก็บ และมองไม่เห็นข้อมูลเหล่านั้น',
                'The text, files and personal data SendSure checks are processed only in your browser. We never receive, store or see them.',
              )}
            </li>
            <li>{t('การใช้ส่วนขยายไม่ต้องสมัครและไม่ต้องมีบัญชี', 'Using the extension needs no sign-up and no account.')}</li>
            <li>{t('เว็บไซต์นี้ไม่ใช้คุกกี้และไม่มีระบบวิเคราะห์ผู้เข้าชม', 'This website uses no cookies and no analytics.')}</li>
            <li>{t('เราไม่ขายข้อมูล ไม่ใช้ข้อมูลเพื่อโฆษณา และไม่ติดตามคุณข้ามเว็บไซต์', 'We don’t sell data, use it for advertising, or track you across websites.')}</li>
            <li>
              {t(
                'เราเก็บข้อมูลส่วนบุคคลเฉพาะเมื่อคุณติดต่อเรา หรือเมื่อองค์กรของคุณใช้แผนแบบชำระเงิน (บัญชี การชำระเงิน ใบอนุญาต และกฎขององค์กร)',
                'We hold personal data only when you contact us, or when your organisation uses a paid plan (accounts, billing, licences and organisation rules).',
              )}
            </li>
          </ul>
        </div>

        <h2 id="controller">{t('ผู้ควบคุมข้อมูลส่วนบุคคล', 'Who we are')}</h2>
        <p>
          {t(
            'นโยบายนี้อธิบายการเก็บ ใช้ และเปิดเผยข้อมูลส่วนบุคคลตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) ผู้ควบคุมข้อมูลส่วนบุคคลคือ',
            'This policy explains how personal data is collected, used and disclosed under Thailand’s Personal Data Protection Act B.E. 2562 (PDPA). The data controller is',
          )}
        </p>
        <Seller />
        <p>
          {t('ติดต่อเรื่องข้อมูลส่วนบุคคล:', 'Privacy contact:')} <a href={`mailto:${SITE.privacyEmail}`}>{SITE.privacyEmail}</a>
        </p>

        <h2 id="extension">{t('ส่วนขยาย SendSure', 'The SendSure extension')}</h2>
        <h3>{t('ข้อมูลที่ประมวลผลในเครื่องเท่านั้น', 'Processed on your device only')}</h3>
        <p>
          {t(
            'เพื่อทำหน้าที่เดียวของ SendSure คือการตรวจและปิดข้อมูลส่วนบุคคลก่อนส่ง ส่วนขยายอ่านข้อความที่คุณพิมพ์ วาง หรือแนบ บนเว็บไซต์ที่รองรับ (ChatGPT, Claude, Gemini, Facebook, Instagram, Messenger) การตรวจทั้งหมดเกิดในเบราว์เซอร์ ไม่มีการส่งข้อความ ไฟล์ หรือค่าที่ตรวจพบมาที่เราหรือบุคคลอื่น',
            'To do its single job, checking and hiding personal data before it is sent, the extension reads what you type, paste or attach on supported sites (ChatGPT, Claude, Gemini, Facebook, Instagram, Messenger). All checking happens in the browser. No text, file or detected value is sent to us or to anyone else.',
          )}
        </p>
        <h3>{t('ข้อมูลที่เก็บไว้ในเบราว์เซอร์ของคุณ', 'Stored in your browser')}</h3>
        <table>
          <thead>
            <tr>
              <th>{t('ข้อมูล', 'Data')}</th>
              <th>{t('เก็บที่และนานเท่าไร', 'Where and how long')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('ตารางจับคู่รหัสกับค่าจริง และรายการ “ส่งตามจริงโดยไม่ถามซ้ำ”', 'Placeholder ↔ real value map, and the “sent as is” list')}</td>
              <td>{t('หน่วยความจำของเบราว์เซอร์ (chrome.storage.session) หายเมื่อปิดเบราว์เซอร์', 'Browser memory (chrome.storage.session), cleared when the browser closes')}</td>
            </tr>
            <tr>
              <td>{t('การตั้งค่า (รวมถึงการหยุดชั่วคราวและการปิดรายเว็บ) และกฎขององค์กรที่คุณหรือผู้ดูแลกำหนด', 'Settings (including pauses and per-site switches), and organisation rules set by you or your admin')}</td>
              <td>{t('chrome.storage.local จนกว่าคุณจะลบหรือถอนการติดตั้ง', 'chrome.storage.local, until you delete them or uninstall')}</td>
            </tr>
            <tr>
              <td>
                {t(
                  'สถิติ: เวลา ชื่อเว็บไซต์ วิธีที่ตรวจพบ (วาง/ส่ง/ไฟล์) สิ่งที่ผู้ใช้เลือก และประเภทกับจำนวนข้อมูล ไม่มีเนื้อหา',
                  'Stats: time, site name, how it was caught (paste/send/file), the choice made, and data types with counts. No content.',
                )}
              </td>
              <td>{t('chrome.storage.local สูงสุด 500 รายการล่าสุด ล้างได้ใน popup', 'chrome.storage.local, the latest 500 entries; clear them in the popup')}</td>
            </tr>
          </tbody>
        </table>
        <p>{t('ข้อมูลเหล่านี้ไม่ถูกส่งมาที่เรา', 'None of this is sent to us.')}</p>
        <h3>{t('สิ่งอื่นที่ส่วนขยายทำในเครื่องของคุณ', 'Other things the extension does on your device')}</h3>
        <ul>
          <li>
            {t(
              'ไฟล์ Word, Excel, PDF และรูปภาพที่คุณแนบ (รวมถึงข้อความในรูปที่อ่านด้วย OCR ถ้าคุณเปิดไว้) ถูกอ่านและตรวจในเบราว์เซอร์ OCR และโมเดลภาษาของมัน (ประมาณ 8 MB) มากับส่วนขยาย ไม่มีการดาวน์โหลดและไม่ส่งรูปไปที่ใด',
              'Word, Excel, PDF and picture files you attach (and the text in pictures read by OCR, if you turned it on) are read and checked in the browser. The OCR engine and its language data (about 8 MB) ship inside the extension: nothing is downloaded and no picture is sent anywhere.',
            )}
          </li>
          <li>
            {t(
              'เมนูคลิกขวา “ตรวจข้อความที่เลือก” ส่งข้อความที่คุณเลือกไปยังหน้าต่างของ SendSure ผ่านหน่วยความจำของเบราว์เซอร์ (chrome.storage.session) ใช้ครั้งเดียวแล้วลบ ไม่ผ่าน URL และไม่ออกจากเครื่อง',
              'The right-click “Check selected text” item hands the text you selected to a SendSure window through browser memory (chrome.storage.session), read once and removed. It is not put in a web address and it does not leave your device.',
            )}
          </li>
          <li>
            {t(
              'โมเดล AI ปิดอยู่หลังติดตั้ง ป๊อปอัปเสนอให้เปิดครั้งเดียว และจะดาวน์โหลดไฟล์โมเดลก็ต่อเมื่อคุณเปิดเท่านั้น',
              'The AI model is off after install. The popup offers it once, and the model files are downloaded only if you turn it on.',
            )}
          </li>
          <li>{t('หน้าต้อนรับและ “สรุปสัปดาห์นี้” อยู่ในเครื่องทั้งหมด สรุปคำนวณจากสถิติที่เป็นตัวนับในเครื่อง', 'The welcome page and the “this week” summary are fully local; the summary is worked out from the local counters.')}</li>
        </ul>
        <h3>{t('การเชื่อมต่อเครือข่าย', 'Network connections')}</h3>
        <p>
          {t(
            'ถ้าคุณเปิด “ใช้โมเดล AI ช่วยตรวจ” ส่วนขยายจะดาวน์โหลดไฟล์โมเดลครั้งเดียวจาก Hugging Face (หรือ mirror ที่คุณกำหนด) ผู้ให้บริการนั้นจะได้รับข้อมูลการเชื่อมต่อทั่วไป เช่น IP address ตามนโยบายของผู้ให้บริการ คำขอนี้ไม่มีข้อความหรือข้อมูลของคุณ',
            'If you turn on the AI model, the extension downloads the model files once from Hugging Face (or a mirror you set). That provider receives ordinary connection data such as your IP address, under its own policy. The request contains none of your text or data.',
          )}
        </p>
        <p>
          {t(
            'ถ้าองค์กรของคุณใช้แผน Team ส่วนขยายจะรับกฎขององค์กรจากเรา และ (เฉพาะเมื่อองค์กรเปิดสถิติ) ส่งประเภทข้อมูลและจำนวนตามที่อธิบายในหัวข้อถัดไป ใบอนุญาตตรวจสอบได้แบบออฟไลน์',
            'If your organisation uses the Team plan, the extension receives your organisation’s rules from us and, only if your organisation turns stats on, sends data types and counts as described below. Licences are verified offline.',
          )}
        </p>

        <h2 id="website">{t('เว็บไซต์นี้', 'This website')}</h2>
        <ul>
          <li>{t('ไม่ใช้คุกกี้ ไม่มีระบบวิเคราะห์ผู้เข้าชม และไม่มีสคริปต์ของบุคคลที่สาม', 'No cookies, no analytics and no third-party scripts.')}</li>
          <li>
            {t(
              'เดโม “ลองใช้” ทำงานในเบราว์เซอร์ของคุณ ข้อความที่พิมพ์ในเดโมไม่ถูกส่งไปไหน',
              'The “Try it” demo runs in your browser; what you type in it isn’t sent anywhere.',
            )}
          </li>
          <li>
            {t(
              'ผู้ให้บริการโฮสติ้งของเว็บไซต์ประมวลผล IP address และข้อมูลคำขอทั่วไปเพื่อส่งหน้าเว็บและป้องกันการโจมตี',
              'Our hosting provider processes IP addresses and ordinary request data to serve pages and block attacks.',
            )}
          </li>
        </ul>
        <h3>{t('เมื่อคุณติดต่อเรา', 'When you contact us')}</h3>
        <p>
          {t(
            'เมื่อคุณส่งแบบฟอร์มติดต่อหรืออีเมล เราได้รับชื่อ อีเมล องค์กร จำนวนพนักงาน และข้อความที่คุณให้มา เพื่อตอบกลับ จัดเดโม และเสนอบริการตามที่คุณขอ ฐานทางกฎหมาย: การดำเนินการตามคำขอก่อนเข้าทำสัญญา (มาตรา 24(3)) และประโยชน์โดยชอบด้วยกฎหมาย (มาตรา 24(5)) เพื่อกันสแปม ฟอร์มจะขอ “เวลาที่เปิดฟอร์ม” แบบลงนามจากเซิร์ฟเวอร์ และเราจำกัดจำนวนคำขอต่ออีเมล โดยไม่ใช้คุกกี้และไม่เก็บ IP address',
            'When you use the contact form or email us, we receive the name, email, organisation, company size and message you give us, to reply, arrange demos and provide what you asked for. Legal basis: steps at your request before a contract (section 24(3)) and legitimate interests (section 24(5)). To stop spam, the form gets a signed “form opened at” time from our server and we limit requests per email address, without cookies and without storing IP addresses.',
          )}
        </p>

        <h2 id="paid">{t('แผน Team และ Enterprise', 'Team and Enterprise plans')}</h2>
        <p className="dim">
          {t(
            'ใช้กับผู้ดูแลและสมาชิกของแผน Team และ Enterprise ที่เข้าสู่คอนโซล (/app/) ด้วยลิงก์ทางอีเมลหรือบัญชี Google เท่านั้น การใช้ส่วนขยายไม่ต้องมีบัญชี',
            'Applies only to admins and members of Team and Enterprise plans who sign in to the console (/app/) with an email link or a Google account. Using the extension needs no account.',
          )}
        </p>
        <table>
          <thead>
            <tr>
              <th>{t('ข้อมูล', 'Data')}</th>
              <th>{t('วัตถุประสงค์', 'Purpose')}</th>
              <th>{t('ฐานทางกฎหมาย', 'Legal basis')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('บัญชี: ชื่อ อีเมลที่ทำงาน บทบาท องค์กร', 'Account: name, work email, role, organisation')}</td>
              <td>{t('เข้าสู่ระบบ จัดการสมาชิกและจำนวนผู้ใช้', 'Sign-in, members and seats')}</td>
              <td>{t('สัญญา (ม. 24(3))', 'Contract (s. 24(3))')}</td>
            </tr>
            <tr>
              <td>{t('การชำระเงิน: ชื่อและที่อยู่บริษัท เลขประจำตัวผู้เสียภาษี ประวัติการชำระ', 'Billing: company name and address, tax ID, payment history')}</td>
              <td>{t('เรียกเก็บเงิน ออกใบเสร็จและใบกำกับภาษี', 'Charging, receipts and tax invoices')}</td>
              <td>{t('สัญญา และหน้าที่ตามกฎหมาย (ม. 24(3), 24(6))', 'Contract and legal obligation (s. 24(3), 24(6))')}</td>
            </tr>
            <tr>
              <td>{t('กฎขององค์กร (คำ รูปแบบ regex รายการไม่ต้องถาม)', 'Organisation rules (words, patterns, regex, allow-list)')}</td>
              <td>{t('ส่งกฎถึงเครื่องของสมาชิก', 'Delivering rules to members’ devices')}</td>
              <td>{t('สัญญา (ม. 24(3))', 'Contract (s. 24(3))')}</td>
            </tr>
            <tr>
              <td>
                {t(
                  'สถิติ (เฉพาะเมื่อองค์กรเปิด): ประเภทข้อมูล จำนวน และวันที่ ไม่มีเนื้อหา ไม่มีค่าที่ตรวจพบ',
                  'Stats (only if the organisation turns them on): data type, count and date. No content, no detected values.',
                )}
              </td>
              <td>{t('แสดงภาพรวมให้ผู้ดูแลขององค์กร', 'Showing trends to the organisation’s admins')}</td>
              <td>{t('สัญญา (ม. 24(3))', 'Contract (s. 24(3))')}</td>
            </tr>
          </tbody>
        </table>
        <p>
          {t(
            'บัตรเครดิต/เดบิตชำระผ่าน Stripe เราไม่ได้รับหรือเก็บเลขบัตรเต็ม กฎขององค์กรเป็นข้อมูลที่ผู้ดูแลขององค์กรเป็นผู้กำหนด สำหรับข้อมูลนี้เราทำหน้าที่เป็นผู้ประมวลผลข้อมูลแทนองค์กร',
            'Cards are processed by Stripe; we never receive or store full card numbers. Organisation rules are set by your organisation’s admins; for them, we act as a data processor on your organisation’s behalf.',
          )}
        </p>
        <p>
          {t(
            'เมื่อเข้าสู่คอนโซล Supabase เก็บโทเค็นการเข้าสู่ระบบไว้ใน localStorage ของเบราว์เซอร์ เพื่อให้คุณไม่ต้องเข้าสู่ระบบทุกครั้ง ไม่ใช่คุกกี้และไม่ใช้ติดตาม ลบได้ด้วยการกด “ออกจากระบบ” ส่วนแบบฟอร์มติดต่อจะเก็บสิ่งที่คุณกรอกไว้ในฐานข้อมูลของเรา เพื่อให้ทีมขายตอบกลับ',
            'When you sign in to the console, Supabase keeps a sign-in token in your browser’s localStorage so you stay signed in. It isn’t a cookie and isn’t used for tracking; “Sign out” removes it. The contact form stores what you type in our database so the sales team can reply.',
          )}
        </p>

        <h3 id="extension-team">{t('ส่วนขยายในแผน Team', 'The extension on a Team plan')}</h3>
        <p>
          {t(
            'เมื่อถอนการติดตั้ง Chrome จะเปิดหน้า “เสียดายที่คุณไป” บนเว็บไซต์ของเรา (ส่วนขยายไม่ได้ส่งอะไรไปเอง ที่อยู่หน้านั้นไม่มีรหัสใดๆ) ถ้าคุณเลือกส่งความคิดเห็น เราเก็บเหตุผลและข้อความสั้นๆ โดยไม่ระบุตัวตน เมื่อใส่คีย์ใบอนุญาตของแผน Team ส่วนขยายจะติดต่อ SendSure เพื่อรับกฎขององค์กร โดยส่งคีย์ใบอนุญาตกับรหัสสุ่มของการติดตั้ง (ใช้นับจำนวนเครื่อง) เท่านั้น ถ้าผู้ดูแลขององค์กรเปิดสถิติ ส่วนขยายจะส่งเพิ่มเฉพาะ วันที่ ประเภทข้อมูล (เช่น “เบอร์โทร”) และจำนวนครั้งที่ปิดข้อมูลก่อนส่ง เช่น “14 ธ.ค. · เบอร์โทร · 3” โดยนับเฉพาะตั้งแต่วันที่เปิด',
            'When you uninstall, Chrome opens a “Sorry to see you go” page on our site (the extension sends nothing itself, and that address carries no identifier). If you choose to send feedback we keep the reason and a short comment, anonymously. With a Team licence key, the extension contacts SendSure to fetch the organisation’s rules, sending only the licence key and a random install id (used to count devices in the console). If the organisation’s admins turn stats on, it also sends a date, a data type (e.g. “phone number”) and how many times that type was hidden before sending, e.g. “14 Dec · phone numbers · 3”, counting only from the day stats were turned on.',
          )}
        </p>
        <p>
          {t(
            'สถิตินี้ไม่มีข้อความ ไฟล์ ค่าที่ตรวจพบ ชื่อเว็บไซต์ หรือสิ่งที่ระบุตัวผู้ใช้หรือเครื่อง ผู้ดูแลขององค์กรเห็นเป็นยอดรวมทั้งองค์กรเท่านั้น สมาชิกดูได้ในหน้าตั้งค่าของส่วนขยายว่าเปิดสถิติอยู่หรือไม่ ไม่มีคีย์ใบอนุญาต = ส่วนขยายไม่ติดต่อเราเลย',
            'These stats contain no text, files, detected values, site names, or anything that identifies a person or device. The organisation’s admins see organisation-wide totals only. Members can see on the extension’s settings page whether stats are on. No licence key = the extension never contacts us at all.',
          )}
        </p>

        <h2 id="sharing">{t('การเปิดเผยและการโอนข้อมูลไปต่างประเทศ', 'Sharing and international transfers')}</h2>
        <p>{t('เราใช้ผู้ให้บริการต่อไปนี้ในการให้บริการ โดยให้เข้าถึงเฉพาะข้อมูลที่จำเป็น:', 'We use these providers to run the service, giving each only what it needs:')}</p>
        <table>
          <thead>
            <tr>
              <th>{t('ผู้ให้บริการ', 'Provider')}</th>
              <th>{t('หน้าที่', 'Role')}</th>
              <th>{t('ที่ตั้งข้อมูล', 'Location')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Cloudflare</td>
              <td>{t('โฮสต์เว็บไซต์และ API', 'Website and API hosting')}</td>
              <td>{t('เครือข่ายทั่วโลก', 'Global network')}</td>
            </tr>
            <tr>
              <td>Supabase</td>
              <td>{t('ฐานข้อมูลและระบบเข้าสู่ระบบ (แผนที่ชำระเงิน)', 'Database and sign-in (paid plans)')}</td>
              <td>{t('สิงคโปร์', 'Singapore')}</td>
            </tr>
            <tr>
              <td>Stripe</td>
              <td>{t('รับชำระเงิน (แผนที่ชำระเงิน)', 'Payments (paid plans)')}</td>
              <td>{t('สหรัฐอเมริกาและประเทศอื่น', 'United States and other countries')}</td>
            </tr>
            <tr>
              <td>Resend</td>
              <td>{t('ส่งอีเมลแจ้งเตือนเกี่ยวกับบัญชีและการชำระเงิน', 'Account and billing emails')}</td>
              <td>{t('สหรัฐอเมริกา', 'United States')}</td>
            </tr>
          </tbody>
        </table>
        <p>
          {t(
            'การโอนข้อมูลไปต่างประเทศทำตามมาตรา 28 และ 29 ของ PDPA โดยใช้ข้อตกลงการประมวลผลข้อมูลและมาตรการคุ้มครองที่เหมาะสมของผู้ให้บริการ เราอาจเปิดเผยข้อมูลเมื่อกฎหมายกำหนด เราไม่ขายหรือให้เช่าข้อมูลส่วนบุคคล',
            'International transfers follow sections 28 and 29 of the PDPA, under each provider’s data processing agreement and appropriate safeguards. We may disclose data where the law requires it. We never sell or rent personal data.',
          )}
        </p>

        <h2 id="retention">{t('ระยะเวลาเก็บ', 'Retention')}</h2>
        <ul>
          <li>{t('ข้อความติดต่อ: ไม่เกิน 2 ปีนับจากการติดต่อครั้งล่าสุด', 'Contact messages: up to 2 years after our last exchange')}</li>
          <li>{t('บัญชีและกฎขององค์กร: ตลอดการใช้บริการ และลบภายใน 90 วันหลังยกเลิก', 'Accounts and organisation rules: while you use the service, deleted within 90 days of cancelling')}</li>
          <li>{t('เอกสารการชำระเงินและภาษี: ตามที่กฎหมายภาษีและการบัญชีกำหนด (โดยทั่วไป 5 ปี)', 'Billing and tax records: as tax and accounting law requires (usually 5 years)')}</li>
          <li>{t('สถิติขององค์กร: 13 เดือน', 'Organisation stats: 13 months')}</li>
          <li>
            {t(
              'ประวัติการใช้งานของผู้ดูแล (ใครเปลี่ยนกฎ คีย์ แผน สมาชิก เมื่อไร มีอีเมลของผู้ทำรายการ ไม่มีเนื้อหาที่ผู้ใช้พิมพ์): 24 เดือน',
              'Admin activity log (who changed rules, keys, plan or members, and when, with the actor’s email, never anything users typed): 24 months',
            )}
          </li>
          <li>{t('รหัสสุ่มของการติดตั้งส่วนขยายที่ใช้แผน Team (เก็บเป็นแฮชเฉพาะองค์กร ใช้นับจำนวนเครื่องในคอนโซล ไม่ระบุตัวบุคคล): ลบเมื่อไม่ซิงก์ 90 วัน', 'Random install ids of extensions using the Team plan (kept only as an organisation-specific hash, to count devices in the console; identifies no person): deleted after 90 days without a sync')}</li>
          <li>{t('ความคิดเห็นตอนถอนการติดตั้ง (ไม่บังคับ ไม่ระบุตัวตน: เหตุผลที่เลือกและข้อความสั้นๆ ไม่มี IP หรือรหัสใดๆ): ไม่เกิน 12 เดือน', 'Uninstall feedback (optional and anonymous: the reason chosen and a short comment, no IP address or identifier): up to 12 months')}</li>
          <li>{t('ตัวนับจำกัดอัตราการเรียก (ผูกกับรหัสผู้ใช้หรือใบอนุญาต ไม่ใช่ IP): 2 วัน', 'Rate-limit counters (tied to a user or licence ID, never an IP address): 2 days')}</li>
          <li>{t('เมื่อลบองค์กร: สมาชิก กฎ ใบอนุญาต และสถิติถูกลบทันที ใบเสร็จและใบกำกับภาษีที่ออกแล้วเก็บไว้ตามกฎหมาย', 'When an organisation is deleted: members, rules, licences and stats are deleted at once; receipts and tax invoices already issued are kept as the law requires')}</li>
        </ul>

        <h2 id="security">{t('การรักษาความปลอดภัย', 'Security')}</h2>
        <p>
          {t('เราใช้มาตรการทางเทคนิคและการจัดการที่เหมาะสม รายละเอียดของส่วนขยายอยู่ที่หน้า', 'We use appropriate technical and organisational measures. Details for the extension are on the')}{' '}
          <A href="/security/">{t('ความปลอดภัย', 'Security page')}</A>
          {t(' เจ้าของและผู้ดูแลองค์กรต้องยืนยันตัวตนสองชั้น (แอป Authenticator) ก่อนเข้าถึงคีย์ กฎ และการชำระเงิน ', ' Owners and admins must use two-step sign-in (an authenticator app) before they can reach keys, rules and billing. ')}
          {t(' หากเกิดการละเมิดข้อมูลส่วนบุคคล เราจะแจ้งสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคลภายใน 72 ชั่วโมงตามที่กฎหมายกำหนด', '. If a personal data breach occurs, we will notify the PDPC Office within 72 hours as the law requires.')}
        </p>

        <h2 id="rights">{t('สิทธิของคุณ', 'Your rights')}</h2>
        <p>{t('ภายใต้ PDPA คุณมีสิทธิ:', 'Under the PDPA you have the right to:')}</p>
        <ul>
          <li>{t('ขอเข้าถึงและขอรับสำเนาข้อมูล (มาตรา 30)', 'access and get a copy of your data (s. 30)')}</li>
          <li>{t('ขอรับหรือขอให้โอนข้อมูลในรูปแบบที่อ่านได้ด้วยเครื่อง (มาตรา 31)', 'receive or transfer it in a machine-readable format (s. 31)')}</li>
          <li>{t('คัดค้านการประมวลผล (มาตรา 32)', 'object to processing (s. 32)')}</li>
          <li>{t('ขอให้ลบหรือทำให้ไม่สามารถระบุตัวตนได้ (มาตรา 33)', 'have it erased or anonymised (s. 33)')}</li>
          <li>{t('ขอให้ระงับการใช้ (มาตรา 34)', 'restrict its use (s. 34)')}</li>
          <li>{t('ขอให้แก้ไขให้ถูกต้อง (มาตรา 35)', 'have it corrected (s. 35)')}</li>
          <li>{t('ถอนความยินยอมเมื่อใดก็ได้ (มาตรา 19)', 'withdraw consent at any time (s. 19)')}</li>
          <li>{t('ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล', 'complain to the Office of the Personal Data Protection Committee (PDPC)')}</li>
        </ul>
        <p>
          {t('ส่งคำขอมาที่', 'Send requests to')} <a href={`mailto:${SITE.privacyEmail}`}>{SITE.privacyEmail}</a>{' '}
          {t('เราจะตอบภายใน 30 วัน', 'We will respond within 30 days.')}{' '}
          {t(
            'ข้อมูลที่อยู่ในเบราว์เซอร์ของคุณเท่านั้น คุณลบเองได้ทุกเมื่อในหน้าตั้งค่า หรือโดยถอนการติดตั้งส่วนขยาย เพราะเราไม่มีสำเนา',
            'Data that exists only in your browser you can delete yourself at any time, in settings or by uninstalling; we hold no copy.',
          )}
        </p>

        <h2 id="cws">{t('การเปิดเผยสำหรับ Chrome Web Store', 'Chrome Web Store disclosure')}</h2>
        <p>
          {t(
            'SendSure จัดการ “เนื้อหาของเว็บไซต์” และ “ข้อมูลที่ระบุตัวบุคคลได้” เฉพาะในเครื่อง เพื่อทำหน้าที่เดียวคือการปกป้องข้อมูลส่วนบุคคลก่อนส่ง ข้อมูลไม่ถูกขาย ไม่ถูกโอนให้บุคคลที่สาม ไม่ถูกใช้เพื่อวัตถุประสงค์อื่นที่ไม่เกี่ยวกับหน้าที่นี้ และไม่ถูกใช้เพื่อประเมินความน่าเชื่อถือทางเครดิตหรือการให้กู้ยืม',
            'SendSure handles “website content” and “personally identifiable information” only on the device, for its single purpose of protecting personal data before it is sent. This data is not sold, not transferred to third parties, not used for purposes unrelated to that single purpose, and not used to determine creditworthiness or for lending.',
          )}
        </p>
        <p>
          {t(
            'การใช้ข้อมูลที่ได้รับผ่าน API ของ Chrome เป็นไปตามนโยบายข้อมูลผู้ใช้ของ Chrome Web Store รวมถึงข้อกำหนดเรื่องการใช้แบบจำกัด (Limited Use)',
            'The use of information received through Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.',
          )}
        </p>

        <h2 id="changes">{t('การเปลี่ยนแปลงนโยบาย', 'Changes to this policy')}</h2>
        <p>
          {t(
            'เมื่อเราแก้ไขนโยบายนี้ เราจะปรับวันที่มีผลด้านบน หากเป็นการเปลี่ยนแปลงสำคัญ เราจะแจ้งผู้มีบัญชีทางอีเมลก่อนมีผล',
            'When we change this policy we update the effective date above. For significant changes, we email account holders before they take effect.',
          )}
        </p>
        <p className="dim">
          {t('ฉบับภาษาไทยเป็นฉบับหลัก หากมีความแตกต่างระหว่างสองภาษา', 'If the Thai and English versions differ, the Thai version prevails.')} <Todo>DRAFT</Todo>
        </p>
      </Prose>
    </Page>
  );
}
