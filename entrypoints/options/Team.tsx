import { useEffect, useState } from 'react';
import type { LicenseCheck } from '../../src/license/license';
import { currentLicense, loadCache, onTeamChanged, removeUserLicense, setUserLicense, type LicenseState, type TeamCache } from '../../src/team/store';

/**
 * แผน Team บนหน้าตั้งค่า: ใส่คีย์ใบอนุญาต ดูสถานะ และสั่งซิงก์ ไม่มีคีย์ = ไม่มีอะไรทำงานและไม่ส่งอะไรออก
 * ทุกอย่างที่ส่วนขยายทำได้อยู่แล้วยังใช้ได้ฟรีเหมือนเดิม
 */

const REASON: Record<string, string> = {
  malformed: 'คีย์ไม่ถูกต้อง: ต้องขึ้นต้นด้วย SS1. คัดลอกจากคอนโซลอีกครั้ง',
  unknown_key: 'คีย์นี้ลงนามด้วยกุญแจที่ส่วนขยายรุ่นนี้ไม่รู้จัก ลองอัปเดตส่วนขยาย',
  bad_signature: 'ลายเซ็นของคีย์ไม่ถูกต้อง คีย์อาจถูกแก้ไข',
  unsupported: 'เบราว์เซอร์นี้ตรวจลายเซ็น Ed25519 ไม่ได้ (ต้องใช้ Chrome 137 ขึ้นไป)',
};

const SYNC_ERROR: Record<string, string> = {
  offline: 'ยังเชื่อมต่อไม่ได้ ใช้กฎที่ดาวน์โหลดไว้ล่าสุด',
  expired: 'ใบอนุญาตหมดอายุ หยุดซิงก์แล้ว กฎที่ดาวน์โหลดไว้ยังใช้ป้องกันต่อ',
  plan_inactive: 'แผน Team ขององค์กรไม่ได้ใช้งานอยู่ กฎที่ดาวน์โหลดไว้ยังใช้ป้องกันต่อ',
  revoked: 'ผู้ดูแลยกเลิกคีย์นี้แล้ว ขอคีย์ใหม่จากผู้ดูแลขององค์กร',
  invalid_license: 'เซิร์ฟเวอร์ไม่รับคีย์นี้',
};

const day = (sec: number) => new Date(sec * 1000).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
const when = (ms: number) => new Date(ms).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });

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
    if (!check.ok) return setMsg(REASON[check.reason] ?? 'คีย์ไม่ถูกต้อง');
    setInput('');
    setMsg(check.expired ? 'คีย์ถูกต้องแต่หมดอายุแล้ว' : `เปิดใช้แผน Team ของ ${check.payload.name} แล้ว`);
  };

  if (lic === undefined) return null;

  if (!lic) {
    return (
      <section>
        <h2>แผน Team</h2>
        <p className="sub">
          ไม่จำเป็นสำหรับการใช้งาน ทุกอย่างบนหน้านี้ใช้ได้ฟรี ถ้าองค์กรของคุณใช้แผน Team ใส่คีย์ใบอนุญาตจากคอนโซลเพื่อรับกฎขององค์กรอัตโนมัติ
          ส่วนขยายส่งแค่คีย์นี้ไปรับกฎ ไม่ส่งข้อความหรือไฟล์ใดๆ
        </p>
        <div className="team-row">
          <input className="team-key" value={input} placeholder="SS1.…" aria-label="คีย์ใบอนุญาต" onChange={(e) => setInput(e.target.value)} spellCheck={false} />
          <button disabled={!input.trim() || busy} onClick={() => void activate()}>
            เปิดใช้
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
        แผน Team {lic.source === 'policy' && <span className="pill dark">จากผู้ดูแล</span>}
        {p && !expired && <span className="pill">ใช้งานอยู่</span>}
        {expired && <span className="pill">หมดอายุ</span>}
      </h2>
      {!lic.check.ok ? (
        <p className="sub">{REASON[lic.check.reason] ?? 'คีย์ไม่ถูกต้อง'}</p>
      ) : (
        <>
          <p className="sub">
            องค์กร <b>{p!.name}</b> · ใช้ได้ถึง {day(p!.exp)}
            {cache?.syncedAt ? ` · ซิงก์ล่าสุด ${when(cache.syncedAt)}` : ''}
            {cache ? ` · กฎขององค์กร ${cache.rules.length} กฎ` : ''}
          </p>
          {cache?.error && <div className="hint">{SYNC_ERROR[cache.error] ?? `ซิงก์ไม่สำเร็จ (${cache.error})`}</div>}
          {!cache && <div className="hint">ยังไม่ได้รับกฎจากองค์กร: ยังเชื่อมต่อคอนโซลไม่ได้ จะลองใหม่อัตโนมัติ ระหว่างนี้ไม่มีการส่งสถิติใดๆ</div>}
          <div className="hint" hidden={!cache}>
            {cache?.stats
              ? 'องค์กรเปิดสถิติไว้: ส่วนขยายส่งเฉพาะ “วันที่ ประเภทข้อมูล และจำนวน” เช่น “14 ธ.ค. เบอร์โทร 3 ครั้ง” ไม่ส่งข้อความ ค่าที่ตรวจพบ เว็บไซต์ หรือตัวตนของคุณ และนับเฉพาะตั้งแต่องค์กรเปิดสถิติ'
              : 'องค์กรไม่ได้เปิดสถิติ: ไม่มีการส่งข้อมูลการใช้งานใดๆ'}
          </div>
        </>
      )}
      <div className="team-row">
        <button disabled={busy || !lic.check.ok || expired} onClick={() => void sync()}>
          {busy ? 'กำลังซิงก์…' : 'ซิงก์ตอนนี้'}
        </button>
        {lic.source === 'user' && (
          <button
            onClick={() => {
              if (confirm('เอาคีย์ออก? กฎที่ซิงก์จากองค์กรจะถูกลบจากเครื่องนี้ กฎของคุณเองยังอยู่')) void removeUserLicense();
            }}
          >
            เอาคีย์ออก
          </button>
        )}
      </div>
    </section>
  );
}
