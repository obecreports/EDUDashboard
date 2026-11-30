/**
 * Status values that mean the teacher is still working.
 * Adjust this list to match the real `Status` values in the database.
 */
export const CONTRACT_TEACHER_ACTIVE_STATUSES: readonly string[] = [
  'ปฏิบัติงาน',
  'ยังปฏิบัติงาน',
  'ปฏิบัติงานอยู่',
  'ทำงานอยู่',
  'active',
  'working',
  'ยังคงปฏิบัติงาน',
];

/** Thai display label for the active meaning */
export const CONTRACT_TEACHER_STATUS_LABEL_ACTIVE = 'ยังคงปฏิบัติงาน';
/** Thai display label for the inactive meaning */
export const CONTRACT_TEACHER_STATUS_LABEL_INACTIVE = 'พ้นสภาพ';

/**
 * Thai label shown for a teacher's status (display only; the stored value is unchanged).
 * - resign date present, or status "Inactive" → พ้นสภาพ
 * - an active status value (list above, or "Active") → ยังคงปฏิบัติงาน
 * - any other stored value is shown as-is; empty → ''
 */
export function contractTeacherStatusLabel(
  status: string | null | undefined,
  resignDate?: string | null
): string {
  if (String(resignDate ?? '').trim()) return CONTRACT_TEACHER_STATUS_LABEL_INACTIVE;
  const s = norm(status);
  if (!s) return '';
  if (s === 'inactive' || s === norm(CONTRACT_TEACHER_STATUS_LABEL_INACTIVE)) {
    return CONTRACT_TEACHER_STATUS_LABEL_INACTIVE;
  }
  if (CONTRACT_TEACHER_ACTIVE_STATUSES.some((a) => norm(a) === s)) {
    return CONTRACT_TEACHER_STATUS_LABEL_ACTIVE;
  }
  return String(status).trim();
}

function norm(s: string | null | undefined): string {
  return String(s ?? '')
    .trim()
    .toLowerCase();
}

/**
 * Inactive = a resign date exists, or a non-empty status that is not an active value.
 * Empty status with no resign date is treated as active.
 */
export function isContractTeacherInactive(
  status: string | null | undefined,
  resignDate?: string | null
): boolean {
  if (String(resignDate ?? '').trim()) return true;
  const s = norm(status);
  if (!s) return false;
  return !CONTRACT_TEACHER_ACTIVE_STATUSES.some((a) => norm(a) === s);
}
