// Course Planner term ids → calendar dates, and course keys shared by every part of the app.
//
// Course Planner names terms by year of study (FR1 = freshman fall, SO2 = sophomore spring,
// SUM-1 = the summer after freshman year …). It stores no dates, so we anchor them:
// knowing that `currentTerm` is happening now gives every other term its dates.

import { ymd } from './date.js';

export const TERM_IDS = ['PREP', 'FR1', 'FR2', 'SUM-1', 'SO1', 'SO2', 'SUM-2', 'JR1', 'JR2', 'SUM-3',
  'SR1', 'SR2', 'SUM-4', 'FY1', 'FY2', 'SUM-5'];

const YEARS = ['FR', 'SO', 'JR', 'SR', 'FY'];
const YEAR_NAMES = { FR: 'Freshman', SO: 'Sophomore', JR: 'Junior', SR: 'Senior', FY: 'Fifth year' };

export function isTerm(id) {
  return TERM_IDS.includes(id);
}

/** { year: academic year index (PREP = -1, FR = 0 …), season: 'fall' | 'spring' | 'summer' | 'prep' } */
export function termParts(id) {
  if (id === 'PREP') return { year: -1, season: 'prep' };
  const sum = /^SUM-(\d)$/.exec(id);
  if (sum) return { year: +sum[1] - 1, season: 'summer' };
  const m = /^(FR|SO|JR|SR|FY)([12])$/.exec(id);
  if (!m) return null;
  return { year: YEARS.indexOf(m[1]), season: m[2] === '1' ? 'fall' : 'spring' };
}

export function termName(id) {
  if (id === 'PREP') return 'Prep year';
  const p = termParts(id);
  if (!p) return id;
  if (p.season === 'summer') return `Summer ${p.year + 1}`;
  return `${YEAR_NAMES[YEARS[p.year]]} ${p.season === 'fall' ? 'fall' : 'spring'}`;
}

/**
 * The calendar year in which the current term's academic year started (its fall), worked out
 * from today: in January a fall term is still last year's; spring and summer belong to the
 * academic year that began the previous September.
 */
export function anchorFallYear(currentTerm, now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const p = termParts(currentTerm);
  if (!p) return y;
  if (p.season === 'fall' || p.season === 'prep') return d.getMonth() >= 7 ? y : y - 1;
  return y - 1;
}

/** Start (inclusive) and end (inclusive) date keys of a term. Null for unknown ids. */
export function termRange(id, currentTerm, now = Date.now()) {
  const p = termParts(id);
  const cur = termParts(currentTerm);
  if (!p || !cur) return null;
  const fallYear = anchorFallYear(currentTerm, now) + (p.year - cur.year);
  const k = (y, m, d) => ymd(new Date(y, m - 1, d, 12));
  switch (p.season) {
    case 'fall': return { start: k(fallYear, 9, 1), end: k(fallYear + 1, 1, 31) };
    case 'spring': return { start: k(fallYear + 1, 2, 1), end: k(fallYear + 1, 6, 30) };
    case 'summer': return { start: k(fallYear + 1, 7, 1), end: k(fallYear + 1, 8, 31) };
    default: return { start: k(fallYear, 9, 1), end: k(fallYear + 1, 6, 30) }; // prep
  }
}

/** The term whose dates contain the day key (prep only if nothing else matches). */
export function termForDay(dayKey, currentTerm, now = Date.now()) {
  let prep = null;
  for (const id of TERM_IDS) {
    const r = termRange(id, currentTerm, now);
    if (!r || dayKey < r.start || dayKey > r.end) continue;
    if (id === 'PREP') { prep = id; continue; }
    return id;
  }
  return prep;
}

// ---------- Course codes and keys ----------

/** "math 101" → "MATH101". Slashes are removed because keys are Firestore document ids. */
export function normCode(code) {
  return String(code || '').toUpperCase().replace(/[\s/]+/g, '').trim();
}

/** "ECON301" → "ECON 301" (display only). */
export function displayCode(code) {
  return normCode(code).replace(/^([A-Z]+)(\d+[A-Z]?)$/, '$1 $2');
}

export function courseKey(code, term) {
  return `${normCode(code)}@${term}`;
}

export function splitKey(key) {
  const i = String(key).lastIndexOf('@');
  return i < 0 ? { code: key, term: '' } : { code: key.slice(0, i), term: key.slice(i + 1) };
}
