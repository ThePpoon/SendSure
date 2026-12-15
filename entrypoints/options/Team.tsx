import { useEffect, useState } from 'react';
import { dateLocale, tr } from '../../src/i18n';
import type { LicenseCheck } from '../../src/license/license';
import { currentLicense, loadCache, onTeamChanged, removeUserLicense, setUserLicense, type LicenseState, type TeamCache } from '../../src/team/store';

/**
 * แผน Team บนหน้าตั้งค่า: ใส่คีย์ใบอนุญาต ดูสถานะ และสั่งซิงก์ ไม่มีคีย์ = ไม่มีอะไรทำงานและไม่ส่งอะไรออก
 * ทุกอย่างที่ส่วนขยายทำได้อยู่แล้วยังใช้ได้ฟรีเหมือนเดิม
 */

const reasonText = (reason: string): string =>
  ({
    malformed: tr('คีย์ไม่ถูกต้อง: ต้องขึ้นต้นด้วย SS1. คัดลอกจากคอนโซลอีกครั้ง', 'Invalid key: it must start with SS1. Copy it from the console again'),
    unknown_key: tr('คีย์นี้ลงนามด้วยกุญแจที่ส่วนขยายรุ่นนี้ไม่รู้จัก ลองอัปเดตส่วนขยาย', 'This key was signed with a key this version of the extension does not know. Try updating the extension'),
    bad_signature: tr('ลายเซ็นของคีย์ไม่ถูกต้อง คีย์อาจถูกแก้ไข', 'The key’s signature is not valid. The key may have been altered'),
    unsupported: tr('เบราว์เซอร์นี้ตรวจลายเซ็น Ed25519 ไม่ได้ (ต้องใช้ Chrome 137 ขึ้นไป)', 'This browser cannot verify Ed25519 signatures (Chrome 137 or later is needed)'),
  })[reason as 'malformed'] ?? tr('คีย์ไม่ถูกต้อง', 'Invalid key');

const syncErrorText = (error: string): string =>
  ({
    offline: tr('ยังเชื่อมต่อไม่ได้ ใช้กฎที่ดาวน์โหลดไว้ล่าสุด', 'Cannot connect yet. Using the rules downloaded last'),
    expired: tr('ใบอนุญาตหมดอายุ หยุดซิงก์แล้ว กฎที่ดาวน์โหลดไว้ยังใช้ป้องกันต่อ', 'The licence has expired and syncing has stopped. The rules already downloaded keep protecting you'),
    plan_inactive: tr('แผน Team ขององค์กรไม่ได้ใช้งานอยู่ กฎที่ดาวน์โหลดไว้ยังใช้ป้องกันต่อ', 'Your organisation’s Team plan is not active. The rules already downloaded keep protecting you'),
    revoked: tr('ผู้ดูแลยกเลิกคีย์นี้แล้ว ขอคีย์ใหม่จากผู้ดูแลขององค์กร', 'Your admin revoked this key. Ask them for a new one'),
    invalid_license: tr('เซิร์ฟเวอร์ไม่รับคีย์นี้', 'The server does not accept this key'),
  })[error as 'offline'] ?? tr(`ซิงก์ไม่สำเร็จ (${error})`, `Sync failed (${error})`);

const day = (sec: number) => new Date(sec * 1000).toLocaleDateString(dateLocale(), { year: 'numeric', month: 'long', day: 'numeric' });
const when = (ms: number) => new Date(ms).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' });

export function TeamSection() {
  const [lic, setLic] = useState<LicenseState | null | undefined>(undefined);
  const [cache, setCache] = useState<TeamCache | null>(null);
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => {
      void currentLicense().then(setLic);
      void loadCache().then(setCache);
    };
    load();
    onTeamChanged(load);
  }, []);

  const sync = async () => {
    setBusy(true);
    await chrome.runtime.sendMessage({ type: 'TEAM_SYNC' }).catch(() => {});
    setBusy(false);
  };

  const activate = async () => {
    setBusy(true);
    const check: LicenseCheck = await setUserLicense(input);
    setBusy(false);
    if (!check.ok) return setMsg(reasonText(check.reason));
    setInput('');
    setMsg(check.expired ? tr('คีย์ถูกต้องแต่หมดอายุแล้ว', 'The key is valid but has expired') : tr(`เปิดใช้แผน Team ของ ${check.payload.name} แล้ว`, `Team plan activated for ${check.payload.name}`));
  };

  if (lic === undefined) return null;

  if (!lic) {
    return (
      <section>
        <h2>{tr('แผน Team', 'Team plan')}</h2>
        <p className="sub">
          {tr('ไม่จำเป็นสำหรับการใช้งาน ทุกอย่างบนหน้านี้ใช้ได้ฟรี ถ้าองค์กรของคุณใช้แผน Team ใส่คีย์ใบอนุญาตจากคอนโซลเพื่อรับกฎขององค์กรอัตโนมัติ ส่วนขยายส่งแค่คีย์นี้ไปรับกฎ ไม่ส่งข้อความหรือไฟล์ใดๆ', 'Not needed to use SendSure; everything on this page is free. If your organisation is on the Team plan, enter the licence key from the console to receive its rules automatically. The extension sends only this key to fetch them, never any text or files.')}
        </p>
        <div className="team-row">
          <input className="team-key" value={input} placeholder="SS1.…" aria-label={tr('คีย์ใบอนุญาต', 'Licence key')} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
          <button disabled={!input.trim() || busy} onClick={() => void activate()}>
            {tr('เปิดใช้', 'Activate')}
          </button>
        </div>
        {msg && <div className="hint">{msg}</div>}
      </section>
    );
  }

  const p = lic.check.ok ? lic.check.payload : null;
  const expired = lic.check.ok && lic.check.expired;
  return (
    <section>
      <h2>
        {tr('แผน Team', 'Team plan')} {lic.source === 'policy' && <span className="pill dark">{tr('จากผู้ดูแล', 'From your admin')}</span>}
        {p && !expired && <span className="pill">{tr('ใช้งานอยู่', 'Active')}</span>}
        {expired && <span className="pill">{tr('หมดอายุ', 'Expired')}</span>}
      </h2>
      {!lic.check.ok ? (
        <p className="sub">{reasonText(lic.check.reason)}</p>
      ) : (
        <>
          <p className="sub">
            {tr('องค์กร', 'Organisation')} <b>{p!.name}</b> · {tr('ใช้ได้ถึง', 'valid until')} {day(p!.exp)}
            {cache?.syncedAt ? tr(` · ซิงก์ล่าสุด ${when(cache.syncedAt)}`, ` · last synced ${when(cache.syncedAt)}`) : ''}
            {cache ? tr(` · กฎขององค์กร ${cache.rules.length} กฎ`, ` · ${cache.rules.length} organisation rule${cache.rules.length === 1 ? '' : 's'}`) : ''}
          </p>
          {cache?.error && <div className="hint">{syncErrorText(cache.error)}</div>}
          {!cache && <div className="hint">{tr('ยังไม่ได้รับกฎจากองค์กร: ยังเชื่อมต่อคอนโซลไม่ได้ จะลองใหม่อัตโนมัติ ระหว่างนี้ไม่มีการส่งสถิติใดๆ', 'No rules received from your organisation yet: cannot reach the console. It will retry automatically; no stats are sent meanwhile')}</div>}
          <div className="hint" hidden={!cache}>
            {cache?.stats
              ? tr('องค์กรเปิดสถิติไว้: ส่วนขยายส่งเฉพาะ “วันที่ ประเภทข้อมูล และจำนวน” เช่น “14 ธ.ค. เบอร์โทร 3 ครั้ง” ไม่ส่งข้อความ ค่าที่ตรวจพบ เว็บไซต์ หรือตัวตนของคุณ และนับเฉพาะตั้งแต่องค์กรเปิดสถิติ', 'Your organisation turned stats on: the extension sends only “date, data type and count”, for example “14 Dec · phone numbers · 3”. It never sends text, detected values, websites or who you are, and counts only from the day stats were turned on')
              : tr('องค์กรไม่ได้เปิดสถิติ: ไม่มีการส่งข้อมูลการใช้งานใดๆ', 'Your organisation has not turned stats on: no usage data is sent')}
          </div>
        </>
      )}
      <div className="team-row">
        <button disabled={busy || !lic.check.ok || expired} onClick={() => void sync()}>
          {busy ? tr('กำลังซิงก์…', 'Syncing…') : tr('ซิงก์ตอนนี้', 'Sync now')}
        </button>
        {lic.source === 'user' && (
          <button
            onClick={() => {
              if (confirm(tr('เอาคีย์ออก? กฎที่ซิงก์จากองค์กรจะถูกลบจากเครื่องนี้ กฎของคุณเองยังอยู่', 'Remove the key? Rules synced from your organisation will be deleted from this device. Your own rules stay'))) void removeUserLicense();
            }}
          >
            {tr('เอาคีย์ออก', 'Remove key')}
          </button>
        )}
      </div>
    </section>
  );
}
