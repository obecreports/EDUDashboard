'use client';

import { useId, useMemo, useState } from 'react';
import {
  gradeBand,
  gradeLevelsOf,
  summarizeGrades,
  type GradeSeriesPoint,
  type ScholarshipGradeRow,
} from '@/lib/scholarship/grades';

/* Sized for a half-width section card so labels render near 1:1 */
const W = 430;
const H = 210;
const PAD = { left: 32, right: 40, top: 14, bottom: 28 };
/** Y axis: full 4.0 with a tick every 0.5 */
const Y_MAX = 4;
const Y_TICKS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];

function xFor(i: number, n: number): number {
  const inner = W - PAD.left - PAD.right;
  if (n <= 1) return PAD.left + inner / 2;
  return PAD.left + (inner * i) / (n - 1);
}

function yFor(point: number): number {
  const inner = H - PAD.top - PAD.bottom;
  const p = Math.max(0, Math.min(Y_MAX, point));
  return PAD.top + inner * (1 - p / Y_MAX);
}

/** Smooth path through the points (Catmull-Rom converted to cubic Béziers). */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  const yMin = yFor(Y_MAX);
  const yMaxPx = yFor(0);
  const clampY = (y: number) => Math.max(yMin, Math.min(yMaxPx, y));
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function fmtPoint(n: number): string {
  return n.toFixed(2);
}

function GradeChart({ series }: { series: GradeSeriesPoint[] }) {
  const gid = useId().replace(/:/g, '');
  const n = series.length;
  const pts = series.map((s, i) => ({ x: xFor(i, n), y: yFor(s.point), s }));
  const line = smoothPath(pts);
  const baseline = yFor(0);
  const area =
    pts.length > 1
      ? `${line} L ${pts[pts.length - 1].x} ${baseline} L ${pts[0].x} ${baseline} Z`
      : '';
  const labelStep = n > 10 ? 2 : 1;
  const last = pts[pts.length - 1];

  return (
    <svg
      className="gpa-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="แนวโน้มเกรดเฉลี่ยรายภาคเรียน"
    >
      <defs>
        <linearGradient id={`gpa-area-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f766e" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0f766e" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {Y_TICKS.map((t) => (
        <g key={t}>
          <line
            className="gpa-chart__grid"
            x1={PAD.left}
            x2={W - PAD.right + 8}
            y1={yFor(t)}
            y2={yFor(t)}
            strokeDasharray={t === 0 ? undefined : '3 4'}
          />
          <text
            className="gpa-chart__tick"
            x={PAD.left - 8}
            y={yFor(t) + 4}
            textAnchor="end"
          >
            {t.toFixed(1)}
          </text>
        </g>
      ))}

      {area ? <path d={area} fill={`url(#gpa-area-${gid})`} /> : null}
      <path className="gpa-chart__line" d={line} />

      {pts.map(({ x, y, s }, i) => (
        <g key={s.key}>
          <circle cx={x} cy={y} r={5} fill={gradeBand(s.point).color} stroke="#fff" strokeWidth={2}>
            <title>
              {`${s.text}: ${fmtPoint(s.point)}${s.remarks.length ? `\n${s.remarks.join(' / ')}` : ''}`}
            </title>
          </circle>
          {i % labelStep === 0 || i === n - 1 ? (
            <text className="gpa-chart__tick" x={x} y={H - 8} textAnchor="middle">
              {s.label}
            </text>
          ) : null}
        </g>
      ))}

      {last ? (
        <text className="gpa-chart__end" x={last.x + 12} y={last.y + 4}>
          {fmtPoint(last.s.point)}
        </text>
      ) : null}
    </svg>
  );
}

/** เกรดเฉลี่ย card: average, trend vs last term, and a per-term chart (4.0 scale). */
export function StudentGradeCard({ grades }: { grades: ScholarshipGradeRow[] }) {
  const [level, setLevel] = useState('');
  const levels = useMemo(() => gradeLevelsOf(grades), [grades]);
  const summary = useMemo(
    () => summarizeGrades(grades, level || null),
    [grades, level]
  );

  const { average, trend, lastTerm, series, invalidRows } = summary;
  const trendClass =
    trend == null || Math.abs(trend) < 0.005
      ? ''
      : trend > 0
        ? 'gpa-card__chip--up'
        : 'gpa-card__chip--down';
  const trendText =
    trend == null
      ? null
      : `${Math.abs(trend) < 0.005 ? '' : trend > 0 ? '+' : '−'}${Math.abs(trend).toFixed(2)}`;

  return (
    <div className="gpa-card">
      <div className="gpa-card__top">
        <h3 className="gpa-card__label">เกรดเฉลี่ย</h3>
        {levels.length > 0 ? (
          <select
            className="form-input text-sm gpa-card__select"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            aria-label="เลือกชั้นเรียน"
          >
            <option value="">ทุกชั้นปี / ทุกเทอม</option>
            {levels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {average == null || !lastTerm ? (
        <p className="gpa-card__empty">ยังไม่มีข้อมูลเกรด</p>
      ) : (
        <>
          <p className="gpa-card__big">{fmtPoint(average)}</p>

          <div className="gpa-card__trendrow">
            {trendText ? (
              <span className={`gpa-card__chip ${trendClass}`}>{trendText}</span>
            ) : null}
            <span className="gpa-card__since">
              {trendText
                ? `หลัง ${lastTerm.text}`
                : `มีข้อมูล 1 ภาคเรียน (${lastTerm.text}) ยังไม่มีเทอมก่อนหน้าให้เทียบ`}
            </span>
          </div>

          <p className="gpa-card__meta">
            <span>
              เทอมล่าสุด <b>{lastTerm.text}</b>
            </span>
            <span>
              เกรดเฉลี่ยเทอม <b>{fmtPoint(lastTerm.point)}</b> ({gradeBand(lastTerm.point).labelTh})
            </span>
            <span>
              <b>{series.length}</b> ภาคเรียน
            </span>
          </p>
          {invalidRows > 0 ? (
            <p className="gpa-card__note">
              มี {invalidRows} รายการที่อ่านค่าเกรดไม่ได้ จึงไม่นำมาคำนวณ
            </p>
          ) : null}

          <GradeChart series={series} />
        </>
      )}
    </div>
  );
}
