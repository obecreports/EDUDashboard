import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/auth/session';
import { isDbOnlyMode } from '@/lib/auth/db-mode';
import type { CalendarActivity } from '@/lib/auth/mock-users';
import {
  readCalendarEvents,
  readContentAccessMapStored,
  readStoredUsers,
} from '@/lib/auth/user-store';
import { fetchSiteVisitsForSchool } from '@/lib/supabase/site-visits';
import {
  normalizeActivity,
  normalizeStatus,
  statusToLegacy,
} from '@/lib/visits/labels';
import {
  listCalendarEventsForStaffIds,
  listMyCalendarEvents,
} from '@/app/actions/visits';
import {
  calendarPeers,
  eventVisibleToSchoolRole,
  isFieldRole,
  schoolsInScope,
  toScopeDirectory,
} from '@/lib/auth/scope';
import {
  parseT2ViewType1Cookie,
  T2_VIEW_TYPE1S_COOKIE,
} from '@/lib/auth/province-radar';
import {
  formatPersonLabel,
  isOverseerType2,
  isSchoolAdminRole,
  normalizeRole,
  PAGE_BANNERS,
  roleDisplayLabel,
} from '@/lib/types';
import { fetchSchools } from '@/lib/supabase/schools';
import { StaffVisitHubClient } from '@/components/staff/StaffVisitHubClient';
import { PageBanner } from '@/components/layout/PageBanner';
import {
  canAccessSection,
  mergeContentAccess,
} from '@/lib/auth/content-access';

export const dynamic = 'force-dynamic';

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; view?: string; person?: string }>;
}) {
  const { profile, isAuthenticated, role } = await getSessionProfile();
  const r = normalizeRole(role);
  if (!isAuthenticated || !profile || !(isFieldRole(r) || r === 'super_admin')) {
    redirect('/login?next=/calendar');
  }
  const acl = mergeContentAccess(
    await readContentAccessMapStored().catch(() => null)
  );
  if (!canAccessSection(r, 'calendar', 'calendar_view', 'view', acl)) {
    redirect('/dashboard');
  }

  const sp = await searchParams;
  const initialView = sp.view === 'list' ? 'list' : 'month';
  const initialPersonIds = (sp.person ?? '')
    .split(/[,+]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const [myEvents, schools, users] = await Promise.all([
    listMyCalendarEvents().catch(() => []),
    fetchSchools().catch(() => []),
    readStoredUsers(),
  ]);

  const peerDirectory = users.map((u) => ({
    id: u.id,
    role: u.role,
    overseer_tier: u.overseer_tier ?? null,
    assigned_provinces: u.assigned_provinces,
    assigned_districts: u.assigned_districts,
    reports_to: u.reports_to,
  }));
  const peerIds = new Set(calendarPeers(profile, peerDirectory, schools));

  const peerEvents = await listCalendarEventsForStaffIds([...peerIds]).catch(() => []);

  const byId = new Map<string, (typeof myEvents)[number]>();
  for (const e of [...(peerEvents ?? []), ...(myEvents ?? [])]) {
    const isMine =
      e.staff_id === profile.id ||
      (e.participant_ids ?? []).includes(profile.id);
    const isPeer =
      peerIds.has(e.staff_id) ||
      (e.participant_ids ?? []).some((id) => peerIds.has(id));
    if (isMine || isPeer) byId.set(e.id, e);
  }
  let visibleEvents = [...byId.values()];
  const directory = toScopeDirectory(users);
  const schoolRole = isSchoolAdminRole(r);
  const jar = await cookies();
  const isT2 = isOverseerType2(r, profile.overseer_tier);
  const readableOpts = isT2
    ? {
        selectedType1Ids: parseT2ViewType1Cookie(
          jar.get(T2_VIEW_TYPE1S_COOKIE)?.value
        ),
      }
    : {};
  const scoped = schoolsInScope(profile, schools, directory, readableOpts);

  // School admin / director: own events + visits to their own school(s) only
  if (schoolRole) {
    const ownSchoolIds = scoped.map((s) => String(s.school_id));
    const [schoolVisits, cookieEvents] = await Promise.all([
      Promise.all(
        ownSchoolIds.slice(0, 20).map((id) =>
          fetchSiteVisitsForSchool(id).catch(() => [])
        )
      ),
      isDbOnlyMode() ? Promise.resolve([]) : readCalendarEvents().catch(() => []),
    ]);
    const merged = new Map<string, (typeof myEvents)[number]>();
    for (const e of [
      ...(cookieEvents ?? []).map((e) => ({
        ...e,
        activity: normalizeActivity(String(e.activity)) as CalendarActivity,
        status_th: e.status_th ?? normalizeStatus(e.status),
        status: statusToLegacy(e.status_th ?? normalizeStatus(e.status)),
      })),
      ...schoolVisits.flat(),
      ...(myEvents ?? []),
    ]) {
      if (eventVisibleToSchoolRole(e, profile.id, ownSchoolIds)) merged.set(e.id, e);
    }
    visibleEvents = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  const visiblePeopleIds = new Set<string>([profile.id]);
  if (schoolRole) {
    for (const e of visibleEvents) {
      visiblePeopleIds.add(e.staff_id);
      for (const pid of e.participant_ids ?? []) visiblePeopleIds.add(pid);
    }
  }
  const peerUsers = users
    .filter((u) =>
      schoolRole ? visiblePeopleIds.has(u.id) : peerIds.has(u.id) || u.id === profile.id
    )
    .map((u) => ({
      id: u.id,
      full_name:
        formatPersonLabel(u.role, u.name_prefix, u.full_name) ||
        u.full_name ||
        u.email ||
        u.id,
      role: normalizeRole(u.role),
      role_label: roleDisplayLabel(u.role, u.overseer_tier),
    }));

  const schoolOpts = scoped.slice(0, 400).map((s) => ({
    id: String(s.school_id),
    name: s.school_name_th,
    area_id: String(s.area_id || ''),
    area_name: s.area_name || '',
    province: s.province || '',
    district: s.district || '',
    overallScore: s.overallScore,
    students: s.studentSummary?.totalStudents,
    teachers: s.personnelSummary?.totalPersonnel,
    size: String(s.school_size || ''),
    phone: s.phone || '',
    director: s.director_name || '',
  }));

  return (
    <div>
      <PageBanner
        src={PAGE_BANNERS.calendar}
        title="ปฏิทินกิจกรรม / นัดหมายลงพื้นที่"
        subtitle="ติดตามและสนับสนุนการพัฒนาโรงเรียนในโครงการกองทุนการศึกษา"
        quote="“ลงพื้นที่ เรียนรู้ รับฟัง ร่วมพัฒนา เพื่อเด็กไทยทุกคน”"
      />
      <StaffVisitHubClient
        events={visibleEvents}
        schools={schoolOpts}
        managedCount={scoped.length}
        currentUserId={profile.id}
        people={peerUsers}
        restrictedScope={schoolRole}
        canCancelAllSchedules={r === 'super_admin'}
        focusDate={sp.date ?? ''}
        initialView={initialView}
        initialPersonIds={initialPersonIds}
        canCreateSchedule={
          r === 'super_admin'
            ? false
            : canAccessSection(
                r,
                'calendar',
                'calendar_create',
                'modify',
                acl
              )
        }
        canCreateReport={
          r === 'super_admin'
            ? false
            : canAccessSection(
                r,
                'reports',
                'reports_create',
                'modify',
                acl
              )
        }
      />
    </div>
  );
}
