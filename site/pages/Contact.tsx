import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SITE } from '../config';
import { useT } from '../i18n';
import { A, Page } from '../ui';

/**
 * Contact / demo request. POSTs JSON to SITE.contactEndpoint (the API stores it as a demo request and
 * tells sales). With no endpoint, or when the API can't be reached, it opens the visitor's mail app
 * with the message filled in instead.
 * Only what the visitor types here is sent, and only when they press the button.
 */
type Topic = 'demo' | 'team' | 'enterprise' | 'support' | 'other';
const TOPICS: Topic[] = ['demo', 'team', 'enterprise', 'support', 'other'];

export default function Contact() {
  const t = useT();
  const topicLabel: Record<Topic, string> = {
    demo: t('ขอเดโม', 'Request a demo'),
    team: t('แผน Team / ขอใช้ก่อนใคร', 'Team plan / early access'),
    enterprise: t('แผน Enterprise / ใบเสนอราคา', 'Enterprise / quote'),
    support: t('ปัญหาการใช้งาน', 'Help using SendSure'),
    other: t('เรื่องอื่น', 'Something else'),
  };
  const [topic, setTopic] = useState<Topic>('demo');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'mailto' | 'error'>('idle');
  // Spam protection: a signed "form loaded at" token from the API. No cookie; the API keeps no IP addresses.
  const token = useRef<Promise<string>>(Promise.resolve(''));
  const fetchToken = () =>
    (token.current = fetch(`${SITE.contactEndpoint}/token`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ token: string }>) : { token: '' }))
      .then((j) => j.token)
      .catch(() => ''));
  useEffect(() => {
    if (SITE.contactEndpoint) void fetchToken();
  }, []);

  // ?plan=team from the pricing page. Read after hydration so the pre-rendered HTML stays identical.
  useEffect(() => {
    const p = new URLSearchParams(location.search).get('plan');
    if (p && (TOPICS as string[]).includes(p)) setTopic(p as Topic);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get('website')) return; // honeypot: people never fill this in
    const data = {
      topic,
      name: String(f.get('name') ?? '').trim(),
      email: String(f.get('email') ?? '').trim(),
      company: String(f.get('company') ?? '').trim(),
      size: String(f.get('size') ?? ''),
      message: String(f.get('message') ?? '').trim(),
    };
    if (SITE.contactEndpoint) {
      setState('sending');
      try {
        const send = async () => fetch(SITE.contactEndpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, token: await token.current }) });
        let r = await send();
        // The page was open a long time (or the token didn't load): get a fresh one and try once more.
        if (r.status === 400 && ((await r.clone().json().catch(() => ({}))) as { error?: string }).error === 'form_expired') {
          await fetchToken();
          r = await send();
        }
        if (r.ok) return setState('sent');
        if (r.status === 400) return setState('error');
      } catch {
        // no API here (static hosting): fall through to email
      }
    }
    const to = topic === 'team' || topic === 'enterprise' || topic === 'demo' ? SITE.salesEmail : SITE.contactEmail;
    const lines = [
      `${t('เรื่อง', 'Topic')}: ${topicLabel[topic]}`,
      `${t('ชื่อ', 'Name')}: ${data.name}`,
      `${t('อีเมล', 'Email')}: ${data.email}`,
      data.company ? `${t('องค์กร', 'Organisation')}: ${data.company}` : '',
      data.size ? `${t('จำนวนพนักงาน', 'Company size')}: ${data.size}` : '',
    ].filter(Boolean);
    const body = `${lines.join('\n')}\n\n${data.message}`;
    location.href = `mailto:${to}?subject=${encodeURIComponent(`SendSure: ${topicLabel[topic]}`)}&body=${encodeURIComponent(body)}`;
    setState('mailto');
  }

  return (
    <Page
      eyebrow={t('ติดต่อเรา', 'Contact')}
      title={t('คุยกับทีม SendSure', 'Talk to the SendSure team')}
      lead={t(
        'ขอเดโมสำหรับองค์กร สอบถามแผน Team หรือ Enterprise หรือแจ้งปัญหาการใช้งาน เราตอบกลับภายใน 1–2 วันทำการ',
        'Request a demo, ask about Team or Enterprise, or tell us about a problem. We reply within 1–2 business days.',
      )}
    >
      <div className="wrap form-grid">
        <form className="form" onSubmit={submit} noValidate={false}>
          <div className="field full">
            <label htmlFor="topic">{t('เรื่องที่ต้องการติดต่อ', 'What’s it about?')}</label>
            <select id="topic" name="topic" value={topic} onChange={(e) => setTopic(e.target.value as Topic)}>
              {TOPICS.map((k) => (
                <option key={k} value={k}>
                  {topicLabel[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="name">{t('ชื่อ', 'Name')}</label>
            <input id="name" name="name" autoComplete="name" required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="email">{t('อีเมลที่ทำงาน', 'Work email')}</label>
            <input id="email" name="email" type="email" autoComplete="email" required maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="company">
              {t('องค์กร', 'Organisation')} <span className="hint">{t('(ไม่บังคับ)', '(optional)')}</span>
            </label>
            <input id="company" name="company" autoComplete="organization" maxLength={160} />
          </div>
          <div className="field">
            <label htmlFor="size">
              {t('จำนวนพนักงาน', 'Company size')} <span className="hint">{t('(ไม่บังคับ)', '(optional)')}</span>
            </label>
            <select id="size" name="size" defaultValue="">
              <option value="">—</option>
              {['1–10', '11–50', '51–200', '201–1,000', '1,000+'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="message">{t('ข้อความ', 'Message')}</label>
            <textarea id="message" name="message" required maxLength={4000} />
            <span className="hint">
              {t(
                'กรุณาอย่าใส่ข้อมูลส่วนบุคคลของลูกค้า ผู้ป่วย หรือพนักงานในข้อความนี้',
                'Please don’t include personal data about your customers, patients or staff.',
              )}
            </span>
          </div>
          {/* Honeypot, hidden from people and screen readers. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
            <label htmlFor="website">Website</label>
            <input id="website" name="website" tabIndex={-1} autoComplete="off" />
          </div>
          <label className="check full field" style={{ flexDirection: 'row' }}>
            <input type="checkbox" name="consent" required />
            <span>
              {t('ฉันยินยอมให้ SendSure ใช้ข้อมูลนี้เพื่อตอบกลับ ตาม', 'I agree that SendSure may use this information to reply, as described in the')}{' '}
              <A href="/legal/privacy/">{t('นโยบายความเป็นส่วนตัว', 'privacy policy')}</A>
            </span>
          </label>
          <button className="btn btn-primary" type="submit" disabled={state === 'sending'}>
            {state === 'sending' ? t('กำลังส่ง…', 'Sending…') : t('ส่งข้อความ', 'Send message')}
          </button>
          {state === 'sent' && <p className="form-msg ok">{t('ได้รับข้อความแล้ว ขอบคุณที่ติดต่อมา เราจะตอบกลับทางอีเมล', 'Thanks, we got your message and will reply by email.')}</p>}
          {state === 'mailto' && (
            <p className="form-msg ok">
              {t('เปิดโปรแกรมอีเมลพร้อมข้อความแล้ว กดส่งในโปรแกรมอีเมลเพื่อส่งถึงเรา ถ้าไม่มีอะไรเปิดขึ้น ส่งอีเมลมาที่', 'Your mail app should open with the message ready to send. If nothing opened, email us at')}{' '}
              <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
            </p>
          )}
          {state === 'error' && (
            <p className="form-msg err">
              {t('ส่งไม่สำเร็จ กรุณาลองอีกครั้ง หรือส่งอีเมลมาที่', 'Something went wrong. Please try again, or email')} <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
            </p>
          )}
        </form>

        <aside className="side-box">
          <div>
            <h2>{t('ฝ่ายขายและเดโม', 'Sales and demos')}</h2>
            <p>
              <a href={`mailto:${SITE.salesEmail}`}>{SITE.salesEmail}</a>
            </p>
          </div>
          <div>
            <h2>{t('ทั่วไป', 'General')}</h2>
            <p>
              <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
            </p>
          </div>
          <div>
            <h2>{t('ความปลอดภัย', 'Security')}</h2>
            <p>
              <a href={`mailto:${SITE.securityEmail}`}>{SITE.securityEmail}</a>
            </p>
          </div>
          <div>
            <h2>{t('ปัญหาการใช้งาน', 'Bugs and questions')}</h2>
            <p>
              <a href={`${SITE.githubUrl}/issues`}>GitHub Issues</a> · <A href="/docs/">{t('คู่มือ', 'Docs')}</A>
            </p>
          </div>
        </aside>
      </div>
    </Page>
  );
}
