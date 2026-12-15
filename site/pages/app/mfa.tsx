import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { ApiError, sb } from './client';
import { Msg } from './shared';

/**
 * Two-step sign-in (TOTP authenticator app, via Supabase Auth MFA).
 *
 *   - Required for SendSure staff and for organisation owners and admins: the console shows <MfaGate> until
 *     the session reaches aal2, and the API and database refuse admin data and actions below aal2.
 *   - Optional for members (Settings tab).
 *   - Sensitive actions (showing a licence key, changing billing details, deleting an organisation) ask for a
 *     fresh code even when signed in: <ReauthProvider> catches the API's "reauth_required" and re-asks.
 */

interface Factor {
  id: string;
  friendly_name?: string;
  status: string;
}

async function verifiedFactor(): Promise<Factor | null> {
  const { data } = await sb().auth.mfa.listFactors();
  return (data?.totp as Factor[] | undefined)?.find((f) => f.status === 'verified') ?? null;
}

/** Verifies a 6-digit code for an enrolled factor; the session then carries aal2 and a fresh timestamp. */
export async function verifyCode(factorId: string, code: string): Promise<boolean> {
  const c = await sb().auth.mfa.challenge({ factorId });
  if (c.error) return false;
  const v = await sb().auth.mfa.verify({ factorId, challengeId: c.data.id, code: code.trim() });
  return !v.error;
}

export function useAssurance(session: Session) {
  const [level, setLevel] = useState<'aal1' | 'aal2' | null>(null);
  const [hasFactor, setHasFactor] = useState<boolean | null>(null);
  const refresh = useCallback(async () => {
    const { data } = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
    setLevel((data?.currentLevel as 'aal1' | 'aal2' | undefined) ?? 'aal1');
    setHasFactor(data?.nextLevel === 'aal2' || data?.currentLevel === 'aal2');
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh, session.access_token]);
  return { level, hasFactor, refresh };
}

function CodeField({ id, label }: { id: string; label: string }) {
  return (
    <div className="field full">
      <label htmlFor={id}>{label}</label>
      <input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus className="mono code-input" />
    </div>
  );
}

/** Enrol an authenticator app: QR code (or the secret to type in) and a first code to prove it works. */
export function Enrol({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [e, setE] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'bad' | 'fail'>('idle');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      // Clear half-finished enrolments from an earlier attempt.
      const { data } = await sb().auth.mfa.listFactors();
      for (const f of ((data?.all ?? []) as Factor[]).filter((x) => x.status !== 'verified')) await sb().auth.mfa.unenroll({ factorId: f.id });
      const r = await sb().auth.mfa.enroll({ factorType: 'totp', friendlyName: `SendSure ${new Date().toISOString().slice(0, 10)}` });
      if (r.error) return setState('fail');
      setE({ id: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret });
    })();
  }, []);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!e) return;
    setState('busy');
    const ok = await verifyCode(e.id, String(new FormData(ev.currentTarget).get('code') ?? ''));
    if (ok) onDone();
    else setState('bad');
  }

  if (state === 'fail') return <Msg kind="err">{t('เปิดใช้การยืนยันตัวตนสองชั้นไม่สำเร็จ ลองใหม่อีกครั้ง', 'Couldn’t start two-step sign-in. Please try again.')}</Msg>;
  if (!e) return <p className="console-loading">{t('กำลังโหลด…', 'Loading…')}</p>;
  return (
    <div className="mfa-enrol">
      <ol className="mfa-steps">
        <li>{t('เปิดแอป Authenticator (เช่น Google Authenticator, Microsoft Authenticator, Authy, 1Password)', 'Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password…)')}</li>
        <li>{t('สแกนคิวอาร์โค้ดนี้ หรือพิมพ์รหัสลับด้านล่างด้วยตัวเอง', 'Scan this QR code, or type the secret below by hand.')}</li>
      </ol>
      <img className="mfa-qr" src={e.qr} width={180} height={180} alt={t('คิวอาร์โค้ดสำหรับแอป Authenticator', 'QR code for your authenticator app')} />
      <p>
        {t('รหัสลับ', 'Secret')}: <code className="mono">{e.secret}</code>
      </p>
      <form className="form one" onSubmit={submit}>
        <CodeField id="mfa-code" label={t('รหัส 6 หลักจากแอป', '6-digit code from the app')} />
        <button className="btn btn-primary" type="submit" disabled={state === 'busy'}>
          {t('ยืนยันและเปิดใช้', 'Confirm and turn on')}
        </button>
        {state === 'bad' && <Msg kind="err">{t('รหัสไม่ถูกต้องหรือหมดอายุ ลองรหัสใหม่', 'That code is wrong or expired. Try the next one.')}</Msg>}
      </form>
    </div>
  );
}

/** Shown to owners, admins and staff until the session has a second factor. */
export function MfaGate({ hasFactor, onDone, onSignOut }: { hasFactor: boolean; onDone: () => void; onSignOut: () => void }) {
  const t = useT();
  const [factor, setFactor] = useState<Factor | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'bad'>('idle');
  useEffect(() => {
    if (hasFactor) void verifiedFactor().then(setFactor);
  }, [hasFactor]);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!factor) return;
    setState('busy');
    if (await verifyCode(factor.id, String(new FormData(ev.currentTarget).get('code') ?? ''))) onDone();
    else setState('bad');
  }

  return (
    <div className="console-signin" data-testid="mfa-gate">
      <h1>{hasFactor ? t('ยืนยันตัวตนอีกขั้น', 'Two-step sign-in') : t('เปิดการยืนยันตัวตนสองชั้น', 'Turn on two-step sign-in')}</h1>
      <p className="sub">
        {hasFactor
          ? t('กรอกรหัส 6 หลักจากแอป Authenticator ของคุณ', 'Enter the 6-digit code from your authenticator app.')
          : t(
              'เจ้าของและผู้ดูแลองค์กรต้องใช้แอป Authenticator เพราะบัญชีนี้เข้าถึงใบอนุญาต กฎ และการชำระเงินของทั้งองค์กรได้ ใช้เวลาไม่ถึงนาที',
              'Owners and admins sign in with an authenticator app, because this account can reach your organisation’s licence, rules and billing. It takes under a minute.',
            )}
      </p>
      {hasFactor ? (
        <form className="form one" onSubmit={submit}>
          <CodeField id="mfa-gate-code" label={t('รหัส 6 หลัก', '6-digit code')} />
          <button className="btn btn-primary" type="submit" disabled={state === 'busy' || !factor}>
            {t('ยืนยัน', 'Verify')}
          </button>
          {state === 'bad' && <Msg kind="err">{t('รหัสไม่ถูกต้องหรือหมดอายุ ลองรหัสใหม่', 'That code is wrong or expired. Try the next one.')}</Msg>}
        </form>
      ) : (
        <Enrol onDone={onDone} />
      )}
      <p>
        <button className="linkish" type="button" onClick={onSignOut}>
          {t('ออกจากระบบ', 'Sign out')}
        </button>
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ asking again before sensitive actions

type Reauth = <T>(fn: () => Promise<T>) => Promise<T>;
const ReauthContext = createContext<Reauth>((fn) => fn());
export const useReauth = () => useContext(ReauthContext);

/**
 * `reauth(() => api(...))` runs the call; if the API answers "reauth_required" (or "mfa_required") it asks for
 * a fresh authenticator code in a dialog and then tries once more. Cancelling rejects with ApiError('cancelled').
 */
export function ReauthProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [ask, setAsk] = useState<{ ok: () => void; cancel: () => void } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'bad'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);

  const reauth = useCallback<Reauth>(async (fn) => {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ApiError) || (e.message !== 'reauth_required' && e.message !== 'mfa_required')) throw e;
      await new Promise<void>((ok, cancel) => setAsk({ ok, cancel: () => cancel(new ApiError('cancelled')) }));
      return fn();
    }
  }, []);

  useEffect(() => {
    if (ask) dialog.current?.showModal();
    else dialog.current?.close();
  }, [ask]);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const code = String(new FormData(ev.currentTarget).get('code') ?? ''); // read before any await: React clears currentTarget
    setState('busy');
    const factor = await verifiedFactor();
    if (!factor) return setState('bad');
    if (await verifyCode(factor.id, code)) {
      setState('idle');
      ask?.ok();
      setAsk(null);
    } else setState('bad');
  }
  const cancel = () => {
    ask?.cancel();
    setAsk(null);
    setState('idle');
  };

  return (
    <ReauthContext.Provider value={reauth}>
      {children}
      <dialog ref={dialog} className="reauth" aria-labelledby="reauth-title" onCancel={(e) => (e.preventDefault(), cancel())}>
        {ask && (
          <form className="form one" onSubmit={submit}>
            <h2 id="reauth-title">{t('ยืนยันตัวตนอีกครั้ง', 'Confirm it’s you')}</h2>
            <p>{t('การกระทำนี้สำคัญ กรอกรหัส 6 หลักใหม่จากแอป Authenticator', 'This action is sensitive. Enter a fresh 6-digit code from your authenticator app.')}</p>
            <CodeField id="reauth-code" label={t('รหัส 6 หลัก', '6-digit code')} />
            {state === 'bad' && <Msg kind="err">{t('รหัสไม่ถูกต้องหรือหมดอายุ ลองรหัสใหม่', 'That code is wrong or expired. Try the next one.')}</Msg>}
            <div className="row">
              <button className="btn btn-primary" type="submit" disabled={state === 'busy'}>
                {t('ยืนยัน', 'Confirm')}
              </button>
              <button className="btn btn-ghost" type="button" onClick={cancel}>
                {t('ยกเลิก', 'Cancel')}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </ReauthContext.Provider>
  );
}

// ------------------------------------------------------------------ settings: manage the factor

export function TwoStepSettings({ session, required, onChange }: { session: Session; required: boolean; onChange: () => void }) {
  const t = useT();
  const [factor, setFactor] = useState<Factor | null | undefined>(undefined);
  const [enrolling, setEnrolling] = useState(false);
  const [err, setErr] = useState(false);
  const load = useCallback(() => verifiedFactor().then(setFactor), []);
  useEffect(() => {
    void load();
  }, [load, session.access_token]);

  async function remove() {
    if (!factor) return;
    const { error } = await sb().auth.mfa.unenroll({ factorId: factor.id });
    setErr(!!error);
    await load();
    onChange();
  }

  if (factor === undefined) return <p className="console-loading">{t('กำลังโหลด…', 'Loading…')}</p>;
  return (
    <section className="card console-card">
      <h2>{t('การยืนยันตัวตนสองชั้น', 'Two-step sign-in')}</h2>
      <p>
        {required
          ? t('บัญชีของคุณต้องใช้แอป Authenticator เพราะเป็นเจ้าของหรือผู้ดูแล', 'Your account must use an authenticator app because you’re an owner or admin.')
          : t('ไม่บังคับสำหรับสมาชิก แต่แนะนำให้เปิด', 'Optional for members, but recommended.')}
      </p>
      {enrolling ? (
        <Enrol
          onDone={() => {
            setEnrolling(false);
            void load();
            onChange();
          }}
        />
      ) : factor ? (
        <>
          <Msg kind="ok">{t('เปิดใช้อยู่', 'Turned on')}</Msg>
          {!required && (
            <button className="btn btn-ghost" type="button" onClick={() => void remove()}>
              {t('ปิดการยืนยันตัวตนสองชั้น', 'Turn off')}
            </button>
          )}
        </>
      ) : (
        <button className="btn btn-primary" type="button" onClick={() => setEnrolling(true)}>
          {t('เปิดใช้ด้วยแอป Authenticator', 'Turn on with an authenticator app')}
        </button>
      )}
      {err && <Msg kind="err">{t('ดำเนินการไม่สำเร็จ', 'That didn’t work.')}</Msg>}
    </section>
  );
}
