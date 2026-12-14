import { SITE } from '../../config';
import { useT } from '../../i18n';
import { A } from '../../ui';
import { DocsLayout } from './DocsLayout';

export default function Usage() {
  const t = useT();
  return (
    <DocsLayout
      title={t('วิธีใช้ SendSure', 'Using SendSure')}
      lead={t('ใช้ AI เหมือนเดิม SendSure จะเข้ามาเฉพาะตอนที่พบข้อมูลส่วนตัว', 'Use AI as you always do. SendSure steps in only when it finds personal data.')}
      sections={[
        ['typing', t('ระหว่างพิมพ์', 'While typing')],
        ['paste', t('ตอนวาง', 'Pasting')],
        ['send', t('ตอนส่ง', 'Sending')],
        ['replies', t('คำตอบของ AI', 'AI replies')],
        ['files', t('ไฟล์แนบ', 'Attachments')],
        ['secrets', t('รหัสลับและ API key', 'Secrets and API keys')],
        ['social', 'Facebook / Instagram'],
        ['popup', t('ตัวเลือกใน popup', 'Popup options')],
        ['trouble', t('แก้ปัญหา', 'Troubleshooting')],
      ]}
    >
      <h2 id="typing">{t('ระหว่างพิมพ์', 'While typing')}</h2>
      <p>
        {t(
          'SendSure ไม่แก้ข้อความเอง แค่ขีดเส้นใต้ข้อมูลส่วนตัวที่พบ และแสดงป้ายมุมขวาบนว่า “พบข้อมูลส่วนตัว N รายการ · จะถามก่อนส่ง”',
          'SendSure doesn’t change your text. It underlines personal data and shows a badge in the top-right corner: “3 personal items found · will ask before sending”.',
        )}
      </p>

      <h2 id="paste">{t('ตอนวาง', 'Pasting')}</h2>
      <p>
        {t(
          'ถ้าข้อความที่วางมีข้อมูลส่วนตัว SendSure ถามทันที ก่อนข้อความเข้าหน้าเว็บ: “แทนที่ N รายการแล้ววาง” หรือ “ไม่วาง” ค่าจริงจึงไม่เข้าเว็บโดยไม่ตั้งใจ ตอบแล้ว ตอนส่งจะไม่ถามซ้ำ',
          'If pasted text contains personal data, SendSure asks right away, before the text reaches the page: replace N items and paste, or don’t paste. Real values never land in the page by accident, and you won’t be asked again when sending.',
        )}
      </p>
      <p>
        {t('อยากให้แทนที่ทันทีโดยไม่ถาม: เปิด “แทนที่ทันทีเมื่อวาง (ไม่ถาม)” ใน popup', 'To replace without being asked, turn on “แทนที่ทันทีเมื่อวาง (ไม่ถาม)” (Replace on paste, don’t ask) in the popup.')}
      </p>

      <h2 id="send">{t('ตอนส่ง', 'Sending')}</h2>
      <ol>
        <li>{t('กด Enter หรือปุ่มส่ง SendSure เปิดหน้ารีวิวที่แสดงทุกรายการที่พบ', 'Press Enter or the send button. SendSure opens a review panel listing everything it found.')}</li>
        <li>{t('เลือกทั้งหมด หรือติ๊กออกรายการที่ต้องการส่งตามจริง', 'Keep everything selected, or untick items you want to send as is.')}</li>
        <li>{t('กด “ยืนยัน แทนที่ N รายการและส่ง” (หรือกด Enter อีกครั้ง)', 'Click “Replace N items and send” (or press Enter again).')}</li>
      </ol>
      <p>
        {t(
          'AI ได้รับเฉพาะรหัส เช่น [THAI_ID_1] และ [PERSON_1] ค่าเดียวกันได้รหัสเดิมตลอดแชท AI จึงยังเข้าใจว่าใครเป็นใคร',
          'The AI receives only placeholders such as [THAI_ID_1] and [PERSON_1]. The same value keeps the same placeholder for the whole chat, so the AI can still tell who is who.',
        )}
      </p>
      <p>
        {t(
          'รายการที่ติ๊กออกจะส่งตามจริง และจะไม่ถามซ้ำในแชทนั้น ดูหรือลบรายการเหล่านี้ได้ที่ popup ในส่วน “ส่งตามจริงโดยไม่ถามซ้ำ”',
          'Unticked items are sent as is and won’t be asked about again in that chat. Review or remove them in the popup under “ส่งตามจริงโดยไม่ถามซ้ำ” (Sent as is, not asked again).',
        )}
      </p>
      <p>
        {t(
          'หลังส่ง SendSure อ่านข้อความที่เว็บแสดง ถ้ายังเห็นค่าที่ควรถูกแทนที่ จะเตือนทันที',
          'After sending, SendSure reads the message the site shows. If a value that should have been replaced is still there, it warns you at once.',
        )}
      </p>

      <h2 id="replies">{t('คำตอบของ AI', 'AI replies')}</h2>
      <p>
        {t(
          'รหัสอย่าง [PERSON_1] ในคำตอบยังคงอยู่ในหน้าเว็บ ชี้เมาส์ที่รหัสเพื่อดูค่าจริงในกล่องของ SendSure พร้อมปุ่มคัดลอก ค่าจริงไม่ถูกเขียนลงหน้าเว็บ',
          'Placeholders such as [PERSON_1] stay in the reply. Hover one to see the real value in SendSure’s own box, with a copy button. The real value is never written into the page.',
        )}
      </p>
      <p className="dim">{t('ปุ่มคัดลอกของเว็บเองจะได้ข้อความที่มีรหัส ไม่ใช่ค่าจริง', 'The site’s own copy button copies the placeholders, not the real values.')}</p>

      <h2 id="files">{t('ไฟล์แนบ', 'Attachments')}</h2>
      <p>
        {t(
          'PDF และไฟล์ข้อความ (txt, csv, md, json…) ถูกกักไว้ก่อนเว็บได้รับ เพราะบางเว็บอัปโหลดทันทีที่แนบ SendSure อ่านไฟล์ในเครื่อง ถ้าพบข้อมูลส่วนตัวจะแสดงตัวอย่าง:',
          'PDFs and text files (txt, csv, md, json…) are held before the site gets them, because some sites upload the moment you attach. SendSure reads the file on your device; if it finds personal data, it shows a preview:',
        )}
      </p>
      <ul>
        <li>{t('ทุกค่าที่พบ พร้อมหน้าและข้อความรอบๆ ติ๊กออกได้ถ้าจับผิด', 'Every value found, with its page and surrounding text. Untick anything flagged by mistake.')}</li>
        <li>{t('PDF แสดงหน้าจริง มีแถบดำพร้อมรหัสทับทุกจุดที่จะปิด', 'PDFs show the real pages, with a black bar and placeholder over every spot to be hidden.')}</li>
        <li>{t('“+ ปิดเพิ่มเอง”: ลากกรอบบนหน้าเพื่อปิดส่วนที่ระบบหาไม่เจอ', '“+ ปิดเพิ่มเอง” (Hide more): drag a box over anything the checker missed.')}</li>
      </ul>
      <p>{t('จากนั้นเลือก:', 'Then choose:')}</p>
      <ul>
        <li>
          <b>{t('ปิดข้อมูลแล้วแนบ', 'Redact and attach')}</b>{' '}
          {t(
            '— ได้ไฟล์ชนิดเดิมชื่อ *-redacted หน้าที่มีข้อมูลถูกวาดใหม่พร้อมเผาแถบดำ ค่าจริงหายจากไฟล์ และ SendSure อ่านไฟล์ใหม่อีกรอบก่อนแนบ',
            '— a file of the same type named *-redacted. Affected pages are re-drawn with the bars burned in, so the real values are gone from the file, and SendSure reads it back before attaching.',
          )}
        </li>
        <li>
          <b>{t('ไม่แนบไฟล์', 'Don’t attach')}</b>, <b>{t('แนบตามเดิม', 'Attach the original')}</b> {t('หรือ', 'or')} <b>{t('วางเป็นข้อความแทน', 'Paste as text instead')}</b>
        </li>
      </ul>
      <p className="dim">
        {t(
          'รูปภาพ ไฟล์ Word/Excel, PDF สแกน และ PDF ที่มีรหัสผ่าน ยังตรวจไม่ได้ SendSure จะแจ้งว่าไฟล์นั้นยังไม่ได้ตรวจ',
          'Images, Word/Excel files, scanned PDFs and password-protected PDFs can’t be checked yet; SendSure tells you the file wasn’t checked.',
        )}
      </p>

      <h2 id="secrets">{t('รหัสลับและ API key', 'Secrets and API keys')}</h2>
      <p>
        {t(
          'API key, token และ private key ถูกบล็อกเสมอ ติ๊กออกไม่ได้ จึงส่งค่าจริงไม่ได้ กฎขององค์กรที่ตั้งเป็น “ห้ามส่ง” ทำงานแบบเดียวกัน',
          'API keys, tokens and private keys are always blocked: they can’t be unticked, so the original can’t be sent. Organisation rules marked “never send” work the same way.',
        )}
      </p>

      <h2 id="social">{t('Facebook, Instagram และ Messenger', 'Facebook, Instagram and Messenger')}</h2>
      <p>
        {t(
          'บนโซเชียล คนอ่านคือคน ไม่ใช่ AI SendSure จึงไม่ใช้รหัส แต่ปิดบางส่วน และเตือนเฉพาะข้อมูลร้ายแรง ไม่ถามเรื่องชื่อเพื่อนที่แท็กหรือลิงก์',
          'On social sites, people read your post, not an AI. So SendSure masks part of the value instead of using placeholders, and only warns about serious data, never about tagged friends or links.',
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t('ข้อมูล', 'Data')}</th>
            <th>{t('ก่อน', 'Before')}</th>
            <th>{t('หลัง', 'After')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t('เบอร์โทร', 'Phone')}</td>
            <td>081-234-5678</td>
            <td>xxx-xxx-5678</td>
          </tr>
          <tr>
            <td>{t('อีเมล', 'Email')}</td>
            <td>somchai@example.com</td>
            <td>s***@example.com</td>
          </tr>
          <tr>
            <td>{t('ที่อยู่', 'Address')}</td>
            <td>{t('99/1 ม.3 ศรีราชา ชลบุรี 20110', '99/1 Moo 3, Si Racha, Chon Buri 20110')}</td>
            <td>(ที่อยู่ถูกซ่อน)</td>
          </tr>
        </tbody>
      </table>
      <p>
        {t(
          'ตรวจทุกช่อง ทั้งโพสต์ คอมเมนต์ และแชท ตอนกด Enter หรือปุ่ม Post/Send/โพสต์/ส่ง ใช้ได้เฉพาะบนเว็บในคอมพิวเตอร์',
          'Every box is checked (posts, comments and chats) on Enter or the Post/Send button. Works on the web on a computer only.',
        )}
      </p>

      <h2 id="popup">{t('ตัวเลือกใน popup', 'Popup options')}</h2>
      <ul>
        <li>{t('เปิด/ปิด SendSure และดูจำนวนรายการที่ปกป้องใน 7 วัน (เก็บแค่ประเภทและจำนวน)', 'Turn SendSure on or off, and see items protected in the last 7 days (types and counts only)')}</li>
        <li>{t('เลือกประเภทข้อมูลที่จะตรวจ', 'Choose which data types to check')}</li>
        <li>{t('ถามเมื่อวาง / แทนที่ทันทีเมื่อวาง / ชี้ที่รหัสเพื่อดูค่าจริง', 'Ask on paste / replace on paste / hover placeholders to see real values')}</li>
        <li>{t('ใช้โมเดล AI ช่วยตรวจ และความมั่นใจขั้นต่ำของ AI', 'Use the AI model, and its minimum confidence')}</li>
        <li>
          {t('ข้อมูลขององค์กร: ดู', 'Organisation data: see the')} <A href="/docs/admin/">{t('คู่มือผู้ดูแลระบบ', 'admin guide')}</A>
        </li>
      </ul>

      <h2 id="trouble">{t('แก้ปัญหา', 'Troubleshooting')}</h2>
      <table>
        <thead>
          <tr>
            <th>{t('อาการ', 'Symptom')}</th>
            <th>{t('ลองทำ', 'Try')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t('SendSure ไม่ถามอะไรเลย', 'SendSure never asks')}</td>
            <td>{t('รีเฟรชแท็บ (F5) ตรวจว่า SendSure เปิดอยู่ใน popup แล้วกด “ทดสอบ”', 'Refresh the tab (F5), check SendSure is on in the popup, then run the test')}</td>
          </tr>
          <tr>
            <td>{t('ถามเรื่องที่ไม่ใช่ข้อมูลส่วนตัว', 'It flags something that isn’t personal')}</td>
            <td>{t('ติ๊กออกแล้วส่ง จะไม่ถามซ้ำในแชทนั้น ถ้าเป็นค่าที่องค์กรใช้ประจำ เพิ่มในรายการ “ไม่ต้องถาม”', 'Untick it and send; it won’t ask again in that chat. For values your organisation uses often, add them to the allow-list')}</td>
          </tr>
          <tr>
            <td>{t('พลาดชื่อภาษาอังกฤษ', 'English names are missed')}</td>
            <td>{t('เปิด “ใช้โมเดล AI ช่วยตรวจ” ใน popup', 'Turn on the AI model in the popup')}</td>
          </tr>
          <tr>
            <td>{t('ผลทดสอบไม่ผ่าน', 'The test fails')}</td>
            <td>
              {t('เว็บอาจเปลี่ยนหน้าตา ส่งภาพผลทดสอบมาที่', 'The site may have changed. Send a screenshot to')} <a href={`${SITE.githubUrl}/issues`}>GitHub Issues</a>
            </td>
          </tr>
        </tbody>
      </table>
    </DocsLayout>
  );
}
