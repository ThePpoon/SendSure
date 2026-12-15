import type { Env } from './env';
import { HttpError } from './http';

export interface User {
  id: string;
  email: string;
  /** Authentication assurance level of this session: aal2 once a second factor (TOTP) was completed. */
  aal: 'aal1' | 'aal2';
  /** When the latest second-factor check happened (ms since epoch), or null. Drives "sign in again" prompts. */
  mfaAt: number | null;
}

/** How recent a second-factor check must be for sensitive actions (showing a licence key, billing changes, deleting an organisation). */
export const REAUTH_WINDOW_MS = 5 * 60_000;

/** Claims of an access token whose signature and expiry Supabase Auth has just confirmed. */
function claims(token: string): { aal?: string; amr?: Array<{ method?: string; timestamp?: number }> } {
  try {
    const p = token.split('.')[1] ?? '';
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) as ReturnType<typeof claims>;
  } catch {
    return {};
  }
}

/**
 * The signed-in user, from the console's Supabase access token (Authorization: Bearer …). Asking Supabase
 * Auth to resolve the token checks its signature and expiry, and works with any Supabase key setup. The
 * address must be confirmed: nobody can sign up with someone else's email and use their invitations.
 */
export async function getUser(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<User> {
  const auth = req.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) throw new HttpError(401, 'sign_in_required');
  const r = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new HttpError(401, 'sign_in_required');
  const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null };
  if (!u.id || !u.email) throw new HttpError(401, 'sign_in_required');
  if (!u.email_confirmed_at && !u.confirmed_at) throw new HttpError(403, 'email_unconfirmed');
  const c = claims(token);
  const second = (c.amr ?? []).filter((a) => a.method === 'totp' && typeof a.timestamp === 'number').map((a) => a.timestamp! * 1000);
  return { id: u.id, email: u.email.toLowerCase(), aal: c.aal === 'aal2' ? 'aal2' : 'aal1', mfaAt: second.length ? Math.max(...second) : null };
}

/** Sensitive actions need a second-factor check from the last few minutes (the console asks for the code again). */
export function requireFresh(user: User, now: number): void {
  if (user.aal !== 'aal2') throw new HttpError(403, 'mfa_required');
  if (user.mfaAt === null || now - user.mfaAt > REAUTH_WINDOW_MS || user.mfaAt - now > 60_000) throw new HttpError(403, 'reauth_required');
}
