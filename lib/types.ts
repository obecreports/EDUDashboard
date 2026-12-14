export type UserRole =
  | 'guest'
  | 'staff'
  | 'overseer'
  /** อาสาสมัครส่วนกลาง — province scope; same field perspective as overseer */
  | 'volunteer_center'
  /** อาสาสมัครประจำพื้นที่ — province scope (default migration from legacy volunteer) */
  | 'volunteer_border'
  /** อาสาสมัครเฉพาะกิจ — province scope; full ACL on scholarship students */
  | 'special_volunteer'
  /**
   * องคมนตรี (อิสระ) — province scope; display as องคมนตรี;
   * hidden from SO/OS activity dashboard; still on admin org-map.
   */
  | 'covert_overseer'
  /**
   * ผู้ดูแลโรงเรียน — school-scoped login (10-digit school_id).
   * Separate from SchoolDirector person master and from reserved `director` role.
   */
  | 'school_admin'
  /**
   * Reserved for a future director meaning (not school login).
   * Legacy school logins migrate to `school_admin`.
   */
  | 'director'
  | 'super_overseer'
  | 'admin'
  | 'super_admin';

/** @deprecated use guest — kept for old cookie sessions; `volunteer` → volunteer_border */
export type LegacyUserRole = UserRole | 'global' | 'volunteer';

export type SchoolSize = 'เล็ก' | 'กลาง' | 'ใหญ่' | 'ใหญ่พิเศษ';

export interface PillarScores {
  learner: number;
  participation: number;
  teacherAdmin: number;
  curriculum: number;
  infrastructure: number;
}

/** 3-pillar scores 0–100 from school_pillar_scores */
export interface ThreePillarScores {
  qualitySchool: number;
  qualityGraduation: number;
  disciplineMorality: number;
  overall: number;
}

/** Dashboard compare chart row (client-safe) */
export type SchoolCompareYearScores = {
  three: ThreePillarScores;
  sms: PillarScores;
  overall: number;
};

/** @deprecated use SchoolCompareYearScores */
export type SchoolComparePrevScores = SchoolCompareYearScores;

/** Year → school_id → scores */
export type CompareScoresByYear = Record<
  string,
  Record<string, SchoolCompareYearScores>
>;

/** School director (ผู้อำนวยการ) master row */
export type DirectorGender = 'male' | 'female' | 'other';

export interface SchoolDirector {
  director_id: string;
  name_prefix?: string | null;
  full_name: string;
  position_name?: string | null;
  gender?: DirectorGender | null;
  picture_url?: string | null;
  /** Contact telephone (migration 038) */
  phone?: string | null;
  /** Free-text note (migration 040) */
  remark?: string | null;
}

/** School building inventory row (migration 038; number int in 039) */
export interface SchoolBuilding {
  id: string;
  school_id: string;
  /** Integer in DB; filenames use 3-digit pad (1 → 001) */
  building_number: number;
  categorize: string;
  building_type?: string | null;
  room_plan?: number | null;
  room_build?: number | null;
  room_special?: number | null;
  room_expand?: number | null;
  build_year?: string | null;
  building_lifetime?: string | null;
  budget_cost?: number | null;
  budget_origin?: string | null;
  building_quality?: string | null;
  building_status?: string | null;
}

export type SchoolBuildingPhoto = {
  side: string;
  url: string;
};

export type SchoolBuildingCard = SchoolBuilding & {
  heroUrl: string | null;
  additionalPhotos: SchoolBuildingPhoto[];
};

/** Shown when School_Basic.director_id is null */
export const DIRECTOR_TBA_LABEL = 'TBA';

/** Assignment history row (safe for client imports — no server deps) */
export type DirectorHistoryEntry = {
  id: string;
  director_id: string;
  school_id: number;
  school_name: string;
  started_at: string;
  ended_at: string | null;
  active: boolean;
};

export interface SchoolFull {
  school_id: string | number;
  school_name_th: string;
  subdistrict?: string;
  district?: string;
  province?: string;
  moo?: string | number;
  village_name?: string;
  area_id?: string;
  area_name?: string;
  zone?: string;
  zipcode?: string | number;
  phone?: string;
  school_size?: SchoolSize | string;
  area_special?: string | null;
  latitude?: number | string;
  longitude?: number | string;
  /** Active director FK; null/undefined = TBA */
  director_id?: string | null;
  /** Joined director profile when director_id is set */
  director?: SchoolDirector | null;
  /** Denormalized / legacy text name */
  director_name?: string;
  scores?: Record<string, number | string>;
  pillarScores?: PillarScores;
  threePillarScores?: ThreePillarScores;
  /** Prior-year 3-pillar scores for YoY (exact year; null if missing) */
  threePillarScoresPrevious?: ThreePillarScores | null;
  overallScore?: number;
  /** Prior-year SMS row for YoY spider / total compare */
  School_Score_Previous?: Record<string, number | string> | null;
  lastActivityAt?: string | null;
  /** Derived from calendar bookings / last activity */
  visitStatus?: 'never' | 'planned' | 'visited';
  /**
   * Optional uploaded cover (Supabase Storage public URL or path).
   * When empty, UI uses `/images/school_default.jpg`.
   */
  coverImageUrl?: string | null;
  /** Resolved public URL for `schools/{id}/ป้ายโรงเรียน.*` when present in Storage */
  schoolSignUrl?: string | null;
  studentSummary?: {
    totalStudents: number;
    totalMale?: number;
    totalFemale?: number;
  };
  personnelSummary?: {
    totalPersonnel: number;
    teacherDirector?: number;
  };
  labelLookup?: Record<string, string>;
  School_Score?: Record<string, number | string>;
  School_People?: Record<string, number | string>;
  Gov_Domain?: { area_id?: string; area_name?: string; province_name?: string };
}

/** Overseer hierarchy under role=overseer (NULL for other roles) */
export type OverseerTier = 'type1' | 'type2';

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  /** Honorific / prefix for greetings; blank → "คุณ" */
  name_prefix?: string | null;
  position: string | null;
  role: UserRole;
  /**
   * @deprecated Identity is role only.
   * Kept for legacy rows until migration 028; ignore for new logic.
   */
  overseer_tier?: OverseerTier | null;
  /** @deprecated legacy educational area ids */
  assigned_zone: string | null;
  assigned_provinces: string[];
  /**
   * Staff scope keys:
   * - preferred: Gov_Domain `area_id` (เขตพื้นที่การศึกษา)
   * - legacy: `province|district`
   */
  assigned_districts: string[];
  /**
   * School-admin login scope — school_id strings.
   * Empty for non–school-admin roles.
   */
  assigned_schools?: string[];
  reports_to: string | null;
  avatar_url: string | null;
  /** ISO date `YYYY-MM-DD` for birthday flower on dashboard */
  birthday?: string | null;
  updated_at?: string;
}

export interface SchoolVisitLog {
  id: number;
  school_id: number;
  staff_id: string;
  visit_date: string;
  survey_status: 'Active' | 'Surveyed' | 'Pending' | 'Inactive';
  notes: string | null;
  photo_urls: string[] | null;
  created_at: string;
}

export interface SiteSetting {
  key: string;
  value: unknown;
  updated_by: string | null;
  updated_at: string;
}

export interface NavItem {
  href: string;
  label: string;
  roles: UserRole[];
  end?: boolean;
}

export const ALL_ROLES: UserRole[] = [
  'guest',
  'staff',
  'overseer',
  'volunteer_center',
  'volunteer_border',
  'special_volunteer',
  'covert_overseer',
  'school_admin',
  'director',
  'super_overseer',
  'admin',
  'super_admin',
];

export const FIELD_ROLES: UserRole[] = [
  'staff',
  'overseer',
  'volunteer_center',
  'volunteer_border',
  'special_volunteer',
  'covert_overseer',
  'school_admin',
  'director',
  'super_overseer',
];
export const ADMIN_ROLES: UserRole[] = ['admin', 'super_admin'];
export const PUBLIC_ROLES: UserRole[] = [
  'guest',
  'staff',
  'overseer',
  'volunteer_center',
  'volunteer_border',
  'special_volunteer',
  'covert_overseer',
  'school_admin',
  'director',
  'super_overseer',
  'admin',
  'super_admin',
];

/** Province-scoped volunteer variants (Center / Border / Special). */
export const VOLUNTEER_ROLES: UserRole[] = [
  'volunteer_center',
  'volunteer_border',
  'special_volunteer',
];

/** Hidden from SO/OS activity dashboard; still on admin org-map / ACL. */
export const COVERT_FIELD_ROLES: UserRole[] = [
  'covert_overseer',
  'special_volunteer',
];

/** Admin picker labels (distinguish covert overseer from normal). */
export const ADMIN_ROLE_LABELS: Record<UserRole, string> = {
  guest: 'ผู้เยี่ยมชม',
  staff: 'ศึกษานิเทศก์',
  overseer: 'องคมนตรี',
  volunteer_center: 'อาสาสมัครส่วนกลาง',
  volunteer_border: 'อาสาสมัครประจำพื้นที่',
  special_volunteer: 'อาสาสมัครเฉพาะกิจ',
  covert_overseer: 'องคมนตรี (อิสระ)',
  school_admin: 'ผู้ดูแลโรงเรียน',
  director: 'ผู้อำนวยการ (สำรอง)',
  super_overseer: 'ประธานโครงการ',
  admin: 'ผู้ดูแลระบบ (Admin)',
  super_admin: 'ผู้ดูแลระบบสูงสุด (Super Admin)',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  guest: 'ผู้เยี่ยมชม',
  staff: 'ศึกษานิเทศก์',
  overseer: 'องคมนตรี',
  volunteer_center: 'อาสาสมัครส่วนกลาง',
  volunteer_border: 'อาสาสมัครประจำพื้นที่',
  special_volunteer: 'อาสาสมัครเฉพาะกิจ',
  /** Same display name as overseer */
  covert_overseer: 'องคมนตรี',
  school_admin: 'ผู้ดูแลโรงเรียน',
  director: 'ผู้อำนวยการ',
  super_overseer: 'ประธานโครงการ',
  admin: 'ผู้ดูแลระบบ (Admin)',
  super_admin: 'ผู้ดูแลระบบสูงสุด (Super Admin)',
};

export function normalizeRole(role: string | null | undefined): UserRole {
  if (role === 'global') return 'guest';
  // Legacy single volunteer role → Border (migration default)
  if (role === 'volunteer') return 'volunteer_border';
  if (role && (ALL_ROLES as string[]).includes(role)) return role as UserRole;
  return 'guest';
}

/**
 * School-scoped login role (`school_admin`).
 * Also treats legacy `director` school logins the same until fully migrated.
 */
export function isSchoolAdminRole(role: string | null | undefined): boolean {
  const r = normalizeRole(role);
  return r === 'school_admin' || r === 'director';
}

/** องคมนตรี + covert + อาสาสมัคร variants — province scope / field perspective */
export function isOverseerLike(role: string | null | undefined): boolean {
  const r = normalizeRole(role);
  return (
    r === 'overseer' ||
    r === 'covert_overseer' ||
    VOLUNTEER_ROLES.includes(r)
  );
}

/** Center / Border / Special (province volunteers). */
export function isVolunteerRole(role: string | null | undefined): boolean {
  return VOLUNTEER_ROLES.includes(normalizeRole(role));
}

/** Covert field roles — not shown on SO/OS activity dashboard. */
export function isCovertFieldRole(role: string | null | undefined): boolean {
  return COVERT_FIELD_ROLES.includes(normalizeRole(role));
}

export function normalizeOverseerTier(
  raw: string | null | undefined
): OverseerTier | null {
  if (raw === 'type1' || raw === 'type2') return raw;
  return null;
}

/**
 * @deprecated Prefer role identity. Maps volunteer roles → type2; unmigrated
 * overseer+type2 → type2; plain overseer → type1. Returns null for other roles.
 */
export function effectiveOverseerTier(
  role: string | null | undefined,
  tier: OverseerTier | null | undefined
): OverseerTier | null {
  const r = normalizeRole(role);
  if (isVolunteerRole(r)) return 'type2';
  if (r !== 'overseer') return null;
  // Back-compat until migration 028: overseer+type2 still counts as Type 2
  if (normalizeOverseerTier(tier) === 'type2') return 'type2';
  return 'type1';
}

/** องคมนตรี — role=overseer (excludes unmigrated overseer+type2). */
export function isOverseerType1(
  role: string | null | undefined,
  tier?: OverseerTier | null
): boolean {
  const r = normalizeRole(role);
  if (r === 'overseer' && normalizeOverseerTier(tier) === 'type2') return false;
  return r === 'overseer';
}

/**
 * Province volunteers (Center / Border / Special) + legacy overseer+type2.
 * Used for Type-2 geo nesting / readable province union.
 */
export function isOverseerType2(
  role: string | null | undefined,
  tier?: OverseerTier | null
): boolean {
  const r = normalizeRole(role);
  if (isVolunteerRole(r)) return true;
  return r === 'overseer' && normalizeOverseerTier(tier) === 'type2';
}

/** @deprecated Use ROLE_LABELS / roleDisplayLabel(role). */
export function overseerTierLabel(tier: OverseerTier | null | undefined): string {
  if (tier === 'type2') return ROLE_LABELS.volunteer_border;
  if (tier === 'type1') return ROLE_LABELS.overseer;
  return ROLE_LABELS.overseer;
}

/** User-facing บทบาท — distinct labels for Center / Border / Special. */
export function roleDisplayLabel(
  role: string | null | undefined,
  tier?: OverseerTier | null
): string {
  const r = normalizeRole(role);
  if (r === 'covert_overseer') return ROLE_LABELS.overseer;
  if (isOverseerType1(role, tier)) return ROLE_LABELS.overseer;
  // Unmigrated overseer+type2 → Border label
  if (r === 'overseer' && normalizeOverseerTier(tier) === 'type2') {
    return ROLE_LABELS.volunteer_border;
  }
  return ROLE_LABELS[r];
}

/** User-facing ตำแหน่ง. */
export function positionDisplayLabel(
  role: string | null | undefined,
  tier: OverseerTier | null | undefined,
  position: string | null | undefined
): string {
  if (isVolunteerRole(role)) {
    const raw = (position ?? '').trim();
    return raw || ROLE_LABELS[normalizeRole(role)];
  }
  if (
    normalizeRole(role) === 'overseer' &&
    normalizeOverseerTier(tier) === 'type2'
  ) {
    return ROLE_LABELS.volunteer_border;
  }
  const raw = (position ?? '').trim();
  if (raw) return raw;
  if (isOverseerType1(role, tier)) return ROLE_LABELS.overseer;
  return ROLE_LABELS[normalizeRole(role)] ?? '';
}

/** Join name_prefix + full_name (space). Empty prefix → full name only. */
export function formatDisplayName(
  namePrefix: string | null | undefined,
  fullName: string | null | undefined
): string {
  const name = (fullName ?? '').trim();
  const prefix = (namePrefix ?? '').trim();
  if (!prefix) return name;
  if (!name) return prefix;
  return `${prefix} ${name}`;
}

/** Director label for UI; TBA when no linked director and no legacy name. */
export function directorDisplayLabel(
  school: Pick<SchoolFull, 'director_id' | 'director' | 'director_name'> | null | undefined
): string {
  if (!school) return DIRECTOR_TBA_LABEL;
  if (school.director) {
    const labeled = formatDisplayName(
      school.director.name_prefix,
      school.director.full_name
    );
    if (labeled) return labeled;
  }
  const legacy = (school.director_name ?? '').trim();
  if (legacy) return legacy;
  return DIRECTOR_TBA_LABEL;
}

/** Prefix + space + full name for every role (empty prefix → name only). */
export function formatPersonLabel(
  role: string | null | undefined,
  namePrefix: string | null | undefined,
  fullName: string | null | undefined
): string {
  void role;
  return formatDisplayName(namePrefix, fullName);
}

export function districtKey(province: string, district: string): string {
  return `${province.trim()}|${district.trim()}`;
}

export function parseDistrictKey(key: string): { province: string; district: string } {
  const [province = '', district = ''] = key.split('|');
  return { province, district };
}

export const NAV_CATALOG: NavItem[] = [
  { href: '/', label: 'หน้าหลัก', roles: PUBLIC_ROLES, end: true },
  { href: '/about', label: 'เกี่ยวกับโครงการ', roles: PUBLIC_ROLES },
  { href: '/project-overview', label: 'ภาพรวมโครงการ', roles: PUBLIC_ROLES },
  { href: '/pillars', label: 'ภาพรวม 3 เสาหลัก', roles: PUBLIC_ROLES },
  { href: '/strategy', label: 'ผลการประเมินตามระบบ SMS', roles: PUBLIC_ROLES },
  { href: '/thailand-map', label: 'แผนที่', roles: PUBLIC_ROLES },
  { href: '/schools', label: 'โรงเรียนในโครงการ', roles: PUBLIC_ROLES },
  { href: '/home', label: 'หน้าของฉัน', roles: FIELD_ROLES },
  { href: '/dashboard', label: 'เปรียบเทียบข้อมูลโรงเรียน', roles: FIELD_ROLES },
  { href: '/volunteers', label: 'อาสาสมัคร', roles: FIELD_ROLES },
  { href: '/budget', label: 'งบประมาณ', roles: FIELD_ROLES },
  { href: '/calendar', label: 'สรุปปฏิทิน', roles: [...FIELD_ROLES, 'super_admin'] },
  { href: '/calendar/new', label: 'สร้างนัดหมาย', roles: FIELD_ROLES },
  { href: '/reports/new', label: 'ส่งบันทึกการตรวจเยี่ยม', roles: FIELD_ROLES },
  { href: '/reports', label: 'ดูบันทึกการตรวจเยี่ยม', roles: [...FIELD_ROLES, 'super_admin'] },
  { href: '/scholarship-students', label: 'นักเรียนทุน', roles: FIELD_ROLES },
  { href: '/contract-teachers', label: 'ครูอัตรจ้าง', roles: FIELD_ROLES },
  { href: '/tickets', label: 'คำขอแก้ไขข้อมูล', roles: FIELD_ROLES },
  { href: '/admin/accounts', label: 'จัดการบัญชี', roles: ADMIN_ROLES },
  { href: '/admin/domain', label: 'มอบหมายพื้นที่จัดการ', roles: ADMIN_ROLES },
  { href: '/admin/org-map', label: 'แผนผังสายบังคับบัญชา', roles: ADMIN_ROLES },
  { href: '/admin/schools', label: 'แก้ไขข้อมูลโรงเรียน', roles: ADMIN_ROLES },
  { href: '/admin/directors', label: 'แก้ไขข้อมูลผู้อำนวยการ', roles: ADMIN_ROLES },
  { href: '/admin/overseers', label: 'แก้ไขการแสดงผลองคมนตรี', roles: ADMIN_ROLES },
  { href: '/admin/tickets', label: 'จัดการคำขอ', roles: ADMIN_ROLES },
  { href: '/admin/content-access', label: 'สิทธิ์เข้าถึงเนื้อหา', roles: ADMIN_ROLES },
  { href: '/admin/settings', label: 'ตั้งค่าระบบ', roles: ['super_admin'] },
];

export const PAGE_BANNERS = {
  landing: '/images/banners/banner_landing.jpg',
  about: '/images/banners/banner_about.jpg',
  strategy: '/images/banners/banner_strategy.jpg',
  schools: '/images/banners/banner_schools.jpg',
  pillars: '/images/banners/banner_strategy.jpg',
  calendar: '/images/banners/banner_schools.jpg',
  reports: '/images/banners/banner_schools.jpg',
} as const;

/** Fixed report subject guides (locked labels; user fills details under each) */
export const REPORT_SUBJECTS = [
  { key: 'good', label: 'ส่วนที่ดี' },
  { key: 'improve', label: 'ส่วนที่ต้องปรับปรุง' },
  { key: 'suggest', label: 'ข้อเสนอแนะ' },
  { key: 'praise', label: 'ชื่นชม' },
] as const;

/** @deprecated kept for display of legacy tagged comments */
export const REPORT_HASHTAGS = REPORT_SUBJECTS.map((s) => s.label);

/** Default school photo (individual uploads override via `coverImageUrl`) */
export const SCHOOL_DEFAULT_IMAGE = '/images/school_default.jpg';

export function navForRole(role: UserRole): NavItem[] {
  const r = normalizeRole(role);
  const seen = new Set<string>();
  return NAV_CATALOG.filter((item) => {
    if (!item.roles.includes(r)) return false;
    if (seen.has(item.href)) return false;
    seen.add(item.href);
    return true;
  });
}

/**
 * Optional ACL filter for nav items that map to content resources.
 * Pass `canView(href)` from content-access helper.
 */
export function navForRoleWithAcl(
  role: UserRole,
  canViewHref: (href: string) => boolean
): NavItem[] {
  return navForRole(role).filter((item) => canViewHref(item.href));
}

export const PROTECTED_ROUTES: { prefix: string; roles: UserRole[] }[] = [
  { prefix: '/staff/profile', roles: [...FIELD_ROLES, ...ADMIN_ROLES] },
  { prefix: '/staff', roles: FIELD_ROLES },
  { prefix: '/home', roles: FIELD_ROLES },
  { prefix: '/dashboard', roles: FIELD_ROLES },
  { prefix: '/volunteers', roles: FIELD_ROLES },
  { prefix: '/budget', roles: FIELD_ROLES },
  { prefix: '/calendar', roles: [...FIELD_ROLES, 'super_admin'] },
  { prefix: '/reports', roles: [...FIELD_ROLES, 'super_admin'] },
  { prefix: '/scholarship-students', roles: [...FIELD_ROLES, ...ADMIN_ROLES] },
  { prefix: '/contract-teachers', roles: [...FIELD_ROLES, ...ADMIN_ROLES] },
  { prefix: '/tickets', roles: [...FIELD_ROLES, ...ADMIN_ROLES] },
  {
    prefix: '/overseer',
    roles: [
      'overseer',
      'volunteer_center',
      'volunteer_border',
      'special_volunteer',
      'covert_overseer',
      'super_overseer',
    ],
  },
  { prefix: '/admin', roles: ADMIN_ROLES },
  { prefix: '/manage-schools', roles: ADMIN_ROLES },
  { prefix: '/change-password', roles: ALL_ROLES },
];

export function rolesForPath(pathname: string): UserRole[] | null {
  const ordered = [...PROTECTED_ROUTES].sort((a, b) => b.prefix.length - a.prefix.length);
  for (const rule of ordered) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.roles;
    }
  }
  return null;
}
