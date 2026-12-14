import type { Lang } from '../i18n';

/**
 * Blog posts. Add one by appending to POSTS (newest first) with a slug, a date and both languages; the page,
 * the sitemap entry, the RSS feeds and the structured data follow from it. Every example in a post is fabricated.
 */
export type Block = { h2: string } | { p: string } | { ul: string[] } | { example: string };

export interface Post {
  slug: string;
  /** YYYY-MM-DD */
  date: string;
  th: { title: string; summary: string; body: Block[] };
  en: { title: string; summary: string; body: Block[] };
}

export const POSTS: Post[] = [
  {
    slug: 'pdpa-and-chatgpt-at-work',
    date: '2026-12-15',
    th: {
      title: 'PDPA กับการใช้ ChatGPT ที่ทำงาน: 5 เรื่องที่ควรรู้',
      summary: 'พนักงานวางข้อมูลลูกค้าลง AI ถือเป็นเรื่องของ PDPA หรือไม่ และองค์กรควรทำอะไรก่อน',
      body: [
        { p: 'เมื่อพนักงานวางอีเมลลูกค้า สัญญา หรือรายงานผู้ป่วยลงในแชตบอต AI ข้อมูลนั้นออกจากองค์กรไปอยู่กับผู้ให้บริการอีกราย คำถามที่ทีมกฎหมายและ DPO ถามบ่อยที่สุดคือ “แบบนี้ผิด PDPA ไหม” คำตอบสั้นๆ คือ “ขึ้นกับว่าวางอะไร และองค์กรมีมาตรการอะไรรองรับ” บทความนี้ไม่ใช่คำปรึกษาทางกฎหมาย แต่ช่วยให้คุณตั้งคำถามถูกข้อ' },
        { h2: '1. ข้อมูลส่วนบุคคลกว้างกว่าที่คิด' },
        { p: 'PDPA นับข้อมูลที่ระบุตัวบุคคลได้ทั้งโดยตรงและโดยอ้อม ไม่ใช่แค่เลขบัตรประชาชน ชื่อกับตำแหน่งในบริษัทเล็กๆ เบอร์โทร หรือประวัติการซื้อที่ชี้ไปที่คนคนเดียวได้ ก็เข้าข่าย' },
        { example: 'ตัวอย่างสมมติ: “ช่วยร่างอีเมลตอบคุณสมหญิง ตัวอย่าง โทร 081-234-5678 เรื่องค้างชำระ 45,000 บาท” มีทั้งชื่อ เบอร์โทร และข้อมูลทางการเงินในประโยคเดียว' },
        { h2: '2. ข้อมูลอ่อนไหวต้องระวังเป็นพิเศษ' },
        { p: 'ข้อมูลสุขภาพ ศาสนา ประวัติอาชญากรรม และข้อมูลชีวภาพ เป็นข้อมูลอ่อนไหว (มาตรา 26) การประมวลผลต้องมีฐานที่เข้มกว่าปกติ การวางบันทึกผู้ป่วยลง AI ภายนอกจึงเสี่ยงสูงที่สุดกลุ่มหนึ่ง' },
        { h2: '3. การส่งข้อมูลให้ผู้ให้บริการ AI คือการเปิดเผยและอาจเป็นการโอนไปต่างประเทศ' },
        { p: 'ผู้ให้บริการ AI ส่วนใหญ่ประมวลผลนอกประเทศไทย มาตรา 28–29 กำหนดเงื่อนไขการโอนข้อมูลไปต่างประเทศ องค์กรควรอ่านข้อตกลงของผู้ให้บริการว่าเก็บข้อมูลนานแค่ไหน และนำไปฝึกโมเดลหรือไม่ โดยแผนสำหรับองค์กรมักให้เงื่อนไขต่างจากบัญชีส่วนตัว' },
        { h2: '4. ผู้ควบคุมข้อมูลต้องมีมาตรการรักษาความปลอดภัย' },
        { p: 'มาตรา 37 ให้ผู้ควบคุมข้อมูลจัดมาตรการรักษาความมั่นคงปลอดภัยที่เหมาะสม และแจ้งเหตุละเมิดต่อสำนักงาน PDPC ภายใน 72 ชั่วโมงเมื่อมีความเสี่ยง “ห้ามใช้ AI” ทั้งองค์กรมักไม่เวิร์ก เพราะพนักงานก็ใช้อยู่ดีโดยไม่บอก มาตรการที่ทำได้จริงคือ นโยบายที่ชัด การฝึกอบรม และเครื่องมือที่ช่วยกันข้อมูลหลุดก่อนถึง AI' },
        { h2: '5. เริ่มจากสิ่งที่ทำได้ภายในสัปดาห์นี้' },
        { ul: ['ถามทีมว่าใช้ AI เจ้าไหนอยู่บ้าง และใช้บัญชีส่วนตัวหรือบัญชีองค์กร', 'เขียนรายการสิ่งที่ห้ามวาง (ดูบทความ “ห้ามวางอะไรลง AI บ้าง”)', 'บันทึกการประเมินความเสี่ยงสั้นๆ ไว้เป็นหลักฐานว่าองค์กรพิจารณาแล้ว', 'ใช้เครื่องมืออย่าง SendSure ปิดข้อมูลส่วนบุคคลบนเครื่องก่อนส่ง และตั้งกฎเฉพาะขององค์กร', 'ปรึกษาที่ปรึกษากฎหมายหรือ DPO เรื่องฐานทางกฎหมายและข้อตกลงกับผู้ให้บริการ'] },
        { p: 'หมายเหตุ: บทความนี้ให้ข้อมูลทั่วไปเท่านั้น ไม่ใช่คำปรึกษาทางกฎหมาย ตัวอย่างทั้งหมดเป็นข้อมูลสมมติ' },
      ],
    },
    en: {
      title: 'PDPA and ChatGPT at work: 5 things to know',
      summary: 'Is an employee pasting customer data into an AI chatbot a PDPA issue, and what should an organisation do first?',
      body: [
        { p: 'When an employee pastes a customer email, a contract or a patient note into an AI chatbot, that data leaves the organisation and lands with another company. The question legal teams and DPOs ask most is “is that a PDPA violation?” The short answer: it depends on what was pasted and what measures the organisation has in place. This article is not legal advice, but it helps you ask the right questions.' },
        { h2: '1. Personal data is broader than you think' },
        { p: 'The PDPA covers data that identifies a person directly or indirectly, not just a national ID number. A name plus a job title in a small company, a phone number, or a purchase history that points to one person all count.' },
        { example: 'Fabricated example: “Draft a reply to Ms. Somying Tuaryang, tel. 081-234-5678, about the overdue 45,000 baht.” A name, a phone number and financial data in one sentence.' },
        { h2: '2. Sensitive data needs extra care' },
        { p: 'Health, religion, criminal records and biometric data are sensitive data (section 26), with stricter grounds for processing. Pasting patient notes into an external AI is among the riskiest things a team can do.' },
        { h2: '3. Sending data to an AI provider is a disclosure, and often a transfer abroad' },
        { p: 'Most AI providers process data outside Thailand. Sections 28–29 set conditions for cross-border transfers. Read the provider’s terms: how long data is kept and whether it is used to train models. Business plans often differ from personal accounts.' },
        { h2: '4. Controllers must have security measures' },
        { p: 'Section 37 requires appropriate security measures and, where there is a risk, notifying the PDPC Office within 72 hours of a breach. A blanket “no AI” rule rarely works: people use it anyway and don’t tell you. Practical measures are a clear policy, training, and tools that stop personal data before it reaches the AI.' },
        { h2: '5. Start with what you can do this week' },
        { ul: ['Ask the team which AI tools they use, and whether on personal or company accounts.', 'Write a list of what must not be pasted (see “What not to paste into AI”).', 'Keep a short risk assessment on file as evidence that you considered it.', 'Use a tool such as SendSure to hide personal data on the device before it is sent, and add your organisation’s own rules.', 'Ask your lawyer or DPO about the legal basis and the provider agreements.'] },
        { p: 'Note: this is general information, not legal advice. All examples are fabricated.' },
      ],
    },
  },
  {
    slug: 'what-not-to-paste-into-ai',
    date: '2026-12-10',
    th: {
      title: 'ห้ามวางอะไรลง AI บ้าง: เช็กลิสต์สำหรับทีม',
      summary: 'รายการข้อมูล 8 กลุ่มที่ไม่ควรวางลงแชตบอต พร้อมตัวอย่างสมมติและวิธีเลี่ยง',
      body: [
        { p: 'กฎที่จำง่ายที่สุดคือ “อย่าวางสิ่งที่คุณไม่อยากเห็นบนหน้าจอของคนแปลกหน้า” แต่ทีมต้องการรายการที่ชัดกว่านั้น นี่คือ 8 กลุ่มที่ควรห้าม หรือต้องปิดข้อมูลก่อน' },
        { h2: '1. เลขประจำตัวและเอกสารราชการ' },
        { p: 'เลขบัตรประชาชน 13 หลัก เลขหนังสือเดินทาง เลขใบขับขี่ ตัวอย่างสมมติ: 1-2345-67890-12-3 (เลขนี้ไม่มีอยู่จริง)' },
        { h2: '2. ข้อมูลติดต่อ' },
        { p: 'ชื่อ-นามสกุลคู่กับเบอร์โทร อีเมล หรือที่อยู่ ตัวอย่างสมมติ: “สมชาย ตัวอย่าง 99/9 ถนนสมมติ กรุงเทพฯ 10110”' },
        { h2: '3. ข้อมูลการเงิน' },
        { p: 'เลขบัญชีธนาคาร เลขบัตรเครดิต สลิปโอนเงิน ตัวอย่างสมมติ: 4111-1111-1111-1111 เป็นเลขทดสอบมาตรฐาน' },
        { h2: '4. ข้อมูลสุขภาพ' },
        { p: 'ผลตรวจ ประวัติการรักษา เลข HN การวินิจฉัย เป็นข้อมูลอ่อนไหวตามมาตรา 26' },
        { h2: '5. ข้อมูลพนักงานและ HR' },
        { p: 'เงินเดือน ผลประเมิน ใบเตือน เรื่องเลิกจ้าง และรหัสพนักงานที่ชี้ถึงบุคคล' },
        { h2: '6. รหัสผ่านและคีย์' },
        { p: 'API key โทเค็น รหัสผ่าน และไฟล์ .env เมื่อวางลงไปแล้วให้ถือว่ารั่ว และต้องเปลี่ยนทันที' },
        { h2: '7. ความลับทางธุรกิจ' },
        { p: 'ชื่อโครงการที่ยังไม่เปิดตัว รายชื่อลูกค้า ราคาที่เสนอ ซอร์สโค้ดที่เป็นความลับ และเอกสารที่ลงชื่อ NDA ไว้' },
        { h2: '8. เอกสารทั้งไฟล์' },
        { p: 'สัญญา รายงาน หรือสเปรดชีตที่แนบทั้งไฟล์มักมีข้อมูลหลายกลุ่มข้างบนปนกันอยู่ โดยที่ผู้แนบไม่ทันสังเกต' },
        { h2: 'แล้วทำอย่างไรได้บ้าง' },
        { ul: ['แทนค่าจริงด้วยตัวแทน เช่น [ลูกค้า A] ก่อนถาม AI แล้วค่อยใส่ชื่อจริงกลับในเอกสารของคุณเอง', 'ถามเรื่องทั่วไปแทนเรื่องเฉพาะ: “ร่างอีเมลทวงหนี้สุภาพ” โดยไม่ต้องใส่ชื่อ', 'ใช้เครื่องมือที่ปิดข้อมูลอัตโนมัติบนเครื่องก่อนส่ง และตั้งกฎสำหรับคำเฉพาะขององค์กร', 'ใช้บัญชีองค์กรที่มีข้อตกลงด้านข้อมูล แทนบัญชีส่วนตัว'] },
        { p: 'ตัวอย่างทั้งหมดในบทความเป็นข้อมูลสมมติ ไม่ใช่คำปรึกษาทางกฎหมาย' },
      ],
    },
    en: {
      title: 'What not to paste into AI: a checklist for teams',
      summary: 'Eight groups of data that should stay out of chatbots, with fabricated examples and ways around them.',
      body: [
        { p: 'The easiest rule is “don’t paste what you wouldn’t want on a stranger’s screen”, but teams need something more concrete. Here are eight groups to avoid, or to mask first.' },
        { h2: '1. ID numbers and official documents' },
        { p: 'Thai national ID numbers (13 digits), passport and driving-licence numbers. Fabricated example: 1-2345-67890-12-3 (this number does not exist).' },
        { h2: '2. Contact details' },
        { p: 'A full name together with a phone number, email or address. Fabricated example: “Somchai Tuayang, 99/9 Sommuti Road, Bangkok 10110”.' },
        { h2: '3. Financial data' },
        { p: 'Bank account and card numbers, transfer slips. Fabricated example: 4111-1111-1111-1111 is a standard test card number.' },
        { h2: '4. Health information' },
        { p: 'Test results, treatment history, hospital numbers (HN) and diagnoses are sensitive data under section 26.' },
        { h2: '5. Employee and HR data' },
        { p: 'Salaries, appraisals, warning letters, terminations, and staff IDs that point to a person.' },
        { h2: '6. Passwords and keys' },
        { p: 'API keys, tokens, passwords and .env files. Once pasted, treat them as leaked and rotate them.' },
        { h2: '7. Trade secrets' },
        { p: 'Unreleased project names, client lists, quoted prices, confidential source code and anything under NDA.' },
        { h2: '8. Whole documents' },
        { p: 'A contract, report or spreadsheet attached as a file often contains several of the groups above, mixed together, without the person attaching it noticing.' },
        { h2: 'What you can do instead' },
        { ul: ['Replace real values with stand-ins such as [Client A] before asking, and put the real names back in your own document.', 'Ask the general question, not the specific one: “draft a polite payment reminder” needs no name.', 'Use a tool that hides data on the device automatically before sending, with rules for your organisation’s own terms.', 'Use a company account with a data agreement rather than a personal one.'] },
        { p: 'All examples in this article are fabricated. This is not legal advice.' },
      ],
    },
  },
  {
    slug: 'ai-use-policy-one-page',
    date: '2026-12-05',
    th: {
      title: 'เขียนนโยบายการใช้ AI ขององค์กรให้จบในหน้าเดียว',
      summary: 'โครงสร้างนโยบายที่พนักงานอ่านจบและทำตามได้ จริงๆ พร้อมแม่แบบหัวข้อ',
      body: [
        { p: 'นโยบายการใช้ AI ที่ยาว 20 หน้าไม่มีใครอ่าน และนโยบายที่เขียนว่า “ห้าม” อย่างเดียวก็ไม่มีใครทำตาม นโยบายที่ใช้ได้จริงควรตอบสามคำถาม: ใช้อะไรได้ วางอะไรไม่ได้ และถ้าพลาดต้องบอกใคร' },
        { h2: 'โครงสร้างหนึ่งหน้า' },
        { ul: ['วัตถุประสงค์ (2 ประโยค): เราอยากให้ทีมใช้ AI อย่างมั่นใจ โดยไม่ทำให้ข้อมูลลูกค้าและพนักงานหลุด', 'เครื่องมือที่อนุมัติ: ระบุชื่อและประเภทบัญชี เช่น “บัญชีองค์กรของ A เท่านั้น ไม่ใช้บัญชีส่วนตัว”', 'ห้ามวาง: เลขประจำตัว ข้อมูลสุขภาพ ข้อมูลการเงินของบุคคล รหัสผ่านและคีย์ ความลับทางธุรกิจ (ดูบทความเช็กลิสต์)', 'ทำได้และแนะนำ: ร่างข้อความทั่วไป สรุปเอกสารสาธารณะ ช่วยเขียนโค้ดที่ไม่เปิดเผยความลับ', 'มาตรการช่วย: เครื่องมือปิดข้อมูลอัตโนมัติบนเครื่อง และกฎสำหรับคำเฉพาะขององค์กร', 'ตรวจคำตอบเสมอ: AI ผิดได้ ผู้ส่งงานรับผิดชอบเนื้อหาสุดท้าย', 'ถ้าพลาด: แจ้ง DPO หรือหัวหน้าภายในวันเดียวกัน ไม่ลงโทษผู้รายงานโดยสุจริต (เพื่อให้คนกล้าแจ้ง)', 'ทบทวน: ทุก 6 เดือน หรือเมื่อเปลี่ยนเครื่องมือ'] },
        { h2: 'ข้อสังเกตจากการใช้งานจริง' },
        { p: 'ข้อที่ทำให้นโยบายล้มเหลวบ่อยที่สุดคือไม่มีทางเลือกที่ใช้ได้ ถ้าห้ามใช้บัญชีส่วนตัวแต่ไม่มีบัญชีองค์กรให้ พนักงานก็จะใช้บัญชีส่วนตัวต่อ ให้เตรียมทางที่ถูกให้ง่ายกว่าทางที่ผิด' },
        { example: 'ตัวอย่างสมมติของกฎเฉพาะองค์กรโรงพยาบาลสมมติ: ปิดทุกข้อความที่ขึ้นต้นด้วย HN- ตามด้วยตัวเลข 7 หลัก และคำว่า “ผู้ป่วยจิตเวช” ก่อนส่งถึง AI' },
        { h2: 'เมื่อไรควรขอความเห็นทางกฎหมาย' },
        { p: 'ถ้าองค์กรประมวลผลข้อมูลอ่อนไหว เช่น สุขภาพ หรือจะส่งข้อมูลให้ผู้ให้บริการ AI ผ่าน API ควรให้ที่ปรึกษากฎหมายหรือ DPO ตรวจฐานทางกฎหมาย ข้อตกลงประมวลผลข้อมูล และการโอนไปต่างประเทศ' },
        { p: 'บทความนี้เป็นข้อมูลทั่วไป ไม่ใช่คำปรึกษาทางกฎหมาย ตัวอย่างเป็นข้อมูลสมมติ' },
      ],
    },
    en: {
      title: 'An AI use policy that fits on one page',
      summary: 'A structure that employees actually read and follow, with a template of headings.',
      body: [
        { p: 'A 20-page AI policy goes unread, and a policy that only says “forbidden” goes ignored. One that works answers three questions: what can I use, what must I not paste, and who do I tell if I get it wrong.' },
        { h2: 'The one-page structure' },
        { ul: ['Purpose (two sentences): we want the team to use AI with confidence without leaking customer or staff data.', 'Approved tools: name them and the account type, e.g. “company account of A only, never personal accounts”.', 'Never paste: ID numbers, health data, people’s financial data, passwords and keys, trade secrets (see the checklist article).', 'Fine and encouraged: drafting general text, summarising public documents, coding help that reveals no secrets.', 'Safeguards: a tool that hides data on the device automatically, with rules for your own terms.', 'Always check the answer: AI can be wrong, and whoever sends the work owns the final content.', 'If you slip: tell the DPO or your manager the same day; no blame for good-faith reports (so people do report).', 'Review: every six months, or when tools change.'] },
        { h2: 'What we see in practice' },
        { p: 'The most common reason policies fail is having no workable alternative. If personal accounts are banned but no company account exists, people keep using their own. Make the right way easier than the wrong way.' },
        { example: 'Fabricated example of an organisation-specific rule for an imaginary hospital: hide anything starting with HN- followed by 7 digits, and the words “psychiatric patient”, before text reaches an AI.' },
        { h2: 'When to get legal advice' },
        { p: 'If the organisation handles sensitive data such as health data, or will send data to an AI provider through an API, have a lawyer or the DPO review the legal basis, the data processing agreement and any transfer abroad.' },
        { p: 'This is general information, not legal advice. Examples are fabricated.' },
      ],
    },
  },
];

export const postBySlug = (slug: string) => POSTS.find((p) => p.slug === slug);
export const postPath = (slug: string) => `/blog/${slug}/`;

/** Plain text of a post, for the feed and structured data. */
export function plainText(body: Block[]): string {
  return body.map((b) => ('h2' in b ? b.h2 : 'p' in b ? b.p : 'ul' in b ? b.ul.join(' · ') : b.example)).join('\n');
}

export const blogLangs: Lang[] = ['th', 'en'];
