import { matchAll, type RawMatch } from '../util';
import { BKK_DISTRICT_ALT, isThaiPostcode, PROVINCE_EN_ALT, PROVINCES_TH } from './gazetteer';

/**
 * Thai addresses have no fixed order and often no spaces ("ต.บางพระอ.ศรีราชาจ.ชลบุรี"), so we find anchors
 * (keywords, place names, postcodes), group anchors that sit close together, and accept a group only when it
 * has enough evidence of being a real, specific address.
 */
interface Anchor {
  start: number;
  end: number;
  strong: boolean;
  kind: string;
}

/** Province names that are also everyday words ("เลย" = at all, "ตาก" = to dry): only after จ./จังหวัด. */
const COMMON_WORD_PROVINCES = new Set(['เลย', 'ตาก', 'แพร่', 'น่าน', 'ตรัง', 'ตราด', 'ยะลา', 'สตูล', 'พังงา', 'ระนอง', 'ชุมพร']);
const BARE_PROVINCE_ALT = PROVINCES_TH.filter((p) => !COMMON_WORD_PROVINCES.has(p))
  .sort((a, b) => b.length - a.length)
  .join('|');

// Keyword + its value (the following non-space run, cut later at the next anchor).
const STRONG: Array<[string, RegExp]> = [
  ['house', /(?:บ้านเลขที่|เลขที่)\s*\d+(?:\/\d+)?/g],
  ['moo', /หมู่(?:ที่)?\s*\d+/g],
  ['village', /หมู่บ้าน\s*[^\s,]+/g],
  ['soi', /(?:ซอย|ซ\.|ตรอก)\s*[^\s,]+/g],
  ['road', /(?:ถนน|ถ\.)\s*[^\s,]+/g],
  ['subdistrict', /(?:ตำบล|แขวง|ต\.)\s*[^\s,]+/g],
  // The value must start with a Thai letter: "เขตวัฒนา" is a district, "เขต 1" is a zone number.
  ['district', /(?:อำเภอ|เขต|อ\.)\s*[ก-ฮ][^\s,]*/g],
  ['province', /(?:จังหวัด|จ\.)\s*[^\s,]+/g],
  ['bangkok', /กรุงเทพมหานคร|กรุงเทพฯ?|กทม\.?/g],
];
const WEAK: Array<[string, RegExp]> = [
  // Not glued to other digits or dashes, so pieces of an ID like 1-2345-67890-12-3 never count.
  ['house-number', /(?<![\d/.-])\d{1,4}\/\d{1,4}(?![\d/-])/g],
  ['postcode', /(?<![\d-])[1-9]\d{4}(?![\d-])/g],
  ['moo-short', /ม\.\s?\d+/g],
  ['junction', /แยก\s?\d+/g],
  ['building', /(?:อาคาร|คอนโด|ชั้น|หอพัก|ตึก)\s*[^\s,]+|ห้อง\s?\d+/g],
  // A bare province or Bangkok district name is evidence, never an address on its own.
  ['province-name', new RegExp(`(?<![ก-๙])(?:${BARE_PROVINCE_ALT})(?![ก-๙])`, 'g')],
  ['district-name', new RegExp(`(?<![ก-๙])(?:${BKK_DISTRICT_ALT})(?![ก-๙])`, 'g')],
];

/** A keyword whose "value" is a question word or a function word talks about places in general, not one place. */
const TH_KEYWORD = /^(?:บ้านเลขที่|เลขที่|หมู่บ้าน|หมู่(?:ที่)?|ซอย|ซ\.|ตรอก|ถนน|ถ\.|ตำบล|แขวง|ต\.|อำเภอ|เขต|อ\.|จังหวัด|จ\.)\s*/;
const GENERIC_VALUE = /^(?:อะไร|ไหน|ใด|นี้|นั้น|ต่าง|ของ|ที่|กับ|และ|หรือ|ใกล้|แถว|เดียว|ไหม|ยังไง|อย่างไร|ละ)/;

const PLACE_KINDS = ['subdistrict', 'province', 'bangkok', 'postcode', 'province-name'];
const MAX_GAP = 20;

function collect(text: string, strong: Array<[string, RegExp]>, weak: Array<[string, RegExp]>): Anchor[] {
  const anchors: Anchor[] = [];
  for (const [kind, re] of strong) {
    for (const m of matchAll(re, text)) {
      if (GENERIC_VALUE.test(m[0].replace(TH_KEYWORD, ''))) continue; // "อำเภออะไร", "จังหวัดไหน", "ถนนที่…"
      anchors.push({ start: m.index, end: m.index + m[0].length, strong: true, kind });
    }
  }
  for (const [kind, re] of weak) {
    for (const m of matchAll(re, text)) {
      // Only real Thai postcodes (prefix 10–96): "ราคา 99999" or "รหัส 00123" is not a place.
      if (kind === 'postcode' && !isThaiPostcode(m[0])) continue;
      anchors.push({ start: m.index, end: m.index + m[0].length, strong: false, kind });
    }
  }
  anchors.sort((a, b) => a.start - b.start || b.end - a.end);
  // Drop anchors fully inside an earlier one; cut values that run into the next anchor ("ต.บางรักอ.เมือง").
  const kept: Anchor[] = [];
  for (const a of anchors) {
    const prev = kept[kept.length - 1];
    if (prev && a.start === prev.start) continue;
    if (prev && a.start < prev.end) {
      if (!a.strong) continue; // weak match inside an anchor's value, e.g. the "1/2" in "ซอย 1/2"
      prev.end = a.start; // a strong keyword inside prev's value: split them
    }
    kept.push({ ...a });
  }
  return kept.filter((a) => a.end > a.start);
}

/** Enough evidence for a specific address? */
function isAddress(group: Anchor[]): boolean {
  const strong = group.filter((a) => a.strong).length;
  const weak = group.length - strong;
  const kinds = new Set(group.map((a) => a.kind));
  const hasPlace = group.some((a) => PLACE_KINDS.includes(a.kind));
  return (
    (strong >= 2 && hasPlace) ||
    (strong >= 1 && weak >= 1 && hasPlace) ||
    strong >= 3 ||
    // "99/1 ม.3 ศรีราชา ชลบุรี 20110": no keywords, but number, place name and a matching-looking postcode.
    (weak >= 3 && kinds.has('postcode') && (kinds.has('province-name') || kinds.has('district-name')))
  );
}

function groupAnchors(text: string, anchors: Anchor[], detector: string, houseNumberBefore: RegExp): RawMatch[] {
  const out: RawMatch[] = [];
  let group: Anchor[] = [];
  const flush = () => {
    if (group.length && isAddress(group)) {
      let start = group[0]!.start;
      // Pull in a bare house number right before the first anchor: "99 ถนนสุขุมวิท".
      const before = houseNumberBefore.exec(text.slice(Math.max(0, start - 14), start));
      if (before) start -= before[0].length;
      out.push({
        start,
        end: group[group.length - 1]!.end,
        type: 'ADDRESS',
        score: Math.min(0.95, 0.5 + 0.1 * group.length),
        detector,
      });
    }
    group = [];
  };
  for (const a of anchors) {
    const last = group[group.length - 1];
    if (last && a.start - last.end > MAX_GAP) flush();
    group.push(a);
  }
  flush();
  return out;
}

export function detectThaiAddress(text: string): RawMatch[] {
  return groupAnchors(text, collect(text, STRONG, WEAK), 'th-address', /(\d{1,4}(?:\/\d{1,4})?)\s*$/);
}

// ---------- Thai addresses written in English: "88/12 Moo 3, Tambon Bang Phra, Amphoe Si Racha, Chon Buri 20110" ----------
const PLACE = "[A-Z][a-z]+(?:[ -][A-Z][a-z]+){0,2}";
const STRONG_EN: Array<[string, RegExp]> = [
  ['moo', /\bMoo\.?\s?\d+/gi],
  ['soi', new RegExp(`\\bSoi\\.?\\s+(?:${PLACE}|\\d+)(?:\\s\\d+)?`, 'g')],
  ['road', new RegExp(`\\b${PLACE}\\s(?:Road|Rd\\.?)`, 'g')],
  ['subdistrict', new RegExp(`\\b(?:Tambon|Khwaeng|Kwaeng|Sub-?district|T\\.)\\s+${PLACE}|\\b${PLACE}\\s(?:Sub-?district)\\b`, 'g')],
  ['district', new RegExp(`\\b(?:Amphoe|Amphur|Ampur|Khet|A\\.)\\s+${PLACE}|\\b${PLACE}\\sDistrict\\b`, 'g')],
  ['province', new RegExp(`\\b(?:Changwat\\s+)?(?:${PROVINCE_EN_ALT})(?:\\sProvince)?\\b`, 'g')],
];
const WEAK_EN: Array<[string, RegExp]> = [
  ['house-number', /(?<![\d/.-])\d{1,4}\/\d{1,4}(?![\d/-])|\bNo\.\s?\d{1,4}\b/g],
  ['postcode', /(?<![\d-])[1-9]\d{4}(?![\d-])/g],
];

export function detectThaiEnglishAddress(text: string): RawMatch[] {
  return groupAnchors(text, collect(text, STRONG_EN, WEAK_EN), 'th-address:en', /(\d{1,4}(?:\/\d{1,4})?),?\s*$/);
}

// ---------- Western addresses ----------
const EN_ADDRESS =
  /\b\d{1,5}\s+(?:[A-Z][a-z]+\s){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Boulevard|Blvd|Drive|Dr|Soi|Way|Court|Ct)\.?(?:,\s*[A-Z][a-z]+(?:\s[A-Z][a-z]+)*){0,3}(?:,?\s*[A-Z]{2})?(?:\s*\d{5})?/g;

export function detectEnglishAddress(text: string): RawMatch[] {
  return [...matchAll(EN_ADDRESS, text)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    type: 'ADDRESS' as const,
    score: 0.8,
    detector: 'en-address',
  }));
}
