import { useT } from '../i18n';
import { A, Btn, Page } from '../ui';

export default function Business() {
  const t = useT();
  const why: Array<[string, string]> = [
    [
      t('PDPA ยังใช้บังคับ แม้เป็นแชท AI', 'PDPA still applies in an AI chat'),
      t(
        'ข้อมูลส่วนบุคคลที่พนักงานวางลงแชท AI ถูกส่งไปยังผู้ให้บริการภายนอก ซึ่งมักอยู่นอกประเทศ องค์กรในฐานะผู้ควบคุมข้อมูลต้องมีฐานทางกฎหมายรองรับการเปิดเผยนั้น',
        'Personal data pasted into an AI chat goes to an outside provider, often abroad. As the data controller, your organisation needs a legal basis for that disclosure.',
      ),
    ],
    [
      t('ห้ามใช้ มักไม่ได้ผล', 'Banning AI rarely works'),
      t(
        'เมื่อห้ามใช้ AI พนักงานมักหันไปใช้บัญชีส่วนตัวแทน ซึ่งองค์กรมองไม่เห็นและควบคุมไม่ได้เลย',
        'When AI is banned, people tend to use personal accounts instead, which the organisation can neither see nor control.',
      ),
    ],
    [
      t('เครื่องมือทั่วไปไม่รู้จักข้อมูลไทย', 'Generic tools miss Thai data'),
      t(
        'เลขบัตรประชาชน ที่อยู่แบบหมู่/ตำบล ชื่อที่ขึ้นต้นด้วยนาย/นาง ทะเบียนรถ และเลข HN มักหลุดจากตัวตรวจที่สร้างมาสำหรับภาษาอังกฤษ',
        'Thai ID numbers, moo/tambon addresses, names after นาย/นาง, licence plates and hospital numbers slip past detectors built for English.',
      ),
    ],
  ];
  const how: Array<[string, string]> = [
    [
      t('ไม่มีตัวกลาง', 'No middleman'),
      t(
        'ไม่มี proxy ไม่ต้องดักทราฟฟิก การตรวจเกิดในเบราว์เซอร์ของพนักงาน เนื้อหาจึงไม่ผ่าน server ของเราหรือของใคร',
        'No proxy and no traffic interception. Checking happens in each employee’s browser, so content never passes through our servers or anyone else’s.',
      ),
    ],
    [
      t('พนักงานยังทำงานได้', 'People keep working'),
      t(
        'ถามครั้งเดียวก่อนส่ง แล้วแทนค่าจริงด้วยรหัส AI จึงยังตอบได้ตรงเรื่อง และพนักงานดูค่าจริงในคำตอบได้บนจอของตัวเอง',
        'One question before sending, then real values become placeholders. The AI still answers to the point, and employees see real values in replies on their own screen.',
      ),
    ],
    [
      t('กฎเฉพาะองค์กร', 'Your own rules'),
      t(
        'เพิ่มชื่อโครงการลับ รายชื่อลูกค้า หรือรูปแบบรหัสภายใน และกำหนดว่ารายการไหนห้ามส่งค่าจริงเด็ดขาด',
        'Add code names, client lists or internal ID formats, and mark which ones may never be sent as is.',
      ),
    ],
    [
      t('ตรวจสอบได้', 'Open to inspection'),
      t(
        'โค้ด ชุดทดสอบ และผลความแม่นยำเปิดให้ดูบน GitHub พร้อมรายการช่องโหว่ที่ตรวจพบและสถานะการแก้ไข',
        'Code, tests and accuracy results are on GitHub, along with the issues we found and how each was fixed.',
      ),
    ],
  ];
  const uses: Array<[string, string, string]> = [
    ['HN', t('โรงพยาบาลและคลินิก', 'Hospitals and clinics'), t('ชื่อผู้ป่วย เลขบัตรประชาชน เลข HN/AN ในการสรุปเวชระเบียนหรือร่างจดหมายส่งตัว', 'Patient names, Thai IDs and HN/AN numbers in record summaries and referral letters')],
    ['HR', t('ฝ่ายบุคคล', 'HR'), t('ใบสมัครงาน ที่อยู่ เบอร์โทร และรหัสพนักงาน ตอนให้ AI ช่วยคัดหรือสรุป', 'Applications, addresses, phone numbers and staff IDs when AI helps screen or summarise')],
    ['LAW', t('กฎหมายและบัญชี', 'Legal and accounting'), t('ชื่อลูกความ เลขผู้เสียภาษี เลขบัญชี และชื่อคู่สัญญาในการร่างหรือทบทวนเอกสาร', 'Client names, tax IDs, account numbers and counterparties when drafting or reviewing')],
    ['CS', t('บริการลูกค้า', 'Customer service'), t('เบอร์ลูกค้า ที่อยู่จัดส่ง และเลขคำสั่งซื้อ ตอนให้ AI ช่วยร่างคำตอบ', 'Customer phones, delivery addresses and order numbers when AI drafts replies')],
  ];
  const steps: Array<[string, string]> = [
    [
      t('ทดลองกับทีมเล็ก', 'Pilot with a small team'),
      t('ติดตั้งฟรีจาก Chrome Web Store ไม่ต้องสมัคร ใช้ปุ่ม “ทดสอบ” ในส่วนขยายเพื่อยืนยันว่าทำงานบนเว็บที่ทีมใช้', 'Install free from the Chrome Web Store, no sign-up. The Test button confirms it works on the sites your team uses.'),
    ],
    [
      t('เขียนกฎขององค์กร', 'Write your rules'),
      t('เพิ่มคำ รูปแบบเลข หรือ regex ในหน้าตั้งค่า แล้วลองตรวจกับตัวอย่างได้ทันที ส่งออกเป็น JSON เมื่อพร้อม', 'Add words, number patterns or regex in settings and try them on a sample right away. Export to JSON when ready.'),
    ],
    [
      t('แจกให้ทั้งองค์กร', 'Roll out to everyone'),
      t('ติดตั้งและล็อกกฎผ่าน Chrome enterprise policy (ฟรี) หรือจัดการจากคอนโซลกลางของแผน Team', 'Force-install and lock rules with Chrome enterprise policy (free), or manage them from the Team console.'),
    ],
  ];

  return (
    <Page
      eyebrow={t('สำหรับองค์กร', 'For business')}
      title={t('ให้ทีมใช้ AI ได้ โดยข้อมูลลูกค้าไม่หลุดออกไป', 'Let your team use AI. Keep customer data in.')}
      lead={t(
        'SendSure ตรวจในเครื่องของพนักงานแต่ละคน ก่อนข้อมูลส่วนบุคคลจะออกจากเบราว์เซอร์ไปถึง ChatGPT, Claude หรือ Gemini ไม่ต้องติดตั้ง proxy และไม่ต้องส่งข้อมูลผ่าน server ของใคร',
        'SendSure checks on each employee’s device, before personal data leaves the browser for ChatGPT, Claude or Gemini. No proxy to install, and nothing passes through anyone’s server.',
      )}
    >
      <div className="wrap cta-row cta-tight">
        <Btn href="/contact/?plan=demo">{t('ขอเดโม', 'Request a demo')}</Btn>
        <Btn kind="ghost" href="/pricing/">
          {t('ดูราคา', 'See pricing')}
        </Btn>
      </div>

      <section className="sec soft">
        <div className="wrap">
          <p className="eyebrow">{t('ทำไมต้องคิดเรื่องนี้', 'Why it matters')}</p>
          <h2>{t('AI อยู่ในงานทุกวันแล้ว ข้อมูลส่วนบุคคลก็ตามไปด้วย', 'AI is in everyday work. Personal data follows it there.')}</h2>
          <div className="grid-3">
            {why.map(([h, p]) => (
              <div className="card" key={h}>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <p className="eyebrow">{t('SendSure ต่างอย่างไร', 'How SendSure is different')}</p>
          <h2>{t('ปกป้องข้อมูลโดยไม่ต้องมองเห็นข้อมูล', 'Protection without seeing the data')}</h2>
          <div className="grid-2">
            {how.map(([h, p]) => (
              <div className="card" key={h}>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec soft">
        <div className="wrap">
          <p className="eyebrow">{t('ตัวอย่างการใช้งาน', 'Where teams use it')}</p>
          <h2>{t('ทุกทีมที่ทำงานกับข้อมูลของคน', 'Every team that works with people’s data')}</h2>
          <div className="grid-4">
            {uses.map(([k, h, p]) => (
              <div className="card" key={k}>
                <span className="kicker">{k}</span>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <p className="eyebrow">{t('เริ่มใช้ในองค์กร', 'Rolling it out')}</p>
          <h2>{t('สามขั้นตอน เริ่มได้วันนี้โดยไม่ต้องจ่าย', 'Three steps, and you can start today for free')}</h2>
          <div className="grid-3">
            {steps.map(([h, p], i) => (
              <div className="card" key={h}>
                <span className="kicker">0{i + 1}</span>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            ))}
          </div>
          <p className="sub">
            <A href="/docs/admin/">{t('อ่านคู่มือผู้ดูแลระบบ →', 'Read the admin guide →')}</A>
          </p>
        </div>
      </section>

      <section className="sec soft">
        <div className="wrap narrow">
          <p className="eyebrow">{t('ผู้ดูแลเห็นอะไร', 'What admins see')}</p>
          <h2>{t('องค์กรเห็นภาพรวม ไม่เห็นเนื้อหา', 'Your organisation sees the trend, never the content')}</h2>
          <div className="table-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th>{t('ข้อมูล', 'Data')}</th>
                  <th>{t('ผู้ดูแลเห็น', 'Admins see it')}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [t('กฎขององค์กรและรายการไม่ต้องถาม', 'Organisation rules and allow-list'), true],
                    [t('ประเภทข้อมูลและจำนวนที่พบ เช่น “เบอร์โทร: 3” (Team, เลือกเปิด)', 'Data types and counts, like “phone: 3” (Team, opt-in)'), true],
                    [t('ข้อความที่พนักงานพิมพ์หรือวาง', 'What employees type or paste'), false],
                    [t('ไฟล์ที่แนบ', 'Attached files'), false],
                    [t('ค่าจริงที่ตรวจพบ (ชื่อ เบอร์ เลขบัตร)', 'The detected values (names, numbers, IDs)'), false],
                    [t('คำตอบของ AI', 'AI replies'), false],
                  ] as const
                ).map(([d, y]) => (
                  <tr key={d}>
                    <td>{d}</td>
                    <td>
                      <span className={y ? 'yes' : 'no'} role="img" aria-label={y ? t('เห็น', 'Yes') : t('ไม่เห็น', 'No')} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">
            {t(
              'ข้อจำกัดที่ควรรู้: ใช้ได้บน Google Chrome และ Microsoft Edge บนคอมพิวเตอร์ ยังไม่รองรับแอปบนมือถือ OCR (ปิดอยู่ตอนติดตั้ง) อ่านลายมือไม่ได้ และรูปภาพที่ฝังอยู่ในไฟล์ Word/Excel ยังไม่ถูกตรวจ SendSure ช่วยลดความเสี่ยง แต่ไม่ได้แทนนโยบายและการอบรมขององค์กร',
              'Good to know: SendSure works in Google Chrome and Microsoft Edge on desktop. It doesn’t cover mobile apps; OCR (off after install) can’t read handwriting; and pictures embedded in Word/Excel files are not checked. It reduces risk; it doesn’t replace your policies and training.',
            )}
          </p>
        </div>
      </section>

      <section className="sec dark">
        <div className="wrap final-in">
          <h2>{t('ดูการทำงานจริงกับข้อมูลแบบที่ทีมคุณใช้', 'See it work on the kind of data your team handles')}</h2>
          <p className="sub">{t('เดโม 30 นาที ทางออนไลน์ ใช้ข้อมูลสมมติทั้งหมด', 'A 30-minute online demo, with fabricated data only.')}</p>
          <div className="cta-row center">
            <Btn kind="light" href="/contact/?plan=demo">
              {t('ขอเดโม', 'Request a demo')}
            </Btn>
          </div>
        </div>
      </section>
    </Page>
  );
}
