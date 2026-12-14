import type { User } from './auth';
import type { Deps } from './billing';
import type { Org, Role } from './db';
import { HttpError } from './http';

/** The caller's organisation, if they hold one of the roles. Outsiders get 404, so orgs can't be probed. */
export async function member(d: Deps, user: User, orgId: string, roles: Role[]): Promise<Org> {
  const role = await d.db.getRole(orgId, user.id);
  if (!role) throw new HttpError(404, 'not_found');
  if (!roles.includes(role)) throw new HttpError(403, 'forbidden');
  const org = await d.db.getOrg(orgId);
  if (!org) throw new HttpError(404, 'not_found');
  return org;
}

export const ADMINS: Role[] = ['owner', 'admin'];

/** SendSure staff only (the back office). */
export async function staff(d: Deps, user: User): Promise<void> {
  if (!(await d.db.isStaff(user.id))) throw new HttpError(403, 'forbidden');
}
