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
];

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
