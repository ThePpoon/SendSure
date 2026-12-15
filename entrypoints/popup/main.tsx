import { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter-tight/latin-400.css';
import '@fontsource/inter-tight/latin-500.css';
import '@fontsource/inter-tight/latin-600.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import '@fontsource/anuphan/thai-600.css';
import { ENTITY_TYPES, typeLabel, type EntityType } from '../../src/core/types';
import { dateLocale, setLang, tr } from '../../src/i18n';
import { SITES } from '../../src/sites/sites';
import { weekSummary } from '../../src/storage/summary';
import { isPausedEverywhere, minutesLeft, pauseForPatch, resumePatch, setSiteOffPatch } from '../../src/storage/pause';
import { useLang } from '../../src/ui/useLang';
import { sendToBackground, type ModelStatus } from '../../src/messaging/protocol';
import { isAllowedModelHost, loadSettings, saveSettings, type Settings } from '../../src/storage/settings';
import { loadAudit, clearAudit, type AuditEntry } from '../../src/storage/audit';
import { clearAllAliasMaps, listKept, unkeep, type KeptItem } from '../../src/storage/aliasStore';
import { GrainField, useCountUp } from '../../src/ui/GrainField';
import type { SelfTestResult } from '../../src/content/selftest';
import { Wordmark } from '../../src/ui/Logo';
import { loadOrg, onOrgChanged } from '../../src/org/store';
import './popup.css';

/**
 * Values the user chose to send as they are ("ไม่ต้องถามอีก"), per chat, masked. Each can be removed, so a
 * mis-click never leaves a value unprotected for the rest of the session.
 */
function KeptList() {
  const [items, setItems] = useState<KeptItem[]>([]);
  useEffect(() => {
    const load = () => void listKept().then(setItems);
    load();
    chrome.storage.onChanged.addListener(load);
    return () => chrome.storage.onChanged.removeListener(load);
  }, []);
  if (items.length === 0) return null;
  return (
    <section>
      <div className="h">{tr('ส่งตามจริงโดยไม่ถามซ้ำ', 'Sent as is, not asked again')} ({items.length})</div>
      <ul className="kept-list">
        {items.map((k) => (
          <li key={`${k.chat}|${k.key}`}>
            <span className="kept-type">{k.label}</span>
            <span className="grow kept-val">{k.masked}</span>
            <button className="kept-del" onClick={() => void unkeep(k.chat, k.key)} aria-label={`${tr('เลิกยกเว้น', 'Stop allowing')} ${k.label}`}>
              {tr('ลบ', 'Remove')}
            </button>
          </li>
        ))}
      </ul>
      <div className="hint">{tr('ลบแล้ว SendSure จะถามเรื่องค่านั้นอีกครั้งเมื่อส่ง', 'After removing, SendSure will ask about that value again when you send')}</div>
    </section>
  );
}

/** Entry to the options page, where organisations add their own sensitive data. */
function OrgLink() {
  const [n, setN] = useState<{ rules: number; admin: number } | null>(null);
  useEffect(() => {
    const load = () =>
      void loadOrg().then((o) => setN({ rules: o.rules.filter((r) => r.enabled).length, admin: o.rules.filter((r) => r.id.startsWith('admin:') || r.id.startsWith('team:')).length }));
    load();
    onOrgChanged(load);
  }, []);
  return (
    <section>
      <button className="org-link" onClick={() => void chrome.runtime.openOptionsPage()}>
        <span className="grow">
          <b>{tr('ข้อมูลขององค์กร', 'Organisation data')}</b>
          <span className="hint">
            {n && n.rules > 0
              ? tr(`ใช้อยู่ ${n.rules} กฎ${n.admin ? ` (จากผู้ดูแล ${n.admin})` : ''}`, `${n.rules} rule${n.rules === 1 ? '' : 's'} in use${n.admin ? ` (${n.admin} from your admin)` : ''}`)
              : tr('เพิ่มชื่อโครงการ รายชื่อลูกค้า รูปแบบรหัสของบริษัท', 'Add project names, customer lists, company ID formats')}
          </span>
        </span>
        <span aria-hidden="true">→</span>
      </button>
    </section>
  );
}

/** "ทดสอบระบบบนหน้านี้": runs the in-page self-test on the active AI-chat tab (fake data, never sends). */
function SelfTest() {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<SelfTestResult[] | null>(null);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    setResults(null);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('no-tab');
      const res = (await chrome.tabs.sendMessage(tab.id, { type: 'TG_SELFTEST' })) as SelfTestResult[] | undefined;
      if (!res) throw new Error('no-response');
      setResults(res);
    } catch {
      // No content script in this tab: not a supported site, or the tab was open before the extension loaded.
      setError(tr('เปิดหน้า ChatGPT / Claude / Gemini แล้วกดใหม่ ถ้าเพิ่งติดตั้งหรือรีโหลด extension ให้รีเฟรชหน้านั้นก่อน (F5)', 'Open a ChatGPT / Claude / Gemini page and press again. If you just installed or reloaded the extension, refresh that page first (F5)'));
    } finally {
      setBusy(false);
    }
  };

  const passed = results?.filter((r) => r.ok).length ?? 0;
  return (
    <section className="selftest">
      <div className="row">
        <span className="muted">{tr('ทดสอบระบบบนหน้านี้', 'Test SendSure on this page')}</span>
        <button className="test-btn" onClick={() => void run()} disabled={busy}>
          {busy ? tr('กำลังทดสอบ…', 'Testing…') : tr('ทดสอบ', 'Test')}
        </button>
      </div>
      <div className="hint">{tr('ใช้ข้อมูลปลอม ไม่ส่งข้อความจริง ช่องพิมพ์ต้องว่างก่อน', 'Uses made-up data, sends nothing real. The message box must be empty first')}</div>
      {error && <div className="hint err">{error}</div>}
      {results && (
        <>
          <div className="test-sum">
            {tr('ผ่าน', 'Passed')} {passed}/{results.length}
          </div>
          <ul className="test-list">
            {results.map((r, i) => (
              <li key={i} className={r.ok ? 'ok' : 'bad'}>
                <span className="mark" aria-label={r.ok ? tr('ผ่าน', 'passed') : tr('ไม่ผ่าน', 'failed')}>
                  {r.ok ? '✓' : '✕'}
                </span>
                <span className="grow">
                  {r.name}
                  {r.detail && <span className="test-detail">{r.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Design: canvas "ThaiGuard UI — minimal", artboard Popup. */
const WEEK = 7 * 24 * 3600 * 1000;

function modelText(s: ModelStatus | null): string {
  if (!s) return tr('กำลังตรวจสอบ…', 'Checking…');
  switch (s.state) {
    case 'ready':
      return `${tr('พร้อม', 'Ready')} · ${s.device === 'webgpu' ? 'WebGPU' : 'CPU'}`;
    case 'loading':
      return `${tr('กำลังโหลด', 'Loading')} ${Math.round(s.progress)}%`;
    case 'error':
      return tr('โหลดไม่สำเร็จ · ใช้กฎไทยอย่างเดียว', 'Failed to load · using the rules only');
    default:
      return tr('ยังไม่โหลด', 'Not loaded');
  }
}

/**
 * Quick controls: pause for 10 minutes or resume, and SendSure on/off per site (the open tab's site first). The same
 * state the keyboard shortcut and the on-page "paused" bar change (src/storage/pause.ts).
 */
function QuickControls({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => Promise<void> }) {
  const [tabSite, setTabSite] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => {
      try {
        const host = new URL(t?.url ?? '').hostname;
        setTabSite(SITES.find((s) => s.matches(host))?.id ?? null);
      } catch {
        setTabSite(null);
      }
    });
    void chrome.commands.getAll().then((cs) => setShortcut(cs.find((c) => c.name === 'toggle-protection')?.shortcut ?? ''));
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const everywhere = isPausedEverywhere(settings, now);
  const timed = settings.active && settings.pausedUntil > now;
  const ordered = [...SITES].sort((a, b) => (a.id === tabSite ? -1 : b.id === tabSite ? 1 : 0));
  return (
    <section className="quick">
      <div className="row">
        <span className={everywhere ? 'paused-txt' : 'muted'}>
          {timed
            ? tr(`หยุดชั่วคราว · เหลือ ${minutesLeft(settings.pausedUntil, now)} นาที`, `Paused · ${minutesLeft(settings.pausedUntil, now)} min left`)
            : !settings.active
              ? tr('ปิดอยู่ทุกเว็บ', 'Off on every site')
              : tr('ปกป้องอยู่', 'Protecting')}
        </span>
        {everywhere ? (
          <button className="test-btn" onClick={() => void update(resumePatch())}>{tr('เปิดต่อ', 'Resume')}</button>
        ) : (
          <button className="test-btn" onClick={() => void update(pauseForPatch(Date.now()))}>{tr('หยุด 10 นาที', 'Pause 10 min')}</button>
        )}
      </div>
      <div className="hint">
        {shortcut ? tr(`ทางลัด ${shortcut}: หยุด 10 นาที กดอีกครั้งเพื่อเปิดต่อ`, `Shortcut ${shortcut}: pause 10 minutes, press again to resume`) : tr('ยังไม่ได้ตั้งทางลัด ตั้งได้ที่ chrome://extensions/shortcuts', 'No shortcut set. You can set one at chrome://extensions/shortcuts')}
      </div>
      <details className="sites">
        <summary>{tabSite ? tr(`เว็บนี้ (${SITES.find((s) => s.id === tabSite)!.name}) และเว็บอื่น`, `This site (${SITES.find((s) => s.id === tabSite)!.name}) and others`) : tr('เปิด/ปิดตามเว็บ', 'On / off by site')}</summary>
        {ordered.map((s) => (
          <label key={s.id} className="opt">
            {s.name}
            <input className="sw" type="checkbox" checked={!settings.siteOff.includes(s.id)} aria-label={`${s.name}`} onChange={(e) => void update(setSiteOffPatch(settings, s.id, !e.target.checked))} />
          </label>
        ))}
      </details>
    </section>
  );
}

/** "This week": what was hidden, by day, type and site. Counts only, from the local audit log. */
function WeekCard({ audit }: { audit: AuditEntry[] }) {
  const w = useMemo(() => weekSummary(audit, Date.now()), [audit]);
  const siteName = (id: string) => SITES.find((s) => s.id === id)?.name ?? id;
  if (w.events === 0 && w.keptAsIs === 0) return null;
  const max = Math.max(1, ...w.days.map((d) => d.items));
  const dayName = (ts: number) => new Date(ts).toLocaleDateString(dateLocale(), { weekday: 'narrow' });
  return (
    <section className="week" aria-label={tr('สรุปสัปดาห์นี้', 'This week')}>
      <div className="h">{tr('สัปดาห์นี้', 'This week')}</div>
      <div className="week-days" role="img" aria-label={w.days.map((d) => d.items).join(', ')}>
        {w.days.map((d) => (
          <div key={d.start} className="wd" title={`${new Date(d.start).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })}: ${d.items}`}>
            <div className="wd-bar" style={{ height: `${Math.max(d.items ? 12 : 3, (d.items / max) * 100)}%` }} />
            <span>{dayName(d.start)}</span>
          </div>
        ))}
      </div>
      {w.byType.length > 0 && (
        <ul className="week-list">
          {w.byType.slice(0, 5).map((t) => (
            <li key={t.type}>
              <span className="grow">{typeLabel(t.type)}</span>
              <b>{t.items}</b>
            </li>
          ))}
        </ul>
      )}
      {w.bySite.length > 0 && (
        <>
          <div className="h h2">{tr('ตามเว็บไซต์', 'By site')}</div>
          <ul className="week-list">
            {w.bySite.slice(0, 5).map((s) => (
              <li key={s.site}>
                <span className="grow">{siteName(s.site)}</span>
                <span className="muted">{tr(`${s.events} ครั้ง`, `${s.events} time${s.events === 1 ? '' : 's'}`)}</span>
                <b>{s.items}</b>
              </li>
            ))}
          </ul>
        </>
      )}
      {w.keptAsIs > 0 && <div className="hint">{tr(`ส่งตามจริงโดยเลือกเอง ${w.keptAsIs} รายการ`, `${w.keptAsIs} item${w.keptAsIs === 1 ? '' : 's'} you chose to send as they were`)}</div>}
      <div className="hint">{tr('นับเท่านั้น ไม่เก็บเนื้อหา เก็บในเครื่องนี้', 'Counts only, no content, stored on this device')}</div>
    </section>
  );
}

/** Static fallback for GrainField when WebGL is unavailable. Never animate a filtered element. */
function Grain() {
  return (
    <svg className="grain" aria-hidden="true">
      <filter id="g" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.005 0.011" numOctaves="2" seed="11" result="low" />
        <feColorMatrix in="low" type="luminanceToAlpha" result="lum" />
        <feComponentTransfer in="lum" result="bands">
          <feFuncA type="table" tableValues="0 0 0 1 0 0 0 0 0.85 0 0 0 0 1 0 0 0 0 0.85 0 0 0" />
        </feComponentTransfer>
        <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="1" seed="3" result="fine" />
        <feColorMatrix in="fine" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.4 0 0 0 -1.05" result="dots" />
        <feComposite in="dots" in2="bands" operator="in" />
      </filter>
      <rect width="100%" height="100%" filter="url(#g)" />
    </svg>
  );
}

function Popup() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [msg, setMsg] = useState('');
  const [mirrorError, setMirrorError] = useState('');

  useLang(); // re-render when the language changes
  useEffect(() => {
    void loadSettings().then((s) => {
      setLang(s.lang);
      setSettings(s);
    });
    void loadAudit().then(setAudit);
    const poll = () => sendToBackground<ModelStatus>({ type: 'MODEL_STATUS' }).then(setStatus).catch(() => {});
    poll();
    const id = setInterval(poll, 1000);
    return () => clearInterval(id);
  }, []);

  const stats = useMemo(() => {
    const since = Date.now() - WEEK;
    const recent = audit.filter((a) => a.ts >= since);
    const byType: Partial<Record<EntityType, number>> = {};
    let items = 0;
    for (const a of recent) {
      if (a.action !== 'redacted') continue;
      for (const [t, n] of Object.entries(a.counts)) {
        byType[t as EntityType] = (byType[t as EntityType] ?? 0) + (n ?? 0);
        items += n ?? 0;
      }
    }
    const top = Object.entries(byType)
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
      .slice(0, 3)
      .map(([t, n]) => `${typeLabel(t as EntityType)} ${n}`);
    return { events: recent.length, items, top };
  }, [audit]);

  const shownItems = useCountUp(stats.items);

  if (!settings) return null;

  const update = async (patch: Partial<Settings>) => {
    const next = await saveSettings(patch);
    setLang(next.lang);
    setSettings(next);
  };
  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 2000);
  };

  return (
    <div className={`p${isPausedEverywhere(settings, Date.now()) ? ' off' : ''}`}>
      <header className="hero">
        <GrainField calm={isPausedEverywhere(settings, Date.now())} fallback={<Grain />} />
        <div className="hero-in">
          <div className="hero-top">
            <span className="word">
              <Wordmark height={30} light />
            </span>
            <label className="on">
              {settings.active && settings.pausedUntil > Date.now() ? tr('หยุดชั่วคราว', 'Paused') : settings.active ? tr('เปิดอยู่', 'On') : tr('ปิดอยู่', 'Off')}
              <input
                className="sw inv"
                type="checkbox"
                checked={settings.active}
                onChange={(e) => void update({ active: e.target.checked })}
                aria-label={tr('เปิดหรือปิด SendSure', 'Turn SendSure on or off')}
              />
            </label>
          </div>
          <div className="grow" />
          <div className="big" aria-label={String(stats.items)}>{shownItems}</div>
          <div className="cap">{tr('รายการที่ปกป้องใน 7 วัน', 'items protected in 7 days')}</div>
          <div className="meta">{[tr(`${stats.events} ครั้ง`, `${stats.events} time${stats.events === 1 ? '' : 's'}`), ...stats.top].join(' · ')}</div>
        </div>
      </header>

      {!settings.useMl && !settings.aiOfferSeen && (
        <section className="offer" aria-labelledby="offer-title">
          <b id="offer-title">{tr('ให้ AI ช่วยตรวจเพิ่ม?', 'Let AI help check?')}</b>
          <p>
            {tr(
              'โมเดล AI ในเครื่องช่วยจับชื่อภาษาอังกฤษและข้อมูลที่กฎไม่รู้จัก การเปิดจะดาวน์โหลดไฟล์โมเดลประมาณ 0.9 GB ครั้งเดียว จาก Hugging Face (คำขอไม่มีข้อความของคุณ) ถ้าไม่เปิด กฎภาษาไทยยังทำงานเต็มที่',
              'An on-device AI model helps catch English names and things the rules don’t know. Turning it on downloads about 0.9 GB once, from Hugging Face (the request carries none of your text). If you leave it off, the Thai and built-in rules still work in full.',
            )}
          </p>
          <div className="offer-btns">
            <button className="offer-yes" onClick={() => void update({ useMl: true, aiOfferSeen: true })}>
              {tr('เปิดโมเดล AI (~0.9 GB)', 'Turn on the AI model (~0.9 GB)')}
            </button>
            <button className="offer-no" onClick={() => void update({ aiOfferSeen: true })}>
              {tr('ไว้ทีหลัง', 'Not now')}
            </button>
          </div>
          <div className="hint">{tr('เปลี่ยนใจได้ทุกเมื่อที่ “ใช้โมเดล AI ช่วยตรวจ” ด้านล่าง', 'You can change this any time under “Use the AI model to help check” below')}</div>
        </section>
      )}

      <section className="model">
        <div className="row">
          <span className="muted">{tr('โมเดล AI', 'AI model')}</span>
          <span className={`status s-${status?.state ?? 'idle'}`}>
            <span className="dot" />
            {modelText(status)}
          </span>
        </div>
        {status?.state === 'loading' && (
          <div className="bar">
            <div style={{ width: `${status.progress}%` }} />
          </div>
        )}
        {status?.state === 'error' && status.error && (
          <div className="hint err" title={status.error}>
            {status.error.slice(0, 160)}
          </div>
        )}
        {status?.state !== 'ready' && <div className="hint">{tr('ระหว่างนี้กฎภาษาไทยทำงานเต็มที่แล้ว', 'Meanwhile the rules already work in full')}</div>}
      </section>

      <QuickControls settings={settings} update={update} />

      <WeekCard audit={audit} />

      <SelfTest />

      <KeptList />

      <OrgLink />

      <section>
        <div className="h">{tr('ประเภทข้อมูล', 'Data types')}</div>
        <div className="grid">
          {ENTITY_TYPES.map((t) => (
            <label key={t} className="chk">
              <input
                className="ck"
                type="checkbox"
                checked={settings.enabled[t]}
                disabled={t === 'SECRET'}
                onChange={(e) => void update({ enabled: { ...settings.enabled, [t]: e.target.checked } })}
              />
              {typeLabel(t)}
            </label>
          ))}
        </div>
      </section>

      <section className="opts">
        <label className="opt">
          {tr('ภาษา', 'Language')}
          <select id="lang" className="lang" value={settings.lang} onChange={(e) => void update({ lang: e.target.value === 'en' ? 'en' : 'th' })} aria-label="ภาษา / Language">
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        </label>
        <div>
          <label className="opt">
            {tr('รูปแบบการแทนที่', 'Replacement style')}
            <select id="style" className="lang" value={settings.replaceStyle} onChange={(e) => void update({ replaceStyle: e.target.value === 'realistic' ? 'realistic' : 'tag' })}>
              <option value="tag">[TAG]</option>
              <option value="realistic">{tr('ค่าปลอมที่ดูสมจริง', 'Realistic')}</option>
            </select>
          </label>
          <div className="hint">
            {settings.replaceStyle === 'realistic'
              ? tr(
                  'แทนด้วยค่าปลอมที่หน้าตาเหมือนจริง (ชื่อปลอม เบอร์ 08x-555-… เลขบัตรที่เลขตรวจสอบถูกแต่ไม่มีใครถือ) บทสนทนาอ่านลื่น แต่ AI แยกไม่ออกว่าตรงไหนถูกซ่อน ชี้ดูค่าจริงได้เมื่อ AI พิมพ์ค่าปลอมซ้ำตรงตัว ใช้กับข้อความที่พิมพ์/วาง ไฟล์ยังใช้ [TAG]',
                  'Hidden values become made-up ones that look real (a fake name, a 08x-555-… phone number, an ID with a valid check digit that nobody holds). The chat reads naturally, but the AI can’t tell what was hidden. You can still point at one to see the real value when the AI repeats it exactly. Applies to text you type or paste; files still use [TAG].',
                )
              : tr(
                  '[TAG] (ค่าเริ่มต้น): แทนด้วยป้ายชัดเจน เช่น [PERSON_1] AI รู้ว่ามีข้อมูลถูกซ่อน และชี้ดูค่าจริงได้ทุกครั้งที่ AI พิมพ์ป้ายนั้น',
                  '[TAG] (default): hidden values become a clear label such as [PERSON_1]. The AI knows something was hidden, and you can point at the label to see the real value whenever the AI writes it.',
                )}
          </div>
        </div>
        <label className="opt">
          {tr('ถามเมื่อวางข้อความที่มีข้อมูลส่วนตัว', 'Ask when pasting text with personal data')}
          <input className="sw" type="checkbox" checked={settings.askOnPaste} disabled={settings.autoRedactPaste} onChange={(e) => void update({ askOnPaste: e.target.checked })} />
        </label>
        <label className="opt">
          {tr('แทนที่ทันทีเมื่อวาง (ไม่ถาม)', 'Replace on paste (don’t ask)')}
          <input className="sw" type="checkbox" checked={settings.autoRedactPaste} onChange={(e) => void update({ autoRedactPaste: e.target.checked })} />
        </label>
        <label className="opt">
          {tr('ชี้ที่รหัสเพื่อดูค่าจริง (เฉพาะจอนี้)', 'Point at a placeholder to see the real value (on this screen only)')}
          <input className="sw" type="checkbox" checked={settings.rehydrate} onChange={(e) => void update({ rehydrate: e.target.checked })} />
        </label>
        <label className="opt">
          {tr('ใช้โมเดล AI ช่วยตรวจ', 'Use the AI model to help check')}
          <input className="sw" type="checkbox" checked={settings.useMl} onChange={(e) => void update({ useMl: e.target.checked })} />
        </label>
        <div>
          <label className="opt">
            {tr('อ่านข้อความในรูปภาพ (OCR)', 'Read text in pictures (OCR)')}
            <input className="sw" type="checkbox" checked={settings.useOcr} onChange={(e) => void update({ useOcr: e.target.checked })} />
          </label>
          <div className="hint">
            {tr(
              'ตรวจรูปภาพที่แนบ (PNG, JPG, WebP) ด้วย OCR ไทย+อังกฤษในเครื่อง ไม่ส่งรูปไปที่ไหน ชุดข้อมูลประมาณ 8 MB อยู่ในส่วนขยายแล้ว ไม่ต้องดาวน์โหลด โหลดเข้าหน่วยความจำเมื่อมีรูปให้ตรวจเท่านั้น อ่านลายมือและภาพถ่ายเอียงมากไม่ได้',
              'Checks attached pictures (PNG, JPG, WebP) with Thai + English OCR on this device. Pictures are not sent anywhere. The data (about 8 MB) is already inside the extension, so nothing is downloaded, and it is loaded into memory only when a picture is checked. It cannot read handwriting or very tilted photos.',
            )}
          </div>
        </div>
        <div className={settings.useMl ? '' : 'dim'}>
          <div className="opt">
            <label htmlFor="thr">{tr('ความมั่นใจขั้นต่ำของ AI', 'AI minimum confidence')}</label>
            <b className="num">{settings.mlThreshold.toFixed(2)}</b>
          </div>
          <input
            id="thr"
            className="rng"
            type="range"
            min={0.3}
            max={0.95}
            step={0.05}
            value={settings.mlThreshold}
            disabled={!settings.useMl}
            style={{ ['--v' as string]: `${((settings.mlThreshold - 0.3) / 0.65) * 100}%` }}
            onChange={(e) => void update({ mlThreshold: Number(e.target.value) })}
          />
        </div>
      </section>

      <details>
        <summary>{tr('ขั้นสูง', 'Advanced')}</summary>
        <label className="h" htmlFor="mirror">
          {tr('แหล่งโมเดล (mirror)', 'Model source (mirror)')}
        </label>
        <input
          id="mirror"
          className="text"
          placeholder={tr('ว่าง = huggingface.co', 'empty = huggingface.co')}
          defaultValue={settings.modelHost}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (!isAllowedModelHost(v)) return setMirrorError(tr('ใช้ได้เฉพาะ https:// หรือ http://127.0.0.1 (เครื่องนี้) เท่านั้น', 'Only https:// or http://127.0.0.1 (this machine) is allowed'));
            setMirrorError('');
            if (v !== settings.modelHost) void update({ modelHost: v });
          }}
        />
        {mirrorError && <div className="hint err">{mirrorError}</div>}
        <div className="hint">{tr('เช่น http://127.0.0.1:8787/ จาก npm run serve-model ใช้ตอนไม่มีเน็ต', 'For example http://127.0.0.1:8787/ from npm run serve-model, for working offline')}</div>
      </details>

      <footer>
        <button onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html' as '/') })}>{tr('สนามทดลอง', 'Playground')}</button>
        <button
          onClick={async () => {
            const n = await clearAllAliasMaps();
            flash(tr(`ล้างรหัสแทนที่ ${n} บทสนทนาแล้ว`, `Cleared placeholders for ${n} chat${n === 1 ? '' : 's'}`));
          }}
        >
          {tr('ล้างรหัสแทนที่', 'Clear placeholders')}
        </button>
        <button
          onClick={async () => {
            await clearAudit();
            setAudit([]);
            flash(tr('ล้างสถิติแล้ว', 'Stats cleared'));
          }}
        >
          {tr('ล้างสถิติ', 'Clear stats')}
        </button>
        <span className="msg" role="status">
          {msg}
        </span>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<Popup />);
