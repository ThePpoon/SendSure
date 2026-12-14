import { SITE, isPlaceholder } from '../../config';
import { useT } from '../../i18n';
import { A } from '../../ui';
import { DocsLayout } from './DocsLayout';

/** The extension's UI is Thai; English docs quote the Thai label followed by a translation. */
export default function Install() {
  const t = useT();
  const storeLive = !isPlaceholder(SITE.chromeWebStoreUrl);
  return (
    <DocsLayout
      title={t('ติดตั้ง SendSure', 'Install SendSure')}
      lead={t('ใช้เวลาไม่ถึงนาที ไม่ต้องสมัคร ไม่ต้องดาวน์โหลดโมเดล', 'Takes under a minute. No sign-up, no model download.')}
      sections={[
        ['requirements', t('สิ่งที่ต้องมี', 'Requirements')],
        ['store', 'Chrome Web Store'],
        ['source', t('ติดตั้งจากโค้ด', 'From source')],
        ['check', t('ตรวจว่าทำงาน', 'Check it works')],
        ['model', t('โมเดล AI (เลือกได้)', 'AI model (optional)')],
        ['remove', t('ถอนการติดตั้ง', 'Uninstall')],
      ]}
    >
      <h2 id="requirements">{t('สิ่งที่ต้องมี', 'Requirements')}</h2>
      <ul>
        <li>{t('Google Chrome บนคอมพิวเตอร์ (Windows, macOS, Linux หรือ ChromeOS)', 'Google Chrome on a computer (Windows, macOS, Linux or ChromeOS)')}</li>
        <li>{t('ไม่ต้องมีบัญชี และไม่ต้องใช้อินเทอร์เน็ตหลังติดตั้ง', 'No account, and no internet connection needed after installing')}</li>
      </ul>
      <p className="dim">{t('Chrome บนมือถือไม่รองรับส่วนขยาย จึงยังใช้กับแอปบนมือถือไม่ได้', 'Chrome on mobile doesn’t support extensions, so phone apps aren’t covered.')}</p>

      <h2 id="store">{t('ติดตั้งจาก Chrome Web Store', 'Install from the Chrome Web Store')}</h2>
      {storeLive ? (
        <ol>
          <li>
            {t('เปิด', 'Open')} <a href={SITE.chromeWebStoreUrl}>{t('หน้า SendSure บน Chrome Web Store', 'SendSure on the Chrome Web Store')}</a>
          </li>
          <li>{t('กด “เพิ่มใน Chrome” แล้วยืนยัน', 'Click “Add to Chrome” and confirm')}</li>
          <li>{t('กดไอคอนจิ๊กซอว์ที่แถบเครื่องมือ แล้วปักหมุด SendSure ไว้', 'Click the puzzle-piece icon in the toolbar and pin SendSure')}</li>
        </ol>
      ) : (
        <div className="callout">
          <p>
            {t(
              'SendSure กำลังจะเปิดบน Chrome Web Store ระหว่างนี้ติดตั้งจากโค้ดได้ตามขั้นตอนด้านล่าง',
              'SendSure is coming to the Chrome Web Store. Until then, install it from source with the steps below.',
            )}
          </p>
        </div>
      )}

      <h2 id="source">{t('ติดตั้งจากโค้ด', 'Install from source')}</h2>
      <p>{t('สำหรับนักพัฒนา หรือถ้าต้องการตรวจโค้ดก่อนใช้ ต้องมี Node.js และ Git', 'For developers, or if you want to inspect the code first. Needs Node.js and Git.')}</p>
      <pre>
        <code>{`git clone ${SITE.githubUrl}.git
cd SendSure
npm install
npm run build        # → .output/chrome-mv3`}</code>
      </pre>
      <ol>
        <li>
          {t('เปิด', 'Open')} <code>chrome://extensions</code>
        </li>
        <li>{t('เปิด “Developer mode” ที่มุมขวาบน', 'Turn on “Developer mode” in the top-right corner')}</li>
        <li>
          {t('กด “Load unpacked” แล้วเลือกโฟลเดอร์', 'Click “Load unpacked” and choose the folder')} <code>.output/chrome-mv3</code>
        </li>
      </ol>
      <p>{t('แก้โค้ดแล้ว build ใหม่ ให้กดปุ่มรีโหลด ⟳ ที่การ์ดของ SendSure', 'After rebuilding, click the reload ⟳ button on the SendSure card.')}</p>

      <h2 id="check">{t('ตรวจว่าทำงาน', 'Check it works')}</h2>
      <ol>
        <li>
          {t(
            'เปิดหรือรีเฟรช ChatGPT, Claude หรือ Gemini (แท็บที่เปิดก่อนติดตั้งต้องกด F5)',
            'Open or refresh ChatGPT, Claude or Gemini (tabs opened before installing need F5)',
          )}
        </li>
        <li>{t('ให้ช่องพิมพ์ว่างไว้', 'Leave the message box empty')}</li>
        <li>
          {t('กดไอคอน SendSure แล้วกด “ทดสอบ” ในส่วน “ทดสอบระบบบนหน้านี้”', 'Click the SendSure icon, then “ทดสอบ” (Test) under “ทดสอบระบบบนหน้านี้” (Test on this page)')}
        </li>
      </ol>
      <p>
        {t(
          'การทดสอบตรวจว่า SendSure หาช่องพิมพ์และปุ่มส่งเจอ เขียนลงช่องได้ แทนที่ข้อความที่วางได้ ดัก Enter ก่อนเว็บส่ง และเปิดหน้ารีวิวได้ ใช้ข้อมูลปลอม ไม่ส่งข้อความจริง และล้างช่องพิมพ์ให้เมื่อเสร็จ',
          'The test checks that SendSure finds the message box and send button, can write to the box, replaces pasted text, catches Enter before the site sends, and opens the review panel. It uses fake data, sends nothing and clears the box afterwards.',
        )}
      </p>
      <p>
        {t('ถ้าข้อไหนไม่ผ่าน มักเป็นเพราะเว็บเปลี่ยนหน้าตา ส่งภาพผลทดสอบมาที่', 'If a step fails, the site has usually changed its layout. Send a screenshot of the result to')}{' '}
        <a href={`${SITE.githubUrl}/issues`}>GitHub Issues</a> {t('หรือ', 'or')} <A href="/contact/">{t('ติดต่อเรา', 'contact us')}</A>
      </p>

      <h2 id="model">{t('โมเดล AI (เลือกได้)', 'The AI model (optional)')}</h2>
      <p>
        {t(
          'กฎภาษาไทยทำงานทันทีหลังติดตั้ง โมเดล AI ช่วยจับชื่อภาษาอังกฤษและรูปแบบที่กฎไม่รู้จัก เปิดได้ใน popup ที่ “ใช้โมเดล AI ช่วยตรวจ”',
          'The Thai rules work as soon as SendSure is installed. The AI model also catches English names and patterns the rules don’t know. Turn it on in the popup with “ใช้โมเดล AI ช่วยตรวจ” (Use the AI model).',
        )}
      </p>
      <ul>
        <li>{t('ดาวน์โหลดครั้งเดียวจาก Hugging Face: ประมาณ 809 MB (มี GPU) หรือ 917 MB (ไม่มี GPU)', 'Downloads once from Hugging Face: about 809 MB with a GPU, 917 MB without')}</li>
        <li>{t('ระหว่างดาวน์โหลด กฎภาษาไทยทำงานเต็มที่แล้ว', 'The Thai rules keep working fully while it downloads')}</li>
        <li>{t('หลังดาวน์โหลด ใช้ได้แม้ไม่มีอินเทอร์เน็ต', 'Once downloaded, it works offline')}</li>
        <li>
          {t('ไม่มีเน็ตหรือเน็ตไม่เสถียร: ตั้ง mirror ในเครื่องได้ที่ “ขั้นสูง” → “แหล่งโมเดล (mirror)” ดูวิธีใน', 'No reliable internet? Set a local mirror under “ขั้นสูง” (Advanced) → “แหล่งโมเดล (mirror)”. See the')}{' '}
          <a href={`${SITE.githubUrl}#readme`}>README</a>
        </li>
      </ul>

      <h2 id="remove">{t('ถอนการติดตั้ง', 'Uninstall')}</h2>
      <p>
        {t(
          'คลิกขวาที่ไอคอน SendSure แล้วเลือก “นำออกจาก Chrome” การตั้งค่าและโมเดลที่ดาวน์โหลดไว้จะถูกลบไปด้วย',
          'Right-click the SendSure icon and choose “Remove from Chrome”. Settings and the downloaded model are removed with it.',
        )}
      </p>
    </DocsLayout>
  );
}
