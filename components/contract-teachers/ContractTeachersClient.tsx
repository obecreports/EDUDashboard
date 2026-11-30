'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { ContractTeacher } from '@/lib/contract-teachers/types';
import { contractTeacherStatusLabel } from '@/lib/contract-teachers/status';
import { formatThaiDate, formatThaiYearMonth } from '@/lib/format/date';

function currentPeriodText(t: ContractTeacher): string {
  const p = t.periods.find((x) => x.start_period || x.end_period);
  if (!p) return '—';
  const s = p.start_period ? formatThaiDate(p.start_period) : '—';
  const e = p.end_period ? formatThaiDate(p.end_period) : 'ปัจจุบัน';
  return `${s} – ${e}`;
}

function latestTestText(t: ContractTeacher): string {
  const p = t.periods.find((x) => x.test1 || x.test2);
  if (!p) return '—';
  const parts = [p.test1, p.test2]
    .filter((v): v is string => Boolean(v))
    .map((v) => formatThaiYearMonth(v.slice(0, 7)));
  return parts.length ? parts.join(' · ') : '—';
}

export function ContractTeachersClient({
  teachers,
}: {
  teachers: ContractTeacher[];
}) {
  const [q, setQ] = useState('');
  const [province, setProvince] = useState('');
  const [status, setStatus] = useState('');

  const provinces = useMemo(
    () =>
      [...new Set(teachers.map((t) => t.province).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'th')
      ),
    [teachers]
  );
  const statuses = useMemo(
    () =>
      [
        ...new Set(
          teachers
            .map((t) => contractTeacherStatusLabel(t.status, t.resign_date))
            .filter(Boolean)
        ),
      ].sort((a, b) =>
        a.localeCompare(b, 'th')
      ),
    [teachers]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return teachers.filter((t) => {
      if (province && t.province !== province) return false;
      if (status && contractTeacherStatusLabel(t.status, t.resign_date) !== status) return false;
      if (!needle) return true;
      return (
        t.full_name.toLowerCase().includes(needle) ||
        t.school.toLowerCase().includes(needle) ||
        (t.degree_1 ?? '').toLowerCase().includes(needle) ||
        (t.degree_2 ?? '').toLowerCase().includes(needle) ||
        t.id.toLowerCase().includes(needle)
      );
    });
  }, [teachers, q, province, status]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="grid gap-1 text-sm font-semibold">
          ค้นหา
          <input
            className="form-input min-w-[14rem]"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ชื่อ / โรงเรียน / วุฒิ / รหัส"
          />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          จังหวัด
          <select
            className="form-input"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
          >
            <option value="">ทั้งหมด</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          สถานะ
          <select
            className="form-input"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">ทั้งหมด</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ed-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 text-left">
              <th className="p-3">ชื่อ</th>
              <th className="p-3">วุฒิการศึกษา</th>
              <th className="p-3">โรงเรียน</th>
              <th className="p-3">จังหวัด</th>
              <th className="p-3">ช่วงสัญญาล่าสุด</th>
              <th className="p-3">การทดสอบล่าสุด</th>
              <th className="p-3">สถานะ</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-4 text-slate-500">
                  ไม่พบข้อมูล
                </td>
              </tr>
            ) : (
              filtered.map((t) => (
                <tr key={t.id} className="border-t border-slate-100 align-top">
                  <td className="p-3 font-medium">{t.full_name}</td>
                  <td className="p-3">
                    {t.degree_1 || t.degree_2 ? (
                      <>
                        {t.degree_1 ? <div>{t.degree_1}</div> : null}
                        {t.degree_2 ? <div>{t.degree_2}</div> : null}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="p-3">{t.school || '—'}</td>
                  <td className="p-3">{t.province || '—'}</td>
                  <td className="p-3">{currentPeriodText(t)}</td>
                  <td className="p-3">{latestTestText(t)}</td>
                  <td className="p-3">
                    {contractTeacherStatusLabel(t.status, t.resign_date) || '—'}
                  </td>
                  <td className="p-3 text-right">
                    <Link
                      href={`/contract-teachers/${t.id}`}
                      className="text-tm-blue font-semibold underline"
                    >
                      ดูรายละเอียด
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500 m-0">
        แสดง {filtered.length} จาก {teachers.length} คน
      </p>
    </div>
  );
}
