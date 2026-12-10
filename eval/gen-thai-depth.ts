/**
 * Thai-depth benchmark: eval/data/thai-depth.jsonl
 * Identifiers and phrasings an English-trained model has never seen: plates, HN/AN, LINE IDs, numbers spelled
 * in Thai words, untitled names, ranks, Thai addresses in English, Thai bank names, PromptPay e-Wallet,
 * driving licences, house codes. Plus hard negatives that look like them.
 *
 * Honesty notes:
 *  - Fabricated values only. Written after the detectors, so treat it as a regression suite, not proof.
 *  - Half of the untitled names come from OUTSIDE the detector's name list (RARE_FIRST), to measure how far the
 *    rules generalise instead of how well they memorised their own list.
 *
 *   npx tsx eval/gen-thai-depth.ts      then   npx tsx eval/score.ts --data thai-depth --mode all
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { EntityType } from '../src/core/types';
import { withThaiIdChecksum } from '../src/detectors/rules/thaiId';
import type { GoldSpan, Sample } from './gen-dataset';

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = mulberry32(7);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join('');

// ---------- pools (fabricated) ----------
const LISTED_FIRST = ['ธนพล', 'ชัยวัฒน์', 'ณัฐวุฒิ', 'กัญญารัตน์', 'พิมพ์ชนก', 'สุรเชษฐ์', 'อรอุมา', 'ภานุวัฒน์'];
const RARE_FIRST = ['ภูริช', 'ธันวา', 'ปุณณิศา', 'กวินท์', 'ชญานิศ', 'ศุภกฤต', 'พิชญ์สินี', 'ณิชาภัทร']; // not in the gazetteer
const SURNAMES = ['ศรีวงศ์', 'แสงทอง', 'ชัยมงคล', 'บุญประเสริฐ', 'วงศ์สวัสดิ์', 'ทองคำ', 'เพชรรัตน์', 'สุขเจริญ'];
const RANKS = ['พันตำรวจโท', 'ร้อยตำรวจเอก', 'จ่าสิบเอก', 'ว่าที่ร้อยตรี', 'นาวาตรี', 'เรืออากาศโท', 'พ.ต.อ.', 'ร.ต.ท.'];
const PROV_TH = ['ชลบุรี', 'เชียงใหม่', 'ขอนแก่น', 'นครราชสีมา', 'สงขลา', 'กรุงเทพมหานคร', 'นนทบุรี', 'อุดรธานี'];
const PLATE_LETTERS = 'กขคฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผพฟภมยรลวศษสหฬอฮ';
const EN_PLACES: Array<[string, string, string, string]> = [
  ['Bang Phra', 'Si Racha', 'Chon Buri', '20110'],
  ['Suthep', 'Mueang Chiang Mai', 'Chiang Mai', '50200'],
  ['Nai Mueang', 'Mueang Khon Kaen', 'Khon Kaen', '40000'],
  ['Kathu', 'Kathu', 'Phuket', '83120'],
];
const TH_PLACES: Array<[string, string, string]> = [
  ['ศรีราชา', 'ชลบุรี', '20110'],
  ['หางดง', 'เชียงใหม่', '50230'],
  ['บางใหญ่', 'นนทบุรี', '11140'],
  ['หาดใหญ่', 'สงขลา', '90110'],
];
const BANKS = ['กสิกร', 'ไทยพาณิชย์', 'กรุงไทย', 'กรุงศรี', 'ออมสิน', 'ทีทีบี'];
const HANDLES = ['somchai_88', 'mali.shop', 'pim.ch', 'tanapol99', 'nongbee.th', 'kawin_k'];
const SPELL = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];

const plate = () => `${rand() < 0.3 ? int(1, 9) : ''}${pick([...PLATE_LETTERS])}${pick([...PLATE_LETTERS])}${pick([' ', '-', ' '])}${int(1, 9999)}`;
const phoneDigits = () => `0${pick(['6', '8', '9'])}${digits(8)}`;
/** Spell a number in Thai words, in groups, sometimes leaving a few digits as digits (how people really type it). */
const spell = (d: string) => {
  const groups = d.length === 10 ? [3, 3, 4] : [1, 4, 5, 2, 1];
  let i = 0;
  return groups
    .map((g) => {
      const part = d.slice(i, (i += g));
      return [...part].map((c, k) => (k === 0 && rand() < 0.15 ? c : SPELL[Number(c)])).join('');
    })
    .join(pick([' ', '-', ' ']));
};
const thaiId = () => withThaiIdChecksum(String(int(1, 8)) + digits(11));
const hn = () => pick([`${int(60, 67)}-${digits(6)}`, digits(7), `${int(60, 67)}/${digits(5)}`]);

// ---------- template DSL ----------
interface Pii { __pii: true; type: EntityType; value: string }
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
const TEMPLATES: Array<{ name: string; kind: Sample['kind']; gen: Gen }> = [
  // plates
  { name: 'plate-cue', kind: 'positive', gen: () => T`เมื่อวานโดนรถทะเบียน ${pii('PLATE', plate())} ${pick(PROV_TH)} เฉี่ยวแล้วหนี ช่วยเขียนแจ้งความหน่อย` },
  { name: 'plate-province', kind: 'positive', gen: () => T`เห็นรถกระบะสีดำ ${pii('PLATE', `${pick([...PLATE_LETTERS])}${pick([...PLATE_LETTERS])} ${int(1, 9999)}`)} ${pick(PROV_TH)} จอดขวางหน้าบ้านทุกคืน ผิดกฎหมายไหม` },
  // hospital numbers
  { name: 'hn-summary', kind: 'positive', gen: () => T`สรุปเวชระเบียน HN ${pii('MEDICAL_ID', hn())} ผู้ป่วยนาย${pii('PERSON', `${pick(LISTED_FIRST)} ${pick(SURNAMES)}`)} แพ้ยาเพนนิซิลลิน` },
  { name: 'an-discharge', kind: 'positive', gen: () => T`AN ${pii('MEDICAL_ID', digits(7))} admit ด้วยไข้เลือดออก ช่วยเขียนใบสรุปจำหน่ายให้หน่อย` },
  // social
  { name: 'line-customer', kind: 'positive', gen: () => T`ลูกค้าทักมาทางไลน์ ${pii('SOCIAL', pick(HANDLES))} ถามเรื่องคืนสินค้า ช่วยร่างคำตอบสุภาพ ๆ` },
  { name: 'ig-line-caption', kind: 'positive', gen: () => T`ช่วยเขียนแคปชันโปรโมทร้าน ติดตามได้ที่ IG: ${pii('SOCIAL', pick(HANDLES))} หรือ LINE ID: ${pii('SOCIAL', `@${pick(HANDLES)}`)}` },
  // spelled numbers
  { name: 'spelled-phone', kind: 'adversarial', gen: () => T`ฝากเบอร์ไว้ค่ะ ${pii('PHONE', spell(phoneDigits()))} ติดต่อได้หลังหกโมงเย็น` },
  { name: 'spelled-id', kind: 'adversarial', gen: () => T`เลขบัตรประชาชนคุณยายคือ ${pii('THAI_ID', spell(thaiId()))} ช่วยกรอกแบบฟอร์มให้หน่อย` },
  // names without titles
  { name: 'name-listed', kind: 'positive', gen: () => T`ฝากส่งไฟล์ให้ ${pii('PERSON', `${pick(LISTED_FIRST)} ${pick(SURNAMES)}`)} ฝ่ายบัญชีด้วยนะ` },
  { name: 'name-rare', kind: 'positive', gen: () => T`ฝากส่งไฟล์ให้ ${pii('PERSON', `${pick(RARE_FIRST)} ${pick(SURNAMES)}`)} ฝ่ายบัญชีด้วยนะ` },
  { name: 'name-glued-cue', kind: 'positive', gen: () => T`เดี๋ยวโทรหา${pii('PERSON', pick(LISTED_FIRST))}ก่อนนะ แล้วค่อยสรุปงานให้` },
  { name: 'rank-name', kind: 'positive', gen: () => T`${pick(RANKS)}${pii('PERSON', `${pick([...LISTED_FIRST, ...RARE_FIRST])} ${pick(SURNAMES)}`)} เป็นผู้รับผิดชอบคดี ช่วยสรุปบันทึกประจำวัน` },
  // addresses
  { name: 'address-en', kind: 'positive', gen: () => { const [t, a, p, z] = pick(EN_PLACES); return T`Please ship to ${pii('ADDRESS', `${int(1, 199)}/${int(1, 99)} Moo ${int(1, 12)}, Tambon ${t}, Amphoe ${a}, ${p} ${z}`)} by Friday.`; } },
  { name: 'address-keywordless', kind: 'positive', gen: () => { const [a, p, z] = pick(TH_PLACES); return T`ที่อยู่จัดส่ง ${pii('ADDRESS', `${int(1, 199)}/${int(1, 99)} ม.${int(1, 12)} ${a} ${p} ${z}`)} ค่ะ`; } },
  // banking
  { name: 'bank-name', kind: 'positive', gen: () => T`โอนมาที่${pick(BANKS)} ${pii('BANK_ACCOUNT', digits(10))} ชื่อบัญชี ${pii('PERSON', `${pick(LISTED_FIRST)} ${pick(SURNAMES)}`)} ได้เลย` },
  { name: 'promptpay-ewallet', kind: 'positive', gen: () => T`พร้อมเพย์ e-Wallet ${pii('BANK_ACCOUNT', `1${digits(14)}`)} ใช้รับเงินค่าสินค้าออนไลน์` },
  // documents
  { name: 'licence-housecode', kind: 'positive', gen: () => T`ใบขับขี่เลขที่ ${pii('GOV_ID', digits(8))} รหัสประจำบ้าน ${pii('GOV_ID', `${digits(4)}-${digits(6)}-${digits(1)}`)} ช่วยเช็กเอกสารต่อภาษีรถ` },
  { name: 'student-id', kind: 'positive', gen: () => T`รหัสนักศึกษา ${pii('ACCOUNT', `6${digits(9)}`)} ขอลาป่วย 2 วัน ช่วยเขียนอีเมลถึงอาจารย์` },
  { name: 'sso', kind: 'positive', gen: () => T`เลขประกันสังคม ${pii('THAI_ID', thaiId())} ยื่นเบิกค่าคลอดได้เท่าไหร่` },
  // hard negatives
  { name: 'neg-era', kind: 'negative', gen: () => T`ปี พศ ${int(2560, 2569)} กับ คศ ${int(2017, 2026)} ต่างกันกี่ปี` },
  { name: 'neg-phase', kind: 'negative', gen: () => T`เฟส ${int(1, 4)} ของโปรเจกต์จะเริ่ม ${int(1, 28)} มีนาคม ช่วยวางแผนงานให้หน่อย` },
  { name: 'neg-number-words', kind: 'negative', gen: () => T`สามารถโอนเงินได้ภายในสี่วันทำการ หนึ่งในสามของลูกค้าเลือกแบบนี้` },
  { name: 'neg-teacher', kind: 'negative', gen: () => T`ครูแนะแนวบอกว่าสอบติดแล้ว อาจารย์สอนดีมาก ขอบคุณครูทุกท่าน` },
  { name: 'neg-price', kind: 'negative', gen: () => T`ราคา ${pick(['99', '19', '00'])}${digits(3)} บาท ลด ${int(5, 30)}% เหลือเท่าไหร่` },
  { name: 'neg-trip', kind: 'negative', gen: () => T`ไปเที่ยวเชียงใหม่ ลำปาง น่าน ${int(3, 7)} วัน ช่วยวางแผนเที่ยวหน่อย` },
  { name: 'neg-house-reg', kind: 'negative', gen: () => T`ทะเบียนบ้านหายต้องทำยังไง ใช้เอกสารอะไรบ้าง` },
  { name: 'neg-words', kind: 'negative', gen: () => T`ไลน์ผลิตใหม่เปิดเดือนหน้า ดอกมาลีบานวันอาทิตย์ วิทยาศาสตร์อธิบายว่าอย่างไร` },
  { name: 'neg-code', kind: 'negative', gen: () => T`line ${int(10, 400)} throws an error in my code, give me an example fix` },
];

export function generateThaiDepth(perTemplate = 10, seed = 7): Sample[] {
  rand = mulberry32(seed);
  const samples: Sample[] = [];
  for (const t of TEMPLATES) {
    for (let i = 0; i < perTemplate; i++) {
      const { text, spans } = t.gen();
      const lang: Sample['lang'] = /[A-Za-z]{3}/.test(text) ? (/[ก-๙]/.test(text) ? 'mix' : 'en') : 'th';
      samples.push({ id: `${t.name}-${i}`, template: t.name, lang, kind: t.kind, text, spans });
    }
  }
  return samples;
}

if (process.argv[1]?.endsWith('gen-thai-depth.ts')) {
  const samples = generateThaiDepth();
  mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./data/thai-depth.jsonl', import.meta.url), samples.map((s) => JSON.stringify(s)).join('\n') + '\n');
  const spans = samples.reduce((n, s) => n + s.spans.length, 0);
  console.log(`wrote ${samples.length} samples (${spans} PII spans, ${TEMPLATES.length} templates) to eval/data/thai-depth.jsonl`);
}
