# On-device OCR for pictures and scanned PDFs

Turned **off** by default (popup: "อ่านข้อความในรูปภาพ (OCR)" / "Read text in pictures (OCR)"). When it is on, attached pictures
(PNG, JPG, WebP, BMP, up to 15 MB) and scanned PDFs (PDFs with no text, up to 30 pages) are read on the device, the text is checked like
any other text, and "Hide N and attach" gives a copy with a black box burned over each finding. Nothing is sent anywhere.

## The choice: tesseract.js 7 with the Thai and English models

| | Size in the package | Notes |
|---|---|---|
| OCR worker (`tesseract.js` `worker.min.js`) | 0.11 MB | |
| WebAssembly core, LSTM only, SIMD (`tesseract-core-simd-lstm.wasm.js`) | 3.9 MB | the wasm is embedded; one build only |
| Thai model `tha.traineddata.gz` (best quality, integer weights) | 0.9 MB | |
| English model `eng.traineddata.gz` (best quality, integer weights) | 3.0 MB | needed: see below |
| **Total** | **7.9 MB** (package 49.7 MB → 57.6 MB) | measured from `npm run build` |

Everything ships inside the extension (`public/ocr`, copied by `scripts/copy-ocr.mjs`): no CDN, no new host permission, nothing to download.
"Loaded only when turned on" means: the engine is not started until the first picture is checked while the setting is on, and is released
after 2 idle minutes.

### What was evaluated

Three generated pages of **fabricated** data (a patient referral: name with title, Thai ID with a valid check digit, 555 phone, example.com
email, a Thai address, free text), rendered with Thai fonts and checked by SendSure's own detectors, not by eye:

| Page | Thai only, fast model | Thai only, best model | **Thai + English, best** |
|---|---|---|---|
| clean, 28 px | ID ✓ phone ✓ email ✗ name ✗ address ✗ | ID ✓ phone ✓ email ✗ name ✓ address ✓ | **all five ✓** |
| small, 16 px | same as above | same as above | **all five ✓** |
| blurred, rotated 1.3°, grey background | same | same | **all five ✓** |

- Thai-only models turn Latin letters into Thai glyphs (`somchai.j@example.com` → `รอทท๐ล์.]@อ%ลทา๒1!ธ6.๐๐ทา`), so the email is lost: the English model is needed.
  The "fast" Thai model also misses names and addresses. Best quality + integer weights is 0.9 MB, no bigger than the fast one.
- Speed (8-core laptop, in the extension's offscreen page): the first picture takes about 1.9 s (it loads the engine and the models), then **0.4–0.8 s** per page-sized picture.
  The whole scanned-PDF e2e test (two attachments, rendering at 200 dpi, reading, burning, verifying and reading the result back) runs in about 16 s.
- A first version enlarged every small picture before reading it; that made a blurred scan go from fully read to 4 characters. Pictures are now only shrunk (above 3200 px)
  or, when really small (under 800 px), enlarged. (The blurred page is in the evaluation above, not in the e2e tests, which use the clean page.)

Not evaluated: PaddleOCR (PP-OCRv5 mobile detector + Thai recogniser through ONNX Runtime, which the extension already ships). It is likely better on photographs and
curved or tilted text, at roughly 12 MB, and needs its own text-detection and decoding code. Worth revisiting if people report photos that tesseract cannot read.

## What it does not read

Handwriting, photographs of text at a strong angle or in poor light, stylised fonts, text smaller than about 12 px, and tables with no clear lines may come out
wrong. The review window says "OCR can misread: check the picture", and a picture with no text found passes with a note saying so. OCR is a second
chance to catch data in pictures, not a guarantee.

## How a finding becomes a box (`src/ocr/layout.ts`)

For Thai the engine returns one token per glyph or combining mark (ใ, บ, ส, ่ ...), with spaces only where the page has them. So the page text is taken
from the engine's own line text and every token is aligned to it character by character; a finding at [start, end) in the text gives the union of the
tokens in range, per line, padded by a quarter line height sideways and a fifth above and below (tone marks, lower vowels). A finding that starts inside
a token covers the whole token: safe over snug.

## Safety checks

- The copy is made by redrawing the picture (or the PDF page) from its pixels: the covered pixels are gone, not hidden under a layer, and the metadata of the
  original (location, camera, time, PDF properties) is not carried over.
- The copy is read by OCR again; if any chosen value is still legible, nothing is attached and the user is told.
- Pages of a scanned PDF with no findings are copied unchanged.

## Tests

`tests/unit/ocrLayout.test.ts` (real engine output recorded in `tests/fixtures/ocr-sample.json`), and e2e tests: OCR off (picture passes, with a note), a picture with findings
(boxes, untick, the PNG read back), a picture with no text, and a two-page scanned PDF (per-page boxes, the PDF read back).
