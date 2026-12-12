// Changes to the degree plan that touch several collections at once.
// A course's id is "CODE@TERM", so moving it to another term gives it a new id: everything that
// points at the old id (sessions, deadlines, chain rules, retakes, Ders Zamanı links, the running
// timer) is re-pointed in the same step.

import { courseKey, normCode, isTerm, termName, displayCode } from '../terms.js';
import { PALETTE } from './courses.js';
import { MAX_PER_TERM } from './plan.js';

export class PlanError extends Error {}

/** A new course in a term (validates code, duplicates and the 9-per-term limit). */
export function newCourse(state, rawCode, term, extra = {}, now = Date.now()) {
  const code = normCode(rawCode);
  if (!code) throw new PlanError('Type a course code.');
  if (!isTerm(term)) throw new PlanError('Pick a term.');
  const key = courseKey(code, term);
  if (state.courses.has(key)) throw new PlanError(`${displayCode(code)} is already in ${termName(term)}.`);
  const inTerm = [...state.courses.values()].filter((c) => c.term === term).length;
  if (inTerm >= MAX_PER_TERM) throw new PlanError(`A term holds at most ${MAX_PER_TERM} courses.`);
  return {
    key, code, term, credits: 3, grade: '', expected: '', instructor: '', transfer: false, transferFor: '',
    transferFrom: '', retakeOf: '', includeInGpa: true, notes: '',
    color: PALETTE[state.courses.size % PALETTE.length], createdAt: now, updatedAt: now, ...extra,
  };
}

/**
 * Everything to write when course `key` moves to `term`:
 * { course, removeKey, sessions[], deadlines[], habits[], courses[] (retake refs), settings{} }
 */
export function planMove(state, key, term, now = Date.now()) {
  const c = state.courses.get(key);
  if (!c) throw new PlanError('Course not found.');
  if (c.term === term) return null;
  const moved = newCourse(state, c.code, term, {}, now);
  const course = { ...c, key: moved.key, term, updatedAt: now };
  const to = moved.key;
  const re = (x) => (x === key ? to : x);
  const own = state.ownSessions || state.sessions;
  const sessions = [...own.values()].filter((s) => s.courseKey === key).map((s) => ({ ...s, courseKey: to, updatedAt: now }));
  const deadlines = [...state.deadlines.values()].filter((d) => d.courseKey === key).map((d) => ({ ...d, courseKey: to, updatedAt: now }));
  const habits = [...state.habits.values()].filter((h) => h.autoRule && h.autoRule.courseKey === key)
    .map((h) => ({ ...h, autoRule: { ...h.autoRule, courseKey: to }, updatedAt: now }));
  const courses = [...state.courses.values()].filter((x) => x.retakeOf === key).map((x) => ({ ...x, retakeOf: to, updatedAt: now }));
  const settings = {};
  const links = state.settings.dzLinks || {};
  if (Object.values(links).includes(key)) settings.dzLinks = Object.fromEntries(Object.entries(links).map(([k, v]) => [k, re(v)]));
  const a = state.settings.active;
  if (a && a.courseKey === key) settings.active = { ...a, courseKey: to };
  return { course, removeKey: key, sessions, deadlines, habits, courses, settings };
}

/** Applies a planMove result through the store. */
export async function applyMove(store, m) {
  await store.put('courses', m.course);
  if (m.courses.length) await store.putMany('courses', m.courses);
  await store.remove('courses', m.removeKey);
  if (m.sessions.length) await store.putMany('sessions', m.sessions);
  if (m.deadlines.length) await store.putMany('deadlines', m.deadlines);
  if (m.habits.length) await store.putMany('habits', m.habits);
  if (Object.keys(m.settings).length) await store.patchSettings(m.settings);
}

/** What deleting a course also removes or unlinks (for the confirmation text). */
export function deleteImpact(state, key) {
  const deadlines = [...state.deadlines.values()].filter((d) => d.courseKey === key);
  const own = state.ownSessions || state.sessions;
  const sessions = [...own.values()].filter((s) => s.courseKey === key);
  return { deadlines, sessions };
}
