import { SITE } from '../config';
import { useT } from '../i18n';
import { A, Page, Prose } from '../ui';

/** Built from the security review in README.md ("ความปลอดภัย", 2026-12-10). Keep the two in step. */

type Status = 'fixed' | 'open' | 'na';

export default function Security() {
  const t = useT();
  const statusLabel: Record<Status, string> = { fixed: t('แก้แล้ว', 'Fixed'), open: t('ยังไม่แก้', 'Open'), na: t('ตามธรรมชาติของวิธีนี้', 'By design') };
  const issues: Array<[string, string, Status, string]> = [
    [
      'H1',
      t('ไม่รู้ว่าเว็บส่งข้อความที่แทนที่แล้วจริงหรือไม่', 'No way to know the site really sent the replaced text'),
      'fixed',
      t('หลังส่ง SendSure อ่านข้อความที่เว็บแสดง ถ้ายังเห็นค่าจริงจะเตือนทันที', 'After sending, SendSure reads the message the site shows and warns at once if a real value is still there.'),
    ],
    [
      'H2',
      t('ส่งผ่านช่องอื่น เช่น การแก้ไขข้อความ ไม่ถูกตรวจ', 'Other ways to send (editing a message) weren’t checked'),
      'fixed',
      t('ดัก Enter ในทุกช่องพิมพ์และปุ่มส่ง/บันทึกข้างช่องนั้น ไฟล์แนบถูกกักไว้ก่อนเว็บได้รับ', 'Enter is caught in every input, along with the Send/Save button next to it. Attachments are held before the site gets them.'),
    ],
    [
      'H3',
      t('หลบด้วย O แทน 0, เลขอารบิก/อีโมจิ, เว้นวรรค, [at], key แบ่งท่อน, ชื่ออังกฤษไม่มีคำนำหน้า', 'Evasion: O for 0, Arabic or emoji digits, spacing, [at], split keys, English names without a title'),
      'fixed',
      t('แปลงข้อความให้เป็นรูปมาตรฐานก่อนตรวจ และเพิ่มตัวตรวจใหม่ จับได้ 15 จาก 16 วิธี ที่เหลือคือ “081-555 ต่อ 0142” ซึ่งตั้งใจไม่จับ (“ต่อ” คือเบอร์ภายใน)', 'Text is normalised before checking, plus new detectors: 15 of 16 tricks are caught. The one left, “081-555 ext. 0142”, is intentional (an internal extension).'),
    ],
    [
      'H4',
      t('โมเดล AI ตรวจไม่ทัน แล้วข้อความถูกส่งไปเงียบๆ', 'The AI model timed out and the message went out silently'),
      'fixed',
      t('ถ้าโมเดลพร้อมแต่หมดเวลาหรือผิดพลาด จะถามก่อนส่งเสมอ', 'If the model is ready but times out or fails, SendSure always asks before sending.'),
    ],
    [
      'H5',
      t('ค่าจริงเข้าหน้าเว็บก่อนผู้ใช้ยืนยัน (ตอนวาง)', 'Real values entered the page before the user confirmed (on paste)'),
      'fixed',
      t('ถามตอนวาง ก่อนข้อความเข้าเว็บ', 'SendSure asks on paste, before the text reaches the site.'),
    ],
    [
      'M1',
      t('แสดงค่าจริงโดยเขียนลงหน้าเว็บ', 'Real values were shown by writing them into the page'),
      'fixed',
      t('รหัสคงอยู่ในหน้าเว็บ ค่าจริงแสดงในกล่องของ SendSure ที่เว็บอ่านไม่ได้ (closed shadow root)', 'Placeholders stay in the page; real values appear in SendSure’s own box, which the site can’t read (closed shadow root).'),
    ],
    [
      'M2',
      t('โมเดลไม่ล็อกเวอร์ชัน และ mirror รับ http ใดก็ได้', 'Model version not pinned; mirror accepted any http URL'),
      'fixed',
      t('ล็อกโมเดลที่ commit เดียว และ mirror ต้องเป็น https หรือ http บนเครื่องตัวเองเท่านั้น', 'The model is pinned to one commit, and a mirror must be https or http on the same machine.'),
    ],
    [
      'M3',
      t('สคริปต์ของเว็บสั่งหรืออ่านหน้ารีวิวได้', 'Page scripts could drive or read the review panel'),
      'fixed',
      t('closed shadow root และรับเฉพาะการกดของคนจริง (isTrusted)', 'Closed shadow root, and only real user input is accepted (isTrusted).'),
    ],
    ['M4', t('มีช่วง 0.3 วินาทีที่ไม่ตรวจ', 'A 0.3-second window went unchecked'), 'fixed', t('ลบทางลัดนั้นทิ้ง', 'The bypass was removed.')],
    [
      'M5',
      t('รายการ “ไม่ต้องถามอีก” ดูหรือแก้ไม่ได้', '“Don’t ask again” couldn’t be reviewed'),
      'fixed',
      t('popup แสดงรายการ (ปิดบางส่วน) และลบทีละรายการได้', 'The popup lists them (partly masked) and each can be removed.'),
    ],
    [
      t('ต่ำ', 'Low'),
      t('โหลดโมเดล 809 MB เองตอนติดตั้ง', 'The 809 MB model downloaded on install'),
      'fixed',
      t('โหลดเฉพาะเมื่อผู้ใช้เปิด “ใช้โมเดล AI” ปิดแล้วล้างออกจากหน่วยความจำ', 'It downloads only when “Use AI model” is turned on, and unloads when off.'),
    ],
    [
      t('ต่ำ', 'Low'),
      t('ONNX Runtime เป็นรุ่น dev', 'ONNX Runtime is a dev build'),
      'open',
      t('ผูกกับ Transformers.js 4.3.2 จะอัปเกรดพร้อมกันเมื่อมีรุ่นเสถียร', 'Tied to Transformers.js 4.3.2; both will be upgraded together once a stable release exists.'),
    ],
    [
      t('ต่ำ', 'Low'),
      t('รหัสบอกประเภทข้อมูลให้ AI รู้ เช่น [THAI_ID_1]', 'Placeholders tell the AI the data type, like [THAI_ID_1]'),
      'na',
      t('เป็นธรรมชาติของการแทนด้วยรหัส การแทนด้วยค่าปลอมที่ดูเหมือนจริงอยู่ในแผน', 'Inherent to placeholders. Realistic fake values are on the roadmap.'),
    ],
  ];

  const toc: Array<[string, string]> = [
    ['scope', t('ขอบเขต', 'Scope')],
    ['data', t('ข้อมูลอยู่ที่ไหน', 'Where data lives')],
    ['design', t('การออกแบบเพื่อความปลอดภัย', 'Security design')],
    ['review', t('ผลการตรวจช่องโหว่', 'Security review')],
    ['limits', t('สิ่งที่ยังไม่ครอบคลุม', 'Not covered')],
    ['report', t('แจ้งช่องโหว่', 'Report a vulnerability')],
  ];

  return (
    <Page
      eyebrow={t('ความปลอดภัยและความเป็นส่วนตัว', 'Security & privacy')}
      title={t('ป้องกันอะไร ไม่ป้องกันอะไร บอกตรงๆ', 'What we protect, and what we don’t')}
      lead={t(
        'เครื่องมือด้านความเป็นส่วนตัวควรตรวจสอบได้ หน้านี้อธิบายว่าข้อมูลอยู่ที่ไหน SendSure ออกแบบมากันอะไร ช่องโหว่ที่เราพบเองและสถานะการแก้ไข',
        'A privacy tool should be checkable. This page explains where data lives, what SendSure is built to stop, and the issues we found ourselves and how each was handled.',
      )}
    >
      <Prose
        toc={
          <>
            <b>{t('ในหน้านี้', 'On this page')}</b>
            {toc.map(([id, text]) => (
              <a key={id} href={`#${id}`}>
                {text}
              </a>
            ))}
          </>
        }
      >
        <h2 id="scope">{t('ขอบเขต', 'Scope')}</h2>
        <p>
          {t(
            'SendSure ป้องกันข้อมูลส่วนบุคคลไม่ให้ถูกส่งออกไปยัง server ของผู้ให้บริการ AI และไม่ให้ถูกโพสต์บนโซเชียลโดยไม่ตั้งใจ ทุกการตรวจเกิดในเบราว์เซอร์ของคุณ',
            'SendSure stops personal data from being sent to AI providers’ servers, and from being posted on social sites by accident. Every check runs in your browser.',
          )}
        </p>
        <div className="callout">
          <p>
            {t(
              'สิ่งที่พิมพ์ลงในช่องของเว็บ เว็บนั้นอ่านได้เสมอ ไม่ว่าจะใช้ส่วนขยายใด SendSure จึงถามตั้งแต่ตอนวาง ก่อนข้อความเข้าเว็บ และแทนค่าก่อนกดส่ง',
              'Whatever is typed into a site’s input, that site can read, whatever extension you use. That’s why SendSure asks at paste time, before text enters the page, and replaces values before sending.',
            )}
          </p>
        </div>

        <h2 id="data">{t('ข้อมูลอยู่ที่ไหน', 'Where data lives')}</h2>
        <table>
          <thead>
            <tr>
              <th>{t('ข้อมูล', 'Data')}</th>
              <th>{t('เก็บที่', 'Kept in')}</th>
              <th>{t('ส่งให้เราไหม', 'Sent to us?')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('ข้อความ ไฟล์ และค่าที่ตรวจพบ', 'Text, files and detected values')}</td>
              <td>{t('หน่วยความจำของแท็บ ระหว่างตรวจเท่านั้น', 'The tab’s memory, only while checking')}</td>
              <td>{t('ไม่', 'No')}</td>
            </tr>
            <tr>
              <td>{t('ตารางจับคู่รหัสกับค่าจริง', 'Placeholder ↔ real value map')}</td>
              <td>
                <code>chrome.storage.session</code> {t('(หายเมื่อปิดเบราว์เซอร์)', '(cleared when the browser closes)')}
              </td>
              <td>{t('ไม่', 'No')}</td>
            </tr>
            <tr>
              <td>{t('การตั้งค่า กฎขององค์กร รายการ “ไม่ต้องถาม”', 'Settings, organisation rules, “don’t ask again” list')}</td>
              <td>
                <code>chrome.storage.local</code>
              </td>
              <td>{t('ไม่', 'No')}</td>
            </tr>
            <tr>
              <td>{t('สถิติใน popup', 'Popup stats')}</td>
              <td>
                <code>chrome.storage.local</code> {t('— เวลา ชื่อเว็บ ประเภทและจำนวน ไม่มีเนื้อหา', '— time, site, types and counts; no content')}
              </td>
              <td>{t('ไม่', 'No')}</td>
            </tr>
          </tbody>
        </table>
        <p>
          {t(
            'การเชื่อมต่อเครือข่ายเพียงอย่างเดียวของส่วนขยายคือการดาวน์โหลดโมเดล AI จาก Hugging Face (หรือ mirror ที่คุณกำหนด) ครั้งเดียว และเฉพาะเมื่อเปิด “ใช้โมเดล AI” เท่านั้น ไม่มี telemetry ไม่มี log เนื้อหาใน console',
            'The extension’s only network traffic is a one-time download of the AI model from Hugging Face (or a mirror you set), and only when “Use AI model” is on. No telemetry, and no content in console logs.',
          )}
        </p>
        <p>
          {t(
            'เฉพาะเมื่อใส่คีย์ใบอนุญาตของแผน Team ส่วนขยายจะรับกฎจากคอนโซลโดยส่งแค่คีย์ และส่งสถิติเมื่อองค์กรเปิดเท่านั้น (วันที่ ประเภทข้อมูล จำนวน ไม่มีเนื้อหา) คีย์ลงนามแบบ Ed25519 ตรวจในเครื่องได้โดยไม่ต้องต่อเน็ต ไม่ต้องขอสิทธิ์เข้าเว็บเพิ่ม รายละเอียดอยู่ใน',
            'Only with a Team licence key does the extension fetch rules from the console, sending just the key, and send stats only if the organisation turns them on (date, data type, count; never content). Keys are Ed25519-signed and verified on the device without a network; no extra site permission is needed. Details are in the',
          )}{' '}
          <A href="/legal/privacy/">{t('นโยบายความเป็นส่วนตัว', 'privacy policy')}</A>.
        </p>

        <h2 id="design">{t('การออกแบบเพื่อความปลอดภัย', 'Security design')}</h2>
        <ul>
          <li>{t('ตรวจก่อนเว็บได้รับ: ตอนวาง ตอนกด Enter หรือปุ่มส่ง และตอนแนบไฟล์', 'Checked before the site receives anything: on paste, on Enter or the send button, and on attach.')}</li>
          <li>{t('หน้าต่างของ SendSure อยู่ใน closed shadow root สคริปต์ของเว็บอ่านหรือกดแทนผู้ใช้ไม่ได้', 'SendSure’s windows live in a closed shadow root: page scripts can’t read them or click for the user.')}</li>
          <li>{t('API key และ private key ถูกบล็อกเสมอ ส่งค่าจริงไม่ได้', 'API keys and private keys are always blocked; the original can’t be sent.')}</li>
          <li>{t('ตรวจซ้ำหลังส่ง: ถ้าเว็บส่งค่าจริงไป SendSure เตือนทันที', 'Re-checked after sending: if the site sent a real value anyway, SendSure warns at once.')}</li>
          <li>{t('PDF ที่ปิดข้อมูล: หน้าที่พบข้อมูลถูกวาดใหม่เป็นภาพพร้อมเผาแถบดำ ล้าง metadata แล้วอ่านไฟล์ใหม่อีกรอบ ถ้ายังพบค่าจริงจะไม่แนบ', 'Redacted PDFs: affected pages are re-drawn as images with bars burned in, metadata is cleared, and the file is read back; if a real value survives, it isn’t attached.')}</li>
          <li>{t('โมเดล AI ล็อกเวอร์ชัน และโหลดได้เฉพาะจาก https หรือเครื่องตัวเอง', 'The AI model is pinned and loads only over https or from the same machine.')}</li>
          <li>{t('โค้ดทั้งหมด ชุดทดสอบ 176 unit + 66 E2E และผล eval อยู่บน GitHub', 'All code, 176 unit and 66 end-to-end tests, and the eval results are on GitHub.')}</li>
        </ul>

        <h2 id="review">{t('ผลการตรวจช่องโหว่', 'Security review')}</h2>
        <p className="meta-line">{t('ตรวจและแก้เมื่อ 10 ธันวาคม 2569', 'Reviewed and fixed on 10 December 2026')}</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('รหัส', 'ID')}</th>
                <th>{t('ปัญหา', 'Issue')}</th>
                <th>{t('สถานะ', 'Status')}</th>
                <th>{t('วิธีแก้', 'Resolution')}</th>
              </tr>
            </thead>
            <tbody>
              {issues.map(([id, issue, st, fix]) => (
                <tr key={issue}>
                  <td>
                    <code>{id}</code>
                  </td>
                  <td>{issue}</td>
                  <td>
                    <span className={`status ${st}`}>{statusLabel[st]}</span>
                  </td>
                  <td>{fix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 id="limits">{t('สิ่งที่ยังไม่ครอบคลุม', 'Not covered yet')}</h2>
        <ul>
          <li>{t('ลายมือ และรูปถ่ายข้อความที่เอียงหรือเบลอมาก (OCR ที่เปิดเองใน popup อ่านรูปทั่วไปและ PDF สแกนได้ แต่ไม่ใช่ทุกกรณี)', 'Handwriting and badly tilted or blurred photos of text (the optional OCR in the popup reads ordinary pictures and scanned PDFs, but not everything)')}</li>
          <li>{t('รูปภาพ แผนภูมิ และลิงก์ที่ฝังอยู่ในไฟล์ Word/Excel, ไฟล์ .doc/.xls รุ่นเก่า, Canvas ของ ChatGPT และการพิมพ์ด้วยเสียง', 'Pictures, charts and links embedded inside Word/Excel files, old .doc / .xls files, ChatGPT Canvas, and voice input')}</li>
          <li>{t('แอปบนมือถือ เพราะ Chrome บนมือถือไม่รองรับส่วนขยาย', 'Mobile apps: Chrome on mobile doesn’t support extensions')}</li>
          <li>
            {t(
              'Claude, Gemini, Facebook และ Instagram ทดสอบกับ editor ตัวจริงบนหน้าจำลอง ถ้าเว็บเปลี่ยนหน้าตา ปุ่ม “ทดสอบ” ในส่วนขยายจะบอกได้',
              'Claude, Gemini, Facebook and Instagram are tested with their real editors on mock pages. If a site changes, the extension’s Test button will tell you.',
            )}
          </li>
        </ul>

        <h2 id="report">{t('แจ้งช่องโหว่ (Vulnerability disclosure)', 'Report a vulnerability (disclosure policy)')}</h2>
        <p>
          {t('ถ้าพบช่องโหว่ กรุณาส่งอีเมลมาที่', 'If you find a vulnerability, please email')} <a href={`mailto:${SITE.securityEmail}`}>{SITE.securityEmail}</a>{' '}
          {t('พร้อมขั้นตอนที่ทำซ้ำได้', 'with steps to reproduce.')}
        </p>
        <ul>
          <li>{t('ใช้ข้อมูลสมมติเท่านั้น และไม่เข้าถึง แก้ไข หรือเก็บข้อมูลจริงของใคร', 'Use fabricated data only, and don’t access, change or keep anyone’s real data.')}</li>
          <li>{t('เราตอบรับภายใน 3 วันทำการ และแจ้งผลประเมินเบื้องต้นภายใน 7 วัน', 'We acknowledge within 3 business days and give a first assessment within 7 days.')}</li>
          <li>{t('ขอเวลา 90 วันก่อนเปิดเผยต่อสาธารณะ หรือจนกว่าจะแก้เสร็จ แล้วแต่อย่างใดจะเร็วกว่า', 'Please give us 90 days before publishing, or until it is fixed, whichever comes first.')}</li>
          <li>{t('การวิจัยโดยสุจริตตามข้อนี้ เราจะไม่ดำเนินการทางกฎหมาย และยินดีให้เครดิตหากคุณต้องการ', 'Good-faith research under this policy won’t be pursued legally by us, and we’re glad to credit you if you wish.')}</li>
        </ul>
        <p>
          <b>{t('อยู่ในขอบเขต', 'In scope')}:</b> {t('ส่วนขยาย เว็บไซต์ คอนโซล (/app/) และ API (/api/)', 'the extension, the website, the console (/app/) and the API (/api/).')} <b>{t('นอกขอบเขต', 'Out of scope')}:</b>{' '}
          {t(
            'การโจมตีให้ระบบล่ม สแปมหรือหลอกลวงพนักงานและลูกค้า การโจมตีทางกายภาพ และช่องโหว่ของบริการภายนอก (Supabase, Stripe, Cloudflare, Resend ให้แจ้งผู้ให้บริการนั้นโดยตรง)',
            'denial-of-service testing, spam or social engineering of staff or customers, physical attacks, and issues in third-party services (Supabase, Stripe, Cloudflare, Resend: report those to them).',
          )}
        </p>
        <p>
          {t('ข้อมูลติดต่อนี้อยู่ใน', 'This contact is also published at')} <a href="/.well-known/security.txt">/.well-known/security.txt</a>
          {t(' และไฟล์ SECURITY.md ใน ', ' and in SECURITY.md in the ')}
          <a href={`${SITE.githubUrl}/blob/master/SECURITY.md`}>{t('ที่เก็บโค้ด', 'repository')}</a>.
        </p>
        <h2 id="thanks">{t('ขอบคุณ', 'Thanks')}</h2>
        <p>{t('ยังไม่มีผู้แจ้งช่องโหว่ที่ได้รับการยืนยัน เราจะลงชื่อผู้ที่ยินยอมไว้ที่นี่', 'No confirmed reports yet. People who agree to be named will be listed here.')}</p>
      </Prose>
    </Page>
  );
}
