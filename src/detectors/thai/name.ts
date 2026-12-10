import { matchAll, type RawMatch } from '../util';
import { AMBIGUOUS_NAMES, endsLikeSurname, LOANWORD_NICKNAMES, looksLikeSurname, THAI_FIRST_NAMES } from './gazetteer';

/** Thai letters + vowels + tone marks (no digits, no ฯ, no ฿). */
const TH = '\\u0E01-\\u0E2E\\u0E30-\\u0E3A\\u0E40-\\u0E4E';
const TH_LETTER = new RegExp(`[${TH}]`);

/** Thai honorifics, ranks and titles. Sorted longest-first when compiled, so "นางสาว" wins over "นาง". */
export const THAI_TITLES = [
  // military, police, navy and air-force ranks, written out and abbreviated
  'ว่าที่ร้อยตรีหญิง', 'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.หญิง', 'ว่าที่ ร.ต.', 'ว่าที่ร.ต.',
  'พลเอก', 'พลโท', 'พลตรี', 'พันเอก', 'พันโท', 'พันตรี', 'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'จ่าสิบเอก', 'จ่าสิบโท',
  'จ่าสิบตรี', 'สิบเอก', 'สิบโท', 'สิบตรี', 'พลทหาร', 'พลตำรวจเอก', 'พลตำรวจโท', 'พลตำรวจตรี', 'พันตำรวจเอก',
  'พันตำรวจโท', 'พันตำรวจตรี', 'ร้อยตำรวจเอก', 'ร้อยตำรวจโท', 'ร้อยตำรวจตรี', 'ดาบตำรวจ', 'จ่าสิบตำรวจ',
  'สิบตำรวจเอก', 'สิบตำรวจโท', 'สิบตำรวจตรี', 'พลเรือเอก', 'พลเรือโท', 'พลเรือตรี', 'นาวาเอก', 'นาวาโท',
  'นาวาตรี', 'เรือเอก', 'เรือโท', 'เรือตรี', 'พลอากาศเอก', 'พลอากาศโท', 'พลอากาศตรี', 'นาวาอากาศเอก',
  'นาวาอากาศโท', 'นาวาอากาศตรี', 'เรืออากาศเอก', 'เรืออากาศโท', 'เรืออากาศตรี',
  'พล.ร.อ.', 'พล.ร.ท.', 'พล.ร.ต.', 'พล.อ.อ.', 'พล.อ.ท.', 'พล.อ.ต.', 'น.อ.', 'น.ท.', 'น.ต.', 'พ.จ.อ.', 'พ.อ.อ.',
  'จ.ส.ท.', 'จ.อ.', 'จ.ท.', 'ส.ท.',
  // professions, nobility, clergy, local office
  'ทันตแพทย์หญิง', 'ทันตแพทย์', 'เภสัชกรหญิง', 'เภสัชกร', 'สัตวแพทย์หญิง', 'สัตวแพทย์', 'น.สพ.', 'สพ.ญ.',
  'อาจารย์', 'ครู', 'หม่อมราชวงศ์', 'หม่อมหลวง', 'หม่อมเจ้า', 'ม.จ.', 'คุณหญิง', 'ท่านผู้หญิง',
  'พระมหา', 'พระครู', 'พระอธิการ', 'พระปลัด', 'สามเณร', 'กำนัน', 'ผู้ใหญ่บ้าน',
  'ผศ.ดร.', 'รศ.ดร.', 'ศ.ดร.', 'ศ.นพ.', 'รศ.นพ.', 'ผศ.นพ.',
  'พล.ต.อ.', 'พล.ต.ท.', 'พล.ต.ต.', 'พ.ต.อ.', 'พ.ต.ท.', 'พ.ต.ต.', 'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.',
  'จ.ส.ต.', 'ส.ต.อ.', 'ส.ต.ท.', 'ส.ต.ต.', 'ด.ต.', 'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
  'ร.อ.', 'ร.ท.', 'ร.ต.', 'จ.ส.อ.', 'ส.อ.', 'ม.ร.ว.', 'ม.ล.',
  'เด็กชาย', 'เด็กหญิง', 'นางสาว', 'นายแพทย์', 'แพทย์หญิง',
  'คุณหมอ', 'คุณครู', 'คุณพ่อ', 'คุณแม่', 'คุณป้า', 'คุณลุง', 'คุณน้า', 'คุณอา', 'คุณยาย', 'คุณตา',
  'ด.ช.', 'ด.ญ.', 'น.ส.', 'นพ.', 'พญ.', 'ทพ.', 'ทพญ.', 'ภก.', 'ภญ.', 'ผศ.', 'รศ.', 'ศ.', 'ดร.',
  'นาย', 'นาง', 'คุณ',
];

/**
 * Title + following text that is an ordinary word, not a person: "คุณภาพ" (quality), "นายจ้าง" (employer).
 * Short ones (title + 1 char) only block an exact match so "นายกมล" (Mr. Kamon) still counts as a name.
 */
const COMPOUND_WORDS = [
  'คุณภาพ', 'คุณสมบัติ', 'คุณค่า', 'คุณธรรม', 'คุณประโยชน์', 'คุณลักษณะ', 'คุณวุฒิ', 'คุณูปการ', 'คุณงาม',
  'คุณเคย', 'คุณจะ', 'คุณได้', 'คุณช่วย', 'คุณสามารถ', 'คุณต้อง', 'คุณควร', 'คุณอยาก',
  'นายจ้าง', 'นายหน้า', 'นายทุน', 'นายพล', 'นายอำเภอ', 'นายท่าน', 'นายร้อย', 'นายสิบ', 'นายตรวจ',
  'นายประกัน', 'นายช่าง', 'นายแบบ', 'นายด่าน', 'นายพราน', 'นายเรือ', 'นายกรัฐมนตรี', 'นายกเทศมนตรี',
  'นายกสมาคม', 'นายทหาร', 'นายตำรวจ', 'นายก',
  'ครูประจำชั้น', 'ครูใหญ่', 'ครูผู้สอน', 'ครูพี่เลี้ยง', 'ครูอัตราจ้าง', 'อาจารย์ที่ปรึกษา', 'อาจารย์ประจำ',
  'อาจารย์พิเศษ', 'อาจารย์ใหญ่', 'พลทหารเกณฑ์', 'กำนันตำบล',
  'นางฟ้า', 'นางแบบ', 'นางพยาบาล', 'นางงาม', 'นางเอก', 'นางร้าย', 'นางกวัก', 'นางสนม', 'นางใน', 'นางนวล',
];

/**
 * Function words that never start a Thai name. Kept deliberately short: Thai has no spaces, so a name like
 * "มาลี" or "มีนา" starts with the word "มา"/"มี". Over-redacting an extra word is cheaper than missing a name.
 */
const STOPWORDS = [
  'อายุ', 'เกิด', 'ที่', 'และ', 'กับ', 'ซึ่ง', 'จะ', 'ได้', 'เป็น', 'ไป', 'อยู่', 'เข้า', 'ออก', 'โทร', 'เบอร์',
  'ผู้', 'ตำแหน่ง', 'แผนก', 'เพศ', 'สัญชาติ', 'ศาสนา', 'อาชีพ', 'ไม่', 'ขอ', 'ให้', 'ว่า', 'คือ', 'ทำ', 'ส่ง',
  'ช่วย', 'สามารถ', 'ควร', 'อยาก', 'ต้อง', 'กำลัง', 'เคย', 'แล้ว', 'ครับ', 'ค่ะ', 'คะ', 'ด้วย', 'เพื่อ', 'ของ',
  'จาก', 'หรือ', 'แต่', 'เมื่อ', 'ตอน', 'โดย', 'บอก', 'ถาม', 'ตอบ', 'แจ้ง', 'ติดต่อ', 'อีเมล', 'ผม', 'ฉัน',
  'สำหรับ', 'ระหว่าง', 'นี้', 'นั้น', 'ก็', 'นะ', 'จ้ะ', 'จ้า', 'หน่อย', 'เลย', 'ด่วน',
];

/**
 * Titles that are also plain nouns ("ครูแนะแนว" guidance teacher, "พระมหากษัตริย์" the King): they only mark a
 * name when the next word is a known given name or a surname-shaped word follows.
 */
const WEAK_TITLES = new Set(['ครู', 'อาจารย์', 'กำนัน', 'ผู้ใหญ่บ้าน', 'พลทหาร', 'สามเณร', 'พระมหา', 'พระครู', 'พระอธิการ', 'พระปลัด']);
const FIRST_SET = new Set(THAI_FIRST_NAMES);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TITLE_ALT = [...THAI_TITLES].sort((a, b) => b.length - a.length).map(escape).join('|');

// title, optional space, first name, optional (1-3 spaces/tabs + surname). Neither part may run into more Thai text.
// Words a title may be glued to in Thai writing: "ผู้ป่วยนายสมชาย", "ถึงคุณมาลี". ("ขอบคุณ" stays out.)
// Also self-introductions: "ผมนายพลวัฒน์…", "ดิฉันนางสาว…", "หนูเด็กหญิง…".
const TITLE_CUE = 'ผู้ป่วย|คนไข้|ลูกค้า|พนักงาน|ผู้ติดต่อ|ผู้รับ|ผู้ส่ง|ชื่อ|ถึง|ให้|กับ|ของ|เรียน|จาก|โดย|และ|หรือ|แด่|โทรหา|ติดต่อ|นัด|' +
  'กระผม|ผม|ดิฉัน|ฉัน|หนู|ข้าพเจ้า|เรา|คือ|ครับ|ค่ะ';
const THAI_NAME = new RegExp(
  `(?:(?<![${TH}])|(?<=${TITLE_CUE}))(${TITLE_ALT})\\s?([${TH}]{2,25})(?![${TH}])(?:[ \\t]{1,3}([${TH}]{2,30})(?![${TH}]))?`,
  'g',
);

const EN_NAME = /\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})/g;

// Form labels: "ชื่อ-นามสกุล: ...", "Patient name: ...". English labels are case-sensitive to avoid YAML "name:".
const LABEL_NAME = new RegExp(
  `(?:ชื่อ\\s?[-–]?\\s?(?:นามสกุล|สกุล)?|ชื่อบัญชี|ชื่อผู้ป่วย|ผู้ป่วย|ชื่อลูกค้า|ลูกค้า|ผู้ติดต่อ|ผู้รับ|ผู้ส่ง|ผู้กู้|ผู้สมัคร|` +
    `Name|Full [Nn]ame|Patient(?: [Nn]ame)?|Customer(?: [Nn]ame)?|Applicant|Contact(?: [Nn]ame)?)\\s*[:：]\\s*` +
    `([${TH}A-Za-z.'’-]+(?:[ \\t]{1,2}[${TH}A-Za-z.'’-]+){0,3})`,
  'g',
);

// "ชื่อ สมชาย นามสกุล ใจดี"
const FORM_SPLIT = new RegExp(`ชื่อ\\s+([${TH}]{2,25})\\s+(?:นามสกุล|สกุล)\\s+([${TH}]{2,30})(?![${TH}])`, 'g');

// "พนักงานชื่อ สมชาย ใจดี", "ชื่อบัญชี มาลี ศรีสุข" — the word "ชื่อ" (name) followed by a space and the name.
const NAMED = new RegExp(
  `(?:ชื่อบัญชี|ชื่อเล่น|ชื่อ)[ \\t]+([${TH}]{2,25})(?![${TH}])(?:[ \\t]{1,3}([${TH}]{2,30})(?![${TH}]))?`,
  'g',
);

const startsWithStopword = (s: string) => STOPWORDS.some((w) => s.startsWith(w));

const TITLES_LONGEST_FIRST = [...THAI_TITLES].sort((a, b) => b.length - a.length);
/** Length of a Thai or English title (plus its space) at the start of a name value, else 0. */
function leadingTitleLength(value: string): number {
  const en = /^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?\s+/.exec(value);
  if (en) return en[0].length;
  const th = TITLES_LONGEST_FIRST.find((t) => value.startsWith(t) && value.length > t.length + 1);
  return th ? th.length + (/^\s/.test(value.slice(th.length)) ? 1 : 0) : 0;
}

/**
 * Short compounds ("นายพล" general, "นายก" mayor) only block an exact match on their own. When the text merely
 * starts the same way it is a name only if a surname follows: "นายพลวัฒน์ ธนา…" (Mr. Phonwat) is a person,
 * "นายพลประกาศนโยบาย" (the general announced) is not.
 */
function isCompound(title: string, first: string, hasSurname: boolean): boolean {
  const joined = title + first;
  return COMPOUND_WORDS.some((w) => {
    if (w.length - title.length > 2) return joined.startsWith(w);
    return joined === w || (joined.startsWith(w) && !hasSurname);
  });
}

export function detectThaiNames(text: string): RawMatch[] {
  const out: RawMatch[] = [];

  for (const m of matchAll(THAI_NAME, text)) {
    const [, title, first, surname] = m as unknown as [string, string, string, string | undefined];
    if (isCompound(title, first, !!surname && !startsWithStopword(surname)) || startsWithStopword(first)) continue;
    if (WEAK_TITLES.has(title) && !FIRST_SET.has(first) && !(surname && looksLikeSurname(surname))) continue;
    const firstStart = m.index + m[0].indexOf(first, title.length);
    let end = firstStart + first.length;
    if (surname && !startsWithStopword(surname)) end = m.index + m[0].length;
    // Redact the name, keep the title: "นาย [PERSON_1]" reads naturally and keeps gender context for the AI.
    out.push({ start: firstStart, end, type: 'PERSON', score: surname ? 0.9 : 0.8, detector: 'th-name:title' });
  }

  for (const m of matchAll(EN_NAME, text)) {
    const name = m[1]!;
    const start = m.index + m[0].lastIndexOf(name);
    out.push({ start, end: start + name.length, type: 'PERSON', score: 0.85, detector: 'en-name:title' });
  }

  for (const m of matchAll(LABEL_NAME, text)) {
    const value = m[1]!.trim();
    if (!value || !(TH_LETTER.test(value) || /[A-Za-z]{2}/.test(value))) continue;
    if (startsWithStopword(value)) continue;
    const start = m.index + m[0].lastIndexOf(m[1]!);
    const end = start + m[1]!.trimEnd().length;
    // "Contact: Mr. Somsak …", "ชื่อบัญชี: นางสาวศศิวิมล …": keep the title visible, as the title rule does.
    out.push({ start: start + leadingTitleLength(text.slice(start, end)), end, type: 'PERSON', score: 0.8, detector: 'name:label' });
  }

  for (const m of matchAll(FORM_SPLIT, text)) {
    const first = m[1]!;
    const start = m.index + m[0].indexOf(first);
    out.push({ start, end: m.index + m[0].length, type: 'PERSON', score: 0.85, detector: 'th-name:form' });
  }

  const notName = (w?: string) => !w || startsWithStopword(w) || w === 'นามสกุล' || w === 'สกุล';
  for (const m of matchAll(NAMED, text)) {
    const first = m[1]!;
    if (notName(first)) continue;
    const start = m.index + m[0].indexOf(first);
    const end = notName(m[2]) ? start + first.length : m.index + m[0].length;
    out.push({ start: start + leadingTitleLength(first), end, type: 'PERSON', score: 0.75, detector: 'th-name:named' });
  }

  return out;
}

// ---------- names without a title ----------
// Thai has no spaces between words, so a bare given name is found by (a) a known given name followed by a
// surname-shaped word, (b) a cue word right before a known given name ("ส่งให้วิภา", "พี่ธนพล"), or (c) an
// unambiguous given name opening a clause, glued to its verb ("สมชายเล่นฟุตบอล").

/** Words that may follow a name directly, glued, in Thai ("วิภาด้วย", "ธนพลครับ", "สมชายเล่น…"). */
const AFTER_NAME = new RegExp(
  '^(?:ครับ|ค่ะ|คะ|นะ|ด้วย|หน่อย|จ้า|จ้ะ|เลย|ที่|และ|กับ|โทร|เบอร์|อายุ|เกิด|ซึ่ง|เป็น|ได้|ไหม|มั้ย|แล้ว|ว่า|ส่ง|อยู่|' +
    'บอก|ถาม|มา|ไป|ทราบ|รับ|เอง|คน|จาก|ของ|' +
    // common verbs and auxiliaries that open the predicate right after a subject name
    'เล่น|ทุก|กิน|ทำ|ชอบ|มี|ไม่|ยัง|จะ|ก็|เคย|กำลัง|ต้อง|ควร|อยาก|พูด|เขียน|เดิน|นอน|ขอ|ให้|ช่วย|เพิ่ง|คง|น่าจะ|' +
    'ซื้อ|ขาย|ป่วย|ลา|โอน|จ่าย|ยืม|คืน|แจ้ง|โกรธ|รัก|เห็น|รู้|คิด|เรียน|สอบ|ขับ|นัด|' +
    // time and linking words
    'ก่อน|ทีหลัง|อีก|พรุ่งนี้|วันนี้|เมื่อวาน|เดี๋ยว|ตอน|เพื่อ|เรื่อง|หรือ|ช่วง|ทันที|ต่อ|ฝาก|โทร|สั่ง|ชวน|เล่า)',
);
/** Cues that mark the next word as a person. Strong ones also accept names that are everyday words. */
const STRONG_CUE =
  'ชื่อบัญชี|ชื่อเล่น|ชื่อ|ผู้ป่วย|คนไข้|ลูกค้า|พนักงาน|นักเรียน|นักศึกษา|เรียน|ติดต่อ|พี่|น้อง|ป้า|ลุง|น้า|ยาย';
const WEAK_CUE = 'ให้|ถึง|กับ|ของ|ฝาก|บอก|โทรหา|นัด|คุยกับ|แจ้ง|ถาม';
const FIRST_ALT = [...THAI_FIRST_NAMES].sort((a, b) => b.length - a.length).join('|');
const TH_RUN = /^[\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E4E]+/;
const FIRST_THEN_SPACE = new RegExp(`(?<![\u0E01-\u0E4E])(${FIRST_ALT})[ \\t]{1,2}(?=[\u0E01-\u0E2E\u0E40-\u0E44])`, 'g');
const CUE_THEN_FIRST = new RegExp(`(${STRONG_CUE}|${WEAK_CUE})\\s?(${FIRST_ALT})`, 'g');
const FIRST_AT_START = new RegExp(`(?<![\u0E01-\u0E4E])(${FIRST_ALT})`, 'g');
const NICK_ALT = [...LOANWORD_NICKNAMES].sort((a, b) => b.length - a.length).join('|');
const NICKNAME = new RegExp(`(?<=(?:\u0E19\u0E49\u0E2D\u0E07|\u0E1E\u0E35\u0E48)[ \\t]?)(${NICK_ALT})`, 'g');
// The cue sits in a lookbehind so a rejected earlier candidate ("ฝาก|ส่งไฟล์ให้") does not swallow the real one.
const CUE_THEN_UNKNOWN = new RegExp(
  `(?<=(?:${STRONG_CUE}|${WEAK_CUE})[ \\t]?)([\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E4E]{2,20})[ \\t]{1,2}(?=[\u0E01-\u0E2E\u0E40-\u0E44])`,
  'g',
);

/**
 * The longest prefix of `run` that reads as a surname and is followed by nothing or a word that may follow a name.
 * `strict`: surname-ending shapes only (-วงศ์, -เจริญ…), for when the given name itself is unknown.
 */
function surnameIn(run: string, strict = false): string | null {
  for (let k = Math.min(run.length, 25); k >= 4; k--) {
    const head = run.slice(0, k);
    const rest = run.slice(k);
    if (!(rest === '' || AFTER_NAME.test(rest)) || startsWithStopword(head)) continue;
    if (strict ? endsLikeSurname(head) : looksLikeSurname(head)) return head;
  }
  return null;
}

/** Nouns that often sit where a name would ("ให้แม่ …", "กับเพื่อน …") but are never one. */
const NOT_A_GIVEN_NAME = new Set([
  'แม่', 'พ่อ', 'พี่', 'น้อง', 'เพื่อน', 'ลูก', 'ครู', 'หมอ', 'เขา', 'เธอ', 'ฉัน', 'ผม', 'เรา', 'ทุกคน', 'ร้าน',
  'บริษัท', 'ลูกค้า', 'หัวหน้า', 'ทีม', 'ฝ่าย', 'แผนก', 'คุณ', 'ท่าน', 'ตัวเอง', 'ญาติ', 'สามี', 'ภรรยา', 'แฟน',
]);

/** True when the text right after a name ends the name: not Thai, or a word that may follow a name. */
function endsName(after: string): boolean {
  return after === '' || !/^[\u0E01-\u0E4E]/.test(after) || AFTER_NAME.test(after);
}

export function detectUntitledThaiNames(text: string): RawMatch[] {
  const out: RawMatch[] = [];

  // (a) given name + surname-shaped word: "ธนพล ศรีวงศ์", "มาลี แสงทอง"
  for (const m of matchAll(FIRST_THEN_SPACE, text)) {
    const first = m[1]!;
    const runStart = m.index + m[0].length;
    const run = TH_RUN.exec(text.slice(runStart))?.[0] ?? '';
    const surname = surnameIn(run);
    if (!surname) continue;
    const score = AMBIGUOUS_NAMES.has(first) ? 0.7 : 0.8;
    out.push({ start: m.index, end: runStart + surname.length, type: 'PERSON', score, detector: 'th-name:gazetteer' });
  }

  // (b) cue + given name, glued or spaced: "ส่งให้วิภาด้วย", "เรียน ธนพล", "พี่ชัยวัฒน์"
  for (const m of matchAll(CUE_THEN_FIRST, text)) {
    const [, cue, first] = m as unknown as [string, string, string];
    const strong = new RegExp(`^(?:${STRONG_CUE})$`).test(cue);
    if (AMBIGUOUS_NAMES.has(first) && !strong) continue;
    const start = m.index + m[0].length - first.length;
    let end = start + first.length;
    const after = text.slice(end);
    // The name may itself be the start of a longer word ("ให้กมลา…" is not "กมล"): it must end here.
    const spaced = /^[ \t]{1,2}/.exec(after);
    if (spaced) {
      const run = TH_RUN.exec(after.slice(spaced[0].length))?.[0] ?? '';
      const surname = surnameIn(run);
      if (surname) end += spaced[0].length + surname.length;
    } else if (!endsName(after)) continue;
    out.push({ start, end, type: 'PERSON', score: strong ? 0.75 : 0.65, detector: 'th-name:cue' });
  }

  // (d) cue + a given name we don't know + a clearly surname-shaped word: "ฝากส่งให้ ศุภกฤต สุขเจริญ"
  for (const m of matchAll(CUE_THEN_UNKNOWN, text)) {
    const first = m[1]!;
    if (NOT_A_GIVEN_NAME.has(first) || startsWithStopword(first) || first.length < 3) continue;
    // "ผู้ป่วยนายธนพล ศรีวงศ์": the title rule already takes this one and keeps the title out of the span.
    if (THAI_TITLES.some((t) => first.startsWith(t))) continue;
    const runStart = m.index + m[0].length;
    const run = TH_RUN.exec(text.slice(runStart))?.[0] ?? '';
    const surname = surnameIn(run, true);
    if (!surname) continue;
    const start = m.index;
    out.push({ start, end: runStart + surname.length, type: 'PERSON', score: 0.65, detector: 'th-name:cue-unknown' });
  }

  // (e) nickname after น้อง/พี่: "น้องเมย์ส่งการบ้านแล้ว"
  for (const m of matchAll(NICKNAME, text)) {
    const end = m.index + m[1]!.length;
    if (!endsName(text.slice(end))) continue; // "พี่เจอ…" is the verb "met", not พี่เจ
    out.push({ start: m.index, end, type: 'PERSON', score: 0.65, detector: 'th-name:nickname' });
  }

  // (c) unambiguous given name at a word boundary, glued to a word that may follow a name
  for (const m of matchAll(FIRST_AT_START, text)) {
    const first = m[1]!;
    if (AMBIGUOUS_NAMES.has(first)) continue;
    const end = m.index + first.length;
    const after = text.slice(end);
    if (/^[ \t]/.test(after) || !endsName(after)) continue; // spaced names are (a)'s job
    out.push({ start: m.index, end, type: 'PERSON', score: 0.6, detector: 'th-name:start' });
  }
  return out;
}

// ---------- English and romanised Thai names without a title: "John Carter", "Somchai Jaidee" ----------
// Common given names only (the ML layer covers the long tail once loaded). The next word must be capitalised
// and must not be a place or organisation word, so "Jordan River" or "Grace Hospital" stay untouched.
const EN_GIVEN = [
  'James', 'John', 'Robert', 'Michael', 'William', 'David', 'Richard', 'Joseph', 'Thomas', 'Charles', 'Daniel',
  'Matthew', 'Anthony', 'Mark', 'Steven', 'Paul', 'Andrew', 'Joshua', 'Kevin', 'Brian', 'George', 'Edward',
  'Jason', 'Jeffrey', 'Ryan', 'Jacob', 'Gary', 'Eric', 'Peter', 'Jonathan', 'Stephen', 'Larry', 'Justin', 'Scott',
  'Brandon', 'Benjamin', 'Samuel', 'Frank', 'Patrick', 'Alexander', 'Jack', 'Henry', 'Adam', 'Nathan', 'Kyle',
  'Mary', 'Patricia', 'Jennifer', 'Linda', 'Elizabeth', 'Barbara', 'Susan', 'Jessica', 'Sarah', 'Karen', 'Lisa',
  'Nancy', 'Betty', 'Sandra', 'Margaret', 'Ashley', 'Kimberly', 'Emily', 'Donna', 'Michelle', 'Carol', 'Amanda',
  'Melissa', 'Deborah', 'Stephanie', 'Rebecca', 'Laura', 'Sharon', 'Cynthia', 'Kathleen', 'Amy', 'Anna', 'Emma',
  'Olivia', 'Sophia', 'Isabella', 'Charlotte', 'Mia', 'Hannah', 'Chloe', 'Lucy', 'Rachel', 'Julia', 'Kate',
  'Wei', 'Li', 'Ming', 'Hiroshi', 'Yuki', 'Kenji', 'Minh', 'Nguyen', 'Raj', 'Priya', 'Ahmed', 'Mohammed', 'Ali',
  // romanised Thai
  'Somchai', 'Somsak', 'Somsri', 'Malee', 'Wipa', 'Thanapol', 'Thanaphon', 'Kamon', 'Siriporn', 'Anucha',
  'Pornpimol', 'Nattapong', 'Natthapong', 'Kittipong', 'Supachai', 'Chaiwat', 'Napat', 'Pimchanok', 'Sirinya',
  'Somying', 'Prayut', 'Wichai', 'Weerapong', 'Suthep', 'Kanokwan', 'Nattawut', 'Apinya', 'Thitima', 'Pakorn',
  'Supaporn', 'Chanida', 'Kritsada', 'Thanawat', 'Ploy', 'Nong', 'Pim',
];
const NOT_SURNAME = new Set([
  'Street', 'Road', 'Avenue', 'Lane', 'River', 'Hospital', 'Hotel', 'University', 'College', 'School', 'Company',
  'Bank', 'City', 'Airport', 'Park', 'Station', 'Mall', 'Group', 'Center', 'Centre', 'Inc', 'Ltd', 'Co', 'The',
  'And', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February',
  'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Thai',
  'Thailand', 'Bangkok', 'Hall', 'Church', 'Square', 'Tower', 'Building', 'Market', 'Beach', 'Island', 'Valley',
]);
const EN_GIVEN_NAME = new RegExp(`\\b(${EN_GIVEN.join('|')})\\s+([A-Z][a-z'’-]{1,24})\\b`, 'g');

export function detectEnglishUntitledNames(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(EN_GIVEN_NAME, text)) {
    if (NOT_SURNAME.has(m[2]!)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'PERSON', score: 0.7, detector: 'en-name:gazetteer' });
  }
  return out;
}
