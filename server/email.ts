import type { DemoRequest } from './db';
import type { Env } from './env';

/**
 * Transactional email: welcome, invite, receipt, payment failed, expiring soon, plus the demo-request
 * notice to sales. Plain, bilingual by the organisation's language, every interpolated value escaped.
 * Sent with Resend; without RESEND_API_KEY (local dev) only the recipient and subject are logged.
 */

export interface Mail {
  to: string[];
  subject: string;
  html: string;
  text: string;
}

type Lang = 'th' | 'en';

export const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function money(minor: number, currency = 'thb'): string {
  const v = (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency.toLowerCase() === 'thb' ? `฿${v}` : `${v} ${currency.toUpperCase()}`;
}

export function dateText(iso: string | Date, lang: Lang): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Bangkok' });
}

/** One layout for every email: heading, paragraphs, an optional button. */
function layout(lang: Lang, heading: string, paras: string[], button?: { href: string; label: string }): { html: string; text: string } {
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;background:#f5f5f4;font-family:Helvetica,Arial,'Leelawadee UI',Tahoma,sans-serif;color:#0a0a0a">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">SendSure</p>
<div style="background:#fff;border:1px solid #e5e5e5;border-radius:14px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(heading)}</h1>
${paras.map((p) => `<p style="font-size:15px;line-height:1.7;margin:0 0 14px;color:#333">${esc(p)}</p>`).join('\n')}
${button ? `<p style="margin:22px 0 0"><a href="${esc(button.href)}" style="display:inline-block;background:#0a0a0a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">${esc(button.label)}</a></p>` : ''}
</div>
<p style="font-size:12px;color:#8a8a8a;margin:20px 4px 0">${lang === 'th' ? 'SendSure ไม่เคยเห็นข้อความหรือไฟล์ของคุณ อีเมลนี้เกี่ยวกับบัญชีและการชำระเงินเท่านั้น' : 'SendSure never sees your messages or files. This email is about your account and billing only.'}</p>
</div></body></html>`;
  const text = [heading, '', ...paras, ...(button ? ['', `${button.label}: ${button.href}`] : [])].join('\n');
  return { html, text };
}

const pick = <T>(lang: Lang, th: T, en: T) => (lang === 'th' ? th : en);

export const templates = {
  welcome(lang: Lang, orgName: string, consoleUrl: string) {
    const subject = pick(lang, `ยินดีต้อนรับสู่ SendSure — ${orgName}`, `Welcome to SendSure — ${orgName}`);
    return {
      subject,
      ...layout(
        lang,
        pick(lang, 'สร้างองค์กรเรียบร้อยแล้ว', 'Your organisation is ready'),
        pick(
          lang,
          [`องค์กร “${orgName}” พร้อมใช้งานในคอนโซลแล้ว`, 'ขั้นต่อไป: เลือกแผน Team เชิญสมาชิก และ (เร็วๆ นี้) จัดการกฎขององค์กรจากที่เดียว'],
          [`“${orgName}” is set up in the console.`, 'Next: choose the Team plan, invite your team and (soon) manage organisation rules in one place.'],
        ),
        { href: consoleUrl, label: pick(lang, 'เปิดคอนโซล', 'Open the console') },
      ),
    };
  },

  invite(lang: Lang, orgName: string, inviter: string, link: string) {
    return {
      subject: pick(lang, `${inviter} เชิญคุณเข้าร่วม ${orgName} บน SendSure`, `${inviter} invited you to ${orgName} on SendSure`),
      ...layout(
        lang,
        pick(lang, `คำเชิญเข้าร่วม ${orgName}`, `Join ${orgName}`),
        pick(
          lang,
          [`${inviter} เชิญคุณเข้าร่วมองค์กร “${orgName}” บน SendSure`, 'ลิงก์นี้ใช้ได้ 7 วัน และใช้ได้กับอีเมลนี้เท่านั้น'],
          [`${inviter} invited you to join “${orgName}” on SendSure.`, 'This link works for 7 days, and only for this email address.'],
        ),
        { href: link, label: pick(lang, 'รับคำเชิญ', 'Accept the invite') },
      ),
    };
  },

  receipt(lang: Lang, orgName: string, number: string, total: string, kind: 'tax_invoice' | 'receipt', link: string) {
    const doc = kind === 'tax_invoice' ? pick(lang, 'ใบเสร็จรับเงิน/ใบกำกับภาษี', 'receipt / tax invoice') : pick(lang, 'ใบเสร็จรับเงิน', 'receipt');
    return {
      subject: pick(lang, `${doc} ${number} — SendSure`, `Your ${doc} ${number} — SendSure`),
      ...layout(
        lang,
        pick(lang, 'ได้รับชำระเงินแล้ว ขอบคุณ', 'Payment received, thank you'),
        pick(
          lang,
          [`เราได้รับชำระ ${total} สำหรับ “${orgName}” แล้ว`, `เลขที่${doc}: ${number} ดูและพิมพ์เอกสารได้ในคอนโซล`],
          [`We received ${total} for “${orgName}”.`, `Your ${doc} number is ${number}. View and print it in the console.`],
        ),
        { href: link, label: pick(lang, `ดู${doc}`, `View ${doc}`) },
      ),
    };
  },

  paymentFailed(lang: Lang, orgName: string, amount: string, payUrl: string | null, graceEnd: Date) {
    return {
      subject: pick(lang, `ชำระเงินไม่สำเร็จ — ${orgName}`, `Payment failed — ${orgName}`),
      ...layout(
        lang,
        pick(lang, 'ชำระเงินไม่สำเร็จ', 'We couldn’t take your payment'),
        pick(
          lang,
          [
            `การชำระ ${amount} สำหรับ “${orgName}” ไม่สำเร็จ เราจะลองเรียกเก็บใหม่อัตโนมัติ`,
            `ฟีเจอร์ของแผน Team ยังใช้ได้ถึง ${dateText(graceEnd, lang)} หลังจากนั้นจะหยุดจนกว่าจะชำระ การปกป้องข้อมูลในเครื่องของทุกคนยังทำงานตามปกติ`,
          ],
          [
            `The payment of ${amount} for “${orgName}” didn’t go through. We’ll retry automatically.`,
            `Team features keep working until ${dateText(graceEnd, lang)}, then pause until payment. Everyone’s on-device protection keeps working regardless.`,
          ],
        ),
        payUrl ? { href: payUrl, label: pick(lang, 'อัปเดตการชำระเงิน', 'Update payment') } : undefined,
      ),
    };
  },

  expiringSoon(lang: Lang, orgName: string, periodEnd: string, reason: 'cancelled' | 'invoice', link: string) {
    return {
      subject: pick(lang, `แผน Team ของ ${orgName} จะสิ้นสุด ${dateText(periodEnd, lang)}`, `${orgName}’s Team plan ends ${dateText(periodEnd, lang)}`),
      ...layout(
        lang,
        pick(lang, 'แผนของคุณใกล้สิ้นสุด', 'Your plan ends soon'),
        reason === 'cancelled'
          ? pick(
              lang,
              [`แผน Team ของ “${orgName}” ถูกยกเลิกและจะสิ้นสุด ${dateText(periodEnd, lang)}`, 'ถ้าเปลี่ยนใจ กดต่ออายุในคอนโซลได้ก่อนวันนั้น ฟีเจอร์ฟรีใช้ได้ต่อตามปกติ'],
              [`“${orgName}”’s Team plan was cancelled and ends on ${dateText(periodEnd, lang)}.`, 'Changed your mind? Resume it in the console before then. Free features keep working.'],
            )
          : pick(
              lang,
              [`รอบถัดไปของ “${orgName}” เริ่ม ${dateText(periodEnd, lang)} ใบแจ้งหนี้พร้อมเพย์จะส่งให้ก่อนครบกำหนด`],
              [`“${orgName}”’s next period starts ${dateText(periodEnd, lang)}. A PromptPay invoice will be sent before it’s due.`],
            ),
        { href: link, label: pick(lang, 'เปิดคอนโซล', 'Open the console') },
      ),
    };
  },

  demoNotice(r: DemoRequest) {
    return {
      subject: `SendSure: ${r.topic} — ${r.name}${r.company ? ` (${r.company})` : ''}`,
      ...layout('en', `New ${r.topic} request`, [
        `From: ${r.name} <${r.email}>`,
        `Organisation: ${r.company ?? '—'} · size ${r.company_size ?? '—'}`,
        r.message,
      ]),
    };
  },
};

export async function sendMail(env: Env, mail: Mail, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!mail.to.length) return;
  if (!env.RESEND_API_KEY) {
    console.info(`[email not sent: no RESEND_API_KEY] to=${mail.to.join(',')} subject=${mail.subject}`);
    return;
  }
  const r = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM ?? 'SendSure <no-reply@sendsure.example>', to: mail.to, subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!r.ok) throw new Error(`email failed: ${r.status}`);
}
