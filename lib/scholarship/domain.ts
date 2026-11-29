import { isGlobalDomainScope } from '@/lib/auth/domain-scope';
import type { StoredUserProfile } from '@/lib/auth/mock-users';
import { getActionableProvinces, isAdminRole, isSchoolActionable } from '@/lib/auth/scope';
import type { ScholarshipStudent } from '@/lib/mock/scholarship-students';
import { SCHOLARSHIP_OUTSIDE_PROJECT_PROVINCE } from '@/lib/scholarship/labels';
import { isOverseerLike, normalizeRole, type SchoolFull, type UserProfile } from '@/lib/types';

/**
 * Domain scope check for editing a scholarship student:
 * - admin / super_admin / super_overseer: all students
 * - special_volunteer: outside-project students + own actionable provinces/schools
 * - other field roles: student's school (or province for overseer-like) must be in actionable scope
 */
export function isScholarshipStudentInEditDomain(
  viewer: UserProfile | StoredUserProfile | null | undefined,
  student: ScholarshipStudent,
  schools: SchoolFull[]
): boolean {
  if (!viewer) return false;
  const r = normalizeRole(viewer.role);
  if (isAdminRole(r) || r === 'super_overseer') return true;

  if (
    r === 'special_volunteer' &&
    student.province === SCHOLARSHIP_OUTSIDE_PROJECT_PROVINCE
  ) {
    return true;
  }

  const sid = String(student.school_id || '').trim();
  if (sid) {
    const school = schools.find((s) => String(s.school_id) === sid);
    if (school) {
      return isSchoolActionable(viewer, school);
    }
  }

  if (isOverseerLike(r)) {
    const provs = getActionableProvinces(viewer);
    if (isGlobalDomainScope(provincesOrEmpty(provs))) return true;
    const p = (student.province || '').trim();
    return Boolean(p) && provs.includes(p);
  }

  return false;
}

function provincesOrEmpty(list: string[] | null | undefined): string[] {
  return Array.isArray(list) ? list : [];
}
