import type { User } from './auth';
import type { Deps } from './billing';
import type { Org, Role } from './db';
import { HttpError } from './http';

/**
 * The caller's organisation, if they hold one of the roles. Outsiders get 404, so orgs can't be probed.
 * Owners and admins must have completed a second factor (MFA) in this session; members need none.
 */
export async function member(d: Deps, user: User, orgId: string, roles: Role[]): Promise<Org> {
  const role = await d.db.getRole(orgId, user.id);
  if (!role) throw new HttpError(404, 'not_found');
  if (!roles.includes(role)) throw new HttpError(403, 'forbidden');
  if (role !== 'member' && user.aal !== 'aal2') throw new HttpError(403, 'mfa_required');
  const org = await d.db.getOrg(orgId);
  if (!org) throw new HttpError(404, 'not_found');
  return org;
}

export const ADMINS: Role[] = ['owner', 'admin'];

/** SendSure staff only (the back office), with a second factor. */
export async function staff(d: Deps, user: User): Promise<void> {
  if (!(await d.db.isStaff(user.id))) throw new HttpError(403, 'forbidden');
  if (user.aal !== 'aal2') throw new HttpError(403, 'mfa_required');
}

/**
 * At most `max` calls per `windowSeconds` for this key. Keys are user, licence or organisation ids, never an
 * IP address (we store none; per-IP limits are Cloudflare rules, see docs/LAUNCH.md).
 */
export async function limit(d: Deps, key: string, windowSeconds: number, max: number): Promise<void> {
  if (!(await d.db.rateHit(key, windowSeconds, max))) throw new HttpError(429, 'rate_limited', { 'retry-after': String(Math.min(windowSeconds, 3600)) });
}
