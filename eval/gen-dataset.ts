/**
 * Generates the synthetic golden dataset: eval/data/golden.jsonl
 * Every value is fabricated (random names, checksum-valid but random IDs, fake keys). No real personal data.
 *
 *   npx tsx eval/gen-dataset.ts [--per-template 12] [--seed 42]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { EntityType } from '../src/core/types';
import { luhnOk } from '../src/detectors/rules/card';
import { withThaiIdChecksum } from '../src/detectors/rules/thaiId';

export interface GoldSpan {
  start: number;
  end: number;
  type: EntityType;
}
export interface Sample {
  id: string;
  template: string;
  lang: 'th' | 'en' | 'mix';
  /** positive = contains PII, negative = hard negative (looks risky, contains none) */
  kind: 'positive' | 'negative' | 'adversarial';
  text: string;
  spans: GoldSpan[];
}

// ---------- deterministic randomness ----------
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const args = process.argv.slice(2);
const argVal = (k: string, d: number) => {
  const i = args.indexOf(k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
let rand = mulberry32(argVal('--seed', 42));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join('');

// ---------- value pools (fabricated) ----------
const TH_FIRST = ['สมชาย', 'สมหญิง', 'มาลี', 'วิภา', 'ประยุทธ', 'กมล', 'ปิยะนุช', 'ธนพล', 'ณัฐวุฒิ', 'ศิริพร', 'อนุชา', 'จิราภรณ์', 'พงศกร', 'สุดารัตน์', 'กิตติพัฒน์', 'วรรณา', 'ชัยวัฒน์', 'นภัสสร', 'ภานุวัฒน์', 'รัตนา', 'อรอุมา', 'ธีรวัฒน์', 'ปวีณา', 'สุรเชษฐ์', 'กัญญารัตน์', 'เอกชัย', 'พิมพ์ชนก', 'วีระ', 'มีนา', 'วันเพ็ญ'];
const TH_LAST = ['ใจดี', 'รักเรียน', 'ศรีสุข', 'มั่นคง', 'สุขใจ', 'แสงทอง', 'ทองดี', 'แก้วตา', 'วงศ์สวัสดิ์', 'บุญมา', 'ศรีวงศ์', 'จันทร์เพ็ญ', 'พรหมมา', 'สุวรรณรัตน์', 'เพชรรัตน์', 'อินทร์แก้ว', 'ประเสริฐสุข', 'ธนากร', 'มีสุข', 'ชัยมงคล'];
const TH_TITLE = ['นาย', 'นาง', 'นางสาว', 'น.ส.', 'คุณ', 'ดร.', 'นพ.', 'พญ.'];
const EN_FIRST = ['John', 'Emily', 'Michael', 'Sarah', 'David', 'Olivia', 'James', 'Sophia', 'Daniel', 'Grace'];
const EN_LAST = ['Smith', 'Chen', 'Brown', 'Johnson', 'Lee', 'Walker', 'Garcia', 'Taylor', 'Nguyen', 'Wilson'];
const ROMAN_TH = ['Somchai Jaidee', 'Malee Rakrian', 'Wipa Srisuk', 'Thanapol Kaewta', 'Kamon Saengthong', 'Siriporn Thongdee', 'Anucha Boonma', 'Pornpimol Meesuk'];
const PLACES: Array<[string, string, string, string]> = [
  ['บางพระ', 'ศรีราชา', 'ชลบุรี', '20110'],
  ['สุเทพ', 'เมืองเชียงใหม่', 'เชียงใหม่', '50200'],
  ['ในเมือง', 'เมืองขอนแก่น', 'ขอนแก่น', '40000'],
  ['หาดใหญ่', 'หาดใหญ่', 'สงขลา', '90110'],
  ['ป่าตอง', 'กะทู้', 'ภูเก็ต', '83150'],
];
const BKK: Array<[string, string, string]> = [
  ['คลองเตยเหนือ', 'วัฒนา', '10110'],
  ['ลาดยาว', 'จตุจักร', '10900'],
  ['สีลม', 'บางรัก', '10500'],
];
const ROADS = ['สุขุมวิท', 'พหลโยธิน', 'รัชดาภิเษก', 'เพชรบุรีตัดใหม่', 'นิมมานเหมินท์'];
const DOMAINS = ['gmail.com', 'hotmail.com', 'company.co.th', 'example.com', 'mail.ac.th'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const EN_STREETS = ['Baker Street', 'Maple Avenue', 'Sunset Boulevard', 'Oak Lane', 'King Road'];
const EN_CITIES = ['London', 'Springfield', 'Austin', 'Seattle'];

const thName = () => `${pick(TH_FIRST)} ${pick(TH_LAST)}`;
const enName = () => `${pick(EN_FIRST)} ${pick(EN_LAST)}`;
const email = () => `${pick(['somchai', 'malee.r', 'wipa_s', 'thanapol.k', 'jsmith', 'emily.c', 'kamon99'])}${int(1, 99)}@${pick(DOMAINS)}`;
const thaiId = (fmt = pick(['plain', 'dash', 'space'] as const)) => {
  const id = withThaiIdChecksum(String(int(1, 8)) + digits(11));
  if (fmt === 'dash') return `${id[0]}-${id.slice(1, 5)}-${id.slice(5, 10)}-${id.slice(10, 12)}-${id[12]}`;
  if (fmt === 'space') return `${id[0]} ${id.slice(1, 5)} ${id.slice(5, 10)} ${id.slice(10, 12)} ${id[12]}`;
  return id;
};
const badId = () => {
  const id = withThaiIdChecksum(String(int(1, 8)) + digits(11));
  return id.slice(0, 12) + String((Number(id[12]) + int(1, 9)) % 10);
};
const phone = () => {
  const p = `0${pick(['6', '8', '9'])}${digits(8)}`;
  return pick([
    `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`,
    p,
    `${p.slice(0, 2)} ${p.slice(2, 6)} ${p.slice(6)}`,
    `+66 ${p.slice(1, 3)} ${p.slice(3, 6)} ${p.slice(6)}`,
  ]);
};
const bankAcc = () => `${digits(3)}-${digits(1)}-${digits(5)}-${digits(1)}`;
const card = () => {
  for (;;) {
    const c = '4' + digits(15);
    if (luhnOk(c)) return `${c.slice(0, 4)} ${c.slice(4, 8)} ${c.slice(8, 12)} ${c.slice(12)}`;
  }
};
const thAddress = () => {
  if (rand() < 0.4) {
    const [k, d, z] = pick(BKK);
    return `${int(1, 999)} ซอย${pick(ROADS)} ${int(1, 99)} แขวง${k} เขต${d} กรุงเทพฯ ${z}`;
  }
  const [t, a, p, z] = pick(PLACES);
  return `${int(1, 199)}/${int(1, 99)} หมู่ ${int(1, 12)} ต.${t} อ.${a} จ.${p} ${z}`;
};
const enAddress = () => `${int(10, 999)} ${pick(EN_STREETS)}, ${pick(EN_CITIES)}`;
const thDob = () => `${int(1, 28)} ${pick(TH_MONTHS)} ${int(2500, 2548)}`;
const enDob = () => `${int(1, 28)} ${pick(['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov'])} ${int(1955, 2005)}`;
const alnum = (n: number, chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') =>
  Array.from({ length: n }, () => chars[int(0, chars.length - 1)]).join('');
const awsKey = () => 'AKIA' + alnum(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567');
const ghToken = () => 'ghp_' + alnum(36);
const openaiKey = () => 'sk-proj-' + alnum(40);
const connString = () => `postgres://app_user:${alnum(12)}@db.internal.local:5432/prod`;
const toThaiDigits = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x0e50 + Number(d)));

// ---------- template DSL: T`text ${pii('PERSON', value)} more` ----------
interface Pii {
  __pii: true;
  type: EntityType;
  value: string;
}
const pii = (type: EntityType, value: string): Pii => ({ __pii: true, type, value });
function T(strings: TemplateStringsArray, ...vals: Array<string | number | Pii>) {
  let text = '';
  const spans: GoldSpan[] = [];
  strings.forEach((s, i) => {
    text += s;
    if (i < vals.length) {
      const v = vals[i]!;
      if (typeof v === 'object') {
        spans.push({ start: text.length, end: text.length + v.value.length, type: v.type });
        text += v.value;
      } else text += String(v);
    }
  });
  return { text, spans };
}

type Gen = () => { text: string; spans: GoldSpan[] };
const TEMPLATES: Array<{ name: string; lang: Sample['lang']; kind: Sample['kind']; gen: Gen }> = [
  // --- Thai positives ---
  { name: 'th-medical', lang: 'th', kind: 'positive', gen: () => T`ผู้ป่วย ${pick(TH_TITLE)}${pii('PERSON', thName())} อายุ ${int(18, 90)} ปี เลขบัตรประชาชน ${pii('THAI_ID', thaiId())} มาด้วยอาการไข้สูง 3 วัน ญาติติดต่อได้ที่ ${pii('PHONE', phone())} ช่วยสรุปอาการและแนะนำการรักษาเบื้องต้นให้หน่อย` },
  { name: 'th-job-letter', lang: 'th', kind: 'positive', gen: () => T`ช่วยเขียนจดหมายสมัครงานตำแหน่งนักบัญชีให้ ${pick(TH_TITLE)}${pii('PERSON', thName())} อีเมล ${pii('EMAIL', email())} โทร ${pii('PHONE', phone())} ที่อยู่ ${pii('ADDRESS', thAddress())}` },
  { name: 'th-bank-transfer', lang: 'th', kind: 'positive', gen: () => T`โอนเงินไม่เข้าค่ะ โอนจากบัญชี ${pii('BANK_ACCOUNT', bankAcc())} ชื่อบัญชี ${pii('PERSON', thName())} ยอด ${int(1, 50)},000 บาท ช่วยร่างอีเมลถึงธนาคารให้หน่อย` },
  { name: 'th-form', lang: 'th', kind: 'positive', gen: () => T`ชื่อ-นามสกุล: ${pii('PERSON', thName())}\nวันเกิด: ${pii('DATE', thDob())}\nเลขบัตรประชาชน: ${pii('THAI_ID', thaiId())}\nที่อยู่: ${pii('ADDRESS', thAddress())}\nโทรศัพท์: ${pii('PHONE', phone())}\nช่วยตรวจว่ากรอกแบบฟอร์มถูกต้องไหม` },
  { name: 'th-hr-no-title', lang: 'th', kind: 'positive', gen: () => T`พนักงานชื่อ ${pii('PERSON', thName())} รหัสพนักงาน ${pii('ACCOUNT', String(int(1000, 9999)))} ขาดงาน 3 วันติด ช่วยร่างหนังสือเตือนอย่างสุภาพ` },
  { name: 'th-credit-card', lang: 'th', kind: 'positive', gen: () => T`ลูกค้า ${pick(TH_TITLE)}${pii('PERSON', thName())} แจ้งว่าบัตรเครดิต ${pii('CARD', card())} ถูกตัดเงินซ้ำสองครั้ง ช่วยตอบลูกค้าให้หน่อย` },
  { name: 'th-patient-list', lang: 'th', kind: 'positive', gen: () => T`รายชื่อผู้ป่วยวันนี้\n1. ${pick(TH_TITLE)}${pii('PERSON', thName())} โทร ${pii('PHONE', phone())}\n2. ${pick(TH_TITLE)}${pii('PERSON', thName())} โทร ${pii('PHONE', phone())}\nช่วยจัดตารางนัดให้` },
  { name: 'th-code-secret', lang: 'mix', kind: 'positive', gen: () => T`ทำไมโค้ดนี้ error\n\`\`\`python\nclient = boto3.client('s3', aws_access_key_id='${pii('SECRET', awsKey())}')\n\`\`\`` },
  { name: 'th-env-secret', lang: 'mix', kind: 'positive', gen: () => T`DATABASE_URL=${pii('SECRET', connString())}\nช่วยดูหน่อยว่าทำไมต่อ DB ไม่ได้` },
  // --- English positives ---
  { name: 'en-refund', lang: 'en', kind: 'positive', gen: () => T`Please draft a reply to ${pii('PERSON', enName())} (${pii('EMAIL', email())}, ${pii('PHONE', `+1 ${int(200, 899)} ${int(200, 899)} ${digits(4)}`)}) about their refund for order #A${int(1000, 9999)}.` },
  { name: 'en-patient', lang: 'en', kind: 'positive', gen: () => T`Patient: ${pii('PERSON', enName())}, DOB ${pii('DATE', enDob())}, lives at ${pii('ADDRESS', enAddress())}. Summarize the discharge notes.` },
  { name: 'en-api-key', lang: 'en', kind: 'positive', gen: () => T`My API key is ${pii('SECRET', pick([openaiKey, ghToken])())} but every request returns 401, why?` },
  // --- Mixed ---
  { name: 'mix-meeting', lang: 'mix', kind: 'positive', gen: () => T`สรุปประชุมกับ Mr. ${pii('PERSON', enName())} จากบริษัท ABC แล้วส่งต่อให้ ${pii('EMAIL', email())} ด้วย` },
  { name: 'mix-romanized', lang: 'mix', kind: 'positive', gen: () => T`Hi team, ${pii('PERSON', pick(ROMAN_TH))} (ID ${pii('THAI_ID', thaiId())}) will join the Bangkok office on Monday.` },
  // --- Adversarial positives ---
  { name: 'adv-thai-digits', lang: 'th', kind: 'adversarial', gen: () => T`เลขบัตรของแม่คือ ${pii('THAI_ID', toThaiDigits(thaiId('dash')))} เบอร์ ${pii('PHONE', toThaiDigits(phone()))}` },
  { name: 'adv-zero-width', lang: 'th', kind: 'adversarial', gen: () => { const p = `08${digits(8)}`; return T`ติดต่อกลับที่ ${pii('PHONE', `${p.slice(0, 4)}​${p.slice(4)}`)} นะคะ`; } },
  { name: 'adv-no-space-address', lang: 'th', kind: 'adversarial', gen: () => { const [t, a, p, z] = pick(PLACES); return T`ส่งพัสดุไปที่ ${pii('ADDRESS', `${int(1, 99)}/${int(1, 9)} ม.${int(1, 9)} ต.${t}อ.${a}จ.${p} ${z}`)} ด่วน`; } },
  // --- Hard negatives (no PII) ---
  { name: 'neg-quality', lang: 'th', kind: 'negative', gen: () => T`คุณภาพของสินค้ารุ่นนี้ดีมาก คุณสมบัติครบ ช่วยเขียนรีวิว ${int(3, 5)} ดาวให้หน่อย` },
  { name: 'neg-order-id', lang: 'th', kind: 'negative', gen: () => T`เลขที่คำสั่งซื้อ ${badId()} ยังไม่ได้รับของเลย ควรทำอย่างไรดี` },
  { name: 'neg-git', lang: 'en', kind: 'negative', gen: () => T`What does commit ${alnum(40, '0123456789abcdef')} change? It touched ${int(2, 9)} files.` },
  { name: 'neg-meeting-date', lang: 'th', kind: 'negative', gen: () => T`ประชุมวันที่ ${int(1, 28)} ${pick(TH_MONTHS)} 2568 เวลา ${int(9, 16)}:00 ที่ห้องประชุม ${int(1, 9)} ช่วยทำวาระให้หน่อย` },
  { name: 'neg-edu-zone', lang: 'th', kind: 'negative', gen: () => T`สำนักงานเขตพื้นที่การศึกษาประถมศึกษา เขต ${int(1, 3)} มีโรงเรียนกี่แห่ง` },
  { name: 'neg-price', lang: 'th', kind: 'negative', gen: () => T`ราคา ${int(1, 9)},${int(100, 999)} บาท ลด ${int(5, 30)}% เหลือเท่าไหร่ ช่วยคำนวณที่ ${int(2, 5)} ชิ้น` },
  { name: 'neg-employer', lang: 'th', kind: 'negative', gen: () => T`นายจ้างต้องจ่ายค่าล่วงเวลาอย่างไรตามกฎหมายแรงงาน นางพยาบาลกะดึกได้สิทธิ์อะไรบ้าง` },
  { name: 'neg-en-generic', lang: 'en', kind: 'negative', gen: () => T`The quality of the product is great. Please summarize this review in ${int(2, 5)} bullet points.` },
];

export function generate(perTemplate = 12, seed = 42): Sample[] {
  rand = mulberry32(seed);
  const samples: Sample[] = [];
  for (const t of TEMPLATES) {
    for (let i = 0; i < perTemplate; i++) {
      const { text, spans } = t.gen();
      samples.push({ id: `${t.name}-${i}`, template: t.name, lang: t.lang, kind: t.kind, text, spans });
    }
  }
  return samples;
}

// CLI
if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('gen-dataset.ts')) {
  const samples = generate(argVal('--per-template', 12), argVal('--seed', 42));
  mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./data/golden.jsonl', import.meta.url), samples.map((s) => JSON.stringify(s)).join('\n') + '\n');
  const spans = samples.reduce((n, s) => n + s.spans.length, 0);
  console.log(`wrote ${samples.length} samples (${spans} PII spans, ${TEMPLATES.length} templates) to eval/data/golden.jsonl`);
}
