import type { Env } from './env';
import { HttpError } from './http';

export interface User {
  id: string;
  email: string;
}

/**
 * The signed-in user, from the console's Supabase access token (Authorization: Bearer …). Asking Supabase
 * Auth to resolve the token checks its signature and expiry, and works with any Supabase key setup.
 */
export async function getUser(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<User> {
  const auth = req.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) throw new HttpError(401, 'sign_in_required');
  const r = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new HttpError(401, 'sign_in_required');
  const u = (await r.json()) as { id?: string; email?: string };
  if (!u.id || !u.email) throw new HttpError(401, 'sign_in_required');
  return { id: u.id, email: u.email.toLowerCase() };
}
