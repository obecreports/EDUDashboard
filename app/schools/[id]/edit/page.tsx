import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { canAccess, mergeContentAccess } from '@/lib/auth/content-access';
import { getSessionProfile } from '@/lib/auth/session';
import { isAdminRole, isFieldRole, isSchoolActionable } from '@/lib/auth/scope';
import { readContentAccessMapStored } from '@/lib/auth/user-store';
import { directorDisplayLabel, normalizeRole } from '@/lib/types';
import { fetchGovDomains, fetchSchoolById } from '@/lib/supabase/schools';
import { fetchSchoolSwot } from '@/lib/supabase/school-swot';
import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { AdminSchoolEditClient } from '@/components/admin/AdminSchoolEditClient';

export const dynamic = 'force-dynamic';

async function Body({ id }: { id: string }) {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isAdminRole(r) && !isFieldRole(r))) {
    redirect(`/login?next=/schools/${encodeURIComponent(id)}/edit`);
  }

  const [school, swot, govRows, aclRaw] = await Promise.all([
    fetchSchoolById(id),
    fetchSchoolSwot(id),
    fetchGovDomains().catch(() => []),
    readContentAccessMapStored().catch(() => null),
  ]);

  if (!school) notFound();

  const acl = mergeContentAccess(aclRaw);
  const canModifyAcl = canAccess(r, 'school_detail', 'modify', acl);
  const inScope = isAdminRole(r) || isSchoolActionable(profile, school);
  if (!canModifyAcl || !inScope) {
    redirect(`/schools/${encodeURIComponent(String(school.school_id))}`);
  }

  const areas = govRows
    .filter((g) => g.area_id != null)
    .map((g) => ({
      id: String(g.area_id),
      name: String(g.area_name || g.area_id),
    }));

  const coord = (v: unknown) => (v == null || v === '' ? '' : String(v));
  const schoolId = String(school.school_id);

  return (
    <div className="page-shell py-5" style={{ maxWidth: 880 }}>
      <AdminSchoolEditClient
        areas={areas}
        backHref={`/schools/${encodeURIComponent(schoolId)}`}
        backLabel="← กลับหน้ารายละเอียดโรงเรียน"
        subtitleLabel={`รหัส ${schoolId} · แก้ไขข้อมูลหลักและ SWOT`}
        showDirectorAssignLink={isAdminRole(r)}
        initial={{
          school_id: schoolId,
          school_name: school.school_name_th || '',
          director_id: school.director_id ?? null,
          director_label: directorDisplayLabel(school),
          director_name: school.director_name || '',
          phone_number: school.phone || '',
          moo: school.moo != null ? String(school.moo) : '',
          village_name: school.village_name || '',
          subdistrict_name: school.subdistrict || '',
          district_name: school.district || '',
          province_name: school.province || '',
          zip_code: school.zipcode != null ? String(school.zipcode) : '',
          lat: coord(school.latitude),
          long: coord(school.longitude),
          area_id: school.area_id != null ? String(school.area_id) : '',
          cover_image_url: school.coverImageUrl?.trim() || '',
          swot,
        }}
      />
    </div>
  );
}

export default async function SchoolEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageSkeleton rows={10} />}>
      <Body id={id} />
    </Suspense>
  );
}
