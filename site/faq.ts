/**
 * FAQ content, shared by the pages and by the build (which turns it into FAQPage structured data, so the markup
 * always matches what visitors read).
 */
export interface FaqItem {
  q: { th: string; en: string };
  a: { th: string; en: string };
  /** A link appended after the answer on the page (and its label added to the structured-data answer). */
  link?: { href: string; label: { th: string; en: string } };
}

export const HOME_FAQ: FaqItem[] = [
  {
    q: { th: 'ใช้ฟรีไหม?', en: 'Is it free?' },
    a: { th: 'ฟรี ไม่ต้องสมัคร และโค้ดเปิดให้ดูบน GitHub ทุกอย่างที่ส่วนขยายทำได้ใช้ฟรีตลอด แผนแบบชำระเงินสำหรับองค์กรเพิ่มคอนโซลกลางสำหรับจัดการกฎของทีม', en: 'Yes, with no sign-up, and the code is open on GitHub. Everything the extension does stays free. Paid plans for organisations add a central console for managing team rules.' },
  },
  {
    q: { th: 'ต้องดาวน์โหลดโมเดล AI ไหม?', en: 'Do I need to download the AI model?' },
    a: { th: 'ไม่ต้อง กฎภาษาไทยทำงานทันทีโดยไม่ต้องดาวน์โหลดอะไร โมเดล AI (ประมาณ 800 MB) เป็นตัวเสริมที่เลือกเปิดได้ ดาวน์โหลดครั้งเดียวแล้วอยู่ในเครื่องของคุณ', en: 'No. The Thai rules work instantly with no download. The AI model (about 800 MB) is an optional extra you can switch on; it downloads once and stays on your device.' },
  },
  {
    q: { th: 'ใช้ได้กับเว็บไหนบ้าง?', en: 'Which sites does it work on?' },
    a: { th: 'ChatGPT, Claude, Gemini, Microsoft Copilot, Perplexity และ DeepSeek บน Google Chrome และ Microsoft Edge และตรวจก่อนโพสต์บน Facebook, Instagram และ Messenger บนเว็บ สามเว็บหลังสุด (Copilot, Perplexity, DeepSeek) ทดสอบบนหน้าจำลองเท่านั้น ดูสถานะจริงที่หน้า “เว็บที่รองรับ” ถ้าเว็บเปลี่ยนหน้าตา ปุ่ม “ทดสอบ” ในส่วนขยายจะบอกได้ว่า SendSure ยังทำงานอยู่ไหม', en: 'ChatGPT, Claude, Gemini, Microsoft Copilot, Perplexity and DeepSeek in Google Chrome and Microsoft Edge, and posts on Facebook, Instagram and Messenger on the web. The last three AI sites (Copilot, Perplexity, DeepSeek) were tested on mock pages only: see the Supported sites page for the real status. If a site changes its layout, the Test button in the extension tells you whether SendSure still works there.' },
  },
  {
    q: { th: 'ข้อมูลของฉันไปไหน?', en: 'Where does my data go?' },
    a: { th: 'ไม่ไปไหน การตรวจ การแทนที่ และการสร้างไฟล์ที่ปิดข้อมูลแล้ว เกิดในเบราว์เซอร์ของคุณทั้งหมด', en: 'Nowhere. Checking, replacing and building redacted files all happen in your browser.' },
  },
  {
    q: { th: 'รูปภาพและ PDF สแกนล่ะ?', en: 'What about images and scanned PDFs?' },
    a: { th: 'อ่านได้ถ้าคุณเปิด “อ่านข้อความในรูปภาพ (OCR)” ใน popup (ปิดอยู่ตอนติดตั้ง) ใช้ OCR ภาษาไทยและอังกฤษที่อยู่ในส่วนขยายและทำงานในเครื่อง ไม่ส่งรูปไปไหน ข้อมูลขนาดประมาณ 8 MB ไม่ต้องดาวน์โหลด ได้ไฟล์ที่เผาแถบดำลงไปแล้ว อ่านลายมือและรูปถ่ายเอียงมากไม่ได้ ถ้าปิดอยู่ SendSure จะบอกว่าไฟล์ยังไม่ได้ตรวจ', en: 'Yes, if you turn on “Read text in pictures (OCR)” in the popup (it is off after install). It uses Thai and English OCR that ships inside the extension and runs on your device; pictures go nowhere. The data is about 8 MB and nothing is downloaded. You get a file with black boxes burned in. It can’t read handwriting or very tilted photos. While it is off, SendSure tells you the file wasn’t checked.' },
  },
  {
    q: { th: 'Word และ Excel ล่ะ?', en: 'What about Word and Excel?' },
    a: { th: 'ตรวจ .docx และ .xlsx ได้ (เนื้อหา ส่วนหัว/ท้ายกระดาษ ข้อความที่ลบด้วย track changes ทุกเซลล์) แล้วแนบไฟล์ชนิดเดิมที่ปิดข้อมูลแล้ว ตรวจซ้ำก่อนแนบ รูปภาพ แผนภูมิ และลิงก์ในไฟล์ยังไม่ถูกตรวจ และไฟล์เก่า .doc/.xls ยังไม่รองรับ', en: 'Yes for .docx and .xlsx (body, headers and footers, text deleted with tracked changes, every cell). SendSure attaches a redacted file of the same type, checked again first. Pictures, charts and link targets inside the file are not checked, and old .doc / .xls files are not supported.' },
  },
];

export const PRICING_FAQ: FaqItem[] = [
  {
    q: { th: 'ทำไมแบบฟรีถึงฟรีตลอดไป?', en: 'Why is Free free forever?' },
    a: { th: 'การตรวจทั้งหมดเกิดในเครื่องของคุณ เราจึงไม่มีค่า server สำหรับสิ่งนี้ สิ่งที่ส่วนขยายทำได้วันนี้จะใช้ฟรีต่อไป แผนแบบชำระเงินขายเฉพาะสิ่งใหม่ที่ต้องมี server คือคอนโซล การส่งกฎ และสถิติ', en: 'All checking happens on your device, so it costs us no servers. Everything the extension does today stays free. Paid plans sell only new things that need a server: the console, rule syncing and stats.' },
  },
  {
    q: { th: 'คอนโซลเห็นข้อความของพนักงานไหม?', en: 'Can the console see what employees type?' },
    a: { th: 'ไม่เห็น ข้อความ ไฟล์ และค่าที่ตรวจพบไม่เคยถูกส่งออกจากเครื่อง ถ้าองค์กรเปิดสถิติ จะส่งเฉพาะประเภทข้อมูลและจำนวน เช่น “เบอร์โทร: 3” ไม่มีเนื้อหาใดๆ', en: 'No. Text, files and detected values never leave the device. If your organisation turns stats on, only the data type and a count are sent, like “phone: 3”, never any content.' },
  },
  {
    q: { th: 'ถ้าไม่ต่ออายุ จะเกิดอะไรขึ้น?', en: 'What happens if we don’t renew?' },
    a: { th: 'เฉพาะฟีเจอร์ของ Team หยุดทำงาน การตรวจและกฎในเครื่องทำงานต่อตามปกติ ไม่มีวันไหนที่ SendSure หยุดปกป้องข้อมูลเพราะเรื่องใบอนุญาต', en: 'Only Team features switch off. Checking and local rules keep working as before. SendSure never stops protecting data because of a licence.' },
  },
  {
    q: { th: 'จ่ายเงินแบบไหนได้บ้าง?', en: 'How can we pay?' },
    a: { th: 'บัตรเครดิต/เดบิต (ต่ออายุอัตโนมัติ) หรือพร้อมเพย์ (ชำระตามใบแจ้งหนี้แต่ละรอบ) Enterprise ชำระผ่านการโอนตามใบแจ้งหนี้ได้', en: 'Credit or debit card (renews automatically) or PromptPay (paid per invoice each period). Enterprise can pay by bank transfer against an invoice.' },
  },
  {
    q: { th: 'ยกเลิกหรือขอคืนเงินได้ไหม?', en: 'Can we cancel or get a refund?' },
    a: { th: 'ยกเลิกได้ทุกเมื่อ ใช้ได้จนจบรอบที่จ่ายแล้ว ดูรายละเอียดใน', en: 'Cancel any time and keep access until the end of the paid period. See the' },
    link: { href: '/legal/refund/', label: { th: 'นโยบายการคืนเงิน', en: 'refund policy' } },
  },
];
