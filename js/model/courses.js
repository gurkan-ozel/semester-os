// Courses: one document per course and term, keyed "ECON301@SO2".

import { courseKey, displayCode, splitKey } from '../terms.js';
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
      for (const f of ['grade', 'expected', 'instructor', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'notes']) if (!old[f] && next[f]) filled[f] = next[f];
      if (['grade', 'expected', 'instructor', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'notes'].some((f) => filled[f] !== old[f])) {
        writes.push({ ...filled, updatedAt: now });
        updated++;
      }
      continue;
    }
    const changed = ['credits', 'grade', 'expected', 'instructor', 'transfer', 'transferFor', 'transferFrom', 'equivalents', 'retakeOf', 'includeInGpa', 'notes']
      .some((f) => old[f] !== next[f]);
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
    return { id, title: p.title, courses: p.courses, createdAt: (old && old.createdAt) || now, updatedAt: now };
  });
}

function poolId(title) {
  return 'pool-' + title.toLowerCase().replace(/[^a-z0-9ğüşıöç]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

/** A course's equivalent classes ("MFIN 202, FIN 301") as normalised codes. */
export function equivCodes(c) {
  return String((c && c.equivalents) || '').split(/[,;/]+/).map((x) => x.trim().toUpperCase().replace(/[^A-Z0-9()]/g, '')).filter(Boolean);
}
