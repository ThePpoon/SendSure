// Builds the PDF fixtures with Chromium's own PDF printer (real embedded Thai fonts, like everyday PDFs).
// All data is fabricated: the ID passes the checksum but belongs to no one; 555 numbers are fictional.
//   node tests/fixtures/make-pdfs.mjs
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
const pdf = async (html, path) => {
  await page.setContent(`<html lang="th"><body style="font: 16px Tahoma, 'Leelawadee UI', sans-serif; padding: 40px">${html}</body></html>`);
  await page.pdf({ path, format: 'A4' });
};
await pdf(
  `<h1>ใบส่งตัวผู้ป่วย</h1>
   <p>ชื่อผู้ป่วย นายสมชาย ใจดี</p>
   <p>เลขบัตรประชาชน 1-1037-02071-81-1</p>
   <p>โทร 081-555-0142 อีเมล somchai.j@example.com</p>
   <p>อาการ: ไข้สูง 3 วัน</p>
   <div style="page-break-before: always"></div>
   <p>หน้า 2: ญาติ นางสาวมาลี ใจดี โทร 089-555-0199</p>`,
  'tests/fixtures/patient-th.pdf',
);
await pdf('<h1>รายงานยอดขายไตรมาส 3</h1><p>ยอดขายรวม 12.5 ล้านบาท เพิ่มขึ้น 8% จากไตรมาสก่อน</p>', 'tests/fixtures/clean-th.pdf');
// A "scan": the page is only a picture, no text layer.
await pdf(
  '<canvas id="c" width="600" height="200"></canvas><script>const g=document.getElementById("c").getContext("2d");g.font="40px sans-serif";g.fillText("1-1037-02071-81-1",20,100)</script>',
  'tests/fixtures/scan.pdf',
);
await browser.close();
console.log('PDF fixtures written');
