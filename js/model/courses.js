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
export function mergeCourses(existing, imported, now = Date.now()) {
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
      includeInGpa: c.includeInGpa !== false,
      color: old && old.color ? old.color : PALETTE[used++ % PALETTE.length],
    };
    if (!old) {
      writes.push({ ...next, createdAt: now, updatedAt: now });
      added++;
      continue;
    }
    const changed = ['credits', 'grade', 'expected', 'instructor', 'transfer', 'includeInGpa']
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
