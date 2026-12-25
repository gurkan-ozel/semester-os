// Degree plan maths, ported from KU Course Planner (Course Planner.html: analyze, remainingCredits,
// needFor, letterFor, honorOf). Same rules, so both apps give the same numbers:
// - Koç points: A+ and A = 4.0, A- 3.7 … F 0. P/S pass without GPA; U/W/I neither.
// - A retake replaces the earlier attempt (retakeOf = "CODE@TERM" of the old one) once it has a grade.
// - A withdrawn course (W) brings no credits, neither planned nor earned.
// - Transfer credits never count in GPA. They are earned once their term is over (or they have a
//   passing grade); until then they are only planned. includeInGpa=false keeps a course out of GPA.
// - "Projected" uses the expected grade for ungraded courses of the current term only.

import { TERM_IDS, termParts } from '../terms.js';

export const PTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 };
export const LETTER_GRADES = Object.keys(PTS);
export const OTHER_GRADES = ['P', 'S', 'U', 'W', 'I'];
export const OTHER_LABEL = { P: 'Pass', S: 'Satisfactory', U: 'Unsatisfactory', W: 'Withdrawn', I: 'Incomplete' };
const PASS_OTHER = ['P', 'S'];
export const MAX_PER_TERM = 9;

export const YEARS = [
  { key: 'FR', name: 'Freshman' }, { key: 'SO', name: 'Sophomore' }, { key: 'JR', name: 'Junior' },
  { key: 'SR', name: 'Senior' }, { key: 'FY', name: 'Fifth year' },
];

/** Terms shown in the plan, in order (fifth year only when switched on). */
export function visibleTerms(settings) {
  return TERM_IDS.filter((id) => settings.fifthYear || !/^(FY|SUM-5)/.test(id));
}

/** Year group of a term: PREP and SUM-1 go with freshman, SUM-n with year n. */
export function yearOf(termId) {
  const p = termParts(termId);
  if (!p) return 'FR';
  return YEARS[Math.max(0, p.year)].key;
}

/**
 * The whole plan's numbers. `courses` is a Map or array of course docs ({key, term, credits,
 * grade, expected, transfer, includeInGpa, retakeOf}). mode: 'actual' | 'projected'.
 * Returns per-term and cumulative GPA, credits earned/planned, transfer credits and which
 * course keys a retake replaced.
 */
export function analyze(courses, settings, mode = 'actual', override = null) {
  const list = (courses instanceof Map ? [...courses.values()] : courses)
    .map((c) => (override && override.key === c.key ? { ...c, ...override.patch } : c));
  const terms = visibleTerms(settings);
  const curIdx = terms.indexOf(settings.currentTerm);
  const items = [];
  for (const c of list) {
    const si = terms.indexOf(c.term);
    if (si < 0) continue;
    let g = c.grade || '';
    // projection: expected grades count for the current term and every later one (1.4.3);
    // an ungraded course in a past term stays out (its expected grade is history, not a plan)
    if (!g && mode === 'projected' && si >= curIdx && c.expected) g = c.expected;
    items.push({ c, si, g });
  }
  const replaced = new Map(); // old key → term of the retake
  for (const it of items) if (it.c.retakeOf && it.g in PTS) replaced.set(it.c.retakeOf, it.c.term);
  const counted = (it) => it.g in PTS && !it.c.transfer && it.c.includeInGpa !== false && !replaced.has(it.c.key);

  const per = {};
  let cp = 0, cc = 0, earned = 0, planned = 0, transferCr = 0;
  terms.forEach((t, si) => {
    let p = 0, cr = 0, e = 0, pl = 0, graded = 0, count = 0;
    for (const it of items) {
      if (it.si !== si) continue;
      count++;
      const k = +it.c.credits || 0;
      const rep = replaced.has(it.c.key);
      const off = rep || it.g === 'W';
      if (!off) { pl += k; if (it.c.transfer) transferCr += k; }
      if (it.g || it.c.transfer) graded++;
      if (counted(it)) { p += PTS[it.g] * k; cr += k; }
      const passes = (it.c.transfer && !it.g && si < curIdx) || (it.g in PTS && it.g !== 'F') || PASS_OTHER.includes(it.g);
      if (passes && !off) e += k;
    }
    cp += p; cc += cr; earned += e; planned += pl;
    per[t] = { gpa: cr ? p / cr : null, cr, p, earned: e, planned: pl, cumPlanned: planned, cumEarned: earned, graded, count, cum: cc ? cp / cc : null };
  });
  return { per, cum: cc ? cp / cc : null, cc, cp, earned, planned, transferCr, replaced, curIdx, terms };
}

/** Ungraded GPA credits: of the current term only, or of the current term and everything after. */
export function remainingCredits(courses, an, onlyCurrent) {
  let r = 0;
  const list = courses instanceof Map ? [...courses.values()] : courses;
  for (const c of list) {
    const si = an.terms.indexOf(c.term);
    if (si < 0) continue;
    if (onlyCurrent ? si !== an.curIdx : an.curIdx > -1 && si < an.curIdx) continue;
    if (!c.grade && !c.transfer && c.includeInGpa !== false) r += +c.credits || 0;
  }
  return r;
}

/** Average grade points needed over R remaining credits to reach the target CGPA. */
export function needFor(target, an, R) {
  if (!R) return null;
  return (target * (an.cc + R) - an.cp) / R;
}

/** Lowest letter whose points reach avg. */
export function letterFor(avg) {
  return [...LETTER_GRADES].reverse().find((l) => PTS[l] >= avg - 1e-9) || null;
}

/** Koç term honours: ≥ 3.5 high honour, ≥ 3.0 honour. */
export function honorOf(gpa) {
  return gpa == null ? null : gpa >= 3.5 ? 'High honor' : gpa >= 3 ? 'Honor' : null;
}

export function fmtGpa(v) {
  return v == null || Number.isNaN(v) ? '—' : v.toFixed(2);
}

/** "This term" / "Rest of plan" target line: {state: 'none'|'secured'|'unreachable'|'need', need, letter, R}. */
export function targetLine(target, an, R) {
  const need = needFor(target, an, R);
  if (need == null) return { state: 'none', R };
  if (need > 4.0001) return { state: 'unreachable', need, R };
  if (need <= 0) return { state: 'secured', need, R };
  return { state: 'need', need, letter: letterFor(need), R };
}

/** CGPA if one course had a given grade (what-if). field: 'grade' or 'expected'. */
export function whatIf(courses, settings, key, field, value) {
  const mode = field === 'expected' ? 'projected' : 'actual';
  return analyze(courses, settings, mode, { key, patch: { [field]: value } }).cum;
}
