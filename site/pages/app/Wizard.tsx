import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { SITE, isPlaceholder } from '../../config';
import { useLang, useT } from '../../i18n';
import { Todo } from '../../ui';
import { sb } from './client';
import { UPDATE_URL, googleAdminPolicy, managedJson, registryFile, type PolicyValues } from './policyFiles';
import { Msg } from './shared';

/**
 * Deployment status (counts only) and the step-by-step rollout wizard in the console's Deploy tab.
 * Status comes from the SQL function deployment_status(): how many installs synced, never who.
 */
export interface Status {
  devices_7d: number;
  devices_total: number;
  on_latest: number;
  last_sync: string | null;
}

export function useDeploymentStatus(orgId: string, every = 0) {
  const [status, setStatus] = useState<Status | null | 'error'>(null);
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc('deployment_status', { p_org: orgId });
    const row = Array.isArray(data) ? data[0] : data;
    setStatus(error || !row ? 'error' : (row as Status));
  }, [orgId]);
  useEffect(() => {
    void load();
    if (!every) return;
    const id = setInterval(() => void load(), every);
    return () => clearInterval(id);
  }, [load, every]);
  return { status, reload: load };
}

function when(iso: string | null, lang: 'th' | 'en') {
  return iso ? new Date(iso).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }) : '—';
}

export function DeploymentStatus({ orgId }: { orgId: string }) {
  const t = useT();
  const { lang } = useLang();
  const { status, reload } = useDeploymentStatus(orgId);
  return (
    <section className="card console-card deploy-status" aria-labelledby="ds-title">
      <h2 id="ds-title">{t('สถานะการติดตั้ง', 'Deployment status')}</h2>
      {status === null ? (
        <p className="console-loading">{t('กำลังโหลด…', 'Loading…')}</p>
      ) : status === 'error' ? (
        <Msg kind="err">{t('โหลดสถานะไม่สำเร็จ', 'Couldn’t load the status.')}</Msg>
      ) : status.devices_total === 0 ? (
        <p>{t('ยังไม่มีเครื่องซิงก์ เมื่อมีเครื่องแรกซิงก์ จะแสดงที่นี่', 'No device has synced yet. The first one will show up here.')}</p>
      ) : (
        <dl className="stat-row">
          <div>
            <dt>{t('เครื่องที่ซิงก์ใน 7 วัน', 'Devices synced in 7 days')}</dt>
            <dd data-testid="devices-7d">{status.devices_7d}</dd>
          </div>
          <div>
            <dt>{t('ใช้กฎล่าสุด', 'On the latest rules')}</dt>
            <dd>{status.on_latest}</dd>
          </div>
          <div>
            <dt>{t('ซิงก์ล่าสุด', 'Last sync')}</dt>
            <dd>{when(status.last_sync, lang)}</dd>
          </div>
        </dl>
      )}
      <p className="hint">
        {t('นับเฉพาะจำนวนเครื่อง ไม่ระบุว่าเป็นใคร ใช้รหัสสุ่มต่อการติดตั้งที่เก็บแบบแฮช ลบเมื่อไม่ซิงก์ 90 วัน', 'Counts only: never who. Each install has a random id that we keep only as a hash, and forget after 90 days without a sync.')}{' '}
        <button type="button" className="linkish" onClick={() => void reload()}>
          {t('รีเฟรช', 'Refresh')}
        </button>
      </p>
    </section>
  );
}

type Method = 'google' | 'windows' | 'json';

function save(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function DeployWizard({ orgId, values, slug, hasKey, session: _s }: { orgId: string; values: () => PolicyValues; slug: string; hasKey: boolean; session: Session }) {
  const t = useT();
  const { lang } = useLang();
  const [method, setMethod] = useState<Method | null>(null);
  const [step, setStep] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const verifying = method !== null && step === 2;
  const { status, reload } = useDeploymentStatus(orgId, verifying ? 10_000 : 0);
  const id = SITE.extensionId;

  const steps: Record<Method, Array<{ title: string; body: ReactNode }>> = {
    google: [
      {
        title: t('ติดตั้ง SendSure ให้ทุกคน', 'Install SendSure for everyone'),
        body: (
          <ol>
            <li>{t('Google Admin → Devices → Chrome → Apps & extensions → Users & browsers เลือกหน่วยองค์กร', 'Google Admin → Devices → Chrome → Apps & extensions → Users & browsers, pick the organisational unit')}</li>
            <li>
              {t('เพิ่ม SendSure จาก Chrome Web Store (รหัส', 'Add SendSure from the Chrome Web Store (ID')} {isPlaceholder(id) ? <Todo>{id}</Todo> : <code>{id}</code>}
              {t(') ตั้งเป็น “Force install”', ') and set “Force install”')}
            </li>
          </ol>
        ),
      },
      {
        title: t('ใส่คีย์ใบอนุญาต', 'Add the licence key'),
        body: (
          <ol>
            <li>{t('ดาวน์โหลดไฟล์ policy ด้านล่าง', 'Download the policy file below.')}</li>
            <li>{t('วางเนื้อหาในช่อง “Policy for extensions” ของ SendSure แล้วกด Save', 'Paste its contents into SendSure’s “Policy for extensions” box and Save.')}</li>
          </ol>
        ),
      },
    ],
    windows: [
      {
        title: t('นำเข้าไฟล์ Registry', 'Apply the registry file'),
        body: (
          <ol>
            <li>{t('ดาวน์โหลดไฟล์ .reg ด้านล่าง (ติดตั้งแบบบังคับ + ใส่คีย์ใบอนุญาต)', 'Download the .reg file below (force-install + licence key).')}</li>
            <li>{t('ทดลองกับเครื่องเดียวก่อน: ดับเบิลคลิกไฟล์ (ต้องเป็นผู้ดูแลเครื่อง)', 'Try it on one machine first: double-click it (needs administrator rights).')}</li>
            <li>{t('แจกทั้งองค์กร: Group Policy Preferences → Registry → Import หรือ Intune/สคริปต์ที่รัน “reg import”', 'Roll out: Group Policy Preferences → Registry → Import, or an Intune script that runs “reg import”.')}</li>
          </ol>
        ),
      },
      {
        title: t('ให้ Chrome อ่าน policy', 'Let Chrome read the policy'),
        body: (
          <ol>
            <li>{t('เปิด chrome://policy แล้วกด “Reload policies”', 'Open chrome://policy and press “Reload policies”.')}</li>
            <li>{t('ตรวจว่า SendSure อยู่ในรายการส่วนขยายที่ติดตั้ง', 'Check SendSure is in the installed extensions.')}</li>
          </ol>
        ),
      },
    ],
    json: [
      {
        title: t('วางไฟล์ JSON', 'Put the JSON file in place'),
        body: (
          <ol>
            <li>{t('ดาวน์โหลดไฟล์ด้านล่าง', 'Download the file below.')}</li>
            <li>
              Linux: <code>/etc/opt/chrome/policies/managed/sendsure.json</code> (Chromium: <code>/etc/chromium/policies/managed/</code>)
            </li>
            <li>
              macOS: {t('ใช้ MDM หรือ profile ที่ตั้งค่า Chrome', 'use your MDM or a Chrome configuration profile with the same keys.')}
            </li>
          </ol>
        ),
      },
      {
        title: t('ให้ Chrome อ่าน policy', 'Let Chrome read the policy'),
        body: <p>{t('เปิด chrome://policy แล้วกด “Reload policies”', 'Open chrome://policy and press “Reload policies”.')}</p>,
      },
    ],
  };

  const file = () => {
    const v = values();
    if (method === 'google') return { label: t('ดาวน์โหลด policy (Google Admin)', 'Download policy (Google Admin)'), run: () => save(`sendsure-policy-google-admin-${slug}.json`, JSON.stringify(googleAdminPolicy(v), null, 2), 'application/json') };
    if (method === 'windows') return { label: t('ดาวน์โหลดไฟล์ .reg', 'Download the .reg file'), run: () => save(`sendsure-${slug}.reg`, registryFile(id, v), 'text/plain') };
    return { label: t('ดาวน์โหลดไฟล์ JSON', 'Download the JSON file'), run: () => save(`sendsure-policy-${slug}.json`, JSON.stringify(managedJson(id, v), null, 2), 'application/json') };
  };

  const ok = status && status !== 'error' && status.devices_total > 0 && !!status.last_sync && Date.parse(status.last_sync) >= startedAt;

  return (
    <div className="wizard" role="group" aria-labelledby="wiz-title">
      <h3 id="wiz-title">{t('ตัวช่วยติดตั้งทีละขั้น', 'Step-by-step rollout')}</h3>
      {!hasKey && <p className="hint">{t('แสดงคีย์ในขั้นตอนที่ 1 ก่อน', 'Show the licence key in step 1 first.')}</p>}
      <fieldset className="field full seg" disabled={!hasKey}>
        <legend>{t('คุณใช้อะไรจัดการเครื่อง', 'How do you manage your devices?')}</legend>
        {(['google', 'windows', 'json'] as const).map((m) => (
          <label key={m}>
            <input
              type="radio"
              name="deploy-method"
              checked={method === m}
              onChange={() => {
                setMethod(m);
                setStep(0);
              }}
            />{' '}
            {m === 'google' ? 'Google Admin' : m === 'windows' ? t('Windows (GPO / Registry)', 'Windows (GPO / Registry)') : t('JSON ทั่วไป (Linux / macOS)', 'Plain JSON (Linux / macOS)')}
          </label>
        ))}
      </fieldset>

      {method && (
        <div>
          <p className="steps-progress" aria-live="polite">
            {t(`ขั้นที่ ${step + 1} จาก 3`, `Step ${step + 1} of 3`)}
          </p>
          {step < 2 ? (
            <>
              <h4>{steps[method][step]!.title}</h4>
              {steps[method][step]!.body}
              {step === (method === 'windows' || method === 'json' ? 0 : 1) && (
                <button type="button" className="btn btn-ghost" onClick={file().run}>
                  {file().label}
                </button>
              )}
            </>
          ) : (
            <>
              <h4>{t('ตรวจว่าใช้งานได้', 'Verify it works')}</h4>
              <p>{t('เมื่อเครื่องแรกได้รับ policy ส่วนขยายจะซิงก์ภายในไม่กี่นาที (หรือเปิดหน้าตั้งค่าของ SendSure) หน้านี้ตรวจให้ทุก 10 วินาที', 'Once a device has the policy, the extension syncs within minutes (or open SendSure’s settings page). This page checks every 10 seconds.')}</p>
              {ok ? (
                <Msg kind="ok">{t(`✓ ใช้งานได้ มี ${status.devices_total} เครื่องซิงก์แล้ว ล่าสุด ${when(status.last_sync, lang)}`, `✓ It works. ${status.devices_total} device(s) have synced; latest ${when(status.last_sync, lang)}.`)}</Msg>
              ) : (
                <p role="status">{t('ยังไม่พบเครื่องที่ซิงก์หลังเริ่มตัวช่วยนี้…', 'No device has synced since you started this wizard yet…')}</p>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => void reload()}>
                {t('ตรวจอีกครั้ง', 'Check again')}
              </button>
            </>
          )}
          <div className="btn-row">
            {step > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
                {t('ย้อนกลับ', 'Back')}
              </button>
            )}
            {step < 2 && (
              <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                {step === 1 ? t('ไปขั้นตรวจสอบ', 'Go to verify') : t('ถัดไป', 'Next')}
              </button>
            )}
          </div>
        </div>
      )}
      <p className="hint">
        {t('รายละเอียดเพิ่มเติม: ', 'More detail: ')}
        <a href="/docs/admin/#policy">{t('คู่มือผู้ดูแลระบบ', 'admin guide')}</a>. force-install: <code>{UPDATE_URL}</code>
      </p>
    </div>
  );
}
