'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { ScholarshipStudent } from '@/lib/mock/scholarship-students';
import { SCHOLARSHIP_OUTSIDE_PROJECT_PROVINCE } from '@/lib/scholarship/labels';

export type ScholarshipOverseerOption = {
  id: string;
  name: string;
  provinces: string[];
};

type StatusFilter = '' | 'กำลังศึกษา' | 'พ้นสภาพ';

export function ScholarshipStudentsClient({
  students,
  canModify,
  overseers = [],
}: {
  students: ScholarshipStudent[];
  canModify: boolean;
  overseers?: ScholarshipOverseerOption[];
}) {
  const [q, setQ] = useState('');
  const [province, setProvince] = useState('');
  const [overseerId, setOverseerId] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');

  const provinces = useMemo(() => {
    const set = new Set(
      students.map((s) => s.province).filter((p): p is string => Boolean(p))
    );
    const hasOther = set.delete(SCHOLARSHIP_OUTSIDE_PROJECT_PROVINCE);
    const sorted = [...set].sort((a, b) => a.localeCompare(b, 'th'));
    if (hasOther) sorted.push(SCHOLARSHIP_OUTSIDE_PROJECT_PROVINCE);
    return sorted;
  }, [students]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const overseer = overseers.find((o) => o.id === overseerId);
    const overseerProvinces = overseer ? new Set(overseer.provinces) : null;
    return students.filter((s) => {
      if (province && s.province !== province) return false;
      if (overseerProvinces && !overseerProvinces.has(s.province)) return false;
      if (status && s.status !== status) return false;
      if (!needle) return true;
      return (
        s.full_name.toLowerCase().includes(needle) ||
        s.school_name.toLowerCase().includes(needle) ||
        s.scholarship_type.toLowerCase().includes(needle) ||
        s.id.toLowerCase().includes(needle)
      );
    });
  }, [students, q, province, overseerId, overseers, status]);

  const clearFilters = () => {
    setQ('');
    setProvince('');
    setOverseerId('');
    setStatus('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="grid gap-1 text-sm font-semibold">
          ค้นหา
          <input
            className="form-input min-w-[14rem]"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ชื่อ / โรงเรียน / ประเภททุน"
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
          องคมนตรี
          <select
            className="form-input"
            value={overseerId}
            onChange={(e) => setOverseerId(e.target.value)}
          >
            <option value="">ทั้งหมด</option>
            {overseers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          สถานะ
          <select
            className="form-input"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
          >
            <option value="">ทั้งหมด</option>
            <option value="กำลังศึกษา">กำลังศึกษา</option>
            <option value="พ้นสภาพ">พ้นสภาพ</option>
          </select>
        </label>
        <button
          type="button"
          className="ed-btn ed-btn--outline ed-btn--sm"
          onClick={clearFilters}
        >
          ล้างตัวกรอง
        </button>
        {canModify ? (
          <span className="text-xs text-tm-blue font-semibold pb-2">
            สิทธิ์แก้ไข
          </span>
        ) : null}
      </div>

      <div className="ed-card overflow-x-auto">
        <table className="w-full text-sm scholarship-students-table">
          <thead>
            <tr className="bg-slate-50 text-left">
              <th className="p-3">ชื่อ</th>
              <th className="p-3">ชั้น</th>
              <th className="p-3">โรงเรียน</th>
              <th className="p-3">จังหวัด</th>
              <th className="p-3">ประเภททุน</th>
              <th className="p-3">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-4 text-slate-500">
                  ไม่พบข้อมูล
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="p-3 font-medium">
                    <Link
                      href={`/scholarship-students/${s.id}`}
                      className="text-tm-blue font-semibold underline"
                    >
                      {[s.name_prefix, s.full_name].filter(Boolean).join(' ')}
                    </Link>
                  </td>
                  <td className="p-3">{s.grade_level}</td>
                  <td className="p-3">{s.school_name}</td>
                  <td className="p-3">{s.province || '—'}</td>
                  <td className="p-3">{s.scholarship_type}</td>
                  <td className="p-3">{s.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500 m-0">
        แสดง {filtered.length} จาก {students.length} คน
      </p>
    </div>
  );
}
