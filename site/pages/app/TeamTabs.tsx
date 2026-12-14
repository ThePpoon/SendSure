import type { Session } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { TYPE_LABEL_EN, TYPE_LABEL_TH, type EntityType } from '../../../src/core/types';
import { parseOrg, sanitizeTag, termError, type CustomRule, type RuleKind } from '../../../src/org/rules';
import { useLang, useT } from '../../i18n';
import { A } from '../../ui';
import { ApiError, api, sb, type Org, type Role, type Subscription } from './client';
import { useConfirm } from './confirm';
import { useReauth } from './mfa';
import { isLive } from './plan';
import { ReportCard } from './Report';
import { addTemplate, TEMPLATES, type RuleTemplate } from '../../../src/org/templates';
import { Preview, RuleList } from '../../TemplateList';
import { DeployWizard, DeploymentStatus } from './Wizard';
import { Msg, useDate, useErrorText } from './shared';

/**
 * Team tabs of the console: organisation rules (validated with the extension's own code, src/org/rules.ts),
 * deployment (licence key and Chrome policy JSON) and opt-in stats (entity type + count, never content).
 */

export interface TeamData {
  org: Org;
  role: Role;
  sub: Subscription | null;
  session: Session;
}

interface OrgRulesRow {
  rules: unknown[];
  allow: string[];
  stats_enabled: boolean;
  version: number;
  updated_at: string;
}

const live = (s: Subscription | null) => isLive(s);

function useOrgRules(orgId: string) {
  const [row, setRow] = useState<OrgRulesRow | null | undefined>(undefined);
  const load = async () => {
    const { data } = await sb().from('org_rules').select('rules, allow, stats_enabled, version, updated_at').eq('org_id', orgId).maybeSingle();
    setRow((data as OrgRulesRow | null) ?? null);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);
  return { row, reload: load };
}

function PlanNeeded() {
  const t = useT();
  return (
    <div className="callout">
      <p>
        {t(
          'การจัดการจากคอนโซลเป็นฟีเจอร์ของแผน Team ดูได้อย่างเดียวจนกว่าจะเปิดแผนในหน้าการชำระเงิน กฎในส่วนขยายและการแจกผ่าน Chrome policy ยังใช้ได้ฟรี',
          'Managing this from the console is a Team feature: read-only until the plan is active (Billing tab). Rules in the extension and rollout through Chrome policy stay free.',
        )}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ rules

const KINDS: RuleKind[] = ['words', 'pattern', 'regex'];
const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8);

export function RulesTab({ d }: { d: TeamData }) {
  const t = useT();
  const { lang } = useLang();
  const date = useDate();
  const errText = useErrorText();
  const { row, reload } = useOrgRules(d.org.id);
  const [rules, setRules] = useState<CustomRule[] | null>(null);
  const [allowText, setAllowText] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [problems, setProblems] = useState<Array<{ rule: number; term?: string; message: string }>>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [showTpl, setShowTpl] = useState(false);
  const canEdit = d.role !== 'member' && live(d.sub);
  const kindLabel: Record<RuleKind, string> = { words: t('คำ / รายชื่อ', 'Words / names'), pattern: t('รูปแบบเลข', 'Number pattern'), regex: 'Regex' };

  useEffect(() => {
    if (row === undefined) return;
    const cfg = parseOrg({ rules: row?.rules ?? [], allow: row?.allow ?? [] }, true);
    setRules(cfg.rules);
    setAllowText(cfg.allow.join('\n'));
  }, [row]);

  if (rules === null) return <p className="console-loading">{t('กำลังโหลด…', 'Loading…')}</p>;

  const set = (i: number, r: Partial<CustomRule>) => setRules(rules.map((x, j) => (j === i ? { ...x, ...r } : x)));
  const add = (r: Partial<CustomRule> = {}) => setRules([...rules, { id: newId(), name: '', tag: 'CUSTOM', kind: 'words', terms: [], block: false, enabled: true, ...r }]);

  async function save() {
    setBusy(true);
    setMsg(null);
    setProblems([]);
    try {
      const allow = allowText.split('\n').map((s) => s.trim()).filter((s) => s.length >= 2);
      const r = await api<{ version: number }>(d.session, `/orgs/${d.org.id}/rules`, { rules, allow }, 'PUT');
      setMsg({ kind: 'ok', text: t(`บันทึกแล้ว (รุ่นที่ ${r.version}) ส่วนขยายของสมาชิกจะได้รับภายในไม่กี่ชั่วโมง`, `Saved (version ${r.version}). Members’ extensions pick it up within a few hours.`) });
      await reload();
    } catch (e) {
      if (e instanceof ApiError && e.message === 'invalid_rules') setProblems(((e.detail as { problems?: typeof problems })?.problems ?? []) as typeof problems);
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  function addTpl(tpl: RuleTemplate) {
    const { config, added } = addTemplate({ rules: rules ?? [], allow: allowText.split('\n').map((s) => s.trim()).filter(Boolean) }, tpl, lang);
    setRules(config.rules);
    setAllowText(config.allow.join('\n'));
    setShowTpl(false);
    setMsg({
      kind: 'ok',
      text: added
        ? t(`เพิ่ม ${added} กฎจาก “${tpl.name.th}” แล้ว ตรวจและแก้ให้ตรงกับองค์กร แล้วกด “บันทึก” เพื่อใช้`, `Added ${added} rules from “${tpl.name.en}”. Check them against your formats, then press Save to apply.`)
        : t('เพิ่มแม่แบบนี้ไว้แล้ว', 'That template is already added'),
    });
  }

  async function importJson(f: File) {
    try {
      const cfg = parseOrg(JSON.parse(await f.text()), true);
      setRules([...(rules ?? []), ...cfg.rules.map((r) => ({ ...r, id: newId() }))]);
      setAllowText([...new Set([...allowText.split('\n').filter(Boolean), ...cfg.allow])].join('\n'));
      setMsg({ kind: 'ok', text: t(`นำเข้า ${cfg.rules.length} กฎ กด “บันทึก” เพื่อใช้`, `Imported ${cfg.rules.length} rules. Press Save to apply.`) });
    } catch {
      setMsg({ kind: 'err', text: t('ไฟล์ไม่ใช่ JSON ของ SendSure', 'That file isn’t SendSure JSON') });
    }
  }

  return (
    <section className="rules-tab">
      {!live(d.sub) && <PlanNeeded />}
      <p className="sub">
        {t(
          'ข้อมูลที่เฉพาะองค์กรของคุณรู้ว่าสำคัญ เช่น ชื่อโครงการ รายชื่อลูกค้า รูปแบบรหัสพนักงาน กฎเหล่านี้ส่งไปที่ส่วนขยายของสมาชิกทุกคนที่ใช้คีย์ใบอนุญาตขององค์กร และตรวจในเครื่องของแต่ละคน เราเก็บแค่กฎ ไม่เคยเห็นข้อความที่ตรวจ',
          'Data only your organisation knows is sensitive: project names, client lists, staff ID formats. These rules go to every member’s extension that uses your licence key, and are checked on each person’s device. We store the rules; we never see what they are checked against.',
        )}
        {row?.updated_at && <> {t(`· แก้ไขล่าสุด ${date(row.updated_at)} (รุ่นที่ ${row.version})`, `· Last changed ${date(row.updated_at)} (version ${row.version})`)}</>}
      </p>
      {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}

      {rules.length === 0 && (
        <div className="empty-state" role="status">
          <h2 className="h-card">{t('ยังไม่มีกฎขององค์กร', 'No organisation rules yet')}</h2>
          <p>
            {t(
              'กฎคือคำหรือรูปแบบเลขที่เฉพาะองค์กรคุณ เช่น ชื่อโครงการลับ หรือรหัสพนักงาน SendSure ปิดข้อมูลส่วนบุคคลทั่วไปให้อยู่แล้วโดยไม่ต้องมีกฎ เริ่มจากแม่แบบสำหรับองค์กรแบบคุณ หรือเพิ่มกฎเอง',
              'Rules are words or number patterns only your organisation has, like a secret project name or staff IDs. SendSure already hides common personal data without any rules. Start from a template for an organisation like yours, or add your own.',
            )}
          </p>
          {canEdit ? (
            <div className="btn-row">
              <button type="button" className="btn btn-primary" onClick={() => setShowTpl(true)}>
                {t('เริ่มจากแม่แบบ', 'Start from a template')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => add()}>
                {t('เพิ่มกฎแรก', 'Add a first rule')}
              </button>
            </div>
          ) : (
            <p className="hint">{t('ผู้ดูแลองค์กรเพิ่มกฎได้เมื่อมีแผน Team ที่ใช้งานอยู่', 'Admins can add rules once a Team plan or trial is active.')}</p>
          )}
        </div>
      )}
      <div className="rule-list">
        {rules.map((r, i) => {
          const local = r.terms.map((term) => ({ term, err: termError(r.kind, term) })).filter((x) => x.err);
          const server = problems.filter((p) => p.rule === i);
          return (
            <fieldset className="rule-card" key={r.id} disabled={!canEdit}>
              <div className="rule-head">
                <input aria-label={t('ชื่อกฎ', 'Rule name')} placeholder={t('ชื่อกฎ เช่น ชื่อโครงการลับ', 'Rule name, e.g. Secret projects')} value={r.name} onChange={(e) => set(i, { name: e.target.value })} />
                <input
                  aria-label={t('รหัสแทนค่า', 'Placeholder tag')}
                  className="mono"
                  value={r.tag}
                  onChange={(e) => set(i, { tag: e.target.value.toUpperCase() })}
                  onBlur={(e) => set(i, { tag: sanitizeTag(e.target.value) })}
                />
                <select aria-label={t('ชนิด', 'Kind')} value={r.kind} onChange={(e) => set(i, { kind: e.target.value as RuleKind })}>
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {kindLabel[k]}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                aria-label={t('คำหรือรูปแบบ หนึ่งรายการต่อบรรทัด', 'Terms, one per line')}
                rows={Math.min(8, Math.max(2, r.terms.length + 1))}
                value={r.terms.join('\n')}
                placeholder={r.kind === 'pattern' ? 'EMP-#####' : r.kind === 'regex' ? '\\bPRJ-\\d{4}\\b' : 'Project Falcon'}
                onChange={(e) => set(i, { terms: e.target.value.split('\n') })}
                onBlur={() => set(i, { terms: r.terms.map((x) => x.trim()).filter(Boolean) })}
              />
              {[...local.map((x) => `${x.term}: ${x.err}`), ...server.map((p) => (p.term ? `${p.term}: ${p.message}` : p.message))].map((m) => (
                <p className="rule-err" key={m}>
                  {m}
                </p>
              ))}
              <div className="rule-foot">
                <label>
                  <input type="checkbox" checked={r.block} onChange={(e) => set(i, { block: e.target.checked })} /> {t('ห้ามส่งค่าจริง', 'Never allow the original')}
                </label>
                <label>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} /> {t('เปิดใช้', 'Enabled')}
                </label>
                {canEdit && (
                  <button type="button" className="linkish" onClick={() => setRules(rules.filter((_, j) => j !== i))}>
                    {t('ลบกฎ', 'Delete rule')}
                  </button>
                )}
              </div>
            </fieldset>
          );
        })}
      </div>

      {canEdit && (
        <div className="btn-row">
          <button type="button" className="btn btn-ghost" onClick={() => add({ name: t('ชื่อโครงการลับ', 'Secret projects'), tag: 'PROJECT', block: true })}>
            + {t('ชื่อโครงการ', 'Project names')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => add({ name: t('ชื่อลูกค้า', 'Clients'), tag: 'CLIENT' })}>
            + {t('รายชื่อลูกค้า', 'Client list')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => add({ name: t('รหัสพนักงาน', 'Staff ID'), tag: 'EMPLOYEE_ID', kind: 'pattern', terms: ['EMP-#####'] })}>
            + {t('รหัสพนักงาน', 'Staff ID')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => add()}>
            + {t('กฎเปล่า', 'Blank rule')}
          </button>
        </div>
      )}

      <div className="field full allow-field">
        <label htmlFor="allow">{t('ไม่ต้องถาม (หนึ่งรายการต่อบรรทัด)', 'Never flag (one per line)')}</label>
        <span className="hint">{t('ค่าที่ไม่ใช่ความลับ เช่น เบอร์ call center อีเมลกลางของบริษัท', 'Values that aren’t secret, like your call-centre number or general email.')}</span>
        <textarea id="allow" rows={3} value={allowText} disabled={!canEdit} onChange={(e) => setAllowText(e.target.value)} placeholder={'02-123-4567\ncontact@company.example'} />
      </div>

      {showTpl && canEdit && (
        <div className="card tpl-import" role="region" aria-label={t('แม่แบบกฎ', 'Rule templates')}>
          <p className="hint">{t('เลือกแม่แบบ ดูกฎและตัวอย่างก่อน แล้วเพิ่มลงในกฎของคุณ (ยังไม่ส่งถึงใคร จนกว่าจะกดบันทึก)', 'Pick a template, preview its rules, then add it to yours. Nothing is sent to anyone until you press Save.')}</p>
          {TEMPLATES.map((tpl) => (
            <details key={tpl.id}>
              <summary>
                <b>{tpl.name[lang]}</b> · {tpl.summary[lang]}
              </summary>
              <RuleList tpl={tpl} />
              <Preview tpl={tpl} />
              <button type="button" className="btn btn-primary" onClick={() => addTpl(tpl)}>
                {t(`เพิ่ม “${tpl.name.th}” (${tpl.rules.length} กฎ)`, `Add “${tpl.name.en}” (${tpl.rules.length} rules)`)}
              </button>
            </details>
          ))}
        </div>
      )}

      <div className="btn-row">
        {canEdit && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
            {busy ? t('กำลังบันทึก…', 'Saving…') : t('บันทึกและส่งให้ทุกคน', 'Save and send to everyone')}
          </button>
        )}
        {canEdit && (
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            {t('นำเข้า JSON จากส่วนขยาย', 'Import JSON from the extension')}
          </button>
        )}
        {canEdit && (
          <button type="button" className="btn btn-ghost" aria-expanded={showTpl} onClick={() => setShowTpl(!showTpl)}>
            {t('นำเข้าแม่แบบ', 'Import a template')}
          </button>
        )}
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void importJson(e.target.files[0])} />
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ deploy: licence + policy JSON

function download(name: string, data: unknown) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function DeployTab({ d }: { d: TeamData }) {
  const t = useT();
  const date = useDate();
  const errText = useErrorText();
  const reauth = useReauth();
  const confirmDo = useConfirm();
  const { row } = useOrgRules(d.org.id);
  const [lic, setLic] = useState<{ license: string; expires_at: string } | null>(null);
  const [withRules, setWithRules] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function issue(rotate = false) {
    setBusy(true);
    setMsg(null);
    try {
      // Showing a key asks for a fresh authenticator code.
      setLic(await reauth(() => api<{ license: string; expires_at: string }>(d.session, `/orgs/${d.org.id}/license`, { rotate })));
      if (rotate) setMsg({ kind: 'ok', text: t('ออกคีย์ใหม่แล้ว คีย์เก่าซิงก์ไม่ได้อีก (แต่ยังผ่านการตรวจแบบออฟไลน์จนหมดอายุ)', 'New key issued. Old keys can no longer sync (they still verify offline until they expire).') });
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function revokeAll() {
    setBusy(true);
    setMsg(null);
    try {
      await api(d.session, `/orgs/${d.org.id}/license`, { revoke: true });
      setLic(null);
      setMsg({ kind: 'ok', text: t('ยกเลิกคีย์ทั้งหมดแล้ว ทุกเครื่องซิงก์ไม่ได้จนกว่าจะออกคีย์ใหม่', 'All keys revoked. Every device stops syncing until you issue a new key.') });
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const values = () => {
    const cfg = parseOrg({ rules: row?.rules ?? [], allow: row?.allow ?? [] });
    return { license: lic!.license, ...(withRules ? { rules: cfg.rules, allow: cfg.allow } : {}) };
  };
  const slug = d.org.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'org';

  return (
    <section>
      {!live(d.sub) && <PlanNeeded />}
      {live(d.sub) && d.role !== 'member' && <DeploymentStatus orgId={d.org.id} />}
      <ol className="steps-list">
        <li>
          <h3>{t('1. รับคีย์ใบอนุญาต', '1. Get the licence key')}</h3>
          <p className="sub">
            {t(
              'คีย์ลงนามแบบ Ed25519 ส่วนขยายตรวจได้เองโดยไม่ต้องต่อเน็ต ใช้ได้ถึงสิ้นรอบบิล + 14 วัน และต่ออายุเองเมื่อจ่ายรอบถัดไป เมื่อหมดอายุ เฉพาะฟีเจอร์ Team หยุด (ซิงก์และสถิติ) กฎที่ดาวน์โหลดไว้ยังป้องกันต่อ',
              'The key is Ed25519-signed and verified by the extension offline. It lasts until the end of the billing period + 14 days and renews itself when the next period is paid. When it expires only Team features stop (sync and stats); rules already downloaded keep protecting.',
            )}
          </p>
          {lic ? (
            <>
              <textarea className="mono key-box" readOnly rows={3} value={lic.license} onFocus={(e) => e.currentTarget.select()} aria-label={t('คีย์ใบอนุญาต', 'Licence key')} />
              <p className="hint">{t(`ใช้ได้ถึง ${date(lic.expires_at)}`, `Valid until ${date(lic.expires_at)}`)}</p>
              <div className="btn-row">
                <button type="button" className="btn btn-ghost" onClick={() => void navigator.clipboard.writeText(lic.license)}>
                  {t('คัดลอก', 'Copy')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={async () =>
                    (await confirmDo({
                      title: t('ออกคีย์ใหม่?', 'Rotate the licence key?'),
                      body: <p>{t('คีย์เดิมทั้งหมดจะซิงก์ไม่ได้อีก เครื่องที่ใช้คีย์เดิมจะเก็บกฎที่ดาวน์โหลดไว้และยังป้องกันต่อ แต่จะไม่ได้รับกฎใหม่จนกว่าคุณจะแจกคีย์ใหม่', 'Every earlier key stops syncing. Devices on an old key keep the rules they already downloaded and keep protecting, but get no new rules until you hand out the new key.')}</p>,
                      action: t('ออกคีย์ใหม่', 'Rotate key'),
                      danger: true,
                    })) && void issue(true)
                  }
                >
                  {t('ออกคีย์ใหม่ (ถ้าคีย์รั่ว)', 'Rotate (if the key leaked)')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={async () =>
                    (await confirmDo({
                      title: t('ยกเลิกคีย์ทั้งหมด?', 'Revoke all keys?'),
                      body: <p>{t('ทุกเครื่องจะซิงก์ไม่ได้จนกว่าคุณจะออกคีย์ใหม่ (กฎที่ดาวน์โหลดไว้ยังป้องกันต่อ)', 'Every device stops syncing until you issue a new key (rules already downloaded keep protecting).')}</p>,
                      action: t('ยกเลิกคีย์ทั้งหมด', 'Revoke all keys'),
                      danger: true,
                    })) && void revokeAll()
                  }
                >
                  {t('ยกเลิกคีย์ทั้งหมด', 'Revoke all keys')}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy || !live(d.sub) || d.role === 'member'} onClick={() => void issue()}>
              {t('แสดงคีย์ใบอนุญาต', 'Show the licence key')}
            </button>
          )}
          {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}
        </li>
        <li>
          <h3>{t('2. แจกให้ทุกเครื่อง', '2. Roll it out')}</h3>
          <label className="check">
            <input type="checkbox" checked={withRules} onChange={(e) => setWithRules(e.target.checked)} />
            <span>
              {t('ใส่กฎใน policy ด้วย (สำหรับเครื่องที่เข้าถึง sendsure ไม่ได้) ไม่ใส่ = ส่วนขยายรับกฎจากคอนโซลเอง', 'Include the rules in the policy too (for devices that can’t reach SendSure). Unticked = the extension fetches rules from the console itself.')}
            </span>
          </label>
          <DeployWizard orgId={d.org.id} values={() => (lic ? values() : { license: '' })} slug={slug} hasKey={!!lic} session={d.session} />
          <p className="sub">
            {t('หรือให้สมาชิกวางคีย์เองในหน้าตั้งค่าของส่วนขยาย', 'Or members can paste the key on the extension’s settings page.')}
          </p>
        </li>
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ stats

interface StatRow {
  day: string;
  type: EntityType;
  count: number;
}


export function StatsTab({ d }: { d: TeamData }) {
  const t = useT();
  const { lang } = useLang();
  const errText = useErrorText();
  const { row, reload } = useOrgRules(d.org.id);
  const [stats, setStats] = useState<StatRow[] | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const canEdit = d.role !== 'member' && live(d.sub);

  useEffect(() => {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    void sb()
      .from('org_stats')
      .select('day, type, count')
      .eq('org_id', d.org.id)
      .gte('day', since)
      .then(({ data }) => setStats((data as StatRow[] | null) ?? []));
  }, [d.org.id]);

  async function toggle(on: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      await api(d.session, `/orgs/${d.org.id}/rules`, { rules: row?.rules ?? [], allow: row?.allow ?? [], stats_enabled: on }, 'PUT');
      await reload();
      setMsg({ kind: 'ok', text: on ? t('เปิดสถิติแล้ว นับเฉพาะตั้งแต่วันนี้', 'Stats on. Counting starts from today.') : t('ปิดสถิติแล้ว ส่วนขยายจะหยุดส่ง', 'Stats off. Extensions stop sending.') });
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const totals = new Map<EntityType, number>();
  for (const s of stats ?? []) totals.set(s.type, (totals.get(s.type) ?? 0) + Number(s.count));
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const max = sorted[0]?.[1] ?? 1;
  const label = (k: EntityType) => (lang === 'th' ? TYPE_LABEL_TH[k] : (TYPE_LABEL_EN[k] ?? k));

  return (
    <section>
      {!live(d.sub) && <PlanNeeded />}
      <div className="card console-card">
        <h2>{t('สถิติขององค์กร (เลือกเปิดเอง)', 'Organisation stats (opt-in)')}</h2>
        <p>
          {t(
            'เมื่อเปิด ส่วนขยายของสมาชิกส่งเฉพาะ วันที่ ประเภทข้อมูล และจำนวน เช่น “14 ธ.ค. · เบอร์โทร · 3” ไม่มีข้อความ ไม่มีค่าที่ตรวจพบ ไม่มีชื่อเว็บไซต์ ไม่มีตัวตนของผู้ใช้หรือเครื่อง และนับเฉพาะตั้งแต่เปิด สมาชิกเห็นสถานะนี้ในหน้าตั้งค่าของส่วนขยาย',
            'When on, members’ extensions send only a date, a data type and a count, e.g. “14 Dec · phone numbers · 3”. No text, no detected values, no site names, nothing that identifies a person or device, and only from the moment it’s turned on. Members see this setting on the extension’s settings page.',
          )}{' '}
          <A href="/legal/privacy/#paid">{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</A>
        </p>
        <div className="btn-row">
          <span className={`status ${row?.stats_enabled ? 'fixed' : 'na'}`}>{row?.stats_enabled ? t('เปิดอยู่', 'On') : t('ปิดอยู่', 'Off')}</span>
          {canEdit && (
            <button type="button" className="btn btn-ghost" disabled={busy || row === undefined} onClick={() => void toggle(!row?.stats_enabled)}>
              {row?.stats_enabled ? t('ปิดสถิติ', 'Turn stats off') : t('เปิดสถิติ', 'Turn stats on')}
            </button>
          )}
        </div>
        {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}
      </div>

      {d.role !== 'member' && <ReportCard orgId={d.org.id} orgName={d.org.name} statsEnabled={!!row?.stats_enabled} />}

      <div className="card console-card">
        <h2>{t('30 วันล่าสุด', 'Last 30 days')}</h2>
        {stats === null ? (
          <p>{t('กำลังโหลด…', 'Loading…')}</p>
        ) : sorted.length === 0 ? (
          <p>{t('ยังไม่มีข้อมูล', 'Nothing yet.')}</p>
        ) : (
          <table className="table bars">
            <thead>
              <tr>
                <th>{t('ประเภทข้อมูลที่ปิดก่อนส่ง', 'Data hidden before sending')}</th>
                <th className="num">{t('ครั้ง', 'Times')}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(([k, n]) => (
                <tr key={k}>
                  <td>
                    <span className="bar-label">{label(k)}</span>
                    <span className="bar" style={{ width: `${Math.max(2, (n / max) * 100)}%` }} />
                  </td>
                  <td className="num">{n.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
