'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { canAccess, mergeContentAccess } from '@/lib/auth/content-access';
import { getSessionProfile } from '@/lib/auth/session';
import { isAdminRole, isFieldRole, isSchoolActionable } from '@/lib/auth/scope';
import { readContentAccessMapStored } from '@/lib/auth/user-store';
import { normalizeRole } from '@/lib/types';
import { normalizeSchoolSwot } from '@/lib/swot/schema';
import { fetchSchoolById } from '@/lib/supabase/schools';
import { upsertSchoolSwot } from '@/lib/supabase/school-swot';
import {
  parseSchoolAdminForm,
  updateSchoolBasicAdmin,
  updateSchoolCoverUrl,
} from '@/lib/supabase/school-admin';

async function requireSchoolEditAccess(schoolId: string) {
  const sid = schoolId.trim();
  if (!sid) {
    return { ok: false as const, error: 'ไม่พบรหัสโรงเรียน' };
  }

  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isAdminRole(r) && !isFieldRole(r))) {
    return { ok: false as const, error: 'กรุณาเข้าสู่ระบบก่อนแก้ไขข้อมูลโรงเรียน' };
  }

  const acl = mergeContentAccess(
    await readContentAccessMapStored().catch(() => null)
  );
  if (!canAccess(r, 'school_detail', 'modify', acl)) {
    return { ok: false as const, error: 'ไม่มีสิทธิ์แก้ไขข้อมูลโรงเรียน' };
  }

  if (!isAdminRole(r)) {
    const school = await fetchSchoolById(sid);
    if (!school) {
      return { ok: false as const, error: 'ไม่พบโรงเรียนในระบบ' };
    }
    if (!isSchoolActionable(profile, school)) {
      return { ok: false as const, error: 'ไม่มีสิทธิ์แก้ไขโรงเรียนนอกขอบเขตความรับผิดชอบ' };
    }
  }

  return { ok: true as const, profile, schoolId: sid };
}

function revalidateSchoolPages(schoolId: string) {
  revalidateTag('schools');
  revalidateTag(`school-${schoolId}`);
  revalidatePath('/admin/schools');
  revalidatePath(`/admin/schools/${schoolId}`);
  revalidatePath('/schools');
  revalidatePath(`/schools/${schoolId}`);
  revalidatePath(`/schools/${schoolId}/edit`);
  revalidatePath('/schools/public');
  revalidatePath('/thailand-map');
}

/** Save cover URL immediately after Storage upload (does not wait for full form save). */
export async function saveSchoolCoverAction(formData: FormData): Promise<
  { ok: true; url: string | null } | { ok: false; error: string }
> {
  const schoolId = String(formData.get('school_id') || '').trim();
  const gate = await requireSchoolEditAccess(schoolId);
  if (!gate.ok) return gate;

  const raw = String(formData.get('cover_image_url') || '').trim();
  const url = raw || null;
  const res = await updateSchoolCoverUrl(gate.schoolId, url);
  if (!res.ok) return res;

  revalidateSchoolPages(gate.schoolId);
  return { ok: true, url: res.url };
}

export async function updateSchoolDetailAction(formData: FormData): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const schoolId = String(formData.get('school_id') || '').trim();
  const gate = await requireSchoolEditAccess(schoolId);
  if (!gate.ok) return gate;

  const patch = parseSchoolAdminForm(formData);
  const basic = await updateSchoolBasicAdmin(gate.schoolId, patch);
  if (!basic.ok) return basic;

  let swotRaw: unknown = {};
  try {
    swotRaw = JSON.parse(String(formData.get('swot_json') || '{}'));
  } catch {
    swotRaw = {};
  }
  const swot = normalizeSchoolSwot(swotRaw);
  const swotRes = await upsertSchoolSwot({
    schoolId: gate.schoolId,
    swot,
    updatedBy: gate.profile.id,
  });
  if (!swotRes.ok) {
    return { ok: false, error: `บันทึกข้อมูลหลักแล้ว แต่ SWOT ไม่สำเร็จ: ${swotRes.error}` };
  }

  revalidateSchoolPages(gate.schoolId);
  return { ok: true };
}
