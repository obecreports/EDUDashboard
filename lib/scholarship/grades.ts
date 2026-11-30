/**
 * Scholarship student grades: one stored `grade` per student per year/term.
 * The database holds either a 4.0-scale grade or a 0-100 score; everything shown in the
 * app is on the 4.0 scale. All functions here are pure so they can be tested directly.
 */

export type ScholarshipGradeRow = {
  id: string;
  student_id: string;
  grade_level?: string;
  grade_year?: string;
  term?: string;
  school_name?: string;
  /** As stored: 4.0-scale grade (0-4) or 0-100 score */
  grade: number;
  remark?: string;
};

export type GradeBand = {
  /** Grade point on the 4.0 scale */
  point: number;
  /** Lowest 0-100 score that earns this point */
  minScore: number;
  rangeLabel: string;
  labelTh: string;
  labelEn: string;
  color: string;
};

/** Thai grade bands, highest first. */
export const GRADE_BANDS: readonly GradeBand[] = [
  { point: 4, minScore: 80, rangeLabel: '80 – 100', labelTh: 'ดีเยี่ยม', labelEn: 'Excellent', color: '#10B981' },
  { point: 3.5, minScore: 75, rangeLabel: '75 – 79', labelTh: 'ดีมาก', labelEn: 'Very Good', color: '#22C55E' },
  { point: 3, minScore: 70, rangeLabel: '70 – 74', labelTh: 'ดี', labelEn: 'Good', color: '#0EA5E9' },
  { point: 2.5, minScore: 65, rangeLabel: '65 – 69', labelTh: 'ค่อนข้างดี', labelEn: 'Fairly Good', color: '#3B82F6' },
  { point: 2, minScore: 60, rangeLabel: '60 – 64', labelTh: 'ปานกลาง', labelEn: 'Fair', color: '#F59E0B' },
  { point: 1.5, minScore: 55, rangeLabel: '55 – 59', labelTh: 'พอใช้', labelEn: 'Poor', color: '#F97316' },
  { point: 1, minScore: 50, rangeLabel: '50 – 54', labelTh: 'ผ่านเกณฑ์ขั้นต่ำ', labelEn: 'Pass', color: '#EA580C' },
  { point: 0, minScore: 0, rangeLabel: '0 – 49', labelTh: 'ต่ำกว่าเกณฑ์', labelEn: 'Fail', color: '#EF4444' },
];

/** Highest value still read as a 4.0-scale grade; anything above is a 0-100 score. */
export const MAX_GRADE_POINT = 4;

/** Convert a 0-100 score to a 4.0 grade point (score >= threshold). */
export function scoreToGradePoint(score: number): number {
  for (const band of GRADE_BANDS) {
    if (score >= band.minScore) return band.point;
  }
  return 0;
}

export type NormalizedGrade = {
  /** Grade point on the 4.0 scale */
  point: number;
  /** Which scale the stored value was read as */
  scale: 'gpa' | 'score';
  raw: number;
};

function parseGradeNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const t = String(raw ?? '')
    .trim()
    .replace('%', '')
    .replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Read a stored grade of either scale as a 4.0 grade point.
 * - 0 to 4      -> already a 4.0-scale grade, kept as is
 * - above 4..100 -> a score, converted through GRADE_BANDS
 * - negative, above 100, blank or not a number -> null (ignored)
 * A score of 0-4 out of 100 is read as a grade because the two scales overlap there.
 */
export function normalizeGrade(raw: unknown): NormalizedGrade | null {
  const n = parseGradeNumber(raw);
  if (n == null || n < 0 || n > 100) return null;
  if (n <= MAX_GRADE_POINT) return { point: n, scale: 'gpa', raw: n };
  return { point: scoreToGradePoint(n), scale: 'score', raw: n };
}

/** Band whose range contains a 4.0 value (a value between bands falls into the lower band). */
export function gradeBand(point: number): GradeBand {
  for (const band of GRADE_BANDS) {
    if (point >= band.point) return band;
  }
  return GRADE_BANDS[GRADE_BANDS.length - 1];
}

/** Gregorian or Buddhist (or 2-digit) year text -> Buddhist year, or null. */
export function toBuddhistYear(year: unknown): number | null {
  const n = parseInt(String(year ?? '').replace(/\D/g, ''), 10);
  if (!Number.isFinite(n)) return null;
  if (n >= 2400) return n;
  if (n >= 1900 && n < 2200) return n + 543;
  if (n >= 0 && n < 100) return 2500 + n;
  return null;
}

/** Term text -> term number (1, 2, 3), or 0 when unknown. */
export function parseTerm(term: unknown): number {
  const raw = String(term ?? '').trim();
  if (!raw) return 0;
  if (raw.includes('ต้น')) return 1;
  if (raw.includes('ปลาย')) return 2;
  const n = parseInt(raw.replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Chart label like `66/1` */
export function termLabel(year: unknown, term: unknown): string {
  const by = toBuddhistYear(year);
  const t = parseTerm(term);
  if (by == null && !t) return '—';
  const yy = by == null ? '—' : String(by % 100).padStart(2, '0');
  return `${yy}/${t || '—'}`;
}

/** Explanation text like `2568 ภาคเรียนที่ 2` */
export function termText(year: unknown, term: unknown): string {
  const by = toBuddhistYear(year);
  const t = parseTerm(term);
  const parts: string[] = [];
  if (by != null) parts.push(String(by));
  if (t) parts.push(`ภาคเรียนที่ ${t}`);
  return parts.length ? parts.join(' ') : 'ไม่ระบุภาคเรียน';
}

export function termSortKey(year: unknown, term: unknown): number {
  return (toBuddhistYear(year) ?? 0) * 10 + parseTerm(term);
}

export type GradeSeriesPoint = {
  key: number;
  label: string;
  text: string;
  /** Mean grade point of the rows in that year/term (4.0 scale) */
  point: number;
  rowCount: number;
  remarks: string[];
};

export type GradeSummary = {
  /** Mean of the term grade points in the selection; null without valid rows */
  average: number | null;
  /** average minus the average without the last term; null with fewer than 2 terms */
  trend: number | null;
  lastTerm: GradeSeriesPoint | null;
  series: GradeSeriesPoint[];
  /** Rows ignored because their grade could not be read */
  invalidRows: number;
};

/** Distinct grade levels (ม.1, ม.2, ...) in natural Thai order. */
export function gradeLevelsOf(rows: ScholarshipGradeRow[]): string[] {
  const set = new Set<string>();
  for (const r of rows) {
    const g = (r.grade_level ?? '').trim();
    if (g) set.add(g);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
}

/**
 * Summarise grades, optionally for one grade level. Rows are grouped per year/term
 * (a term with several rows is averaged), so the average counts each term once.
 */
export function summarizeGrades(
  rows: ScholarshipGradeRow[],
  gradeLevel?: string | null
): GradeSummary {
  const groups = new Map<
    number,
    { year: string | undefined; term: string | undefined; points: number[]; remarks: string[] }
  >();
  let invalidRows = 0;
  for (const r of rows) {
    if (gradeLevel && (r.grade_level ?? '').trim() !== gradeLevel) continue;
    const n = normalizeGrade(r.grade);
    if (!n) {
      invalidRows += 1;
      continue;
    }
    const key = termSortKey(r.grade_year, r.term);
    const g = groups.get(key) ?? {
      year: r.grade_year,
      term: r.term,
      points: [],
      remarks: [],
    };
    g.points.push(n.point);
    if (r.remark?.trim()) g.remarks.push(r.remark.trim());
    groups.set(key, g);
  }

  const series: GradeSeriesPoint[] = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, g]) => ({
      key,
      label: termLabel(g.year, g.term),
      text: termText(g.year, g.term),
      point: g.points.reduce((s, p) => s + p, 0) / g.points.length,
      rowCount: g.points.length,
      remarks: g.remarks,
    }));

  const mean = (list: GradeSeriesPoint[]) =>
    list.length ? list.reduce((s, p) => s + p.point, 0) / list.length : null;

  const average = mean(series);
  const before = mean(series.slice(0, -1));
  const trend = average != null && before != null ? average - before : null;

  return {
    average,
    trend,
    lastTerm: series.length ? series[series.length - 1] : null,
    series,
    invalidRows,
  };
}
