import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TYPE_LABEL_TH, type EntityType, type Span } from '../../src/core/types';
import { emptyAliasMap } from '../../src/pipeline/alias';
import { detect } from '../../src/pipeline/detect';
import { redact } from '../../src/pipeline/redact';
import { Logo } from '../../src/ui/Logo';
import { SITE } from '../config';
import { HOME_FAQ } from '../faq';
import { HeroType } from '../HeroType';
import { useLang, useT, type Lang } from '../i18n';
import { Btn, Footer, InstallBtn, MacWindow, Nav, Section, reduced } from '../ui';

/**
 * SendSure landing page. One idea per section, short copy, the product shown as a flow inside macOS-style
 * windows, quiet proof, one call to action. All examples use fabricated data.
 */

const LABEL_EN: Record<EntityType, string> = {
  PERSON: 'Name',
  THAI_ID: 'Thai ID',
  PHONE: 'Phone',
  EMAIL: 'Email',
  ADDRESS: 'Address',
  BANK_ACCOUNT: 'Bank account',
  CARD: 'Card number',
  ACCOUNT: 'Account / customer no.',
  PASSPORT: 'Passport',
  GOV_ID: 'Licence / gov. document',
  MEDICAL_ID: 'Hospital no. (HN)',
  PLATE: 'Licence plate',
  SOCIAL: 'LINE / social',
  DATE: 'Date of birth',
  URL: 'Link',
  IP: 'IP address',
  SECRET: 'Secret / API key',
  CUSTOM: 'Organisation data',
};
const labelFor = (lang: Lang) => (s: Pick<Span, 'type' | 'label'>) => s.label ?? (lang === 'th' ? TYPE_LABEL_TH : LABEL_EN)[s.type];

// ------------------------------------------------------------------ hero: the headline is the visual

/**
 * "you" ↔ [PERSON_1]. Both stay in the page, stacked; the slot's width glides between theirs so what
 * follows slides instead of jumping, the word blurs out and the placeholder is wiped in from the left.
 */
function RedactSwap({ hidden, word }: { hidden: boolean; word: string }) {
  const you = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const [w, setW] = useState<{ you: number; chip: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => you.current && chip.current && setW({ you: you.current.offsetWidth, chip: chip.current.offsetWidth });
    measure();
    void document.fonts.ready.then(measure);
    const ro = new ResizeObserver(measure);
    if (you.current) ro.observe(you.current);
    if (chip.current) ro.observe(chip.current);
    return () => ro.disconnect();
  }, []);
  return (
    <span className={`swap${hidden ? ' is-hidden' : ''}`} style={w ? { width: hidden ? w.chip : w.you } : undefined}>
      <span ref={you} className="swap-you" aria-hidden={hidden}>
        {word}
      </span>
      <span ref={chip} className="swap-chip" aria-hidden={!hidden}>
        <span className="br">[</span>PERSON_1<span className="br">]</span>
      </span>
    </span>
  );
}

function Hero() {
  const t = useT();
  const { lang } = useLang();
  // "you" is redacted every few seconds: the product, in the headline itself.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setHidden((v) => !v), 2600);
    return () => clearInterval(id);
  }, []);
  return (
    <HeroType
      before={<p className="eyebrow light">{t('ส่วนขยาย Chrome · ไทยและอังกฤษ · ทำงานในเครื่องของคุณ', 'Chrome extension · Thai & English · Runs on your device')}</p>}
      title={
        // Fixed lines: the longest one is sized to hold the full-size placeholder, so nothing ever re-wraps.
        lang === 'th' ? (
          <>
            <span className="ln">AI ควรรู้เรื่อง</span>
            <span className="ln">
              ของ<RedactSwap hidden={hidden} word="คุณ" />
            </span>
            <span className="ln">แค่ไหน?</span>
          </>
        ) : (
          <>
            <span className="ln">How much</span>
            <span className="ln">should AI know</span>
            <span className="ln">
              about <RedactSwap hidden={hidden} word="you" />?
            </span>
          </>
        )
      }
      after={
        <>
          <p className="lead light">
            {t(
              'SendSure ปิดเลขบัตรประชาชน ชื่อ เบอร์โทร และที่อยู่ ก่อนข้อความและไฟล์ของคุณถึง ChatGPT, Claude หรือ Gemini ทุกอย่างทำงานในเบราว์เซอร์ของคุณ ไม่มีอะไรออกไปไหน',
              'SendSure hides ID numbers, names, phone numbers and addresses before your messages and files reach ChatGPT, Claude or Gemini. Everything runs in your browser. Nothing leaves it.',
            )}
          </p>
          <div className="cta-row">
            <InstallBtn kind="light" />
            <Btn kind="ghost-light" href={SITE.githubUrl}>
              {t('ดูโค้ดบน GitHub', 'View on GitHub')}
            </Btn>
          </div>
        </>
      }
    />
  );
}

// ------------------------------------------------------------------ more files, more control

function More() {
  const t = useT();
  const items: Array<[string, string, string, string, string]> = [
    ['Word และ Excel', 'Word and Excel', 'ตรวจเนื้อหา ส่วนหัว/ท้ายกระดาษ ข้อความที่ลบด้วย track changes และทุกเซลล์ แล้วแนบไฟล์ .docx/.xlsx ชนิดเดิมที่ปิดข้อมูลแล้ว ตรวจซ้ำก่อนแนบ', 'Checks the body, headers and footers, text deleted with tracked changes and every cell, then attaches a redacted .docx or .xlsx of the same type, checked again first. Pictures inside the file are not read.', ''],
    ['รูปภาพและ PDF สแกน (OCR)', 'Pictures and scanned PDFs (OCR)', 'เปิดได้ใน popup อ่านข้อความไทย+อังกฤษในเครื่อง ไม่ส่งรูปไปไหน ได้ไฟล์ที่เผาแถบดำลงไปจริง ปิดอยู่ตอนติดตั้ง และอ่านลายมือไม่ได้', 'Optional, in the popup. Reads Thai and English on your device; pictures go nowhere. You get a file with black boxes burned in. Off until you turn it on, and it can’t read handwriting.', ''],
    ['ค่าปลอมที่ดูสมจริง (ตัวเลือก)', 'Realistic replacements (option)', 'แทนด้วยชื่อ เบอร์ และเลขบัตรปลอมที่หน้าตาเหมือนจริง แทน [PERSON_1] เมื่อต้องการให้คำตอบของ AI อ่านลื่นขึ้น', 'Replace with a made-up name, phone number and ID that look real, instead of [PERSON_1], when you want the AI’s answer to read naturally.', ''],
    ['หยุดชั่วคราว', 'Pause when you need to', 'หยุด 10 นาทีด้วย Alt+Shift+S ปิดเป็นรายเว็บได้ และมีแถบสีส้มบอกตลอดเวลาที่ไม่ได้ปกป้องอยู่', 'Pause for 10 minutes with Alt+Shift+S, switch single sites off, and an amber bar tells you the whole time you are not protected.', ''],
    ['คลิกขวาที่ข้อความ', 'Right-click any text', 'เลือกข้อความบนหน้าไหนก็ได้ ดูว่า SendSure จะเจออะไร แล้วคัดลอกฉบับที่ปิดข้อมูลแล้ว', 'Select text on any page, see what SendSure would find, and copy a redacted version.', ''],
    ['ภาษาไทยหรืออังกฤษ', 'Thai or English', 'หน้าจอของส่วนขยายสลับเป็นภาษาอังกฤษได้ ภาษาไทยยังเป็นค่าเริ่มต้น', 'The extension’s screens switch to English. Thai stays the default.', ''],
    ['สรุปของสัปดาห์นี้', 'Your week at a glance', 'ปกป้องอะไรไปบ้างตามประเภทและเว็บ นับอย่างเดียว ไม่เก็บเนื้อหา เก็บในเครื่อง', 'What was protected, by type and site. Counts only, no content, stored on your device.', ''],
    ['Chrome และ Edge, เว็บ AI เพิ่ม', 'Chrome and Edge, more AI sites', 'เพิ่ม Microsoft Copilot, Perplexity และ DeepSeek (ทดสอบบนหน้าจำลองเท่านั้น ดูหน้าเว็บที่รองรับ) และมีบิลด์สำหรับ Microsoft Edge', 'Adds Microsoft Copilot, Perplexity and DeepSeek (tested on mock pages only, see Supported sites) and a build for Microsoft Edge.', ''],
  ];
  return (
    <Section id="more">
      <div className="wrap">
        <p className="eyebrow">{t('เวอร์ชัน 0.2', 'Version 0.2')}</p>
        <h2>{t('ทำได้มากขึ้น โดยยังไม่ส่งอะไรออกจากเครื่อง', 'More you can do, still nothing leaves your device')}</h2>
        <ul className="ticks more-grid">
          {items.map(([th, en, thd, end]) => (
            <li key={en}>
              <b>{t(th, en)}</b>
              <span>{t(thd, end)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ proof strip + problem

function Strip() {
  const t = useT();
  return (
    <div className="strip">
      <div className="wrap strip-in">
        <p className="strip-on">
          {t('ใช้ได้กับ', 'Works on')} <b>ChatGPT</b> · <b>Claude</b> · <b>Gemini</b>
        </p>
        <dl className="stats">
          <div>
            <dt>0</dt>
            <dd>{t('ข้อความที่ส่งถึงเรา', 'of your words reach us')}</dd>
          </div>
          <div>
            <dt>&lt;1 ms</dt>
            <dd>{t('ตรวจด้วยกฎที่เข้าใจภาษาไทย', 'Thai-aware rules check')}</dd>
          </div>
          <div>
            <dt>100%</dt>
            <dd>{t('ในเครื่องของคุณ', 'on your device')}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function Problem() {
  const t = useT();
  return (
    <Section className="problem">
      <div className="wrap narrow">
        <p className="big">
          {t('ทุกวัน มีคนวางเวชระเบียน ใบสมัครงาน และรายชื่อลูกค้าลงในแชท AI', 'Every day, people paste medical records, job applications and customer lists into AI chats.')}{' '}
          <span className="dim">
            {t(
              'ข้อมูลถึง server ของผู้ให้บริการทันทีที่กดส่ง บางเว็บอัปโหลดไฟล์แนบตั้งแต่ก่อนหน้านั้นด้วยซ้ำ',
              "The data reaches the provider's servers the moment they hit send. Some sites upload attachments even before that.",
            )}
          </span>
        </p>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ how it works

function useSteps() {
  const t = useT();
  return [
    { n: '01', title: t('คุณวางข้อความหรือแนบไฟล์', 'You paste text or attach a file'), body: t('พิมพ์ วาง หรือแนบไฟล์ตามปกติ วิธีใช้ AI ของคุณไม่ต้องเปลี่ยน', 'Type, paste or attach as usual. Nothing about how you use AI changes.') },
    {
      n: '02',
      title: t('SendSure ตรวจก่อนเว็บจะเห็น', 'SendSure checks before the site sees it'),
      body: t(
        'กฎที่เข้าใจภาษาไทยตรวจเสร็จในเสี้ยวมิลลิวินาที แล้วขีดเส้นใต้สิ่งที่พบ: เลขบัตรประชาชน ชื่อ เบอร์โทร ที่อยู่ ทะเบียนรถ',
        'Thai-aware rules finish in a fraction of a millisecond and underline what they find: ID numbers, names, phones, addresses, plates.',
      ),
    },
    {
      n: '03',
      title: t('ถามครั้งเดียว คุณตัดสินใจ', 'One question. Your call.'),
      body: t('เลือกว่าจะซ่อนอะไร และส่งอะไรตามจริง ตอบครั้งเดียว ในแชทนั้นจะไม่ถามซ้ำ', 'Pick what to hide and what to send as is. Answer once; it won’t ask again in that chat.'),
    },
    {
      n: '04',
      title: t('AI ได้แค่รหัส ค่าจริงอยู่กับคุณ', 'AI gets placeholders. You keep the real values.'),
      body: t(
        'ค่าเดียวกันได้รหัสเดิมเสมอ AI จึงยังเข้าใจเรื่องที่คุยอยู่ ชี้ที่รหัสในคำตอบเพื่อดูค่าจริง ซึ่งแสดงบนจอของคุณเท่านั้น',
        'The same value always gets the same placeholder, so the AI still follows the story. Hover a placeholder in the reply to see the real value, on your screen only.',
      ),
    },
  ];
}

function FlowMock({ step }: { step: number }) {
  const t = useT();
  const name = t('นายสมชาย ใจดี', 'Mr. Somchai Jaidee');
  const v = (text: string, alias: string) => (step >= 3 ? <span className="chip">[{alias}]</span> : <span className={step >= 1 ? 'ul' : ''}>{text}</span>);
  const sentence = t(
    <>
      สรุปประวัติของ {v(name, 'PERSON_1')} เลขบัตร {v('1-1037-02071-81-1', 'THAI_ID_1')} โทร {v('081-555-0142', 'PHONE_1')}
    </>,
    <>
      Summarise the history of {v(name, 'PERSON_1')}, ID {v('1-1037-02071-81-1', 'THAI_ID_1')}, phone {v('081-555-0142', 'PHONE_1')}
    </>,
  );
  return (
    <MacWindow title={t('แชท AI', 'AI Chat')} className="mock" tools={<span className="win-chip">{t('SendSure เปิดอยู่', 'SendSure on')}</span>}>
      <div className="mock-body">
        {step >= 3 && (
          <>
            <div className="bubble me">{sentence}</div>
            <div className="bubble ai">
              {t('นี่คือสรุปของ', 'Here is a summary for')}{' '}
              <span className="chip peek">
                [PERSON_1]<span className="tip">{name}</span>
              </span>{' '}
              …
            </div>
          </>
        )}
        {step === 2 && (
          <MacWindow title="SendSure" className="mini-review">
            <div className="mini-title">{t('พบข้อมูลส่วนตัว 3 รายการ', '3 personal items found')}</div>
            {[
              [t('ชื่อ', 'Name'), name, 'PERSON_1'],
              [t('เลขบัตรประชาชน', 'Thai ID'), '1-1037-02071-81-1', 'THAI_ID_1'],
              [t('เบอร์โทร', 'Phone'), '081-555-0142', 'PHONE_1'],
            ].map(([l, val, a]) => (
              <div className="mini-row" key={a}>
                <span className="ck on" />
                <span className="mini-l">{l}</span>
                <span className="mini-v">{val}</span>
                <code>[{a}]</code>
              </div>
            ))}
            <div className="mini-btn">{t('ยืนยัน แทนที่ 3 รายการและส่ง →', 'Replace 3 items and send →')}</div>
          </MacWindow>
        )}
      </div>
      {step < 3 && (
        <div className="mock-composer">
          {step === 1 && <div className="pill">{t('พบข้อมูลส่วนตัว 3 รายการ · จะถามก่อนส่ง', '3 personal items found · will ask before sending')}</div>}
          <p>
            {sentence}
            {step === 0 && <span className="caret" />}
          </p>
        </div>
      )}
    </MacWindow>
  );
}

function How() {
  const t = useT();
  const steps = useSteps();
  const [step, setStep] = useState(0);
  const items = useRef<Array<HTMLLIElement | null>>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <Section id="how" className="how">
      <div className="wrap">
        <p className="eyebrow">{t('วิธีทำงาน', 'How it works')}</p>
        <h2>{t('ก่อนข้อความของคุณถึง AI เกิดอะไรขึ้นบ้าง?', 'What happens before your message reaches AI?')}</h2>
        <div className="how-grid">
          <div className="how-mock">
            <FlowMock step={step} />
          </div>
          <ol className="steps">
            {steps.map((s, i) => (
              <li
                key={s.n}
                ref={(el) => {
                  items.current[i] = el;
                }}
                data-i={i}
                className={i === step ? 'on' : ''}
                onClick={() => setStep(i)}
              >
                <span className="n">{s.n}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ live demo (the real engine)

const DEMO_SAMPLE: Record<Lang, string> = {
  th: `ผู้ป่วย: นายสมชาย ใจดี (42 ปี)
เลขบัตรประชาชน 1-1037-02071-81-1 โทร 081-555-0142
ที่อยู่ 88/9 ม.3 ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000
อีเมล somchai.j@example.com
มีไข้สูงมา 3 วัน ช่วยสรุปอาการให้หน่อย`,
  en: `Patient: Mr. Somchai Jaidee, 42
Thai ID 1-1037-02071-81-1, phone +66 81 555 0142
Address: 88/9 Moo 3, Tambon Nai Mueang, Amphoe Mueang, Khon Kaen 40000
Email: somchai.j@example.com
High fever for 3 days. Please summarise the symptoms.`,
};

function Demo() {
  const t = useT();
  const { lang } = useLang();
  const label = labelFor(lang);
  const [text, setText] = useState(DEMO_SAMPLE[lang]);
  // Timing differs between the pre-rendered page and the browser: shown only once hydrated.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { spans, ms, out } = useMemo(() => {
    const t0 = performance.now();
    const s = detect(text);
    const ms = performance.now() - t0;
    return { spans: s, ms, out: redact(text, s, emptyAliasMap()) };
  }, [text]);

  const marked: ReactNode[] = [];
  let c = 0;
  spans.forEach((s, i) => {
    marked.push(<span key={`t${i}`}>{text.slice(c, s.start)}</span>);
    marked.push(
      <mark key={`m${i}`} title={label(s)}>
        {text.slice(s.start, s.end)}
      </mark>,
    );
    c = s.end;
  });
  marked.push(<span key="end">{text.slice(c)}</span>);
  const parts = out.text.split(/(\[[A-Z_]+_\d+\])/g);
  const msText = mounted ? `${ms < 1 ? ms.toFixed(2) : ms.toFixed(1)} ms` : '…';

  return (
    <Section id="demo" className="demo">
      <div className="wrap">
        <p className="eyebrow">{t('ลองใช้', 'Try it')}</p>
        <h2>{t('พิมพ์อะไรก็ได้ ไม่มีอะไรถูกส่งออกไป', 'Type anything. Nothing is sent.')}</h2>
        <p className="sub">
          {t(
            'กล่องนี้ใช้ตัวตรวจตัวเดียวกับ SendSure และทำงานในเบราว์เซอร์ของคุณ ลองปิด Wi-Fi แล้วพิมพ์ต่อได้เลย ภาษาอังกฤษก็ใช้ได้',
            'This box runs the same detection engine as SendSure, right in your browser. Turn off your Wi-Fi and keep typing. Thai works too.',
          )}
        </p>
        <MacWindow title={t('SendSure — ตรวจสด', 'SendSure — Live check')} className="demo-win" tools={<span className="win-meta">{t(`ตรวจใน ${msText}`, `checked in ${msText}`)}</span>}>
          <div className="demo-grid">
            <div className="demo-col">
              <div className="demo-label">
                {t('ข้อความของคุณ', 'Your text')} <span className="dim">· {t('แก้ไขได้', 'editable')}</span>
              </div>
              <div className="demo-input">
                <div className="demo-hl" aria-hidden="true">
                  {marked}
                  {'\n'}
                </div>
                <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label={t('ลองพิมพ์ข้อความของคุณ', 'Try your own text')} />
              </div>
              <ul className="found">
                {spans.length === 0 && <li className="dim">{t('ไม่พบข้อมูลส่วนตัว ข้อความนี้จะส่งได้เลยโดยไม่ถาม', 'No personal data found. This would be sent without a question.')}</li>}
                {out.replacements.map((r, i) => (
                  <li key={i}>
                    <span className="found-l">{label(r.span)}</span>
                    <span className="found-v">{r.original}</span>
                    <code>[{r.alias}]</code>
                  </li>
                ))}
              </ul>
            </div>
            <div className="demo-col">
              <div className="demo-label">{t('สิ่งที่ AI ได้รับ', 'What the AI receives')}</div>
              <div className="demo-out">{parts.map((p, i) => (/^\[[A-Z_]+_\d+\]$/.test(p) ? <span key={i} className="chip">{p}</span> : <span key={i}>{p}</span>))}</div>
            </div>
          </div>
        </MacWindow>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ PDF before / after

function PdfCompare() {
  const t = useT();
  const [pos, setPos] = useState(50);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stage.current?.style.setProperty('--pos', `${pos}%`);
  }, [pos]);
  return (
    <Section id="pdf" className="pdf">
      <div className="wrap">
        <p className="eyebrow">{t('ไฟล์ PDF', 'PDF files')}</p>
        <h2>{t('ส่งไฟล์ได้ ข้อมูลหายไปจากไฟล์จริง', 'Send the file. The data is gone from it.')}</h2>
        <div className="pdf-grid">
          <ul className="ticks">
            <li>
              <b>{t('กักไว้ก่อนเว็บได้รับ', 'Held before the site gets it')}</b>
              <span>{t('เว็บ AI หลายเว็บอัปโหลดทันทีที่แนบ SendSure ตรวจก่อน แล้วจึงปล่อยไป', 'Many AI sites upload the moment you attach. SendSure checks first, then lets go.')}</span>
            </li>
            <li>
              <b>{t('ลบออก ไม่ใช่แค่ปิดทับ', 'Removed, not just covered')}</b>
              <span>
                {t(
                  'หน้าที่พบข้อมูลถูกวาดใหม่พร้อมเผาแถบดำลงไป ดึงข้อความเดิมออกมาอีกไม่ได้',
                  'Pages with findings are re-drawn with the black bars burned in. The original text can’t be pulled out again.',
                )}
              </span>
            </li>
            <li>
              <b>{t('AI ยังอ่านส่วนอื่นได้', 'The AI can still read the rest')}</b>
              <span>{t('ในไฟล์มีชั้นข้อความที่แทนค่าด้วยรหัสแล้ว หน้าที่ไม่พบข้อมูลไม่ถูกแตะต้อง', 'A text layer with placeholders stays in the file. Pages without findings are untouched.')}</span>
            </li>
            <li>
              <b>{t('ตรวจซ้ำก่อนแนบ', 'Checked again before attaching')}</b>
              <span>{t('อ่านไฟล์ใหม่อีกรอบ ถ้ายังมีค่าจริงหลุดอยู่ จะไม่แนบ', 'The new file is read back. If a real value survived, it isn’t attached.')}</span>
            </li>
          </ul>
          <div>
            <MacWindow title="referral.pdf" className="compare-win" tools={<span className="win-meta">{t('ตัวอย่าง · ข้อมูลสมมติ', 'sample · fabricated data')}</span>}>
              <div className="compare-stage" ref={stage}>
                <img src="/pdf-before.png" alt={t('PDF ต้นฉบับ (ข้อมูลสมมติ)', 'Original PDF (fabricated data)')} draggable={false} width={1192} height={607} />
                <img className="after" src="/pdf-after.png" alt={t('PDF ที่ปิดข้อมูลแล้ว', 'Redacted PDF')} draggable={false} width={1192} height={607} />
                <div className="compare-line" />
                <span className="compare-tag left">{t('ต้นฉบับ', 'Original')}</span>
                <span className="compare-tag right">{t('ปิดข้อมูลแล้ว', 'Redacted')}</span>
              </div>
            </MacWindow>
            <input
              className="compare-range"
              type="range"
              min={0}
              max={100}
              value={pos}
              onChange={(e) => setPos(Number(e.target.value))}
              aria-label={t('เลื่อนเพื่อเปรียบเทียบ', 'Slide to compare')}
            />
          </div>
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ Thai depth

const THAI_EXAMPLES = [
  'นายสมชาย ใจดี',
  'เลขบัตร 1-1037-02071-81-1',
  'ทะเบียน กข 1234 กรุงเทพมหานคร',
  'HN 65-012345',
  'โทร ศูนย์แปดหนึ่ง ห้าห้าห้า ศูนย์หนึ่งสี่สอง',
  'ไลน์ @somchai.j',
  '55 ม.2 ต.หนองหาร อ.สันทราย จ.เชียงใหม่ 50290',
  'โอนเข้าพร้อมเพย์ 0815550142',
];
const THAI_NOTES: Record<string, [string, string]> = {
  'โทร ศูนย์แปดหนึ่ง ห้าห้าห้า ศูนย์หนึ่งสี่สอง': ['ตัวเลขที่สะกดเป็นคำไทย', 'digits spelled out in Thai words'],
  'นายสมชาย ใจดี': ['คำนำหน้า + ชื่อ + นามสกุล', 'Thai title + name + surname'],
  'ทะเบียน กข 1234 กรุงเทพมหานคร': ['ทะเบียนพร้อมจังหวัด', 'plate with province'],
  'โอนเข้าพร้อมเพย์ 0815550142': ['พร้อมเพย์', 'PromptPay'],
};

function ThaiDepth() {
  const t = useT();
  const { lang } = useLang();
  const rows = useMemo(() => {
    const label = labelFor(lang);
    return THAI_EXAMPLES.map((x) => {
      const r = redact(x, detect(x), emptyAliasMap());
      return { x, out: r.text, kind: r.replacements[0] ? label(r.replacements[0].span) : '' };
    });
  }, [lang]);
  return (
    <Section className="thai">
      <div className="wrap">
        <p className="eyebrow">{t('ออกแบบมาสำหรับข้อมูลไทย', 'Built for Thai data')}</p>
        <h2>{t('เข้าใจหน้าตาของข้อมูลแบบไทย', 'Made for the way Thai data looks')}</h2>
        <p className="sub">
          {t(
            'โมเดลที่สร้างมาสำหรับภาษาอังกฤษมักพลาดสิ่งเหล่านี้ ทุกตัวอย่างด้านล่างคำนวณสดด้วยตัวตรวจจริง',
            'English-only models miss these often. Every example below is computed live by the real engine.',
          )}
        </p>
        <div className="xs">
          {rows.map((r) => (
            <div className="x" key={r.x}>
              <span className="x-l">
                {r.kind}
                {THAI_NOTES[r.x] && <em>{t(...THAI_NOTES[r.x]!)}</em>}
              </span>
              <span className="x-in" lang="th">
                {r.x}
              </span>
              <span className="x-arrow">→</span>
              <span className="x-out" lang="th">
                {r.out.split(/(\[[A-Z_]+_\d+\])/g).map((p, i) => (/^\[/.test(p) ? <span key={i} className="chip">{p}</span> : <span key={i}>{p}</span>))}
              </span>
            </div>
          ))}
        </div>
        <div className="bench">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">{t('รายการ', 'Item')}</span>
                </th>
                <th>{t('โมเดล AI อย่างเดียว', 'AI model only')}</th>
                <th>SendSure</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t('ชุดทั่วไป 300 ตัวอย่าง · จับครบโดยไม่รั่ว', 'General set, 300 samples · caught without leaks')}</td>
                <td>79.5%</td>
                <td>
                  <b>100%</b>
                </td>
              </tr>
              <tr>
                <td>{t('ชุดภาษาไทยเชิงลึก 280 ตัวอย่าง', 'Thai-depth set, 280 samples')}</td>
                <td>59.1%</td>
                <td>
                  <b>99.6%</b>
                </td>
              </tr>
              <tr>
                <td>{t('ข้อความทั่วไปที่ไม่มีข้อมูลส่วนตัว · ถามโดยไม่จำเป็น', 'Everyday prompts with no personal data · asked needlessly')}</td>
                <td>8%</td>
                <td>
                  <b>0%</b>
                </td>
              </tr>
              <tr>
                <td>{t('ใช้ได้ก่อนโหลดโมเดล', 'Works before the model downloads')}</td>
                <td>{t('ไม่ได้', 'No')}</td>
                <td>
                  <b>{t('ได้', 'Yes')}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="note">
            {t(
              'ชุดทดสอบสร้างจาก template ของเราเอง จึงบอกทิศทาง ไม่ใช่ความแม่นยำในโลกจริง กับประโยคใหม่ที่ไม่เคยใช้ปรับกฎ SendSure จับได้ 77.8% และ 91.7% ในสองชุด โดยไม่จับผิดเลย ชุด “ถามโดยไม่จำเป็น” มี 50 ข้อความ',
              'Test sets are built from our own templates: a direction, not real-world accuracy. On fresh sentences never used for tuning, SendSure caught 77.8% and 91.7% in two sets, with no false alarms. The “asked needlessly” set has 50 prompts.',
            )}
          </p>
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ teams: a System Settings-style window

const SETTINGS_NAV: Array<[string, string, string]> = [
  ['general', 'ทั่วไป', 'General'],
  ['detection', 'การตรวจ', 'Detection'],
  ['organisation', 'องค์กร', 'Organisation'],
  ['files', 'ไฟล์', 'Files'],
  ['privacy', 'ความเป็นส่วนตัว', 'Privacy'],
  ['about', 'เกี่ยวกับ', 'About'],
];

function SettingsMock() {
  const t = useT();
  const [active, setActive] = useState('organisation');
  const activeLabel = SETTINGS_NAV.find(([k]) => k === active)!;
  return (
    <MacWindow title={t('การตั้งค่า SendSure', 'SendSure Settings')} className="settings">
      <div className="set-grid">
        <aside className="set-side">
          <div className="set-search">{t('ค้นหา', 'Search')}</div>
          <div className="set-profile">
            <Logo size={26} />
            <div>
              <b>{t('โรงพยาบาลตัวอย่าง', 'Acme Hospital')}</b>
              <span>{t('จัดการโดยองค์กรของคุณ', 'Managed by your organisation')}</span>
            </div>
          </div>
          {SETTINGS_NAV.map(([k, th, en]) => (
            <button key={k} className={k === active ? 'on' : ''} onClick={() => setActive(k)}>
              <i className={`ico ico-${k}`} />
              {t(th, en)}
            </button>
          ))}
        </aside>
        <div className="set-main">
          <div className="set-head">{active === 'organisation' ? t('กฎขององค์กร', 'Organisation rules') : t(activeLabel[1], activeLabel[2])}</div>
          {active === 'organisation' ? (
            <>
              <div className="set-group">
                {(
                  [
                    [t('ชื่อโครงการลับ', 'Project code names'), 'Project Falcon', 'PROJECT', true],
                    [t('รหัสพนักงาน', 'Staff IDs'), 'EMP-#####', 'EMPLOYEE_ID', false],
                    [t('ลูกค้า', 'Clients'), t('ACME, บริษัท ตัวอย่าง จำกัด', 'ACME, Example Co., Ltd.'), 'CLIENT', false],
                  ] as const
                ).map(([name, term, tag, block]) => (
                  <div className="set-row" key={tag}>
                    <span className="set-ico" />
                    <span className="set-name">
                      {name}
                      <em>
                        {term} → [{tag}_1]
                      </em>
                    </span>
                    {block && <span className="badge">{t('ห้ามส่ง', 'Never send')}</span>}
                    <span className="chev">›</span>
                  </div>
                ))}
              </div>
              <div className="set-group">
                <div className="set-row">
                  <span className="set-ico dash" />
                  <span className="set-name">
                    {t('ไม่ต้องถาม', 'Never ask about')}
                    <em>02-123-4567 (call centre)</em>
                  </span>
                  <span className="chev">›</span>
                </div>
                <div className="set-row">
                  <span className="set-ico lock" />
                  <span className="set-name">
                    {t('จัดการผ่าน Chrome policy', 'Managed by Chrome policy')}
                    <em>{t('ผู้ใช้เพิ่มกฎของตัวเองได้ แต่ลบกฎเหล่านี้ไม่ได้', 'Users can add rules but not remove these')}</em>
                  </span>
                  <span className="toggle on" />
                </div>
              </div>
            </>
          ) : (
            <div className="set-group">
              <div className="set-row">
                <span className="set-name">
                  {t(`การตั้งค่า${activeLabel[1]}`, `${activeLabel[2]} settings`)}
                  <em>{t('แสดงในส่วนขยาย', 'Shown here in the extension')}</em>
                </span>
                <span className="chev">›</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </MacWindow>
  );
}

function Teams() {
  const t = useT();
  return (
    <Section id="teams" className="org">
      <div className="wrap org-grid">
        <div>
          <p className="eyebrow">{t('สำหรับทีม', 'For teams')}</p>
          <h2>{t('เพิ่มสิ่งที่มีแต่องค์กรของคุณรู้ว่าเป็นความลับ', 'Add what only your organisation knows is secret')}</h2>
          <ul className="ticks">
            <li>
              <b>{t('คำ รูปแบบเลข หรือ regex', 'Words, number patterns or regex')}</b>
              <span>{t('ชื่อโครงการลับ รายชื่อลูกค้า รหัสพนักงานแบบ EMP-#####', 'Project code names, client lists, staff IDs like EMP-#####.')}</span>
            </li>
            <li>
              <b>{t('ห้ามส่งค่าจริง', 'Never send the original')}</b>
              <span>{t('รายการที่องค์กรกำหนดไว้ ผู้ใช้ติ๊กออกไม่ได้', 'Items your organisation marks can’t be unticked by users.')}</span>
            </li>
            <li>
              <b>{t('แจกให้ทุกคน', 'Roll out to everyone')}</b>
              <span>{t('แจกกฎผ่าน Chrome enterprise policy หรือแชร์เป็นไฟล์ JSON ใช้ได้ฟรี', 'Push rules with Chrome enterprise policy, or share them as JSON. Free.')}</span>
            </li>
          </ul>
          <div className="cta-row">
            <Btn kind="primary" href="/business/">
              {t('ดูการใช้งานในองค์กร', 'SendSure for business')}
            </Btn>
            <Btn kind="ghost" href="/contact/">
              {t('คุยกับเรา', 'Talk to us')}
            </Btn>
          </div>
        </div>
        <SettingsMock />
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ privacy (dark)

function Privacy() {
  const t = useT();
  const cards: Array<[string, string]> = [
    [
      t('ตรวจในเครื่องของคุณ', 'Checked on your device'),
      t('ข้อความ ไฟล์ และโมเดล AI ทำงานในเบราว์เซอร์ทั้งหมด ไม่มีอะไรส่งมาที่เรา', 'Text, files and the AI model all run in your browser. Nothing is sent to us.'),
    ],
    [
      t('ไม่เก็บเนื้อหา', 'No content kept'),
      t('สถิติเก็บแค่ประเภทและจำนวน ตารางจับคู่รหัสกับค่าจริงหายไปเมื่อปิดเบราว์เซอร์', 'Stats keep only types and counts. The placeholder map is gone when you close the browser.'),
    ],
    [
      t('เว็บเข้าไม่ถึง', 'Out of the site’s reach'),
      t('หน้าต่างของ SendSure ปิดจากสคริปต์ของเว็บ และตอบสนองเฉพาะการคลิกของคนจริง', 'SendSure’s windows are closed to the site’s scripts and respond only to real clicks.'),
    ],
    [t('ตรวจสอบได้', 'Open to inspection'), t('โค้ดทุกบรรทัดอยู่บน GitHub พร้อมชุดทดสอบและผลความแม่นยำ', 'Every line is on GitHub, with the tests and the accuracy results.')],
  ];
  return (
    <section id="privacy" className="privacy">
      <div className="wrap">
        <p className="eyebrow light">{t('ความเป็นส่วนตัว', 'Privacy')}</p>
        <h2>{t('เราไม่เห็นข้อมูลของคุณ เพราะการตรวจไม่เคยผ่าน server ของเรา', 'We can’t see your data, because checking never touches our servers.')}</h2>
        <div className="pv-grid">
          {cards.map(([title, d]) => (
            <div className="pv" key={title}>
              <Logo size={22} light />
              <h3>{title}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
        <div className="cta-row">
          <Btn kind="ghost-light" href={SITE.githubUrl}>
            {t('อ่านโค้ดบน GitHub', 'Read the code on GitHub')}
          </Btn>
          <Btn kind="ghost-light" href="/security/">
            {t('รายละเอียดความปลอดภัย', 'Security details')}
          </Btn>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ FAQ, final CTA

function Faq() {
  const t = useT();
  const { lang } = useLang();
  return (
    <Section className="faq">
      <div className="wrap narrow">
        <p className="eyebrow">FAQ</p>
        <h2>{t('ก่อนติดตั้ง', 'Before you install')}</h2>
        <div className="qs">
          {HOME_FAQ.map((f) => (
            <details key={f.q.en}>
              <summary>{f.q[lang]}</summary>
              <p>{f.a[lang]}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

function FinalCta() {
  const t = useT();
  return (
    <Section className="final">
      <div className="wrap final-in">
        <h2>{t('ติดตั้งครั้งเดียว ทุกแชทปลอดภัยขึ้น', 'Install once. Every chat is safer.')}</h2>
        <p className="sub">{t('ฟรี ใช้ได้ทันที ไม่ต้องสมัคร ไม่ต้องตั้งค่า', 'Free. Works right away. No sign-up, no setup.')}</p>
        <div className="cta-row center">
          <InstallBtn />
        </div>
      </div>
    </Section>
  );
}

export default function Home() {
  return (
    <>
      <Nav overHero />
      <main id="main" tabIndex={-1}>
        <Hero />
        <Strip />
        <Problem />
        <How />
        <Demo />
        <PdfCompare />
        <More />
        <ThaiDepth />
        <Teams />
        <Privacy />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
