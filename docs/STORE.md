# Chrome Web Store submission: SendSure

Everything to paste into the Chrome Web Store developer dashboard, plus the screenshots. **Nothing has been submitted.**
Every answer below was checked against the code (`wxt.config.ts`, `entrypoints/`, `src/`) and the Privacy Policy
(`site/pages/legal/PrivacyPolicy.tsx`, served at `/legal/privacy/`). Where they disagree, that is listed under
"Fix before submitting", not papered over.

| Field | Value |
|---|---|
| Name | SendSure — AI Privacy Shield (28 characters, from `wxt.config.ts`) |
| Version | 0.2.0 (`package.json`) |
| Default language | Thai (`th`); also provide English (`en`) |
| Category | Productivity (the dashboard's list changes; "Tools" or "Workflow & Planning" if offered are equally fine) |
| Price | Free (Team and Enterprise plans are sold on the website, not through the store) |
| Package | `npm run build && npm run zip` (a store build ignores the development licence key, see `docs/LAUNCH.md` §1) |

---

## Fix before submitting

Found while writing this file; updated for 0.2.0. Items 2–4 can get the listing rejected or make it untrue.

1. ~~**The AI model downloaded by default, but the policy said it only does when turned on.**~~ **Resolved in 0.2.0:** `useMl` now defaults to `false`
   for new installs, nothing is downloaded until the user agrees, and the popup offers it once (about 0.9 GB, stated on the card). Existing users keep their setting.
   The Privacy Policy wording ("If you turn on the AI model…") is now true as written. The listing below says the model is optional and off by default.
2. **The production licence key is not set.** `PRODUCTION_KEYS` in `src/license/key.ts` is empty, so a store build
   trusts no licence and Team features cannot work. See `docs/LAUNCH.md` §1.
3. **Placeholders are still in the code and policy.** `DEFAULT_API_BASE = 'https://sendsure.example'` (`src/team/store.ts`),
   `SITE.url`, the four `@sendsure.example` addresses, the seller's legal name, address and tax ID (`site/config.ts`), and
   the policy itself is marked DRAFT for lawyer review. The Privacy policy URL below only works once the real domain is live.
4. **Live-site status (see `site/supported-sites.json`).** Checked on the real sites on 2026-12-15: Claude, Facebook, Microsoft Copilot and DeepSeek (the Test button
   passed). On ChatGPT, Gemini and Perplexity a real mouse click on the send button was found **not** to be caught (Enter was); that is fixed (the click is caught at the
   press, whatever the button's label or when it appears) and **awaits a live re-test**, so those three stay `mock_tested`. Instagram and Messenger are still mock-only
   (Messenger has no browser test; it shares Facebook's adapter). Do not list a site you have not re-checked, and cut any that fails the Test button from the listing and from `host_permissions`.
5. **The CPU fix must be in the build you submit.** Without PR #4 (`ton-fix-ort-cpu`) the AI model cannot load on a machine without a real GPU
   (`GatherBlockQuantized` error). The 0.2.0 branch contains that fix; make sure it, or PR #4, is merged before you build the package.
6. **Screenshots:** the interface is Thai by default with an English option (0.2.0). `STORE_LANG=en node scripts/store-screenshots.mjs` writes an English set to
   `docs/store/screenshots/en/` for the English listing.
7. After the store gives you the extension ID: set `SITE.extensionId` and `chromeWebStoreUrl` (`site/config.ts`), and
   `EXTENSION_ORIGINS=chrome-extension://<id>` on the API (`docs/LAUNCH.md` §3), or Team sync fails from real browsers.

Not produced (optional in the dashboard): the 440×280 small promo tile and the 1400×560 marquee tile.

---

## 1. Short descriptions (the dashboard's "summary", max 132 characters)

**Thai** (`th`, 117 characters)

```
ปิดข้อมูลส่วนตัวไทย-อังกฤษก่อนส่งเข้า ChatGPT, Claude, Gemini และก่อนโพสต์บน Facebook, Instagram ตรวจในเครื่องทั้งหมด
```

**English** (`en`, 127 characters)

```
Hides Thai and English personal data before it reaches ChatGPT, Claude or Gemini, or goes on Facebook and Instagram. On-device.
```

(The manifest `description` in `wxt.config.ts` is the Thai text, 127 of 132 characters. The dashboard's summary field is separate; Chrome shows the
localised one if you add `_locales`, otherwise the manifest one. Add `_locales/en` and `_locales/th` before submitting if you want the English
summary to show to English users.)

---

## 2. Detailed descriptions (max 16,000 characters each)

### Thai (`th`)

```
SendSure ตรวจสิ่งที่คุณพิมพ์ วาง หรือแนบบนเว็บแชต AI และสิ่งที่คุณกำลังจะโพสต์บนโซเชียลมีเดีย แล้วปิดข้อมูลส่วนตัวก่อนที่ข้อมูลจะออกจากเบราว์เซอร์ ทำงานในเครื่องของคุณทั้งหมด ไม่ต้องสมัครสมาชิก

ทำไมต้องมี
เรามักวางข้อมูลจริงลงในแชต AI โดยไม่ทันคิด เช่น เวชระเบียน ใบสมัครงาน สลิปโอนเงิน หรือรายชื่อลูกค้า เครื่องมือกันข้อมูลรั่วส่วนใหญ่สร้างมาสำหรับภาษาอังกฤษ และพลาดสิ่งที่เป็นไทย SendSure สร้างมาให้รู้จักข้อมูลแบบไทยโดยเฉพาะ

SendSure จับอะไรได้บ้าง
• เลขบัตรประชาชน 13 หลัก (ตรวจเลขตรวจสอบ) เบอร์โทรศัพท์ไทย อีเมล เลขบัญชีธนาคาร บัตรเครดิต หนังสือเดินทาง
• ชื่อที่มีคำนำหน้า (นาย นาง นางสาว ยศ) ที่อยู่แบบไทย ทะเบียนรถ เลข HN/AN ของโรงพยาบาล LINE ID
• รหัสผ่านและ API key (ส่งต้นฉบับไม่ได้)
• โมเดล AI ในเครื่อง (ไม่บังคับ ปิดอยู่ตอนติดตั้ง) ช่วยจับชื่อภาษาอังกฤษและรูปแบบที่กฎไม่รู้จัก

ทำงานอย่างไร
1. ตรวจก่อนส่ง: ทุกครั้งที่วาง พิมพ์แล้วกด Enter หรือแนบไฟล์ SendSure ตรวจในเครื่องก่อนที่เว็บจะได้รับ
2. ถามครั้งเดียว: ถ้าเจอข้อมูลส่วนตัว จะขึ้นหน้าสรุปให้เลือกรายการที่จะแทนด้วยรหัส รายการที่ไม่เลือกจะส่งตามจริงและไม่ถามซ้ำในแชตนั้น
3. แทนด้วยรหัส: ค่าจริงถูกแทนด้วยรหัส เช่น [PERSON_1] [PHONE_1] ค่าเดียวกันได้รหัสเดิมตลอดบทสนทนา AI จึงยังเข้าใจว่าใครเป็นใคร
4. ดูค่าจริงเฉพาะบนจอคุณ: ชี้ที่รหัสในคำตอบของ AI เพื่อดูค่าจริงในกล่องของ SendSure ค่าจริงไม่ถูกเขียนลงหน้าเว็บ
5. ตรวจซ้ำหลังส่ง: ถ้ามีค่าจริงหลุดไปแสดงบนหน้าเว็บ จะเตือนทันที

ไฟล์แนบ
SendSure กักไฟล์ PDF, Word (.docx), Excel (.xlsx) และไฟล์ข้อความ (txt, csv, md, json) ไว้ก่อนเว็บจะได้รับ แล้วแสดงตัวอย่างพร้อมแถบดำหรือกรอบทับทุกจุดที่จะปิด เลือก "ปิดข้อมูลแล้วแนบ" เพื่อแนบไฟล์ชนิดเดิมที่ปิดข้อมูลแล้ว ใน PDF หน้าที่มีข้อมูลถูกวาดใหม่เป็นภาพ ค่าจริงจึงหายจากไฟล์จริง ไม่ใช่แค่วาดแถบทับข้อความที่ยังดึงออกมาได้ ใน Word/Excel ข้อความถูกแทนที่ในไฟล์จริง รวมถึงข้อความที่ลบด้วย track changes และเซลล์ที่ซ่อน จากนั้นตรวจไฟล์ใหม่อีกรอบก่อนแนบ

รูปภาพและ PDF สแกน: เปิด "อ่านข้อความในรูปภาพ (OCR)" ใน popup (ปิดอยู่ตอนติดตั้ง) เพื่ออ่านข้อความไทยและอังกฤษในรูปด้วย OCR ในเครื่อง ข้อมูลประมาณ 8 MB มากับส่วนขยาย ไม่ต้องดาวน์โหลด อ่านลายมือไม่ได้ รูปภาพที่ฝังในไฟล์ Word/Excel และไฟล์ .doc/.xls รุ่นเก่ายังไม่ถูกตรวจ ซึ่งจะแจ้งให้ทราบ

บน Facebook, Instagram และ Messenger (เว็บ)
คนอ่านโพสต์ ไม่ใช่ AI SendSure จึงปิดบางส่วน เช่น xxx-xxx-0142 หรือ s***@example.com และเตือนเฉพาะข้อมูลร้ายแรง ไม่ถามเรื่องชื่อเพื่อนที่แท็ก หรือชื่อร้าน

ควบคุมได้ตามต้องการ
หยุดชั่วคราว 10 นาทีด้วย Alt+Shift+S ปิดเป็นรายเว็บ คลิกขวาที่ข้อความที่เลือกเพื่อตรวจบนหน้าไหนก็ได้ เลือกแทนด้วยค่าปลอมที่ดูสมจริงแทนรหัส [TAG] ดูสรุปของสัปดาห์ (นับอย่างเดียว เก็บในเครื่อง) และสลับหน้าจอเป็นภาษาอังกฤษได้

สำหรับทีมและองค์กร (ไม่บังคับ แผนชำระเงิน)
เพิ่มกฎที่องค์กรเท่านั้นรู้ว่าสำคัญ เช่น ชื่อโครงการลับ รูปแบบเลขพนักงาน หรือ regex แล้วแจกให้ทุกเครื่องผ่านคอนโซลหรือ Chrome enterprise policy การใช้ส่วนขยายเองไม่ต้องมีบัญชีและไม่เสียค่าใช้จ่าย

ความเป็นส่วนตัว
• ข้อความ ไฟล์ และข้อมูลที่ตรวจพบถูกประมวลผลในเบราว์เซอร์ของคุณเท่านั้น เราไม่ได้รับและไม่เห็นข้อมูลเหล่านี้
• ไม่มีบัญชี ไม่มีระบบวิเคราะห์ ไม่มีโฆษณา ไม่ขายข้อมูล
• ตารางจับคู่รหัสกับค่าจริงอยู่ในหน่วยความจำของเบราว์เซอร์และหายเมื่อปิดเบราว์เซอร์
• การเชื่อมต่อเครือข่ายมีเพียงสองอย่าง: ดาวน์โหลดไฟล์โมเดล AI ครั้งเดียวจาก Hugging Face ก็ต่อเมื่อคุณเปิดโมเดล AI เอง (ประมาณ 0.8–0.9 GB) โดยไม่ส่งข้อความหรือข้อมูลของคุณ และ (เฉพาะแผน Team ที่ใส่คีย์ใบอนุญาต) การรับกฎขององค์กร ถ้าไม่มีคีย์ใบอนุญาต ส่วนขยายจะไม่ติดต่อเราเลย
• นโยบายความเป็นส่วนตัวฉบับเต็ม: ดูลิงก์ในหน้านี้

เว็บที่รองรับ
ChatGPT, Claude, Gemini, Microsoft Copilot, Perplexity, DeepSeek, Facebook, Instagram และ Messenger (บนเว็บในคอมพิวเตอร์ ใช้ในแอปมือถือไม่ได้ เพราะ Chrome บนมือถือไม่รองรับส่วนขยาย) ทำงานบน Google Chrome และ Microsoft Edge

ควรรู้
• ไม่มีระบบตรวจจับใดแม่นยำ 100% ดูหน้าสรุปทุกครั้งก่อนยืนยัน และติ๊กออกรายการที่จับผิดได้
• OCR อ่านลายมือและรูปถ่ายที่เอียงหรือเบลอมากไม่ได้
• ชื่อภาษาไทยที่ไม่มีคำนำหน้าอาจจับไม่ได้หากไม่มีบริบท
• เว็บเหล่านี้เปลี่ยนหน้าตาบ่อย ปุ่ม "ทดสอบ" ใน popup ตรวจว่า SendSure ยังทำงานบนหน้าเว็บนั้นได้ โดยใช้ข้อมูลปลอมและไม่ส่งอะไรออกไป
• หน้าจอของส่วนขยายเป็นภาษาไทย สลับเป็นภาษาอังกฤษได้ใน popup
• SendSure ไม่เกี่ยวข้องกับ OpenAI, Anthropic, Google หรือ Meta ชื่อบริการเป็นของเจ้าของแต่ละราย
```

### English (`en`)

```
SendSure checks what you type, paste or attach on AI chat sites, and what you are about to post on social media, and hides personal data before it leaves your browser. Everything runs on your device. No sign-up.

Why
People paste real data into AI chats without thinking: patient records, CVs, bank slips, customer lists. Most leak-prevention tools are built for English and miss what is specifically Thai. SendSure is built to recognise Thai data.

What it catches
• Thai national ID numbers (13 digits, checksum verified), Thai mobile numbers, emails, bank account numbers, credit cards, passport numbers
• Names with titles (นาย, นาง, นางสาว, ranks), Thai addresses, licence plates, hospital HN/AN numbers, LINE IDs
• Passwords and API keys (these cannot be sent as they are)
• An optional on-device AI model (off after install) that helps with English names and patterns the rules do not know

How it works
1. Check before sending: every time you paste, press Enter or attach a file, SendSure checks it on your device before the website gets it.
2. Ask once: if it finds personal data, a summary lets you choose which items to replace with placeholders. Items you keep are sent as they are and not asked about again in that chat.
3. Placeholders: real values become placeholders like [PERSON_1] and [PHONE_1]. The same value keeps the same placeholder for the whole conversation, so the AI still understands who is who.
4. See the real values only on your screen: point at a placeholder in the AI's answer to see the real value in a SendSure box. The real value is never written into the web page.
5. Check again after sending: if a real value shows up on the page, you are warned straight away.

Attachments
SendSure holds back PDF, Word (.docx), Excel (.xlsx) and text files (txt, csv, md, json) before the website receives them and shows a preview with black bars or boxes over everything it will hide. Choose "Hide and attach" to attach a file of the same type with the data removed. In a PDF, pages that contain data are redrawn as images, so the real values are gone from the file itself, not just covered by a box over text that can still be copied out. In Word and Excel the text is replaced inside the file, including text deleted with tracked changes and hidden cells. The new file is then checked again before it is attached.

Pictures and scanned PDFs: turn on "Read text in pictures (OCR)" in the popup (off after install) to read Thai and English text in pictures with on-device OCR. The data (about 8 MB) ships inside the extension, so nothing is downloaded. It cannot read handwriting. Pictures embedded inside Word/Excel files and old .doc / .xls files are not checked yet, and SendSure tells you so.

On Facebook, Instagram and Messenger (web)
People read your post, not an AI, so SendSure masks part of a value (xxx-xxx-0142, s***@example.com) and warns only about serious data. It does not ask about tagged friends' names or shop names.

In your control
Pause for 10 minutes with Alt+Shift+S, switch single sites off, right-click selected text to check it on any page, replace with realistic made-up values instead of [TAG]s, see a weekly summary (counts only, stored on your device), and switch the screens to English.

For teams and organisations (optional, paid plans)
Add rules only your organisation knows matter, such as secret project names, employee ID formats or regular expressions, and deliver them to every device from the console or by Chrome enterprise policy. Using the extension on your own needs no account and costs nothing.

Privacy
• The text, files and detected data are processed in your browser only. We never receive or see them.
• No account, no analytics, no ads, no selling of data.
• The placeholder-to-value table lives in browser memory and is cleared when the browser closes.
• Only two kinds of network connection: a one-time download of the AI model files from Hugging Face, only if you turn the AI model on yourself (about 0.8–0.9 GB), which carries none of your text or data; and, only on a Team plan with a licence key, fetching your organisation's rules. Without a licence key the extension never contacts us.
• Full privacy policy: see the link on this page.

Supported sites
ChatGPT, Claude, Gemini, Microsoft Copilot, Perplexity, DeepSeek, Facebook, Instagram and Messenger (desktop web only; Chrome on phones does not support extensions). Works in Google Chrome and Microsoft Edge.

Good to know
• No detection is 100% accurate. Always read the summary before you confirm, and untick anything it got wrong.
• OCR cannot read handwriting or very tilted or blurred photos.
• Thai names without a title can be missed when there is no context.
• These websites change often. The popup's "Test" button checks that SendSure still works on the page you are on, using made-up data and sending nothing.
• The extension's screens are in Thai by default; switch to English in the popup.
• SendSure is not affiliated with OpenAI, Anthropic, Google or Meta. Product names belong to their owners.
```

---

## 3. Single purpose

Paste into "Single purpose description":

> SendSure has one purpose: to find personal data (Thai and English) in what the user types, pastes or attaches on supported AI chat sites and social sites, and to hide it before it is sent, by replacing it with placeholders or masking part of it. Everything else in the extension supports that purpose: the review window where the user chooses what to hide, showing the real values back to the user on their own screen, checking PDF and text attachments, the optional on-device model that improves detection, and (for paid Team plans) delivering the organisation's own rules.

Thai (if the dashboard asks per locale):

> SendSure มีวัตถุประสงค์เดียว คือหาข้อมูลส่วนตัว (ไทยและอังกฤษ) ในสิ่งที่ผู้ใช้พิมพ์ วาง หรือแนบบนเว็บแชต AI และเว็บโซเชียลที่รองรับ แล้วปิดข้อมูลนั้นก่อนส่ง โดยแทนด้วยรหัสหรือปิดบางส่วน ส่วนอื่นของส่วนขยายทั้งหมดสนับสนุนวัตถุประสงค์นี้ ได้แก่ หน้าสรุปให้ผู้ใช้เลือกรายการที่จะปิด การแสดงค่าจริงกลับบนจอของผู้ใช้เอง การตรวจไฟล์แนบ PDF และไฟล์ข้อความ โมเดล AI ในเครื่องที่ช่วยให้จับได้แม่นขึ้น และ (สำหรับแผน Team) การส่งกฎขององค์กรถึงเครื่องสมาชิก

---

## 4. Permission justifications ("Privacy practices" tab)

Manifest as built (`.output/chrome-mv3/manifest.json`, 0.2.0): `permissions: ["storage", "offscreen", "alarms", "contextMenus"]`, sixteen `host_permissions`,
one content script (the same thirteen site patterns, `document_idle`), CSP `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`,
`storage.managed_schema`, one keyboard command (`toggle-protection`, Alt+Shift+S, no permission needed), cross-origin isolation for the extension's own pages
(`cross_origin_embedder_policy` / `cross_origin_opener_policy`, so the on-device model can use several threads; it does not affect websites or the content script).
The Edge build has the identical manifest.

### Permissions

**`storage`**
> Stores the user's settings, the organisation rules and Team licence (`chrome.storage.local`), a local list of the last 500 "what was hidden" counters (types and counts, no content), and the placeholder-to-value table in `chrome.storage.session`, which Chrome clears when the browser closes. It also reads rules and the licence that an administrator pushes by Chrome enterprise policy (`chrome.storage.managed`). Nothing in storage is sent to us.

**`offscreen`** (reason `WORKERS`)
> The service worker cannot run the on-device detection model (ONNX Runtime, WebAssembly/WebGPU, needs Workers) or read and render PDF attachments and run the optional on-device OCR (pdf.js, canvas and WebAssembly workers need a DOM). An offscreen document does these, so that the user's text and files are processed inside the browser and never sent to a server. It is created only when needed and closed when the AI model is turned off.

**`contextMenus`** (new in 0.2.0)
> Adds one item, "Check selected text with SendSure", to the right-click menu when text is selected. Choosing it opens a small SendSure window that shows what SendSure would find in that text and lets the user copy a redacted version. The text is passed to the window through `chrome.storage.session` under a random key, read once and removed; it is never put in a URL and never leaves the device. This permission shows no warning at install.

**`alarms`**
> One repeating alarm (every 6 hours) used only by Team plans: when the user or their administrator has set a licence key, it refreshes the organisation's rules. Without a licence key it does nothing and the extension makes no network call.

### Host permissions

The content script on these sites is what does the product's single purpose: it listens for paste, Enter, the send/post button and attachments in the message box, checks the text on-device, and changes it only after the user confirms.

| Host | Justification |
|---|---|
| `https://chatgpt.com/*`, `https://chat.openai.com/*` | Supported AI chat site (ChatGPT). Reads the message box, pasted text and attachments to check them before they are sent, and reads displayed messages to show real values for placeholders and to warn if a real value was sent. |
| `https://claude.ai/*` | Same, for Claude. |
| `https://gemini.google.com/*` | Same, for Gemini. |
| `https://copilot.microsoft.com/*` | Same, for Microsoft Copilot (new in 0.2.0). |
| `https://www.perplexity.ai/*`, `https://perplexity.ai/*` | Same, for Perplexity (new in 0.2.0). |
| `https://chat.deepseek.com/*` | Same, for DeepSeek (new in 0.2.0). |
| `https://www.facebook.com/*`, `https://web.facebook.com/*`, `https://m.facebook.com/*` | Supported social site, "social mode": checks what the user is about to post, comment or send, and masks part of serious data (ID numbers, phone numbers, addresses, card numbers) before posting. |
| `https://www.instagram.com/*` | Same, for Instagram posts, comments and messages. |
| `https://www.messenger.com/*` | Same, for Messenger. |
| `https://huggingface.co/*`, `https://*.huggingface.co/*`, `https://*.hf.co/*` | One-time download (then cached) of the open detection model's weight files (`openai/privacy-filter`, pinned revision) when the optional AI layer is on. `hf.co` and its subdomains are where Hugging Face serves the large files. The requests carry no user text or data. A user can point the extension at their own mirror (HTTPS or localhost only). |

Notes for the reviewer field:
- No host permission is requested for SendSure's own API. Team-plan calls use CORS, answered only for the extension's own origin.
- The fonts the review window uses are shipped in the package; `web_accessible_resources` exposes only `fonts/*.woff2`, only to the nine site patterns above, with dynamic URLs.
- Not requested, on purpose: `tabs`, `activeTab`, `scripting`, `clipboardRead`, `clipboardWrite`, `webRequest`, `cookies`, `history`, `declarativeNetRequest`, `<all_urls>`. Paste is read from the page's own paste event, not the clipboard API.

### Remote code

> **No.** All JavaScript and WebAssembly (the detection engine, ONNX Runtime and pdf.js) is in the package. `'wasm-unsafe-eval'` is in the extension-pages CSP only so that the bundled ONNX Runtime can compile its bundled WebAssembly. The model weight files downloaded from Hugging Face are data, not code.

---

## 5. Data usage disclosure ("Privacy practices" tab)

### Privacy policy URL

`https://sendsure.example/legal/privacy/` (placeholder: use the real domain, see "Fix before submitting" 3). Thai is the primary language of the
policy, English at `/en/legal/privacy/`. Section "Chrome Web Store disclosure" (`#cws`) holds the statements below.

### What the extension handles, and whether that counts as "collected"

Chrome counts data as collected when it leaves the user's device. The policy says what the extension reads stays on the device:

> SendSure handles "website content" and "personally identifiable information" only on the device, for its single purpose of protecting personal data before it is sent. (Privacy Policy, Chrome Web Store disclosure)

| Data type (dashboard checkbox) | Tick? | Why, matching the policy |
|---|---|---|
| Personally identifiable information | **No** | Read on-device to find and hide it; never transmitted. (Policy: "Processed on your device only"; "no text, file or detected value is sent to us or to anyone else".) |
| Health information | **No** | Same: a hospital number in a prompt is checked locally, never sent. |
| Financial and payment information | **No** | Same (card and account numbers are checked locally). The website's Stripe payments are outside the extension. |
| Authentication information | **Yes**, Team plan only | The Team licence key is sent to SendSure's API to fetch the organisation's rules (policy: "sending only the licence key and a random install id"). Not sent without a key. |
| Personal communications | **No** | Chat and post text is read on-device only. |
| Location | **No** | |
| Web history | **No** | The extension does not read or send browsing history; site names are kept only in the local counter list. |
| User activity | **Yes**, Team plan with stats on only | If the organisation's admins turn stats on, a date, a data type and a count (for example "14 Dec · phone numbers · 3") and a random install id are sent. No content, no site names, nothing that identifies a person (policy: "These stats contain no text…"). Default is off. |
| Website content | **No** | The text on supported pages is read on-device to do the single purpose; never transmitted. |

If you would rather declare everything the extension *reads* (some developers over-declare to avoid a review question), also tick Personally
identifiable information and Website content. The policy's CWS section already says both are handled only on the device, so ticking them
stays consistent with it. The recommendation above follows Chrome's definition of "collect".

### Certifications (tick all three; each matches the policy)

- I do not sell or transfer user data to third parties, outside of the approved use cases. (Policy: "This data is not sold, not transferred to third parties".)
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose. (Policy: "not used for purposes unrelated to that single purpose".)
- I do not use or transfer user data to determine creditworthiness or for lending purposes. (Policy: "not used to determine creditworthiness or for lending".)

### Limited Use statement (as in the policy)

> The use of information received through Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

### What the network does (for the reviewer notes)

1. Always, only when the AI layer is on (default): the model's weight files from Hugging Face, once, then cached. Hugging Face sees an ordinary
   connection (IP address) under its own policy. No user text.
2. Only with a Team licence key: HTTPS to SendSure's API to fetch rules, and, if the admins enable stats, to send counts. Without a key: no connection to SendSure at all.
3. Chrome opens the "sorry to see you go" page on our site on uninstall (`setUninstallURL`, no identifier in the address); the extension sends nothing itself.

---

## 6. Notes for the reviewer ("Test instructions")

> No account or sign-in is needed. To try it:
> 1. Install the extension and open https://chatgpt.com (any supported site works; ChatGPT needs the reviewer's own login).
> 2. Click the SendSure toolbar icon and press "ทดสอบ" (Test). This runs a check on the open page with made-up data and sends nothing.
> 3. Or type or paste this fabricated text into the message box and press Enter:
>    `ผู้ป่วย นายสมชาย ใจดี เลขบัตรประชาชน 1-1037-02071-81-1 โทร 081-555-0142 อีเมล somchai.j@example.com`
>    A review window lists four items and what the AI would receive (`[PERSON_1]`, `[THAI_ID_1]`, `[PHONE_1]`, `[EMAIL_1]`). Confirm, then point at a placeholder in the answer.
> 4. The first run downloads the optional AI model (about 0.8–0.9 GB from Hugging Face) in the background. The rule-based detection above works immediately, without it.
> 5. Team features need a licence key and are not needed to review the extension. (A production test licence key can be provided on request: add one here at submission time.)
>
> The interface is in Thai. All example data is fabricated: the ID number passes the checksum but belongs to no one; the phone number and email are fictional.

---

## 7. Screenshots (1280×800, `docs/store/screenshots/`)

Eight 24-bit PNGs without alpha, exactly 1280×800, in two sets: Thai interface (`docs/store/screenshots/`) and English interface (`docs/store/screenshots/en/`, for the English listing). The store shows at most five: use 01 to 05; 06 to 08 are alternates. They are the real extension (the e2e build, which is the production build with an open
shadow root so the browser test driver can reach it), running on two **generic mock pages** in `docs/store/mock-pages/`. The pages carry
no site logos or branding and say "หน้าตัวอย่างสำหรับภาพหน้าจอ" ("demo page for screenshots") in the corner.
They only answer on the real hostnames because the extension's content script matches those hosts; nothing was loaded from the real sites.

| # | File | Shows | Thai caption | English caption |
|---|---|---|---|---|
| 1 | `01-review.png` | The review window after typing a prompt: four items found, the placeholders, the exact text the AI would receive, "AI ready · CPU". | ตรวจก่อนส่ง เลือกได้ว่าจะปิดข้อมูลอะไร | Check before sending. You choose what to hide |
| 2 | `02-placeholders.png` | The chat after confirming: the AI answered using only placeholders; pointing at `[PERSON_1]` shows the real name in SendSure's own box, with a copy button. | AI เห็นแค่รหัส คุณดูค่าจริงได้บนจอตัวเอง | The AI only sees placeholders. You see the real values on your own screen |
| 3 | `03-pdf.png` | A PDF attachment held back before the page gets it: six items, the real page with black bars, "Hide 6 items and attach". | ปิดข้อมูลใน PDF ก่อนแนบ ค่าจริงหายจากไฟล์ | Hide data in PDFs before attaching. The real values leave the file |
| 4 | `04-social.png` | Social mode: a post with a phone number and email; masked as `xxx-xxx-0142` and `s***@example.com`. | ปิดบางส่วนก่อนโพสต์บนโซเชียล | Mask part of it before you post on social media |
| 5 | `05-popup.png` | The popup, top and scrolled: counters, the pause and per-site controls, "this week", "AI ready · CPU", the self-test button, the data types, the toggles. | ควบคุมได้เอง หยุดได้ และไม่ต้องมีบัญชี | In your control: pause any time, no account needed |
| 6 | `06-word.png` | A Word file held back: a text preview with a chip over every finding, and where each one is (paragraph, header). Alternate. | ตรวจไฟล์ Word และ Excel ด้วย | Word and Excel files are checked too |
| 7 | `07-ocr.png` | A picture read by on-device OCR, with black boxes over the findings. Alternate. | อ่านข้อความในรูปภาพในเครื่อง (ตัวเลือก) | Reads text in pictures on your device (optional) |
| 8 | `08-welcome.png` | The first-run welcome page: the real review window on a made-up message, in a pretend chat. Alternate. | ลองก่อนใช้จริง ด้วยข้อมูลปลอม | Try it first, with made-up data |

**All data in the images is fabricated.** The only personal-looking values are: the name นายสมชาย ใจดี, the Thai ID `1-1037-02071-81-1`
(passes the checksum, belongs to no one; the same fixture as `tests/fixtures/make-pdfs.mjs`), the phone `081-555-0142` (a 555-style number),
the email `somchai.j@example.com` (reserved example domain), and the fixture PDF `tests/fixtures/patient-th.pdf`. The popup's counter ("4 items") comes from
the same runs. Nothing is taken from a real account, site or person.

Regenerate (needs `npm run eval:ml` once so the model is cached; needs a build that includes the CPU fix, which this branch does):

```bash
npx wxt build --mode e2e
node scripts/store-screenshots.mjs          # writes docs/store/screenshots/*.png
STORE_ML=0 node scripts/store-screenshots.mjs   # same, with the AI model off (no model needed, no PR #4 needed)
EXT_DIR=/path/to/chrome-mv3-e2e node scripts/store-screenshots.mjs   # screenshot another build
```

Order in the dashboard: 1, 2, 3, 4, 5 (the first is the one shown most prominently). English set: `STORE_LANG=en node scripts/store-screenshots.mjs`.

---

## 8. Pre-submission checklist

- [ ] "Fix before submitting" items 1–7 done or decided
- [ ] `npm run build && npm run zip`; load the zip unpacked; run the popup self-test on each real site you list
- [ ] Production licence key in `PRODUCTION_KEYS`, server `LICENSE_SIGNING_KEY` matches (`docs/LAUNCH.md` §1)
- [ ] Privacy policy live at the URL above, lawyer-reviewed, DRAFT marker removed, matches section 5 (including the default-on model)
- [ ] Support email and website set in the dashboard (the real ones, not `@sendsure.example`)
- [ ] Re-run the screenshots from the exact build you submit
- [ ] After approval: extension ID → `site/config.ts`, `EXTENSION_ORIGINS`, admin guide policy examples

---

## 9. Microsoft Edge Add-ons

Edge is Chromium: `npm run build:edge` and `npm run zip:edge` give the same Manifest V3 package as Chrome (the two `manifest.json` files are identical), so
everything above applies unchanged: the descriptions (section 2), the single purpose (3), every permission and host permission (4), the data-usage answers
(5), the screenshots (7). Differences in the Partner Center form:

- **Account:** a Microsoft Partner Center developer account (free). Upload `.output/sendsure-<version>-edge.zip`.
- **Fields to check there** (from memory of the form, not verified here): a 300×300 logo (not produced yet), the screenshots (1280×800 works), category, search terms,
  support contact, the privacy policy URL (same as section 5), and "notes for certification": reuse section 6, and say the interface is in Thai.
- **Extension ID:** Edge gives its own. Add `chrome-extension://<edge id>` to `EXTENSION_ORIGINS` next to the Chrome one (comma-separated), and put it in the
  policy examples in the admin guide.
- **Enterprise policy:** Edge reads managed storage (licence, rules, `apiBase`) from its own policy locations, see the README's Edge section. Not verified against a real Edge here.
- **Minimum version:** Edge 137 or later, like Chrome (licence signatures use the browser's Ed25519).

What was and was not tested for Edge: the whole browser test suite runs against the Edge build (`npm run test:e2e:edge`), but in Playwright's Chromium, which is Edge's engine,
not Microsoft Edge itself. Not tested: Edge itself, the WebGPU model path, Enhanced Security Mode, and the real Add-ons review.
