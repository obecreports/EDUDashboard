'use server';

import { revalidatePath } from 'next/cache';
import { canAccess } from '@/lib/auth/content-access';
import { isAdminRole, isFieldRole } from '@/lib/auth/scope';
import { getSessionProfile } from '@/lib/auth/session';
import { readContentAccessMapStored } from '@/lib/auth/user-store';
import type { ScholarshipStudentStatus } from '@/lib/mock/scholarship-students';
import { canModifyScholarshipField } from '@/lib/scholarship/access';
import { isScholarshipStudentInEditDomain } from '@/lib/scholarship/domain';
import type { ScholarshipFieldKey } from '@/lib/scholarship/field-meta';
import {
  fetchScholarshipStudentById,
  updateScholarshipStudentInDb,
  type ScholarshipFamilyPatchRow,
} from '@/lib/supabase/scholarship-students';
import { fetchSchools } from '@/lib/supabase/schools';
import { normalizeRole } from '@/lib/types';

const VALID_STATUSES = new Set<ScholarshipStudentStatus>([
  'กำลังศึกษา',
  'สำเร็จการศึกษา',
  'พักการเรียน',
  'พ้นสภาพ',
]);

const NUMERIC_SCALAR_KEYS = new Set<ScholarshipFieldKey>([
  'annual_family_income',
  'average_gpa',
  'remaining_budget',
  'disbursed',
  'tuition_fee_disbursed',
  'individual_disbursement',
  'total_scholarship',
]);

const SCALAR_DB_KEYS: ScholarshipFieldKey[] = [
  'photo_url',
  'full_name',
  'student_code',
  'grade_level',
  'generation',
  'school_name',
  'status',
  'terminated_remark_1',
  'terminated_remark_2',
  'overseer_level',
  'gender',
  'career_goal',
  'birthday',
  'tribe',
  'address',
  'travel_method',
  'personal_id',
  'can_contact_supervisor',
  'phone',
  'email',
  'facebook',
  'line_id',
  'advisor_name',
  'advisor_phone',
  'supervisor_name',
  'supervisor_phone',
  'educational_risk',
  'behavioral_risk',
  'risk_information',
  'extra_work',
  'extra_work_frequency',
  'problems_obstacles',
  'annual_family_income',
  'family_work_assistance',
  'welfare',
  'contactable_guardian',
  'friend_name_1',
  'friend_name_2',
  'health_status',
  'health_details',
  'other_benefits',
  'benefit_period',
  'average_gpa',
  'job_history',
  'remaining_budget',
  'disbursed',
  'tuition_fee_disbursed',
  'individual_disbursement',
  'total_scholarship',
  'origin_school',
  'scholarship_origin',
];

const FAMILY_FIELD_TO_COL: {
  key: ScholarshipFieldKey;
  col: string;
  kind: 'text' | 'int' | 'numeric';
  nonNullFallback?: string;
}[] = [
  { key: 'fm_relationship', col: 'relationship', kind: 'text', nonNullFallback: 'ผู้ปกครอง' },
  { key: 'fm_full_name', col: 'full_name', kind: 'text', nonNullFallback: '—' },
  { key: 'fm_age', col: 'age', kind: 'int' },
  { key: 'fm_race', col: 'race', kind: 'text' },
  { key: 'fm_nationality', col: 'nationality', kind: 'text' },
  { key: 'fm_tribe', col: 'tribe', kind: 'text' },
  { key: 'fm_highest_education', col: 'highest_education', kind: 'text' },
  { key: 'fm_occupation', col: 'occupation', kind: 'text' },
  { key: 'fm_monthly_income', col: 'monthly_income', kind: 'numeric' },
  { key: 'fm_current_address', col: 'current_address', kind: 'text' },
  { key: 'fm_national_id', col: 'national_id', kind: 'text' },
  { key: 'fm_phone', col: 'phone', kind: 'text' },
];

export type UpdateScholarshipPayload = {
  name_prefix?: string | null;
  scalars?: Partial<Record<ScholarshipFieldKey, unknown>>;
  family_members?: Array<{
    id: string;
    fields: Partial<Record<ScholarshipFieldKey, unknown>>;
  }>;
};

function cleanNullableText(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function parseNullableNumber(v: unknown): { ok: true; value: number | null } | { ok: false } {
  if (v == null || v === '') return { ok: true, value: null };
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) return { ok: false };
  return { ok: true, value: n };
}

export async function updateScholarshipStudentAction(
  studentId: string,
  payload: UpdateScholarshipPayload
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isFieldRole(r) && !isAdminRole(r))) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบก่อนแก้ไขข้อมูล' };
  }

  const sid = String(studentId || '').trim();
  if (!sid) return { ok: false, error: 'ไม่พบรหัสนักเรียนทุน' };

  const [acl, existing] = await Promise.all([
    readContentAccessMapStored(),
    fetchScholarshipStudentById(sid),
  ]);
  if (!existing) {
    return { ok: false, error: 'ไม่พบข้อมูลนักเรียนทุนในฐานข้อมูล' };
  }

  if (!canAccess(r, 'scholarship_students', 'modify', acl)) {
    return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขข้อมูลนักเรียนทุน' };
  }

  const schools =
    isAdminRole(r) || r === 'super_overseer'
      ? []
      : await fetchSchools().catch(() => []);
  if (!isScholarshipStudentInEditDomain(profile, existing, schools)) {
    return { ok: false, error: 'นักเรียนทุนอยู่นอกขอบเขตพื้นที่ที่รับผิดชอบ' };
  }

  const scalarPatch: Record<string, string | number | boolean | null> = {};
  const rawScalars = payload?.scalars ?? {};

  if (
    payload?.name_prefix !== undefined &&
    canModifyScholarshipField(r, 'full_name', acl)
  ) {
    scalarPatch.name_prefix = cleanNullableText(payload.name_prefix);
  }

  for (const key of SCALAR_DB_KEYS) {
    if (!(key in rawScalars)) continue;
    if (!canModifyScholarshipField(r, key, acl)) continue;

    const rawVal = rawScalars[key];

    if (key === 'can_contact_supervisor') {
      scalarPatch[key] =
        typeof rawVal === 'boolean' ? rawVal : String(rawVal) === 'true';
      continue;
    }

    if (NUMERIC_SCALAR_KEYS.has(key)) {
      const parsed = parseNullableNumber(rawVal);
      if (!parsed.ok) {
        return { ok: false, error: `ค่าตัวเลขไม่ถูกต้อง (${key})` };
      }
      if (
        key === 'average_gpa' &&
        parsed.value != null &&
        (parsed.value < 0 || parsed.value > 4)
      ) {
        return { ok: false, error: 'เกรดเฉลี่ยต้องอยู่ระหว่าง 0.00 ถึง 4.00' };
      }
      scalarPatch[key] = parsed.value;
      continue;
    }

    if (key === 'status') {
      const s = String(rawVal ?? '').trim() as ScholarshipStudentStatus;
      if (!VALID_STATUSES.has(s)) {
        return { ok: false, error: 'สถานะนักเรียนทุนไม่ถูกต้อง' };
      }
      scalarPatch.status = s;
      continue;
    }

    if (key === 'gender') {
      const g = cleanNullableText(rawVal);
      if (g != null && g !== 'ชาย' && g !== 'หญิง') {
        return { ok: false, error: 'เพศต้องเป็น ชาย หรือ หญิง' };
      }
      scalarPatch.gender = g;
      continue;
    }

    if (key === 'birthday') {
      const b = cleanNullableText(rawVal);
      if (b != null && !/^\d{4}-\d{2}-\d{2}$/.test(b)) {
        return { ok: false, error: 'รูปแบบวันเกิดต้องเป็น YYYY-MM-DD' };
      }
      scalarPatch.birthday = b;
      continue;
    }

    if (key === 'full_name') {
      const name = cleanNullableText(rawVal);
      if (!name) return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุลนักเรียนทุน' };
      scalarPatch.full_name = name;
      continue;
    }

    if (key === 'student_code') {
      const code = cleanNullableText(rawVal);
      if (!code) return { ok: false, error: 'กรุณาระบุรหัสนักเรียน' };
      scalarPatch.student_code = code;
      continue;
    }

    scalarPatch[key] = cleanNullableText(rawVal);
  }

  const familyUpdates: ScholarshipFamilyPatchRow[] = [];
  for (const memberInput of payload?.family_members ?? []) {
    const mid = String(memberInput?.id || '').trim();
    if (!mid || !memberInput?.fields) continue;
    const rowPatch: Record<string, string | number | null> = {};

    for (const def of FAMILY_FIELD_TO_COL) {
      if (!(def.key in memberInput.fields)) continue;
      if (!canModifyScholarshipField(r, def.key, acl)) continue;
      const v = memberInput.fields[def.key];

      if (def.kind === 'int') {
        const parsed = parseNullableNumber(v);
        if (!parsed.ok) {
          return { ok: false, error: 'อายุสมาชิกครอบครัวต้องเป็นตัวเลข' };
        }
        rowPatch[def.col] = parsed.value == null ? null : Math.round(parsed.value);
      } else if (def.kind === 'numeric') {
        const parsed = parseNullableNumber(v);
        if (!parsed.ok) {
          return { ok: false, error: 'รายได้ต่อเดือนของสมาชิกครอบครัวต้องเป็นตัวเลข' };
        }
        rowPatch[def.col] = parsed.value;
      } else {
        const cleaned = cleanNullableText(v);
        rowPatch[def.col] = cleaned ?? def.nonNullFallback ?? null;
      }
    }

    if (Object.keys(rowPatch).length > 0) {
      familyUpdates.push({ id: mid, patch: rowPatch });
    }
  }

  const saved = await updateScholarshipStudentInDb(sid, scalarPatch, familyUpdates);
  if (!saved.ok) return saved;

  revalidatePath('/scholarship-students');
  revalidatePath(`/scholarship-students/${sid}`);
  if (existing.school_id) {
    revalidatePath(`/schools/${existing.school_id}`);
  }
  revalidatePath('/home');

  return { ok: true };
}
