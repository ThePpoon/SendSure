import { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter-tight/latin-400.css';
import '@fontsource/inter-tight/latin-600.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-600.css';
import { isLocked, labelOf, type Span } from '../../src/core/types';
import { setLang, tr } from '../../src/i18n';
import { combine, detectLocal, filterEnabled } from '../../src/pipeline/detect';
import { emptyAliasMap, type ReplaceStyle } from '../../src/pipeline/alias';
import { maskText } from '../../src/pipeline/mask';
import { redact } from '../../src/pipeline/redact';
import { compileOrg } from '../../src/org/rules';
import { loadOrg } from '../../src/org/store';
import { sendToBackground, type MlScanResponse, type ModelStatus } from '../../src/messaging/protocol';
import { loadSettings, onSettingsChanged, type Settings } from '../../src/storage/settings';
import { Wordmark } from '../../src/ui/Logo';
import { useLang } from '../../src/ui/useLang';
import './check.css';

/**
 * "Check selected text with SendSure" (the right-click menu): what SendSure would find in the text you selected on any
 * page, and a redacted copy to take away. The text arrives through chrome.storage.session under a random key (never in a
 * URL), is read once here, and goes nowhere: detection runs in this window, and the copy goes to your clipboard.
 */
type Mode = ReplaceStyle | 'mask';

function useSelection(): { text: string | null; missing: boolean } {
  const [text, setText] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const key = decodeURIComponent(location.hash.slice(1));
    if (!key) return setMissing(true);
    void chrome.storage.session.get(key).then(async (got) => {
      const t = got[key];
      await chrome.storage.session.remove(key); // read once
      if (typeof t === 'string') setText(t);
      else setMissing(true);
    });
  }, []);
  return { text, missing };
}

function Check() {
  useLang();
  const { text, missing } = useSelection();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [org, setOrg] = useState<ReturnType<typeof compileOrg> | null>(null);
  const [ml, setMl] = useState<{ state: 'off' | 'running' | 'done' | 'failed'; spans: Span[] }>({ state: 'off', spans: [] });
  const [mode, setMode] = useState<Mode>('tag');
  const [off, setOff] = useState<Set<string>>(new Set()); // findings the user un-ticked, by "start-end"
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void loadSettings().then((s) => {
      setLang(s.lang);
      setSettings(s);
      setMode(s.replaceStyle === 'realistic' ? 'realistic' : 'tag');
    });
    onSettingsChanged((s) => {
      setLang(s.lang);
      setSettings(s);
    });
    void loadOrg().then((o) => setOrg(compileOrg(o)));
  }, []);

  // The AI model joins in when it is on and ready; the rules never wait for it.
  useEffect(() => {
    if (!text || !settings?.useMl) return;
    let alive = true;
    void (async () => {
      const status = await sendToBackground<ModelStatus>({ type: 'MODEL_STATUS' }).catch(() => null);
      if (!status || status.state !== 'ready') return;
      setMl({ state: 'running', spans: [] });
      const res = await sendToBackground<MlScanResponse>({ type: 'ML_SCAN', text, threshold: settings.mlThreshold }).catch(() => null);
      if (!alive) return;
      setMl(res?.ok ? { state: 'done', spans: res.spans } : { state: 'failed', spans: [] });
    })();
    return () => void (alive = false);
  }, [text, settings?.useMl, settings?.mlThreshold]);

  const spans = useMemo(() => {
    if (!text || !settings || !org) return [];
    const local = detectLocal(text, { enabled: settings.enabled, org });
    return filterEnabled(combine(local, ml.spans, text, { org }), settings.enabled);
  }, [text, settings, org, ml.spans]);

  const keyOf = (s: Span) => `${s.start}-${s.end}`;
  const chosen = useMemo(() => spans.filter((s) => isLocked(s) || !off.has(keyOf(s))), [spans, off]);
  const result = useMemo(() => {
    if (!text) return '';
    return (mode === 'mask' ? maskText(text, chosen) : redact(text, chosen, emptyAliasMap(), undefined, mode)).text;
  }, [text, chosen, mode]);

  const copy = async () => {
    await navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (missing) {
    return (
      <main>
        <Header />
        <p className="sub">{tr('ไม่พบข้อความที่เลือก ลองเลือกข้อความแล้วคลิกขวาอีกครั้ง', 'The selected text is no longer available. Select the text and right-click again.')}</p>
      </main>
    );
  }
  if (text === null || !settings || !org) return <main><Header /></main>;

  const rawSlice = (s: Span) => text.slice(s.start, s.end);
  return (
    <main>
      <Header />
      <h1>
        {spans.length === 0
          ? tr('ไม่พบข้อมูลส่วนตัว', 'No personal data found')
          : tr(`พบข้อมูลส่วนตัว ${spans.length} รายการ`, `${spans.length} item${spans.length === 1 ? '' : 's'} of personal data found`)}
      </h1>
      <p className="sub">
        {tr('ตรวจในเครื่องนี้เท่านั้น ข้อความไม่ถูกส่งไปที่ใด และหน้าต่างนี้ไม่เก็บข้อความไว้', 'Checked on this device only. The text is not sent anywhere, and this window does not keep it.')}
        {ml.state === 'running' && ` ${tr('โมเดล AI กำลังตรวจเพิ่ม…', 'The AI model is checking too…')}`}
        {ml.state === 'failed' && ` ${tr('โมเดล AI ตรวจไม่สำเร็จ ผลนี้มาจากกฎอย่างเดียว', 'The AI model failed; this result comes from the rules only.')}`}
      </p>

      {spans.length > 0 && (
        <>
          <ul className="found">
            {spans.map((s) => {
              const locked = isLocked(s);
              const on = locked || !off.has(keyOf(s));
              return (
                <li key={keyOf(s)}>
                  <input
                    type="checkbox"
                    className="ck"
                    checked={on}
                    disabled={locked}
                    aria-label={`${labelOf(s)}: ${rawSlice(s)}`}
                    onChange={(e) =>
                      setOff((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.delete(keyOf(s));
                        else next.add(keyOf(s));
                        return next;
                      })
                    }
                  />
                  <span className="kind">{labelOf(s)}</span>
                  <span className="grow val">{rawSlice(s)}</span>
                </li>
              );
            })}
          </ul>

          <div className="row">
            <label htmlFor="mode">{tr('รูปแบบ', 'Style')}</label>
            <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="tag">[TAG]</option>
              <option value="mask">{tr('ปิดบางส่วน (xxx-xxx-0142)', 'Partly masked (xxx-xxx-0142)')}</option>
              <option value="realistic">{tr('ค่าปลอมที่ดูสมจริง', 'Realistic made-up values')}</option>
            </select>
          </div>
          <label className="lbl" htmlFor="result">{tr('ข้อความที่ปิดข้อมูลแล้ว', 'Redacted text')}</label>
          <textarea id="result" className="result" readOnly rows={8} value={result} />
          <div className="actions">
            <button className="primary" onClick={() => void copy()} disabled={chosen.length === 0}>
              {copied ? tr('คัดลอกแล้ว', 'Copied') : tr('คัดลอกข้อความที่ปิดข้อมูลแล้ว', 'Copy the redacted text')}
            </button>
            <button onClick={() => window.close()}>{tr('ปิด', 'Close')}</button>
          </div>
        </>
      )}
      {spans.length === 0 && (
        <div className="actions">
          <button onClick={() => window.close()}>{tr('ปิด', 'Close')}</button>
        </div>
      )}
    </main>
  );
}

function Header() {
  return (
    <header>
      <Wordmark height={26} />
    </header>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<Check />);
