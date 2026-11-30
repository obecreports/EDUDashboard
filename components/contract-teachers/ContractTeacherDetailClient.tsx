'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { updateContractTeacherAction } from '@/app/actions/contract-teachers';
import type { ContractTeacher } from '@/lib/contract-teachers/types';
import type { ContractTeacherFieldKey } from '@/lib/contract-teachers/field-meta';
import {
  contractTeacherStatusLabel,
  isContractTeacherInactive,
} from '@/lib/contract-teachers/status';
import { formatThaiDate, formatThaiYearMonth } from '@/lib/format/date';

type DraftPeriod = {
  id: string;
  start_period: string;
  end_period: string;
  test1: string;
  test2: string;
};

function toDraftPeriods(t: ContractTeacher): DraftPeriod[] {
  return t.periods.map((p) => ({
    id: p.id,
    start_period: p.start_period ?? '',
    end_period: p.end_period ?? '',
    test1: p.test1 ?? '',
    test2: p.test2 ?? '',
  }));
}

function periodLabel(start: string, end: string, _index: number): string {
  if (!start && !end) return 'ไม่ระบุช่วงสัญญา';
  const s = start ? formatThaiDate(start) : '—';
  const e = end ? formatThaiDate(end) : 'ปัจจุบัน';
  return `${s} ถึง ${e}`;
}

function monthText(ym: string): string {
  return ym ? formatThaiYearMonth(ym.slice(0, 7)) : '—';
}

export function ContractTeacherDetailClient({
  teacher: initial,
  visibleKeys,
  editableKeys,
  canEdit,
}: {
  teacher: ContractTeacher;
  visibleKeys: ContractTeacherFieldKey[];
  editableKeys: ContractTeacherFieldKey[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [saving, startSave] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [scalars, setScalars] = useState({
    full_name: initial.full_name,
    degree_1: initial.degree_1 ?? '',
    degree_2: initial.degree_2 ?? '',
    status: initial.status,
    resign_date: initial.resign_date ?? '',
    remark: initial.remark ?? '',
  });
  const [periods, setPeriods] = useState<DraftPeriod[]>(() => toDraftPeriods(initial));
  const [deleted, setDeleted] = useState<string[]>([]);
  const newSeq = useRef(0);

  const visible = useMemo(() => new Set(visibleKeys), [visibleKeys]);
  const editable = useMemo(() => new Set(editableKeys), [editableKeys]);
  const canSee = (k: ContractTeacherFieldKey) => visible.has(k);
  const canChange = (k: ContractTeacherFieldKey) => editing && editable.has(k);

  useEffect(() => {
    if (editing) return;
    setScalars({
      full_name: initial.full_name,
      degree_1: initial.degree_1 ?? '',
      degree_2: initial.degree_2 ?? '',
      status: initial.status,
      resign_date: initial.resign_date ?? '',
      remark: initial.remark ?? '',
    });
    setPeriods(toDraftPeriods(initial));
    setDeleted([]);
  }, [initial, editing]);

  const inactive = isContractTeacherInactive(scalars.status, scalars.resign_date);

  // Rows with blank start/end (tests only) belong to Testing; history lists dated rows,
  // but shows every row while editing so blank rows can still be completed or removed.
  const historyRows = editing
    ? periods
    : periods.filter((p) => p.start_period || p.end_period);

  const showTeacher =
    canSee('full_name') ||
    canSee('degree_1') ||
    canSee('degree_2') ||
    canSee('school') ||
    canSee('status') ||
    canSee('resign_date') ||
    canSee('remark');
  const showHistory = canSee('start_period') || canSee('end_period');
  const showTesting = canSee('test1') || canSee('test2');

  const setS = (k: keyof typeof scalars, v: string) =>
    setScalars((p) => ({ ...p, [k]: v }));
  const setP = (id: string, k: keyof DraftPeriod, v: string) =>
    setPeriods((list) => list.map((p) => (p.id === id ? { ...p, [k]: v } : p)));

  const addPeriod = () => {
    newSeq.current += 1;
    setPeriods((list) => [
      {
        id: `new-${newSeq.current}`,
        start_period: '',
        end_period: '',
        test1: '',
        test2: '',
      },
      ...list,
    ]);
  };

  const removePeriod = (id: string) => {
    setPeriods((list) => list.filter((p) => p.id !== id));
    if (!id.startsWith('new-')) setDeleted((d) => [...d, id]);
  };

  const cancelEdit = () => {
    setEditing(false);
    setErr(null);
    setMsg(null);
  };

  const save = () => {
    setErr(null);
    setMsg(null);
    const scalarPayload: Record<string, string> = {};
    for (const k of [
      'full_name',
      'degree_1',
      'degree_2',
      'status',
      'resign_date',
      'remark',
    ] as const) {
      if (editable.has(k)) scalarPayload[k] = scalars[k];
    }
    const payload = {
      scalars: scalarPayload,
      periods: periods.map((p) => ({
        id: p.id,
        start_period: p.start_period,
        end_period: p.end_period,
        test1: p.test1,
        test2: p.test2,
      })),
      deleted_period_ids: deleted,
    };
    startSave(async () => {
      const res = await updateContractTeacherAction(initial.id, payload);
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setEditing(false);
      setMsg('บันทึกข้อมูลเรียบร้อยแล้ว');
      router.refresh();
    });
  };

  const field = (label: string, node: React.ReactNode) => (
    <div className="border-b border-slate-100 py-2">
      <dt className="text-xs text-slate-500 m-0">{label}</dt>
      <dd className="m-0 font-medium">{node}</dd>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <Link
          href="/contract-teachers"
          className="text-sm text-tm-blue font-semibold underline"
        >
          ← กลับรายการครูอัตรจ้าง
        </Link>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <button
                  type="button"
                  className="ed-btn ed-btn--primary inline-flex items-center gap-1.5"
                  disabled={saving}
                  onClick={save}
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
            )}
          </div>
        ) : null}
      </div>

      {msg ? (
        <div className="ed-card p-3 text-sm text-tm-blue bg-tm-blue-50">{msg}</div>
      ) : null}
      {err ? (
        <div className="ed-card p-3 text-sm text-rose-700 bg-rose-50">{err}</div>
      ) : null}

      {/* 1. Teacher detail */}
      {showTeacher ? (
        <section className="ed-card p-5 space-y-3" data-section="teacher">
          <h2 className="ed-section-title m-0 text-lg">ข้อมูลครู</h2>
          <dl className="grid gap-2 sm:grid-cols-2 m-0">
            {canSee('full_name')
              ? field(
                  'ชื่อ-นามสกุล',
                  canChange('full_name') ? (
                    <input
                      className="form-input text-sm w-full"
                      value={scalars.full_name}
                      onChange={(e) => setS('full_name', e.target.value)}
                    />
                  ) : (
                    scalars.full_name || '—'
                  )
                )
              : null}
            {canSee('degree_1') || canSee('degree_2')
              ? field(
                  'วุฒิการศึกษา',
                  canChange('degree_1') || canChange('degree_2') ? (
                    <div className="grid gap-1.5">
                      {canSee('degree_1') ? (
                        <input
                          className="form-input text-sm w-full"
                          placeholder="วุฒิ 1"
                          disabled={!canChange('degree_1')}
                          value={scalars.degree_1}
                          onChange={(e) => setS('degree_1', e.target.value)}
                        />
                      ) : null}
                      {canSee('degree_2') ? (
                        <input
                          className="form-input text-sm w-full"
                          placeholder="วุฒิ 2 (ถ้ามี)"
                          disabled={!canChange('degree_2')}
                          value={scalars.degree_2}
                          onChange={(e) => setS('degree_2', e.target.value)}
                        />
                      ) : null}
                    </div>
                  ) : scalars.degree_1 || scalars.degree_2 ? (
                    <>
                      {canSee('degree_1') && scalars.degree_1 ? (
                        <div>{scalars.degree_1}</div>
                      ) : null}
                      {canSee('degree_2') && scalars.degree_2 ? (
                        <div>{scalars.degree_2}</div>
                      ) : null}
                    </>
                  ) : (
                    '—'
                  )
                )
              : null}
            {canSee('school')
              ? field(
                  'โรงเรียน',
                  initial.school_id ? (
                    <Link
                      href={`/schools/${initial.school_id}`}
                      className="text-tm-blue underline"
                    >
                      {initial.school || initial.school_id}
                    </Link>
                  ) : (
                    initial.school || '—'
                  )
                )
              : null}
            {canSee('status')
              ? field(
                  'สถานะ',
                  canChange('status') ? (
                    <input
                      className="form-input text-sm w-full"
                      value={scalars.status}
                      onChange={(e) => setS('status', e.target.value)}
                    />
                  ) : (
                    contractTeacherStatusLabel(scalars.status, scalars.resign_date) || '—'
                  )
                )
              : null}
            {inactive && canSee('resign_date')
              ? field(
                  'วันที่ลาออก',
                  canChange('resign_date') ? (
                    <input
                      type="date"
                      className="form-input text-sm"
                      value={scalars.resign_date}
                      onChange={(e) => setS('resign_date', e.target.value)}
                    />
                  ) : scalars.resign_date ? (
                    formatThaiDate(scalars.resign_date)
                  ) : (
                    '—'
                  )
                )
              : null}
            {inactive && canSee('remark')
              ? field(
                  'หมายเหตุ',
                  canChange('remark') ? (
                    <textarea
                      className="form-input text-sm w-full"
                      rows={2}
                      value={scalars.remark}
                      onChange={(e) => setS('remark', e.target.value)}
                    />
                  ) : (
                    scalars.remark || '—'
                  )
                )
              : null}
          </dl>
        </section>
      ) : null}

      {/* 2. Employment history */}
      {showHistory ? (
        <section className="ed-card p-5 space-y-3" data-section="history">
          <div className="flex items-center justify-between gap-2">
            <h2 className="ed-section-title m-0 text-lg">ประวัติการจ้างงาน</h2>
            {canChange('start_period') ? (
              <button
                type="button"
                className="ed-btn ed-btn--outline inline-flex items-center gap-1.5 text-sm"
                onClick={addPeriod}
              >
                <Plus size={14} />
                เพิ่มช่วงสัญญา
              </button>
            ) : null}
          </div>
          {historyRows.length === 0 ? (
            <p className="text-sm text-slate-500 m-0">ไม่มีข้อมูล</p>
          ) : (
            <ul className="m-0 p-0 list-none grid gap-2">
              {historyRows.map((p, i) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-2"
                >
                  {editing &&
                  (canChange('start_period') || canChange('end_period')) ? (
                    <>
                      <label className="text-xs text-slate-500 flex items-center gap-1">
                        เริ่ม
                        <input
                          type="date"
                          className="form-input text-sm"
                          disabled={!canChange('start_period')}
                          value={p.start_period}
                          onChange={(e) => setP(p.id, 'start_period', e.target.value)}
                        />
                      </label>
                      <span className="text-slate-500">ถึง</span>
                      <label className="text-xs text-slate-500 flex items-center gap-1">
                        สิ้นสุด
                        <input
                          type="date"
                          className="form-input text-sm"
                          disabled={!canChange('end_period')}
                          value={p.end_period}
                          onChange={(e) => setP(p.id, 'end_period', e.target.value)}
                        />
                      </label>
                      {canChange('start_period') ? (
                        <button
                          type="button"
                          className="ed-btn ed-btn--outline inline-flex items-center gap-1 text-sm ml-auto"
                          onClick={() => removePeriod(p.id)}
                          aria-label="ลบช่วงสัญญา"
                        >
                          <Trash2 size={14} />
                          ลบ
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <span className="font-medium">
                      {periodLabel(p.start_period, p.end_period, i)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* 3. Testing */}
      {showTesting ? (
        <section className="ed-card p-5 space-y-3" data-section="testing">
          <h2 className="ed-section-title m-0 text-lg">ผลการทดสอบ</h2>
          {periods.length === 0 ? (
            <p className="text-sm text-slate-500 m-0">ไม่มีข้อมูล</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left">
                    <th className="p-2">ช่วงสัญญา</th>
                    <th className="p-2">การทดสอบครั้งที่ 1</th>
                    <th className="p-2">การทดสอบครั้งที่ 2</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p, i) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="p-2">
                        {showHistory
                          ? periodLabel(p.start_period, p.end_period, i)
                          : `ช่วงที่ ${periods.length - i}`}
                      </td>
                      {(['test1', 'test2'] as const).map((k) => (
                        <td key={k} className="p-2">
                          {!canSee(k) ? (
                            '—'
                          ) : canChange(k) ? (
                            <input
                              type="month"
                              className="form-input text-sm"
                              value={p[k].slice(0, 7)}
                              onChange={(e) => setP(p.id, k, e.target.value)}
                            />
                          ) : (
                            monthText(p[k])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
