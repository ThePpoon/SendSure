import { useT } from '../i18n';
import { Page } from '../ui';

/** Newest first, by date (from git history). The extension is at v0.2.0 in package.json; the release is not published yet. */
export default function Changelog() {
  const t = useT();
  const releases: Array<{ version: string; date: string; dateTh: string; groups: Array<[string, string[]]> }> = [
    {
      version: t('0.2.0 (ยังไม่ออก)', '0.2.0 (not released yet)'),
      date: '',
      dateTh: '',
      groups: [
        [
          t('แก้ไข', 'Fixed'),
          [
            t('“AI ตรวจไม่ทัน” บนข้อความยาว: โมเดลทำงานหลายเธรด (เร็วขึ้นประมาณ 2.7 เท่า) ตรวจล่วงหน้าตอนหยุดพิมพ์ จึงตอบทันทีเมื่อกด Enter ประมาณเวลารอตามความยาวข้อความ และยกเลิกงานที่ไม่มีใครรอแล้ว', '“AI check did not finish” on long text: the model now runs on several threads (about 2.7× faster), checks while you pause typing so Enter answers at once, waits as long as the text needs, and cancels work nobody waits for'),
            t('โมเดล AI ทำงานบน CPU ที่ไม่มี GPU ได้ (build ONNX Runtime ที่ถูกต้อง)', 'The AI model runs on a CPU without a GPU (the right ONNX Runtime build)'),
            t('การคลิกปุ่มส่งด้วยเมาส์ถูกดักไม่ครบบน ChatGPT, Gemini และ Perplexity (Enter ถูกดักปกติ): ตอนนี้ดักตั้งแต่ตอนกด ไม่ขึ้นกับป้ายปุ่ม ภาษา หรือเวลาที่ปุ่มปรากฏ และดักการส่งฟอร์มด้วย', 'A mouse click on the send button was not always caught on ChatGPT, Gemini and Perplexity (Enter was): it is now caught at the press, whatever the button’s label, language or when it appears, and form submits are caught too'),
            t('ไฟล์แรกที่แนบอ่านไม่ได้เมื่อหน้า offscreen ต้องถูกสร้างตอนนั้น', 'The first attachment could fail to read when the offscreen page had to be created on demand'),
          ],
        ],
        [
          t('ใหม่', 'New'),
          [
            t('ไฟล์ Word (.docx) และ Excel (.xlsx): ตรวจ แสดงตัวอย่าง และแนบไฟล์ชนิดเดิมที่ปิดข้อมูลแล้ว', 'Word (.docx) and Excel (.xlsx) files: check, preview, and attach a redacted file of the same type'),
            t('OCR ภาษาไทย+อังกฤษในเครื่องสำหรับรูปภาพและ PDF สแกน (ปิดอยู่ตอนติดตั้ง)', 'On-device Thai + English OCR for pictures and scanned PDFs (off by default)'),
            t('ตัวเลือกแทนด้วยค่าปลอมที่ดูสมจริง แทนรหัส [PERSON_1]', 'Option to replace with realistic made-up values instead of [PERSON_1] tags'),
            t('หยุด 10 นาที ปิดรายเว็บ และปุ่มลัด Alt+Shift+S พร้อมแถบบอกสถานะตลอดเวลาที่ไม่ได้ปกป้อง', 'Pause 10 minutes, switch single sites off, and an Alt+Shift+S shortcut, with a bar that shows whenever protection is off'),
            t('คลิกขวา “ตรวจข้อความที่เลือกด้วย SendSure” บนหน้าไหนก็ได้', 'Right-click “Check selected text with SendSure” on any page'),
            t('หน้าต้อนรับพร้อมสนามทดลองข้อมูลปลอมตอนติดตั้งครั้งแรก', 'A welcome page with a made-up-data playground on first install'),
            t('ตัวเลือกภาษาอังกฤษสำหรับ popup หน้าต่างรีวิว และการตั้งค่า (ภาษาไทยยังเป็นค่าเริ่มต้น)', 'English option for the popup, review window and settings (Thai stays the default)'),
            t('สรุปของสัปดาห์นี้ใน popup ตามประเภทและเว็บ (นับอย่างเดียว เก็บในเครื่อง)', '“This week” summary in the popup by type and site (counts only, stored locally)'),
            t('เว็บ AI เพิ่ม: Microsoft Copilot, Perplexity, DeepSeek (ทดสอบบนหน้าจำลองเท่านั้น) และบิลด์สำหรับ Microsoft Edge', 'More AI sites: Microsoft Copilot, Perplexity, DeepSeek (mock-page tested only) and a Microsoft Edge build'),
          ],
        ],
        [
          t('เปลี่ยนแปลง', 'Changed'),
          [
            t('โมเดล AI ปิดอยู่สำหรับผู้ติดตั้งใหม่ (ดาวน์โหลดประมาณ 0.9 GB) popup เสนอให้เปิดครั้งเดียว ผู้ใช้เดิมคงค่าเดิม', 'The AI model is off for new installs (a ~0.9 GB download); the popup offers it once. Existing users keep their setting'),
            t('สิทธิ์ใหม่: contextMenus สำหรับเมนูคลิกขวา (ไม่มีคำเตือนตอนติดตั้ง)', 'New permission: contextMenus for the right-click item (no install warning)'),
          ],
        ],
      ],
    },
    {
      version: t('ยังไม่ออก', 'Unreleased'),
      date: '',
      dateTh: '',
      groups: [
        [
          t('เว็บไซต์', 'Website'),
          [
            t('เว็บไซต์ภาษาไทยและอังกฤษ พร้อมหน้าราคา สำหรับองค์กร ความปลอดภัย คู่มือ และติดต่อเรา', 'Thai and English website with pricing, business, security, docs and contact pages'),
            t('นโยบายความเป็นส่วนตัว ข้อตกลงการใช้งาน และนโยบายการคืนเงิน', 'Privacy policy, terms of service and refund policy'),
          ],
        ],
        [
          t('แผน Team (ยังไม่เปิดขาย)', 'Team plan (not on sale yet)'),
          [
            t('คอนโซลบนเว็บ: องค์กร สมาชิก การชำระเงิน ใบเสร็จ/ใบกำกับภาษี', 'Web console: organisations, members, billing, receipts and tax invoices'),
            t('จัดการกฎขององค์กรจากคอนโซล แล้วส่งถึงส่วนขยายของทุกคน', 'Manage organisation rules in the console and deliver them to everyone’s extension'),
            t('คีย์ใบอนุญาตลงนามแบบ Ed25519 ตรวจได้แบบออฟไลน์ แจกผ่าน Chrome policy หรือวางในหน้าตั้งค่า', 'Ed25519-signed licence keys, verified offline, deployed by Chrome policy or pasted in settings'),
            t('สถิติขององค์กรแบบเลือกเปิด: วันที่ ประเภทข้อมูล จำนวน ไม่มีเนื้อหา', 'Opt-in organisation stats: date, data type and count; never content'),
          ],
        ],
        [
          t('คอนโซลใช้ง่ายขึ้น', 'Console usability'),
          [t('กล่องยืนยันก่อนทำสิ่งที่ย้อนยาก (นำสมาชิกออก ยกเลิกแผน ออก/ยกเลิกคีย์) หน้าว่างที่บอกว่าควรทำอะไร และหน้าแจ้งข้อผิดพลาดพร้อมปุ่มลองอีกครั้ง', 'Confirmation dialogs before hard-to-undo actions (removing members, cancelling the plan, rotating or revoking keys), empty states that say what to do, and error screens with a retry button')],
        ],
        [
          t('การเข้าถึง', 'Accessibility'),
          [t('ปรับให้ตรง WCAG 2.2 AA: ปุ่มข้ามไปเนื้อหา คอนทราสต์สี หัวตาราง ลำดับหัวข้อ และตรวจอัตโนมัติทุกหน้า', 'Aligned with WCAG 2.2 AA: skip link, colour contrast, table headers, heading order, and automatic checks on every page')],
        ],
        [
          t('บล็อก', 'Blog'),
          [t('บล็อกเรื่อง PDPA และการใช้ AI อย่างปลอดภัย 3 บทความแรก (ไทย/อังกฤษ) พร้อม RSS', 'A blog on the PDPA and using AI safely, with three first articles (Thai and English) and RSS')],
        ],
        [
          t('ถอนการติดตั้ง', 'Uninstall'),
          [t('หลังถอนการติดตั้ง Chrome เปิดหน้าขอความคิดเห็นแบบไม่บังคับและไม่ระบุตัวตน (ไม่มีรหัสหรือคุกกี้)', 'After uninstalling, Chrome opens an optional, anonymous feedback page (no identifiers, no cookies)')],
        ],
        [
          t('หน้าสถานะ', 'Status'),
          [t('หน้า “เว็บที่รองรับ” แสดงสถานะของ ChatGPT, Claude, Gemini, Facebook, Instagram และ Messenger พร้อมวันที่ตรวจล่าสุด', 'A “Supported sites” page shows the status of ChatGPT, Claude, Gemini, Facebook, Instagram and Messenger, with the date of the last check')],
        ],
        [
          t('รายงาน', 'Reports'),
          [
            t('รายงานประจำเดือนแบบ PDF (ไทย/อังกฤษ) สำหรับ DPO และผู้บริหาร สร้างในเบราว์เซอร์จากสถิติที่ไม่มีเนื้อหา', 'Monthly PDF report (Thai or English) for DPOs and management, made in the browser from content-free stats'),
          ],
        ],
        [
          t('แม่แบบกฎ', 'Rule templates'),
          [
            t('แม่แบบกฎสำหรับโรงพยาบาล ธนาคาร โรงเรียน ฝ่ายบุคคล สำนักงานกฎหมาย และหน่วยงานราชการ นำเข้าในคอนโซลได้ในคลิกเดียว และดูตัวอย่างบนเว็บไซต์', 'Rule templates for hospitals, banks, schools, HR, law firms and government agencies: one-click import in the console, preview on the website'),
          ],
        ],
        [
          t('การติดตั้งในองค์กร', 'Rollout'),
          [
            t('สถานะการติดตั้งในคอนโซล: จำนวนเครื่องที่ซิงก์และเวลาซิงก์ล่าสุด (นับอย่างเดียว ไม่ระบุตัวบุคคล)', 'Deployment status in the console: devices synced and last sync time (counts only, never who)'),
            t('ตัวช่วยติดตั้งทีละขั้น: Google Admin, Windows (Registry/GPO), JSON พร้อมขั้นตอนตรวจสอบ', 'Step-by-step rollout wizard: Google Admin, Windows (Registry/GPO) and plain JSON, with a verify step'),
          ],
        ],
        [
          t('ทดลองใช้แผน Team', 'Team trial'),
          [
            t('ทดลองใช้แผน Team ฟรี 14 วัน ไม่ต้องใช้บัตร (สูงสุด 5 ที่นั่ง) พร้อมอีเมลเตือนก่อนหมดเวลา ครบแล้วหยุดเอง ไม่มีการเรียกเก็บเงิน', 'Free 14-day Team trial with no card (up to 5 seats), with reminder emails before it ends. It stops on its own and nothing is charged'),
          ],
        ],
        [
          t('ความปลอดภัย', 'Security'),
          [
            t('ผู้ดูแลต้องยืนยันตัวตนสองชั้น (แอป Authenticator) และต้องยืนยันซ้ำก่อนแสดงคีย์ แก้ข้อมูลใบเสร็จ หรือลบองค์กร', 'Admins use two-step sign-in (authenticator app), with a fresh check before showing the key, changing receipt details or deleting the organisation'),
            t('ประวัติการใช้งานของผู้ดูแล: ใครทำอะไรเมื่อไร ไม่มีเนื้อหา', 'Admin activity log: who did what and when, never content'),
            t('ออกคีย์ใหม่และยกเลิกคีย์ทั้งหมดจากคอนโซล เปลี่ยนคีย์ลงนามได้โดยใบอนุญาตเดิมไม่เสีย', 'Rotate or revoke keys from the console; the signing key can change without breaking existing licences'),
            t('CSP แบบเข้ม ไม่มี unsafe-inline, จำกัดอัตราการเรียก, CORS เฉพาะส่วนขยายของเรา', 'Strict CSP with no unsafe-inline, rate limits, CORS limited to our extension'),
            t('รายงานผลตรวจความปลอดภัย (OWASP Top 10, ASVS ระดับ 2), นโยบายการแจ้งช่องโหว่, security.txt', 'Security audit report (OWASP Top 10, ASVS level 2), vulnerability disclosure policy, security.txt'),
          ],
        ],
        [
          t('ส่วนขยาย', 'Extension'),
          [
            t('หน้าตั้งค่ามีส่วน “แผน Team” สำหรับใส่คีย์ ไม่ใส่ = ทำงานเหมือนเดิมทุกอย่าง ไม่ติดต่อ server', 'Settings gain a “Team plan” section for the key. Without one everything works as before and nothing contacts a server'),
          ],
        ],
      ],
    },
    {
      version: 'v0.1.0',
      date: '12 December 2026',
      dateTh: '12 ธันวาคม 2569',
      groups: [
        [
          t('ใหม่', 'New'),
          [
            t(
              'Facebook, Instagram และ Messenger บนเว็บ: ตรวจโพสต์ คอมเมนต์ และแชท และปิดบางส่วนแทนการใช้รหัส (xxx-xxx-5678)',
              'Facebook, Instagram and Messenger on the web: posts, comments and chats are checked, with partial masking instead of placeholders (xxx-xxx-5678)',
            ),
            t('หน้ารีวิวและ popup ใหม่ในสไตล์ macOS', 'New macOS-style review panel and popup'),
            t('เว็บไซต์แรกของ SendSure พร้อมเดโมที่ใช้ตัวตรวจจริง', 'First SendSure website, with a demo running the real engine'),
          ],
        ],
      ],
    },
    {
      version: 'v0.1.0',
      date: '10 December 2026',
      dateTh: '10 ธันวาคม 2569',
      groups: [
        [
          t('รุ่นแรก', 'First release'),
          [
            t('ตรวจก่อนส่งบน ChatGPT, Claude และ Gemini: ตอนวาง ตอนกด Enter หรือปุ่มส่ง', 'Checks before sending on ChatGPT, Claude and Gemini: on paste, on Enter and on the send button'),
            t(
              'ตัวตรวจสามชั้น: กฎ (checksum เลขบัตร, Luhn) ภาษาไทยเชิงลึก และโมเดล AI ในเครื่องที่เลือกเปิดได้',
              'Three detection layers: rules (ID checksum, Luhn), Thai depth, and an optional on-device AI model',
            ),
            t('แทนค่าด้วยรหัสอย่าง [PERSON_1] และชี้ดูค่าจริงในคำตอบ', 'Placeholders such as [PERSON_1], with real values on hover in replies'),
            t('PDF และไฟล์ข้อความ: กักก่อนเว็บได้รับ แสดงหน้าจริง และสร้างไฟล์ที่ปิดข้อมูลแล้ว', 'PDFs and text files: held before upload, real page previews, and redacted copies'),
            t('กฎขององค์กร และการแจกผ่าน Chrome enterprise policy', 'Organisation rules and Chrome enterprise policy rollout'),
          ],
        ],
        [
          t('ความปลอดภัย', 'Security'),
          [t('ตรวจและแก้ช่องโหว่ H1–H5 และ M1–M5 (ดูหน้าความปลอดภัย)', 'Security review: issues H1–H5 and M1–M5 fixed (see the Security page)')],
        ],
      ],
    },
  ];

  return (
    <Page eyebrow={t('มีอะไรใหม่', 'Changelog')} title={t('มีอะไรใหม่ใน SendSure', 'What’s new in SendSure')}>
      <div className="wrap pad-end">
        {releases.map((r) => (
          <section className="release" key={r.date || r.version}>
            <div className="release-side">
              <b>{r.date ? t(r.dateTh, r.date) : r.version}</b>
              {r.date && <time>{r.version}</time>}
            </div>
            <div>
              {r.groups.map(([h, items]) => (
                <div key={h}>
                  <h2 className="h-sm">{h}</h2>
                  <ul>
                    {items.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}
