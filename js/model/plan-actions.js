// Changes to the degree plan that touch several collections at once.
// A course's id is "CODE@TERM", so moving it to another term gives it a new id: everything that
// points at the old id (sessions, deadlines, chain rules, retakes, Ders Zamanı links, the running
// timer) is re-pointed in the same step.

import { courseKey, normCode, isTerm, termName, displayCode, TERM_IDS } from '../terms.js';
import { PALETTE, mergeCourses } from './courses.js';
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
    key, code, term, name: '', credits: 3, grade: '', expected: '', instructor: '', transfer: false, transferFor: '', equivalents: '',
    transferFrom: '', retakeOf: '', includeInGpa: true, notes: '',
    color: PALETTE[state.courses.size % PALETTE.length], createdAt: now, updatedAt: now, ...extra,
  };
}

/**
 * Everything to write when course `key` moves to `term` and/or gets a new `code`:
 * { course, removeKey, sessions[], deadlines[], habits[], courses[] (retake refs), settings{} }
 */
export function planMove(state, key, term, now = Date.now(), code = null) {
  const c = state.courses.get(key);
  if (!c) throw new PlanError('Course not found.');
  const next = normCode(code == null ? c.code : code);
  if (c.term === term && next === c.code) return null;
  const others = new Map(state.courses);
  others.delete(key); // it doesn't count against its own term's limit
  const moved = newCourse({ ...state, courses: others }, next, term, {}, now);
  const course = { ...c, key: moved.key, code: moved.code, term, updatedAt: now };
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

// ---------- order inside a term, and undo (1.4: drag and drop on the Plan board) ----------

/** A term's courses in display order: their `order` first, then code for ones without one. */
export function termList(courses, term) {
  const list = [...courses.values()].filter((c) => c.term === term);
  const o = (c) => (Number.isFinite(c.order) ? c.order : 1e6);
  return list.sort((a, b) => o(a) - o(b) || a.code.localeCompare(b.code));
}

/**
 * Puts `doc` at `index` in `list` (dropping any copy of it already there) and numbers the
 * result 0…n-1. Returns { list: the ordered docs, changed: the docs whose order changed }.
 */
export function placeAt(list, doc, index, now = Date.now()) {
  const rest = list.filter((c) => c.key !== doc.key);
  const i = Math.max(0, Math.min(rest.length, index));
  rest.splice(i, 0, doc);
  const out = rest.map((c, k) => (c.order === k ? c : { ...c, order: k, updatedAt: now }));
  return { list: out, changed: out.filter((c, k) => c !== rest[k] || c === doc) };
}

const COLS = ['courses', 'sessions', 'deadlines', 'habits'];

/**
 * Remembers how the docs named in `ids` ({courses: [...], deadlines: [...], …, settings: [field]})
 * look right now, so a change to them can be undone: docs that exist are put back, docs that
 * don't exist yet are removed again, settings fields get their old values.
 */
export function undoPlan(state, ids) {
  const put = {}, remove = {}, settings = {};
  for (const col of COLS) {
    const src = col === 'sessions' ? (state.ownSessions || state.sessions) : state[col];
    for (const id of new Set(ids[col] || [])) {
      const old = src.get(id);
      if (old) (put[col] = put[col] || []).push(old);
      else (remove[col] = remove[col] || []).push(id);
    }
  }
  for (const f of ids.settings || []) settings[f] = state.settings[f] ?? null;
  return { put, remove, settings };
}

export async function applyUndo(store, u) {
  for (const col of COLS) if (u.remove[col]) for (const id of u.remove[col]) await store.remove(col, id);
  for (const col of COLS) if (u.put[col] && u.put[col].length) await store.putMany(col, u.put[col]);
  if (Object.keys(u.settings).length) await store.patchSettings(u.settings);
}

/** The ids a planMove touches (for undoPlan). */
export function moveIds(m) {
  return {
    courses: [m.removeKey, m.course.key, ...m.courses.map((c) => c.key)],
    sessions: m.sessions.map((s) => s.id), deadlines: m.deadlines.map((d) => d.id), habits: m.habits.map((h) => h.id),
    settings: Object.keys(m.settings),
  };
}

// ---------- replace the future with a file (1.9) ----------

/**
 * Makes every term after the current one match `imported` (courses.csv rows); past and current
 * terms are never touched. A course the file has in another future term moves with everything
 * linked to it; one the file doesn't have leaves with its deadlines (study sessions stay).
 * Returns { put, remove, settings, added, moved, removed, updated, ids } without writing anything.
 */
export function planReplace(state, imported, now = Date.now()) {
  const future = new Set(TERM_IDS.slice(TERM_IDS.indexOf(state.settings.currentTerm) + 1));
  const want = new Map(imported.filter((c) => future.has(c.term)).map((c) => [courseKey(c.code, c.term), c]));
  if (!want.size) throw new PlanError('The file has no courses after your current term.');
  const own = state.ownSessions || state.sessions;
  const w = { ...state, courses: new Map(state.courses), ownSessions: new Map(own), deadlines: new Map(state.deadlines), habits: new Map(state.habits) };
  const settings = {};
  const removed = [], moved = [];
  const missing = [...want.values()].filter((c) => !state.courses.has(courseKey(c.code, c.term)));
  const moves = [];
  for (const c of state.courses.values()) {
    if (!future.has(c.term) || want.has(c.key)) continue;
    const i = missing.findIndex((x) => normCode(x.code) === c.code);
    if (i >= 0) { moves.push([c, missing.splice(i, 1)[0].term]); continue; }
    removed.push(c);
    w.courses.delete(c.key);
    for (const x of deleteImpact(state, c.key).deadlines) w.deadlines.delete(x.id);
  }
  for (const [c, term] of moves) {
    const m = planMove(w, c.key, term, now);
    w.courses.delete(c.key);
    for (const x of [m.course, ...m.courses]) w.courses.set(x.key, x);
    for (const x of m.sessions) w.ownSessions.set(x.id, x);
    for (const x of m.deadlines) w.deadlines.set(x.id, x);
    for (const x of m.habits) w.habits.set(x.id, x);
    Object.assign(settings, m.settings);
    w.settings = { ...w.settings, ...m.settings };
    moved.push({ course: c, term });
  }
  const merge = mergeCourses(w.courses, [...want.values()], now);
  for (const c of merge.writes) w.courses.set(c.key, c);
  const next = {}; // the file's order inside each term
  for (const key of want.keys()) {
    const c = w.courses.get(key);
    const order = next[c.term] = (next[c.term] ?? -1) + 1;
    if (c.order !== order) w.courses.set(key, { ...c, order, updatedAt: now });
  }
  const put = {}, remove = {}, ids = { settings: Object.keys(settings) };
  for (const col of ['courses', 'sessions', 'deadlines', 'habits']) {
    const a = col === 'sessions' ? own : state[col], b = col === 'sessions' ? w.ownSessions : w[col];
    put[col] = [...b].filter(([k, v]) => a.get(k) !== v).map(([, v]) => v);
    remove[col] = [...a.keys()].filter((k) => !b.has(k));
    ids[col] = [...put[col].map((x) => x.key || x.id), ...remove[col]];
  }
  return { put, remove, settings, ids, added: missing, moved, removed, updated: merge.updated };
}
