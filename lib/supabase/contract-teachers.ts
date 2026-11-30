import { createAnonClient } from '@/lib/supabase/anon';
import type {
  ContractTeacher,
  ContractTeacherPeriod,
} from '@/lib/contract-teachers/types';

const PAGE = 1000;

type SchoolMeta = { province: string; school_name: string };

function text(v: unknown): string | undefined {
  if (v == null) return undefined;
  const t = String(v).trim();
  return t.length ? t : undefined;
}

function ymd(v: unknown): string | undefined {
  const t = text(v);
  return t ? t.slice(0, 10) : undefined;
}

function ym(v: unknown): string | undefined {
  const t = text(v);
  return t ? t.slice(0, 7) : undefined;
}

function mapPeriod(row: Record<string, unknown>): ContractTeacherPeriod {
  return {
    id: String(row.id),
    start_period: ymd(row.start_period),
    end_period: ymd(row.end_period),
    test1: ym(row.test1),
    test2: ym(row.test2),
  };
}

/** Newest first; rows with blank start/end sort by their test month instead. */
function periodSortKey(p: ContractTeacherPeriod): string {
  return p.start_period ?? p.end_period ?? p.test2 ?? p.test1 ?? '';
}

function sortPeriods(list: ContractTeacherPeriod[]): ContractTeacherPeriod[] {
  return [...list].sort((a, b) =>
    periodSortKey(b).localeCompare(periodSortKey(a))
  );
}

function mapTeacher(
  row: Record<string, unknown>,
  periods: ContractTeacherPeriod[],
  schoolMap: Map<string, SchoolMeta>
): ContractTeacher {
  const sid = row.school_id != null ? String(row.school_id) : '';
  const meta = sid ? schoolMap.get(sid) : undefined;
  return {
    id: String(row.id),
    full_name: text(row.full_name) || '—',
    degree_1: text(row.degree_1),
    degree_2: text(row.degree_2),
    province: text(row.province) || meta?.province || '',
    school: text(row.school) || meta?.school_name || '',
    school_id: sid,
    status: text(row.status) || '',
    resign_date: ymd(row.resign_date),
    remark: text(row.remark),
    periods: sortPeriods(periods),
  };
}

async function fetchSchoolMetaMap(): Promise<Map<string, SchoolMeta>> {
  const map = new Map<string, SchoolMeta>();
  try {
    const supabase = createAnonClient();
    const { data, error } = await supabase
      .from('School_Basic')
      .select('school_id, school_name, province_name');
    if (error || !data) return map;
    for (const row of data as unknown as Record<string, unknown>[]) {
      if (row.school_id == null) continue;
      map.set(String(row.school_id), {
        province: text(row.province_name) || '',
        school_name: text(row.school_name) || '',
      });
    }
  } catch {
    /* ignore */
  }
  return map;
}

/** Page through a table so results above the 1,000-row API cap are complete. */
async function fetchAllRows(
  table: string,
  build: (q: ReturnType<ReturnType<typeof createAnonClient>['from']>) => any
): Promise<Record<string, unknown>[]> {
  const supabase = createAnonClient();
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(supabase.from(table)).range(
      from,
      from + PAGE - 1
    );
    if (error || !data) break;
    out.push(...(data as Record<string, unknown>[]));
    if (data.length < PAGE) break;
  }
  return out;
}

async function fetchPeriodsByTeacherIds(
  ids: string[]
): Promise<Map<string, ContractTeacherPeriod[]>> {
  const map = new Map<string, ContractTeacherPeriod[]>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return map;
  try {
    const supabase = createAnonClient();
    const chunkSize = 200;
    for (let i = 0; i < unique.length; i += chunkSize) {
      const chunk = unique.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from('contract_teacher_periods')
        .select('*')
        .in('teacher_id', chunk)
        .order('start_period', { ascending: false });
      if (error || !data) continue;
      for (const row of data as unknown as Record<string, unknown>[]) {
        const tid = String(row.teacher_id);
        const list = map.get(tid) ?? [];
        list.push(mapPeriod(row));
        map.set(tid, list);
      }
    }
  } catch {
    /* ignore */
  }
  return map;
}

async function fetchAllPeriods(): Promise<Map<string, ContractTeacherPeriod[]>> {
  const map = new Map<string, ContractTeacherPeriod[]>();
  try {
    const rows = await fetchAllRows('contract_teacher_periods', (q) =>
      q.select('*').order('id', { ascending: true })
    );
    for (const row of rows) {
      const tid = String(row.teacher_id);
      const list = map.get(tid) ?? [];
      list.push(mapPeriod(row));
      map.set(tid, list);
    }
  } catch {
    /* ignore */
  }
  return map;
}

export async function fetchContractTeachers(): Promise<ContractTeacher[]> {
  try {
    const [rows, periodMap, schoolMap] = await Promise.all([
      fetchAllRows('contract_teachers', (q) =>
        q.select('*').order('full_name', { ascending: true })
      ),
      fetchAllPeriods(),
      fetchSchoolMetaMap(),
    ]);
    return rows.map((r) =>
      mapTeacher(r, periodMap.get(String(r.id)) ?? [], schoolMap)
    );
  } catch {
    return [];
  }
}

export async function fetchContractTeacherById(
  id: string
): Promise<ContractTeacher | null> {
  const tid = id.trim();
  if (!tid) return null;
  try {
    const supabase = createAnonClient();
    const [{ data, error }, schoolMap, periodMap] = await Promise.all([
      supabase.from('contract_teachers').select('*').eq('id', tid).maybeSingle(),
      fetchSchoolMetaMap(),
      fetchPeriodsByTeacherIds([tid]),
    ]);
    if (error || !data) return null;
    return mapTeacher(
      data as unknown as Record<string, unknown>,
      periodMap.get(tid) ?? [],
      schoolMap
    );
  } catch {
    return null;
  }
}

export async function fetchContractTeachersBySchoolId(
  schoolId: string | number
): Promise<ContractTeacher[]> {
  const n = Number(String(schoolId).trim());
  if (!Number.isFinite(n)) return [];
  try {
    const supabase = createAnonClient();
    const [{ data, error }, schoolMap] = await Promise.all([
      supabase
        .from('contract_teachers')
        .select('*')
        .eq('school_id', n)
        .order('full_name', { ascending: true }),
      fetchSchoolMetaMap(),
    ]);
    if (error || !data) return [];
    const rows = data as unknown as Record<string, unknown>[];
    const periodMap = await fetchPeriodsByTeacherIds(rows.map((r) => String(r.id)));
    return rows.map((r) =>
      mapTeacher(r, periodMap.get(String(r.id)) ?? [], schoolMap)
    );
  } catch {
    return [];
  }
}

export type ContractTeacherPeriodWrite = {
  /** Existing DB id (numeric string) updates; anything else inserts */
  id: string;
  patch: {
    start_period?: string | null;
    end_period?: string | null;
    test1?: string | null;
    test2?: string | null;
  };
};

export async function updateContractTeacherInDb(
  teacherId: string,
  scalarPatch: Record<string, string | number | null>,
  periodWrites: ContractTeacherPeriodWrite[] = [],
  deletePeriodIds: string[] = []
): Promise<{ ok: true } | { ok: false; error: string }> {
  const tid = teacherId.trim();
  if (!tid) return { ok: false, error: 'ไม่พบรหัสครูอัตราจ้าง' };

  try {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const now = new Date().toISOString();

    if (Object.keys(scalarPatch).length > 0) {
      const { data, error } = await supabase
        .from('contract_teachers')
        .update({ ...scalarPatch, updated_at: now })
        .eq('id', tid)
        .select('id')
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!data) {
        return {
          ok: false,
          error:
            'บันทึกข้อมูลครูอัตราจ้างไม่สำเร็จ (ไม่พบรายการหรือไม่มีสิทธิ์อัปเดตในฐานข้อมูล — ตรวจ migration 047)',
        };
      }
    }

    for (const raw of deletePeriodIds) {
      const pid = Number(raw);
      if (!Number.isInteger(pid)) continue;
      const { error } = await supabase
        .from('contract_teacher_periods')
        .delete()
        .eq('id', pid)
        .eq('teacher_id', tid);
      if (error) return { ok: false, error: error.message };
    }

    for (const w of periodWrites) {
      if (Object.keys(w.patch).length === 0) continue;
      const pid = /^\d+$/.test(w.id) ? Number(w.id) : null;
      if (pid != null) {
        const { error } = await supabase
          .from('contract_teacher_periods')
          .update({ ...w.patch, updated_at: now })
          .eq('id', pid)
          .eq('teacher_id', tid);
        if (error) return { ok: false, error: error.message };
      } else {
        const { error } = await supabase
          .from('contract_teacher_periods')
          .insert({ teacher_id: tid, ...w.patch });
        if (error) return { ok: false, error: error.message };
      }
    }

    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'บันทึกข้อมูลครูอัตราจ้างไม่สำเร็จ',
    };
  }
}
