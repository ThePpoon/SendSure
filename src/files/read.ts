import { sendToBackground, type PdfTextResponse } from '../messaging/protocol';
import { toBase64, type PdfItem } from './pdf';
import { tr } from '../i18n';
import { MAX_OFFICE_BYTES, OfficeError, officeFormat, readOffice, type OfficeDoc, type OfficeFormat, type OfficeWarning } from './office';

/**
 * Reads the text of an attachment so it can be checked before the site gets the file.
 * Text-like files are read here; PDFs go to the offscreen document (pdf.js). Everything else, and
 * anything we fail to read, is reported as unread: the user is told it was not checked.
 */
export type FileText =
  | { name: string; kind: 'text'; text: string }
  | {
      name: string;
      kind: 'pdf';
      text: string;
      pages: number;
      pageStarts: number[];
      /** Open in the offscreen document for page previews (close with PDF_CLOSE). */
      docId: string;
      sizes: Array<[number, number]>;
      items: PdfItem[];
    }
  | {
      name: string;
      kind: 'office';
      format: OfficeFormat;
      text: string;
      /** Where each position in the text is ("Sheet1!B3", "paragraph 4"), and what could not be checked. */
      doc: OfficeDoc;
      warnings: OfficeWarning[];
    }
  | { name: string; kind: 'unread'; reason: 'type' | 'size' | 'password' | 'scanned' | 'error' };

const TEXTLIKE = /\.(txt|csv|tsv|md|json|log|xml|html?|ya?ml|ini|conf|sql)$/i;
const MAX_TEXT_BYTES = 5_000_000;
const MAX_PDF_BYTES = 25_000_000;
const PDF_TIMEOUT_MS = 30_000;

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isTextLike = (f: File) => f.type.startsWith('text/') || f.type === 'application/json' || TEXTLIKE.test(f.name);

/** Worth holding the file back for: we can actually read it. */
export const isReadable = (f: File) =>
  isPdf(f) ? f.size <= MAX_PDF_BYTES : officeFormat(f) ? f.size <= MAX_OFFICE_BYTES : isTextLike(f) && f.size <= MAX_TEXT_BYTES;

export async function readFileText(f: File): Promise<FileText> {
  const name = f.name;
  if (isPdf(f)) {
    if (f.size > MAX_PDF_BYTES) return { name, kind: 'unread', reason: 'size' };
    try {
      const data = toBase64(new Uint8Array(await f.arrayBuffer()));
      const r = await Promise.race([
        sendToBackground<PdfTextResponse>({ type: 'PDF_TEXT', data }),
        new Promise<null>((res) => setTimeout(() => res(null), PDF_TIMEOUT_MS)),
      ]);
      if (!r) return { name, kind: 'unread', reason: 'error' };
      if (!r.ok) return { name, kind: 'unread', reason: r.reason === 'password' ? 'password' : 'error' };
      if (r.scanned) {
        void sendToBackground({ type: 'PDF_CLOSE', docId: r.docId }).catch(() => {});
        return { name, kind: 'unread', reason: 'scanned' };
      }
      return { name, kind: 'pdf', text: r.text, pages: r.pages, pageStarts: r.pageStarts, docId: r.docId, sizes: r.sizes, items: r.items };
    } catch {
      return { name, kind: 'unread', reason: 'error' };
    }
  }
  const office = officeFormat(f);
  if (office) {
    if (f.size > MAX_OFFICE_BYTES) return { name, kind: 'unread', reason: 'size' };
    try {
      const doc = await readOffice(await f.arrayBuffer(), office);
      return { name, kind: 'office', format: office, text: doc.text, doc, warnings: doc.warnings };
    } catch (e) {
      const why = e instanceof OfficeError ? e.reason : 'corrupt';
      return { name, kind: 'unread', reason: why === 'password' ? 'password' : why === 'size' ? 'size' : 'error' };
    }
  }
  if (!isTextLike(f)) return { name, kind: 'unread', reason: 'type' };
  if (f.size > MAX_TEXT_BYTES) return { name, kind: 'unread', reason: 'size' };
  try {
    return { name, kind: 'text', text: await f.text() };
  } catch {
    return { name, kind: 'unread', reason: 'error' };
  }
}

/** Why a file could not be checked, in the interface language. */
export function unreadReason(reason: Extract<FileText, { kind: 'unread' }>['reason']): string {
  switch (reason) {
    case 'type':
      return tr('ยังตรวจไฟล์ชนิดนี้ไม่ได้ (เช่น รูปภาพ, .doc หรือ .xls รุ่นเก่า)', 'This type of file cannot be checked yet (for example images, or old .doc / .xls files)');
    case 'size':
      return tr('ไฟล์ใหญ่เกินกว่าจะตรวจในเครื่อง', 'The file is too large to check on this device');
    case 'password':
      return tr('ไฟล์มีรหัสผ่าน อ่านข้อความไม่ได้', 'The file is password-protected, so its text cannot be read');
    case 'scanned':
      return tr('PDF เป็นภาพสแกน ยังไม่มีข้อความให้ตรวจ (ต้องใช้ OCR)', 'The PDF is a scanned image with no text to check (it needs OCR)');
    case 'error':
      return tr('อ่านไฟล์ไม่สำเร็จ', 'The file could not be read');
  }
}
