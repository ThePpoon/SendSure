import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import type { EntityType, Span } from '../src/core/types';
import { emptyAliasMap } from '../src/pipeline/alias';
import { detect } from '../src/pipeline/detect';
import { redact } from '../src/pipeline/redact';
import { Logo, Wordmark } from '../src/ui/Logo';
import { HeroType } from './HeroType';
import './site.css';

/**
 * SendSure landing page (English). One idea per section, short copy, the product shown as a flow inside
 * macOS-style windows, quiet proof, one call to action. Every button is a placeholder (href="#",
 * data-todo) to be wired up later. All examples use fabricated data.
 */

const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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
const label = (s: Pick<Span, 'type' | 'label'>) => s.label ?? LABEL_EN[s.type];

/** Placeholder link: wired up later. */
function Btn({ children, kind = 'primary', todo }: { children: ReactNode; kind?: 'primary' | 'ghost' | 'light' | 'ghost-light'; todo: string }) {
  return (
    <a className={`btn btn-${kind}`} href="#" data-todo={todo} onClick={(e) => e.preventDefault()}>
      {children}
    </a>
  );
}

function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return el?.classList.add('in');
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (el.classList.add('in'), io.disconnect()), { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function Section({ id, className = '', children }: { id?: string; className?: string; children: ReactNode }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section id={id} ref={ref} className={`sec reveal ${className}`}>
      {children}
    </section>
  );
}

/** A window in the macOS style: traffic lights, centred title, optional toolbar on the right. */
function MacWindow({ title, children, className = '', tools }: { title: string; children: ReactNode; className?: string; tools?: ReactNode }) {
  return (
    <div className={`win ${className}`}>
      <div className="win-bar">
        <span className="lights" aria-hidden="true">
          <i className="l-close" />
          <i className="l-min" />
          <i className="l-zoom" />
        </span>
        <span className="win-title">{title}</span>
        <span className="win-tools">{tools}</span>
      </div>
      <div className="win-body">{children}</div>
    </div>
  );
}

// ------------------------------------------------------------------ nav

function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`nav${solid ? ' solid' : ''}`}>
      <div className="wrap nav-in">
        <a href="#top" className="nav-brand" aria-label="SendSure">
          <Wordmark height={26} light={!solid} />
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#demo">Try it</a>
          <a href="#pdf">PDFs</a>
          <a href="#teams">Teams</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <Btn kind={solid ? 'primary' : 'light'} todo="nav-install">
          Install free
        </Btn>
      </div>
    </header>
  );
}

// ------------------------------------------------------------------ hero: the headline is the visual

/**
 * "you" ↔ [PERSON_1]. Both stay in the page, stacked; the slot's width glides between theirs so the "?"
 * slides instead of jumping, the word blurs out and the placeholder is wiped in from the left.
 */
function RedactSwap({ hidden }: { hidden: boolean }) {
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
        you
      </span>
      <span ref={chip} className="swap-chip" aria-hidden={!hidden}>
        <span className="br">[</span>PERSON_1<span className="br">]</span>
      </span>
    </span>
  );
}

function Hero() {
  // "you" is redacted every few seconds: the product, in the headline itself.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setHidden((v) => !v), 2600);
    return () => clearInterval(id);
  }, []);
  return (
    <HeroType
      before={<p className="eyebrow light">Chrome extension · Thai &amp; English · Runs on your device</p>}
      title={
        <>
          {/* Fixed lines: the last one is sized to hold the full-size placeholder, so nothing ever re-wraps. */}
          <span className="ln">How much</span>
          <span className="ln">should AI know</span>
          <span className="ln">
            about <RedactSwap hidden={hidden} />?
          </span>
        </>
      }
      after={
        <>
          <p className="lead light">
            SendSure hides ID numbers, names, phone numbers and addresses before your messages and files reach ChatGPT, Claude or Gemini. Everything runs in
            your browser. Nothing leaves it.
          </p>
          <div className="cta-row">
            <Btn kind="light" todo="hero-install">
              Install free
            </Btn>
            <Btn kind="ghost-light" todo="hero-github">
              View on GitHub
            </Btn>
          </div>
        </>
      }
    />
  );
}

// ------------------------------------------------------------------ proof strip + problem

function Strip() {
  return (
    <div className="strip">
      <div className="wrap strip-in">
        <p className="strip-on">
          Works on <b>ChatGPT</b> · <b>Claude</b> · <b>Gemini</b>
        </p>
        <dl className="stats">
          <div>
            <dt>0</dt>
            <dd>servers of ours</dd>
          </div>
          <div>
            <dt>&lt;1 ms</dt>
            <dd>Thai-aware rules check</dd>
          </div>
          <div>
            <dt>100%</dt>
            <dd>on your device</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function Problem() {
  return (
    <Section className="problem">
      <div className="wrap narrow">
        <p className="big">
          Every day, people paste medical records, job applications and customer lists into AI chats.{' '}
          <span className="dim">The data reaches the provider's servers the moment they hit send. Some sites upload attachments even before that.</span>
        </p>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ how it works

const STEPS = [
  { n: '01', title: 'You paste text or attach a file', body: 'Type, paste or attach as usual. Nothing about how you use AI changes.' },
  { n: '02', title: 'SendSure checks before the site sees it', body: 'Thai-aware rules finish in a fraction of a millisecond and underline what they find: ID numbers, names, phones, addresses, plates.' },
  { n: '03', title: 'One question. Your call.', body: 'Pick what to hide and what to send as is. Answer once; it won’t ask again in that chat.' },
  { n: '04', title: 'AI gets placeholders. You keep the real values.', body: 'The same value always gets the same placeholder, so the AI still follows the story. Hover a placeholder in the reply to see the real value, on your screen only.' },
];

function FlowMock({ step }: { step: number }) {
  const v = (text: string, alias: string) => (step >= 3 ? <span className="chip">[{alias}]</span> : <span className={step >= 1 ? 'ul' : ''}>{text}</span>);
  const sentence = (
    <>
      Summarise the history of {v('Mr. Somchai Jaidee', 'PERSON_1')}, ID {v('1-1037-02071-81-1', 'THAI_ID_1')}, phone {v('081-555-0142', 'PHONE_1')}
    </>
  );
  return (
    <MacWindow title="AI Chat" className="mock" tools={<span className="win-chip">SendSure on</span>}>
      <div className="mock-body">
        {step >= 3 && (
          <>
            <div className="bubble me">{sentence}</div>
            <div className="bubble ai">
              Here is a summary for{' '}
              <span className="chip peek">
                [PERSON_1]<span className="tip">Mr. Somchai Jaidee</span>
              </span>{' '}
              …
            </div>
          </>
        )}
        {step === 2 && (
          <MacWindow title="SendSure" className="mini-review">
            <div className="mini-title">3 personal items found</div>
            {[
              ['Name', 'Mr. Somchai Jaidee', 'PERSON_1'],
              ['Thai ID', '1-1037-02071-81-1', 'THAI_ID_1'],
              ['Phone', '081-555-0142', 'PHONE_1'],
            ].map(([l, val, a]) => (
              <div className="mini-row" key={a}>
                <span className="ck on" />
                <span className="mini-l">{l}</span>
                <span className="mini-v">{val}</span>
                <code>[{a}]</code>
              </div>
            ))}
            <div className="mini-btn">Replace 3 items and send →</div>
          </MacWindow>
        )}
      </div>
      {step < 3 && (
        <div className="mock-composer">
          {step === 1 && <div className="pill">3 personal items found · will ask before sending</div>}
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
        <p className="eyebrow">How it works</p>
        <h2>What happens before your message reaches AI?</h2>
        <div className="how-grid">
          <div className="how-mock">
            <FlowMock step={step} />
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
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

const DEMO_SAMPLE = `Patient: Mr. Somchai Jaidee, 42
Thai ID 1-1037-02071-81-1, phone +66 81 555 0142
Address: 88/9 Moo 3, Tambon Nai Mueang, Amphoe Mueang, Khon Kaen 40000
Email: somchai.j@example.com
High fever for 3 days. Please summarise the symptoms.`;

function Demo() {
  const [text, setText] = useState(DEMO_SAMPLE);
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

  return (
    <Section id="demo" className="demo">
      <div className="wrap">
        <p className="eyebrow">Try it</p>
        <h2>Type anything. Nothing is sent.</h2>
        <p className="sub">This box runs the same detection engine as SendSure, right in your browser. Turn off your Wi-Fi and keep typing. Thai works too.</p>
        <MacWindow title="SendSure — Live check" className="demo-win" tools={<span className="win-meta">checked in {ms < 1 ? ms.toFixed(2) : ms.toFixed(1)} ms</span>}>
          <div className="demo-grid">
            <div className="demo-col">
              <div className="demo-label">
                Your text <span className="dim">· editable</span>
              </div>
              <div className="demo-input">
                <div className="demo-hl" aria-hidden="true">
                  {marked}
                  {'\n'}
                </div>
                <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Try your own text" />
              </div>
              <ul className="found">
                {spans.length === 0 && <li className="dim">No personal data found. This would be sent without a question.</li>}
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
              <div className="demo-label">What the AI receives</div>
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
  const [pos, setPos] = useState(50);
  return (
    <Section id="pdf" className="pdf">
      <div className="wrap">
        <p className="eyebrow">PDF files</p>
        <h2>Send the file. The data is gone from it.</h2>
        <div className="pdf-grid">
          <ul className="ticks">
            <li>
              <b>Held before the site gets it</b>
              <span>Many AI sites upload the moment you attach. SendSure checks first, then lets go.</span>
            </li>
            <li>
              <b>Removed, not just covered</b>
              <span>Pages with findings are re-drawn with the black bars burned in. The original text can’t be pulled out again.</span>
            </li>
            <li>
              <b>The AI can still read the rest</b>
              <span>A text layer with placeholders stays in the file. Pages without findings are untouched.</span>
            </li>
            <li>
              <b>Checked again before attaching</b>
              <span>The new file is read back. If a real value survived, it isn’t attached.</span>
            </li>
          </ul>
          <div>
            <MacWindow title="referral.pdf" className="compare-win" tools={<span className="win-meta">sample · fabricated data</span>}>
              <div className="compare-stage" style={{ ['--pos' as string]: `${pos}%` }}>
                <img src="/pdf-before.png" alt="Original PDF (fabricated data)" draggable={false} />
                <img className="after" src="/pdf-after.png" alt="Redacted PDF" draggable={false} />
                <div className="compare-line" />
                <span className="compare-tag left">Original</span>
                <span className="compare-tag right">Redacted</span>
              </div>
            </MacWindow>
            <input className="compare-range" type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Slide to compare" />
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
const THAI_NOTES: Record<string, string> = {
  'โทร ศูนย์แปดหนึ่ง ห้าห้าห้า ศูนย์หนึ่งสี่สอง': 'digits spelled out in Thai words',
  'นายสมชาย ใจดี': 'Thai title + name + surname',
  'ทะเบียน กข 1234 กรุงเทพมหานคร': 'plate with province',
  'โอนเข้าพร้อมเพย์ 0815550142': 'PromptPay',
};

function ThaiDepth() {
  const rows = useMemo(
    () =>
      THAI_EXAMPLES.map((t) => {
        const r = redact(t, detect(t), emptyAliasMap());
        return { t, out: r.text, kind: r.replacements[0] ? label(r.replacements[0].span) : '' };
      }),
    [],
  );
  return (
    <Section className="thai">
      <div className="wrap">
        <p className="eyebrow">Built for Thai data</p>
        <h2>Made for the way Thai data looks</h2>
        <p className="sub">English-only models miss these often. Every example below is computed live by the real engine.</p>
        <div className="xs">
          {rows.map((r) => (
            <div className="x" key={r.t}>
              <span className="x-l">
                {r.kind}
                {THAI_NOTES[r.t] && <em>{THAI_NOTES[r.t]}</em>}
              </span>
              <span className="x-in" lang="th">
                {r.t}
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
                <th />
                <th>AI model only</th>
                <th>SendSure</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>General set, 300 samples · caught without leaks</td>
                <td>79.5%</td>
                <td>
                  <b>100%</b>
                </td>
              </tr>
              <tr>
                <td>Thai-depth set, 280 samples</td>
                <td>59.1%</td>
                <td>
                  <b>99.6%</b>
                </td>
              </tr>
              <tr>
                <td>Everyday prompts with no personal data · asked needlessly</td>
                <td>8%</td>
                <td>
                  <b>0%</b>
                </td>
              </tr>
              <tr>
                <td>Works before the model downloads</td>
                <td>No</td>
                <td>
                  <b>Yes</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="note">
            Test sets are built from our own templates: a direction, not real-world accuracy. On fresh sentences never used for tuning, SendSure caught 77.8% and
            91.7% in two sets, with no false alarms. The “asked needlessly” set has 50 prompts.
          </p>
        </div>
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ teams: a System Settings-style window

const SETTINGS_NAV = ['General', 'Detection', 'Organisation', 'Files', 'Privacy', 'About'];

function SettingsMock() {
  const [active, setActive] = useState('Organisation');
  return (
    <MacWindow title="SendSure Settings" className="settings">
      <div className="set-grid">
        <aside className="set-side">
          <div className="set-search">Search</div>
          <div className="set-profile">
            <Logo size={26} />
            <div>
              <b>Acme Hospital</b>
              <span>Managed by your organisation</span>
            </div>
          </div>
          {SETTINGS_NAV.map((n) => (
            <button key={n} className={n === active ? 'on' : ''} onClick={() => setActive(n)}>
              <i className={`ico ico-${n.toLowerCase()}`} />
              {n}
            </button>
          ))}
        </aside>
        <div className="set-main">
          <div className="set-head">{active === 'Organisation' ? 'Organisation rules' : active}</div>
          {active === 'Organisation' ? (
            <>
              <div className="set-group">
                {[
                  ['Project code names', 'Project Falcon', 'PROJECT', true],
                  ['Staff IDs', 'EMP-#####', 'EMPLOYEE_ID', false],
                  ['Clients', 'ACME, Example Co., Ltd.', 'CLIENT', false],
                ].map(([name, term, tag, block]) => (
                  <div className="set-row" key={String(tag)}>
                    <span className="set-ico" />
                    <span className="set-name">
                      {name}
                      <em>
                        {term} → [{tag}_1]
                      </em>
                    </span>
                    {block && <span className="badge">Never send</span>}
                    <span className="chev">›</span>
                  </div>
                ))}
              </div>
              <div className="set-group">
                <div className="set-row">
                  <span className="set-ico dash" />
                  <span className="set-name">
                    Never ask about
                    <em>02-123-4567 (call centre)</em>
                  </span>
                  <span className="chev">›</span>
                </div>
                <div className="set-row">
                  <span className="set-ico lock" />
                  <span className="set-name">
                    Managed by Chrome policy
                    <em>Users can add rules but not remove these</em>
                  </span>
                  <span className="toggle on" />
                </div>
              </div>
            </>
          ) : (
            <div className="set-group">
              <div className="set-row">
                <span className="set-name">
                  {active} settings
                  <em>Shown here in the extension</em>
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
  return (
    <Section id="teams" className="org">
      <div className="wrap org-grid">
        <div>
          <p className="eyebrow">For teams</p>
          <h2>Add what only your organisation knows is secret</h2>
          <ul className="ticks">
            <li>
              <b>Words, number patterns or regex</b>
              <span>Project code names, client lists, staff IDs like EMP-#####.</span>
            </li>
            <li>
              <b>Never send the original</b>
              <span>Items your organisation marks can’t be unticked by users.</span>
            </li>
            <li>
              <b>Roll out to everyone</b>
              <span>Push rules with Chrome enterprise policy, or share them as JSON.</span>
            </li>
          </ul>
          <div className="cta-row">
            <Btn kind="ghost" todo="teams-contact">
              Talk to us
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
  return (
    <section id="privacy" className="privacy">
      <div className="wrap">
        <p className="eyebrow light">Privacy</p>
        <h2>We can’t see your data, because we don’t have a server.</h2>
        <div className="pv-grid">
          {[
            ['Checked on your device', 'Text, files and the AI model all run in your browser. Nothing is sent to us.'],
            ['No content kept', 'Stats keep only types and counts. The placeholder map is gone when you close the browser.'],
            ['Out of the site’s reach', 'SendSure’s windows are closed to the site’s scripts and respond only to real clicks.'],
            ['Open to inspection', 'Every line is on GitHub, with the tests and the accuracy results.'],
          ].map(([t, d]) => (
            <div className="pv" key={t}>
              <Logo size={22} light />
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
        <div className="cta-row">
          <Btn kind="ghost-light" todo="privacy-github">
            Read the code on GitHub
          </Btn>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ FAQ, final CTA, footer

const FAQ = [
  ['Is it free?', 'Yes, and the code is open on GitHub.'],
  ['Do I need to download the AI model?', 'No. The Thai rules work instantly with no download. The AI model (about 800 MB) is an optional extra you can switch on; it downloads once and stays on your device.'],
  ['Which sites does it work on?', 'ChatGPT, Claude and Gemini in Google Chrome. If a site changes its layout, the Test button in the extension tells you whether SendSure still works there.'],
  ['Where does my data go?', 'Nowhere. SendSure has no server. Checking, replacing and building redacted files all happen in your browser.'],
  ['What about images and scanned PDFs?', 'Text inside images can’t be read yet; SendSure tells you the file wasn’t checked. Thai OCR is next on the roadmap.'],
];

function Faq() {
  return (
    <Section className="faq">
      <div className="wrap narrow">
        <p className="eyebrow">FAQ</p>
        <h2>Before you install</h2>
        <div className="qs">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

function FinalCta() {
  return (
    <Section className="final">
      <div className="wrap final-in">
        <h2>Install once. Every chat is safer.</h2>
        <p className="sub">Free. Works right away. No sign-up, no setup.</p>
        <div className="cta-row center">
          <Btn todo="final-install">Install free</Btn>
        </div>
      </div>
    </Section>
  );
}

function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot-in">
        <Wordmark height={22} />
        <nav aria-label="Links">
          {[
            ['GitHub', 'footer-github'],
            ['Docs', 'footer-docs'],
            ['Contact', 'footer-contact'],
          ].map(([t, todo]) => (
            <a key={todo} href="#" data-todo={todo} onClick={(e) => e.preventDefault()}>
              {t}
            </a>
          ))}
        </nav>
        <p className="dim">No cookies. No analytics. Every example on this page uses fabricated data.</p>
      </div>
    </footer>
  );
}

function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Strip />
        <Problem />
        <How />
        <Demo />
        <PdfCompare />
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

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
