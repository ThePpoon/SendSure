/**
 * Thai reference lists used by the Thai-specific detectors. Public, non-personal data.
 * Province and district names are official; first names are common given names, not people.
 */

/** The 77 provinces (76 + Bangkok), official Thai spelling. */
export const PROVINCES_TH = [
  'กรุงเทพมหานคร', 'กระบี่', 'กาญจนบุรี', 'กาฬสินธุ์', 'กำแพงเพชร', 'ขอนแก่น', 'จันทบุรี', 'ฉะเชิงเทรา', 'ชลบุรี',
  'ชัยนาท', 'ชัยภูมิ', 'ชุมพร', 'เชียงราย', 'เชียงใหม่', 'ตรัง', 'ตราด', 'ตาก', 'นครนายก', 'นครปฐม', 'นครพนม',
  'นครราชสีมา', 'นครศรีธรรมราช', 'นครสวรรค์', 'นนทบุรี', 'นราธิวาส', 'น่าน', 'บึงกาฬ', 'บุรีรัมย์', 'ปทุมธานี',
  'ประจวบคีรีขันธ์', 'ปราจีนบุรี', 'ปัตตานี', 'พระนครศรีอยุธยา', 'พะเยา', 'พังงา', 'พัทลุง', 'พิจิตร', 'พิษณุโลก',
  'เพชรบุรี', 'เพชรบูรณ์', 'แพร่', 'ภูเก็ต', 'มหาสารคาม', 'มุกดาหาร', 'แม่ฮ่องสอน', 'ยโสธร', 'ยะลา', 'ร้อยเอ็ด',
  'ระนอง', 'ระยอง', 'ราชบุรี', 'ลพบุรี', 'ลำปาง', 'ลำพูน', 'เลย', 'ศรีสะเกษ', 'สกลนคร', 'สงขลา', 'สตูล',
  'สมุทรปราการ', 'สมุทรสงคราม', 'สมุทรสาคร', 'สระแก้ว', 'สระบุรี', 'สิงห์บุรี', 'สุโขทัย', 'สุพรรณบุรี',
  'สุราษฎร์ธานี', 'สุรินทร์', 'หนองคาย', 'หนองบัวลำภู', 'อ่างทอง', 'อำนาจเจริญ', 'อุดรธานี', 'อุตรดิตถ์',
  'อุทัยธานี', 'อุบลราชธานี',
] as const;

/** Common short forms people type instead of the official name. */
export const PROVINCE_ALIASES_TH = ['กรุงเทพฯ', 'กรุงเทพ', 'กทม.', 'กทม', 'อยุธยา', 'โคราช'];

/** Romanised province names as they appear in English-language Thai addresses (spacing varies). */
export const PROVINCES_EN = [
  'Bangkok', 'Krabi', 'Kanchanaburi', 'Kalasin', 'Kamphaeng Phet', 'Khon Kaen', 'Chanthaburi', 'Chachoengsao',
  'Chon Buri', 'Chonburi', 'Chai Nat', 'Chainat', 'Chaiyaphum', 'Chumphon', 'Chiang Rai', 'Chiang Mai', 'Trang',
  'Trat', 'Tak', 'Nakhon Nayok', 'Nakhon Pathom', 'Nakhon Phanom', 'Nakhon Ratchasima', 'Nakhon Si Thammarat',
  'Nakhon Sawan', 'Nonthaburi', 'Narathiwat', 'Nan', 'Bueng Kan', 'Buri Ram', 'Buriram', 'Pathum Thani',
  'Prachuap Khiri Khan', 'Prachin Buri', 'Prachinburi', 'Pattani', 'Phra Nakhon Si Ayutthaya', 'Ayutthaya',
  'Phayao', 'Phang Nga', 'Phangnga', 'Phatthalung', 'Phichit', 'Phitsanulok', 'Phetchaburi', 'Phetchabun', 'Phrae',
  'Phuket', 'Maha Sarakham', 'Mukdahan', 'Mae Hong Son', 'Yasothon', 'Yala', 'Roi Et', 'Ranong', 'Rayong',
  'Ratchaburi', 'Lop Buri', 'Lopburi', 'Lampang', 'Lamphun', 'Loei', 'Si Sa Ket', 'Sisaket', 'Sakon Nakhon',
  'Songkhla', 'Satun', 'Samut Prakan', 'Samut Songkhram', 'Samut Sakhon', 'Sa Kaeo', 'Saraburi', 'Sing Buri',
  'Sukhothai', 'Suphan Buri', 'Suphanburi', 'Surat Thani', 'Surin', 'Nong Khai', 'Nong Bua Lam Phu', 'Ang Thong',
  'Amnat Charoen', 'Udon Thani', 'Uttaradit', 'Uthai Thani', 'Ubon Ratchathani',
];

/** Bangkok's 50 districts (เขต). */
export const BANGKOK_DISTRICTS = [
  'พระนคร', 'ดุสิต', 'หนองจอก', 'บางรัก', 'บางเขน', 'บางกะปิ', 'ปทุมวัน', 'ป้อมปราบศัตรูพ่าย', 'พระโขนง', 'มีนบุรี',
  'ลาดกระบัง', 'ยานนาวา', 'สัมพันธวงศ์', 'พญาไท', 'ธนบุรี', 'บางกอกใหญ่', 'ห้วยขวาง', 'คลองสาน', 'ตลิ่งชัน',
  'บางกอกน้อย', 'บางขุนเทียน', 'ภาษีเจริญ', 'หนองแขม', 'ราษฎร์บูรณะ', 'บางพลัด', 'ดินแดง', 'บึงกุ่ม', 'สาทร',
  'บางซื่อ', 'จตุจักร', 'บางคอแหลม', 'ประเวศ', 'คลองเตย', 'สวนหลวง', 'จอมทอง', 'ดอนเมือง', 'ราชเทวี', 'ลาดพร้าว',
  'วัฒนา', 'บางแค', 'หลักสี่', 'สายไหม', 'คันนายาว', 'สะพานสูง', 'วังทองหลาง', 'คลองสามวา', 'บางนา', 'ทวีวัฒนา',
  'ทุ่งครุ', 'บางบอน',
] as const;

/**
 * Thai postcodes: the first two digits name the province (10 = Bangkok/Samut Prakan … 96 = Narathiwat).
 * Valid prefixes are 10–18, 20–27, 30–49, 50–58, 60–67, 70–77, 80–86, 90–96.
 */
export function isThaiPostcode(code: string): boolean {
  if (!/^\d{5}$/.test(code)) return false;
  const p = Number(code.slice(0, 2));
  return (
    (p >= 10 && p <= 18) || (p >= 20 && p <= 27) || (p >= 30 && p <= 49) || (p >= 50 && p <= 58) ||
    (p >= 60 && p <= 67) || (p >= 70 && p <= 77) || (p >= 80 && p <= 86) || (p >= 90 && p <= 96)
  );
}

/** Common Thai given names. A name here is a strong hint, never proof: the detectors also need a surname or context. */
export const THAI_FIRST_NAMES = [
  'สมชาย', 'สมศักดิ์', 'สมศรี', 'สมหญิง', 'สมพร', 'สมคิด', 'สมจิตร', 'สมเกียรติ', 'สมพงษ์', 'สุชาติ', 'สุนทร',
  'สุรชัย', 'สุริยา', 'สุวิทย์', 'สุพจน์', 'สุพัตรา', 'สุดารัตน์', 'สุนันทา', 'สุภาพร', 'สุมาลี', 'สุรเชษฐ์',
  'ประเสริฐ', 'ประยุทธ', 'ประวิทย์', 'ประพันธ์', 'ประภาพร', 'ปิยะนุช', 'ปิยะพงษ์', 'ปวีณา', 'พรทิพย์', 'พรรณี',
  'พิมพ์ชนก', 'พิมพ์ลดา', 'พงศกร', 'พงษ์ศักดิ์', 'พีระพงษ์', 'ภานุวัฒน์', 'ภัทรา', 'มานพ', 'มยุรี', 'รัตนา',
  'รุ่งนภา', 'รุ่งโรจน์', 'วรรณา', 'วันเพ็ญ', 'วิภา', 'วิไล', 'วิชัย', 'วิชาญ', 'วีระ', 'วีรพงษ์', 'วรวุฒิ',
  'ศิริพร', 'ศิริชัย', 'ศุภชัย', 'ศักดิ์ชัย', 'ชัยวัฒน์', 'ชาญชัย', 'ชลธิชา', 'เฉลิมชัย', 'ณัฐวุฒิ', 'ณัฐพล',
  'ณัฐธิดา', 'ณัฐชา', 'ธนพล', 'ธนากร', 'ธีรวัฒน์', 'ธีระ', 'ธิดารัตน์', 'นภัสสร', 'นภาพร', 'นันทนา', 'นิพนธ์',
  'นิตยา', 'นงลักษณ์', 'บุญชัย', 'บุญมี', 'บุษบา', 'เบญจวรรณ', 'ปรีชา', 'เพ็ญศรี', 'ไพโรจน์', 'ยุทธนา',
  'เยาวลักษณ์', 'วิมล', 'ศรีสุดา', 'สายสุนีย์', 'สาวิตรี', 'เสาวลักษณ์', 'อนุชา', 'อนันต์', 'อภิชาติ', 'อรอุมา',
  'อัญชลี', 'อุไรวรรณ', 'เอกชัย', 'เอกราช', 'กมล', 'กนกวรรณ', 'กาญจนา', 'กิตติพัฒน์', 'กิตติศักดิ์', 'กัญญารัตน์',
  'เกศินี', 'เกียรติศักดิ์', 'ขวัญชัย', 'จันทร์เพ็ญ', 'จารุวรรณ', 'จิราภรณ์', 'จิตรา', 'จีรวัฒน์', 'เจษฎา',
  'ชนิดา', 'ชุติมา', 'ดารุณี', 'ทวีศักดิ์', 'ธวัชชัย', 'นพดล', 'นรินทร์', 'นฤมล', 'นิรันดร์', 'ปฐมพงษ์',
  'ปัณณวัฒน์', 'ปาริชาติ', 'ผ่องศรี', 'พัชรา', 'พัชรินทร์', 'พิชัย', 'พิทักษ์', 'ไพรวัลย์', 'ภูมิพัฒน์', 'มณีรัตน์',
  'มนตรี', 'รัชนี', 'รัฐพล', 'วชิระ', 'วนิดา', 'วรพล', 'วราภรณ์', 'วิโรจน์', 'ศรัณย์', 'ศิวกร', 'สถาพร', 'สราวุธ',
  'สิทธิชัย', 'สุกัญญา', 'อดิศักดิ์', 'อรรถพล', 'อัมพร', 'อิทธิพล', 'ธนวัฒน์', 'ปิยวัฒน์', 'กฤษดา', 'จักรพันธ์',
  'ชนาธิป', 'ทิพวรรณ', 'นิภาพร', 'ปณิธาน', 'พรพิมล', 'ภาณุพงศ์', 'วิศรุต', 'ศศิธร', 'อรวรรณ', 'อัจฉรา',
  // Also everyday words: only counted with a surname-like word or a strong cue (see AMBIGUOUS_NAMES).
  'มาลี', 'ดวงใจ', 'ขวัญใจ', 'สมบูรณ์', 'อาทิตย์', 'วาสนา', 'อำนาจ', 'อรุณ', 'มานะ', 'วิทยา', 'วัฒนา', 'สมใจ',
  'สมบัติ', 'สุภาพ', 'ลัดดา', 'ลำดวน', 'ปราณี', 'มีนา', 'กิตติ', 'ปิยะ',
];

/**
 * Nicknames (ชื่อเล่น) borrowed from English, used only right after น้อง/พี่ ("น้องเมย์", "พี่บีม").
 * Nicknames that are also everyday words (ฝน rain, ฟ้า sky, ต้น tree, กอล์ฟ golf, เบียร์ beer) are left out.
 */
export const LOANWORD_NICKNAMES = [
  'เมย์', 'บีม', 'แบงค์', 'ปอนด์', 'ฟลุ๊ค', 'มายด์', 'ไอซ์', 'เจมส์', 'ปาล์ม', 'มิ้นท์', 'แนน', 'นิว', 'บอส', 'เฟิร์น',
  'แบม', 'เอิร์ธ', 'จูน', 'เจน', 'แจ็ค', 'ท็อป', 'อาร์ม', 'โฟกัส', 'ปีเตอร์', 'แอน', 'เบล', 'ฟิล์ม', 'ไบรท์',
  'แพท', 'เกด', 'เอ็ม', 'โอ๊ต', 'เจ', 'ปั๊ป', 'ฟาง', 'มุก', 'กิ๊ฟ', 'บิ๊ก', 'ตูน', 'เคน', 'อ๊อฟ', 'นัท', 'บุ๊ค',
];

/** Given names that are also ordinary words ("มาลี" jasmine, "อาทิตย์" sun/week, "วัฒนา" develop). */
export const AMBIGUOUS_NAMES = new Set([
  'มาลี', 'ดวงใจ', 'ขวัญใจ', 'สมบูรณ์', 'อาทิตย์', 'วาสนา', 'อำนาจ', 'อรุณ', 'มานะ', 'วิทยา', 'วัฒนา', 'สมใจ',
  'สมบัติ', 'สุภาพ', 'ลัดดา', 'ลำดวน', 'ปราณี', 'มีนา', 'กิตติ', 'ปิยะ', 'กมล', 'วิภา', 'วิไล', 'วิมล', 'จิตรา',
]);

/** Pieces Thai surnames are built from. A word ending (or starting) with one of these reads as a surname. */
export const SURNAME_SUFFIXES = [
  'วงศ์', 'วงษ์', 'สกุล', 'ศักดิ์', 'พันธ์', 'พันธุ์', 'รัตน์', 'สุข', 'ชัย', 'กุล', 'วัฒน์', 'เจริญ', 'ทอง',
  'ภักดี', 'พงษ์', 'พงศ์', 'สวัสดิ์', 'ประเสริฐ', 'แก้ว', 'เพชร', 'สิทธิ์', 'วิทย์', 'ไพบูลย์', 'อินทร์', 'จันทร์',
  'มงคล', 'รักษ์', 'ศิริ', 'เกษม', 'ธรรม', 'เดช', 'ฤทธิ์', 'ทรัพย์', 'โชติ', 'ไพศาล', 'ศิลป์', 'กิจ', 'กาญจน์',
  'ใจดี', 'มีสุข', 'บุญมา', 'พรหม', 'สมบูรณ์', 'นาค', 'เรือง', 'ศรี', 'ภูมิ', 'ยิ่ง',
];
export const SURNAME_PREFIXES = ['ศรี', 'บุญ', 'แก้ว', 'ทอง', 'จันทร์', 'สุข', 'เพชร', 'แสง', 'วงศ์', 'อินทร์', 'พรหม'];

/** Surname-ending shapes only: the stronger signal, used when the given name is unknown. */
export function endsLikeSurname(word: string): boolean {
  return word.length >= 5 && SURNAME_SUFFIXES.some((s) => s.length >= 3 && word.endsWith(s) && word.length > s.length);
}

export function looksLikeSurname(word: string): boolean {
  if (word.length < 4) return false;
  // A suffix of 4+ letters can be a whole surname ("ใจดี", "มีสุข"); shorter ones need more in front.
  return SURNAME_SUFFIXES.some((s) => word.endsWith(s) && (word.length > s.length || s.length >= 4)) ||
    SURNAME_PREFIXES.some((p) => word.startsWith(p) && word.length > p.length + 1);
}

/** Thai banks and their usual short names, for bank-account context. */
export const BANK_CONTEXT =
  /บัญชี|บช\.|ออมทรัพย์|กระแสรายวัน|ฝากประจำ|โอน(?:เงิน)?(?:เข้า)?|พร้อมเพย์|promptpay|ธนาคาร|กสิกร|ไทยพาณิชย์|กรุงไทย|กรุงศรี|ทีทีบี|ทหารไทย|ธนชาต|ออมสิน|ธ\.?ก\.?ส\.?|ยูโอบี|ซีไอเอ็มบี|เกียรตินาคิน|ทิสโก้|แลนด์\s?แอนด์\s?เฮ้าส์|\b(?:account|acct|a\/c|iban|bank|scb|kbank|ktb|bbl|bay|ttb|gsb|baac|uob|cimb|kkp|tisco)\b/i;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Alternation of all province names (Thai official + aliases), longest first. */
export const PROVINCE_TH_ALT = [...PROVINCES_TH, ...PROVINCE_ALIASES_TH]
  .sort((a, b) => b.length - a.length)
  .map(escape)
  .join('|');
export const PROVINCE_EN_ALT = [...PROVINCES_EN]
  .sort((a, b) => b.length - a.length)
  .map((p) => escape(p).replace(/ /g, '\\s?'))
  .join('|');
export const BKK_DISTRICT_ALT = [...BANGKOK_DISTRICTS].sort((a, b) => b.length - a.length).map(escape).join('|');
