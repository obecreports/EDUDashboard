import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/auth/session';
import { isFieldRole, isAdminRole } from '@/lib/auth/scope';
import { normalizeRole, PAGE_BANNERS } from '@/lib/types';
import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { PageBanner } from '@/components/layout/PageBanner';
import { ContractTeacherDetailClient } from '@/components/contract-teachers/ContractTeacherDetailClient';
import { readContentAccessMapStored } from '@/lib/auth/user-store';
import { canAccess } from '@/lib/auth/content-access';
import {
  canViewContractTeacherField,
  editableContractTeacherKeys,
  redactContractTeacher,
} from '@/lib/contract-teachers/access';
import { CONTRACT_TEACHER_FIELD_META } from '@/lib/contract-teachers/field-meta';
import { isContractTeacherInEditDomain } from '@/lib/contract-teachers/domain';
import { fetchContractTeacherById } from '@/lib/supabase/contract-teachers';
import { fetchSchools } from '@/lib/supabase/schools';

export const dynamic = 'force-dynamic';

async function Body({ id }: { id: string }) {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || (!isFieldRole(r) && !isAdminRole(r))) {
    redirect(`/login?next=/contract-teachers/${id}`);
  }

  const acl = await readContentAccessMapStored();
  if (!canAccess(r, 'contract_teachers', 'view', acl)) {
    redirect('/dashboard');
  }

  const raw = await fetchContractTeacherById(id);
  if (!raw) notFound();

  const aclCanEdit = canAccess(r, 'contract_teachers', 'modify', acl);
  const schools =
    isAdminRole(r) || r === 'super_overseer'
      ? []
      : await fetchSchools().catch(() => []);

  const inEditDomain = aclCanEdit
    ? isContractTeacherInEditDomain(profile, raw, schools)
    : false;
  const editableKeys = inEditDomain ? editableContractTeacherKeys(r, acl) : [];
  const canEdit = aclCanEdit && inEditDomain && editableKeys.length > 0;

  const teacher = redactContractTeacher(raw, r, acl);
  const visibleKeys = CONTRACT_TEACHER_FIELD_META.map((f) => f.key).filter((k) =>
    canViewContractTeacherField(r, k, acl)
  );

  return (
    <>
      <PageBanner
        src={PAGE_BANNERS.schools}
        title={teacher.full_name}
        subtitle="รายละเอียดครูอัตรจ้าง"
      />
      <div className="page-shell py-6" style={{ maxWidth: 880 }}>
        <ContractTeacherDetailClient
          teacher={teacher}
          visibleKeys={visibleKeys}
          editableKeys={editableKeys}
          canEdit={canEdit}
        />
      </div>
    </>
  );
}

export default async function ContractTeacherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageSkeleton rows={8} />}>
      <Body id={id} />
    </Suspense>
  );
}
