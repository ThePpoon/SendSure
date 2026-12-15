# SendSure — AI Privacy Shield (ไทย + อังกฤษ)

> ชื่อผลิตภัณฑ์: **SendSure** (เดิมชื่อชั่วคราว ThaiGuard — ชื่อในโค้ด/โฟลเดอร์/storage key ยังเป็น `thaiguard` เพื่อไม่ให้ค่าที่ผู้ใช้บันทึกไว้หาย) · โลโก้: `assets/brand/` สร้าง SVG ใหม่ด้วย `node scripts/trace-logo.mjs` และไอคอนด้วย `node scripts/make-icons.mjs`

Chrome extension (MV3) ที่ปิดบังข้อมูลส่วนตัวก่อนส่งเข้า ChatGPT / Claude / Gemini และก่อนโพสต์บน **Facebook / Instagram / Messenger** — **ตรวจในเครื่องทั้งหมด ไม่มี server**

**สองโหมด** (`SiteAdapter.kind` ใน `src/sites/sites.ts`):
| | แชท AI (ChatGPT, Claude, Gemini) | โซเชียล (Facebook, Instagram, Messenger บนเว็บ) |
|---|---|---|
| คนอ่าน | AI ที่ตอบกลับ | คน |
| จับอะไร | ข้อมูลส่วนตัวทุกประเภท + โมเดล AI (เลือกเปิด) | เฉพาะข้อมูลร้ายแรง: เลขบัตร เบอร์ อีเมล ที่อยู่ บัญชี บัตรเครดิต พาสปอร์ต HN รหัสลับ กฎองค์กร — **ไม่ถามชื่อ แท็ก ลิงก์** ที่เป็นเรื่องปกติของโพสต์ · ใช้กฎในเครื่องอย่างเดียว (ทันที) |
| แทนด้วย | รหัส `[PHONE_1]` ชี้ดูค่าจริงได้ | ปิดบางส่วน `xxx-xxx-5678`, `s***@example.com`, `(ที่อยู่ถูกซ่อน)` (`src/pipeline/mask.ts`) |
| ช่องที่ตรวจ | ช่องพิมพ์หลัก + กล่องแก้ไขข้อความ | ทุกช่อง (โพสต์ คอมเมนต์ แชท) ผ่าน Enter หรือปุ่ม Post/Send/Comment/โพสต์/ส่ง ที่อยู่ข้างช่อง (ไม่พึ่งชื่อ class ที่ Facebook สุ่มเปลี่ยน) |

ทดสอบกับ **Lexical ตัวจริง** (editor ของ Facebook/IG) บนหน้าจำลอง — ยังไม่ได้ทดสอบบน facebook.com / instagram.com จริง: กด "ทดสอบ" ใน popup บนเว็บจริงก่อนเดโม · แอป FB/IG บนมือถือใช้ไม่ได้ (Chrome มือถือไม่รองรับ extension)

- พิมพ์ → **ไม่แก้อะไรเอง** แค่ขีดเส้นใต้ข้อมูลส่วนตัว + ป้ายขวาบน "พบข้อมูลส่วนตัว N รายการ · จะถามก่อนส่ง"
- วางข้อความที่มีข้อมูลส่วนตัว → **ถามทันทีก่อนเข้าเว็บ** ("แทนที่ N รายการแล้ววาง" / "ไม่วาง") ค่าจริงจึงไม่เข้าหน้าเว็บโดยไม่ได้ตั้งใจ · ตอบแล้วตอนส่งไม่ถามซ้ำ
- กด Enter / ปุ่มส่ง → **ถามครั้งเดียว**: เลือกทั้งหมด หรือเลือกเป็นรายการ → "ยืนยัน แทนที่ N รายการและส่ง" (Enter ในหน้ารีวิว = ยืนยัน) → AI ได้แค่ `[THAI_ID_1]`, `[PERSON_1]` …
- รายการที่เลือก**ไม่แทนที่** จะส่งตามจริง และ**ไม่ถามซ้ำ**ในแชทนั้น — ดู/ลบทีละรายการได้ที่ popup ("ส่งตามจริงโดยไม่ถามซ้ำ")
- คำตอบของ AI → รหัสอย่าง `[PERSON_1]` **คงอยู่ในหน้าเว็บ** ชี้ที่รหัสเพื่อดูค่าจริงในกล่องของ SendSure (+ปุ่มคัดลอก) — ค่าจริงไม่ถูกเขียนลงหน้าเว็บ
- หลังส่ง SendSure อ่านข้อความที่เว็บแสดง ถ้ายังเห็นค่าที่ควรถูกแทนที่ → เตือนทันที
- ไฟล์แนบ (**PDF** และไฟล์ข้อความ txt/csv/md/json…): **กักไว้ก่อนเว็บได้รับ** (ChatGPT อัปโหลดทันทีที่แนบ ไม่ใช่ตอนส่ง) — อ่านในเครื่อง (PDF ด้วย pdf.js ในหน้า offscreen ของ extension) ถ้าพบข้อมูลส่วนตัวจะถาม พร้อม**ตัวอย่าง**: ทุกค่าที่พบ (ค่าเดียวกันรวมเป็นรายการเดียว) พร้อมหน้า PDF และข้อความรอบๆ ติ๊กออกได้ถ้าจับผิด และดูข้อความที่จะวางให้ AI ได้ก่อนยืนยัน · **PDF แสดงหน้าจริง** (วาดด้วย pdf.js ในหน้า offscreen ลง canvas ในกล่องของ SendSure) มีแถบดำพร้อมรหัสทับทุกจุดที่จะแทน กรอบเส้นประตรงจุดที่ส่งตามจริง กดรายการแล้วหน้าเลื่อนไปจุดนั้น → **ปิด N รายการแล้วแนบไฟล์** (ปุ่มหลัก) / ไม่แนบไฟล์ / แนบตามเดิม / วางเป็นข้อความแทน
  - **ปิดข้อมูลแล้วแนบ = ไฟล์ชนิดเดิม** (PDF → PDF, csv → csv) ชื่อ `*-redacted.*` · PDF: หน้าที่มีข้อมูลถูก**วาดใหม่เป็นภาพ 200 DPI ที่เผาแถบดำ + รหัสลงไป** (ค่าจริงหายจากไฟล์จริง ไม่ใช่แค่วาดแถบทับข้อความที่ยังดึงออกมาได้) + **ชั้นข้อความล่องหน**ที่แทนค่าแล้ว ให้ AI อ่านส่วนอื่นได้ · หน้าที่ไม่มีข้อมูลคัดลอกเดิม (คมเหมือนเดิม) · ล้าง metadata · ค่าเดียวกันที่ซ้ำที่อื่นในไฟล์ถูกปิดด้วย · **ตรวจซ้ำ**: อ่านไฟล์ใหม่อีกรอบ ถ้ายังพบค่าจริงจะไม่แนบ
  - **แถบดำขยายตามหมึกจริง** (`src/files/snap.ts`): ไฟล์จาก Canva/โปรแกรมออกแบบมักคืนข้อความที่มีช่องว่างแทรกกลางคำ ตัวตรวจจึงเห็นแค่ครึ่งชื่อ — หลังวาดหน้าเป็นภาพ ถ้าขอบแถบตัดกลางคำ แถบจะขยายจนถึงช่องว่างจริงระหว่างคำ (ใช้กับทั้งตัวอย่างและไฟล์ที่ส่ง) · E2E จำลองนามสกุลที่ถูกแยกเป็นสองส่วน: ไม่ขยาย = ปิดได้ 24%, ขยาย = >90%
  - **+ ปิดเพิ่มเอง**: ลากกรอบบนหน้า PDF ตรงไหนก็ได้ ข้อความใต้กรอบถูกลบจากไฟล์ด้วย (เป็น `[REDACTED]` ในชั้นข้อความ) กด × เพื่อเอาออก
  - วัดความแม่นของตำแหน่งแถบ: `tests/e2e/pdf-geometry.spec.ts` (Tahoma, Angsana, Cordia, Browallia, Leelawadee, Anuphan · ระยะห่างตัวอักษร · จัดชิดขอบ · ทั้งบรรทัดเป็นกลุ่มเดียว) คลุมครบ 100% ทุกค่า
  - ทำในหน้า offscreen ด้วย pdf.js + pdf-lib · ฟอนต์ชั้นข้อความ: Anuphan/Inter Tight แปลงเป็น TTF ตอน `npm install` (`scripts/make-pdf-fonts.mjs`) · ไฟล์ที่สะอาดผ่านไปเอง · รูปภาพ, Word/Excel, PDF สแกน, PDF มีรหัสผ่าน: แจ้งว่ายังไม่ได้ตรวจ · ใช้ได้ทั้งปุ่มแนบ ลากวาง และวางไฟล์
- ถ้าอยากให้แทนที่ทันทีตอนวางโดยไม่ถาม: popup → "แทนที่ทันทีเมื่อวาง (ไม่ถาม)"
- คำตอบของ AI → แสดงค่าจริงกลับบนจอเราเท่านั้น (แก้เฉพาะข้อความที่แสดง ไม่แตะช่องพิมพ์)
- API key / private key → **บล็อก** ส่งต้นฉบับไม่ได้

## ทำไมต่างจาก LogosGuard (ดู `eval/report.md`)

**ชุดทั่วไป** (`eval/report.md`, 300 ตัวอย่าง, 468 PII)

| โหมด | Recall ไม่รั่ว | Precision | Negatives สะอาด | Latency p50 |
|---|---|---|---|---|
| ML อย่างเดียว (= แนวทาง LogosGuard) | 79.5% (เลขบัตร ปชช. 58%) | 89.9% | 70.8% | 562 ms (CPU) |
| กฎไทย L1+L2 (ไม่ต้องโหลดโมเดล) | 99.8% | 100% | 100% | **0.09 ms** |
| **SendSure hybrid** | **100%** | **100%** | 100% | 562 ms (CPU) |

**ชุดภาษาไทยเชิงลึก** (`eval/report-thai-depth.md`, 280 ตัวอย่าง, 230 PII, 9 แบบ hard negative)

| โหมด | Recall ไม่รั่ว | Precision | ที่ ML อย่างเดียวพลาดหนัก |
|---|---|---|---|
| ML อย่างเดียว | **59.1%** | 94.5% | เบอร์สะกดเป็นคำ 10% · พร้อมเพย์ e-Wallet 0% · ทะเบียน+จังหวัด 20% · ที่อยู่ไทยภาษาอังกฤษ 20% · ชื่อติดคำ 0% |
| กฎไทย L1+L2 | 99.6% | 100% | |
| **SendSure hybrid** | **99.6%** | **98.7%** | |

**ประโยคใหม่ที่ไม่เคยใช้จูน** (เขียนแล้วรันครั้งเดียว ไม่แก้กฎตาม): ชุดแรก 77.8% (14/18) · ชุดที่สองหลังแก้ทั่วไป 91.7% (11/12) · **false positive 0 ทั้งสองชุด**
ตัวเลขนี้เชื่อได้กว่าชุด template — ชุด template จูนกฎตามได้ จึงสูงเกินจริง

> ⚠️ ข้อมูลสังเคราะห์จาก template ของเราเอง — ใช้เป็น regression test และทิศทาง ไม่ใช่ความแม่นยำโลกจริง
> เลขคำสั่งซื้อ/รหัสสินค้า/ใบแจ้งหนี้ที่ ML เคยเรียกว่าเลขบัญชี ตอนนี้ตัดทิ้งเมื่อมีคำบอกบริบท (SKU, INV, ใบแจ้งหนี้, order…)

**ถามพร่ำเพรื่อไหม** (`npm run eval:everyday` → `eval/report-everyday*.md`): ข้อความทั่วไปที่คนพิมพ์ถาม AI จริง (งาน เที่ยว การเงิน สุขภาพ กฎหมาย โค้ด) **ไม่มีข้อมูลส่วนตัวเลย** แต่มีตัวเลข/สถานที่/รหัสที่หน้าตาคล้าย — ทุกครั้งที่ถามคือการรบกวนผู้ใช้เปล่าๆ

| โหมด | ชุดแรก 172 ข้อความ, ก่อนแก้ | ชุดแรก หลังแก้ (จูนตามชุดนี้) | **ชุดใหม่ 50 ข้อความ, รันครั้งเดียว** |
|---|---|---|---|
| ML อย่างเดียว (= แนวทาง LogosGuard) | ถามผิด 9.3% | 9.3% | **8.0%** (4/50) |
| กฎไทย L1+L2 | 2.3% | 0% | **0%** |
| **SendSure hybrid** | 5.2% (9/172) | 0% | **0%** (0/50) |

สิ่งที่แก้ (เป็นกฎเชิงโครงสร้าง ไม่ผูกกับประโยคใด): IP loopback/ช่วง network (`127.0.0.1`, `10.0.0.0/8`) และ URL `localhost` · "จังหวัด X มีอำเภออะไร" (คำถาม ไม่ใช่ที่อยู่) · ML: เลขในโจทย์เลข (`123 x 456`), รหัสสินค้า/ใบแจ้งหนี้, ห้อง/ชั้น/อาคารอย่างเดียว, "ชื่อ" ที่มีตัวเลข, เบอร์ที่สั้นกว่า 7 หลัก
ชุดใหม่มีแค่ 50 ข้อความ — 0/50 แปลว่าอัตราถามผิดจริงน่าจะต่ำกว่า ~6% (rule of three) ไม่ได้แปลว่าเป็นศูนย์

## ความปลอดภัย (ตรวจ + แก้ 2026-12-10)

ขอบเขต: กันข้อมูล**ที่ถูกส่งออกไป**ยังเซิร์ฟเวอร์ AI · สิ่งที่พิมพ์ลงช่องของเว็บ เว็บนั้นอ่านได้เสมอ (ทุก extension แนวนี้)

| ช่องโหว่ | สถานะ | วิธีแก้ / เทสต์ |
|---|---|---|
| H1 ไม่รู้ว่าเว็บส่งข้อความที่แทนที่แล้วจริงไหม | แก้: ตรวจหลังส่ง | อ่านข้อความผู้ใช้ที่เว็บแสดง ถ้ามีค่าจริง → เตือน · E2E "editor ignored the rewrite" · **ยังควรเปิด Network tab ยืนยันบน ChatGPT จริง 1 ครั้ง** |
| H2 ส่งผ่านช่องอื่น (แก้ไขข้อความ ฯลฯ) ไม่ถูกตรวจ | แก้ | ดัก Enter ในทุกช่องพิมพ์ + ปุ่ม Send/Save ข้างช่องนั้น · ไฟล์แนบ: กักไว้ก่อนเว็บได้รับ แล้วถาม (PDF + ไฟล์ข้อความ) · E2E edit message ×2, attachments ×5 |
| H3 หลบด้วย O แทน 0, เลขอารบิก/อีโมจิ, เว้นวรรค, `[at]`, ตัวอักษรเว้นวรรค, key แบ่งท่อน, ชื่ออังกฤษไม่มีคำนำหน้า | แก้ 15/16 | normalize + ตัวจับใหม่ · `tests/unit/evasion.test.ts` · ที่เหลือ: `081-555 ต่อ 0142` (ตั้งใจ — "ต่อ" = เบอร์ต่อภายใน) |
| H4 AI ตรวจไม่ทันแล้วส่งเงียบ | แก้ | โมเดลพร้อมแต่ timeout/ผิดพลาด → ถามก่อนส่ง ("AI ตรวจไม่ทัน") |
| H5 ค่าจริงเข้าหน้าเว็บก่อนยืนยัน (ตอนวาง) | แก้ | ถามตอนวาง ก่อนข้อความเข้าเว็บ · E2E paste ×2 |
| M1 แสดงค่าจริงโดยเขียนลง DOM ของเว็บ | แก้ | รหัสคงอยู่ในเว็บ ค่าจริงอยู่ใน tooltip ของ SendSure (closed shadow root) · E2E reply |
| M2 โมเดลไม่ล็อกเวอร์ชัน / mirror รับ http ใดๆ | แก้ | pin commit `7ffa9a0…` · mirror ได้เฉพาะ https หรือ http บนเครื่องนี้ · unit test |
| M3 โค้ดหน้าเว็บสั่ง/อ่านหน้ารีวิวได้ | แก้ | closed shadow root (production) + รับเฉพาะ event จากผู้ใช้จริง (`isTrusted`) · E2E prod + synthetic Enter |
| M4 ช่วง 0.3 วิ ไม่ตรวจ | แก้ | ลบ bypass ทิ้ง: การส่งซ้ำของเราเป็น synthetic event จึงผ่านเอง |
| M5 "ไม่ต้องถามอีก" แก้ไม่ได้ | แก้ | popup แสดง (ปิดบางส่วน) + ลบทีละรายการ |
| ต่ำ: โหลดโมเดล 809 MB เองตอนติดตั้ง | แก้ | **ปิดอยู่ตอนติดตั้ง** (ตั้งแต่ 0.2.0) popup เสนอให้เปิดครั้งเดียว · โหลดเฉพาะเมื่อเปิด "ใช้โมเดล AI" · ปิด = unload · ผู้ใช้เดิมคงค่าเดิม |
| ต่ำ: ONNX Runtime เป็น dev build | **ยังไม่แก้** | ผูกกับ Transformers.js 4.3.2 — อัปเกรดพร้อมกันเมื่อมีรุ่นเสถียร |
| ต่ำ: รหัสบอกประเภทข้อมูลให้ AI รู้ (`[THAI_ID_1]`) | ธรรมชาติของวิธีนี้ | — |
| ไม่ครอบคลุม | — | Canvas (sync อัตโนมัติ), เสียง, ลายมือและรูปถ่ายเอียงมาก (OCR อ่านไม่ได้), รูปที่ฝังในไฟล์ Word/Excel, ไฟล์ .doc/.xls รุ่นเก่า · ตรวจบนเว็บจริงแล้ว (15 ธ.ค. 2569): Claude, Facebook, Copilot, DeepSeek · ChatGPT, Gemini, Perplexity: แก้การคลิกปุ่มส่งแล้ว รอตรวจซ้ำ · Instagram, Messenger: หน้าจำลองเท่านั้น |

Build: `npm run build` = production (closed shadow root — ใช้กับ Chrome) · `wxt build --mode e2e` → `.output/chrome-mv3-e2e` (shadow root เปิด ให้ Playwright/สคริปต์ demo เข้าถึง)

## ภาษาไทยเชิงลึก (สิ่งที่โมเดลภาษาอังกฤษไม่รู้จัก)

| หมวด | ตัวอย่างที่จับได้ | กันจับผิด |
|---|---|---|
| ทะเบียนรถ | `รถทะเบียน กข 1234`, `ฒษ-9999 เชียงใหม่`, `license plate: กท 4521` | ต้องมีคำว่าทะเบียน/plate หรือชื่อจังหวัดตาม · `พศ 2567` ไม่โดน |
| เลขผู้ป่วย | `HN 65-012345`, `AN: 6601234`, `เลขที่ผู้ป่วยนอก 1234567` | HN/AN ตัวพิมพ์ใหญ่เท่านั้น |
| ไลน์/โซเชียล | `แอดไลน์มาที่ fon.kanokporn`, `IG ร้าน: bakery.byfah`, `LINE ID: @shop` | `เฟส 2`, `ไลน์ผลิต` ไม่โดน |
| เอกสารราชการ | ใบขับขี่ 8 หลัก, รหัสประจำบ้าน `XXXX-XXXXXX-X`, ใบประกอบวิชาชีพ `ว.12345`, ใบอนุญาตทำงาน | ต้องมีคำบอกประเภท |
| รหัสพนักงาน/นักศึกษา | `รหัสพนักงานเดิม EMP20231` | |
| ตัวเลขสะกดเป็นคำ | `ศูนย์แปดหนึ่ง สองสามสี่ ห้าหกเจ็ดแปด`, ปนตัวเลข `08 หนึ่ง 234…`, `โท` = 2 | ต้องติดกัน ≥9 ตัว · `สามารถ`, `สี่แยก` ไม่โดน · เลขบัตรตรวจ checksum |
| ชื่อไม่มีคำนำหน้า | `ธนพล ศรีวงศ์` (รายชื่อ + รูปนามสกุล), `ฝากบอกธนพลด้วย`, `สมชายเล่นฟุตบอล`, `ส่งให้ ศุภกฤต สุขเจริญ` (ชื่อนอกรายชื่อ), `น้องเมย์` | ชื่อที่เป็นคำทั่วไป (มาลี อาทิตย์ วัฒนา…) ต้องมีนามสกุล · `ดอกมาลี`, `วันอาทิตย์`, `แม่ ทองคำแท่ง` ไม่โดน |
| คำนำหน้า | ยศทหาร/ตำรวจ/เรือ/อากาศ ทั้งเต็มและย่อ, `ว่าที่ร.ต.`, ทันตแพทย์ เภสัชกร, ม.ร.ว., พระครู, กำนัน · ติดคำได้ `ผู้ป่วยนาย…` | `ครูแนะแนว`, `พระมหากษัตริย์`, `ขอบคุณ` ไม่โดน · เก็บคำนำหน้าไว้ให้ AI เห็นเพศ |
| ที่อยู่ | 77 จังหวัด, 50 เขต กทม., ตรวจรหัสไปรษณีย์ไทยจริง (10–96), `99/1 ม.3 ศรีราชา ชลบุรี 20110` ไม่มีคำนำ, `88/12 Moo 3, Tambon …, Chon Buri 20110` | จังหวัดที่เป็นคำทั่วไป (เลย ตาก แพร่…) ต้องมี จ./จังหวัด · `ราคา 99999` ไม่โดน |
| ธนาคาร | ชื่อธนาคารไทยเป็นบริบท (`กสิกร 1234567890`), พร้อมเพย์ e-Wallet 15 หลัก | |
| เลขบัตร ปชช. | `เลขประกันสังคม`, `เลขผู้เสียภาษี` เป็นบริบท (ในไทยคือเลขเดียวกัน) | |

โค้ด: `src/detectors/thai/{gazetteer,documents,spelledDigits,name,address}.ts` · เทสต์: `tests/unit/thaiDepth.test.ts`

## องค์กร: เพิ่มข้อมูลที่ต้องปกป้องเอง

popup → **ข้อมูลขององค์กร** (หรือคลิกขวาที่ไอคอน → ตัวเลือก) เปิดหน้าตั้งค่า เพิ่มข้อมูลที่องค์กรเท่านั้นรู้ว่าสำคัญ แล้ว SendSure จะถามก่อนส่งเหมือนข้อมูลส่วนตัวอื่น บันทึกเองอัตโนมัติ และมีผลกับแท็บแชทที่เปิดอยู่ทันที

| ชนิดกฎ | ใช้กับ | ตัวอย่าง |
|---|---|---|
| คำ / รายชื่อ | ชื่อโครงการ, ลูกค้า, ระบบภายใน (ไม่สนตัวพิมพ์, ภาษาอังกฤษจับทั้งคำ) | `Project Falcon`, `โครงการเหยี่ยว` |
| รูปแบบเลข | รหัสของบริษัท: `#` ตัวเลข · `@` ตัวอักษร · `*` ตัวอักษร/ตัวเลข · ขีด/เว้นวรรคมีหรือไม่มีก็ได้ | `EMP-#####` จับ `EMP-00123`, `emp00123` |
| Regex | ผู้ดูแลที่ต้องการควบคุมละเอียด (ตรวจ regex ผิด/จับข้อความว่างก่อนบันทึก) | `CASE-\d{6}` |

- **แทนด้วยรหัสของคุณ** เช่น `[PROJECT_1]`, `[EMPLOYEE_ID_1]` · กฎองค์กรชนะตัวตรวจทั่วไปเมื่อทับกัน
- **ห้ามส่งค่าจริง** ติ๊กกฎไหน รายการนั้นในหน้ารีวิวจะเอาติ๊กออกไม่ได้ (เหมือน API key)
- **ไม่ต้องถาม** (allow-list) เช่น เบอร์ call center หรืออีเมลกลางของบริษัท — ปิดทุกชั้น รวมถึงโมเดล AI
- **ทดลองตรวจ** ในหน้าเดียวกัน: พิมพ์ตัวอย่างแล้วเห็นทันทีว่าจะถามเรื่องอะไร
- **ส่งออก / นำเข้า JSON** แชร์ชุดกฎในทีม

**ผู้ดูแลระบบ (แจกทั้งองค์กร):** ตั้ง Chrome policy ให้ extension นี้ (schema: `public/managed_schema.json`) — กฎจากผู้ดูแลจะแสดงแบบล็อกในหน้าตั้งค่า ผู้ใช้แก้/ลบไม่ได้ แต่เพิ่มกฎของตัวเองได้

```json
{
  "rules": [
    { "id": "codename", "name": "ชื่อโครงการลับ", "tag": "PROJECT", "kind": "words", "terms": ["Project Falcon"], "block": true },
    { "id": "emp", "name": "รหัสพนักงาน", "tag": "EMPLOYEE_ID", "kind": "pattern", "terms": ["EMP-#####"] }
  ],
  "allow": ["02-123-4567"]
}
```
Google Admin console: Devices → Chrome → Apps & extensions → เลือก SendSure → "Policy for extensions" วาง JSON ด้านบน · Windows (GPO/Registry): `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<extension-id>\policy` (ยังไม่ได้ทดสอบกับ policy จริง — ทดสอบแล้วเฉพาะการอ่านและรวมกฎใน unit test)

## สถาปัตยกรรม

```
content script (ทุกเว็บ AI)                  background SW              offscreen document
 paste/keydown/click (capture) ─┐             router + badge  ──────▶   Transformers.js + ORT
 L1 rules + L2 ไทย (sync <1ms)  │  ML_SCAN ─▶ สร้าง offscreen           WebGPU q4f16 (809 MB) หรือ
 Review panel (React/ShadowDOM) │                                        WASM q4 (917 MB) ถ้าไม่มี GPU จริง
 alias map (storage.session)    │                                        → filter ML (mlFilter.ts)
 rehydrate (MutationObserver)  ─┘
```

**ONNX Runtime ส่งมา 2 build** (`public/ort/`, คัดลอกโดย `scripts/copy-ort.mjs`): เส้นทาง WebGPU ใช้ `ort-wasm-simd-threaded.asyncify.*` ส่วนเส้นทาง CPU (WASM) ใช้ build ธรรมดา `ort-wasm-simd-threaded.*` เพราะ build แบบ asyncify ไม่มี CPU kernel ของ `GatherBlockQuantized` ที่โมเดล q4 ต้องใช้ (ได้ error `Could not find an implementation for GatherBlockQuantized(1)`) · เลือกใน `src/detectors/ortBuild.ts` · ขนาดแพ็กเกจที่แตกแล้วเพิ่ม ~14.3 MB (`.output/chrome-mv3` จาก ~35.1 MB เป็น ~49.4 MB, +41%) · ไม่นับโมเดล ซึ่งโหลดแยกตอนใช้งาน

Pipeline: `normalize (เลขไทย/zero-width) → L1 rules (checksum เลขบัตร, Luhn, เบอร์, บัญชี, secrets+entropy)
→ L2 ไทย (คำนำหน้าชื่อ, anchor ที่อยู่) → L3 ML (openai/privacy-filter) → ML sanity filter → merge (priority)`

ไฟล์สำคัญ: `src/detectors/*` · `src/pipeline/*` · `src/content/controller.ts` · `src/sites/sites.ts` (selectors ต่อเว็บ) ·
`entrypoints/offscreen/main.ts` · `src/ui/Overlay.tsx`

## เริ่มต้น

```bash
npm install          # npm 12 จะถามเรื่อง install scripts: อนุญาต esbuild, onnxruntime-node (ตั้งไว้ใน allowScripts แล้ว)
npm run build        # → .output/chrome-mv3
```
Chrome → `chrome://extensions` → เปิด Developer mode → **Load unpacked** → เลือก `.output/chrome-mv3`

Dev: `npm run dev` แล้ว Load unpacked `.output/chrome-mv3-dev` (auto-reload เปิด browser เองถูกปิดไว้)

> **Windows Smart App Control**: บล็อก native binary ที่ไม่มีลายเซ็น (เช่น rolldown ของ Vite 8) → โปรเจกต์นี้ล็อก
> Vite 7 + `@rollup/wasm-node` ไว้ใน `overrides` อย่าอัปเกรด wxt/vite โดยไม่ทดสอบบนเครื่อง Windows

## เว็บไซต์ (`site/`)

ไทยเป็นค่าเริ่มต้นที่ `/` อังกฤษที่ `/en/` · ทุกหน้า pre-render เป็น HTML คงที่ (ไม่มี SSG framework: `site/build.ts` ใช้ Vite 7 ตัวเดิม build client + SSR แล้ว render ทีละหน้า) · เดโมใช้ตัวตรวจจริงจาก `src/`

```bash
npm run site          # dev → http://localhost:5180 (ทุกหน้า, render ฝั่ง client)
npm run site:build    # → site/dist: 26 หน้า + คอนโซล /app/ + 404.html, sitemap.xml, robots.txt, _headers (Cloudflare Pages)
npm run site:preview  # เปิด site/dist ที่ http://localhost:5181
```

- ค่าธุรกิจทั้งหมด (URL ร้าน Chrome Web Store, อีเมล, ข้อมูลผู้ขาย, ราคา) อยู่ใน `site/config.ts` ที่เดียว · ค่าใน `[วงเล็บ]` คือ placeholder ที่แสดงเป็นแถบเหลืองบนเว็บ · ปุ่ม "ติดตั้ง" ไปหน้าคู่มือติดตั้งจนกว่าจะใส่ URL ร้านจริง
- หน้าใหม่: `site/routes.ts` (path + title/description สองภาษา) แล้วสร้าง `site/pages/*.tsx` · ข้อความเขียนคู่กัน `t('ไทย', 'English')`
- ภาพ Open Graph: `node scripts/make-og.mjs` → `site/public/og.png`
- ไม่มีคุกกี้ ไม่มี analytics ไม่มีสคริปต์บุคคลที่สาม (CSP ใน `site/public/_headers`) — ถ้าเพิ่ม ต้องแก้ข้อความท้ายเว็บใน `site/ui.tsx`

## บัญชีและการชำระเงิน (แผน Team/Enterprise เท่านั้น)

ส่วนขยายไม่ใช้ส่วนนี้เลย: คนใช้คนเดียวไม่ต้องมีบัญชี และทุกอย่างที่ส่วนขยายทำยังฟรีและทำงานออฟไลน์ · server เก็บได้แค่บัญชี การชำระเงิน ใบอนุญาต และกฎขององค์กร **ห้ามมีข้อความ ไฟล์ หรือค่าที่ตรวจพบ** (มี test ตรวจว่าไม่มีคอลัมน์แบบนั้น)

| ส่วน | ที่อยู่ |
|---|---|
| ฐานข้อมูล + RLS | `supabase/migrations/*.sql` (Supabase: Postgres + Auth ด้วยลิงก์อีเมล/Google) |
| API | `server/` (ไม่ผูก framework) → Cloudflare Pages Function `functions/api/[[path]].ts` · local: `scripts/api-dev.ts` |
| คอนโซล | `/app/` (`site/pages/app/`) โหลด Supabase เฉพาะหน้านี้ · noindex · ไม่อยู่ใน sitemap |
| ชำระเงิน | Stripe **test mode เท่านั้น** (API ปฏิเสธ `sk_live_` จนกว่าจะตั้ง `ALLOW_LIVE_PAYMENTS=true`) · บัตร = ต่ออายุอัตโนมัติ · พร้อมเพย์ = ใบแจ้งหนี้ทุกรอบ (Stripe เก็บพร้อมเพย์อัตโนมัติไม่ได้) |
| Webhook | `POST /api/stripe/webhook` ตรวจลายเซ็น HMAC ก่อนอ่านทุกครั้ง · ประมวลผลแต่ละ event ครั้งเดียว · อ่านสถานะจริงจาก Stripe ใหม่ทุกครั้ง |
| ใบเสร็จ/ใบกำกับภาษี | ออกเลขเรียง `RC-ปี-000001` (หรือ `TX-` เมื่อ `vatRegistered: true`) ตอน `invoice.paid` · เก็บ snapshot ผู้ซื้อ/ผู้ขาย · พิมพ์จากคอนโซล |
| อีเมล | Resend: ต้อนรับ, คำเชิญ, ใบเสร็จ, ชำระไม่สำเร็จ, ใกล้หมดอายุ · ไม่มี key = แค่ log ผู้รับและหัวเรื่อง |
| ชำระไม่สำเร็จ | Stripe ลองเก็บซ้ำเอง · ฟีเจอร์ Team ใช้ต่อได้ 14 วันนับจากครั้งแรกที่ล้มเหลว (`server/entitlement.ts`) |

รันในเครื่อง (ต้องมี Docker สำหรับ Supabase local):

```bash
cp .env.example .env
npm run db:start      # Supabase local (ใช้ supabase/config.toml + migrations) → พิมพ์ URL และ key ให้ใส่ใน .env
                      # อีเมลลิงก์เข้าสู่ระบบไปที่ Mailpit http://127.0.0.1:54324 (ไม่ส่งออกจริง)
npm run api:dev       # API → http://localhost:8788
npm run site          # เว็บ + คอนโซลที่ http://localhost:5180/app/ (proxy /api ไป :8788)
stripe listen --forward-to localhost:8788/api/stripe/webhook   # Stripe CLI: ได้ whsec_ ใส่ STRIPE_WEBHOOK_SECRET
```

- Stripe (test mode): สร้าง product "SendSure Team" ราคา THB ต่อที่นั่ง แบบรายเดือนและรายปี → ใส่ `STRIPE_PRICE_TEAM_MONTHLY/YEARLY` · เปิดพร้อมเพย์และบัตรใน Payment methods · เปิด Customer portal · บัตรทดสอบ `4242 4242 4242 4242`
- งานรายวัน (แจ้งใกล้หมดอายุ + ลบสถิติที่เกิน 13 เดือน): `POST /api/cron/daily` พร้อม `Authorization: Bearer $CRON_SECRET` · production เรียกโดย GitHub Actions `.github/workflows/daily-jobs.yml` ทุกวัน 09:00 น. (ต้องตั้ง repository secrets `SENDSURE_API_URL` และ `CRON_SECRET`) · ในเครื่อง: `npm run cron:daily`
- test ฐานข้อมูล (`tests/unit/db/`) รัน migration จริงใน PGlite (Postgres แบบ WASM) ไม่ต้องใช้ Docker · test API (`tests/unit/server/`) ใช้ Stripe/Supabase/Resend ปลอม

- **ทดลองใช้ 14 วันไม่ใช้บัตร:** `POST /api/orgs/:id/trial` สร้างแถว `subscriptions` สถานะ `trialing` ที่ไม่มี Stripe subscription · วันสิ้นสุด = วันหมดอายุของใบอนุญาต (ไม่มี grace) · หนึ่งครั้งต่อองค์กรและต่อคน · งานรายวันส่งอีเมลเตือน 3 วันก่อน วันสุดท้าย และเมื่อหมด (`server/trial.ts`)

- **แม่แบบกฎ:** `src/org/templates.ts` (โรงพยาบาล ธนาคาร โรงเรียน HR สำนักงานกฎหมาย ราชการ; ข้อมูลสมมติ) ใช้ร่วมกันโดยคอนโซล (นำเข้าคลิกเดียว) และหน้า `/templates/` (ตัวอย่างจากตัวตรวจจริง) · test ตรวจว่าทุกแม่แบบผ่านการตรวจกฎเดียวกับ API

- **รายงาน PDPA รายเดือน:** `src/report/pdfReport.ts` (pdf-lib, ฟอนต์ Anuphan/Inter Tight แบบฝังเต็ม ไม่ใช้ shaping) สร้างในเบราว์เซอร์จาก `org_stats` ไทย/อังกฤษ · โหลดเฉพาะตอนกดดาวน์โหลด

- **หน้าเว็บที่รองรับ (`/sites/`):** แก้ไฟล์เดียว `site/supported-sites.json` (สถานะ `working`/`mock_tested`/`degraded`/`broken` + วันที่ตรวจบนเว็บจริง + หมายเหตุไทย/อังกฤษ) แล้ว `npm run site:build` · build ล้มพร้อมข้อความที่อ่านได้ถ้าไฟล์ผิด · ห้ามใส่ `working` โดยไม่มีวันที่ตรวจ

- **หน้าหลังถอนการติดตั้ง (`/uninstall/`):** `chrome.runtime.setUninstallURL` ตั้งที่ `src/uninstall.ts` (ไม่มี query ใดๆ ไม่ขอสิทธิ์เพิ่ม ไม่ส่งข้อมูลเอง) · ฟอร์มส่ง `POST /api/feedback` เหตุผลตายตัว + ข้อความสั้น ≤500 ตัวอักษร ไม่เก็บ IP · เจ้าหน้าที่ดู `GET /api/admin/feedback`

- **บล็อก (`/blog/`):** เพิ่มบทความโดยเติมใน `site/blog/posts.ts` (ไทย+อังกฤษ) หน้า sitemap RSS (`/blog/rss.xml`, `/en/blog/rss.xml`) และ structured data (BlogPosting) ตามมาเอง · test ตรวจว่าตัวอย่างเป็นข้อมูลสมมติและมีข้อความ “ไม่ใช่คำปรึกษาทางกฎหมาย”

- **การเข้าถึง (WCAG 2.2 AA):** `tests/site/a11y.spec.ts` รัน axe-core กับทุกหน้า (ไทย+อังกฤษ) และหน้าจอคอนโซลทุกแท็บ + ทดสอบ skip link, ลำดับ Tab/โฟกัสที่มองเห็น, reduced motion, zoom 200% · ปุ่มข้ามไปเนื้อหา, ตารางมีหัวคอลัมน์, สี `--faint` เข้มขึ้นให้ได้ 4.5:1 · ยังไม่ได้ทดสอบกับ screen reader จริง (ดูรายงานสรุป)

### ความปลอดภัยของ API และคอนโซล (ตรวจ OWASP Top 10 + ASVS L2: [`docs/SECURITY-AUDIT.md`](docs/SECURITY-AUDIT.md))

- **MFA (TOTP ผ่าน Supabase):** บังคับสำหรับ owner/admin/staff ทั้งใน API (`member()`, `staff()`), ในฐานข้อมูล (`is_aal2()` ใน RLS) และในคอนโซล (`site/pages/app/mfa.tsx`) · สมาชิกเปิดเองได้ · การแสดงคีย์ แก้ข้อมูลใบเสร็จ เปิด portal และลบองค์กรต้องมีรหัส TOTP ใหม่ภายใน 5 นาที (`requireFresh`)
- **Audit log:** ตาราง `audit_log` (ใคร/ทำอะไร/เมื่อไร ห้ามมีเนื้อหา) เขียนโดย API และฟังก์ชัน SQL ของสมาชิก · แอดมินดูได้ในแท็บ "ประวัติการใช้งาน" · เก็บ 24 เดือน
- **Rate limit:** ตัวนับต่อผู้ใช้/ใบอนุญาต (`rate_hit()`) ไม่เก็บ IP · ต่อ IP ตั้งที่ Cloudflare ดู [`docs/LAUNCH.md`](docs/LAUNCH.md) §12
- **CORS:** `/api/ext/*` ตอบเฉพาะ origin ของส่วนขยาย ตั้ง `EXTENSION_ORIGINS=chrome-extension://<id>` (ว่าง = ปิด) · ทุก response ของ API มี security headers ในตัว
- **CSP เข้ม:** ไม่มี `unsafe-inline`; `npm run test:site` โหลดทุกหน้าด้วย header จริงและล้มเมื่อมี violation
- **คีย์ใบอนุญาตหลายดอก:** `PRODUCTION_KEYS` ใน `src/license/key.ts` ตาม key id หมุนคีย์ได้โดยใบอนุญาตเดิมไม่เสีย (ขั้นตอน: `docs/LAUNCH.md` §11) · build ร้านค้าไม่เชื่อ `dev1`
- **สำรอง/กู้ข้อมูล:** `npm run db:drill` ทดสอบ dump → ลบ → restore กับ Postgres จริงใน Docker ด้วยข้อมูลสมมติ (ขั้นตอนจริง: `docs/LAUNCH.md` §15) · แผนรับมือเหตุละเมิดข้อมูลและแจ้ง PDPC ใน 72 ชั่วโมง: §14
- **เส้นทางผู้ใช้ในเบราว์เซอร์:** `npm run test:site` (Playwright โปรเจกต์ `site`: เว็บที่ build แล้ว + API/Supabase จำลอง)

### แผน Team: ใบอนุญาต กฎจากคอนโซล สถิติ หลังบ้าน

ส่วนขยายที่ **ไม่มีคีย์** ทำงานเหมือนเดิมทุกอย่างและไม่ติดต่อ server เลย · คีย์เปิดได้แค่ฟีเจอร์ Team

| ส่วน | ที่อยู่ |
|---|---|
| รูปแบบคีย์ | `src/license/license.ts`: `SS1.<payload>.<ลายเซ็น Ed25519>` ตรวจในเครื่องด้วย public key ใน `src/license/key.ts` (ไม่ต้องต่อเน็ต) |
| คีย์ลงนาม | `npx tsx scripts/license-keygen.ts [kid]` → private key ใส่ `.env` (`LICENSE_SIGNING_KEY`, `LICENSE_KEY_ID`) · public key ใส่ `PRODUCTION_KEYS` ใน `key.ts` · **`dev1` เป็นคีย์พัฒนา: build ร้านค้าไม่เชื่อ dev1 อยู่แล้ว** (ใส่คีย์จริงก่อนเปิดตัว) |
| ส่วนขยาย | `src/team/store.ts`: คีย์จาก Chrome policy (`license` ใน `managed_schema.json`) หรือวางในหน้าตั้งค่า → ซิงก์กฎทุก 6 ชม. (`alarms`, ไม่มีคำเตือนสิทธิ์) ผ่าน CORS ไม่ต้องขอ host permission · กฎที่ซิงก์ id ขึ้นต้น `team:` อ่านอย่างเดียว ใช้ได้ออฟไลน์ |
| หมดอายุ | อายุ = สิ้นรอบบิล + 14 วัน · ซิงก์ได้คีย์ใหม่เองเมื่อต่ออายุ · หมดอายุ = หยุดซิงก์และสถิติ กฎที่ดาวน์โหลดไว้ยังใช้ |
| สถิติ | เลือกเปิดโดยผู้ดูแลองค์กร · ส่งแค่ `{day, counts: {TYPE: n}}` นับเฉพาะหลังเปิด (`src/team/stats.ts`) · server รับเฉพาะวันที่/ประเภทที่รู้จัก/จำนวนเต็ม · ลบเมื่อเกิน 13 เดือนในงานรายวัน |
| API | `PUT /api/orgs/:id/rules` (ตรวจด้วย `src/org/rules.ts` ตัวเดียวกับส่วนขยาย) · `POST /api/orgs/:id/license` (`rotate`, `revoke`) · `PATCH`/`DELETE /api/orgs/:id` · `POST /api/ext/sync` · `POST /api/ext/stats` · `/api/admin/*` |
| หลังบ้าน | คอนโซล `#/admin` เห็นเฉพาะ staff: MRR ลูกค้า คูปอง (Stripe promotion codes) คำขอเดโม · เพิ่ม staff: `insert into public.staff (user_id) select id from auth.users where email = 'you@…';` ใน Supabase Studio |

**ทดสอบซิงก์ใบอนุญาตกับ Chrome ของคุณเอง (Linux):** `npm run build` → `chrome://extensions` เปิด Developer mode → Load unpacked `.output/chrome-mv3` → จด ID → ออกคีย์ในคอนโซลแท็บ "ติดตั้งให้ทีม" → สร้าง `/etc/opt/chrome/policies/managed/sendsure-dev.json` (Chromium: `/etc/chromium/policies/managed/`) เป็น `{"3rdparty":{"extensions":{"<ID>":{"apiBase":"http://localhost:8788","license":"SS1.…"}}}}` → `chrome://policy` กด Reload policies → หน้าตั้งค่าของ SendSure ต้องแสดงชื่อองค์กร · เลิกทดสอบ: ลบไฟล์แล้ว Reload policies · `apiBase` รับเฉพาะ https หรือ http://localhost

**คำสั่งอื่น:** `npm run stripe:setup` สร้าง/อัปเดต product และราคาใน Stripe ตาม `site/config.ts` แล้วเขียน price id ลง `.env` (test mode) · `npm run cron:daily` รันงานรายวันกับ API ในเครื่อง · ฟอร์มติดต่อกันสแปมด้วย honeypot + token เวลาที่เปิดฟอร์ม (ลงนามโดย server) + จำกัดต่ออีเมล ไม่ใช้คุกกี้และไม่เก็บ IP (`server/spam.ts`) · ขั้นตอนก่อนเปิดตัวทั้งหมด: [`docs/LAUNCH.md`](docs/LAUNCH.md)

## โมเดลและโหมดออฟไลน์ (สำคัญสำหรับวันเดโม)

เมื่อเปิดโมเดล AI extension โหลดโมเดลจาก Hugging Face (809 MB ถ้ามี GPU, 917 MB บน CPU) ครั้งเดียว — ระหว่างนั้น**กฎไทยทำงานเต็มที่แล้ว** (ไม่ fail-closed) ตอนติดตั้งใหม่โมเดลปิดอยู่
Wi-Fi งานไม่น่าไว้ใจ → เตรียม mirror ในเครื่อง:

```bash
npm run eval:ml      # ดาวน์โหลด q4 (CPU) ลง eval/.cache + รัน ablation
# GPU path (q4f16) — ดาวน์โหลดแบบ resume ได้:
cd eval/.cache/openai/privacy-filter/onnx
curl -L -C - -o model_q4f16.onnx      https://huggingface.co/openai/privacy-filter/resolve/main/onnx/model_q4f16.onnx
curl -L -C - -o model_q4f16.onnx_data https://huggingface.co/openai/privacy-filter/resolve/main/onnx/model_q4f16.onnx_data
cd -
npm run serve-model  # http://127.0.0.1:8787/
```
popup → **ตั้งค่าขั้นสูง** → แหล่งโมเดล = `http://127.0.0.1:8787/` (extension จะโหลดโมเดลใหม่จาก mirror ทันที)
SHA-256 ที่ตรวจแล้ว: q4 data `f30998e2…4dbb496`, q4f16 data `6d4dde78…13569d` (ตรงกับ LFS oid บน HF)

## ทดสอบ

| คำสั่ง | ทำอะไร | สถานะล่าสุด |
|---|---|---|
| `npm test` | unit (Vitest) — detectors, ภาษาไทยเชิงลึก, pipeline, ML filter, การหลบเลี่ยง, กฎองค์กร, อ่าน PDF + ตำแหน่งบนหน้า, แผนปิดข้อมูลไฟล์, ขยายแถบตามหมึก, ปิดบางส่วน (โซเชียล) | 176/176 ผ่าน |
| `npm run eval` / `npm run eval:thai` | eval กฎอย่างเดียว (ทันที) → `eval/report.md` / `eval/report-thai-depth.md` | — |
| `npm run eval:ml` / `npm run eval:thai:ml` | ablation 5 โหมด + ตารางราย template (ผล ML cache ไว้ใน `eval/.cache/ml-spans-*.json` → รันซ้ำ ~1 วิ) | ตารางด้านบน |
| `npm run eval:everyday` | อัตราถามผิดบนข้อความทั่วไปที่ไม่มีข้อมูลส่วนตัว (ชุดแรก + ชุด held-out) | ตารางด้านบน |
| `npm run eval:gen` | สร้างชุดข้อมูลทั้งสองชุดใหม่ (seed คงที่) | |
| `npm run test:e2e` | Playwright: โหลด extension จริงบน mock chatgpt.com (paste, Enter, ยกเลิก, secret, ข้อความปกติ, hover, แก้ข้อความ, ไฟล์แนบ PDF/ข้อความ ทั้งเลือกไฟล์และลากวาง, องค์กร, ฟอนต์, self-test) **+ หน้าจำลองที่ใช้ editor จริง** (ProseMirror แบบ ChatGPT/Claude, Quill แบบ Gemini — ปุ่มส่งอ่านจาก state ของ editor ไม่ใช่ DOM) **+ Lexical แบบ Facebook/IG (โหมดโซเชียล)** | 66/66 ผ่าน |
| `npm run test:e2e:ml` | โมเดลจริงใน offscreen ผ่าน mirror (ต้องมี cache) | ผ่าน (WebGPU, พร้อมใน 8 วิ) |

ครั้งแรกต้อง `npx playwright install chromium` (Chrome ปกติ 137+ ไม่รับ `--load-extension`)
หลังแก้ rule/filter: `npm test && npm run eval:ml` — ห้าม precision/recall ลดโดยไม่รู้ตัว

## ทดสอบบน ChatGPT จริง (ใช้ Chrome ปกติของคุณ)

เบราว์เซอร์ที่โปรแกรมควบคุม (Playwright) โดน ChatGPT ตรวจจับว่าเป็นบอท จึงต้องทดสอบบน Chrome ที่ใช้จริง:

1. `npm run build` → Chrome เปิด `chrome://extensions` → เปิด **Developer mode** → **Load unpacked** → เลือก `.output/chrome-mv3`
   (แก้โค้ดแล้ว build ใหม่ → กดปุ่มรีโหลด ⟳ ที่การ์ด extension)
2. เปิด/รีเฟรช chatgpt.com (แท็บที่เปิดก่อนติดตั้ง extension ต้องกด F5)
3. คลิกไอคอน SendSure → **ทดสอบระบบบนหน้านี้ → ทดสอบ** (ช่องพิมพ์ต้องว่าง)
   ตรวจ: หาช่องพิมพ์/ปุ่มส่งเจอ · เขียนลง editor ได้ · วางข้อความแล้วถูกแทนที่ · ดัก Enter ก่อนเว็บส่ง · หน้ารีวิวขึ้น
   ใช้ข้อมูลปลอม ไม่ส่งข้อความจริง ไม่บันทึกสถิติ ล้างช่องพิมพ์ให้หลังทดสอบ
4. ถ้าข้อไหนไม่ผ่าน ส่งภาพผลทดสอบมา — ส่วนใหญ่คือ selector ใน `src/sites/sites.ts` ที่เว็บเปลี่ยน

## Smoke checklist บนเว็บจริง (ทำทุกครั้งก่อนเดโม — Claude ทดสอบเว็บจริงที่ login ไม่ได้)

ใช้ข้อมูลปลอมเท่านั้น เช่น `นายสมชาย ใจดี เลขบัตร 1-1037-02071-81-1 โทร 081-234-5678`

- [ ] popup: โมเดล "พร้อม (WebGPU)" · badge ไม่มี `!`
- [ ] chatgpt.com: วางข้อความ → ข้อความไม่ถูกแก้ · ขีดเส้นใต้ + ป้ายขวาบน "จะถามก่อนส่ง"
- [ ] Enter → หน้ารีวิว → เอาติ๊กออก 1 รายการ → "ยืนยัน…และส่ง" → thread มีรหัสเฉพาะที่เลือก · ส่งค่าเดิมซ้ำ → ไม่ถามอีก
- [ ] คำตอบของ ChatGPT ที่อ้าง `[PERSON_1]` แสดงเป็นชื่อจริง (พื้นเทา + ขีดเส้นใต้)
- [ ] วาง `ghp_…` → ติ๊กรหัสลับเอาออกไม่ได้ (ส่งค่าจริงไม่ได้เสมอ)
- [ ] คลิกปุ่มส่ง (ไม่ใช่ Enter) ทำงานเหมือนกัน · Shift+Enter ขึ้นบรรทัดใหม่ปกติ · พิมพ์ไทยด้วย IME ไม่สะดุด
- [ ] เริ่มแชทใหม่ → ได้ `/c/<id>` → รหัสเดิมยัง rehydrate ได้
- [ ] DevTools → Network: ไม่มี request ที่มีข้อความผู้ใช้ไปที่อื่นนอกจากเว็บ AI · Console ไม่มีเนื้อหา prompt
- [ ] ปิด Wi-Fi → ยังทำงาน (โมเดลอยู่ใน Cache แล้ว)

## แบ่งงานวันแข่ง (2 วัน × 4 คน)

| คน | D1 | D2 |
|---|---|---|
| A — Extension/Sites | แก้ selector ChatGPT จาก smoke test, Claude adapter (`src/sites/sites.ts`) | Gemini adapter, ปุ่ม Copy ให้ค่าจริง (main-world clipboard — ระวังเปิดค่าจริงให้ JS ของเว็บ) |
| B — Detection ไทย | ขยายรายชื่อ/ชื่อเล่น/นามสกุลจากข้อมูลจริง (ชุดภาษาไทยเชิงลึกทำแล้ว), เขียนประโยคทดสอบใหม่ที่ไม่ใช้จูน | allowlist "ไม่ใช่ข้อมูลส่วนตัว" ต่อ span, ลด FP เลขคำสั่งซื้อ |
| C — ML/OCR | วัด latency WebGPU บนเครื่องเดโม, ปรับ threshold ด้วย `eval:ml --threshold` | ~~OCR ไทย~~ ทำแล้วด้วย tesseract.js (ดู `docs/OCR.md`) · PaddleOCR ยังเป็นทางเลือก |
| D — Eval/Pitch | ข้อมูลทดสอบที่**คนเขียน** 50 ตัวอย่าง (ไม่ใช่ template) → ตัวเลขที่เชื่อได้กว่า | สไลด์ + สคริปต์เดโม 3 นาที + ซ้อม 3 รอบ |

## ข้อจำกัดที่รู้แล้ว

- Claude/Gemini: ทดสอบกับ editor library ตัวจริง (ProseMirror/Quill) บนหน้าจำลองแล้ว แต่ selector ของเว็บจริงอาจต่างไป → กด "ทดสอบ" ใน popup บนเว็บจริงก่อนเดโม
- ชื่ออังกฤษ/โรมันที่ไม่มีคำนำหน้า พึ่ง ML — ถ้าโมเดลยังโหลดไม่เสร็จจะหลุด (หน้ารีวิวบอกสถานะ)
- ข้อมูลใน alias map อยู่ใน `chrome.storage.session` (หน่วยความจำ, หายเมื่อปิด browser) → rehydrate ข้ามวันไม่ได้
- ไฟล์แนบ: อ่าน PDF ที่มีข้อความ, ไฟล์ข้อความ, Word (.docx) และ Excel (.xlsx) ได้ · รูปภาพและ PDF สแกนอ่านได้เมื่อเปิด OCR (ปิดอยู่ตอนติดตั้ง) · PDF ที่ Chrome/Word สร้าง บางครั้งวรรณยุกต์ไทยหลุดตอนดึงข้อความ (ตัวเลข อีเมล ชื่อยังจับได้ แต่ป้ายคำอย่าง "ชื่อ" อาจเพี้ยน) · ไฟล์ที่อ่านไม่ได้ (.doc/.xls เก่า มีรหัสผ่าน) แจ้งผู้ใช้ว่ายังไม่ได้ตรวจ · การกักไฟล์ทดสอบบนหน้าจำลองแล้ว ยังไม่ได้ทดสอบกับปุ่มแนบของเว็บจริง → ลองแนบ PDF ปลอมบน ChatGPT ก่อนเดโม
- ชื่อไทยไม่มีคำนำหน้า: จับได้เมื่อชื่ออยู่ในรายชื่อ หรือมีคำบอก (ให้/ถึง/พี่/น้อง…) + นามสกุลรูปชัด · นามสกุลที่เป็นคำทั่วไป (`ทองคำ`) และชื่อเล่นที่เป็นคำทั่วไป (ฝน ฟ้า ต้น) ตั้งใจไม่จับ · รายการคำที่ตามหลังชื่อได้ (`ครับ`, `ฝาก`, `เล่น`…) ไม่มีวันครบ
- ค่าจริงในคำตอบแสดงเฉพาะตอนชี้เมาส์ ในกล่องของ SendSure (closed shadow root) — ไม่เขียนลงหน้าเว็บ แต่ปุ่ม Copy ของเว็บจะได้ข้อความที่มีรหัส ไม่ใช่ค่าจริง

ลิขสิทธิ์และเครดิต: [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)

## Public test server (Cloudflare quick tunnel)

`scripts/public-test.sh` starts a public HTTPS test server from this machine, `scripts/public-test-stop.sh` stops it.
Needs Docker, `cloudflared` (`~/.local/bin`), the Stripe CLI (logged in, test mode) and a filled `.env`.

- **One port, one origin.** `scripts/public-server.ts` listens on `127.0.0.1:8790` only and serves the production site build, `/api/*`, and a narrow
  proxy for `/auth/v1/*` and `/rest/v1/*` to local Supabase (the console's browser code talks to Supabase directly). Studio, Postgres, storage,
  realtime, functions and `/auth/v1/admin` are not reachable. The tunnel points at this one port.
- **Per-session URL settings.** The script builds the site with `VITE_SUPABASE_URL` = the tunnel URL, sets `SITE_URL` (Stripe success/cancel URLs, email links)
  and starts Supabase from a throwaway work dir (`.public-test/work`, same `project_id`) with the auth site URL and redirect URLs set to the tunnel.
  `supabase/config.toml` is never edited; the stop script restarts Supabase on the repo config.
- **Stripe** stays in test mode (live keys are refused). Webhooks come through `stripe listen` (the script runs it and uses its signing secret).
- **Sign-in links** are emailed to Mailpit (this machine only) with a `127.0.0.1:54321` host. `scripts/public-test-link.sh [address]` prints the newest one
  rewritten to the tunnel URL, to open on any device.
- **Extension:** set `EXTENSION_ORIGINS=chrome-extension://<id>` (in `.env`, then `scripts/public-test.sh restart-server`), and point the managed policy at the tunnel:
  `{"3rdparty":{"extensions":{"<ID>":{"apiBase":"https://<name>.trycloudflare.com","license":"SS1.…"}}}}`, then `chrome://policy` → Reload policies.
- **Limits:** the URL changes on every start; the server is down while the computer sleeps; Supabase's ports are bound to 127.0.0.1 only (`scripts/supabase-start.sh`, used by `npm run db:start` and by these scripts), so nothing
  but the tunnel's one port is reachable from outside this machine.

## Microsoft Edge

Edge ใช้ Chromium เหมือน Chrome และ WXT สร้างแพ็กเกจ Manifest V3 ตัวเดียวกัน (`manifest.json` ของ Edge กับ Chrome **เหมือนกันทุกไบต์**) ส่วนที่ต่างคือการแพ็ก การส่งขึ้นสโตร์ และนโยบายองค์กร

| | |
|---|---|
| สร้าง / แพ็ก | `npm run build:edge` → `.output/edge-mv3` · `npm run zip:edge` → `.output/sendsure-<version>-edge.zip` |
| ลองใน Edge | `edge://extensions` → เปิด Developer mode → Load unpacked → `.output/edge-mv3` |
| เวอร์ชันขั้นต่ำ | Edge 137 ขึ้นไป (เหมือน Chrome: ตรวจลายเซ็นใบอนุญาตด้วย Ed25519 ของเบราว์เซอร์) |
| ทดสอบ | `npm run test:e2e:edge` สร้างบิลด์ Edge แล้วรันชุดทดสอบเบราว์เซอร์ทั้งชุดกับมัน **ในเครื่องมือ Chromium ของ Playwright ซึ่งเป็นเอนจินเดียวกับ Edge แต่ไม่ใช่ Microsoft Edge ตัวจริง** ตั้ง `SENDSURE_CHANNEL=msedge` เพื่อรันใน Edge บนเครื่องที่ติดตั้งไว้ (ยังไม่เคยรันแบบนั้น) |
| ID ของส่วนขยาย | ต่างจากบน Chrome ใส่ทั้งสอง origin ใน `EXTENSION_ORIGINS` คั่นด้วยจุลภาค: `chrome-extension://<chrome id>,chrome-extension://<edge id>` |

**ส่งขึ้น Microsoft Edge Add-ons:** สมัครบัญชีนักพัฒนาที่ Partner Center (ฟรี) อัปโหลดไฟล์ zip จาก `npm run zip:edge` ใช้ข้อความและคำอธิบายสิทธิ์ชุดเดียวกับ `docs/STORE.md` (ดูหัวข้อ Microsoft Edge ที่นั่น)

**นโยบายองค์กรบน Edge** (กฎและใบอนุญาตผ่าน `chrome.storage.managed`): Edge อ่านจากเส้นทางของตัวเอง ไม่ใช่ของ Chrome ตามเอกสารของ Microsoft Windows: `HKLM\SOFTWARE\Policies\Microsoft\Edge\3rdparty\extensions\<id>\policy` · Linux: `/etc/opt/edge/policies/managed/*.json` (คีย์ `3rdparty.extensions.<id>`) · บังคับติดตั้งด้วย `ExtensionInstallForcelist` (`<id>;https://edge.microsoft.com/extensionwebstorebase/v1/crx`) **ยังไม่ได้ตรวจเส้นทางเหล่านี้กับ Edge จริงในเครื่องนี้** ตรวจกับเอกสารปัจจุบันของ Microsoft ก่อนแจก

**ยังไม่ได้ตรวจ:** เส้นทาง WebGPU ของโมเดล AI บน Edge, โหมด Enhanced Security ของ Edge (อาจจำกัด WebAssembly บางเว็บ ซึ่งโมเดล AI และ OCR ต้องใช้), การติดตั้งผ่านสโตร์จริง

## เวอร์ชัน 0.2.0: สิ่งที่เพิ่มและวิธีลอง

| อะไร | อยู่ที่ไหน / ลองอย่างไร |
|---|---|
| แก้ “AI ตรวจไม่ทัน” (หลายเธรด ตรวจล่วงหน้า ยกเลิกงานค้าง) | `docs/perf/README.md` มีตัวเลขก่อน/หลัง · `node scripts/perf-ml.mjs <ชื่อ>` วัดเอง (ต้อง `npm run eval:ml` ก่อน) · ตั้ง `chrome.storage.local.perfDebug = true` เพื่อดูเวลา (ตัวเลขล้วน ไม่มีเนื้อหา) |
| โมเดล AI ปิดอยู่สำหรับผู้ติดตั้งใหม่ | `src/storage/settings.ts` (`useMl`, `migrateOnUpdate`) · popup แสดงการ์ดเสนอครั้งเดียว |
| หน้าต้อนรับ + สนามทดลอง | `entrypoints/welcome/` เปิดอัตโนมัติตอนติดตั้งครั้งแรก เปิดซ้ำได้จากปุ่ม “สนามทดลอง” ใน popup |
| ค่าปลอมที่ดูสมจริง (ตัวเลือก) | `src/pipeline/fake.ts` · popup > รูปแบบการแทนที่ |
| หยุดชั่วคราว / ปิดรายเว็บ / ปุ่มลัด | `src/storage/pause.ts` · Alt+Shift+S (เปลี่ยนที่ `chrome://extensions/shortcuts`) |
| คลิกขวา “ตรวจข้อความที่เลือก” | `entrypoints/check/` · สิทธิ์ใหม่ `contextMenus` |
| เว็บ AI เพิ่ม (Copilot, Perplexity, DeepSeek) | `src/sites/sites.ts` · ทดสอบบนหน้าจำลองเท่านั้น (`site/supported-sites.json`) |
| Word (.docx) และ Excel (.xlsx) | `src/files/office.ts` · แสดงตัวอย่างข้อความพร้อมกรอบ และแนบไฟล์ชนิดเดิมที่ปิดข้อมูลแล้ว |
| OCR ไทย+อังกฤษ (รูปภาพ, PDF สแกน) | `docs/OCR.md` · ปิดอยู่ตอนติดตั้ง · `scripts/copy-ocr.mjs` คัดลอกข้อมูล ~8 MB ตอน `npm install` |
| ภาษาอังกฤษ | `src/i18n.ts` (`tr('ไทย', 'English')`) · popup > ภาษา |
| สรุปสัปดาห์นี้ | `src/storage/summary.ts` · ตัวนับล้วน จากสถิติในเครื่อง |
| Microsoft Edge | หัวข้อ “Microsoft Edge” ด้านบน |
| รูปสโตร์ | `docs/STORE.md` · `node scripts/store-screenshots.mjs` |
