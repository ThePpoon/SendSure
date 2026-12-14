import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { SITE, isPlaceholder } from '../../config';
import { useLang, useT } from '../../i18n';
import { Todo } from '../../ui';
import { ApiError, api, configured, sb, type Invite, type Invoice, type Member, type Org, type Role, type Subscription } from './client';
import { InvoiceView } from './InvoiceView';
import { Msg, useDate, useErrorText } from './shared';
import { BackOffice } from './BackOffice';
import { daysLeft, isLive, planState } from './plan';
import { ConfirmProvider, useConfirm } from './confirm';
import { MfaGate, ReauthProvider, TwoStepSettings, useAssurance, useReauth } from './mfa';
import { DeployTab, RulesTab, StatsTab } from './TeamTabs';

/**
 * The console: sign in (email link or Google), create an organisation, invite members, buy and manage
 * the Team plan, edit buyer details for tax invoices, read receipts. Hash routes so one static page
 * serves it all: #/, #/members, #/billing, #/invoice/<number>, #/invite/<token>.
 */

const PENDING_INVITE = 'sendsure.pendingInvite';

function useHash(): string {
  const [h, setH] = useState(() => location.hash.replace(/^#/, '') || '/');
  useEffect(() => {
    const on = () => setH(location.hash.replace(/^#/, '') || '/');
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
}
const go = (h: string) => {
  location.hash = h;
};

export default function ConsoleApp() {
  const t = useT();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!configured) return;
    const client = sb();
    void client.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = client.auth.onAuthStateChange((_e, s) => setSession(s));
    // After the email link or Google: drop ?code= from the address bar.
    if (new URLSearchParams(location.search).has('code')) history.replaceState(null, '', location.pathname + location.hash);
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configured) {
    return (
      <div className="callout">
        <p>
          <b>{t('ยังไม่ได้ตั้งค่าคอนโซล', 'The console isn’t configured')}</b>
        </p>
        <p>
          {t('ใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ใน .env แล้ว build ใหม่ ดู README หัวข้อ “บัญชีและการชำระเงิน”', 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env and rebuild. See “Accounts and billing” in the README.')}
        </p>
      </div>
    );
  }
  if (session === undefined) return <p className="console-loading" role="status">{t('กำลังโหลด…', 'Loading…')}</p>;
  if (!session) return <SignIn />;
  return (
    <ReauthProvider>
      <ConfirmProvider>
        <SignedIn session={session} />
      </ConfirmProvider>
    </ReauthProvider>
  );
}

// ------------------------------------------------------------------ sign-in

function SignIn() {
  const t = useT();
  const hash = useHash();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  // Opening an invite link while signed out: remember it for after sign-in (which may happen in another tab).
  useEffect(() => {
    const m = /^\/invite\/([A-Za-z0-9_-]+)$/.exec(hash);
    if (m) localStorage.setItem(PENDING_INVITE, m[1]!);
  }, [hash]);

  const redirectTo = location.origin + location.pathname;

  async function email(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const addr = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setState('sending');
    const { error } = await sb().auth.signInWithOtp({ email: addr, options: { emailRedirectTo: redirectTo } });
    setState(error ? 'error' : 'sent');
  }

  return (
    <div className="console-signin">
      <h1>{t('เข้าสู่คอนโซล', 'Sign in to the console')}</h1>
      <p className="sub">
        {t(
          'คอนโซลสำหรับผู้ดูแลแผน Team และ Enterprise ถ้าคุณใช้ SendSure คนเดียว ไม่ต้องมีบัญชี ส่วนขยายทำงานได้ครบโดยไม่ต้องเข้าสู่ระบบ',
          'The console is for Team and Enterprise admins. Using SendSure on your own? You don’t need an account: the extension does everything without one.',
        )}
      </p>
      {state === 'sent' ? (
        <Msg kind="ok">{t('ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว เปิดลิงก์บนเครื่องและเบราว์เซอร์นี้', 'We emailed you a sign-in link. Open it on this device, in this browser.')}</Msg>
      ) : (
        <>
          <form className="form one" onSubmit={email}>
            <div className="field full">
              <label htmlFor="si-email">{t('อีเมลที่ทำงาน', 'Work email')}</label>
              <input id="si-email" name="email" type="email" required autoComplete="email" placeholder="you@company.example" />
            </div>
            <button className="btn btn-primary" type="submit" disabled={state === 'sending'}>
              {state === 'sending' ? t('กำลังส่ง…', 'Sending…') : t('ส่งลิงก์เข้าสู่ระบบ', 'Email me a sign-in link')}
            </button>
            {state === 'error' && <Msg kind="err">{t('ส่งลิงก์ไม่สำเร็จ ลองใหม่อีกครั้ง', 'Couldn’t send the link. Please try again.')}</Msg>}
          </form>
          <div className="or">
            <span>{t('หรือ', 'or')}</span>
          </div>
          <button className="btn btn-ghost wide" type="button" onClick={() => void sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })}>
            {t('เข้าสู่ระบบด้วย Google', 'Continue with Google')}
          </button>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ signed in

interface OrgData {
  org: Org;
  role: Role;
  members: Member[];
  invites: Invite[];
  sub: Subscription | null;
  invoices: Invoice[];
}

async function loadOrgs(userId: string): Promise<Array<{ org: Org; role: Role }>> {
  const { data, error } = await sb().from('org_members').select('role, orgs(*)').eq('user_id', userId);
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ role: Role; orgs: Org }>).map((r) => ({ org: r.orgs, role: r.role })).sort((a, b) => a.org.name.localeCompare(b.org.name));
}

async function loadOrg(org: Org, role: Role): Promise<OrgData> {
  const c = sb();
  const admin = role !== 'member';
  const [fresh, members, invites, sub, invoices] = await Promise.all([
    // The organisation row again: buyer details saved a moment ago must show (and unlock checkout) without a reload.
    c.from('orgs').select('*').eq('id', org.id).maybeSingle(),
    c.from('org_members').select('user_id, email, role, created_at').eq('org_id', org.id).order('created_at'),
    admin
      ? c.from('invites').select('id, email, role, expires_at').eq('org_id', org.id).is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString())
      : Promise.resolve({ data: [], error: null }),
    c.from('subscriptions').select('*').eq('org_id', org.id).maybeSingle(),
    c.from('invoices').select('*').eq('org_id', org.id).order('paid_at', { ascending: false }),
  ]);
  for (const r of [fresh, members, invites, sub, invoices]) if (r.error) throw r.error;
  return { org: (fresh.data as Org | null) ?? org, role, members: members.data as Member[], invites: invites.data as Invite[], sub: sub.data as Subscription | null, invoices: invoices.data as Invoice[] };
}

function SignedIn({ session }: { session: Session }) {
  const t = useT();
  const hash = useHash();
  const errText = useErrorText();
  const [orgs, setOrgs] = useState<Array<{ org: Org; role: Role }> | null>(null);
  const [current, setCurrent] = useState<string | null>(() => localStorage.getItem('sendsure.org'));
  const [data, setData] = useState<OrgData | null>(null);
  const [inviteMsg, setInviteMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [isStaff, setIsStaff] = useState<boolean | null>(null);
  const assurance = useAssurance(session);

  useEffect(() => {
    void sb()
      .from('staff')
      .select('user_id')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setIsStaff(!!data), () => setIsStaff(false));
  }, [session.user.id]);

  const refreshOrgs = useCallback(async () => {
    const list = await loadOrgs(session.user.id);
    setOrgs(list);
    return list;
  }, [session.user.id]);

  // An invite in the URL, or one remembered from before sign-in.
  useEffect(() => {
    const m = /^\/invite\/([A-Za-z0-9_-]+)$/.exec(hash);
    const token = m?.[1] ?? localStorage.getItem(PENDING_INVITE);
    if (!token) return;
    localStorage.removeItem(PENDING_INVITE);
    api<{ org_id: string }>(session, '/invites/accept', { token }).then(
      async (r) => {
        await refreshOrgs();
        setCurrent(r.org_id);
        setInviteMsg({ kind: 'ok', text: t('เข้าร่วมองค์กรแล้ว', 'You’ve joined the organisation') });
        go('/');
      },
      (e) => {
        setInviteMsg({ kind: 'err', text: errText(e) });
        go('/');
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, session]);

  const [loadErr, setLoadErr] = useState(false);
  useEffect(() => {
    setLoadErr(false);
    refreshOrgs().catch(() => setLoadErr(true));
  }, [refreshOrgs]);

  const active = orgs?.find((o) => o.org.id === current) ?? orgs?.[0] ?? null;

  const reload = useCallback(async () => {
    if (!active) return setData(null);
    try {
      setData(await loadOrg(active.org, active.role));
      setLoadErr(false);
    } catch {
      setLoadErr(true);
    }
  }, [active]);

  useEffect(() => {
    if (active) localStorage.setItem('sendsure.org', active.org.id);
    void reload();
    // Back from Stripe: the webhook may land a moment after the redirect.
    if (/checkout=success/.test(hash)) {
      const id = setTimeout(() => void reload(), 2500);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.org.id, active?.role]);

  if (loadErr && (orgs === null || !data)) {
    return (
      <div className="callout" role="alert">
        <p>
          <b>{t('โหลดข้อมูลไม่สำเร็จ', 'Couldn’t load your data')}</b>
        </p>
        <p>{t('ตรวจการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง ข้อมูลของคุณยังอยู่ครบ', 'Check your connection and try again. Your data is safe.')}</p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => {
            setLoadErr(false);
            void refreshOrgs().then(reload, () => setLoadErr(true));
          }}
        >
          {t('ลองอีกครั้ง', 'Try again')}
        </button>
      </div>
    );
  }
  if (orgs === null || isStaff === null || assurance.level === null) return <p className="console-loading" role="status">{t('กำลังโหลด…', 'Loading…')}</p>;

  // Owners, admins and SendSure staff must have a second factor (TOTP) in this session.
  const mfaRequired = isStaff || orgs.some((o) => o.role !== 'member');
  if (mfaRequired && assurance.level !== 'aal2') {
    return <MfaGate hasFactor={!!assurance.hasFactor} onDone={() => void assurance.refresh()} onSignOut={() => void sb().auth.signOut()} />;
  }

  const invoiceMatch = /^\/invoice\/([A-Z]{2}-\d{4}-\d{6})$/.exec(hash);
  if (invoiceMatch && data) {
    const inv = data.invoices.find((i) => i.number === invoiceMatch[1]);
    if (inv) return <InvoiceView invoice={inv} />;
  }

  const TABS = ['members', 'billing', 'rules', 'deploy', 'stats', 'activity', 'settings', 'admin'] as const;
  const tab = TABS.find((x) => hash.startsWith(`/${x}`)) ?? 'overview';
  const adminRole = data?.role !== 'member';

  return (
    <div className="console-app">
      <div className="console-top">
        <div>
          <p className="eyebrow">{t('คอนโซล', 'Console')}</p>
          {active ? (
            orgs.length > 1 ? (
              <select className="org-switch" value={active.org.id} onChange={(e) => setCurrent(e.target.value)} aria-label={t('องค์กร', 'Organisation')}>
                {orgs.map((o) => (
                  <option key={o.org.id} value={o.org.id}>
                    {o.org.name}
                  </option>
                ))}
              </select>
            ) : (
              <h1>{active.org.name}</h1>
            )
          ) : (
            <h1>{t('ยินดีต้อนรับ', 'Welcome')}</h1>
          )}
        </div>
        <div className="console-user">
          <span>{session.user.email}</span>
          <button className="linkish" type="button" onClick={() => void sb().auth.signOut()}>
            {t('ออกจากระบบ', 'Sign out')}
          </button>
        </div>
      </div>

      <p className="testmode">
        {t('โหมดทดสอบ: การชำระเงินใช้ Stripe test mode เท่านั้น ไม่มีการเรียกเก็บเงินจริง', 'Test mode: payments use Stripe test mode only. No real charges.')}
      </p>
      {inviteMsg && <Msg kind={inviteMsg.kind}>{inviteMsg.text}</Msg>}

      {isStaff && (
        <nav className="console-tabs staff-tabs" aria-label="Staff">
          <a href="#/admin" aria-current={tab === 'admin' ? 'page' : undefined}>
            {t('หลังบ้าน SendSure', 'SendSure back office')}
          </a>
          {tab === 'admin' && <a href="#/">{t('← กลับไปองค์กร', '← Back to organisation')}</a>}
        </nav>
      )}

      {tab === 'admin' && isStaff ? (
        <BackOffice session={session} />
      ) : !active ? (
        <CreateOrg
          session={session}
          onCreated={async (id) => {
            await refreshOrgs();
            setCurrent(id);
          }}
        />
      ) : !data ? (
        <p className="console-loading" role="status">{t('กำลังโหลด…', 'Loading…')}</p>
      ) : (
        <>
          <nav className="console-tabs" aria-label={t('เมนูคอนโซล', 'Console sections')}>
            <a href="#/" aria-current={tab === 'overview' ? 'page' : undefined}>
              {t('ภาพรวม', 'Overview')}
            </a>
            <a href="#/rules" aria-current={tab === 'rules' ? 'page' : undefined}>
              {t('กฎขององค์กร', 'Rules')}
            </a>
            {adminRole && (
              <a href="#/deploy" aria-current={tab === 'deploy' ? 'page' : undefined}>
                {t('ติดตั้งให้ทีม', 'Deploy')}
              </a>
            )}
            {adminRole && (
              <a href="#/stats" aria-current={tab === 'stats' ? 'page' : undefined}>
                {t('สถิติ', 'Stats')}
              </a>
            )}
            <a href="#/members" aria-current={tab === 'members' ? 'page' : undefined}>
              {t('สมาชิก', 'Members')}
            </a>
            {adminRole && (
              <a href="#/billing" aria-current={tab === 'billing' ? 'page' : undefined}>
                {t('การชำระเงิน', 'Billing')}
              </a>
            )}
            {adminRole && (
              <a href="#/activity" aria-current={tab === 'activity' ? 'page' : undefined}>
                {t('ประวัติการใช้งาน', 'Activity')}
              </a>
            )}
            <a href="#/settings" aria-current={tab === 'settings' ? 'page' : undefined}>
              {t('ความปลอดภัย', 'Security')}
            </a>
          </nav>
          {tab === 'overview' && <Overview d={data} />}
          {tab === 'rules' && <RulesTab d={{ ...data, session }} />}
          {tab === 'deploy' && adminRole && <DeployTab d={{ ...data, session }} />}
          {tab === 'stats' && adminRole && <StatsTab d={{ ...data, session }} />}
          {tab === 'members' && <Members d={data} session={session} reload={reload} />}
          {tab === 'activity' && adminRole && <ActivityTab d={data} />}
          {tab === 'settings' && (
            <SettingsTab d={data} session={session} required={mfaRequired} onMfaChange={() => void assurance.refresh()} onDeleted={async () => {
              localStorage.removeItem('sendsure.org');
              setCurrent(null);
              await refreshOrgs();
              go('/');
            }} />
          )}
          {tab === 'billing' && data.role !== 'member' && <Billing d={data} session={session} reload={reload} checkout={/checkout=(\w+)/.exec(hash)?.[1]} />}
        </>
      )}
    </div>
  );
}

function CreateOrg({ session, onCreated }: { session: Session; onCreated: (id: string) => Promise<void> }) {
  const t = useT();
  const { lang } = useLang();
  const errText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
    setBusy(true);
    setErr('');
    try {
      const r = await api<{ org: { id: string } }>(session, '/orgs', { name, locale: lang });
      await onCreated(r.org.id);
    } catch (x) {
      setErr(errText(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card console-card">
      <h2>{t('สร้างองค์กร', 'Create your organisation')}</h2>
      <p>
        {t(
          'องค์กรคือที่รวมสมาชิก แผน และใบเสร็จ ถ้าเพื่อนร่วมงานสร้างไว้แล้ว ให้ขอคำเชิญทางอีเมลแทน',
          'An organisation holds your members, plan and receipts. If a colleague already created one, ask them for an invite instead.',
        )}
      </p>
      <form className="form one" onSubmit={submit}>
        <div className="field full">
          <label htmlFor="org-name">{t('ชื่อองค์กร', 'Organisation name')}</label>
          <input id="org-name" name="name" required maxLength={120} placeholder={t('เช่น บริษัท ตัวอย่าง จำกัด', 'e.g. Example Co., Ltd.')} />
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? t('กำลังสร้าง…', 'Creating…') : t('สร้างองค์กร', 'Create organisation')}
        </button>
        {err && <Msg kind="err">{err}</Msg>}
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ overview

function PlanStatus({ sub }: { sub: Subscription | null }) {
  const t = useT();
  const date = useDate();
  const state = planState(sub);
  if (state === 'trial') return <span className="status warn">{t(`ทดลองใช้ · เหลือ ${daysLeft(sub!.current_period_end)} วัน`, `Trial · ${daysLeft(sub!.current_period_end)} days left`)}</span>;
  if (state === 'trial_ended') return <span className="status na">{t('ทดลองใช้สิ้นสุดแล้ว', 'Trial ended')}</span>;
  if (!sub || sub.status === 'canceled' || sub.status === 'incomplete_expired') return <span className="status na">{t('ฟรี', 'Free')}</span>;
  if (sub.status === 'past_due') {
    const end = sub.past_due_since ? new Date(Date.parse(sub.past_due_since) + 14 * 86_400_000).toISOString() : null;
    return <span className="status warn">{t(`ค้างชำระ · ใช้ได้ถึง ${date(end)}`, `Payment due · works until ${date(end)}`)}</span>;
  }
  if (sub.status === 'active' || sub.status === 'trialing')
    return <span className="status fixed">{sub.cancel_at_period_end ? t(`Team · สิ้นสุด ${date(sub.current_period_end)}`, `Team · ends ${date(sub.current_period_end)}`) : 'Team'}</span>;
  return <span className="status open">{sub.status}</span>;
}

function Overview({ d }: { d: OrgData }) {
  const t = useT();
  const date = useDate();
  const live = isLive(d.sub);
  return (
    <div className="grid-3 console-grid">
      <div className="card">
        <h2 className="h-card">{t('แผน', 'Plan')}</h2>
        <p>
          <PlanStatus sub={d.sub} />
        </p>
        {live && d.sub?.current_period_end && (
          <p>
            {d.sub.cancel_at_period_end ? t('สิ้นสุด', 'Ends') : t('รอบถัดไป', 'Renews')} {date(d.sub.current_period_end)}
          </p>
        )}
      </div>
      <div className="card">
        <h2 className="h-card">{t('ที่นั่ง', 'Seats')}</h2>
        <p>
          {live
            ? t(`ใช้ ${d.members.length + d.invites.length} จาก ${d.sub!.seats}`, `${d.members.length + d.invites.length} of ${d.sub!.seats} used`)
            : t(`สมาชิก ${d.members.length} คน`, `${d.members.length} member${d.members.length === 1 ? '' : 's'}`)}
        </p>
      </div>
      <div className="card">
        <h2 className="h-card">{t('กฎขององค์กร', 'Organisation rules')}</h2>
        <p>
          {t('เขียนกฎครั้งเดียว ส่งถึงส่วนขยายของทุกคนในทีม', 'Write rules once; every member’s extension gets them.')} <a href="#/rules">{t('จัดการกฎ →', 'Manage rules →')}</a>
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ members

function Members({ d, session, reload }: { d: OrgData; session: Session; reload: () => Promise<void> }) {
  const t = useT();
  const confirmDo = useConfirm();
  const date = useDate();
  const errText = useErrorText();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const admin = d.role !== 'member';
  const roleLabel: Record<Role, string> = { owner: t('เจ้าของ', 'Owner'), admin: t('ผู้ดูแล', 'Admin'), member: t('สมาชิก', 'Member') };

  async function run(fn: () => PromiseLike<{ error: unknown } | unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = (await fn()) as { error?: { message?: string } | null } | undefined;
      if (r && typeof r === 'object' && 'error' in r && r.error) throw new ApiError(/last_owner|forbidden|mfa_required/.exec(r.error.message ?? '')?.[0] ?? 'unknown');
      if (ok) setMsg({ kind: 'ok', text: ok });
      await reload();
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    await run(async () => {
      await api(session, `/orgs/${d.org.id}/invites`, { email: String(f.get('email') ?? '').trim(), role: f.get('role') });
      form.reset();
    }, t('ส่งคำเชิญแล้ว', 'Invite sent'));
  }

  return (
    <section>
      {admin && (
        <form className="form invite-form" onSubmit={invite}>
          <div className="field">
            <label htmlFor="inv-email">{t('เชิญด้วยอีเมล', 'Invite by email')}</label>
            <input id="inv-email" name="email" type="email" required placeholder="name@company.example" />
          </div>
          <div className="field">
            <label htmlFor="inv-role">{t('บทบาท', 'Role')}</label>
            <select id="inv-role" name="role" defaultValue="member">
              <option value="member">{roleLabel.member}</option>
              <option value="admin">{roleLabel.admin}</option>
            </select>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {t('ส่งคำเชิญ', 'Send invite')}
          </button>
        </form>
      )}
      {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}
      {d.invites.length === 0 && admin && (
        <p className="hint">{t('ยังไม่มีคำเชิญที่รอการตอบรับ', 'No invitations waiting.')}</p>
      )}

      <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{t('อีเมล', 'Email')}</th>
            <th>{t('บทบาท', 'Role')}</th>
            <th className="col-since">{t('ตั้งแต่', 'Since')}</th>
            <th scope="col"><span className="sr-only">{t('จัดการ', 'Actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {d.members.map((m) => {
            const me = m.user_id === session.user.id;
            return (
              <tr key={m.user_id}>
                <td>
                  {m.email}
                  {me && <span className="faint"> {t('(คุณ)', '(you)')}</span>}
                </td>
                <td>
                  {d.role === 'owner' ? (
                    <select
                      value={m.role}
                      disabled={busy}
                      aria-label={t(`บทบาทของ ${m.email}`, `Role of ${m.email}`)}
                      onChange={(e) => void run(() => sb().rpc('set_member_role', { p_org: d.org.id, p_user: m.user_id, p_role: e.target.value }))}
                    >
                      {(['owner', 'admin', 'member'] as Role[]).map((r) => (
                        <option key={r} value={r}>
                          {roleLabel[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    roleLabel[m.role]
                  )}
                </td>
                <td className="col-since">{date(m.created_at)}</td>
                <td className="actions">
                  {(me || (admin && (m.role !== 'owner' || d.role === 'owner'))) && (
                    <button
                      type="button"
                      className="linkish"
                      disabled={busy}
                      onClick={async () => {
                        const ok = await confirmDo({
                          title: me ? t('ออกจากองค์กรนี้?', 'Leave this organisation?') : t('นำสมาชิกออก?', 'Remove this member?'),
                          body: <p>{me ? t('คุณจะเข้าถึงองค์กรนี้ไม่ได้อีก จนกว่าจะมีคนเชิญกลับ', 'You will lose access until someone invites you again.') : t(`${m.email} จะเข้าถึงองค์กรไม่ได้อีก และที่นั่งจะว่างลง`, `${m.email} will lose access, and the seat is freed.`)}</p>,
                          action: me ? t('ออกจากองค์กร', 'Leave') : t('นำออก', 'Remove'),
                          danger: true,
                        });
                        if (ok) void run(() => sb().rpc('remove_member', { p_org: d.org.id, p_user: m.user_id }));
                      }}
                    >
                      {me ? t('ออกจากองค์กร', 'Leave') : t('นำออก', 'Remove')}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {d.invites.map((i) => (
            <tr key={i.id} className="pending">
              <td>{i.email}</td>
              <td>{roleLabel[i.role]}</td>
              <td className="col-since">{t(`รอตอบรับ · หมดอายุ ${date(i.expires_at)}`, `Invited · expires ${date(i.expires_at)}`)}</td>
              <td className="actions">
                <button type="button" className="linkish" disabled={busy} onClick={() => void run(() => sb().rpc('revoke_invite', { p_invite: i.id }))}>
                  {t('ยกเลิกคำเชิญ', 'Revoke')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ billing

const money = (minor: number, currency: string) =>
  `${currency.toLowerCase() === 'thb' ? '฿' : ''}${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency.toLowerCase() === 'thb' ? '' : ` ${currency.toUpperCase()}`}`;

function Billing({ d, session, reload, checkout }: { d: OrgData; session: Session; reload: () => Promise<void>; checkout?: string }) {
  const t = useT();
  const reauth = useReauth();
  const confirmDo = useConfirm();
  const date = useDate();
  const errText = useErrorText();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    checkout === 'success'
      ? { kind: 'ok', text: t('ชำระเงินสำเร็จ อาจใช้เวลาสักครู่ก่อนแผนจะแสดง', 'Payment complete. It can take a moment for the plan to show.') }
      : checkout === 'cancelled'
        ? { kind: 'err', text: t('ยกเลิกการชำระเงินแล้ว', 'Checkout was cancelled.') }
        : null,
  );
  const [busy, setBusy] = useState(false);
  const live = isLive(d.sub);
  const state = planState(d.sub);
  const used = d.members.length + d.invites.length;
  const [interval, setInterval_] = useState<'month' | 'year'>('month');
  const [seats, setSeats] = useState(Math.max(used, d.sub?.seats ?? used, 1));
  const [method, setMethod] = useState<'card' | 'promptpay'>('card');
  const price = interval === 'year' ? SITE.pricing.teamYearly : SITE.pricing.teamMonthly;

  async function beginTrial() {
    setBusy(true);
    setMsg(null);
    try {
      await reauth(() => api(session, `/orgs/${d.org.id}/trial`, {}));
      setMsg({ kind: 'ok', text: t('เริ่มทดลองใช้แล้ว ไปที่แท็บ “ติดตั้งให้ทีม” เพื่อรับคีย์', 'Your trial has started. Open the Deploy tab to get the key.') });
      await reload();
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function call(path: string, body: unknown, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await reauth(() => api<{ url?: string }>(session, `/orgs/${d.org.id}/billing/${path}`, body));
      if (r.url) {
        location.href = r.url;
        return;
      }
      if (ok) setMsg({ kind: 'ok', text: ok });
      await reload();
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="console-billing">
      {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}

      <section className="card console-card">
        <h2>{t('แผน Team', 'Team plan')}</h2>
        {live && state !== 'trial' ? (
          <>
            <p>
              <PlanStatus sub={d.sub} /> · {d.sub!.billing_interval === 'year' ? t('รายปี', 'Yearly') : t('รายเดือน', 'Monthly')} ·{' '}
              {d.sub!.collection_method === 'send_invoice' ? t('พร้อมเพย์ (ใบแจ้งหนี้)', 'PromptPay (invoice)') : t('บัตร · ต่ออายุอัตโนมัติ', 'Card · renews automatically')}
            </p>
            <form
              className="form inline"
              onSubmit={(e) => {
                e.preventDefault();
                void call('seats', { seats }, t('อัปเดตที่นั่งแล้ว', 'Seats updated'));
              }}
            >
              <div className="field">
                <label htmlFor="seats">{t(`ที่นั่ง (ใช้อยู่ ${used})`, `Seats (${used} in use)`)}</label>
                <input id="seats" type="number" min={Math.max(1, used)} max={1000} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
              </div>
              <button className="btn btn-ghost" type="submit" disabled={busy || seats === d.sub!.seats}>
                {t('เปลี่ยนจำนวนที่นั่ง', 'Change seats')}
              </button>
            </form>
            <p className="hint">
              {t('เพิ่มที่นั่ง: เรียกเก็บตามสัดส่วนทันที · ลดที่นั่ง: มีผลรอบถัดไป', 'Adding seats is charged pro rata now; removing seats applies from the next renewal.')}
            </p>
            <div className="btn-row">
              <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void call('portal', {})}>
                {t('จัดการบัตรและใบแจ้งหนี้ใน Stripe', 'Manage card and invoices in Stripe')}
              </button>
              {d.role === 'owner' &&
                (d.sub!.cancel_at_period_end ? (
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void call('cancel', { cancel: false }, t('ต่ออายุแผนแล้ว', 'Your plan will renew'))}>
                    {t('ใช้แผนต่อ', 'Resume plan')}
                  </button>
                ) : (
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await confirmDo({
                        title: t('ยกเลิกแผน Team?', 'Cancel the Team plan?'),
                        body: <p>{t(`ใช้ได้ถึง ${date(d.sub!.current_period_end)} หลังจากนั้นฟีเจอร์ Team หยุด ส่วนขยายยังปกป้องข้อมูลของทุกคนตามปกติ และเปลี่ยนใจต่ออายุได้ก่อนวันนั้น`, `It works until ${date(d.sub!.current_period_end)}, then Team features stop. The extension keeps protecting everyone, and you can resume before then.`)}</p>,
                        action: t('ยกเลิกแผน', 'Cancel plan'),
                        danger: true,
                      });
                      if (ok) void call('cancel', { cancel: true }, t(`แผนจะสิ้นสุด ${date(d.sub!.current_period_end)}`, `Your plan ends ${date(d.sub!.current_period_end)}`));
                    }}
                  >
                    {t('ยกเลิกแผน', 'Cancel plan')}
                  </button>
                ))}
            </div>
          </>
        ) : (
          <>
          {state === 'none' && (
            <div className="callout trial-offer">
              <h3>{t('ทดลองใช้แผน Team ฟรี 14 วัน', 'Try the Team plan free for 14 days')}</h3>
              <p>
                {t(
                  'ไม่ต้องใช้บัตร ไม่ต้องกรอกข้อมูลการชำระเงิน ใช้ได้สูงสุด 5 ที่นั่ง ครบ 14 วัน ฟีเจอร์ Team หยุดเอง ไม่มีการเรียกเก็บเงิน และการป้องกันข้อมูลในเครื่องของทุกคนทำงานต่อ เราจะส่งอีเมลเตือนก่อนหมดเวลา',
                  'No card and no payment details. Up to 5 seats. After 14 days Team features pause on their own, nothing is charged, and everyone’s on-device protection keeps working. We email you before it ends.',
                )}
              </p>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void beginTrial()}>
                {busy ? t('กำลังเริ่ม…', 'Starting…') : t('เริ่มทดลองใช้ 14 วัน', 'Start the 14-day trial')}
              </button>
            </div>
          )}
          {state === 'trial' && (
            <div className="callout trial-offer" role="status">
              <h3>{t(`กำลังทดลองใช้ · เหลือ ${daysLeft(d.sub!.current_period_end)} วัน`, `Trial running · ${daysLeft(d.sub!.current_period_end)} days left`)}</h3>
              <p>
                {t(`สิ้นสุด ${date(d.sub!.current_period_end)} ใช้ได้สูงสุด ${d.sub!.seats} ที่นั่ง ถ้าต้องการใช้ต่อ เลือกแผนด้านล่างก่อนวันนั้น`, `Ends ${date(d.sub!.current_period_end)}. Up to ${d.sub!.seats} seats. To keep Team features, choose a plan below before then.`)}
              </p>
            </div>
          )}
          {state === 'trial_ended' && (
            <div className="callout trial-offer" role="status">
              <h3>{t('การทดลองใช้สิ้นสุดแล้ว', 'Your trial has ended')}</h3>
              <p>{t('ฟีเจอร์ Team หยุดชั่วคราว กฎที่ดาวน์โหลดไว้ในเครื่องยังป้องกันต่อ เลือกแผนเพื่อเปิดใช้ต่อ ข้อมูลและกฎของคุณยังอยู่ครบ', 'Team features are paused; rules already downloaded keep protecting each device. Choose a plan to switch them back on. Your data and rules are all still here.')}</p>
            </div>
          )}
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void call('checkout', { interval, seats, method });
            }}
          >
            <fieldset className="field full seg">
              <legend>{t('รอบการชำระ', 'Billing period')}</legend>
              <label>
                <input type="radio" name="interval" checked={interval === 'month'} onChange={() => setInterval_('month')} /> {t('รายเดือน', 'Monthly')}
              </label>
              <label>
                <input type="radio" name="interval" checked={interval === 'year'} onChange={() => setInterval_('year')} /> {t('รายปี', 'Yearly')}
              </label>
            </fieldset>
            <div className="field">
              <label htmlFor="new-seats">{t('จำนวนที่นั่ง', 'Seats')}</label>
              <input id="new-seats" type="number" min={Math.max(1, used)} max={1000} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="method">{t('วิธีชำระ', 'Pay with')}</label>
              <select id="method" value={method} onChange={(e) => setMethod(e.target.value as 'card' | 'promptpay')}>
                <option value="card">{t('บัตรเครดิต/เดบิต (ต่ออายุอัตโนมัติ)', 'Card (renews automatically)')}</option>
                <option value="promptpay">{t('พร้อมเพย์ (ส่งใบแจ้งหนี้ทุกรอบ)', 'PromptPay (invoice each period)')}</option>
              </select>
            </div>
            <p className="note hint">
              {isPlaceholder(price) ? <Todo>{price}</Todo> : price} {t('บาท/ผู้ใช้/เดือน', 'THB/user/month')}
              {interval === 'year' && t(' เรียกเก็บรายปี', ', billed yearly')} · {SITE.seller.vatRegistered ? t('ไม่รวม VAT 7%', 'plus 7% VAT') : t('ไม่มี VAT', 'no VAT')}
            </p>
            {(!d.org.billing_name || !d.org.billing_address) && (
              <p className="note hint">{t('กรอกข้อมูลสำหรับออกใบเสร็จด้านล่างก่อนชำระเงิน', 'Fill in the billing details below before paying.')}</p>
            )}
            <button className="btn btn-primary" type="submit" disabled={busy || !d.org.billing_name || !d.org.billing_address}>
              {busy ? t('กำลังไปหน้าชำระเงิน…', 'Opening checkout…') : t('ชำระเงินด้วย Stripe (ทดสอบ)', 'Pay with Stripe (test)')}
            </button>
          </form>
          </>
        )}
      </section>

      <BuyerDetails d={{ ...d, session }} reload={reload} />

      <section className="card console-card">
        <h2>{t('ใบเสร็จ', 'Receipts')}</h2>
        {d.invoices.length === 0 ? (
          <p>{t('ยังไม่มีใบเสร็จ', 'No receipts yet.')}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t('เลขที่', 'Number')}</th>
                <th>{t('วันที่ชำระ', 'Paid')}</th>
                <th>{t('ยอด', 'Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {d.invoices.map((i) => (
                <tr key={i.number}>
                  <td>
                    <a href={`#/invoice/${i.number}`}>{i.number}</a>
                  </td>
                  <td>{date(i.paid_at)}</td>
                  <td>{money(i.total, i.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function BuyerDetails({ d, reload }: { d: OrgData & { session: Session }; reload: () => Promise<void> }) {
  const t = useT();
  const reauth = useReauth();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '').trim() || null;
    const taxId = v('tax_id')?.replace(/[\s-]/g, '') ?? null;
    setState('saving');
    let error = false;
    try {
      // Buyer details end up on tax invoices, so the API asks for a fresh authenticator code first.
      await reauth(() =>
        api(d.session, `/orgs/${d.org.id}`, { name: v('name') ?? d.org.name, billing_name: v('billing_name'), billing_address: v('billing_address'), tax_id: taxId, branch: v('branch'), billing_email: v('billing_email') }, 'PATCH'),
      );
    } catch {
      error = true;
    }
    setState(error ? 'error' : 'saved');
    if (!error) await reload();
  }

  return (
    <section className="card console-card">
      <h2>{t('ข้อมูลสำหรับออกใบเสร็จ / ใบกำกับภาษี', 'Details for receipts and tax invoices')}</h2>
      <form className="form" onSubmit={save} onChange={() => state !== 'idle' && setState('idle')}>
        <div className="field full">
          <label htmlFor="b-org">{t('ชื่อที่แสดงในคอนโซล', 'Name shown in the console')}</label>
          <input id="b-org" name="name" defaultValue={d.org.name} maxLength={120} required />
        </div>
        <div className="field full">
          <label htmlFor="b-name">{t('ชื่อผู้ซื้อ (ชื่อนิติบุคคลหรือบุคคล)', 'Billing name (company or person)')}</label>
          <input id="b-name" name="billing_name" defaultValue={d.org.billing_name ?? ''} maxLength={200} />
        </div>
        <div className="field full">
          <label htmlFor="b-addr">{t('ที่อยู่', 'Address')}</label>
          <textarea id="b-addr" name="billing_address" defaultValue={d.org.billing_address ?? ''} maxLength={500} rows={3} />
        </div>
        <div className="field">
          <label htmlFor="b-tax">{t('เลขประจำตัวผู้เสียภาษี (13 หลัก)', 'Tax ID (13 digits)')}</label>
          <input id="b-tax" name="tax_id" defaultValue={d.org.tax_id ?? ''} inputMode="numeric" pattern="[0-9\s\-]{13,17}" />
        </div>
        <div className="field">
          <label htmlFor="b-branch">{t('สาขา', 'Branch')}</label>
          <input id="b-branch" name="branch" defaultValue={d.org.branch ?? ''} maxLength={60} placeholder={t('สำนักงานใหญ่ หรือ สาขาที่ 00001', 'Head office, or branch 00001')} />
        </div>
        <div className="field full">
          <label htmlFor="b-email">{t('อีเมลรับใบเสร็จ (ไม่ใส่ = ส่งถึงเจ้าของ)', 'Email for receipts (empty = owners)')}</label>
          <input id="b-email" name="billing_email" type="email" defaultValue={d.org.billing_email ?? ''} />
        </div>
        <button className="btn btn-primary" type="submit" disabled={state === 'saving'}>
          {t('บันทึก', 'Save')}
        </button>
        {state === 'saved' && <Msg kind="ok">{t('บันทึกแล้ว ใช้กับใบเสร็จฉบับถัดไป', 'Saved. Used on your next receipt.')}</Msg>}
        {state === 'error' && <Msg kind="err">{t('บันทึกไม่สำเร็จ ตรวจเลขผู้เสียภาษี (13 หลัก) และอีเมล', 'Couldn’t save. Check the tax ID (13 digits) and email.')}</Msg>}
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ security settings, activity

interface AuditRow {
  id: number;
  actor_email: string | null;
  action: string;
  target: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

function SettingsTab({ d, session, required, onMfaChange, onDeleted }: { d: OrgData; session: Session; required: boolean; onMfaChange: () => void; onDeleted: () => Promise<void> }) {
  const t = useT();
  const reauth = useReauth();
  const errText = useErrorText();
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function del(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await reauth(() => api(session, `/orgs/${d.org.id}`, { confirm }, 'DELETE'));
      await onDeleted();
    } catch (err) {
      setMsg({ kind: 'err', text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="console-settings">
      <TwoStepSettings session={session} required={required} onChange={onMfaChange} />
      {d.role === 'owner' && (
        <section className="card console-card danger-zone">
          <h2>{t('ลบองค์กร', 'Delete this organisation')}</h2>
          <p>
            {t(
              'ลบสมาชิก กฎ ใบอนุญาต และสถิติทั้งหมดของ “' + d.org.name + '” ย้อนกลับไม่ได้ ต้องยกเลิกแผนให้เรียบร้อยก่อน ใบเสร็จและใบกำกับภาษีที่ออกแล้วเก็บไว้ 5 ปีตามกฎหมาย',
              'This deletes the members, rules, licences and stats of “' + d.org.name + '”. It can’t be undone. Cancel the plan first. Receipts and tax invoices already issued are kept for 5 years, as the law requires.',
            )}
          </p>
          <form className="form one" onSubmit={del}>
            <div className="field full">
              <label htmlFor="del-confirm">{t('พิมพ์ชื่อองค์กรเพื่อยืนยัน', 'Type the organisation’s name to confirm')}</label>
              <input id="del-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
            </div>
            <button className="btn btn-danger" type="submit" disabled={busy || confirm !== d.org.name}>
              {t('ลบองค์กรถาวร', 'Delete permanently')}
            </button>
            {msg && <Msg kind={msg.kind}>{msg.text}</Msg>}
          </form>
        </section>
      )}
    </div>
  );
}

const ACTIONS: Record<string, [string, string]> = {
  'org.create': ['สร้างองค์กร', 'Created the organisation'],
  'org.update': ['แก้ไขข้อมูลองค์กร', 'Edited organisation details'],
  'org.delete': ['ลบองค์กร', 'Deleted the organisation'],
  'rules.save': ['บันทึกกฎ', 'Saved rules'],
  'licence.reveal': ['แสดงคีย์ใบอนุญาต', 'Showed the licence key'],
  'licence.rotate': ['ออกคีย์ใหม่ (ยกเลิกคีย์เดิม)', 'Rotated the licence key'],
  'licence.revoke': ['ยกเลิกคีย์ทั้งหมด', 'Revoked all licence keys'],
  'member.invite': ['เชิญสมาชิก', 'Invited a member'],
  'member.join': ['สมาชิกเข้าร่วม', 'A member joined'],
  'member.remove': ['ลบสมาชิก', 'Removed a member'],
  'member.leave': ['สมาชิกออกจากองค์กร', 'A member left'],
  'member.role': ['เปลี่ยนบทบาท', 'Changed a role'],
  'invite.revoke': ['ยกเลิกคำเชิญ', 'Revoked an invite'],
  'billing.checkout': ['เริ่มชำระเงิน', 'Started checkout'],
  'billing.seats': ['เปลี่ยนจำนวนที่นั่ง', 'Changed seats'],
  'billing.cancel': ['เปลี่ยนการยกเลิกแผน', 'Changed plan cancellation'],
  'billing.portal': ['เปิดหน้าจัดการบัตร', 'Opened the billing portal'],
  'plan.change': ['สถานะแผนเปลี่ยน', 'Plan status changed'],
  'trial.start': ['เริ่มทดลองใช้ 14 วัน', 'Started the 14-day trial'],
};

function ActivityTab({ d }: { d: OrgData }) {
  const t = useT();
  const { lang } = useLang();
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    void sb()
      .from('audit_log')
      .select('id, actor_email, action, target, meta, created_at')
      .eq('org_id', d.org.id)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data, error }) => (error ? setErr(true) : setRows((data ?? []) as AuditRow[])));
  }, [d.org.id]);
  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  return (
    <section className="card console-card">
      <h2>{t('ประวัติการใช้งาน', 'Activity')}</h2>
      <p className="sub">{t('ใครทำอะไรเมื่อไร เก็บ 24 เดือน ไม่มีเนื้อหาที่ผู้ใช้พิมพ์หรือไฟล์ใด ๆ', 'Who did what, and when. Kept for 24 months. It never contains anything users typed, or any files.')}</p>
      {err ? (
        <Msg kind="err">{t('โหลดประวัติไม่สำเร็จ', 'Couldn’t load the activity log.')}</Msg>
      ) : !rows ? (
        <p className="console-loading" role="status">{t('กำลังโหลด…', 'Loading…')}</p>
      ) : rows.length === 0 ? (
        <p>{t('ยังไม่มีรายการ', 'Nothing here yet.')}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{t('เวลา', 'When')}</th>
              <th>{t('ใคร', 'Who')}</th>
              <th>{t('ทำอะไร', 'What')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{when(r.created_at)}</td>
                <td>{r.actor_email ?? t('ระบบ', 'System')}</td>
                <td>
                  {ACTIONS[r.action]?.[lang === 'th' ? 0 : 1] ?? r.action}
                  {r.action === 'member.invite' && r.target ? ` · ${r.target}` : ''}
                  {r.meta && Object.keys(r.meta).length > 0 && <small className="meta"> {Object.entries(r.meta).map(([k, v]) => `${k}: ${String(v)}`).join(', ')}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
