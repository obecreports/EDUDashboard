'use server';

import { revalidatePath } from 'next/cache';
import { canAccess } from '@/lib/auth/content-access';
import { isAdminRole, isFieldRole } from '@/lib/auth/scope';
import { getSessionProfile } from '@/lib/auth/session';
import { readContentAccessMapStored } from '@/lib/auth/user-store';
import { canModifyContractTeacherField } from '@/lib/contract-teachers/access';
import { isContractTeacherInEditDomain } from '@/lib/contract-teachers/domain';
import type { ContractTeacherFieldKey } from '@/lib/contract-teachers/field-meta';
import {
  fetchContractTeacherById,
  updateContractTeacherInDb,
  type ContractTeacherPeriodWrite,
} from '@/lib/supabase/contract-teachers';
import { fetchSchools } from '@/lib/supabase/schools';
import { normalizeRole } from '@/lib/types';

export type UpdateContractTeacherPayload = {
  scalars?: Partial<
    Record<
      'full_name' | 'degree_1' | 'degree_2' | 'status' | 'resign_date' | 'remark',
      unknown
    >
  >;
  /** Desired state of every period row the viewer can see (`new-…` ids insert). */
  periods?: Array<{
    id: string;
    start_period?: unknown;
    end_period?: unknown;
    test1?: unknown;
    test2?: unknown;
  }>;
  /** Existing period ids to remove */
  deleted_period_ids?: string[];
};

const SCALAR_KEYS = [
  'full_name',
  'degree_1',
  'degree_2',
  'status',
  'resign_date',
  'remark',
] as const;

function cleanNullableText(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Accepts YYYY-MM or YYYY-MM-DD, returns first-of-month YYYY-MM-01. */
function normalizeMonth(v: unknown): { ok: true; value: string | null } | { ok: false } {
  const t = cleanNullableText(v);
  if (t == null) return { ok: true, value: null };
  const m = t.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (!m) return { ok: false };
  const mm = Number(m[2]);
  if (mm < 1 || mm > 12) return { ok: false };
  return { ok: true, value: `${m[1]}-${m[2]}-01` };
}

function normalizeDate(v: unknown): { ok: true; value: string | null } | { ok: false } {
  const t = cleanNullableText(v);
  if (t == null) return { ok: true, value: null };
  const s = t.length === 7 ? `${t}-01` : t;
  return validDate(s) ? { ok: true, value: s } : { ok: false };
}

export async function updateContractTeacherAction(
  teacherId: string,
  payload: UpdateContractTeacherPayload
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isFieldRole(r) && !isAdminRole(r))) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบก่อนแก้ไขข้อมูล' };
  }

  const tid = String(teacherId || '').trim();
  if (!tid) return { ok: false, error: 'ไม่พบรหัสครูอัตราจ้าง' };

  const [acl, existing] = await Promise.all([
    readContentAccessMapStored(),
    fetchContractTeacherById(tid),
  ]);
  if (!existing) {
    return { ok: false, error: 'ไม่พบข้อมูลครูอัตราจ้างในฐานข้อมูล' };
  }
  if (!canAccess(r, 'contract_teachers', 'modify', acl)) {
    return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขข้อมูลครูอัตราจ้าง' };
  }

  const schools =
    isAdminRole(r) || r === 'super_overseer'
      ? []
      : await fetchSchools().catch(() => []);
  if (!isContractTeacherInEditDomain(profile, existing, schools)) {
    return { ok: false, error: 'ครูอัตราจ้างอยู่นอกขอบเขตพื้นที่ที่รับผิดชอบ' };
  }

  const can = (k: ContractTeacherFieldKey) =>
    canModifyContractTeacherField(r, k, acl);

  // ---- scalars ----
  const scalarPatch: Record<string, string | null> = {};
  const rawScalars = payload?.scalars ?? {};
  for (const key of SCALAR_KEYS) {
    if (!(key in rawScalars)) continue;
    if (!can(key)) continue;
    const raw = rawScalars[key];
    if (key === 'full_name') {
      const name = cleanNullableText(raw);
      if (!name) return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุล' };
      scalarPatch.full_name = name;
    } else if (key === 'resign_date') {
      const d = normalizeDate(raw);
      if (!d.ok) {
        return { ok: false, error: 'รูปแบบวันที่ลาออกต้องเป็น YYYY-MM-DD' };
      }
      scalarPatch.resign_date = d.value;
    } else {
      scalarPatch[key] = cleanNullableText(raw);
    }
  }

  // ---- periods ----
  const existingIds = new Set(existing.periods.map((p) => p.id));
  const canAddRemove = can('start_period');
  const periodWrites: ContractTeacherPeriodWrite[] = [];

  for (const input of payload?.periods ?? []) {
    const pid = String(input?.id ?? '').trim();
    if (!pid) continue;
    const isNew = !existingIds.has(pid);
    if (isNew && !canAddRemove) continue;

    const patch: ContractTeacherPeriodWrite['patch'] = {};

    if (can('start_period') && 'start_period' in input) {
      const d = normalizeDate(input.start_period);
      if (!d.ok) return { ok: false, error: 'รูปแบบวันเริ่มสัญญาไม่ถูกต้อง' };
      patch.start_period = d.value;
    }
    if (can('end_period') && 'end_period' in input) {
      const d = normalizeDate(input.end_period);
      if (!d.ok) return { ok: false, error: 'รูปแบบวันสิ้นสุดสัญญาไม่ถูกต้อง' };
      patch.end_period = d.value;
    }
    if (can('test1') && 'test1' in input) {
      const d = normalizeMonth(input.test1);
      if (!d.ok) return { ok: false, error: 'การทดสอบครั้งที่ 1 ต้องเป็นเดือน/ปี' };
      patch.test1 = d.value;
    }
    if (can('test2') && 'test2' in input) {
      const d = normalizeMonth(input.test2);
      if (!d.ok) return { ok: false, error: 'การทดสอบครั้งที่ 2 ต้องเป็นเดือน/ปี' };
      patch.test2 = d.value;
    }

    if (
      patch.start_period &&
      patch.end_period &&
      patch.end_period < patch.start_period
    ) {
      return { ok: false, error: 'วันสิ้นสุดสัญญาต้องไม่ก่อนวันเริ่มสัญญา' };
    }
    // A new row may leave start/end blank, but needs at least one value.
    if (
      isNew &&
      !patch.start_period &&
      !patch.end_period &&
      !patch.test1 &&
      !patch.test2
    ) {
      return {
        ok: false,
        error: 'กรุณาระบุวันเริ่ม/สิ้นสุดสัญญา หรือเดือน/ปีการทดสอบอย่างน้อย 1 ค่า',
      };
    }

    periodWrites.push({ id: pid, patch });
  }

  const deleteIds = canAddRemove
    ? (payload?.deleted_period_ids ?? []).filter((id) => existingIds.has(String(id)))
    : [];

  const saved = await updateContractTeacherInDb(
    tid,
    scalarPatch,
    periodWrites,
    deleteIds.map(String)
  );
  if (!saved.ok) return saved;

  revalidatePath('/contract-teachers');
  revalidatePath(`/contract-teachers/${tid}`);
  if (existing.school_id) revalidatePath(`/schools/${existing.school_id}`);

  return { ok: true };
}
