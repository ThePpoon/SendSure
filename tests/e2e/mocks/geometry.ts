/**
 * Browser bundle for pdf-geometry.spec.ts: the same code that places the black boxes in the preview and
 * in the redacted copy (readPdf → rectsFor with canvas measurement → padBox).
 */
import { canvasMeasure, readPdf, rectsFor, type PdfDocLike } from '../../../src/files/pdf';
import { padBox } from '../../../src/files/redactPlan';

/** Finds `value` in `text`, ignoring spaces and Thai tone marks (Chrome-made PDFs sometimes drop them). */
function locate(text: string, value: string): [number, number] | null {
  const skip = /[\s\u0E48-\u0E4B]/;
  const keep: number[] = [];
  let hay = '';
  for (let i = 0; i < text.length; i++) if (!skip.test(text[i]!)) (hay += text[i], keep.push(i));
  const needle = [...value].filter((c) => !skip.test(c)).join('');
  const at = hay.indexOf(needle);
  if (at < 0) return null;
  return [keep[at]!, keep[at + needle.length - 1]! + 1];
}

export async function boxesFor(doc: PdfDocLike, values: string[]) {
  const r = await readPdf(doc);
  const measure = canvasMeasure();
  return values.map((v) => {
    const range = locate(r.text, v);
    if (!range) return { found: false, boxes: [] };
    return { found: true, boxes: rectsFor(r.items, range[0], range[1], r.text, measure).map((b) => ({ p: b.p, ...padBox(b) })) };
  });
}
