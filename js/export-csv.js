// Writes the plan as Course Planner's courses.csv: same columns plus `name`
// (Course Planner ignores it), UTF-8 BOM, CRLF lines.
// The other direction is js/import/csv.js. Course Planner's term comments have no place in
// Semester OS, so they can't be written here.

import { TERM_IDS, displayCode, splitKey } from './terms.js';
import { termList } from './model/plan-actions.js';

export const CSV_COLS = ['type', 'where', 'code', 'credits', 'grade', 'expected', 'instructor', 'transfer', 'transfer_for',
  'transfer_from', 'retake_of', 'include_in_gpa', 'comments', 'id', 'equivalents', 'name'];

function cell(v) {
  const s = v == null ? '' : String(v);
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Notes → Course Planner comments: one per line, "[2026-11-29T10:00] text", joined by " || ". */
function comments(notes, at) {
  const stamp = new Date(at).toISOString().slice(0, 16);
  return String(notes || '').split(/\r?\n/).map((x) => x.replace(/\s*\|\|\s*/g, ' / ').trim()).filter(Boolean)
    .map((x) => `[${stamp}] ${x}`).join(' || ');
}

function retakeRef(key) {
  if (!key) return '';
  const { code, term } = splitKey(key);
  return `${displayCode(code)}@${term}`;
}

export function coursesCsv({ courses, pools, settings }, now = Date.now()) {
  const rows = [];
  const add = (o) => rows.push(CSV_COLS.map((c) => cell(o[c])).join(','));
  const setting = (where, code) => { if (code != null && code !== '') add({ type: 'setting', where, code }); };
  setting('fifthYear', !!settings.fifthYear);
  setting('currentSemId', settings.currentTerm);
  setting('target', settings.target);
  setting('gradCredits', settings.gradCredits);
  for (const term of TERM_IDS) {
    for (const c of termList(courses, term)) {
      add({
        type: 'course', where: term, code: displayCode(c.code), credits: c.credits, grade: c.grade, expected: c.expected,
        instructor: c.instructor, transfer: c.transfer ? 'yes' : '', transfer_for: c.transferFor, transfer_from: c.transferFrom,
        retake_of: retakeRef(c.retakeOf), include_in_gpa: c.includeInGpa === false ? 'no' : 'yes',
        comments: comments(c.notes, c.updatedAt || now), equivalents: c.equivalents, name: c.name,
      });
    }
  }
  const list = [...pools.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.title.localeCompare(b.title));
  for (const p of list) {
    const where = `pool:${p.title}`;
    add({ type: 'pool', where });
    for (const c of p.courses) add({ type: 'course', where, code: c.code, credits: c.credits, include_in_gpa: 'yes', name: c.name });
  }
  return `\uFEFF${[CSV_COLS.join(','), ...rows].join('\r\n')}\r\n`;
}
