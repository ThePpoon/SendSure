import { SITE } from '../../config';
import { useT } from '../../i18n';
import { A, Todo } from '../../ui';
import { DocsLayout } from './DocsLayout';

/**
 * Admin guide. The policy format is public/managed_schema.json, read by src/org/store.ts and cleaned by
 * parseOrg() in src/org/rules.ts; the rule kinds and limits below mirror termError() there.
 */

const EXAMPLE = `{
  "rules": [
    {
      "id": "codename",
      "name": "ชื่อโครงการลับ",
      "tag": "PROJECT",
      "kind": "words",
      "terms": ["Project Falcon", "โครงการเหยี่ยว"],
      "block": true
    },
    {
      "id": "emp",
      "name": "รหัสพนักงาน",
      "tag": "EMPLOYEE_ID",
      "kind": "pattern",
      "terms": ["EMP-#####"]
    },
    {
      "id": "case",
      "name": "เลขเคส",
      "tag": "CASE",
      "kind": "regex",
      "terms": ["CASE-\\\\d{6}"]
    }
  ],
  "allow": ["02-123-4567", "support@example.com"]
}`;

export default function Admin() {
  const t = useT();
  const id = SITE.extensionId;
  const linuxPolicy = `{
  "ExtensionInstallForcelist": ["${id}"],
  "3rdparty": {
    "extensions": {
      "${id}": {
        "rules": [ … ],
        "allow": [ … ]
      }
    }
  }
}`;
  return (
    <DocsLayout
      title={t('คู่มือผู้ดูแลระบบ', 'Admin guide')}
      lead={t(
        'เพิ่มข้อมูลที่มีแต่องค์กรของคุณรู้ว่าสำคัญ แล้วแจกให้ทุกเครื่องผ่าน Chrome enterprise policy ใช้ได้ฟรี',
        'Add the data only your organisation knows is sensitive, then roll it out to every machine with Chrome enterprise policy. Free.',
      )}
      sections={[
        ['rules', t('กฎขององค์กร', 'Organisation rules')],
        ['kinds', t('ชนิดของกฎ', 'Rule kinds')],
        ['options', t('ตัวเลือกของกฎ', 'Rule options')],
        ['json', t('รูปแบบ JSON', 'JSON format')],
        ['policy', t('แจกผ่าน Chrome policy', 'Chrome policy rollout')],
        ['verify', t('ตรวจผล', 'Verify')],
        ['console', t('คอนโซล Team', 'Team console')],
      ]}
    >
      <h2 id="rules">{t('กฎขององค์กร', 'Organisation rules')}</h2>
      <p>
        {t(
          'เปิดหน้าตั้งค่าได้จาก popup → “ข้อมูลขององค์กร” หรือคลิกขวาที่ไอคอน → ตัวเลือก กฎบันทึกอัตโนมัติ และมีผลกับแท็บแชทที่เปิดอยู่ทันที รายการที่ตรงกับกฎจะถูกถามก่อนส่งเหมือนข้อมูลส่วนตัวอื่น',
          'Open settings from the popup → “ข้อมูลขององค์กร” (Organisation data), or right-click the icon → Options. Rules save automatically and apply to open chat tabs at once. Matches are asked about before sending, like any other personal data.',
        )}
      </p>
      <p>
        {t(
          'ช่อง “ทดลองตรวจ” ในหน้าเดียวกันให้พิมพ์ตัวอย่างแล้วเห็นทันทีว่า SendSure จะถามเรื่องอะไร',
          'The “ทดลองตรวจ” (Try it) box on the same page shows instantly what SendSure would ask about for any sample text.',
        )}
      </p>

      <p>
        {t('เริ่มจากแม่แบบสำหรับโรงพยาบาล ธนาคาร โรงเรียน ฝ่ายบุคคล สำนักงานกฎหมาย หรือหน่วยงานราชการได้ที่', 'Start from a template for hospitals, banks, schools, HR, law firms or government agencies at')} <A href="/templates/">/templates/</A>{t(' (ในคอนโซล: แท็บกฎ → นำเข้าแม่แบบ)', ' (in the console: Rules → Import a template)')}
      </p>
      <h2 id="kinds">{t('ชนิดของกฎ', 'Rule kinds')}</h2>
      <table>
        <thead>
          <tr>
            <th>{t('ชนิด', 'Kind')}</th>
            <th>{t('ใช้กับ', 'For')}</th>
            <th>{t('ตัวอย่าง', 'Example')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>words</code> {t('คำ / รายชื่อ', 'words / list')}
            </td>
            <td>{t('ชื่อโครงการ ลูกค้า ระบบภายใน ไม่สนตัวพิมพ์เล็ก/ใหญ่ คำภาษาอังกฤษจับทั้งคำ', 'Project, client or system names. Case-insensitive; English terms match whole words.')}</td>
            <td>
              <code>Project Falcon</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>pattern</code> {t('รูปแบบเลข', 'number pattern')}
            </td>
            <td>
              <code>#</code> {t('ตัวเลข', 'digit')} · <code>@</code> {t('ตัวอักษร', 'letter')} · <code>*</code> {t('ตัวอักษรหรือตัวเลข', 'letter or digit')} ·{' '}
              {t('ขีดหรือเว้นวรรคจะมีหรือไม่มีก็ได้', 'a dash or space may or may not be there')}
            </td>
            <td>
              <code>EMP-#####</code> {t('จับ', 'matches')} <code>EMP-00123</code>, <code>emp00123</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>regex</code>
            </td>
            <td>{t('JavaScript regular expression หนึ่งตัวต่อบรรทัด ไม่ต้องใส่ / ครอบ', 'One JavaScript regular expression per line, without the / delimiters')}</td>
            <td>
              <code>CASE-\d{'{6}'}</code>
            </td>
          </tr>
        </tbody>
      </table>
      <p>{t('SendSure ไม่ยอมบันทึกกฎที่จะจับกว้างเกินไป:', 'SendSure refuses rules that would match too much:')}</p>
      <ul>
        <li>{t('คำต้องยาวอย่างน้อย 2 ตัวอักษร', 'Words must be at least 2 characters')}</li>
        <li>{t('รูปแบบเลขต้องมี # @ หรือ * อย่างน้อย 3 ตัว', 'Patterns need at least 3 of # @ *')}</li>
        <li>{t('regex ต้องถูกต้อง และต้องไม่จับข้อความว่าง', 'A regex must be valid and must not match empty text')}</li>
      </ul>

      <h2 id="options">{t('ตัวเลือกของกฎ', 'Rule options')}</h2>
      <ul>
        <li>
          <b>{t('รหัสแทน', 'Placeholder')}</b>{' '}
          {t('— ตั้งชื่อรหัสเองได้ เช่น PROJECT จะได้ [PROJECT_1] กฎขององค์กรชนะตัวตรวจทั่วไปเมื่อจับข้อความเดียวกัน', '— choose the family, e.g. PROJECT gives [PROJECT_1]. Organisation rules win over built-in detectors on the same text.')}
        </li>
        <li>
          <b>{t('ห้ามส่ง', 'Never send')}</b> {t('— ผู้ใช้ติ๊กออกในหน้ารีวิวไม่ได้ เหมือน API key', '— users can’t untick the item in the review panel, like an API key.')}
        </li>
        <li>
          <b>{t('ไม่ต้องถาม', 'Allow-list')}</b>{' '}
          {t(
            '— ค่าที่ไม่ใช่ความลับ เช่น เบอร์ call center หรืออีเมลกลางของบริษัท SendSure จะไม่ถามเลย แม้ตัวตรวจอื่นหรือโมเดล AI จะจับได้',
            '— values that aren’t secret, like your call-centre number or shared mailbox. SendSure never asks about them, even if another detector or the AI model flags them.',
          )}
        </li>
        <li>
          <b>{t('ส่งออก / นำเข้า JSON', 'Export / import JSON')}</b> {t('— แชร์ชุดกฎในทีม หรือใช้เป็นค่าของ Chrome policy', '— share rule sets with your team, or use them as the Chrome policy value.')}
        </li>
      </ul>

      <h2 id="json">{t('รูปแบบ JSON', 'JSON format')}</h2>
      <p>
        {t('ไฟล์ที่ส่งออกจากหน้าตั้งค่าและค่าของ Chrome policy ใช้รูปแบบเดียวกัน (schema:', 'Exported files and the Chrome policy value share one format (schema:')}{' '}
        <a href={`${SITE.githubUrl}/blob/master/public/managed_schema.json`}>managed_schema.json</a>)
      </p>
      <pre>
        <code>{EXAMPLE}</code>
      </pre>
      <table>
        <thead>
          <tr>
            <th>{t('ฟิลด์', 'Field')}</th>
            <th>{t('ความหมาย', 'Meaning')}</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['id', t('รหัสของกฎ ไม่ซ้ำกัน', 'Unique rule ID')],
              ['name', t('ชื่อที่แสดงในหน้ารีวิว (ไม่เกิน 60 ตัวอักษร)', 'Name shown in the review panel (up to 60 characters)')],
              ['tag', t('ชื่อรหัสแทน A–Z และ _ เท่านั้น', 'Placeholder family, A–Z and _ only')],
              ['kind', 'words | pattern | regex'],
              ['terms', t('รายการคำ รูปแบบ หรือ regex', 'List of words, patterns or regexes')],
              ['block', t('true = ห้ามส่งค่าจริง', 'true = never send the original')],
              ['enabled', t('false = ปิดกฎไว้ชั่วคราว (ค่าเริ่มต้น true)', 'false = rule switched off (default true)')],
              ['allow', t('ค่าที่ไม่ต้องถาม (อย่างน้อย 2 ตัวอักษร)', 'Values never flagged (at least 2 characters)')],
            ] as const
          ).map(([f, m]) => (
            <tr key={f}>
              <td>
                <code>{f}</code>
              </td>
              <td>{m}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="dim">{t('รายการที่ไม่ถูกต้องจะถูกข้ามไป ไม่ทำให้กฎอื่นเสีย', 'Invalid entries are skipped without affecting the other rules.')}</p>

      <h2 id="policy">{t('แจกผ่าน Chrome enterprise policy', 'Roll out with Chrome enterprise policy')}</h2>
      <p>
        {t(
          'กฎจาก policy แสดงในหน้าตั้งค่าแบบล็อก ผู้ใช้แก้หรือลบไม่ได้ แต่ยังเพิ่มกฎของตัวเองได้ ทุกวิธีด้านล่างใช้ได้ฟรี',
          'Rules from policy appear locked in settings: users can’t edit or remove them, but can still add their own. Every method below is free.',
        )}
      </p>
      <div className="callout">
        <p>
          {t('รหัสส่วนขยาย (extension ID) ของ SendSure:', 'SendSure’s extension ID:')} <Todo>{id}</Todo>
        </p>
      </div>

      <h3>Google Admin console (Chrome Enterprise / Google Workspace)</h3>
      <ol>
        <li>{t('ไปที่ Devices → Chrome → Apps & extensions → Users & browsers แล้วเลือกหน่วยองค์กร', 'Go to Devices → Chrome → Apps & extensions → Users & browsers and pick the organisational unit')}</li>
        <li>{t('เพิ่ม SendSure จาก Chrome Web Store และตั้งเป็น “Force install”', 'Add SendSure from the Chrome Web Store and set it to “Force install”')}</li>
        <li>{t('ในช่อง “Policy for extensions” วาง JSON ของกฎ แล้วบันทึก', 'Paste your rules JSON into “Policy for extensions” and save')}</li>
      </ol>

      <h3>Windows (Group Policy / Registry)</h3>
      <p>
        {t('สร้างค่า REG_SZ ชื่อ', 'Create REG_SZ values named')} <code>rules</code> {t('และ', 'and')} <code>allow</code> {t('ใต้คีย์', 'under')}
      </p>
      <pre>
        <code>{`HKLM\\Software\\Policies\\Google\\Chrome\\3rdparty\\extensions\\${id}\\policy`}</code>
      </pre>
      <p>
        {t('ใส่ค่าเป็นข้อความ JSON ของอาร์เรย์นั้นๆ และบังคับติดตั้งด้วย policy', 'Each value holds that array as JSON text. Force-install with the')} <code>ExtensionInstallForcelist</code>.
      </p>

      <h3>macOS (configuration profile / MDM)</h3>
      <p>
        {t('ใช้ profile ที่มี preference domain', 'Use a profile with the preference domain')} <code>{`com.google.Chrome.extensions.${id}`}</code>{' '}
        {t('และใส่คีย์', 'containing the keys')} <code>rules</code> {t('และ', 'and')} <code>allow</code>
      </p>

      <h3>Linux</h3>
      <p>
        {t('วางไฟล์ JSON ใน', 'Put a JSON file in')} <code>/etc/opt/chrome/policies/managed/</code>
      </p>
      <pre>
        <code>{linuxPolicy}</code>
      </pre>

      <h2 id="verify">{t('ตรวจผล', 'Verify')}</h2>
      <ol>
        <li>
          {t('เปิด', 'Open')} <code>chrome://policy</code> {t('กด “Reload policies” แล้วดูว่ามีค่าของ SendSure', 'click “Reload policies” and check SendSure’s values are listed')}
        </li>
        <li>{t('เปิดหน้าตั้งค่าของ SendSure กฎจาก policy ต้องแสดงพร้อมป้าย “ล็อก”', 'Open SendSure’s settings: policy rules should show with a “ล็อก” (Locked) badge')}</li>
        <li>{t('ลองพิมพ์ตัวอย่างในช่อง “ทดลองตรวจ”', 'Try a sample in the “ทดลองตรวจ” (Try it) box')}</li>
      </ol>
      <p>{t('แนะนำให้ทดลองกับเครื่องกลุ่มเล็กก่อนแจกทั้งองค์กร', 'We recommend piloting with a small group of machines before rolling out to everyone.')}</p>

      <h2 id="console">{t('คอนโซลของแผน Team', 'The Team console')}</h2>
      <p>
        {t(
          'แผน Team ให้จัดการกฎจากคอนโซลบนเว็บ แล้วกฎจะถึงทุกคนในทีมโดยอัตโนมัติ ไม่ต้องแก้ policy ทุกครั้งที่เปลี่ยนกฎ การแจกกฎผ่าน Chrome policy แบบด้านบนยังใช้ได้ฟรีเหมือนเดิม',
          'The Team plan lets you manage rules from a web console and delivers them to everyone automatically, without touching the policy each time rules change. Rolling out rules with Chrome policy as above stays free.',
        )}{' '}
        <A href="/pricing/">{t('ดูราคา', 'See pricing')}</A>
      </p>
      <ol>
        <li>{t('ในคอนโซล แท็บ “กฎขององค์กร”: เขียนกฎ หรือนำเข้า JSON ที่ส่งออกจากส่วนขยาย แล้วกดบันทึก', 'In the console’s Rules tab, write rules (or import JSON exported from the extension) and save.')}</li>
        <li>
          {t('แท็บ “ติดตั้งให้ทีม”: แสดงคีย์ใบอนุญาต แล้วดาวน์โหลด policy (มีคีย์', 'Deploy tab: show the licence key and download the policy (it holds the key')} <code>license</code>
          {t(') ตั้งค่าแบบเดียวกับหัวข้อ “แจกผ่าน Chrome policy” หรือให้สมาชิกวางคีย์เองในหน้าตั้งค่าของส่วนขยาย', '), then apply it as in “Roll out with Chrome policy”, or have members paste the key on the extension’s settings page.')}
        </li>
        <li>{t('ส่วนขยายตรวจคีย์ในเครื่อง (ไม่ต้องต่อเน็ต) แล้วรับกฎทุกไม่กี่ชั่วโมง เก็บไว้ใช้ตอนออฟไลน์', 'The extension checks the key on the device (no network needed), then fetches rules every few hours and keeps them for offline use.')}</li>
      </ol>
      <p>
        {t('องค์กรใหม่ทดลองแผน Team ได้ฟรี 14 วันโดยไม่ต้องใช้บัตร (แท็บ “การชำระเงิน”) สูงสุด 5 ที่นั่ง ครบแล้วฟีเจอร์ Team หยุดเอง ไม่มีการเรียกเก็บเงิน', 'New organisations can try the Team plan free for 14 days with no card (Billing tab), up to 5 seats. After that Team features pause on their own and nothing is charged.')}
      </p>
      <p>
        {t('แท็บ “สถิติ” ดาวน์โหลดรายงาน PDF รายเดือนสำหรับ DPO และผู้บริหารได้ทั้งภาษาไทยและอังกฤษ สร้างในเบราว์เซอร์ของคุณจากสถิติที่ไม่มีเนื้อหา และระบุขอบเขตของตัวเลขไว้ในรายงาน', 'The Stats tab downloads a monthly PDF report for your DPO and management, in Thai or English. It is made in your browser from the content-free stats and states what the numbers do and don’t cover.')}
      </p>
      <h3>{t('ความปลอดภัยของบัญชีผู้ดูแล', 'Securing admin accounts')}</h3>
      <ul>
        <li>
          {t(
            'เจ้าของและผู้ดูแลต้องเปิดการยืนยันตัวตนสองชั้นด้วยแอป Authenticator (เช่น Google Authenticator, Microsoft Authenticator, 1Password) คอนโซลจะพาตั้งค่าตอนเข้าครั้งแรก สมาชิกทั่วไปเปิดเองได้ที่แท็บ “ความปลอดภัย” แต่ไม่บังคับ',
            'Owners and admins must turn on two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…). The console walks you through it the first time. Ordinary members can turn it on under the Security tab, but it is optional.',
          )}
        </li>
        <li>
          {t(
            'การแสดงคีย์ใบอนุญาต การแก้ข้อมูลใบเสร็จ การเปิดหน้าจัดการบัตร และการลบองค์กร จะขอรหัสจากแอปอีกครั้งเสมอ (รหัสต้องใหม่ภายใน 5 นาที)',
            'Showing the licence key, changing receipt details, opening the card portal and deleting the organisation always ask for a fresh code from the app (within the last 5 minutes).',
          )}
        </li>
        <li>
          {t(
            'ถ้าคีย์รั่ว: แท็บ “ติดตั้งให้ทีม” กด “ออกคีย์ใหม่” คีย์เก่าทุกอันจะซิงก์ไม่ได้ทันที (เครื่องที่ใช้คีย์เก่าจะเก็บกฎที่ดาวน์โหลดไว้และยังป้องกันต่อ จนกว่าคุณจะแจกคีย์ใหม่) หรือกด “ยกเลิกคีย์ทั้งหมด” เพื่อหยุดทุกเครื่องโดยไม่ออกคีย์ใหม่',
            'If the key leaks: on the Deploy tab press “Rotate”. Every older key stops syncing at once (devices on an old key keep the rules they already downloaded and keep protecting until you hand out the new key). “Revoke all keys” stops every device without issuing a new one.',
          )}
        </li>
        <li>
          {t(
            'แท็บ “ประวัติการใช้งาน” แสดงว่าใครทำอะไรเมื่อไร (เปลี่ยนกฎ แสดงหรือหมุนคีย์ เชิญหรือลบสมาชิก เปลี่ยนแผน) เก็บ 24 เดือน และไม่มีเนื้อหาที่ผู้ใช้พิมพ์',
            'The Activity tab shows who did what and when (rule changes, showing or rotating the key, inviting or removing members, plan changes). It is kept for 24 months and never holds anything users typed.',
          )}
        </li>
        <li>{t('ถ้าคุณทำโทรศัพท์ที่มีแอป Authenticator หาย ให้เจ้าของคนอื่นถอดและเชิญคุณใหม่ หรือติดต่อเรา', 'If you lose the phone with your authenticator app, another owner can remove and re-invite you, or contact us.')}</li>
      </ul>
      <p>
        {t(
          'สิ่งที่ส่วนขยายส่งไปที่ SendSure: คีย์ใบอนุญาตกับรหัสสุ่มของการติดตั้ง (ใช้นับจำนวนเครื่อง ไม่ระบุตัวบุคคล) และถ้าองค์กรเปิดสถิติ จะส่ง “วันที่ ประเภทข้อมูล จำนวน” เพิ่ม ไม่มีข้อความ ไฟล์ หรือค่าที่ตรวจพบ คีย์ใช้ได้ถึงสิ้นรอบบิล + 14 วันและต่ออายุเอง เมื่อหมดอายุ เฉพาะการซิงก์และสถิติหยุด กฎที่ดาวน์โหลดไว้ยังป้องกันต่อ',
          'What the extension sends to SendSure: the licence key and a random install id (so the console can count devices, never who), plus, if your organisation turns stats on, “date, data type, count”. Never text, files or detected values. Keys last until the end of the billing period + 14 days and renew themselves. When one expires only syncing and stats stop; rules already downloaded keep protecting.',
        )}
      </p>
    </DocsLayout>
  );
}
