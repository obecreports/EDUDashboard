#!/usr/bin/env node
/**
 * Import contract teachers (2 tables) from Excel / CSV.
 *
 * Prerequisites:
 *   - Migration 047_contract_teachers.sql applied
 *   - .env.local with NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or anon)
 *
 * Usage:
 *   node scripts/import-contract-teachers.mjs --teachers "C:/Webapp/ConED_DB/contract_teachers.xlsx" --periods "C:/Webapp/ConED_DB/contract_teacher_periods.xlsx" [--wipe] [--dry-run]
 *
 * Table 1 headers: ID, full_name, degree_1, degree_2, province, school, school_ID, Status, ResignDate, Remark
 * Table 2 headers: ID, start_period, end_period, Test1, Test2
 *   - Table 2 ID maps to Table 1 ID
 *   - Table 1 school_ID maps to School_Basic.school_id
 *   - Test1 / Test2 are month + year (stored as first day of that month)
 *   - Dates accept Thai / Christian years, DD/MM/YYYY, YYYY-MM-DD, Excel dates,
 *     and month-year forms (MM/YYYY, YYYY-MM, "มีนาคม 2568", "Mar 2025")
 *
 * Period rows may have blank start_period / end_period as long as Test1 or Test2 has a value.
 * Re-running without --wipe updates teachers by ID and replaces the periods of every
 * teacher that appears in the periods file.
 */

import { createClient } from '@supabase/supabase-js';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];
const THAI_MONTHS_ABBR = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];
const EN_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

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
  const out = { teachers: null, periods: null, wipe: false, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--teachers') out.teachers = argv[++i];
    else if (a === '--periods') out.periods = argv[++i];
    else if (a === '--wipe') out.wipe = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

/** Raw cell value (keeps Date / number), header match is case-insensitive. */
function rawCell(row, ...keys) {
  for (const k of keys) {
    if (row[k] != null && String(row[k]).trim() !== '') return row[k];
    const hit = Object.keys(row).find(
      (rk) => rk.trim().toLowerCase() === k.toLowerCase()
    );
    if (hit != null && row[hit] != null && String(row[hit]).trim() !== '') {
      return row[hit];
    }
  }
  return '';
}

function cell(row, ...keys) {
  const v = rawCell(row, ...keys);
  return v === '' ? '' : String(v).trim();
}

function textOrNull(v) {
  const t = String(v ?? '').trim();
  return t.length ? t : null;
}

function parseSchoolId(raw) {
  const t = String(raw ?? '').trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function toCe(year) {
  let y = Number(year);
  if (y < 100) y += y >= 50 ? 1900 : 2000; // 2-digit year
  if (y >= 2400) y -= 543;
  return y;
}

function validYmd(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function monthIndexFromName(name) {
  const n = String(name).trim().toLowerCase().replace(/\.$/, '');
  let i = THAI_MONTHS.findIndex((x) => x === name.trim() || x.startsWith(name.trim()));
  if (i >= 0) return i;
  i = THAI_MONTHS_ABBR.findIndex(
    (x) => x === name.trim() || x.replace(/\./g, '') === name.trim().replace(/\./g, '')
  );
  if (i >= 0) return i;
  i = EN_MONTHS.findIndex((x) => n.startsWith(x));
  return i;
}

function excelSerialToYmd(n) {
  // Excel 1900 date system
  const ms = Math.round((n - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Parse a full date or month-year into { y, m, d|null } (CE).
 * d === null means only month + year were provided.
 */
function parseDateParts(input) {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    // xlsx cellDates yields UTC-midnight-ish dates; read with UTC parts
    return {
      y: input.getUTCFullYear(),
      m: input.getUTCMonth() + 1,
      d: input.getUTCDate(),
    };
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    if (input > 20000 && input < 80000) {
      const [y, m, d] = excelSerialToYmd(input).split('-').map(Number);
      return { y, m, d };
    }
    return null;
  }
  const raw = String(input ?? '').trim();
  if (!raw) return null;

  // YYYY-MM-DD
  let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const y = toCe(m[1]);
    return validYmd(y, +m[2], +m[3]) ? { y, m: +m[2], d: +m[3] } : null;
  }
  // YYYY-MM
  m = raw.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) {
    const y = toCe(m[1]);
    return +m[2] >= 1 && +m[2] <= 12 ? { y, m: +m[2], d: null } : null;
  }
  // DD/MM/YYYY
  m = raw.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) {
    const y = toCe(m[3]);
    return validYmd(y, +m[2], +m[1]) ? { y, m: +m[2], d: +m[1] } : null;
  }
  // MM/YYYY
  m = raw.match(/^(\d{1,2})[/\-.](\d{4})$/);
  if (m) {
    const y = toCe(m[2]);
    return +m[1] >= 1 && +m[1] <= 12 ? { y, m: +m[1], d: null } : null;
  }
  // DD Month YYYY (Thai/English)
  m = raw.match(/^(\d{1,2})[-\s/]+([ก-๙A-Za-z.]+)[-\s/]+(\d{2,4})$/u);
  if (m) {
    const mi = monthIndexFromName(m[2]);
    const y = toCe(m[3]);
    return mi >= 0 && validYmd(y, mi + 1, +m[1]) ? { y, m: mi + 1, d: +m[1] } : null;
  }
  // Month YYYY (Thai/English)
  m = raw.match(/^([ก-๙A-Za-z.]+)[-\s/]+(\d{2,4})$/u);
  if (m) {
    const mi = monthIndexFromName(m[1]);
    if (mi >= 0) return { y: toCe(m[2]), m: mi + 1, d: null };
  }
  return null;
}

/** Full date column -> YYYY-MM-DD (month-year input becomes the 1st). */
function parseDate(input) {
  const p = parseDateParts(input);
  if (!p) return null;
  return `${p.y}-${pad(p.m)}-${pad(p.d ?? 1)}`;
}

/** Month-year column -> first day of that month. */
function parseMonthYear(input) {
  const p = parseDateParts(input);
  if (!p) return null;
  return `${p.y}-${pad(p.m)}-01`;
}

function readTableRows(filePath) {
  const wb = XLSX.readFile(filePath, { cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error(`File has no sheets: ${filePath}`);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
    defval: '',
    raw: true,
  });
  return { sheetName, rows };
}

async function upsertInChunks(supabase, table, rows, onConflict, chunkSize = 100) {
  let ok = 0;
  let fail = 0;
  const failures = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (!error) {
      ok += chunk.length;
      continue;
    }
    console.error(`  FAIL ${table} chunk ${i}: ${errMsg(error)}`);
    for (const row of chunk) {
      const retry = await supabase.from(table).upsert(row, { onConflict });
      if (retry.error) {
        failures.push(`${row.id ?? row.teacher_id}: ${retry.error.message}`);
        fail += 1;
      } else {
        ok += 1;
      }
    }
  }
  return { ok, fail, failures };
}

async function main() {
  await loadEnvLocal();
  applyLocalTlsRelax();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.teachers || !opts.periods) {
    console.log(`Usage:
  node scripts/import-contract-teachers.mjs --teachers "C:/Webapp/ConED_DB/contract_teachers.xlsx" --periods "C:/Webapp/ConED_DB/contract_teacher_periods.xlsx" [--wipe] [--dry-run]

Options:
  --wipe      Delete all contract_teacher_periods + contract_teachers first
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

  for (const f of [opts.teachers, opts.periods]) {
    try {
      await fs.access(path.resolve(f));
    } catch {
      console.error(`File not found: ${path.resolve(f)}`);
      process.exit(1);
    }
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ---- read teachers ----
  console.log(`\n== read teachers ${opts.teachers} ==`);
  const tFile = readTableRows(path.resolve(opts.teachers));
  console.log(`  sheet: ${tFile.sheetName}, rows: ${tFile.rows.length}`);

  const teacherSkips = [];
  const teacherPayloads = [];
  const teacherIds = new Set();
  tFile.rows.forEach((row, i) => {
    const excelRow = i + 2;
    const id = cell(row, 'ID');
    const full_name = cell(row, 'full_name', 'fullname', 'name');
    if (!id) return teacherSkips.push(`row ${excelRow}: missing ID`);
    if (!full_name) return teacherSkips.push(`row ${excelRow}: missing full_name (${id})`);
    if (teacherIds.has(id)) return teacherSkips.push(`row ${excelRow}: duplicate ID ${id}`);
    const resignRaw = rawCell(row, 'ResignDate', 'resign_date');
    const resign = parseDate(resignRaw);
    if (String(resignRaw).trim() && !resign) {
      teacherSkips.push(`row ${excelRow}: unreadable ResignDate "${resignRaw}" (${id}) — imported blank`);
    }
    teacherIds.add(id);
    teacherPayloads.push({
      id,
      full_name,
      degree_1: textOrNull(cell(row, 'degree_1')),
      degree_2: textOrNull(cell(row, 'degree_2')),
      province: textOrNull(cell(row, 'province')),
      school: textOrNull(cell(row, 'school')),
      school_id: parseSchoolId(cell(row, 'school_ID')),
      status: textOrNull(cell(row, 'Status')),
      resign_date: resign,
      remark: textOrNull(cell(row, 'Remark')),
    });
  });

  // ---- read periods ----
  console.log(`\n== read periods ${opts.periods} ==`);
  const pFile = readTableRows(path.resolve(opts.periods));
  console.log(`  sheet: ${pFile.sheetName}, rows: ${pFile.rows.length}`);

  const periodSkips = [];
  const periodPayloads = [];
  const periodKeys = new Set();
  pFile.rows.forEach((row, i) => {
    const excelRow = i + 2;
    const teacher_id = cell(row, 'ID');
    if (!teacher_id) return periodSkips.push(`row ${excelRow}: missing ID`);
    if (!teacherIds.has(teacher_id)) {
      return periodSkips.push(`row ${excelRow}: ID ${teacher_id} not in teachers import`);
    }
    const startRaw = rawCell(row, 'start_period');
    const endRaw = rawCell(row, 'end_period');
    const t1Raw = rawCell(row, 'Test1');
    const t2Raw = rawCell(row, 'Test2');
    const start_period = parseDate(startRaw);
    const end_period = parseDate(endRaw);
    const test1 = parseMonthYear(t1Raw);
    const test2 = parseMonthYear(t2Raw);
    // Rows may have blank start/end but still carry Test1/Test2 — keep them.
    // Skip only rows with nothing readable in any of the four columns.
    if (!start_period && !end_period && !test1 && !test2) {
      return periodSkips.push(
        `row ${excelRow}: no readable start_period / end_period / Test1 / Test2 (${teacher_id}) — skipped`
      );
    }
    if (String(startRaw).trim() && !start_period) {
      periodSkips.push(`row ${excelRow}: unreadable start_period "${startRaw}" (${teacher_id}) — imported blank`);
    }
    if (String(endRaw).trim() && !end_period) {
      periodSkips.push(`row ${excelRow}: unreadable end_period "${endRaw}" (${teacher_id}) — imported blank`);
    }
    if (String(t1Raw).trim() && !test1) {
      periodSkips.push(`row ${excelRow}: unreadable Test1 "${t1Raw}" (${teacher_id}) — imported blank`);
    }
    if (String(t2Raw).trim() && !test2) {
      periodSkips.push(`row ${excelRow}: unreadable Test2 "${t2Raw}" (${teacher_id}) — imported blank`);
    }
    // Only an exact repeat of the same row is a duplicate.
    const k = [teacher_id, start_period, end_period, test1, test2].join('|');
    if (periodKeys.has(k)) {
      return periodSkips.push(`row ${excelRow}: exact duplicate period row for ${teacher_id}`);
    }
    periodKeys.add(k);
    periodPayloads.push({ teacher_id, start_period, end_period, test1, test2 });
  });

  // ---- school_ID check ----
  try {
    const { data } = await supabase.from('School_Basic').select('school_id');
    if (data?.length) {
      const known = new Set(data.map((r) => String(r.school_id)));
      const unknown = teacherPayloads.filter(
        (t) => t.school_id != null && !known.has(String(t.school_id))
      );
      const blank = teacherPayloads.filter((t) => t.school_id == null);
      if (unknown.length) {
        console.log(`\n  WARN: ${unknown.length} teacher(s) have school_ID not found in School_Basic:`);
        for (const t of unknown.slice(0, 20)) console.log(`    - ${t.id} → ${t.school_id}`);
      }
      if (blank.length) console.log(`  WARN: ${blank.length} teacher(s) have no school_ID`);
    }
  } catch {
    /* optional check */
  }

  if (opts.wipe) {
    console.log('\n== wipe ==');
    if (opts.dryRun) {
      console.log('  (dry-run) would DELETE contract_teacher_periods, contract_teachers');
    } else {
      const a = await supabase.from('contract_teacher_periods').delete().gt('id', 0);
      if (a.error) throw new Error(`delete periods: ${errMsg(a.error)}`);
      const b = await supabase.from('contract_teachers').delete().neq('id', '');
      if (b.error) throw new Error(`delete teachers: ${errMsg(b.error)}`);
      console.log('  deleted contract_teacher_periods, contract_teachers');
    }
  }

  console.log(`\n== import teachers ${teacherPayloads.length} ==`);
  let tRes = { ok: teacherPayloads.length, fail: 0, failures: [] };
  if (opts.dryRun) {
    console.log(
      `  (dry-run) sample: ${teacherPayloads
        .slice(0, 3)
        .map((t) => `${t.id}/${t.status ?? '-'}/school=${t.school_id ?? 'null'}`)
        .join(' · ')}`
    );
  } else {
    tRes = await upsertInChunks(supabase, 'contract_teachers', teacherPayloads, 'id');
  }

  console.log(`\n== import periods ${periodPayloads.length} ==`);
  let pRes = { ok: periodPayloads.length, fail: 0, failures: [] };
  if (opts.dryRun) {
    console.log(
      `  (dry-run) sample: ${periodPayloads
        .slice(0, 3)
        .map((p) => `${p.teacher_id} ${p.start_period ?? '-'}→${p.end_period ?? '-'} t1=${p.test1 ?? '-'} t2=${p.test2 ?? '-'}`)
        .join(' · ')}`
    );
    const blankDates = periodPayloads.filter((p) => !p.start_period && !p.end_period);
    console.log(`  (dry-run) rows with blank start/end kept: ${blankDates.length}`);
  } else {
    // Rows with blank start_period cannot be matched by an upsert key, so replace
    // the periods of every teacher present in the periods file, then insert all rows.
    const ids = [...new Set(periodPayloads.map((p) => p.teacher_id))];
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase
        .from('contract_teacher_periods')
        .delete()
        .in('teacher_id', ids.slice(i, i + 200));
      if (error) throw new Error(`replace periods: ${errMsg(error)}`);
    }
    pRes = { ok: 0, fail: 0, failures: [] };
    for (let i = 0; i < periodPayloads.length; i += 200) {
      const chunk = periodPayloads.slice(i, i + 200);
      const { error } = await supabase.from('contract_teacher_periods').insert(chunk);
      if (!error) {
        pRes.ok += chunk.length;
        continue;
      }
      for (const row of chunk) {
        const retry = await supabase.from('contract_teacher_periods').insert(row);
        if (retry.error) {
          pRes.fail += 1;
          pRes.failures.push(`${row.teacher_id}: ${retry.error.message}`);
        } else {
          pRes.ok += 1;
        }
      }
    }
  }

  console.log('\n== summary ==');
  console.log(`  teachers rows:   ${tFile.rows.length}`);
  console.log(`  teachers ok:     ${tRes.ok} · fail ${tRes.fail} · notes ${teacherSkips.length}`);
  console.log(`  periods rows:    ${pFile.rows.length}`);
  console.log(`  periods ok:      ${pRes.ok} · fail ${pRes.fail} · notes ${periodSkips.length}`);
  for (const [label, list] of [
    ['teacher notes', teacherSkips],
    ['period notes', periodSkips],
    ['teacher failures', tRes.failures],
    ['period failures', pRes.failures],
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
