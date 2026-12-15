import { getLang } from '../i18n';

/** Kinds of sensitive data ThaiGuard knows about. Also used as alias families, e.g. PERSON_1. */
export const ENTITY_TYPES = [
  'PERSON',
  'THAI_ID',
  'PHONE',
  'EMAIL',
  'ADDRESS',
  'BANK_ACCOUNT',
  'CARD',
  'ACCOUNT',
  'PASSPORT',
  'GOV_ID',
  'MEDICAL_ID',
  'PLATE',
  'SOCIAL',
  'DATE',
  'URL',
  'IP',
  'SECRET',
  'CUSTOM',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

/** Which detection layer produced a span. Order matters for merge priority. */
export type SpanSource = 'rule' | 'thai' | 'ml';

export interface Span {
  /** UTF-16 offsets into the ORIGINAL text, end exclusive. */
  start: number;
  end: number;
  type: EntityType;
  source: SpanSource;
  /** 0..1 confidence. Rules with a checksum use 1. */
  score: number;
  /** Detector id, e.g. "thai-id", "ml:private_person". Useful for debugging and eval. */
  detector: string;
  /** Organisation rules only: label shown to the user, placeholder family, and its policy. */
  label?: string;
  tag?: string;
  action?: Action;
}

/** Placeholder family of a span: the organisation's tag for its own rules, the type otherwise. */
export const familyOf = (s: Pick<Span, 'type' | 'tag'>): string => s.tag ?? s.type;

/** The original can never be sent: secrets, and organisation rules marked "block". */
export const isLocked = (s: Pick<Span, 'type' | 'action'>): boolean => s.type === 'SECRET' || s.action === 'block';

/** Label for the UI. */
export const labelOf = (s: Pick<Span, 'type' | 'label'>): string => s.label ?? typeLabel(s.type);

export type Action = 'redact' | 'block' | 'allow';

/** Thai labels for the UI. */
export const TYPE_LABEL_TH: Record<EntityType, string> = {
  PERSON: 'ชื่อบุคคล',
  THAI_ID: 'เลขบัตรประชาชน',
  PHONE: 'เบอร์โทรศัพท์',
  EMAIL: 'อีเมล',
  ADDRESS: 'ที่อยู่',
  BANK_ACCOUNT: 'เลขบัญชีธนาคาร',
  CARD: 'เลขบัตรเครดิต',
  ACCOUNT: 'เลขบัญชี/รหัสลูกค้า',
  PASSPORT: 'เลขหนังสือเดินทาง',
  GOV_ID: 'ใบขับขี่/เอกสารราชการ',
  MEDICAL_ID: 'เลขผู้ป่วย (HN/AN)',
  PLATE: 'ทะเบียนรถ',
  SOCIAL: 'ไลน์/โซเชียล',
  DATE: 'วันเกิด/วันที่ส่วนตัว',
  URL: 'ลิงก์',
  IP: 'IP address',
  SECRET: 'รหัสลับ/API key',
  CUSTOM: 'ข้อมูลขององค์กร',
};

/** Singular English names for the interface (the review window and popup use these when the language is English). */
const TYPE_LABEL_EN_ONE: Record<EntityType, string> = {
  PERSON: 'Name',
  THAI_ID: 'Thai ID number',
  PHONE: 'Phone number',
  EMAIL: 'Email',
  ADDRESS: 'Address',
  BANK_ACCOUNT: 'Bank account',
  CARD: 'Card number',
  ACCOUNT: 'Account number',
  PASSPORT: 'Passport number',
  GOV_ID: 'Government ID',
  MEDICAL_ID: 'Patient number (HN/AN)',
  PLATE: 'Licence plate',
  SOCIAL: 'LINE / social handle',
  DATE: 'Personal date',
  URL: 'Link',
  IP: 'IP address',
  SECRET: 'Secret / API key',
  CUSTOM: 'Organisation data',
};

/** The type's name in the interface language. */
export const typeLabel = (t: EntityType): string => (getLang() === 'en' ? TYPE_LABEL_EN_ONE[t] : TYPE_LABEL_TH[t]);

/** English names of the entity types, for the console and reports (the Thai ones are TYPE_LABEL_TH). */
export const TYPE_LABEL_EN: Partial<Record<EntityType, string>> = {
  PERSON: 'Names',
  THAI_ID: 'Thai ID numbers',
  PHONE: 'Phone numbers',
  EMAIL: 'Emails',
  ADDRESS: 'Addresses',
  BANK_ACCOUNT: 'Bank accounts',
  CARD: 'Card numbers',
  ACCOUNT: 'Account numbers',
  PASSPORT: 'Passports',
  GOV_ID: 'Government IDs',
  MEDICAL_ID: 'Medical IDs',
  PLATE: 'Licence plates',
  SOCIAL: 'Social handles',
  DATE: 'Dates',
  URL: 'Links',
  IP: 'IP addresses',
  SECRET: 'Secrets / API keys',
  CUSTOM: 'Organisation rules',
};
