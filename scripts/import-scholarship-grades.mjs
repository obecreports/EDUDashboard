#!/usr/bin/env node
/**
 * Import scholarship student grades from Excel / CSV.
 *
 * Prerequisites:
 *   - Migration 049_scholarship_grades.sql applied
 *   - Students already imported (student_id must exist in scholarship_students.id)
 *   - .env.local with NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or anon)
 *
 * Usage:
 *   node scripts/import-scholarship-grades.mjs --file "C:/Webapp/ConED_DB/scholarship_grades.xlsx" [--wipe] [--dry-run]
 *
 * Headers: student_id, full_name, grade_level, grade_year, term, school_name, grade, Remark
 *   - grade is either a 4.0-scale grade (0-4) or a 0-100 score; both are stored as given
 *   - Rows with an unknown student_id, or a grade that is not a number between 0 and 100, are skipped
 *
 * Re-running without --wipe replaces the grades of every student that appears in the file.
 */

import { createClient } from '@supabase/supabase-js';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadEnvLocal() {
  try {
    const raw = await fs.readFile(path.join(ROOT, '.env.local'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      const key = t.slice(0, i).trim();
      let val = t.slice(i + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    /* optional */
  }
}

function applyLocalTlsRelax() {
  if (
    process.env.CONED_RELAX_TLS === '1' ||
    process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'
  ) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    console.log('  TLS: NODE_TLS_REJECT_UNAUTHORIZED=0 (local relax)');
  }
}

function errMsg(e) {
  if (!e) return 'unknown error';
  if (typeof e === 'string') return e;
  const parts = [e.message || String(e)];
  if (e.cause?.message) parts.push(`cause: ${e.cause.message}`);
  if (e.details) parts.push(String(e.details));
  if (e.hint) parts.push(String(e.hint));
  return parts.join(' | ');
}

function parseArgs(argv) {
  const out = { file: null, wipe: false, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file') out.file = argv[++i];
    else if (a === '--wipe') out.wipe = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

/** Cell value, header match is case-insensitive. */
function cell(row, ...keys) {
  for (const k of keys) {
    if (row[k] != null && String(row[k]).trim() !== '') return String(row[k]).trim();
    const hit = Object.keys(row).find(
      (rk) => rk.trim().toLowerCase() === k.toLowerCase()
    );
    if (hit != null && row[hit] != null && String(row[hit]).trim() !== '') {
      return String(row[hit]).trim();
    }
  }
  return '';
}

function textOrNull(v) {
  const t = String(v ?? '').trim();
  return t.length ? t : null;
}

/** "3.5", "78", "78%", "3,5" -> number, otherwise null */
function parseGrade(raw) {
  const t = String(raw ?? '')
    .trim()
    .replace('%', '')
    .replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

async function fetchAllStudentIds(supabase) {
  const ids = new Set();
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('scholarship_students')
      .select('id')
      .range(from, from + page - 1);
    if (error) throw new Error(`read scholarship_students: ${errMsg(error)}`);
    for (const r of data ?? []) ids.add(String(r.id));
    if (!data || data.length < page) break;
  }
  return ids;
}

async function main() {
  await loadEnvLocal();
  applyLocalTlsRelax();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.file) {
    console.log(`Usage:
  node scripts/import-scholarship-grades.mjs --file "C:/Webapp/ConED_DB/scholarship_grades.xlsx" [--wipe] [--dry-run]

Options:
  --wipe      Delete all scholarship_grades first
  --dry-run   Parse and report without writing`);
    process.exit(opts.help ? 0 : 1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error(
      'Missing NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) in .env.local'
    );
    process.exit(1);
  }
  console.log(`  Supabase: ${url}`);
  console.log(`  Key: ${process.env.SUPABASE_SERVICE_ROLE_KEY ? 'service_role' : 'anon'}`);

  const file = path.resolve(opts.file);
  try {
    await fs.access(file);
  } catch {
    console.error(`File not found: ${file}`);
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`\n== read ${file} ==`);
  const wb = XLSX.readFile(file);
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error(`File has no sheets: ${file}`);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '', raw: true });
  console.log(`  sheet: ${sheetName}, rows: ${rows.length}`);

  const studentIds = await fetchAllStudentIds(supabase);
  console.log(`  students in database: ${studentIds.size}`);

  const notes = [];
  const payloads = [];
  const seen = new Set();
  let ge4 = 0;
  let score100 = 0;
  rows.forEach((row, i) => {
    const excelRow = i + 2;
    const student_id = cell(row, 'student_id', 'id');
    if (!student_id) return notes.push(`row ${excelRow}: missing student_id`);
    if (!studentIds.has(student_id)) {
      return notes.push(`row ${excelRow}: student_id ${student_id} not in scholarship_students — skipped`);
    }
    const gradeRaw = cell(row, 'grade');
    const grade = parseGrade(gradeRaw);
    if (grade == null) {
      return notes.push(`row ${excelRow}: grade "${gradeRaw}" is not a number (${student_id}) — skipped`);
    }
    if (grade < 0 || grade > 100) {
      return notes.push(`row ${excelRow}: grade ${grade} outside 0-100 (${student_id}) — skipped`);
    }
    const grade_year = textOrNull(cell(row, 'grade_year', 'year'));
    const term = textOrNull(cell(row, 'term'));
    const grade_level = textOrNull(cell(row, 'grade_level'));
    const k = [student_id, grade_level, grade_year, term, grade].join('|');
    if (seen.has(k)) {
      return notes.push(`row ${excelRow}: exact duplicate row for ${student_id} — skipped`);
    }
    seen.add(k);
    if (grade <= 4) ge4 += 1;
    else score100 += 1;
    payloads.push({
      student_id,
      full_name: textOrNull(cell(row, 'full_name')),
      grade_level,
      grade_year,
      term,
      school_name: textOrNull(cell(row, 'school_name')),
      grade,
      remark: textOrNull(cell(row, 'Remark')),
    });
  });
  console.log(`  grades read as 4.0 scale (0-4): ${ge4} · read as 0-100 score (>4): ${score100}`);

  if (opts.wipe) {
    console.log('\n== wipe ==');
    if (opts.dryRun) {
      console.log('  (dry-run) would DELETE scholarship_grades');
    } else {
      const { error } = await supabase.from('scholarship_grades').delete().gt('id', 0);
      if (error) throw new Error(`delete scholarship_grades: ${errMsg(error)}`);
      console.log('  deleted scholarship_grades');
    }
  }

  console.log(`\n== import grades ${payloads.length} ==`);
  let res = { ok: payloads.length, fail: 0, failures: [] };
  if (opts.dryRun) {
    console.log(
      `  (dry-run) sample: ${payloads
        .slice(0, 3)
        .map((p) => `${p.student_id} ${p.grade_level ?? '-'} ${p.grade_year ?? '-'}/${p.term ?? '-'} = ${p.grade}`)
        .join(' · ')}`
    );
  } else {
    // Replace the grades of every student present in the file, then insert all rows.
    const ids = [...new Set(payloads.map((p) => p.student_id))];
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase
        .from('scholarship_grades')
        .delete()
        .in('student_id', ids.slice(i, i + 200));
      if (error) throw new Error(`replace grades: ${errMsg(error)}`);
    }
    res = { ok: 0, fail: 0, failures: [] };
    for (let i = 0; i < payloads.length; i += 200) {
      const chunk = payloads.slice(i, i + 200);
      const { error } = await supabase.from('scholarship_grades').insert(chunk);
      if (!error) {
        res.ok += chunk.length;
        continue;
      }
      for (const row of chunk) {
        const retry = await supabase.from('scholarship_grades').insert(row);
        if (retry.error) {
          res.fail += 1;
          res.failures.push(`${row.student_id}: ${retry.error.message}`);
        } else {
          res.ok += 1;
        }
      }
    }
  }

  console.log('\n== summary ==');
  console.log(`  rows in file:  ${rows.length}`);
  console.log(`  imported ok:   ${res.ok} · fail ${res.fail} · notes ${notes.length}`);
  for (const [label, list] of [
    ['notes', notes],
    ['failures', res.failures],
  ]) {
    if (!list.length) continue;
    console.log(`  ${label}:`);
    for (const s of list.slice(0, 30)) console.log(`    - ${s}`);
    if (list.length > 30) console.log(`    … +${list.length - 30} more`);
  }
  if (opts.dryRun) console.log('\n(dry-run: no DB writes)');
  console.log('\nDone.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
