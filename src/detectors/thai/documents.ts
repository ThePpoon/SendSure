import { hasContextBefore, matchAll, type RawMatch } from '../util';
import { PROVINCE_TH_ALT } from './gazetteer';

/**
 * Identifiers that exist only in Thailand, which an English-trained model has never seen:
 * vehicle plates, hospital numbers (HN/AN), LINE IDs, driving licences, house codes, professional licences.
 * Each needs a cue (a keyword or, for plates, a province) so ordinary text like "พศ 2567" stays untouched.
 */

// ---------- vehicle plates: "กข 1234", "1กข 1234", "ฒษ-9999 กรุงเทพมหานคร" ----------
// Plate letters are consonants only; 1–2 of them, optionally after a leading digit.
const PLATE_CORE = '(?:[1-9]\\s?)?[ก-ฮ]{1,2}[ \\t-]?\\d{1,4}';
const PLATE_WITH_CUE = new RegExp(
  `(?:ป้าย)?ทะเบียน(?:รถ(?:ยนต์|จักรยานยนต์|มอเตอร์ไซค์)?)?(?:\\s*(?:คือ|เลข(?:ที่)?|:|：))?\\s*(${PLATE_CORE})(?!\\d)`,
  'g',
);
const PLATE_EN_CUE = new RegExp(`\\b(?:license|licence|number)?\\s*plate\\s*(?:no\\.?|number|#)?\\s*[:：]?\\s*(${PLATE_CORE})(?!\\d)`, 'gi');
// Without a keyword, a plate must be followed by a province (that is how plates are written in Thai).
const PLATE_WITH_PROVINCE = new RegExp(
  `(?<![ก-๙A-Za-z0-9])((?:[1-9]\\s?)?[ก-ฮ]{2}[ \\t-]?\\d{1,4})(?!\\d)[ \\t]*(?:จ\\.|จังหวัด)?\\s?(?:${PROVINCE_TH_ALT})(?![ก-๙])`,
  'g',
);

export function detectPlates(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  const push = (m: RegExpExecArray, score: number, detector: string) => {
    const v = m[1]!;
    const start = m.index + m[0].indexOf(v);
    out.push({ start, end: start + v.length, type: 'PLATE', score, detector });
  };
  for (const m of matchAll(PLATE_WITH_CUE, text)) push(m, 0.9, 'th-plate:cue');
  for (const m of matchAll(PLATE_EN_CUE, text)) push(m, 0.85, 'th-plate:en-cue');
  for (const m of matchAll(PLATE_WITH_PROVINCE, text)) push(m, 0.9, 'th-plate:province');
  return out;
}

// ---------- hospital numbers ----------
// HN = hospital number (outpatient), AN = admission number. Uppercase only, so "an" in English text is safe.
const MED_CUE_EN = /(?<![A-Za-z])(?:HN|AN|H\.N\.|A\.N\.|MRN|VN)(?![A-Za-z])/;
const MED_CUE_TH = /เลข(?:ที่)?(?:ประจำตัว|ทะเบียน)?ผู้ป่วย(?:นอก|ใน)?|เลขเวชระเบียน|เวชระเบียน(?:เลขที่)?/;
const MED_ID = new RegExp(
  `(?:${MED_CUE_EN.source}|${MED_CUE_TH.source})(?:\\s*(?:no\\.?|เลขที่))?\\s*[:：#.]?\\s*((?:[A-Z]{1,3}[ -]?)?\\d[\\d/-]{2,13}\\d)(?![\\d])`,
  'g',
);

export function detectMedicalIds(text: string): RawMatch[] {
  return [...matchAll(MED_ID, text)].map((m) => {
    const v = m[1]!;
    const start = m.index + m[0].lastIndexOf(v);
    return { start, end: start + v.length, type: 'MEDICAL_ID' as const, score: 0.9, detector: 'th-medical-id' };
  });
}

// ---------- LINE and other social handles ----------
// "ไลน์: somchai_88", "LINE ID @shop", "ig: mali.s", "เฟส malee.srisuk". The handle must contain a letter.
// A few Thai words may sit in between ("แอดไลน์มาที่ x", "IG ร้าน: x"): captured as group 1.
const SOCIAL = new RegExp(
  '(?:ไลน์(?:\\s?ไอดี)?|ไอดีไลน์|line\\s?(?:id|ไอดี)|line(?=\\s*[:：])|ไอจี|instagram|อินสตาแกรม|ig(?=\\s*[:：]|\\s+[\\u0E00-\\u0E7F])|' +
    'เฟส(?:บุ๊[กค])?|facebook|fb(?=\\s*[:：])|tiktok|ติ๊กต็อก|telegram|เทเลแกรม|twitter|ทวิตเตอร์|discord)' +
    '([\\s\\u0E00-\\u0E7F]{0,15}?)[:：]?\\s*(@?(?=[A-Za-z0-9._-]*[A-Za-z])[A-Za-z0-9._-]{3,30})(?![A-Za-z0-9._@-])',
  'gi',
);

export function detectSocialHandles(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(SOCIAL, text)) {
    const filler = m[1]!.trim();
    const v = m[2]!;
    // With words in between, only handle-shaped values count ("fon.kanokporn", "shop_88"), never plain words.
    if (filler && !/[._\d]/.test(v)) continue;
    const start = m.index + m[0].lastIndexOf(v);
    out.push({ start, end: start + v.length, type: 'SOCIAL', score: filler ? 0.75 : 0.85, detector: 'th-social' });
  }
  return out;
}

// ---------- government documents ----------
const DRIVING = /ใบขับขี่|ใบอนุญาตขับ(?:ขี่|รถ)|driv(?:er'?s?|ing)\s+licen[cs]e/i;
const DRIVING_NO = /(?<![A-Za-z0-9])([A-Z]?\d{7,9}|\d{2}[ -]?\d{6})(?![A-Za-z0-9])/g;
// รหัสประจำบ้าน (house code on ทะเบียนบ้าน): 11 digits, printed XXXX-XXXXXX-X.
const HOUSE_CODE = /(?:รหัส|เลข)ประจำบ้าน\s*[:：]?\s*(\d{4}[ -]?\d{6}[ -]?\d)(?!\d)/g;
// Professional licences: doctors "ว.12345", nurses, pharmacists "ภ.12345".
const PRO_LICENCE = /ใบประกอบ(?:วิชาชีพ)?[^\n]{0,30}?(?:เลขที่)?\s*((?:ว\.|ภ\.|ท\.)\s?\d{4,6}|\d{6,12})(?!\d)/g;
const WORK_PERMIT = /(?:ใบอนุญาตทำงาน|work\s?permit)\s*(?:no\.?|เลขที่)?\s*[:：]?\s*([A-Z0-9]{2,4}[ -]?\d{4,10})(?![A-Za-z0-9])/gi;

export function detectGovIds(text: string): RawMatch[] {
  const out: RawMatch[] = [];
  for (const m of matchAll(DRIVING_NO, text)) {
    if (!hasContextBefore(text, m.index, DRIVING, 40)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, type: 'GOV_ID', score: 0.85, detector: 'th-gov:driving' });
  }
  for (const [re, detector] of [[HOUSE_CODE, 'th-gov:house-code'], [PRO_LICENCE, 'th-gov:licence'], [WORK_PERMIT, 'th-gov:work-permit']] as const) {
    for (const m of matchAll(re, text)) {
      const v = m[1]!;
      const start = m.index + m[0].lastIndexOf(v);
      out.push({ start, end: start + v.length, type: 'GOV_ID', score: 0.85, detector });
    }
  }
  return out;
}

// ---------- staff and student numbers ----------
const STAFF = /(?:รหัส(?:พนักงาน|นักศึกษา|นิสิต|นักเรียน|สมาชิก)|เลขประจำตัว(?:นักเรียน|นักศึกษา|พนักงาน)|employee\s?(?:id|no\.?)|student\s?(?:id|no\.?))(?:\s*(?:เดิม|ใหม่|ของ(?:ฉัน|ผม|เรา|หนู)?|คือ|เลขที่))?\s*[:：#]?\s*([A-Z]{0,3}\d{4,12})(?![\dA-Za-z])/gi;

export function detectStaffIds(text: string): RawMatch[] {
  return [...matchAll(STAFF, text)].map((m) => {
    const v = m[1]!;
    const start = m.index + m[0].lastIndexOf(v);
    return { start, end: start + v.length, type: 'ACCOUNT' as const, score: 0.8, detector: 'th-staff-id' };
  });
}
