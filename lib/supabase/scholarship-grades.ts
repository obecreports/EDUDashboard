import { createAnonClient } from '@/lib/supabase/anon';
import { summarizeGrades, type ScholarshipGradeRow } from '@/lib/scholarship/grades';

const PAGE = 1000;
const ID_CHUNK = 100;

function text(v: unknown): string | undefined {
  if (v == null) return undefined;
  const t = String(v).trim();
  return t.length ? t : undefined;
}

function mapGrade(row: Record<string, unknown>): ScholarshipGradeRow | null {
  const grade = typeof row.grade === 'number' ? row.grade : Number(row.grade);
  if (!Number.isFinite(grade)) return null;
  return {
    id: String(row.id),
    student_id: String(row.student_id),
    grade_level: text(row.grade_level),
    grade_year: text(row.grade_year),
    term: text(row.term),
    school_name: text(row.school_name),
    grade,
    remark: text(row.remark),
  };
}

/** All grade rows for the given students (paged past the 1,000-row API cap). */
async function fetchGradesForStudents(ids: string[]): Promise<ScholarshipGradeRow[]> {
  const out: ScholarshipGradeRow[] = [];
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return out;
  try {
    const supabase = createAnonClient();
    for (let i = 0; i < unique.length; i += ID_CHUNK) {
      const chunk = unique.slice(i, i + ID_CHUNK);
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('scholarship_grades')
          .select('*')
          .in('student_id', chunk)
          .order('id', { ascending: true })
          .range(from, from + PAGE - 1);
        if (error || !data) break;
        for (const row of data as unknown as Record<string, unknown>[]) {
          const g = mapGrade(row);
          if (g) out.push(g);
        }
        if (data.length < PAGE) break;
      }
    }
  } catch {
    /* table missing / network: show no grades */
  }
  return out;
}

export async function fetchScholarshipGradesByStudentId(
  studentId: string
): Promise<ScholarshipGradeRow[]> {
  return fetchGradesForStudents([studentId]);
}

/** Average grade point (4.0 scale) per student; students without readable grades are absent. */
export async function fetchGradeAveragesByStudentIds(
  ids: string[]
): Promise<Map<string, number>> {
  const rows = await fetchGradesForStudents(ids);
  const byStudent = new Map<string, ScholarshipGradeRow[]>();
  for (const r of rows) {
    const list = byStudent.get(r.student_id) ?? [];
    list.push(r);
    byStudent.set(r.student_id, list);
  }
  const out = new Map<string, number>();
  for (const [id, list] of byStudent) {
    const { average } = summarizeGrades(list);
    if (average != null) out.set(id, average);
  }
  return out;
}
