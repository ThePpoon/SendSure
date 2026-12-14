import { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter-tight/latin-400.css';
import '@fontsource/inter-tight/latin-500.css';
import '@fontsource/inter-tight/latin-600.css';
import '@fontsource/anuphan/thai-400.css';
import '@fontsource/anuphan/thai-500.css';
import '@fontsource/anuphan/thai-600.css';
import { labelOf, familyOf } from '../../src/core/types';
import { detect } from '../../src/pipeline/detect';
import { compileOrg, mergeOrg, parseOrg, sanitizeTag, termError, type CustomRule, type OrgConfig, type RuleKind } from '../../src/org/rules';
import { loadAdminOrg, loadUserOrg, onOrgChanged, saveUserOrg } from '../../src/org/store';
import { loadTeamOrg } from '../../src/team/store';
import { Wordmark } from '../../src/ui/Logo';
import { TeamSection } from './Team';
import './options.css';

/**
 * Organisation rules: what only this organisation knows is sensitive (code names, client lists, its own
 * number formats), and what must never be flagged. Admin rules from Chrome policy are shown read-only.
 * Changes save on their own and apply to open chat tabs at once.
 */

const KIND_LABEL: Record<RuleKind, string> = { words: 'คำ / รายชื่อ', pattern: 'รูปแบบเลข', regex: 'Regex' };
const KIND_HINT: Record<RuleKind, string> = {
  words: 'หนึ่งคำต่อบรรทัด ไม่สนตัวพิมพ์เล็ก/ใหญ่ เช่น ชื่อโครงการ ชื่อลูกค้า ชื่อระบบภายใน',
  pattern: '# = ตัวเลข · @ = ตัวอักษร · * = ตัวอักษรหรือตัวเลข · ขีดหรือเว้นวรรคจะมีหรือไม่มีก็ได้ เช่น EMP-##### จับ EMP-00123 และ emp00123',
  regex: 'JavaScript regular expression หนึ่งตัวต่อบรรทัด (ไม่ต้องใส่ / ครอบ) สำหรับผู้ดูแลที่ต้องการควบคุมละเอียด',
};

const TEMPLATES: Array<{ title: string; desc: string; rule: Omit<CustomRule, 'id' | 'enabled'> }> = [
  { title: 'ชื่อโครงการลับ', desc: 'โค้ดเนม ชื่อผลิตภัณฑ์ที่ยังไม่เปิดตัว', rule: { name: 'ชื่อโครงการลับ', tag: 'PROJECT', kind: 'words', terms: [], block: true } },
  { title: 'ชื่อลูกค้า / คู่ค้า', desc: 'รายชื่อบริษัทหรือบุคคลที่เป็นลูกค้า', rule: { name: 'ชื่อลูกค้า', tag: 'CLIENT', kind: 'words', terms: [], block: false } },
  { title: 'รหัสพนักงาน', desc: 'รูปแบบเลขของบริษัท เช่น EMP-#####', rule: { name: 'รหัสพนักงาน', tag: 'EMPLOYEE_ID', kind: 'pattern', terms: ['EMP-#####'], block: false } },
  { title: 'เลขสัญญา / เคส', desc: 'เช่น CT-####-#### หรือ CASE######', rule: { name: 'เลขสัญญา', tag: 'CONTRACT', kind: 'pattern', terms: [], block: false } },
];

const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8);

function RuleCard({ rule, readOnly, onChange, onDelete }: { rule: CustomRule; readOnly?: boolean; onChange?: (r: CustomRule) => void; onDelete?: () => void }) {
  const [termsText, setTermsText] = useState(rule.terms.join('\n'));
  useEffect(() => setTermsText(rule.terms.join('\n')), [rule.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<CustomRule>) => onChange?.({ ...rule, ...patch });
  const errors = termsText
    .split('\n')
    .map((t) => [t.trim(), termError(rule.kind, t)] as const)
    .filter(([, e]) => e);

  return (
    <article className={`card${rule.enabled ? '' : ' off'}`} data-rule={rule.id}>
      <div className="card-top">
        <input className="name" value={rule.name} placeholder="ชื่อกฎ เช่น ชื่อโครงการลับ" disabled={readOnly} aria-label="ชื่อกฎ" onChange={(e) => set({ name: e.target.value })} />
        <label className="opt-inline" title="ปิดชั่วคราว">
          <input className="sw" type="checkbox" checked={rule.enabled} disabled={readOnly} onChange={(e) => set({ enabled: e.target.checked })} aria-label="เปิดใช้กฎนี้" />
        </label>
      </div>

      <div className="seg" role="radiogroup" aria-label="ชนิดของกฎ">
        {(Object.keys(KIND_LABEL) as RuleKind[]).map((k) => (
          <button key={k} role="radio" aria-checked={rule.kind === k} className={rule.kind === k ? 'on' : ''} disabled={readOnly} onClick={() => set({ kind: k })}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <textarea
        className="terms"
        value={termsText}
        rows={Math.min(8, Math.max(3, termsText.split('\n').length + 1))}
        placeholder={rule.kind === 'words' ? 'Project Falcon\nโครงการเหยี่ยว' : rule.kind === 'pattern' ? 'EMP-#####' : 'CASE-\\d{6}'}
        disabled={readOnly}
        aria-label="รายการ"
        onChange={(e) => {
          setTermsText(e.target.value);
          set({ terms: e.target.value.split('\n').map((t) => t.trim()).filter(Boolean) });
        }}
      />
      <div className="hint">{KIND_HINT[rule.kind]}</div>
      {errors.map(([t, e]) => (
        <div className="hint err" key={t}>
          <code>{t}</code> — {e}
        </div>
      ))}

      <div className="card-foot">
        <label className="tag">
          แทนด้วย
          <code>[</code>
          <input value={rule.tag} disabled={readOnly} aria-label="ชื่อรหัสที่ใช้แทน" onChange={(e) => set({ tag: e.target.value.toUpperCase() })} onBlur={() => set({ tag: sanitizeTag(rule.tag) })} />
          <code>_1]</code>
        </label>
        <label className="opt-inline">
          <input className="ck" type="checkbox" checked={rule.block} disabled={readOnly} onChange={(e) => set({ block: e.target.checked })} />
          ห้ามส่งค่าจริง
        </label>
        <div className="grow" />
        {!readOnly && (
          <button className="link" onClick={onDelete}>
            ลบกฎ
          </button>
        )}
      </div>
    </article>
  );
}

/** Live preview: what ThaiGuard would flag in a sample, with every layer plus these rules. */
function Tester({ org }: { org: OrgConfig }) {
  const [text, setText] = useState('สรุปความคืบหน้า Project Falcon ของลูกค้า ACME ให้หน่อย ผู้รับผิดชอบ EMP-00123 โทร 081-234-5678');
  const compiled = useMemo(() => compileOrg(org), [org]);
  const spans = useMemo(() => detect(text, { org: compiled }), [text, compiled]);
  const parts: Array<{ t: string; s?: (typeof spans)[number] }> = [];
  let c = 0;
  for (const s of spans) {
    parts.push({ t: text.slice(c, s.start) }, { t: text.slice(s.start, s.end), s });
    c = s.end;
  }
  parts.push({ t: text.slice(c) });

  return (
    <section>
      <h2>ทดลองตรวจ</h2>
      <p className="sub">พิมพ์ตัวอย่างข้อความ แล้วดูว่า SendSure จะถามเรื่องอะไรบ้าง (กฎในเครื่อง + กฎขององค์กร · ยังไม่รวมโมเดล AI)</p>
      <textarea className="terms sample" rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="ข้อความทดลอง" />
      <div className="preview" aria-live="polite">
        {parts.map((p, i) =>
          p.s ? (
            <mark key={i} className={p.s.type === 'CUSTOM' ? 'org' : ''} title={labelOf(p.s)}>
              {p.t}
            </mark>
          ) : (
            <span key={i}>{p.t}</span>
          ),
        )}
      </div>
      <ul className="found">
        {spans.length === 0 && <li className="muted">ไม่พบอะไร — ข้อความนี้จะส่งได้เลยโดยไม่ถาม</li>}
        {spans.map((s, i) => (
          <li key={i}>
            <span className="kind">{labelOf(s)}</span>
            <span className="grow val">{text.slice(s.start, s.end)}</span>
            <code>[{familyOf(s)}_…]</code>
            {s.type === 'CUSTOM' && <span className="pill">องค์กร</span>}
            {(s.action === 'block' || s.type === 'SECRET') && <span className="pill dark">ห้ามส่ง</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Options() {
  const [admin, setAdmin] = useState<OrgConfig>({ rules: [], allow: [] });
  const [team, setTeam] = useState<OrgConfig>({ rules: [], allow: [] });
  const [user, setUser] = useState<OrgConfig | null>(null);
  const [allowText, setAllowText] = useState('');
  const [status, setStatus] = useState('');
  const saveTimer = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const load = () => {
      void loadAdminOrg().then(setAdmin);
      void loadTeamOrg().then(setTeam);
      void loadUserOrg().then((u) => {
        setUser((prev) => prev ?? u);
        setAllowText((prev) => prev || u.allow.join('\n'));
      });
    };
    load();
    onOrgChanged(() => {
      void loadAdminOrg().then(setAdmin);
      void loadTeamOrg().then(setTeam);
    });
  }, []);

  const update = (next: OrgConfig) => {
    setUser(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveUserOrg(next).then(() => {
        setStatus('บันทึกแล้ว · ใช้กับแท็บแชทที่เปิดอยู่ทันที');
        window.setTimeout(() => setStatus(''), 2500);
      });
    }, 350);
  };

  if (!user) return null;
  const merged = mergeOrg(mergeOrg(admin, team), user);
  const setRule = (i: number, r: CustomRule) => update({ ...user, rules: user.rules.map((x, j) => (j === i ? r : x)) });
  const addRule = (t: (typeof TEMPLATES)[number]['rule'] | null) =>
    update({
      ...user,
      rules: [...user.rules, { id: newId(), enabled: true, ...(t ?? { name: '', tag: 'CUSTOM', kind: 'words', terms: [], block: false }) }],
    });

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(parseOrg(user), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'thaiguard-org-rules.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importJson = async (f: File) => {
    try {
      const cfg = parseOrg(JSON.parse(await f.text()));
      const ids = new Set(user.rules.map((r) => r.id));
      const rules = cfg.rules.map((r) => (ids.has(r.id) ? { ...r, id: newId() } : r));
      const allow = [...new Set([...user.allow, ...cfg.allow])];
      update({ rules: [...user.rules, ...rules], allow });
      setAllowText(allow.join('\n'));
      setStatus(`นำเข้า ${rules.length} กฎ, ${cfg.allow.length} รายการยกเว้น`);
    } catch {
      setStatus('ไฟล์ไม่ใช่ JSON ของ SendSure');
    }
  };

  return (
    <main>
      <header>
        <div className="brand">
          <Wordmark height={40} />
        </div>
        <h1>ข้อมูลขององค์กร</h1>
        <p className="sub">
          เพิ่มข้อมูลที่เฉพาะองค์กรของคุณรู้ว่าสำคัญ เช่น ชื่อโครงการ รายชื่อลูกค้า รูปแบบรหัสพนักงาน SendSure จะถามก่อนส่งเหมือนข้อมูลส่วนตัวอื่น
          และแทนด้วยรหัสที่คุณตั้ง ทั้งหมดทำงานในเครื่อง ไม่มีการส่งออก
        </p>
      </header>

      <Tester org={merged} />

      <TeamSection />

      {team.rules.length + team.allow.length > 0 && (
        <section>
          <h2>
            จากคอนโซลขององค์กร <span className="pill dark">ล็อก</span>
          </h2>
          <p className="sub">ผู้ดูแลแก้ได้ในคอนโซล SendSure แผน Team ซิงก์มาเก็บในเครื่องนี้ ใช้ได้แม้ออฟไลน์</p>
          <div className="cards">
            {team.rules.map((r) => (
              <RuleCard key={r.id} rule={r} readOnly />
            ))}
          </div>
          {team.allow.length > 0 && <div className="hint">ยกเว้น: {team.allow.join(', ')}</div>}
        </section>
      )}

      {admin.rules.length + admin.allow.length > 0 && (
        <section>
          <h2>
            จากผู้ดูแลระบบ <span className="pill dark">ล็อก</span>
          </h2>
          <p className="sub">กำหนดผ่าน Chrome enterprise policy แก้ที่นี่ไม่ได้</p>
          <div className="cards">
            {admin.rules.map((r) => (
              <RuleCard key={r.id} rule={r} readOnly />
            ))}
          </div>
          {admin.allow.length > 0 && <div className="hint">ยกเว้น: {admin.allow.join(', ')}</div>}
        </section>
      )}

      <section>
        <h2>กฎของคุณ ({user.rules.length})</h2>
        <div className="cards">
          {user.rules.map((r, i) => (
            <RuleCard key={r.id} rule={r} onChange={(x) => setRule(i, x)} onDelete={() => update({ ...user, rules: user.rules.filter((_, j) => j !== i) })} />
          ))}
        </div>
        <div className="templates">
          {TEMPLATES.map((t) => (
            <button key={t.title} className="tpl" onClick={() => addRule(t.rule)}>
              <b>+ {t.title}</b>
              <span>{t.desc}</span>
            </button>
          ))}
          <button className="tpl" onClick={() => addRule(null)}>
            <b>+ กฎเปล่า</b>
            <span>กำหนดเองทั้งหมด</span>
          </button>
        </div>
      </section>

      <section>
        <h2>ไม่ต้องถาม</h2>
        <p className="sub">ค่าที่ไม่ใช่ความลับ SendSure จะไม่ถามเลย แม้กฎอื่นหรือโมเดล AI จะจับได้ เช่น เบอร์ call center หรืออีเมลกลางของบริษัท หนึ่งรายการต่อบรรทัด</p>
        <textarea
          className="terms"
          rows={4}
          value={allowText}
          placeholder={'02-123-4567\ncontact@company.co.th'}
          aria-label="รายการที่ไม่ต้องถาม"
          onChange={(e) => {
            setAllowText(e.target.value);
            update({ ...user, allow: e.target.value.split('\n').map((t) => t.trim()).filter((t) => t.length >= 2) });
          }}
        />
      </section>

      <footer>
        <button onClick={exportJson}>ส่งออก JSON</button>
        <button onClick={() => fileRef.current?.click()}>นำเข้า JSON</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void importJson(e.target.files[0])} />
        <span className="msg" role="status">
          {status}
        </span>
      </footer>
      <p className="sub small">
        แจกกฎให้ทั้งองค์กร: ส่งออก JSON แล้วให้ผู้ดูแลตั้งเป็น Chrome policy (คีย์ <code>rules</code> และ <code>allow</code>) ดูวิธีใน README หัวข้อ "องค์กร"
      </p>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<Options />);
