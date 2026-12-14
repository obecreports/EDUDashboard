'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  parsePersonIdsParam,
  personIdsToParam,
  PersonMultiFilter,
} from '@/components/ui/PersonMultiFilter';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import type { StaffCalendarEvent } from '@/lib/auth/mock-users';
import type { UserRole } from '@/lib/types';
import { normalizeActivity, normalizeStatus } from '@/lib/visits/labels';
import { statusFromScore } from '@/lib/theme/status';
import { formatThaiDate, formatThaiMonthYear } from '@/lib/format/date';
import {
  DateRangePicker,
  rangeForPreset,
  type RangePreset,
} from '@/components/ui/DateRangePicker';
import {
  cancelVisitEventAction,
  leaveVisitEventAction,
} from '@/app/actions/visits';

function isInvolved(e: StaffCalendarEvent, userId: string) {
  return e.staff_id === userId || (e.participant_ids ?? []).includes(userId);
}

function isActiveEvent(e: StaffCalendarEvent) {
  return normalizeStatus(e.status_th ?? e.status) !== 'ยกเลิก';
}

type SchoolOpt = {
  id: string;
  name: string;
  area_id: string;
  area_name: string;
  province: string;
  district?: string;
  overallScore?: number;
  students?: number;
  teachers?: number;
  size?: string;
  phone?: string;
  director?: string;
};

type PersonOpt = {
  id: string;
  full_name: string;
  role: UserRole;
  role_label: string;
};

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SCHEDULE_PAGE_SIZE = 10;

type CalViewMode = 'month' | 'list';

export function StaffVisitHubClient({
  events: initial,
  schools,
  managedCount,
  currentUserId,
  people = [],
  focusDate = '',
  initialView = 'month',
  initialPersonIds = [],
  canCreateSchedule = true,
  canCreateReport = true,
  restrictedScope = false,
  canCancelAllSchedules = false,
}: {
  events: StaffCalendarEvent[];
  schools: SchoolOpt[];
  managedCount: number;
  currentUserId: string;
  people?: PersonOpt[];
  /** School admin / director: own schedule only, so no scope toggle or person filter */
  restrictedScope?: boolean;
  /** Super admin: cancel any schedule (no edit) */
  canCancelAllSchedules?: boolean;
  /** Optional YYYY-MM-DD to focus after creating a schedule */
  focusDate?: string;
  initialView?: CalViewMode;
  initialPersonIds?: string[];
  canCreateSchedule?: boolean;
  canCreateReport?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const today = ymd(new Date());
  const [events, setEvents] = useState(initial);
  const [viewMode, setViewMode] = useState<CalViewMode>(
    initialView === 'list' ? 'list' : 'month'
  );
  const [personIds, setPersonIds] = useState<string[]>(() =>
    restrictedScope ? [] : parsePersonIdsParam(initialPersonIds.join(','))
  );
  const [cursor, setCursor] = useState(() => {
    if (focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate)) {
      const d = new Date(focusDate + 'T12:00:00');
      if (!Number.isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), 1);
    }
    return new Date();
  });
  const [preset, setPreset] = useState<RangePreset>(
    focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate) ? 'custom' : 'this-month'
  );
  const [range, setRange] = useState(() =>
    focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate)
      ? { from: focusDate, to: focusDate }
      : rangeForPreset('this-month', new Date())
  );
  const [scopeView, setScopeView] = useState<'mine' | 'chain'>('chain');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [listPage, setListPage] = useState(1);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [bookDate, setBookDate] = useState<string | null>(null);

  useEffect(() => {
    setEvents(initial);
  }, [initial]);

  useEffect(() => {
    if (!focusDate || !/^\d{4}-\d{2}-\d{2}$/.test(focusDate)) return;
    setPreset('custom');
    setRange({ from: focusDate, to: focusDate });
    const d = new Date(focusDate + 'T12:00:00');
    if (!Number.isNaN(d.getTime())) {
      setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  }, [focusDate]);

  useEffect(() => {
    const q = new URLSearchParams();
    if (viewMode === 'list') q.set('view', 'list');
    if (personIds.length) q.set('person', personIdsToParam(personIds));
    if (focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate)) {
      q.set('date', focusDate);
    }
    const next = q.toString();
    const href = next ? `${pathname}?${next}` : pathname;
    if (typeof window !== 'undefined') {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current === href) return;
    }
    router.replace(href, { scroll: false });
  }, [viewMode, personIds, focusDate, pathname, router]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const personFilterOpts = useMemo(
    () =>
      people.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        role_label: p.role_label,
      })),
    [people]
  );

  const activeEvents = useMemo(() => events.filter(isActiveEvent), [events]);

  const scopedEvents = useMemo(() => {
    let list =
      scopeView === 'mine'
        ? activeEvents.filter((e) => isInvolved(e, currentUserId))
        : activeEvents;
    if (personIds.length > 0) {
      const set = new Set(personIds);
      list = list.filter(
        (e) =>
          set.has(e.staff_id) ||
          (e.participant_ids ?? []).some((id) => set.has(id))
      );
    }
    return list;
  }, [activeEvents, scopeView, currentUserId, personIds]);

  const personLabel = (staffId: string) => {
    const p = peopleById.get(staffId);
    if (!p) {
      return {
        name: staffId === currentUserId ? 'ฉัน' : 'ไม่ระบุ',
        role: '',
        isMe: staffId === currentUserId,
      };
    }
    // full_name from page is already prefix + name via formatPersonLabel
    const base = p.full_name;
    return {
      name: staffId === currentUserId ? `${base} (ฉัน)` : base,
      role: p.role_label,
      isMe: staffId === currentUserId,
    };
  };

  const upcoming = useMemo(
    () =>
      [...scopedEvents]
        .filter((e) => e.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 8),
    [scopedEvents, today]
  );

  const rangedEvents = useMemo(
    () =>
      [...scopedEvents]
        .filter((e) => e.date >= range.from && e.date <= range.to)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            (a.created_at || '').localeCompare(b.created_at || '') ||
            (a.school_name || '').localeCompare(b.school_name || '', 'th')
        ),
    [scopedEvents, range]
  );

  /** Summary cards follow the same filters as the list (scope/person/date range). */
  const waiting = useMemo(
    () => rangedEvents.filter((e) => e.date >= today).length,
    [rangedEvents, today]
  );
  const passedVisit = useMemo(
    () => rangedEvents.filter((e) => e.date < today).length,
    [rangedEvents, today]
  );

  const totalListPages = Math.max(1, Math.ceil(rangedEvents.length / SCHEDULE_PAGE_SIZE));
  const pagedEvents = rangedEvents.slice(
    (listPage - 1) * SCHEDULE_PAGE_SIZE,
    listPage * SCHEDULE_PAGE_SIZE
  );

  useEffect(() => {
    setListPage(1);
  }, [range.from, range.to, scopeView, preset, personIds, viewMode]);

  useEffect(() => {
    if (listPage > totalListPages) setListPage(totalListPages);
  }, [listPage, totalListPages]);

  const monthLabel = formatThaiMonthYear(cursor);
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const startPad = (new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay() + 6) % 7;

  const eventsByDate = useMemo(() => {
    const map = new Map<string, StaffCalendarEvent[]>();
    scopedEvents.forEach((e) => {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    });
    return map;
  }, [scopedEvents]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAllListed = () => {
    setExpandedIds(new Set(pagedEvents.map((e) => e.id)));
  };

  const collapseAllListed = () => {
    setExpandedIds(new Set());
  };

  const runCancel = (id: string) => {
    setCancelId(id);
  };

  const confirmCancel = () => {
    if (!cancelId) return;
    const id = cancelId;
    setCancelId(null);
    setActionMsg(null);
    start(async () => {
      const fd = new FormData();
      fd.set('id', id);
      const res = await cancelVisitEventAction(fd);
      if (!res.ok) {
        setActionMsg(res.error || 'ยกเลิกไม่สำเร็จ');
        return;
      }
      setEvents((prev) =>
        prev.map((e) =>
          e.id === id
            ? { ...e, status_th: 'ยกเลิก' as const, status: 'scheduled' as const }
            : e
        )
      );
      router.refresh();
    });
  };

  const runLeave = (id: string) => {
    if (!window.confirm('ออกจากนัดนี้? นัดจะยังคงอยู่ในปฏิทินของเจ้าของและสมาชิกอื่น')) return;
    setActionMsg(null);
    start(async () => {
      const fd = new FormData();
      fd.set('id', id);
      const res = await leaveVisitEventAction(fd);
      if (!res.ok) {
        setActionMsg(res.error || 'ออกจากนัดไม่สำเร็จ');
        return;
      }
      setEvents((prev) =>
        prev
          .map((e) => {
            if (e.id !== id) return e;
            return {
              ...e,
              participant_ids: (e.participant_ids ?? []).filter((pid) => pid !== currentUserId),
            };
          })
          .filter((e) => e.id !== id || e.staff_id === currentUserId)
      );
      router.refresh();
    });
  };

  const upcomingStrip =
    upcoming.length > 0 ? (
      <section className="ed-card p-3 ed-upcoming-strip">
        <div className="ed-upcoming-strip__label">เร็วๆ นี้</div>
        <div className="ed-upcoming-strip__rail">
          {upcoming.map((e) => {
            const mine = isInvolved(e, currentUserId);
            return (
              <button
                key={e.id}
                type="button"
                className={`ed-upcoming-chip ${mine ? 'ed-upcoming-chip--mine' : 'ed-upcoming-chip--other'}`}
                onClick={() => {
                  setPreset('custom');
                  setRange({ from: e.date, to: e.date });
                  setExpandedIds(new Set([e.id]));
                  const d = new Date(e.date + 'T12:00:00');
                  setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                }}
              >
                <strong>{formatThaiDate(e.date)}</strong>
                <span className="truncate">{e.school_name || 'ไม่ระบุโรงเรียน'}</span>
              </button>
            );
          })}
        </div>
      </section>
    ) : null;

  const newScheduleHref =
    range.from === range.to
      ? `/calendar/new?date=${encodeURIComponent(range.from)}`
      : '/calendar/new';

  return (
    <div>
      <div className="page-shell py-5 space-y-5">
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
          <div className="status-card">
            <div className="status-card__icon" style={{ background: '#DBEAFE', color: '#0B4DA2' }}>
              <Building2 size={18} />
            </div>
            <div>
              <div className="status-card__value text-tm-blue">{managedCount}</div>
              <div className="status-card__label">โรงเรียนของฉัน</div>
            </div>
          </div>
          <div className="status-card">
            <div className="status-card__icon" style={{ background: '#FFEDD5', color: '#C2410C' }}>
              <Clock3 size={18} />
            </div>
            <div>
              <div className="status-card__value" style={{ color: '#C2410C' }}>{waiting}</div>
              <div className="status-card__label">รอลงพื้นที่</div>
            </div>
          </div>
          <div className="status-card">
            <div className="status-card__icon" style={{ background: '#DCFCE7', color: '#15803D' }}>
              <CheckCircle2 size={18} />
            </div>
            <div>
              <div className="status-card__value" style={{ color: '#15803D' }}>{passedVisit}</div>
              <div className="status-card__label">ผ่านวันนัด</div>
            </div>
          </div>
        </div>

        <div className="ed-card p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {restrictedScope ? null : (
              <>
                <strong className="text-sm">มุมมอง</strong>
                <div className="score-mode-switch" role="group" aria-label="ขอบเขตตารางนัด">
                  <button
                    type="button"
                    className={scopeView === 'mine' ? 'is-active' : ''}
                    onClick={() => setScopeView('mine')}
                  >
                    นัดของฉัน
                  </button>
                  <button
                    type="button"
                    className={scopeView === 'chain' ? 'is-active' : ''}
                    onClick={() => setScopeView('chain')}
                  >
                    นัดทั้งหมด
                  </button>
                </div>
              </>
            )}
            {canCreateSchedule ? (
              <div className="ml-auto hidden md:block">
                <Link href={newScheduleHref} className="ed-btn ed-btn--primary ed-btn--sm">
                  <CalendarDays size={14} /> เพิ่มนัดหมาย
                </Link>
              </div>
            ) : null}
          </div>
          {!restrictedScope && people.length > 0 ? (
            <div className="max-w-md">
              <PersonMultiFilter
                people={personFilterOpts}
                selectedIds={personIds}
                onChange={setPersonIds}
                label="บุคคล"
              />
            </div>
          ) : null}
          <div className="space-y-1">
            <strong className="text-sm">ช่วงวันที่</strong>
            <DateRangePicker
              from={range.from}
              to={range.to}
              preset={preset}
              onChange={({ from, to, preset: nextPreset }) => {
                setPreset(nextPreset);
                setRange({ from, to });
                const d = new Date(`${from}T12:00:00`);
                if (!Number.isNaN(d.getTime())) {
                  setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                }
              }}
            />
            {canCreateSchedule ? (
              <div className="pt-1 md:hidden">
                <Link href={newScheduleHref} className="ed-btn ed-btn--primary ed-btn--sm">
                  <CalendarDays size={14} /> เพิ่มนัดหมาย
                </Link>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm">รูปแบบ</strong>
            <div className="score-mode-switch" role="group" aria-label="รูปแบบปฏิทิน">
              <button
                type="button"
                className={viewMode === 'month' ? 'is-active' : ''}
                onClick={() => setViewMode('month')}
              >
                ปฏิทิน (เดือน)
              </button>
              <button
                type="button"
                className={viewMode === 'list' ? 'is-active' : ''}
                onClick={() => setViewMode('list')}
              >
                รายการนัด
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'month' ? upcomingStrip : null}

        {actionMsg ? (
          <p className="text-sm font-medium m-0" style={{ color: '#b91c1c' }}>
            {actionMsg}
          </p>
        ) : null}

        {viewMode === 'month' ? (
        <div className="ed-visit-layout ed-visit-layout--split">
          <div className="ed-visit-layout__cal space-y-3">
            <section className="ed-card p-4 ed-month-cal-wrap">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <strong className="text-lg">{monthLabel}</strong>
                  {canCreateSchedule ? (
                    <p className="text-xs text-slate-500 m-0">ดับเบิลคลิกวันที่เพื่อสร้างนัดหมาย</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <div className="cal-owner-legend m-0">
                    <span>
                      <i style={{ background: '#166534' }} /> นัดของฉัน
                    </span>
                    <span>
                      <i style={{ background: '#991b1b' }} /> นัดของผู้อื่น
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="navbar__link"
                      onClick={() => {
                        const next = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
                        setCursor(next);
                        setPreset('custom');
                        setRange(rangeForPreset('custom', next));
                      }}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className="navbar__link"
                      onClick={() => {
                        const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
                        setCursor(next);
                        setPreset('custom');
                        setRange(rangeForPreset('custom', next));
                      }}
                    >
                      ›
                    </button>
                  </div>
                </div>
              </div>
              <div className="ed-month-cal">
                {['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'].map((d) => (
                  <div key={d} className="ed-month-cal__head">
                    {d}
                  </div>
                ))}
                {Array.from({ length: startPad }).map((_, i) => (
                  <div key={`pad-${i}`} className="ed-month-cal__pad" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const dateStr = ymd(new Date(cursor.getFullYear(), cursor.getMonth(), day));
                  const dayEvents = eventsByDate.get(dateStr) ?? [];
                  const isToday = dateStr === today;
                  const inRange = dateStr >= range.from && dateStr <= range.to;
                  const hasMine = dayEvents.some((e) => isInvolved(e, currentUserId));
                  const hasOther = dayEvents.some((e) => !isInvolved(e, currentUserId));
                  const ownerClass =
                    hasMine && hasOther
                      ? 'ed-month-cal__day--has-both'
                      : hasMine
                        ? 'ed-month-cal__day--has-mine'
                        : hasOther
                          ? 'ed-month-cal__day--has-other'
                          : '';
                  const peek = dayEvents.slice(0, 2);
                  const more = dayEvents.length - peek.length;
                  return (
                    <button
                      key={dateStr}
                      type="button"
                      className={`ed-month-cal__day ${isToday ? 'ed-month-cal__day--today' : ''} ${
                        inRange ? 'ed-month-cal__day--range' : ''
                      } ${ownerClass}`}
                      title={canCreateSchedule ? 'ดับเบิลคลิกเพื่อสร้างนัดหมายวันนี้' : undefined}
                      onClick={() => {
                        setPreset('custom');
                        setRange({ from: dateStr, to: dateStr });
                        if (dayEvents.length) {
                          setExpandedIds(new Set(dayEvents.map((e) => e.id)));
                        }
                      }}
                      onDoubleClick={
                        canCreateSchedule
                          ? (ev) => {
                              ev.preventDefault();
                              setBookDate(dateStr);
                            }
                          : undefined
                      }
                    >
                      <span className="ed-month-cal__day-num">{day}</span>
                      <div className="ed-month-cal__peeks">
                        {peek.map((e) => {
                          const mine = isInvolved(e, currentUserId);
                          return (
                            <span
                              key={e.id}
                              className={`ed-month-cal__peek ${
                                mine ? 'ed-month-cal__peek--mine' : 'ed-month-cal__peek--other'
                              }`}
                              title={`${e.school_name || 'โรงเรียน'} · ${normalizeActivity(String(e.activity))}`}
                            >
                              {e.school_name || 'ไม่ระบุโรงเรียน'}
                            </span>
                          );
                        })}
                        {more > 0 ? (
                          <span className="ed-month-cal__more">+{more} นัด</span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <aside className="ed-visit-layout__detail">
            <div className="visit-detail-panel__header">
              <h2 className="ed-section-title text-base m-0">
                รายละเอียดนัดหมาย ({rangedEvents.length})
              </h2>
              <span className="visit-detail-panel__range">
                {formatThaiDate(range.from)} – {formatThaiDate(range.to)}
              </span>
            </div>

            {rangedEvents.length === 0 ? (
              <div className="ed-card p-4 text-slate-500 text-sm">ไม่มีนัดหมายในช่วงวันที่นี้</div>
            ) : (
              <div className="visit-detail-panel__list">
                {pagedEvents.map((e) => {
                  const open = expandedIds.has(e.id);
                  const st = normalizeStatus(e.status_th ?? e.status);
                  const school = schools.find((s) => s.id === e.school_id);
                  const schoolStatus = statusFromScore(school?.overallScore);
                  const booker = personLabel(e.staff_id);
                  const isOwner = e.staff_id === currentUserId;
                  const isParticipant =
                    !isOwner && (e.participant_ids ?? []).includes(currentUserId);
                  const teamIds = [
                    ...new Set(
                      [e.staff_id, ...(e.participant_ids ?? [])].filter(Boolean)
                    ),
                  ].filter((id) => id !== e.staff_id);
                  const schoolName = e.school_name || school?.name || 'โรงเรียน';
                  const activity = normalizeActivity(String(e.activity));
                  const reasons =
                    e.visit_reasons?.length
                      ? e.visit_reasons
                      : [activity];
                  const location =
                    [school?.district, school?.province || e.province].filter(Boolean).join(' · ') ||
                    '—';
                  return (
                    <article
                      key={e.id}
                      className={`ed-card visit-booking-card visit-booking-card--panel ${
                        open ? 'is-open' : ''
                      } ${isInvolved(e, currentUserId) ? 'visit-booking-card--mine' : 'visit-booking-card--other'}`}
                    >
                      <button
                        type="button"
                        className="visit-booking-card__head visit-booking-card__head--panel"
                        aria-expanded={open}
                        onClick={() => toggleExpand(e.id)}
                      >
                        <div className="visit-booking-card__meta">
                          <span className="visit-booking-card__date">{formatThaiDate(e.date)}</span>
                          <span
                            className={`cal-badge ${
                              st === 'เยี่ยมชมเสร็จสิ้น' ? 'cal-badge--done' : 'cal-badge--sched'
                            }`}
                          >
                            {st}
                          </span>
                          <ChevronDown
                            size={16}
                            className={`visit-booking-card__chevron ${open ? 'is-open' : ''}`}
                          />
                        </div>
                        <div className="visit-booking-card__title">{schoolName}</div>
                        <div className="visit-booking-card__sub">{activity}</div>
                      </button>
                      {open && (
                        <div className="visit-booking-card__body visit-booking-card__body--panel">
                          <dl className="visit-booking-card__facts">
                            <div className="visit-booking-card__fact">
                              <dt>
                                <UserRound size={14} aria-hidden /> เจ้าของนัด
                              </dt>
                              <dd>
                                <span
                                  className={
                                    booker.isMe ? 'owner-name--mine' : 'owner-name--other'
                                  }
                                >
                                  {booker.name}
                                </span>
                                {booker.role ? (
                                  <span className="visit-booking-card__role">{booker.role}</span>
                                ) : null}
                              </dd>
                            </div>
                            <div className="visit-booking-card__fact">
                              <dt>
                                <Users size={14} aria-hidden /> สมาชิกทีม
                              </dt>
                              <dd>
                                {teamIds.length === 0 ? (
                                  <span className="text-slate-500">ไม่มีสมาชิกเพิ่ม</span>
                                ) : (
                                  <ul className="m-0 p-0 list-none space-y-1">
                                    {teamIds.map((pid) => {
                                      const p = personLabel(pid);
                                      return (
                                        <li key={pid}>
                                          <span
                                            className={
                                              p.isMe ? 'owner-name--mine' : 'owner-name--other'
                                            }
                                          >
                                            {p.name}
                                          </span>
                                          {p.role ? (
                                            <span className="visit-booking-card__role">
                                              {p.role}
                                            </span>
                                          ) : null}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </dd>
                            </div>
                            <div className="visit-booking-card__fact">
                              <dt>
                                <MapPin size={14} aria-hidden /> ที่ตั้ง
                              </dt>
                              <dd>{location}</dd>
                            </div>
                            <div className="visit-booking-card__fact">
                              <dt>
                                <Phone size={14} aria-hidden /> โทรศัพท์
                              </dt>
                              <dd>{school?.phone || '—'}</dd>
                            </div>
                          </dl>

                          {reasons.length > 1 ? (
                            <p className="text-xs text-slate-600 m-0">
                              เหตุผล: {reasons.join(' · ')}
                            </p>
                          ) : null}

                          <div className="visit-booking-card__score">
                            <div className="visit-booking-card__score-value">
                              {(school?.overallScore ?? 0).toFixed(2)}
                              <span> / 5</span>
                            </div>
                            <span
                              className="ed-badge"
                              style={{ background: schoolStatus.bg, color: schoolStatus.color }}
                            >
                              {schoolStatus.label}
                            </span>
                          </div>

                          {e.notes ? (
                            <p className="visit-booking-card__notes">{e.notes}</p>
                          ) : null}

                          <div className="visit-booking-card__actions">
                            {canCreateReport ? (
                              <Link
                                href={`/reports/new?event_id=${encodeURIComponent(e.id)}${
                                  e.school_id
                                    ? `&school_id=${encodeURIComponent(e.school_id)}`
                                    : ''
                                }&date=${encodeURIComponent(e.date)}`}
                                className="ed-btn ed-btn--primary ed-btn--sm"
                              >
                                <MessageSquarePlus size={14} /> เขียนสรุปรายงาน
                              </Link>
                            ) : null}
                            <Link
                              href={e.school_id ? `/schools/${e.school_id}` : '/schools'}
                              className="ed-btn ed-btn--outline ed-btn--sm"
                            >
                              ดูรายละเอียดโรงเรียน
                            </Link>
                            {canCreateSchedule && isOwner ? (
                              <Link
                                href={`/calendar/edit?id=${encodeURIComponent(e.id)}`}
                                className="ed-btn ed-btn--outline ed-btn--sm"
                              >
                                <Pencil size={14} /> แก้ไขนัดหมาย
                              </Link>
                            ) : null}
                            {(canCreateSchedule && isOwner) ||
                            canCancelAllSchedules ? (
                              <button
                                type="button"
                                className="ed-btn ed-btn--danger ed-btn--sm"
                                disabled={pending}
                                onClick={() => runCancel(e.id)}
                              >
                                <XCircle size={14} /> ยกเลิกนัด
                              </button>
                            ) : null}
                            {isParticipant ? (
                              <button
                                type="button"
                                className="ed-btn ed-btn--outline ed-btn--sm"
                                disabled={pending}
                                onClick={() => runLeave(e.id)}
                              >
                                <LogOut size={14} /> ออกจากนัด
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
                {rangedEvents.length > SCHEDULE_PAGE_SIZE ? (
                  <div className="visit-detail-panel__pager">
                    <span className="text-xs text-slate-500">
                      แสดง {(listPage - 1) * SCHEDULE_PAGE_SIZE + 1}–
                      {Math.min(listPage * SCHEDULE_PAGE_SIZE, rangedEvents.length)} จาก{' '}
                      {rangedEvents.length}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        className="ed-btn ed-btn--outline ed-btn--sm"
                        disabled={listPage <= 1}
                        onClick={() => setListPage((p) => Math.max(1, p - 1))}
                      >
                        ก่อนหน้า
                      </button>
                      <button
                        type="button"
                        className="ed-btn ed-btn--outline ed-btn--sm"
                        disabled={listPage >= totalListPages}
                        onClick={() => setListPage((p) => Math.min(totalListPages, p + 1))}
                      >
                        ถัดไป
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </aside>
        </div>
        ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="ed-section-title text-base m-0">
                รายการนัดหมาย ({rangedEvents.length})
              </h2>
              <p className="text-sm text-slate-500 m-0 mt-1">
                {formatThaiDate(range.from)} – {formatThaiDate(range.to)}
              </p>
            </div>
            {rangedEvents.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="ed-btn ed-btn--outline ed-btn--sm"
                  onClick={expandAllListed}
                >
                  แสดงทั้งหมด
                </button>
                <button
                  type="button"
                  className="ed-btn ed-btn--outline ed-btn--sm"
                  onClick={collapseAllListed}
                >
                  ย่อทั้งหมด
                </button>
              </div>
            ) : null}
          </div>
          {rangedEvents.length === 0 ? (
            <div className="ed-card p-4 text-slate-500 text-sm">ไม่มีนัดหมายในช่วงวันที่นี้</div>
          ) : (
            <div className="visit-detail-panel__list">
              {pagedEvents.map((e) => {
                const open = expandedIds.has(e.id);
                const st = normalizeStatus(e.status_th ?? e.status);
                const school = schools.find((s) => s.id === e.school_id);
                const schoolStatus = statusFromScore(school?.overallScore);
                const booker = personLabel(e.staff_id);
                const isOwner = e.staff_id === currentUserId;
                const isParticipant =
                  !isOwner && (e.participant_ids ?? []).includes(currentUserId);
                const teamIds = [
                  ...new Set(
                    [e.staff_id, ...(e.participant_ids ?? [])].filter(Boolean)
                  ),
                ].filter((id) => id !== e.staff_id);
                const schoolName = e.school_name || school?.name || 'โรงเรียน';
                const activity = normalizeActivity(String(e.activity));
                const reasons =
                  e.visit_reasons?.length ? e.visit_reasons : [activity];
                const location =
                  [school?.district, school?.province || e.province]
                    .filter(Boolean)
                    .join(' · ') || '—';
                return (
                  <article
                    key={e.id}
                    className={`ed-card visit-booking-card visit-booking-card--panel ${
                      open ? 'is-open' : ''
                    } ${isInvolved(e, currentUserId) ? 'visit-booking-card--mine' : 'visit-booking-card--other'}`}
                  >
                    <button
                      type="button"
                      className="visit-booking-card__head visit-booking-card__head--panel"
                      aria-expanded={open}
                      onClick={() => toggleExpand(e.id)}
                    >
                      <div className="visit-booking-card__meta">
                        <span className="visit-booking-card__date">
                          {formatThaiDate(e.date)}
                        </span>
                        <span
                          className={`cal-badge ${
                            st === 'เยี่ยมชมเสร็จสิ้น'
                              ? 'cal-badge--done'
                              : 'cal-badge--sched'
                          }`}
                        >
                          {st}
                        </span>
                        <ChevronDown
                          size={16}
                          className={`visit-booking-card__chevron ${open ? 'is-open' : ''}`}
                        />
                      </div>
                      <div className="visit-booking-card__title">{schoolName}</div>
                      <div className="visit-booking-card__sub">{activity}</div>
                    </button>
                    {open && (
                      <div className="visit-booking-card__body visit-booking-card__body--panel">
                        <dl className="visit-booking-card__facts">
                          <div className="visit-booking-card__fact">
                            <dt>
                              <UserRound size={14} aria-hidden /> เจ้าของนัด
                            </dt>
                            <dd>
                              <span
                                className={
                                  booker.isMe ? 'owner-name--mine' : 'owner-name--other'
                                }
                              >
                                {booker.name}
                              </span>
                              {booker.role ? (
                                <span className="visit-booking-card__role">
                                  {booker.role}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                          <div className="visit-booking-card__fact">
                            <dt>
                              <Users size={14} aria-hidden /> สมาชิกทีม
                            </dt>
                            <dd>
                              {teamIds.length === 0 ? (
                                <span className="text-slate-500">ไม่มีสมาชิกเพิ่ม</span>
                              ) : (
                                <ul className="m-0 p-0 list-none space-y-1">
                                  {teamIds.map((pid) => {
                                    const p = personLabel(pid);
                                    return (
                                      <li key={pid}>
                                        <span
                                          className={
                                            p.isMe
                                              ? 'owner-name--mine'
                                              : 'owner-name--other'
                                          }
                                        >
                                          {p.name}
                                        </span>
                                        {p.role ? (
                                          <span className="visit-booking-card__role">
                                            {p.role}
                                          </span>
                                        ) : null}
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </dd>
                          </div>
                          <div className="visit-booking-card__fact">
                            <dt>
                              <MapPin size={14} aria-hidden /> ที่ตั้ง
                            </dt>
                            <dd>{location}</dd>
                          </div>
                          <div className="visit-booking-card__fact">
                            <dt>
                              <Phone size={14} aria-hidden /> โทรศัพท์
                            </dt>
                            <dd>{school?.phone || '—'}</dd>
                          </div>
                        </dl>
                        {reasons.length > 1 ? (
                          <p className="text-xs text-slate-600 m-0">
                            เหตุผล: {reasons.join(' · ')}
                          </p>
                        ) : null}
                        <div className="visit-booking-card__score">
                          <div className="visit-booking-card__score-value">
                            {(school?.overallScore ?? 0).toFixed(2)}
                            <span> / 5</span>
                          </div>
                          <span
                            className="ed-badge"
                            style={{
                              background: schoolStatus.bg,
                              color: schoolStatus.color,
                            }}
                          >
                            {schoolStatus.label}
                          </span>
                        </div>
                        {e.notes ? (
                          <p className="visit-booking-card__notes">{e.notes}</p>
                        ) : null}
                        <div className="visit-booking-card__actions">
                          {canCreateReport ? (
                            <Link
                              href={`/reports/new?event_id=${encodeURIComponent(e.id)}${
                                e.school_id
                                  ? `&school_id=${encodeURIComponent(e.school_id)}`
                                  : ''
                              }&date=${encodeURIComponent(e.date)}`}
                              className="ed-btn ed-btn--primary ed-btn--sm"
                            >
                              <MessageSquarePlus size={14} /> เขียนสรุปรายงาน
                            </Link>
                          ) : null}
                          <Link
                            href={e.school_id ? `/schools/${e.school_id}` : '/schools'}
                            className="ed-btn ed-btn--outline ed-btn--sm"
                          >
                            ดูรายละเอียดโรงเรียน
                          </Link>
                          {canCreateSchedule && isOwner ? (
                            <Link
                              href={`/calendar/edit?id=${encodeURIComponent(e.id)}`}
                              className="ed-btn ed-btn--outline ed-btn--sm"
                            >
                              <Pencil size={14} /> แก้ไขนัดหมาย
                            </Link>
                          ) : null}
                          {(canCreateSchedule && isOwner) ||
                          canCancelAllSchedules ? (
                            <button
                              type="button"
                              className="ed-btn ed-btn--danger ed-btn--sm"
                              disabled={pending}
                              onClick={() => runCancel(e.id)}
                            >
                              <XCircle size={14} /> ยกเลิกนัด
                            </button>
                          ) : null}
                          {isParticipant ? (
                            <button
                              type="button"
                              className="ed-btn ed-btn--outline ed-btn--sm"
                              disabled={pending}
                              onClick={() => runLeave(e.id)}
                            >
                              <LogOut size={14} /> ออกจากนัด
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              {rangedEvents.length > SCHEDULE_PAGE_SIZE ? (
                <div className="visit-detail-panel__pager">
                  <span className="text-xs text-slate-500">
                    แสดง {(listPage - 1) * SCHEDULE_PAGE_SIZE + 1}–
                    {Math.min(listPage * SCHEDULE_PAGE_SIZE, rangedEvents.length)} จาก{' '}
                    {rangedEvents.length}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      className="ed-btn ed-btn--outline ed-btn--sm"
                      disabled={listPage <= 1}
                      onClick={() => setListPage((p) => Math.max(1, p - 1))}
                    >
                      ก่อนหน้า
                    </button>
                    <button
                      type="button"
                      className="ed-btn ed-btn--outline ed-btn--sm"
                      disabled={listPage >= totalListPages}
                      onClick={() =>
                        setListPage((p) => Math.min(totalListPages, p + 1))
                      }
                    >
                      ถัดไป
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
        )}
      </div>

      {bookDate ? (
        <div
          className="session-idle-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="book-visit-title"
        >
          <div className="session-idle-modal">
            <p id="book-visit-title" className="text-sm text-slate-700 m-0">
              ต้องการนัดหมายวันที่ {formatThaiDate(bookDate)}?
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              <button
                type="button"
                className="ed-btn ed-btn--primary ed-btn--sm"
                onClick={() => {
                  const date = bookDate;
                  setBookDate(null);
                  router.push(`/calendar/new?date=${encodeURIComponent(date)}`);
                }}
              >
                ใช่
              </button>
              <button
                type="button"
                className="ed-btn ed-btn--outline ed-btn--sm"
                onClick={() => setBookDate(null)}
              >
                ไม่
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {cancelId ? (
        <div
          className="session-idle-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-visit-title"
        >
          <div className="session-idle-modal">
            <p id="cancel-visit-title" className="text-sm text-slate-700 m-0">
              ยกเลิกนัดหมายนี้สำหรับทุกคนในทีม?
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              <button
                type="button"
                className="ed-btn ed-btn--primary ed-btn--sm"
                disabled={pending}
                onClick={confirmCancel}
              >
                ใช่
              </button>
              <button
                type="button"
                className="ed-btn ed-btn--outline ed-btn--sm"
                disabled={pending}
                onClick={() => setCancelId(null)}
              >
                ไม่
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
