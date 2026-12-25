// Courses: one document per course and term, keyed "ECON301@SO2".

import { courseKey, displayCode, normCode, splitKey } from '../terms.js';
import { LETTERS } from '../import/csv.js';

export const PALETTE = ['#0d9c8b', '#6a58e6', '#ff6589', '#f0a500', '#3576dd', '#ff8a3d', '#8a5cd6', '#2f9e55'];

/**
 * Merges courses read from courses.csv into the existing ones without deleting anything.
 * Credits, grades, instructor and GPA flags follow the CSV, but a blank CSV field never wipes
 * a value already here (e.g. an instructor typed in Semester OS). Colour is kept.
 * Returns only the documents that changed.
 */
export function mergeCourses(existing, imported, now = Date.now(), { mode = 'csv' } = {}) {
  const writes = [];
  let added = 0;
  let updated = 0;
  let used = existing.size;
  for (const c of imported) {
    const key = courseKey(c.code, c.term);
    const old = existing.get(key);
    const next = {
      key,
      code: c.code,
      term: c.term,
      name: c.name || (old && old.name) || '',
      credits: c.credits,
      grade: c.grade || (old && old.grade) || '',
      expected: c.expected || (old && old.expected) || '',
      instructor: c.instructor || (old && old.instructor) || '',
      transfer: !!c.transfer,
      transferFor: c.transferFor || (old && old.transferFor) || '',
      transferFrom: c.transferFrom || (old && old.transferFrom) || '',
      equivalents: c.equivalents || (old && old.equivalents) || '',
      retakeOf: c.retakeOf || (old && old.retakeOf) || '',
      includeInGpa: c.includeInGpa !== false,
      notes: c.notes || (old && old.notes) || '',
      color: old && old.color ? old.color : PALETTE[used++ % PALETTE.length],
    };
    if (!old) {
      writes.push({ ...next, createdAt: now, updatedAt: now });
      added++;
      continue;
    }
    if (mode === 'fill') {
      // Planner edits win; the CSV only fills fields that are still empty here.
      const filled = { ...old };
      for (const f of ['name', 'grade', 'expected', 'instructor', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'notes']) if (!old[f] && next[f]) filled[f] = next[f];
      if (['name', 'grade', 'expected', 'instructor', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'notes'].some((f) => filled[f] !== old[f])) {
        writes.push({ ...filled, updatedAt: now });
        updated++;
      }
      continue;
    }
    const changed = ['name', 'credits', 'grade', 'expected', 'instructor', 'transfer', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'includeInGpa', 'notes']
      .some((f) => (f === 'name' ? old.name || '' : old[f]) !== next[f]);
    if (changed) {
      writes.push({ ...old, ...next, updatedAt: now });
      updated++;
    }
  }
  return { writes, added, updated, unchanged: imported.length - added - updated };
}

/** Courses of one term, in code order. Transfer credits have no classes to study for. */
export function termCourses(courses, term) {
  return [...courses.values()]
    .filter((c) => c.term === term && !c.transfer)
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** "ECON 301 · Surname" */
export function courseLabel(c) {
  if (!c) return 'Unknown course';
  return c.instructor ? `${displayCode(c.code)} · ${c.instructor}` : displayCode(c.code);
}

export function courseShort(c, key) {
  return c ? displayCode(c.code) : displayCode(splitKey(key).code);
}

export function gradeIndex(g) {
  return LETTERS.indexOf(g);
}

/** Moves a letter grade by `steps` notches (positive = lower grade). */
export function shiftGrade(g, steps) {
  const i = gradeIndex(g);
  if (i < 0) return g;
  return LETTERS[Math.min(LETTERS.length - 1, Math.max(0, i + steps))];
}

/** Pool documents from the CSV's pools (one doc per pool, id from its title). In 'fill' mode
 *  pools that already exist here are left alone. */
export function poolDocs(pools, existing, now = Date.now(), { mode = 'csv' } = {}) {
  return pools.filter((p) => mode !== 'fill' || !(existing && existing.has(poolId(p.title)))).map((p) => {
    const id = poolId(p.title);
    const old = existing && existing.get(id);
    // a file without names never wipes the names typed here
    const names = new Map(((old && old.courses) || []).filter((c) => c.name).map((c) => [normCode(c.code), c.name]));
    const courses = p.courses.map((c) => (!c.name && names.has(normCode(c.code)) ? { ...c, name: names.get(normCode(c.code)) } : c));
    return { id, title: p.title, courses, createdAt: (old && old.createdAt) || now, updatedAt: now };
  });
}

function poolId(title) {
  return 'pool-' + title.toLowerCase().replace(/[^a-z0-9ğüşıöç]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

/** A course's equivalent classes ("MFIN 202, FIN 301") as normalised codes. */
export function equivCodes(c) {
  return String((c && c.equivalents) || '').split(/[,;/]+/).map((x) => x.trim().toUpperCase().replace(/[^A-Z0-9()]/g, '')).filter(Boolean);
}

// ---------- pool courses ----------

/**
 * The real courses a pool entry stands for: "ECON 312/314" → ECON312, ECON314;
 * "MGIS 301/410 OR QMBU420" → MGIS301, MGIS410, QMBU420; a plain code → itself.
 */
export function poolOptions(raw) {
  const out = [];
  for (const part of String(raw || '').toUpperCase().split(/\s+OR\s+|[,;]/)) {
    let prefix = '';
    for (const bit of part.split('/').map((x) => x.trim()).filter(Boolean)) {
      const m = /^([A-Z]+)\s*\d/.exec(bit);
      if (m) prefix = m[1];
      const code = normCode(/^\d/.test(bit) ? prefix + bit : bit);
      if (code && !out.includes(code)) out.push(code);
    }
  }
  return out;
}

/** A pool entry as it was typed ("ECON 312/314" keeps its slash); plain codes get their space. */
export function poolLabel(raw) {
  const s = String(raw || '').trim();
  return /^[A-Z]+\s*\d+[A-Z]?$/i.test(s) ? displayCode(s) : s;
}

/** Is a pool entry covered by the plan? `taken` holds normalised codes. */
export function poolTaken(raw, taken) {
  return taken.has(normCode(raw)) || poolOptions(raw).some((c) => taken.has(c));
}

/** One pool line as text ("MATH 205 | Abstract Algebra") and back. */
export function poolLine(c) { return c.name ? `${c.code} | ${c.name}` : c.code; }
export function parsePoolLine(line) {
  const i = line.indexOf('|');
  const code = (i < 0 ? line : line.slice(0, i)).trim().slice(0, 40);
  const name = i < 0 ? '' : line.slice(i + 1).trim().slice(0, 80);
  return { code, name };
}
