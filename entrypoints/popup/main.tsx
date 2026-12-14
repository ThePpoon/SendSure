import { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter-tight/latin-400.css';
import '@fontsource/inter-tight/latin-500.css';
import '@fontsource/inter-tight/latin-600.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import '@fontsource/anuphan/thai-600.css';
import { ENTITY_TYPES, TYPE_LABEL_TH, type EntityType } from '../../src/core/types';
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
      <div className="h">ส่งตามจริงโดยไม่ถามซ้ำ ({items.length})</div>
      <ul className="kept-list">
        {items.map((k) => (
          <li key={`${k.chat}|${k.key}`}>
            <span className="kept-type">{k.label}</span>
            <span className="grow kept-val">{k.masked}</span>
            <button className="kept-del" onClick={() => void unkeep(k.chat, k.key)} aria-label={`เลิกยกเว้น ${k.label}`}>
              ลบ
            </button>
          </li>
        ))}
      </ul>
      <div className="hint">ลบแล้ว SendSure จะถามเรื่องค่านั้นอีกครั้งเมื่อส่ง</div>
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
          <b>ข้อมูลขององค์กร</b>
          <span className="hint">
            {n && n.rules > 0
              ? `ใช้อยู่ ${n.rules} กฎ${n.admin ? ` (จากผู้ดูแล ${n.admin})` : ''}`
              : 'เพิ่มชื่อโครงการ รายชื่อลูกค้า รูปแบบรหัสของบริษัท'}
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
      setError('เปิดหน้า ChatGPT / Claude / Gemini แล้วกดใหม่ ถ้าเพิ่งติดตั้งหรือรีโหลด extension ให้รีเฟรชหน้านั้นก่อน (F5)');
    } finally {
      setBusy(false);
    }
  };

  const passed = results?.filter((r) => r.ok).length ?? 0;
  return (
    <section className="selftest">
      <div className="row">
        <span className="muted">ทดสอบระบบบนหน้านี้</span>
        <button className="test-btn" onClick={() => void run()} disabled={busy}>
          {busy ? 'กำลังทดสอบ…' : 'ทดสอบ'}
        </button>
      </div>
      <div className="hint">ใช้ข้อมูลปลอม ไม่ส่งข้อความจริง ช่องพิมพ์ต้องว่างก่อน</div>
      {error && <div className="hint err">{error}</div>}
      {results && (
        <>
          <div className="test-sum">
            ผ่าน {passed}/{results.length}
          </div>
          <ul className="test-list">
            {results.map((r, i) => (
              <li key={i} className={r.ok ? 'ok' : 'bad'}>
                <span className="mark" aria-label={r.ok ? 'ผ่าน' : 'ไม่ผ่าน'}>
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
  if (!s) return 'กำลังตรวจสอบ…';
  switch (s.state) {
    case 'ready':
      return `พร้อม · ${s.device === 'webgpu' ? 'WebGPU' : 'CPU'}`;
    case 'loading':
      return `กำลังโหลด ${Math.round(s.progress)}%`;
    case 'error':
      return 'โหลดไม่สำเร็จ · ใช้กฎไทยอย่างเดียว';
    default:
      return 'ยังไม่โหลด';
  }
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

  useEffect(() => {
    void loadSettings().then(setSettings);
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
      .map(([t, n]) => `${TYPE_LABEL_TH[t as EntityType]} ${n}`);
    return { events: recent.length, items, top };
  }, [audit]);

  const shownItems = useCountUp(stats.items);

  if (!settings) return null;

  const update = async (patch: Partial<Settings>) => setSettings(await saveSettings(patch));
  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 2000);
  };

  return (
    <div className={`p${settings.active ? '' : ' off'}`}>
      <header className="hero">
        <GrainField calm={!settings.active} fallback={<Grain />} />
        <div className="hero-in">
          <div className="hero-top">
            <span className="word">
              <Wordmark height={30} light />
            </span>
            <label className="on">
              {settings.active ? 'เปิดอยู่' : 'ปิดอยู่'}
              <input
                className="sw inv"
                type="checkbox"
                checked={settings.active}
                onChange={(e) => void update({ active: e.target.checked })}
                aria-label="เปิดหรือปิด SendSure"
              />
            </label>
          </div>
          <div className="grow" />
          <div className="big" aria-label={String(stats.items)}>{shownItems}</div>
          <div className="cap">รายการที่ปกป้องใน 7 วัน</div>
          <div className="meta">{[`${stats.events} ครั้ง`, ...stats.top].join(' · ')}</div>
        </div>
      </header>

      <section className="model">
        <div className="row">
          <span className="muted">โมเดล AI</span>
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
        {status?.state !== 'ready' && <div className="hint">ระหว่างนี้กฎภาษาไทยทำงานเต็มที่แล้ว</div>}
      </section>

      <SelfTest />

      <KeptList />

      <OrgLink />

      <section>
        <div className="h">ประเภทข้อมูล</div>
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
              {TYPE_LABEL_TH[t]}
            </label>
          ))}
        </div>
      </section>

      <section className="opts">
        <label className="opt">
          ถามเมื่อวางข้อความที่มีข้อมูลส่วนตัว
          <input className="sw" type="checkbox" checked={settings.askOnPaste} disabled={settings.autoRedactPaste} onChange={(e) => void update({ askOnPaste: e.target.checked })} />
        </label>
        <label className="opt">
          แทนที่ทันทีเมื่อวาง (ไม่ถาม)
          <input className="sw" type="checkbox" checked={settings.autoRedactPaste} onChange={(e) => void update({ autoRedactPaste: e.target.checked })} />
        </label>
        <label className="opt">
          ชี้ที่รหัสเพื่อดูค่าจริง (เฉพาะจอนี้)
          <input className="sw" type="checkbox" checked={settings.rehydrate} onChange={(e) => void update({ rehydrate: e.target.checked })} />
        </label>
        <label className="opt">
          ใช้โมเดล AI ช่วยตรวจ
          <input className="sw" type="checkbox" checked={settings.useMl} onChange={(e) => void update({ useMl: e.target.checked })} />
        </label>
        <div className={settings.useMl ? '' : 'dim'}>
          <div className="opt">
            <label htmlFor="thr">ความมั่นใจขั้นต่ำของ AI</label>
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
        <summary>ขั้นสูง</summary>
        <label className="h" htmlFor="mirror">
          แหล่งโมเดล (mirror)
        </label>
        <input
          id="mirror"
          className="text"
          placeholder="ว่าง = huggingface.co"
          defaultValue={settings.modelHost}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (!isAllowedModelHost(v)) return setMirrorError('ใช้ได้เฉพาะ https:// หรือ http://127.0.0.1 (เครื่องนี้) เท่านั้น');
            setMirrorError('');
            if (v !== settings.modelHost) void update({ modelHost: v });
          }}
        />
        {mirrorError && <div className="hint err">{mirrorError}</div>}
        <div className="hint">เช่น http://127.0.0.1:8787/ จาก npm run serve-model ใช้ตอนไม่มีเน็ต</div>
      </details>

      <footer>
        <button
          onClick={async () => {
            const n = await clearAllAliasMaps();
            flash(`ล้างรหัสแทนที่ ${n} บทสนทนาแล้ว`);
          }}
        >
          ล้างรหัสแทนที่
        </button>
        <button
          onClick={async () => {
            await clearAudit();
            setAudit([]);
            flash('ล้างสถิติแล้ว');
          }}
        >
          ล้างสถิติ
        </button>
        <span className="msg" role="status">
          {msg}
        </span>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<Popup />);
