import type { CustomRule, OrgConfig } from './rules';

/**
 * Starter rule sets for common Thai organisations. They are only data in the same format as any rule the admin
 * writes (see rules.ts): importing one adds ordinary, editable rules. Every format and sample below is
 * fabricated; real formats differ between organisations, so treat these as a starting point and adjust.
 * Used by the console (one-click import) and the public /templates/ page (preview).
 */
export interface TemplateRule extends Omit<CustomRule, 'id' | 'name'> {
  name: { th: string; en: string };
}

export interface RuleTemplate {
  id: string;
  name: { th: string; en: string };
  summary: { th: string; en: string };
  rules: TemplateRule[];
  allow: string[];
  /** Fabricated text for the preview: shows what the rules catch. */
  sample: { th: string; en: string };
}

const r = (name: [string, string], tag: string, kind: CustomRule['kind'], terms: string[], block = false): TemplateRule => ({ name: { th: name[0], en: name[1] }, tag, kind, terms, block, enabled: true });

export const TEMPLATES: RuleTemplate[] = [
  {
    id: 'hospital',
    name: { th: 'โรงพยาบาล / คลินิก', en: 'Hospital / clinic' },
    summary: {
      th: 'เลขประจำตัวผู้ป่วย (HN) เลขรับเข้า (AN) เลขใบสั่งยา และคำที่บ่งถึงโรคที่อ่อนไหว',
      en: 'Patient numbers (HN), admission numbers (AN), prescription numbers and words pointing to sensitive conditions.',
    },
    rules: [
      r(['เลข HN ผู้ป่วย', 'Patient HN number'], 'PATIENT_ID', 'pattern', ['HN-#######', 'HN#######'], true),
      r(['เลข AN (รับเข้า)', 'Admission AN number'], 'ADMISSION_ID', 'pattern', ['AN-#######'], true),
      r(['เลขใบสั่งยา', 'Prescription number'], 'RX_ID', 'pattern', ['RX-########']),
      r(['โรคที่อ่อนไหว', 'Sensitive conditions'], 'HEALTH_TERM', 'words', ['HIV', 'เอชไอวี', 'ผลเลือดบวก', 'ผู้ป่วยจิตเวช', 'พยายามฆ่าตัวตาย', 'ยาเสพติด']),
    ],
    allow: ['1669', '1330'],
    sample: {
      th: 'สรุปเคสให้หน่อย HN-1234567 (AN-7654321) ผู้ป่วยจิตเวช ใบสั่งยา RX-20260012 โทรสายด่วน 1669 ได้',
      en: 'Summarise this case: HN-1234567 (AN-7654321), a psychiatric patient, prescription RX-20260012. Emergency line 1669.',
    },
  },
  {
    id: 'bank',
    name: { th: 'ธนาคาร / สถาบันการเงิน', en: 'Bank / financial institution' },
    summary: {
      th: 'เลขที่สัญญาสินเชื่อ รหัสลูกค้า (CIF) เลขเคสทุจริต และคำที่เกี่ยวกับหนี้และการอนุมัติ',
      en: 'Loan contract numbers, customer IDs (CIF), fraud case numbers and words about debt and approvals.',
    },
    rules: [
      r(['เลขที่สัญญาสินเชื่อ', 'Loan contract number'], 'LOAN_ID', 'pattern', ['LN-#########'], true),
      r(['รหัสลูกค้า CIF', 'Customer CIF'], 'CUSTOMER_ID', 'pattern', ['CIF-#######'], true),
      r(['เลขเคสทุจริต', 'Fraud case number'], 'FRAUD_CASE', 'pattern', ['FRD-######']),
      r(['หนี้และการอนุมัติ', 'Debt and approvals'], 'FINANCE_TERM', 'words', ['ลูกหนี้ค้างชำระ', 'วงเงินอนุมัติ', 'ติดแบล็กลิสต์', 'บัญชีม้า', 'NPL']),
    ],
    allow: ['1213'],
    sample: {
      th: 'ช่วยร่างอีเมลถึงลูกค้า CIF-1002003 สัญญา LN-202600123 ลูกหนี้ค้างชำระ 90 วัน เคส FRD-004455',
      en: 'Draft an email to customer CIF-1002003, contract LN-202600123, debtor 90 days overdue (ลูกหนี้ค้างชำระ), case FRD-004455.',
    },
  },
  {
    id: 'school',
    name: { th: 'โรงเรียน / มหาวิทยาลัย', en: 'School / university' },
    summary: {
      th: 'รหัสนักเรียน/นักศึกษา เอกสารผลการเรียน (ปพ.) และเรื่องวินัยหรือสุขภาพของนักเรียน',
      en: 'Student IDs, grade documents (ปพ.) and student discipline or health matters.',
    },
    rules: [
      r(['รหัสนักเรียน/นักศึกษา', 'Student ID'], 'STUDENT_ID', 'pattern', ['STU-######', '6#########'], true),
      r(['เอกสารผลการเรียน', 'Grade documents'], 'GRADE_DOC', 'words', ['ปพ.1', 'ปพ.6', 'ใบแสดงผลการเรียน', 'ติด ร.', 'ติด มส.']),
      r(['วินัยและสุขภาพนักเรียน', 'Student discipline and health'], 'STUDENT_CASE', 'words', ['พักการเรียน', 'ภาคทัณฑ์', 'ทุนการศึกษา', 'ปรึกษาจิตแพทย์']),
    ],
    allow: [],
    sample: {
      th: 'สรุปพฤติกรรม STU-203045 ติด มส. และถูกพักการเรียน แนบ ปพ.1 ด้วย',
      en: 'Summarise student STU-203045: failed with ติด มส. and was suspended (พักการเรียน). Attach the ปพ.1.',
    },
  },
  {
    id: 'hr',
    name: { th: 'ฝ่ายบุคคล (HR)', en: 'Human resources' },
    summary: {
      th: 'รหัสพนักงาน เลขกองทุนสำรองเลี้ยงชีพ และหัวข้อเงินเดือน การประเมิน และการเลิกจ้าง',
      en: 'Employee IDs, provident fund numbers, and salary, appraisal and termination topics.',
    },
    rules: [
      r(['รหัสพนักงาน', 'Employee ID'], 'EMPLOYEE_ID', 'pattern', ['EMP-#####'], true),
      r(['เลขสมาชิกกองทุนสำรองเลี้ยงชีพ', 'Provident fund member number'], 'PF_ID', 'pattern', ['PF-######']),
      r(['หัวข้อ HR ที่อ่อนไหว', 'Sensitive HR topics'], 'HR_TOPIC', 'words', ['เงินเดือน', 'โบนัส', 'ผลประเมิน', 'ใบเตือน', 'เลิกจ้าง', 'สัญญาจ้าง', 'ข้อพิพาทแรงงาน']),
    ],
    allow: [],
    sample: {
      th: 'ร่างหนังสือเลิกจ้าง EMP-01234 เงินเดือน 45,000 บาท ใบเตือนครั้งที่ 2 กองทุน PF-889900',
      en: 'Draft a termination (เลิกจ้าง) letter for EMP-01234, salary (เงินเดือน) 45,000 baht, second warning (ใบเตือน), fund PF-889900.',
    },
  },
  {
    id: 'law',
    name: { th: 'สำนักงานกฎหมาย', en: 'Law firm' },
    summary: {
      th: 'เลขคดี (คดีดำ/คดีแดง) เลขแฟ้มคดีภายใน และคำที่บ่งถึงความลับระหว่างทนายกับลูกความ',
      en: 'Court case numbers (black/red), internal matter numbers and words signalling lawyer–client privilege.',
    },
    rules: [
      r(['เลขคดีของศาล (ดำ/แดง)', 'Court case number (black/red)'], 'COURT_CASE', 'regex', ['(?:ดำ|แดง)(?:ที่)?\\s*[ก-ฮ]{1,3}\\.?\\s*\\d{1,5}\\/\\d{4}'], true),
      r(['เลขแฟ้มคดีภายใน', 'Internal matter number'], 'MATTER_ID', 'pattern', ['MAT-####-###'], true),
      r(['ความลับของลูกความ', 'Client privilege'], 'PRIVILEGED', 'words', ['ความลับระหว่างทนายกับลูกความ', 'ลูกความ', 'privileged and confidential', 'attorney-client']),
    ],
    allow: [],
    sample: {
      th: 'ช่วยสรุปคำฟ้อง คดีดำที่ พ.1234/2569 แฟ้ม MAT-2026-045 เป็นความลับระหว่างทนายกับลูกความ',
      en: 'Summarise the complaint in คดีดำที่ พ.1234/2569, file MAT-2026-045, privileged and confidential.',
    },
  },
  {
    id: 'government',
    name: { th: 'หน่วยงานราชการ', en: 'Government agency' },
    summary: {
      th: 'เลขที่หนังสือราชการ ชั้นความลับ และเลขที่เอกสารภายในหน่วยงาน',
      en: 'Official letter numbers, security classifications and internal document numbers.',
    },
    rules: [
      r(['เลขที่หนังสือราชการ', 'Official letter number'], 'LETTER_NO', 'regex', ['ที่\\s*[ก-ฮ]{1,4}\\s*\\d{3,4}\\/(?:ว\\s*)?\\d{1,5}']),
      r(['ชั้นความลับ', 'Security classification'], 'CLASSIFIED', 'words', ['ลับที่สุด', 'ลับมาก', 'ชั้นความลับ', 'ปกปิด', 'เฉพาะผู้เกี่ยวข้อง'], true),
      r(['เลขที่เอกสารภายใน', 'Internal document number'], 'DOC_ID', 'pattern', ['DOC-########']),
    ],
    allow: ['1111'],
    sample: {
      th: 'ปรับสำนวนหนังสือ ที่ นร 0505/ว 123 ชั้นความลับ ลับมาก อ้างถึงเอกสาร DOC-20260077 สายด่วน 1111',
      en: 'Polish this letter ที่ นร 0505/ว 123, classified ลับมาก, referring to DOC-20260077. Hotline 1111.',
    },
  },
];

/** The template's rules as ordinary rules with stable ids ("tpl-hospital-1"), named in the chosen language. */
export function templateConfig(t: RuleTemplate, lang: 'th' | 'en'): OrgConfig {
  return { rules: t.rules.map((x, i) => ({ id: `tpl-${t.id}-${i + 1}`, name: x.name[lang], tag: x.tag, kind: x.kind, terms: [...x.terms], block: x.block, enabled: x.enabled })), allow: [...t.allow] };
}

/** Adds a template to existing rules without duplicating it if it was imported before. */
export function addTemplate(current: OrgConfig, t: RuleTemplate, lang: 'th' | 'en'): { config: OrgConfig; added: number } {
  const have = new Set(current.rules.map((x) => x.id));
  const cfg = templateConfig(t, lang);
  const fresh = cfg.rules.filter((x) => !have.has(x.id));
  return { config: { rules: [...current.rules, ...fresh], allow: [...new Set([...current.allow, ...cfg.allow])] }, added: fresh.length };
}
