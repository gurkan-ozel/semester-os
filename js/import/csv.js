// Reads Course Planner's courses.csv (read-only: the file is never written).
// Handles a UTF-8 BOM, comma or semicolon separators (Turkish Excel), quoted fields with
// commas, quotes and line breaks inside them.

import { isTerm, normCode } from '../terms.js';

export class ImportError extends Error {}

export const LETTERS = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'];
const OTHER_GRADES = ['P', 'S', 'U', 'W', 'I'];

export function cleanGrade(g) {
  const v = String(g || '').trim().toUpperCase();
  return LETTERS.includes(v) || OTHER_GRADES.includes(v) ? v : '';
}

/** Splits CSV text into rows of strings. */
export function parseCSV(text) {
  let s = String(text || '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const firstLine = s.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') {
      quoted = true;
    } else if (c === delim) {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

/**
 * → { courses: [{code, term, credits, grade, expected, instructor, transfer, transferFor, transferFrom,
 *               retakeOf, includeInGpa, notes}],
 *     settings: {currentSemId?, target?, gradCredits?, fifthYear?},
 *     pools: [{title, courses: [{code, credits}]}], warnings: [] }
 */
export function parseCoursesCsv(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new ImportError('The file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  if (col('type') < 0 || col('where') < 0 || col('code') < 0) {
    throw new ImportError("This doesn't look like Course Planner's courses.csv (no type/where/code columns).");
  }
  const get = (r, name) => { const i = col(name); return i < 0 ? '' : String(r[i] ?? '').trim(); };
  const courses = [];
  const settings = {};
  const warnings = [];
  const seen = new Set();
  const pools = new Map(); // title → {title, courses: [{code, credits}]}
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const type = get(r, 'type').toLowerCase();
    if (type === 'setting') {
      const name = get(r, 'where');
      const v = get(r, 'code');
      if (name === 'currentSemId' && isTerm(v)) settings.currentSemId = v;
      if (name === 'target' && Number.isFinite(parseFloat(v))) settings.target = parseFloat(v);
      if (name === 'gradCredits' && Number.isFinite(parseFloat(v))) settings.gradCredits = parseFloat(v);
      if (name === 'fifthYear') settings.fifthYear = v.toLowerCase() === 'true';
      continue;
    }
    const where = get(r, 'where');
    if (type === 'pool' && where.startsWith('pool:')) {
      const title = where.slice(5).trim();
      if (title && !pools.has(title)) pools.set(title, { title, courses: [] });
      continue;
    }
    if (type !== 'course') continue;
    if (where.startsWith('pool:')) { // a course in a requirement pool (not placed in a term)
      const title = where.slice(5).trim();
      const raw = get(r, 'code');
      if (!title || !raw) continue;
      if (!pools.has(title)) pools.set(title, { title, courses: [] });
      const credits = parseFloat(get(r, 'credits').replace(',', '.'));
      const pool = pools.get(title);
      if (!pool.courses.some((c) => normCode(c.code) === normCode(raw))) {
        const name = get(r, 'name').slice(0, 80);
        pool.courses.push({ code: raw.slice(0, 40), credits: Number.isFinite(credits) && credits >= 0 ? credits : 3, ...(name ? { name } : {}) });
      }
      continue;
    }
    const term = where;
    const code = normCode(get(r, 'code'));
    if (!isTerm(term) || !code) { skipped++; continue; }
    const key = `${code}@${term}`;
    if (seen.has(key)) { warnings.push(`${code} appears twice in ${term}; the first row was kept.`); continue; }
    seen.add(key);
    const credits = parseFloat(get(r, 'credits').replace(',', '.'));
    const retake = get(r, 'retake_of');
    const at = retake.lastIndexOf('@');
    courses.push({
      code,
      term,
      credits: Number.isFinite(credits) && credits >= 0 ? credits : 3,
      grade: cleanGrade(get(r, 'grade')),
      expected: cleanGrade(get(r, 'expected')),
      instructor: get(r, 'instructor').slice(0, 60),
      transfer: get(r, 'transfer').toLowerCase() === 'yes',
      transferFor: get(r, 'transfer_for').slice(0, 40),
      transferFrom: get(r, 'transfer_from').slice(0, 60),
      equivalents: get(r, 'equivalents').slice(0, 80),
      name: get(r, 'name').slice(0, 80),
      retakeOf: at > 0 && isTerm(retake.slice(at + 1)) ? `${normCode(retake.slice(0, at))}@${retake.slice(at + 1)}` : '',
      includeInGpa: get(r, 'include_in_gpa').toLowerCase() !== 'no',
      notes: get(r, 'comments').split(' || ').map((x) => x.replace(/^\[[^\]]*\]\s*/, '').trim()).filter(Boolean).join('\n').slice(0, 1000),
    });
  }
  if (skipped) warnings.push(`${skipped} course row(s) without a term or code were skipped.`);
  if (!courses.length) throw new ImportError('No courses were found in the file.');
  return { courses, settings, pools: [...pools.values()], warnings };
}
