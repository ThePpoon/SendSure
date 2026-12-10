// Fonts for the invisible text layer of redacted PDFs (entrypoints/offscreen/redact.ts).
// PDFs need TrueType; fontsource ships WOFF. WOFF 1.0 is TrueType tables, each zlib-compressed, so we
// unpack it into a plain .ttf here (no dependencies). Embedding these whole avoids fontkit's subsetter,
// which crashes on some Thai glyphs.
//   node scripts/make-pdf-fonts.mjs   (runs on npm install)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const nm = (p) => fileURLToPath(new URL(`../node_modules/${p}`, import.meta.url));
const out = fileURLToPath(new URL('../public/fonts/pdf/', import.meta.url));

function woffToTtf(woff) {
  if (woff.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not WOFF 1.0');
  const flavor = woff.readUInt32BE(4);
  const numTables = woff.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const at = 44 + i * 20;
    const tag = woff.toString('latin1', at, at + 4);
    const offset = woff.readUInt32BE(at + 4);
    const compLength = woff.readUInt32BE(at + 8);
    const origLength = woff.readUInt32BE(at + 12);
    const checksum = woff.readUInt32BE(at + 16);
    const raw = woff.subarray(offset, offset + compLength);
    const data = compLength < origLength ? inflateSync(raw) : Buffer.from(raw);
    if (data.length !== origLength) throw new Error(`table ${tag}: bad length`);
    tables.push({ tag, checksum, data });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const pow = 2 ** Math.floor(Math.log2(numTables));
  const header = Buffer.alloc(12 + numTables * 16);
  header.writeUInt32BE(flavor, 0);
  header.writeUInt16BE(numTables, 4);
  header.writeUInt16BE(pow * 16, 6);
  header.writeUInt16BE(Math.log2(pow), 8);
  header.writeUInt16BE(numTables * 16 - pow * 16, 10);
  const chunks = [header];
  let offset = header.length;
  tables.forEach((t, i) => {
    const rec = 12 + i * 16;
    header.write(t.tag, rec, 'latin1');
    header.writeUInt32BE(t.checksum, rec + 4);
    header.writeUInt32BE(offset, rec + 8);
    header.writeUInt32BE(t.data.length, rec + 12);
    const padded = Buffer.alloc((t.data.length + 3) & ~3);
    t.data.copy(padded);
    chunks.push(padded);
    offset += padded.length;
  });
  return Buffer.concat(chunks);
}

mkdirSync(out, { recursive: true });
writeFileSync(out + 'thai.ttf', woffToTtf(readFileSync(nm('@fontsource/anuphan/files/anuphan-thai-400-normal.woff'))));
writeFileSync(out + 'latin.ttf', woffToTtf(readFileSync(nm('@fontsource/inter-tight/files/inter-tight-latin-400-normal.woff'))));
console.log('[make-pdf-fonts] wrote public/fonts/pdf/{thai,latin}.ttf');
