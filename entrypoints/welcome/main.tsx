import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter-tight/latin-400.css';
import '@fontsource/inter-tight/latin-500.css';
import '@fontsource/inter-tight/latin-600.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import '@fontsource/anuphan/thai-600.css';
import { setLang, tr } from '../../src/i18n';
import { aliasFor, emptyAliasMap, placeholder, type AliasMap } from '../../src/pipeline/alias';
import { combine, detectLocal, filterEnabled } from '../../src/pipeline/detect';
import { redact } from '../../src/pipeline/redact';
import type { Span } from '../../src/core/types';
import { loadSettings, onSettingsChanged, saveSettings, type Settings } from '../../src/storage/settings';
import { ensureFonts } from '../../src/ui/fonts';
import { Overlay } from '../../src/ui/Overlay';
import { Wordmark } from '../../src/ui/Logo';
import { ui } from '../../src/ui/store';
import { useLang } from '../../src/ui/useLang';
import '../../src/ui/overlay.css';
import './welcome.css';

/**
 * First-run welcome with a safe playground: the real review window and the real detection and placeholder code, on a
 * made-up message, in a fake chat that lives only in this page. Nothing here is sent anywhere, and the sample data is
 * fabricated (the ID has a valid check digit but belongs to no one; the phone is in the fictional 555 block).
 */
const SAMPLE = () =>
  tr(
    'ช่วยร่างอีเมลติดต่อกลับผู้ป่วย นายสมชาย ใจดี เลขบัตรประชาชน 1-1037-02071-81-1 โทร 081-555-0142 อีเมล somchai.j@example.com เรื่องนัดตรวจเลือด',
    'Please draft a follow-up email to patient นายสมชาย ใจดี, Thai ID 1-1037-02071-81-1, phone 081-555-0142, email somchai.j@example.com, about a blood test appointment.',
  );

interface Msg {
  role: 'user' | 'ai';
  text: string;
  /** What each placeholder or made-up value in `text` stands for (shown on hover). */
  real: Record<string, string>;
}

function detect(text: string, settings: Settings): Span[] {
  return filterEnabled(combine(detectLocal(text, { enabled: settings.enabled }), [], text, {}), settings.enabled);
}

function aiReply(sent: string, map: AliasMap): string {
  const find = (re: RegExp) => sent.match(re)?.[0];
  const names = Object.keys(map.byAlias).filter((a) => a.startsWith('PERSON_'));
  const person = names.map((a) => placeholder(a, map)).find((p) => sent.includes(p));
  const phone = Object.keys(map.byAlias).map((a) => (a.startsWith('PHONE_') ? placeholder(a, map) : '')).find((p) => p && sent.includes(p));
  const email = Object.keys(map.byAlias).map((a) => (a.startsWith('EMAIL_') ? placeholder(a, map) : '')).find((p) => p && sent.includes(p));
  if (!person && !phone && !email) return tr('รับทราบ มีอะไรให้ช่วยต่อไหม', 'Got it. Anything else?');
  void find;
  return tr(
    `ร่างอีเมล:\n\nเรียน ${person ?? 'ผู้ป่วย'}\n\nผลการตรวจพร้อมแล้ว ขอให้ติดต่อกลับเพื่อนัดหมายแพทย์${phone ? ` ที่เบอร์ ${phone}` : ''}${email ? ` หรืออีเมล ${email}` : ''} ภายในสัปดาห์นี้\n\nขอแสดงความนับถือ`,
    `Draft email:\n\nDear ${person ?? 'patient'},\n\nYour results are ready. Please get back to us to book an appointment${phone ? ` on ${phone}` : ''}${email ? ` or at ${email}` : ''} this week.\n\nKind regards`,
  );
}

/** Text with the placeholders (and made-up values) marked: pointing at one shows the real value. */
function Marked({ msg }: { msg: Msg }) {
  const keys = Object.keys(msg.real).sort((a, b) => b.length - a.length);
  if (!keys.length) return <>{msg.text}</>;
  const re = new RegExp(`(${keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return (
    <>
      {msg.text.split(re).map((part, i) =>
        msg.real[part] !== undefined ? (
          <span key={i} className="ph" tabIndex={0} data-real={msg.real[part]} aria-label={`${part} = ${msg.real[part]}`}>
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function Playground({ settings }: { settings: Settings }) {
  useLang();
  const [draft, setDraft] = useState('');
  const [thread, setThread] = useState<Msg[]>([]);
  const [step, setStep] = useState(0); // 0 start · 1 reviewed · 2 sent
  const map = useRef<AliasMap>(emptyAliasMap());
  const box = useRef<HTMLTextAreaElement>(null);

  const realMap = (): Record<string, string> => {
    const m = map.current;
    const out: Record<string, string> = {};
    for (const a of Object.keys(m.byAlias)) out[placeholder(a, m)] = m.byAlias[a]!;
    return out;
  };

  /** The same question the extension asks on a real site, with the same window. */
  async function ask(text: string, trigger: 'send' | 'paste'): Promise<string | null> {
    const spans = detect(text, settings);
    if (spans.length === 0) return text;
    const preview: AliasMap = structuredClone(map.current);
    const aliases = spans.map((s) => aliasFor(preview, s.type, text.slice(s.start, s.end), s.tag, settings.replaceStyle));
    const decision = await ui.review({ text, spans, aliases, shown: aliases.map((a) => placeholder(a, preview)), trigger, mode: 'ai' });
    if (decision.action === 'cancel') return null;
    if (decision.action === 'original') return text;
    const chosen = spans.filter((_, i) => decision.selected[i] !== false);
    setStep((s) => Math.max(s, 1));
    return redact(text, chosen, map.current, undefined, settings.replaceStyle).text;
  }

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    const out = await ask(text, 'send');
    if (out === null) return;
    setThread((t) => [...t, { role: 'user', text: out, real: realMap() }]);
    setDraft('');
    setStep(2);
    setTimeout(() => setThread((t) => [...t, { role: 'ai', text: aiReply(out, map.current), real: realMap() }]), 400);
  };

  const onPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text || detect(text, settings).length === 0) return;
    e.preventDefault(); // asked before it enters the box, as on a real site
    const el = e.currentTarget;
    const at = [el.selectionStart, el.selectionEnd] as const;
    const out = await ask(text, 'paste');
    if (out !== null) setDraft((d) => d.slice(0, at[0]) + out + d.slice(at[1]));
  };

  return (
    <section className="play" aria-labelledby="play-title">
      <h2 id="play-title">{tr('ลองเลย (ข้อมูลปลอมทั้งหมด)', 'Try it (all data is made up)')}</h2>
      <ol className="steps">
        <li className={step >= 0 ? 'on' : ''}>{tr('วางหรือพิมพ์ข้อความที่มีข้อมูลส่วนตัว', 'Paste or type a message with personal data')}</li>
        <li className={step >= 1 ? 'on' : ''}>{tr('SendSure ถามก่อน: เลือกรายการที่จะแทนด้วยรหัส', 'SendSure asks first: choose what to replace')}</li>
        <li className={step >= 2 ? 'on' : ''}>{tr('AI เห็นแต่รหัส · ชี้ที่รหัสเพื่อดูค่าจริง (เฉพาะจอคุณ)', 'The AI sees only placeholders · point at one to see the real value (on your screen only)')}</li>
      </ol>
      <div className="chat" aria-live="polite">
        {thread.length === 0 && <p className="empty">{tr('บทสนทนาจำลอง ไม่ได้ส่งไปที่ไหน', 'A pretend chat. Nothing is sent anywhere.')}</p>}
        {thread.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <Marked msg={m} />
          </div>
        ))}
      </div>
      <textarea
        ref={box}
        className="composer"
        rows={3}
        value={draft}
        placeholder={tr('พิมพ์หรือวางข้อความที่นี่ แล้วกดส่ง…', 'Type or paste here, then press Send…')}
        aria-label={tr('ช่องพิมพ์ทดลอง', 'Practice message box')}
        onChange={(e) => setDraft(e.target.value)}
        onPaste={(e) => void onPaste(e)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
          }
        }}
      />
      <div className="play-actions">
        <button className="ghost" onClick={() => { setDraft(SAMPLE()); box.current?.focus(); }}>
          {tr('ใส่ข้อความตัวอย่าง', 'Fill in a sample message')}
        </button>
        <button
          className="ghost"
          onClick={async () => {
            // The real thing: put the sample on the clipboard, then paste it into the box (Ctrl/Cmd+V does the same).
            await navigator.clipboard.writeText(SAMPLE()).catch(() => {});
            box.current?.focus();
          }}
        >
          {tr('คัดลอกตัวอย่างไว้ แล้วกด Ctrl+V ในช่อง', 'Copy the sample, then press Ctrl+V in the box')}
        </button>
        <span className="grow" />
        <button className="primary" onClick={() => void send()} disabled={!draft.trim()}>
          {tr('ส่ง', 'Send')}
        </button>
      </div>
    </section>
  );
}

function Welcome() {
  useLang();
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    ensureFonts();
    void loadSettings().then((s) => {
      setLang(s.lang);
      setSettings(s);
    });
    onSettingsChanged((s) => {
      setLang(s.lang);
      setSettings(s);
    });
  }, []);
  const update = (p: Partial<Settings>) => void saveSettings(p);
  const flags = useMemo(() => settings, [settings]);
  if (!flags) return null;
  return (
    <main>
      <header>
        <Wordmark height={34} />
        <select className="lang" value={flags.lang} onChange={(e) => update({ lang: e.target.value === 'en' ? 'en' : 'th' })} aria-label="ภาษา / Language">
          <option value="th">ไทย</option>
          <option value="en">English</option>
        </select>
      </header>
      <h1>{tr('ยินดีต้อนรับสู่ SendSure', 'Welcome to SendSure')}</h1>
      <p className="lead">
        {tr(
          'SendSure ตรวจสิ่งที่คุณพิมพ์ วาง หรือแนบ ก่อนส่งเข้า ChatGPT, Claude, Gemini และก่อนโพสต์บน Facebook, Instagram — แล้วปิดข้อมูลส่วนตัวให้ ทำงานในเครื่องคุณทั้งหมด ไม่ต้องสมัครสมาชิก',
          'SendSure checks what you type, paste or attach before it goes into ChatGPT, Claude or Gemini, or onto Facebook and Instagram, and hides personal data for you. It all runs on your device. No account needed.',
        )}
      </p>

      <Playground settings={flags} />

      <section className="tips">
        <h2>{tr('ก่อนไปใช้งานจริง', 'Before you go')}</h2>
        <ul>
          <li>
            <b>{tr('ปักหมุดไว้', 'Pin it.')}</b> {tr('กดไอคอนจิ๊กซอว์ในแถบเครื่องมือของ Chrome แล้วปักหมุด SendSure เพื่อเปิดดูสรุปและหยุดชั่วคราวได้ในคลิกเดียว', 'Click the puzzle icon in Chrome’s toolbar and pin SendSure to see your summary and pause it in one click.')}
          </li>
          <li>
            <b>{tr('หยุดชั่วคราว', 'Pause.')}</b> {tr('กด Alt+Shift+S เพื่อหยุด 10 นาที กดอีกครั้งเพื่อเปิดต่อ (เปลี่ยนที่ chrome://extensions/shortcuts)', 'Press Alt+Shift+S to pause for 10 minutes, and again to resume (change it at chrome://extensions/shortcuts).')}
          </li>
          <li>
            <b>{tr('คลิกขวา', 'Right-click.')}</b> {tr('เลือกข้อความบนหน้าไหนก็ได้ แล้วเลือก “ตรวจข้อความที่เลือกด้วย SendSure”', 'Select text on any page and choose “Check selected text with SendSure”.')}
          </li>
          <li>
            <b>{tr('กดปุ่ม “ทดสอบ”', 'Press “Test”.')}</b> {tr('ใน popup บนหน้า ChatGPT/Claude/Gemini เพื่อเช็กว่า SendSure ทำงานบนหน้านั้น', 'in the popup on a ChatGPT/Claude/Gemini page to check SendSure works there.')}
          </li>
        </ul>
        {!flags.useMl && (
          <div className="offer">
            <b>{tr('ให้ AI ช่วยตรวจเพิ่ม? (ไม่บังคับ)', 'Let AI help check? (optional)')}</b>
            <p>
              {tr(
                'โมเดล AI ในเครื่องช่วยจับชื่อภาษาอังกฤษ การเปิดจะดาวน์โหลดประมาณ 0.9 GB ครั้งเดียวจาก Hugging Face (ไม่ส่งข้อความของคุณ) ถ้าไม่เปิด กฎทั้งหมดยังทำงานเต็มที่',
                'An on-device AI model helps catch English names. Turning it on downloads about 0.9 GB once from Hugging Face (none of your text is sent). Without it, all the rules still work in full.',
              )}
            </p>
            <button className="primary" onClick={() => update({ useMl: true, aiOfferSeen: true })}>{tr('เปิดโมเดล AI (~0.9 GB)', 'Turn on the AI model (~0.9 GB)')}</button>{' '}
            <button className="ghost" onClick={() => update({ aiOfferSeen: true })}>{tr('ไว้ทีหลัง', 'Not now')}</button>
          </div>
        )}
      </section>
      <div id="tg-overlay" className="overlay-host">
        <Overlay />
      </div>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<Welcome />);
