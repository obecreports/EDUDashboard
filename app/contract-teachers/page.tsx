import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/auth/session';
import { isFieldRole, isAdminRole } from '@/lib/auth/scope';
import { normalizeRole, PAGE_BANNERS } from '@/lib/types';
import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { PageBanner } from '@/components/layout/PageBanner';
import { ContractTeachersClient } from '@/components/contract-teachers/ContractTeachersClient';
import { readContentAccessMapStored, readStoredUsers } from '@/lib/auth/user-store';
import { canAccess } from '@/lib/auth/content-access';
import { redactContractTeacher } from '@/lib/contract-teachers/access';
import { fetchContractTeachers } from '@/lib/supabase/contract-teachers';
import { fetchSchools } from '@/lib/supabase/schools';
import { filterSchoolsInDomain } from '@/lib/volunteers/directory';

export const dynamic = 'force-dynamic';

async function Body() {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isFieldRole(r) && !isAdminRole(r))) {
    redirect('/login?next=/contract-teachers');
  }

  const acl = await readContentAccessMapStored();
  if (!canAccess(r, 'contract_teachers', 'view', acl)) {
    redirect('/dashboard');
  }

  let teachers = await fetchContractTeachers();

  if (isFieldRole(r) && !isAdminRole(r) && r !== 'super_overseer') {
    const [schools, users] = await Promise.all([
      fetchSchools().catch(() => []),
      readStoredUsers().catch(() => []),
    ]);
    const scopedIds = new Set(
      filterSchoolsInDomain(schools, profile, users).map((s) => String(s.school_id))
    );
    teachers = teachers.filter(
      (t) => Boolean(t.school_id) && scopedIds.has(t.school_id)
    );
  }

  teachers = teachers.map((t) => redactContractTeacher(t, r, acl));

  return (
    <>
      <PageBanner
        src={PAGE_BANNERS.schools}
        title="ครูอัตรจ้าง"
        subtitle="รายชื่อครูอัตรจ้างในโครงการ"
      />
      <div className="page-shell py-6">
        <ContractTeachersClient teachers={teachers} />
      </div>
    </>
  );
}

export default function ContractTeachersPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={8} />}>
      <Body />
    </Suspense>
  );
}
