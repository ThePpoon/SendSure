import { type ReactNode } from 'react';
import { useLang, useT } from '../../i18n';
import { ApiError } from './client';

/** Small pieces shared by the console's tabs. */

export function useErrorText() {
  const t = useT();
  return (e: unknown): string => {
    const code = e instanceof ApiError ? e.message : 'unknown';
    const map: Record<string, string> = {
      network: t('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'Couldn’t reach the server'),
      sign_in_required: t('กรุณาเข้าสู่ระบบอีกครั้ง', 'Please sign in again'),
      forbidden: t('คุณไม่มีสิทธิ์ทำรายการนี้', 'You don’t have permission to do this'),
      plan_required: t('ต้องมีแผน Team ที่ใช้งานอยู่', 'This needs an active Team plan'),
      no_seats_left: t('ที่นั่งเต็มแล้ว เพิ่มที่นั่งในหน้าการชำระเงิน', 'No seats left. Add seats on the Billing page'),
      already_invited: t('ส่งคำเชิญถึงอีเมลนี้แล้ว', 'This email already has an open invite'),
      invalid_email: t('อีเมลไม่ถูกต้อง', 'That email isn’t valid'),
      invite_expired: t('คำเชิญนี้หมดอายุหรือถูกใช้แล้ว', 'This invite has expired or was already used'),
      invite_other_email: t('คำเชิญนี้ส่งถึงอีเมลอื่น ให้เข้าสู่ระบบด้วยอีเมลที่ได้รับคำเชิญ', 'This invite is for a different email. Sign in with the invited address'),
      billing_details_required: t('กรอกชื่อและที่อยู่สำหรับออกใบเสร็จก่อน', 'Fill in the billing name and address first'),
      seats_below_members: t('จำนวนที่นั่งต้องไม่น้อยกว่าสมาชิกและคำเชิญที่ค้างอยู่', 'Seats can’t be fewer than members plus open invites'),
      already_subscribed: t('องค์กรนี้มีแผนอยู่แล้ว', 'This organisation already has a plan'),
      payments_unavailable: t('ระบบชำระเงินยังไม่พร้อม', 'Payments aren’t available right now'),
      invalid_rules: t('มีกฎที่ใช้ไม่ได้ ดูรายละเอียดด้านล่าง', 'Some rules can’t be used. See below'),
      invalid_code: t('โค้ดต้องเป็น A–Z 0–9 - _ ยาว 3–40 ตัว', 'Codes are 3–40 characters: A–Z, 0–9, - and _'),
      stripe_error: t('Stripe ปฏิเสธคำขอ ตรวจ STRIPE_SECRET_KEY', 'Stripe refused the request. Check STRIPE_SECRET_KEY'),
      too_large: t('ข้อมูลใหญ่เกินไป', 'That’s too much data'),
      mfa_required: t('ต้องยืนยันตัวตนสองชั้นก่อน ออกจากระบบแล้วเข้าใหม่เพื่อกรอกรหัสจากแอป', 'Two-step sign-in is required. Sign in again and enter the code from your app'),
      reauth_required: t('ยืนยันตัวตนอีกครั้งด้วยรหัสจากแอป', 'Please confirm with a fresh code from your app'),
      trial_unavailable: t('องค์กรนี้มีแผนอยู่แล้ว จึงเริ่มทดลองใช้ไม่ได้', 'This organisation already has a plan, so a trial can’t start'),
      trial_used: t('องค์กรนี้เคยทดลองใช้แล้ว', 'This organisation has already used its trial'),
      trial_used_by_you: t('คุณเคยใช้สิทธิ์ทดลองกับอีกองค์กรหนึ่งแล้ว (ทดลองได้คนละหนึ่งครั้ง)', 'You’ve already used a trial for another organisation (one trial per person)'),
      trial_no_billing: t('ช่วงทดลองไม่มีการเรียกเก็บเงิน เลือกแผนเพื่อเปลี่ยนที่นั่ง', 'There’s no billing during the trial. Choose a plan to change seats'),
      cancelled: t('ยกเลิกแล้ว', 'Cancelled'),
      rate_limited: t('ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่', 'Too many attempts. Wait a bit and try again'),
      email_unconfirmed: t('ยังไม่ได้ยืนยันอีเมลนี้', 'This email address isn’t confirmed yet'),
      invalid_tax_id: t('เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก', 'The tax ID must be 13 digits'),
      invalid_billing_email: t('อีเมลรับใบเสร็จไม่ถูกต้อง', 'The receipts email isn’t valid'),
      confirmation_mismatch: t('ชื่อที่พิมพ์ไม่ตรงกับชื่อองค์กร', 'That doesn’t match the organisation’s name'),
      cancel_subscription_first: t('ต้องยกเลิกแผนก่อนจึงจะลบองค์กรได้', 'Cancel the plan before deleting the organisation'),
      last_owner: t('ต้องมีเจ้าของอย่างน้อยหนึ่งคน', 'An organisation needs at least one owner'),
    };
    return map[code] ?? t('เกิดข้อผิดพลาด ลองใหม่อีกครั้ง', 'Something went wrong. Please try again.');
  };
}

export function Msg({ kind, children }: { kind: 'ok' | 'err'; children: ReactNode }) {
  return (
    <p className={`form-msg ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}

export function useDate() {
  const { lang } = useLang();
  return (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Bangkok' }) : '—';
}
