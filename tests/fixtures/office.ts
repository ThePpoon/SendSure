/** Word and Excel files built in memory for tests (fabricated data only). */
import JSZip from 'jszip';

// Everything here is fabricated: the ID passes the checksum but belongs to no one; 555 numbers; example.com.
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const P = (...runs: string[]) => `<w:p><w:pPr><w:jc w:val="left"/></w:pPr>${runs.join('')}</w:p>`;
const R = (t: string, rpr = '') => `<w:r>${rpr}<w:t xml:space="preserve">${t}</w:t></w:r>`;

export async function makeDocx(extra: Record<string, string> = {}): Promise<Uint8Array> {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('word/styles.xml', '<w:styles ' + W + '><w:style w:styleId="Title"/></w:styles>');
  z.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>` +
      P(R('ใบส่งตัวผู้ป่วย')) +
      P(R('ชื่อผู้ป่วย นาย'), R('สมชาย', '<w:rPr><w:b/></w:rPr>'), R(' ใจดี')) +
      P(R('โทร 081-'), R('555-0142')) + // a phone number split across two runs
      `<w:p><w:del w:id="1" w:author="Somchai"><w:r><w:delText xml:space="preserve">เลขบัตร 1-1037-02071-81-1</w:delText></w:r></w:del></w:p>` + // deleted with tracked changes, still in the file
      `<w:tbl><w:tr><w:tc>${P(R('somchai.j@example.com &amp; co'))}</w:tc></w:tr></w:tbl>` +
      P(R('A'), '<w:r><w:tab/></w:r>', R('B')) +
      `</w:body></w:document>`,
  );
  z.file('word/header1.xml', `<w:hdr ${W}>${P(R('ผู้ป่วย โทร 089-555-0199'))}</w:hdr>`);
  z.file('docProps/core.xml', '<cp:coreProperties><dc:creator>Somchai Jaidee</dc:creator><cp:lastModifiedBy>Malee Rakrian</cp:lastModifiedBy><dc:title>Referral</dc:title></cp:coreProperties>');
  z.file('docProps/app.xml', '<Properties><Company>Example Hospital</Company><Pages>1</Pages></Properties>');
  for (const [p, c] of Object.entries(extra)) z.file(p, c);
  return z.generateAsync({ type: 'uint8array' });
}

export async function makeXlsx(): Promise<Uint8Array> {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types/>');
  z.file(
    'xl/workbook.xml',
    '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Patients" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/></sheets></workbook>',
  );
  z.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x" Target="worksheets/sheet2.xml"/></Relationships>');
  z.file(
    'xl/sharedStrings.xml',
    '<sst count="4" uniqueCount="5">' +
      '<si><t>Name</t></si>' +
      '<si><r><t>สมชาย</t></r><r><rPr><b/></rPr><t xml:space="preserve"> ใจดี</t></r><rPh sb="0" eb="1"><t>ซมชาย</t></rPh></si>' + // rich text + a phonetic guide
      '<si><t>081-555-0142</t></si>' +
      '<si><t>ลบแล้ว somchai.j@example.com</t></si>' + // no cell uses this any more
      '<si><t>Phone</t></si>' +
      '</sst>',
  );
  z.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>4</v></c><c r="C1" t="inlineStr"><is><t>ID</t></is></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2" s="3"><v>1103702071811</v></c></row>' +
      '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" t="inlineStr"><is><t>โทร 089-555-0199</t></is></c><c r="C3"><v>42</v></c></row>' +
      '</sheetData></worksheet>',
  );
  z.file('xl/worksheets/sheet2.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="str"><f>A1</f><v>note: 081-555-0142</v></c></row></sheetData></worksheet>');
  z.file('docProps/core.xml', '<cp:coreProperties><dc:creator>Somchai Jaidee</dc:creator></cp:coreProperties>');
  return z.generateAsync({ type: 'uint8array' });
}
