import {
  canAccess,
  canAccessSection,
  canModifySensitivity,
  canViewSensitivity,
  type ContentAccessMap,
  type ContentResourceId,
} from '@/lib/auth/content-access';
import type { ContractTeacher } from '@/lib/contract-teachers/types';
import {
  CONTRACT_TEACHER_FIELD_META,
  ctMetaForKey,
  type ContractTeacherFieldKey,
} from '@/lib/contract-teachers/field-meta';

const PAGE: ContentResourceId = 'contract_teachers';

/** Name stays visible whenever the page itself is accessible. */
const IDENTITY_KEYS = new Set<ContractTeacherFieldKey>(['full_name']);

export function canViewContractTeacherField(
  role: string | null | undefined,
  key: ContractTeacherFieldKey,
  map: ContentAccessMap
): boolean {
  const meta = ctMetaForKey(key);
  if (!meta) return false;
  if (!canAccess(role, PAGE, 'view', map)) return false;
  if (IDENTITY_KEYS.has(key)) return true;
  if (!canAccessSection(role, PAGE, meta.section, 'view', map)) return false;
  return canViewSensitivity(role, PAGE, meta.sensitivity, map);
}

export function canModifyContractTeacherField(
  role: string | null | undefined,
  key: ContractTeacherFieldKey,
  map: ContentAccessMap
): boolean {
  const meta = ctMetaForKey(key);
  if (!meta) return false;
  if (!canAccess(role, PAGE, 'modify', map)) return false;
  if (
    !IDENTITY_KEYS.has(key) &&
    !canAccessSection(role, PAGE, meta.section, 'view', map)
  ) {
    return false;
  }
  return canModifySensitivity(role, PAGE, meta.sensitivity, map);
}

/** A section card is shown when at least one of its fields is viewable. */
export function contractTeacherSectionVisible(
  section: ContentResourceId,
  role: string | null | undefined,
  map: ContentAccessMap
): boolean {
  return CONTRACT_TEACHER_FIELD_META.some(
    (f) => f.section === section && canViewContractTeacherField(role, f.key, map)
  );
}

export function editableContractTeacherKeys(
  role: string | null | undefined,
  map: ContentAccessMap
): ContractTeacherFieldKey[] {
  return CONTRACT_TEACHER_FIELD_META.map((f) => f.key).filter((k) =>
    canModifyContractTeacherField(role, k, map)
  );
}

/** Strip fields the role cannot view before sending to the client. */
export function redactContractTeacher(
  teacher: ContractTeacher,
  role: string | null | undefined,
  map: ContentAccessMap
): ContractTeacher {
  const can = (k: ContractTeacherFieldKey) =>
    canViewContractTeacherField(role, k, map);
  const canHistory = can('start_period') || can('end_period');
  const canTests = can('test1') || can('test2');

  return {
    ...teacher,
    full_name: can('full_name') ? teacher.full_name : '—',
    degree_1: can('degree_1') ? teacher.degree_1 : undefined,
    degree_2: can('degree_2') ? teacher.degree_2 : undefined,
    school: can('school') ? teacher.school : '',
    status: can('status') ? teacher.status : '',
    resign_date: can('resign_date') ? teacher.resign_date : undefined,
    remark: can('remark') ? teacher.remark : undefined,
    periods:
      canHistory || canTests
        ? teacher.periods.map((p) => ({
            id: p.id,
            start_period: can('start_period') ? p.start_period : undefined,
            end_period: can('end_period') ? p.end_period : undefined,
            test1: can('test1') ? p.test1 : undefined,
            test2: can('test2') ? p.test2 : undefined,
          }))
        : [],
  };
}
