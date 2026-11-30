'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  BookOpen,
  Briefcase,
  Check,
  FileDown,
  HeartPulse,
  History,
  Pencil,
  Phone,
  School,
  ShieldAlert,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  updateScholarshipStudentAction,
  type UpdateScholarshipPayload,
} from '@/app/actions/scholarship';
import type { ContentResourceId } from '@/lib/auth/content-access';
import {
  DEFAULT_SCHOLARSHIP_PHOTO,
  type ScholarshipFamilyMember,
  type ScholarshipStudent,
  type ScholarshipStudentStatus,
} from '@/lib/mock/scholarship-students';
import { exportElementToPdf } from '@/lib/scholarship/export-pdf';
import {
  SCHOLARSHIP_SECTION_ORDER,
  fieldsForSection,
  type ScholarshipFieldKey,
} from '@/lib/scholarship/field-meta';
import { StudentGradeCard } from '@/components/scholarship/StudentGradeCard';
import type { ScholarshipGradeRow } from '@/lib/scholarship/grades';

const SECTION_THEME: Partial<
  Record<
    ContentResourceId,
    { tint: string; icon: typeof UserRound; title: string }
  >
> = {
  ss_general: {
    tint: 'ss-card--blue',
    icon: UserRound,
    title: 'ข้อมูลทั่วไป',
  },
  ss_contact: {
    tint: 'ss-card--purple',
    icon: Phone,
    title: 'ติดต่อ',
  },
  ss_teacher: {
    tint: 'ss-card--teal',
    icon: School,
    title: 'ครู / ผู้ดูแล',
  },
  ss_performance: {
    tint: 'ss-card--navy',
    icon: BookOpen,
    title: 'ผลการเรียน',
  },
  ss_behavior: {
    tint: 'ss-card--amber',
    icon: ShieldAlert,
    title: 'พฤติกรรม / ความเสี่ยง',
  },
  ss_health: {
    tint: 'ss-card--rose',
    icon: HeartPulse,
    title: 'สุขภาพ',
  },
  ss_fund: {
    tint: 'ss-card--gold',
    icon: Wallet,
    title: 'ทุน / การเบิกจ่าย',
  },
  ss_project: {
    tint: 'ss-card--green',
    icon: History,
    title: 'ประวัติโครงการ',
  },
  ss_friends: {
    tint: 'ss-card--cyan',
    icon: UserPlus,
    title: 'เพื่อน',
  },
  ss_family: {
    tint: 'ss-card--violet',
    icon: Users,
    title: 'ครอบครัว',
  },
};

const NUMERIC_SCALAR_KEYS = new Set<ScholarshipFieldKey>([
  'annual_family_income',
  'remaining_budget',
  'disbursed',
  'tuition_fee_disbursed',
  'individual_disbursement',
  'total_scholarship',
]);

const MEMBER_FIELD_MAP: Record<
  Extract<
    ScholarshipFieldKey,
    | 'fm_relationship'
    | 'fm_full_name'
    | 'fm_age'
    | 'fm_race'
    | 'fm_nationality'
    | 'fm_tribe'
    | 'fm_highest_education'
    | 'fm_occupation'
    | 'fm_monthly_income'
    | 'fm_current_address'
    | 'fm_national_id'
    | 'fm_phone'
  >,
  keyof ScholarshipFamilyMember
> = {
  fm_relationship: 'relationship',
  fm_full_name: 'full_name',
  fm_age: 'age',
  fm_race: 'race',
  fm_nationality: 'nationality',
  fm_tribe: 'tribe',
  fm_highest_education: 'highest_education',
  fm_occupation: 'occupation',
  fm_monthly_income: 'monthly_income',
  fm_current_address: 'current_address',
  fm_national_id: 'national_id',
  fm_phone: 'phone',
};

const STATUS_OPTIONS: ScholarshipStudentStatus[] = [
  'กำลังศึกษา',
  'สำเร็จการศึกษา',
  'พักการเรียน',
  'พ้นสภาพ',
];

function fmt(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ใช่' : 'ไม่ใช่';
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? value.toLocaleString('th-TH')
      : value.toLocaleString('th-TH', { maximumFractionDigits: 2 });
  }
  return String(value);
}

/** Display generation as "รุ่นที่ N" instead of a bare number / Gen N. */
function formatGeneration(value: unknown): string {
  if (value == null || value === '') return '—';
  const raw = String(value).trim();
  if (/^รุ่นที่\s*/.test(raw)) return raw;
  const num = raw.replace(/^(gen|generation|รุ่น)\s*/i, '').trim();
  return num ? `รุ่นที่ ${num}` : '—';
}

function studentValue(
  student: ScholarshipStudent,
  key: ScholarshipFieldKey
): unknown {
  if (key === 'full_name') {
    return [student.name_prefix, student.full_name].filter(Boolean).join(' ');
  }
  return (student as unknown as Record<string, unknown>)[key];
}

function memberValue(
  member: ScholarshipFamilyMember,
  key: ScholarshipFieldKey
): unknown {
  const prop = MEMBER_FIELD_MAP[key as keyof typeof MEMBER_FIELD_MAP];
  return prop ? member[prop] : undefined;
}

export function ScholarshipStudentDetailClient({
  student: initial,
  visibleKeys,
  editableKeys,
  canEdit,
  grades,
}: {
  student: ScholarshipStudent;
  visibleKeys: ScholarshipFieldKey[];
  editableKeys: ScholarshipFieldKey[];
  canEdit: boolean;
  /** Grade rows for the เกรดเฉลี่ย card; null when the role cannot view it */
  grades: ScholarshipGradeRow[] | null;
}) {
  const router = useRouter();
  const [student, setStudent] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [saving, startSave] = useTransition();
  const [pdfPending, setPdfPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setStudent(initial);
    }
  }, [initial, editing]);

  const visible = useMemo(() => new Set(visibleKeys), [visibleKeys]);
  const editable = useMemo(() => new Set(editableKeys), [editableKeys]);

  const canSee = (key: ScholarshipFieldKey) => visible.has(key);
  const canChange = (key: ScholarshipFieldKey) => editable.has(key);

  const displayName = [student.name_prefix, student.full_name]
    .filter(Boolean)
    .join(' ');
  const photo = student.photo_url || DEFAULT_SCHOLARSHIP_PHOTO;
  const isTerminated = student.status === 'พ้นสภาพ';

  const setScalar = (key: ScholarshipFieldKey, value: string) => {
    setStudent((prev) => {
      const next: ScholarshipStudent = { ...prev };
      const bag = next as unknown as Record<string, unknown>;
      if (NUMERIC_SCALAR_KEYS.has(key)) {
        const parsed = value.trim() === '' ? undefined : Number(value);
        bag[key] = parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined;
      } else if (key === 'can_contact_supervisor') {
        next.can_contact_supervisor = value === 'true';
      } else if (key === 'full_name') {
        next.full_name = value;
      } else if (key === 'status') {
        next.status = value as ScholarshipStudentStatus;
      } else {
        bag[key] = value;
      }
      return next;
    });
  };

  const setMemberField = (
    memberId: string,
    key: keyof typeof MEMBER_FIELD_MAP,
    value: string
  ) => {
    const prop = MEMBER_FIELD_MAP[key];
    setStudent((prev) => ({
      ...prev,
      family_members: prev.family_members.map((m) => {
        if (m.id !== memberId) return m;
        const next: ScholarshipFamilyMember = { ...m };
        if (key === 'fm_age' || key === 'fm_monthly_income') {
          const parsed = value.trim() === '' ? undefined : Number(value);
          (next as Record<string, unknown>)[prop] =
            parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined;
        } else {
          (next as Record<string, unknown>)[prop] = value;
        }
        return next;
      }),
    }));
  };

  const saveChanges = () => {
    setMsg(null);
    setErr(null);

    const scalars: Partial<Record<ScholarshipFieldKey, unknown>> = {};
    for (const key of editableKeys) {
      if (key in MEMBER_FIELD_MAP) continue;
      if (key === 'full_name') {
        scalars.full_name = student.full_name;
      } else {
        scalars[key] = (student as unknown as Record<string, unknown>)[key] ?? null;
      }
    }

    const familyEditableKeys = editableKeys.filter(
      (k): k is keyof typeof MEMBER_FIELD_MAP => k in MEMBER_FIELD_MAP
    );

    const payload: UpdateScholarshipPayload = {
      ...(canChange('full_name') ? { name_prefix: student.name_prefix ?? null } : {}),
      scalars,
      family_members:
        familyEditableKeys.length > 0
          ? student.family_members.map((m) => {
              const fields: Partial<Record<ScholarshipFieldKey, unknown>> = {};
              for (const fk of familyEditableKeys) {
                fields[fk] = m[MEMBER_FIELD_MAP[fk]] ?? null;
              }
              return { id: m.id, fields };
            })
          : [],
    };

    startSave(async () => {
      const res = await updateScholarshipStudentAction(student.id, payload);
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setEditing(false);
      setMsg('บันทึกข้อมูลเรียบร้อยแล้ว');
      router.refresh();
    });
  };

  const cancelEdit = () => {
    setStudent(initial);
    setEditing(false);
    setErr(null);
    setMsg(null);
  };

  const renderField = (key: ScholarshipFieldKey, label: string) => {
    if (!canSee(key)) return null;
    const rawValue = (student as unknown as Record<string, unknown>)[key];
    const value = studentValue(student, key);
    const editingThis = editing && canChange(key);
    return (
      <div key={key} className="ss-field">
        <dt>{label}</dt>
        <dd>
          {editingThis ? (
            key === 'can_contact_supervisor' ? (
              <select
                className="form-input text-sm"
                value={value ? 'true' : 'false'}
                onChange={(e) => setScalar(key, e.target.value)}
              >
                <option value="true">ใช่</option>
                <option value="false">ไม่ใช่</option>
              </select>
            ) : key === 'gender' ? (
              <select
                className="form-input text-sm"
                value={student.gender || 'ชาย'}
                onChange={(e) => setScalar('gender', e.target.value)}
              >
                <option value="ชาย">ชาย</option>
                <option value="หญิง">หญิง</option>
              </select>
            ) : key === 'birthday' ? (
              <input
                type="date"
                className="form-input text-sm"
                value={rawValue == null ? '' : String(rawValue).slice(0, 10)}
                onChange={(e) => setScalar('birthday', e.target.value)}
              />
            ) : NUMERIC_SCALAR_KEYS.has(key) ? (
              <input
                type="number"
                step="any"
                className="form-input text-sm"
                value={value == null ? '' : String(value)}
                onChange={(e) => setScalar(key, e.target.value)}
              />
            ) : (
              <input
                className="form-input text-sm"
                value={rawValue == null ? '' : String(rawValue)}
                onChange={(e) => setScalar(key, e.target.value)}
              />
            )
          ) : (
            fmt(value)
          )}
        </dd>
      </div>
    );
  };

  const renderSectionFields = (
    section: ContentResourceId,
    familyMember = false
  ) => {
    const fields = fieldsForSection(section, { familyMember });
    const nodes = fields
      .map((f) => renderField(f.key, f.label))
      .filter(Boolean);
    return nodes;
  };

  return (
    <div className="ss-profile space-y-4">
      <div
        className="flex flex-wrap gap-3 items-center justify-between"
        data-html2canvas-ignore="true"
      >
        <Link
          href="/scholarship-students"
          className="text-sm text-tm-blue font-semibold underline"
        >
          ← กลับรายการนักเรียนทุน
        </Link>
        <div className="flex flex-wrap gap-2">
          {canEdit ? (
            editing ? (
              <>
                <button
                  type="button"
                  className="ed-btn ed-btn--primary inline-flex items-center gap-1.5"
                  disabled={saving}
                  onClick={saveChanges}
                >
                  <Check size={16} />
                  {saving ? 'กำลังบันทึก…' : 'บันทึก'}
                </button>
                <button
                  type="button"
                  className="ed-btn ed-btn--outline inline-flex items-center gap-1.5"
                  disabled={saving}
                  onClick={cancelEdit}
                >
                  <X size={16} />
                  ยกเลิก
                </button>
              </>
            ) : (
              <button
                type="button"
                className="ed-btn ed-btn--primary inline-flex items-center gap-1.5"
                onClick={() => {
                  setMsg(null);
                  setErr(null);
                  setEditing(true);
                }}
              >
                <Pencil size={16} />
                แก้ไข
              </button>
            )
          ) : null}
          <button
            type="button"
            className="ed-btn inline-flex items-center gap-1.5"
            disabled={pdfPending || saving}
            onClick={() => {
              const el = document.getElementById('scholarship-profile-print');
              if (!el) return;
              setPdfPending(true);
              setMsg(null);
              setErr(null);
              void exportElementToPdf(
                el,
                `${student.student_code}-${displayName}`
              )
                .then(() => setMsg('ส่งออก PDF เรียบร้อย'))
                .catch(() => setErr('ส่งออก PDF ไม่สำเร็จ'))
                .finally(() => setPdfPending(false));
            }}
          >
            <FileDown size={16} />
            {pdfPending ? 'กำลังสร้าง PDF…' : 'ส่งออก PDF'}
          </button>
        </div>
      </div>

      {msg ? (
        <div
          className="ed-card p-3 text-sm text-tm-blue bg-tm-blue-50"
          data-html2canvas-ignore="true"
        >
          {msg}
        </div>
      ) : null}
      {err ? (
        <div
          className="ed-card p-3 text-sm text-rose-700 bg-rose-50"
          data-html2canvas-ignore="true"
        >
          {err}
        </div>
      ) : null}

      <div id="scholarship-profile-print" className="ss-profile__print space-y-4">
        {/* Banner */}
        <section className="ss-banner ed-card">
          <div className="ss-banner__grid">
            {canSee('photo_url') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo}
                alt={displayName}
                className="ss-banner__photo"
              />
            ) : (
              <div className="ss-banner__photo ss-banner__photo--empty" />
            )}
            <div className="ss-banner__main">
              {canSee('full_name') ? (
                editing && canChange('full_name') ? (
                  <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      คำนำหน้า
                      <input
                        className="form-input text-sm"
                        value={student.name_prefix ?? ''}
                        placeholder="เช่น เด็กชาย / นางสาว"
                        onChange={(e) =>
                          setStudent((prev) => ({
                            ...prev,
                            name_prefix: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      ชื่อ-นามสกุล
                      <input
                        className="form-input text-base font-bold"
                        value={student.full_name}
                        onChange={(e) => setScalar('full_name', e.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <h1 className="ss-banner__name">{displayName}</h1>
                )
              ) : null}

              {editing ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 mt-2">
                  {canSee('photo_url') && canChange('photo_url') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
                      ลิงก์รูปโปรไฟล์ (URL)
                      <input
                        className="form-input text-sm"
                        value={student.photo_url ?? ''}
                        onChange={(e) => setScalar('photo_url', e.target.value)}
                      />
                    </label>
                  ) : null}
                  {canSee('student_code') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      รหัสนักเรียน
                      {canChange('student_code') ? (
                        <input
                          className="form-input text-sm"
                          value={student.student_code}
                          onChange={(e) => setScalar('student_code', e.target.value)}
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.student_code)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {canSee('grade_level') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      ชั้นเรียน
                      {canChange('grade_level') ? (
                        <input
                          className="form-input text-sm"
                          value={student.grade_level === '—' ? '' : student.grade_level}
                          onChange={(e) => setScalar('grade_level', e.target.value)}
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.grade_level)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {canSee('generation') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      รุ่นที่
                      {canChange('generation') ? (
                        <input
                          className="form-input text-sm"
                          value={student.generation ?? ''}
                          onChange={(e) => setScalar('generation', e.target.value)}
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {formatGeneration(student.generation)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {canSee('school_name') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      โรงเรียนปัจจุบัน
                      {canChange('school_name') ? (
                        <input
                          className="form-input text-sm"
                          value={student.school_name === '—' ? '' : student.school_name}
                          onChange={(e) => setScalar('school_name', e.target.value)}
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.school_name)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {canSee('status') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      สถานะ
                      {canChange('status') ? (
                        <select
                          className="form-input text-sm"
                          value={student.status}
                          onChange={(e) => setScalar('status', e.target.value)}
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.status)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {canSee('overseer_level') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      ระดับผู้ดูแล
                      {canChange('overseer_level') ? (
                        <input
                          className="form-input text-sm"
                          value={student.overseer_level ?? ''}
                          onChange={(e) => setScalar('overseer_level', e.target.value)}
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.overseer_level)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {isTerminated && canSee('terminated_remark_1') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600">
                      หมายเหตุการพ้นสภาพ 1
                      {canChange('terminated_remark_1') ? (
                        <input
                          className="form-input text-sm"
                          value={student.terminated_remark_1 ?? ''}
                          onChange={(e) =>
                            setScalar('terminated_remark_1', e.target.value)
                          }
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.terminated_remark_1)}
                        </span>
                      )}
                    </label>
                  ) : null}
                  {isTerminated && canSee('terminated_remark_2') ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-600 sm:col-span-2">
                      หมายเหตุการพ้นสภาพ 2
                      {canChange('terminated_remark_2') ? (
                        <input
                          className="form-input text-sm"
                          value={student.terminated_remark_2 ?? ''}
                          onChange={(e) =>
                            setScalar('terminated_remark_2', e.target.value)
                          }
                        />
                      ) : (
                        <span className="text-sm font-normal text-slate-700 py-1.5">
                          {fmt(student.terminated_remark_2)}
                        </span>
                      )}
                    </label>
                  ) : null}
                </div>
              ) : (
                <>
                  {canSee('student_code') ? (
                    <p className="ss-banner__id m-0">
                      รหัสนักเรียน {fmt(student.student_code)}
                    </p>
                  ) : null}
                  <div className="ss-banner__pills">
                    {canSee('grade_level') ? (
                      <span className="ss-pill ss-pill--blue">
                        <Briefcase size={14} /> {fmt(student.grade_level)}
                      </span>
                    ) : null}
                    {canSee('generation') ? (
                      <span className="ss-pill ss-pill--amber">
                        {formatGeneration(student.generation)}
                      </span>
                    ) : null}
                    {canSee('school_name') ? (
                      <span className="ss-pill ss-pill--teal">
                        <School size={14} /> {fmt(student.school_name)}
                      </span>
                    ) : null}
                    {canSee('status') ? (
                      <span
                        className={`ss-pill ${
                          isTerminated ? 'ss-pill--rose' : 'ss-pill--green'
                        }`}
                      >
                        {fmt(student.status)}
                      </span>
                    ) : null}
                  </div>
                  {isTerminated && canSee('terminated_remark_1') ? (
                    <p className="text-sm m-0 mt-2 text-slate-600">
                      หมายเหตุ 1: {fmt(student.terminated_remark_1)}
                    </p>
                  ) : null}
                  {isTerminated && canSee('terminated_remark_2') ? (
                    <p className="text-sm m-0 text-slate-600">
                      หมายเหตุ 2: {fmt(student.terminated_remark_2)}
                    </p>
                  ) : null}
                  {canSee('overseer_level') ? (
                    <p className="text-sm m-0 mt-2 font-medium text-tm-blue">
                      ผู้ดูแล: {fmt(student.overseer_level)}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </section>

        <div className="ss-sections">
          {SCHOLARSHIP_SECTION_ORDER.map((sectionId) => {
            if (sectionId === 'ss_family') {
              const household = renderSectionFields('ss_family', false);
              const memberFields = fieldsForSection('ss_family', {
                familyMember: true,
              }).filter((f) => canSee(f.key));
              const showFamily =
                household.length > 0 ||
                (memberFields.length > 0 && student.family_members.length > 0);
              if (!showFamily) return null;
              const theme = SECTION_THEME.ss_family!;
              const Icon = theme.icon;
              return (
                <section
                  key={sectionId}
                  className={`ss-card ed-card ${theme.tint}`}
                >
                  <header className="ss-card__head">
                    <Icon size={18} />
                    <h2>{theme.title}</h2>
                  </header>
                  {household.length > 0 ? (
                    <dl className="ss-fields">{household}</dl>
                  ) : null}
                  {memberFields.length > 0 && student.family_members.length > 0 ? (
                    <div className="ss-family-grid">
                      {student.family_members.map((member) => (
                        <article key={member.id} className="ss-family-card">
                          {editing &&
                          (canChange('fm_relationship') ||
                            canChange('fm_full_name')) ? (
                            <div className="grid gap-2 sm:grid-cols-2 mb-3">
                              {canSee('fm_relationship') ? (
                                <label className="grid gap-1 text-xs font-semibold text-slate-600">
                                  ความสัมพันธ์
                                  {canChange('fm_relationship') ? (
                                    <input
                                      className="form-input text-sm"
                                      value={member.relationship}
                                      onChange={(e) =>
                                        setMemberField(
                                          member.id,
                                          'fm_relationship',
                                          e.target.value
                                        )
                                      }
                                    />
                                  ) : (
                                    <span className="text-sm font-normal text-slate-700 py-1.5">
                                      {fmt(member.relationship)}
                                    </span>
                                  )}
                                </label>
                              ) : null}
                              {canSee('fm_full_name') ? (
                                <label className="grid gap-1 text-xs font-semibold text-slate-600">
                                  ชื่อ-นามสกุล
                                  {canChange('fm_full_name') ? (
                                    <input
                                      className="form-input text-sm"
                                      value={
                                        member.full_name === '—'
                                          ? ''
                                          : member.full_name
                                      }
                                      onChange={(e) =>
                                        setMemberField(
                                          member.id,
                                          'fm_full_name',
                                          e.target.value
                                        )
                                      }
                                    />
                                  ) : (
                                    <span className="text-sm font-normal text-slate-700 py-1.5">
                                      {fmt(member.full_name)}
                                    </span>
                                  )}
                                </label>
                              ) : null}
                            </div>
                          ) : (
                            <h3 className="ss-family-card__title">
                              {canSee('fm_relationship')
                                ? fmt(member.relationship)
                                : 'สมาชิกครอบครัว'}
                              {canSee('fm_full_name')
                                ? ` · ${fmt(member.full_name)}`
                                : ''}
                            </h3>
                          )}
                          <dl className="ss-fields">
                            {memberFields.map((f) => {
                              if (
                                f.key === 'fm_relationship' ||
                                f.key === 'fm_full_name'
                              ) {
                                return null;
                              }
                              const val = memberValue(member, f.key);
                              const editingMemberField =
                                editing &&
                                canChange(f.key) &&
                                f.key in MEMBER_FIELD_MAP;
                              const numericMemberField =
                                f.key === 'fm_age' ||
                                f.key === 'fm_monthly_income';
                              return (
                                <div key={f.key} className="ss-field">
                                  <dt>{f.label}</dt>
                                  <dd>
                                    {editingMemberField ? (
                                      <input
                                        type={numericMemberField ? 'number' : 'text'}
                                        step={f.key === 'fm_age' ? '1' : 'any'}
                                        className="form-input text-sm"
                                        value={val == null ? '' : String(val)}
                                        onChange={(e) =>
                                          setMemberField(
                                            member.id,
                                            f.key as keyof typeof MEMBER_FIELD_MAP,
                                            e.target.value
                                          )
                                        }
                                      />
                                    ) : (
                                      fmt(val)
                                    )}
                                  </dd>
                                </div>
                              );
                            })}
                          </dl>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            }

            if (sectionId === 'ss_performance') {
              // Grade card replaces the old fields; null = role cannot view it
              if (!grades) return null;
              const perf = SECTION_THEME.ss_performance;
              if (!perf) return null;
              const PerfIcon = perf.icon;
              return (
                <section
                  key={sectionId}
                  className={`ss-card ss-card--grade ed-card ${perf.tint}`}
                >
                  <header className="ss-card__head">
                    <PerfIcon size={18} />
                    <h2>{perf.title}</h2>
                  </header>
                  <StudentGradeCard grades={grades} />
                </section>
              );
            }

            const nodes = renderSectionFields(sectionId, false);
            if (nodes.length === 0) return null;
            const theme = SECTION_THEME[sectionId];
            if (!theme) return null;
            const Icon = theme.icon;
            return (
              <section
                key={sectionId}
                className={`ss-card ed-card ${theme.tint}`}
              >
                <header className="ss-card__head">
                  <Icon size={18} />
                  <h2>{theme.title}</h2>
                </header>
                <dl className="ss-fields">{nodes}</dl>
              </section>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 m-0 pt-1">
          <Link
            href={`/schools/${student.school_id}`}
            className="text-tm-blue underline"
          >
            ไปที่หน้ารายละเอียดโรงเรียน
          </Link>
        </p>
      </div>
    </div>
  );
}
