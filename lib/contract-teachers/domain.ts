import { isGlobalDomainScope } from '@/lib/auth/domain-scope';
import type { StoredUserProfile } from '@/lib/auth/mock-users';
import {
  getActionableProvinces,
  isAdminRole,
  isSchoolActionable,
} from '@/lib/auth/scope';
import type { ContractTeacher } from '@/lib/contract-teachers/types';
import {
  isOverseerLike,
  normalizeRole,
  type SchoolFull,
  type UserProfile,
} from '@/lib/types';

/**
 * Domain scope check for editing a contract teacher:
 * - admin / super_admin / super_overseer: all
 * - other field roles: the teacher's school must be actionable
 *   (overseer-like roles fall back to province scope when the school is unknown)
 */
export function isContractTeacherInEditDomain(
  viewer: UserProfile | StoredUserProfile | null | undefined,
  teacher: Pick<ContractTeacher, 'school_id' | 'province'>,
  schools: SchoolFull[]
): boolean {
  if (!viewer) return false;
  const r = normalizeRole(viewer.role);
  if (isAdminRole(r) || r === 'super_overseer') return true;

  const sid = String(teacher.school_id || '').trim();
  if (sid) {
    const school = schools.find((s) => String(s.school_id) === sid);
    if (school) return isSchoolActionable(viewer, school);
  }

  if (isOverseerLike(r)) {
    const provs = getActionableProvinces(viewer) ?? [];
    if (isGlobalDomainScope(provs)) return true;
    const p = (teacher.province || '').trim();
    return Boolean(p) && provs.includes(p);
  }

  return false;
}
