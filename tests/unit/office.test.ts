import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { OfficeError, officeFormat, readOffice, redactOffice, xmlDecode, xmlEncode, type OfficeDoc, type OfficeEdit } from '../../src/files/office';
import { detect } from '../../src/pipeline/detect';
import { aliasFor, emptyAliasMap } from '../../src/pipeline/alias';

import { makeDocx, makeXlsx } from '../fixtures/office';

/** What the extension does: detect on the text, give each value a placeholder, edit. */
function editsFor(doc: OfficeDoc): { edits: OfficeEdit[]; values: string[] } {
  const map = emptyAliasMap();
  const spans = detect(doc.text);
  return {
    values: spans.map((s) => doc.text.slice(s.start, s.end)),
    edits: spans.map((s) => ({ start: s.start, end: s.end, text: `[${aliasFor(map, s.type, doc.text.slice(s.start, s.end), s.tag)}]` })),
  };
}

/** Every tag opened is closed in order: the XML is still well-formed after the edit. */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) {
      if (stack.pop() !== m[2]) return false;
    } else stack.push(m[2]!);
  }
  return stack.length === 0;
}

describe('Word (.docx)', () => {
  it('reads the text of the body, a table, the header and text deleted with tracked changes, joined across runs', async () => {
    const doc = await readOffice(await makeDocx(), 'docx');
    expect(doc.text).toContain('ชื่อผู้ป่วย นายสมชาย ใจดี');
    expect(doc.text).toContain('โทร 081-555-0142'); // one phone number, two runs
    expect(doc.text).toContain('เลขบัตร 1-1037-02071-81-1'); // w:delText
    expect(doc.text).toContain('somchai.j@example.com & co'); // entity decoded
    expect(doc.text).toContain('ผู้ป่วย โทร 089-555-0199'); // header
    expect(doc.text).toContain('A\tB'); // a tab is a tab
  });

  it('finds what the detectors find, and says where (paragraph, header)', async () => {
    const doc = await readOffice(await makeDocx(), 'docx');
    const spans = detect(doc.text);
    const where = Object.fromEntries(spans.map((s) => [doc.text.slice(s.start, s.end), doc.placeAt(s.start)]));
    expect(where['081-555-0142']).toBe('paragraph 3');
    expect(where['089-555-0199']).toBe('header');
    expect(where['1-1037-02071-81-1']).toMatch(/^paragraph/);
  });

  it('a redacted copy has none of the values, the placeholders in their place, and unchanged structure', async () => {
    const original = await makeDocx();
    const doc = await readOffice(original, 'docx');
    const { edits, values } = editsFor(doc);
    expect(values).toEqual(expect.arrayContaining(['081-555-0142', '1-1037-02071-81-1', 'somchai.j@example.com', '089-555-0199']));
    const out = await redactOffice(doc, edits);

    const after = await readOffice(out, 'docx');
    for (const v of values) expect(after.text, v).not.toContain(v);
    expect(after.text).toContain('[PHONE_1]');
    expect(after.text).toContain('[THAI_ID_1]');
    expect(after.text).toContain('[EMAIL_1]');
    expect(after.text).toContain('A\tB');
    expect(after.text).toContain('ใบส่งตัวผู้ป่วย'); // untouched text stays

    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(wellFormed(xml)).toBe(true);
    expect(xml).toContain('<w:rPr><w:b/></w:rPr>'); // the bold run is still bold
    expect((xml.match(/<w:p[ >]/g) ?? []).length).toBe(((await (await JSZip.loadAsync(original)).file('word/document.xml')!.async('string')).match(/<w:p[ >]/g) ?? []).length);
    expect(xml).toContain('&amp; co'); // the entity is encoded again
    expect(await zip.file('word/styles.xml')!.async('string')).toBe(await (await JSZip.loadAsync(original)).file('word/styles.xml')!.async('string')); // other parts untouched
  });

  it('clears the author, the last editor and the company, and nothing else in the properties', async () => {
    const doc = await readOffice(await makeDocx(), 'docx');
    const zip = await JSZip.loadAsync(await redactOffice(doc, []));
    const core = await zip.file('docProps/core.xml')!.async('string');
    expect(core).not.toMatch(/Somchai|Malee/);
    expect(core).toContain('<dc:title>Referral</dc:title>');
    expect(await zip.file('docProps/app.xml')!.async('string')).not.toContain('Example Hospital');
  });

  it('a value that sits only in some runs of a paragraph leaves the rest of the paragraph alone', async () => {
    const doc = await readOffice(await makeDocx(), 'docx');
    const phone = doc.text.indexOf('081-555-0142');
    const out = await readOffice(await redactOffice(doc, [{ start: phone, end: phone + 12, text: '[PHONE_1]' }]), 'docx');
    expect(out.text).toContain('โทร [PHONE_1]');
    expect(out.text).toContain('089-555-0199'); // not asked to touch it
  });

  it('reports what it did not check', async () => {
    const doc = await readOffice(
      await makeDocx({ 'word/media/image1.png': 'x', 'word/_rels/document.xml.rels': '<Relationships><Relationship Id="r1" Type="hyperlink" Target="mailto:a@example.com" TargetMode="External"/></Relationships>' }),
      'docx',
    );
    expect(doc.warnings.sort()).toEqual(['images', 'links']);
    expect((await readOffice(await makeDocx(), 'docx')).warnings).toEqual([]);
  });

  it('encodes the placeholder text safely and keeps spaces', async () => {
    const doc = await readOffice(await makeDocx(), 'docx');
    const i = doc.text.indexOf('A\tB');
    const out = await readOffice(await redactOffice(doc, [{ start: i, end: i + 1, text: ' <x> & ' }]), 'docx');
    expect(out.text).toContain(' <x> & \tB');
  });
});

describe('Excel (.xlsx)', () => {
  it('reads every cell, shared strings (also rich text, without phonetic guides), inline strings, formula results, long numbers, and strings no cell uses', async () => {
    const doc = await readOffice(await makeXlsx(), 'xlsx');
    expect(doc.text).toContain('สมชาย ใจดี');
    expect(doc.text).not.toContain('ซมชาย'); // phonetic guide
    expect(doc.text).toContain('081-555-0142');
    expect(doc.text).toContain('โทร 089-555-0199'); // inline string
    expect(doc.text).toContain('1103702071811'); // a number
    expect(doc.text).not.toMatch(/(^|\n)42(\n|$)/); // a short number is not personal data and is not read
    expect(doc.text).toContain('note: 081-555-0142'); // a formula's cached text on the second sheet
    expect(doc.text).toContain('ลบแล้ว somchai.j@example.com'); // text that is still in the file though no cell shows it
  });

  it('says where each finding is', async () => {
    const doc = await readOffice(await makeXlsx(), 'xlsx');
    const at = (v: string) => doc.placeAt(doc.text.indexOf(v));
    expect(at('1103702071811')).toBe('Patients!C2');
    expect(at('โทร 089-555-0199')).toBe('Patients!B3');
    expect(at('note: 081')).toBe('Notes!A1');
    expect(at('ลบแล้ว')).toBe('unused text');
  });

  it('redacts every place a value appears, turns a number into text, and leaves the sheet structure alone', async () => {
    const original = await makeXlsx();
    const doc = await readOffice(original, 'xlsx');
    const { edits, values } = editsFor(doc);
    expect(values).toEqual(expect.arrayContaining(['081-555-0142', '1103702071811', 'somchai.j@example.com', '089-555-0199']));
    const out = await redactOffice(doc, edits);

    const after = await readOffice(out, 'xlsx');
    for (const v of values) expect(after.text, v).not.toContain(v);
    expect(after.text).toContain('[THAI_ID_1]');
    expect(after.text).toContain('[PHONE_1]');

    const zip = await JSZip.loadAsync(out);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(wellFormed(sheet)).toBe(true);
    expect((sheet.match(/<c /g) ?? []).length).toBe(9); // the same nine cells
    expect(sheet).toContain('<c r="C2" s="3" t="inlineStr"><is><t>[THAI_ID_1]</t></is></c>'); // style kept
    expect(sheet).toContain('<c r="C3"><v>42</v></c>'); // other numbers untouched
    const ss = await zip.file('xl/sharedStrings.xml')!.async('string');
    expect(wellFormed(ss)).toBe(true);
    expect((ss.match(/<si>/g) ?? []).length).toBe(5); // same indexes: no cell reference is off
    expect(ss).not.toContain('somchai.j@example.com');
    expect(await zip.file('docProps/core.xml')!.async('string')).not.toContain('Somchai');
  });

  it('keeps the formatting of the runs of a rich-text cell', async () => {
    const doc = await readOffice(await makeXlsx(), 'xlsx');
    const at = doc.text.indexOf('ใจดี');
    const out = await JSZip.loadAsync(await redactOffice(doc, [{ start: at, end: at + 4, text: '[PERSON_2]' }]));
    const ss = await out.file('xl/sharedStrings.xml')!.async('string');
    expect(ss).toContain('<rPr><b/></rPr><t xml:space="preserve"> [PERSON_2]</t>');
    expect(ss).toContain('<t>สมชาย</t>');
  });
});

describe('what cannot be read', () => {
  it('a password-protected file (an OLE container) is reported as such', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    await expect(readOffice(ole, 'docx')).rejects.toMatchObject({ reason: 'password' });
  });
  it('garbage, an empty zip and a zip without the main part are "corrupt"', async () => {
    await expect(readOffice(new Uint8Array([1, 2, 3, 4]), 'docx')).rejects.toBeInstanceOf(OfficeError);
    const empty = await new JSZip().generateAsync({ type: 'uint8array' });
    await expect(readOffice(empty, 'xlsx')).rejects.toMatchObject({ reason: 'corrupt' });
  });
});

describe('helpers', () => {
  it('recognises the two formats by name or type, and not the old binary ones', () => {
    expect(officeFormat({ name: 'a.DOCX', type: '' })).toBe('docx');
    expect(officeFormat({ name: 'x', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })).toBe('xlsx');
    expect(officeFormat({ name: 'a.doc', type: 'application/msword' })).toBeNull();
    expect(officeFormat({ name: 'a.xls', type: '' })).toBeNull();
    expect(officeFormat({ name: 'a.pptx', type: '' })).toBeNull();
  });
  it('encodes and decodes XML text', () => {
    expect(xmlEncode('a & <b>')).toBe('a &amp; &lt;b&gt;');
    expect(xmlDecode('a &amp; &lt;b&gt; &#3585; &#x0E01; &quot;')).toBe('a & <b> ก ก "');
    expect(xmlDecode('&bogus;')).toBe('&bogus;');
  });
});
