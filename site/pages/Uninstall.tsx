import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SITE } from '../config';
import { useT } from '../i18n';
import { Page } from '../ui';

/**
 * Shown by Chrome after SendSure is uninstalled. Entirely optional and anonymous: a reason and a few words, sent
 * only when the person presses the button. No cookies, no identifiers in the address, nothing is collected on load.
 */
const REASONS = ['not_needed', 'too_many_prompts', 'broke_a_site', 'slow', 'found_alternative', 'privacy', 'other'] as const;

export default function Uninstall() {
  const t = useT();
  const label: Record<(typeof REASONS)[number], string> = {
    not_needed: t('ไม่ได้ใช้ AI แล้ว หรือไม่จำเป็น', 'I don’t need it any more'),
    too_many_prompts: t('ถามบ่อยเกินไป', 'It asked too often'),
    broke_a_site: t('ทำให้เว็บที่ใช้มีปัญหา', 'It broke a site I use'),
    slow: t('ช้าหรือหนักเครื่อง', 'It was slow or heavy'),
    found_alternative: t('เจอเครื่องมืออื่นที่ดีกว่า', 'I found something else'),
    privacy: t('กังวลเรื่องความเป็นส่วนตัว', 'I had a privacy concern'),
    other: t('เหตุผลอื่น', 'Something else'),
  };
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const token = useRef<Promise<string>>(Promise.resolve(''));
  useEffect(() => {
    // A signed "form loaded at" token (no cookie, no address kept), fetched when the page opens, like the contact form.
    token.current = fetch('/api/contact/token', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ token: string }>) : { token: '' }))
      .then((j) => j.token)
      .catch(() => '');
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState('sending');
    try {
      const body = { reason: f.get('reason') ?? 'other', comment: f.get('comment'), website: f.get('website'), token: await token.current };
      const r = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      setState(r.ok ? 'sent' : 'error');
    } catch {
      setState('error');
    }
  }

  return (
    <Page
      eyebrow={t('ลาก่อน', 'Goodbye')}
      title={t('เสียดายที่คุณไป', 'Sorry to see you go')}
      lead={t(
        'SendSure ถูกถอนการติดตั้งแล้ว ข้อมูลทั้งหมดที่เก็บไว้ในเบราว์เซอร์ถูกลบไปพร้อมกัน เรายังไม่เคยมีข้อมูลของคุณบนเซิร์ฟเวอร์เลย ถ้าอยากบอกเหตุผล ช่วยเราปรับปรุงได้ ไม่บอกก็ไม่เป็นไร',
        'SendSure has been uninstalled, and everything it kept in your browser went with it. We never had your data on a server. If you’d like to tell us why, it helps us improve. If not, that’s fine too.',
      )}
    >
      <div className="wrap narrow">
        {state === 'sent' ? (
          <p className="form-msg ok" role="status">
            {t('ขอบคุณ ได้รับแล้ว', 'Thank you, we got it.')}
          </p>
        ) : (
          <form className="form one" onSubmit={submit}>
            <fieldset className="field full">
              <legend>{t('เหตุผลหลัก (ไม่บังคับ)', 'Main reason (optional)')}</legend>
              {REASONS.map((r) => (
                <label key={r} className="check">
                  <input type="radio" name="reason" value={r} />
                  <span>{label[r]}</span>
                </label>
              ))}
            </fieldset>
            <div className="field full">
              <label htmlFor="fb-comment">{t('อยากบอกอะไรเพิ่มไหม (ไม่บังคับ)', 'Anything else? (optional)')}</label>
              <textarea id="fb-comment" name="comment" rows={4} maxLength={500} />
              <span className="hint">{t('ไม่ต้องใส่ชื่อ อีเมล หรือข้อมูลส่วนตัว เราไม่เก็บ IP หรือสิ่งที่ระบุตัวคุณ', 'Please don’t include your name, email or other personal details. We keep no IP address or anything that identifies you.')}</span>
            </div>
            <div aria-hidden="true" className="hp-field">
              <label htmlFor="fb-website">Website</label>
              <input id="fb-website" name="website" tabIndex={-1} autoComplete="off" />
            </div>
            <button className="btn btn-primary" type="submit" disabled={state === 'sending'}>
              {state === 'sending' ? t('กำลังส่ง…', 'Sending…') : t('ส่งความคิดเห็น', 'Send feedback')}
            </button>
            {state === 'error' && (
              <p className="form-msg err" role="alert">
                {t('ส่งไม่สำเร็จ ไม่เป็นไร ขอบคุณที่ลองแล้ว', 'Couldn’t send it. That’s fine, thanks for trying.')}
              </p>
            )}
          </form>
        )}
        <p className="hint">
          {t('ติดตั้งใหม่ได้เสมอที่', 'You can reinstall any time from the')} <a href={SITE.chromeWebStoreUrl.startsWith('http') && !SITE.chromeWebStoreUrl.includes('[') ? SITE.chromeWebStoreUrl : '/docs/install/'}>{t('หน้าติดตั้ง', 'install page')}</a>.
        </p>
      </div>
    </Page>
  );
}
