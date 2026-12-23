// Reads Ders Zamanı and X backup files (read-only; the old apps are never touched).
// Imported documents get ids derived from the original ids ("dz-…", "x-…"), so importing
// the same backup twice overwrites instead of duplicating.

import { ImportError } from './csv.js';
import { normCode, termForDay, courseKey } from '../terms.js';
import { dayKey, isKey } from '../date.js';
import { cleanSchedule } from '../model/schedule.js';
import { cleanName } from '../model/habits.js';
import { MAX_SEGMENT, cleanReview } from '../model/sessions.js';

const MIN_TS = Date.UTC(2015, 0, 1);

function parseJson(text) {
  if (typeof text !== 'string' || !text.trim()) throw new ImportError('The file is empty.');
  try { return JSON.parse(text); } catch { throw new ImportError("The file isn't valid JSON; it may be damaged."); }
}

function cleanSegments(list, now) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((g) => g && Number.isFinite(g.start) && Number.isFinite(g.end) && g.start >= MIN_TS
      && g.end <= now + 60000 && g.end > g.start && g.end - g.start <= MAX_SEGMENT)
    .map((g) => ({ start: g.start, end: g.end }))
    .sort((a, b) => a.start - b.start);
}

/**
 * Ders Zamanı backup (v1 or v2) →
 *   { groups: [{ dzId, name, code, sessions: [{…, guessKey}] }], warnings }
 * Each session gets the course key its code + date point to; `resolveDersZamani` then
 * keeps the ones whose key exists and lets the user link the rest.
 */
export function parseDersZamani(text, { currentTerm, dayStartHour = 4, now = Date.now() }) {
  const raw = parseJson(text);
  if (!raw || typeof raw !== 'object' || (raw.app !== undefined && raw.app !== 'ders-zamani')) {
    throw new ImportError("This doesn't look like a Ders Zamanı backup.");
  }
  if (!Array.isArray(raw.courses) || !Array.isArray(raw.sessions)) {
    throw new ImportError('The backup has no course or session list.');
  }
  const groups = new Map();
  for (const c of raw.courses) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') continue;
    groups.set(c.id, { dzId: c.id, name: c.name.slice(0, 40), code: normCode(c.name), sessions: [] });
  }
  let skipped = 0;
  for (const s of raw.sessions) {
    const g = s && groups.get(s.courseId);
    const segments = g ? cleanSegments(s.segments, now) : [];
    if (!g || !segments.length) { skipped++; continue; }
    const term = termForDay(dayKey(segments[0].start, dayStartHour), currentTerm, now);
    const review = cleanReview({ productivity: s.ratings && s.ratings.productivity, note: s.note });
    g.sessions.push({
      id: `dz-${String(s.id || segments[0].start).slice(0, 80)}`,
      segments,
      source: 'import',
      createdAt: Number.isFinite(s.createdAt) ? s.createdAt : segments[0].start,
      guessKey: term ? courseKey(g.code, term) : null,
      ...(review.productivity ? { productivity: review.productivity } : {}),
      ...(review.note ? { note: review.note } : {}),
    });
  }
  const warnings = skipped ? [`${skipped} broken session(s) were skipped.`] : [];
  return { groups: [...groups.values()].filter((g) => g.sessions.length), warnings };
}

/**
 * Finds the course a Ders Zamanı course name means, in one term:
 * exact code first ("ECON 201" → ECON201@SO1), else the only course in that term whose code
 * contains the other ("math 103" → BUMA2(MATH103)@SO1, "ethc 105" → ETHC@SO1).
 */
export function matchCourse(guessKey, courses) {
  if (!guessKey) return null;
  if (courses.has(guessKey)) return guessKey;
  const at = guessKey.lastIndexOf('@');
  const code = guessKey.slice(0, at);
  const term = guessKey.slice(at + 1);
  if (code.length < 4) return null;
  const hits = [...courses.values()].filter((c) => c.term === term && c.code.length >= 4
    && (c.code.includes(code) || code.includes(c.code)));
  return hits.length === 1 ? hits[0].key : null;
}

/**
 * Splits parsed sessions into ready ones and groups that need a manual link.
 * `links` maps a Ders Zamanı course id → a course key chosen by the user (or 'skip').
 */
export function resolveDersZamani(parsed, courses, links = {}, now = Date.now()) {
  const ready = [];
  const unmatched = [];
  for (const g of parsed.groups) {
    const link = links[g.dzId];
    if (link === 'skip') continue;
    const loose = [];
    for (const s of g.sessions) {
      const key = link || matchCourse(s.guessKey, courses);
      const { guessKey, ...rest } = s;
      if (key) ready.push({ ...rest, courseKey: key, deadlineId: null, updatedAt: now });
      else loose.push(s);
    }
    if (loose.length) unmatched.push({ dzId: g.dzId, name: g.name, count: loose.length, guess: loose[0].guessKey });
  }
  return { ready, unmatched };
}

/** X backup → habit documents (marks kept as they are). */
export function parseXChain(text, { now = Date.now() } = {}) {
  const raw = parseJson(text);
  if (!raw || typeof raw !== 'object' || raw.app !== 'x-chain' || !Array.isArray(raw.habits)) {
    throw new ImportError("This doesn't look like an X backup.");
  }
  const habits = [];
  let skipped = 0;
  for (const h of raw.habits) {
    const name = cleanName(h && h.name);
    const schedule = cleanSchedule(h && h.schedule);
    if (!h || typeof h.id !== 'string' || !name || !schedule) { skipped++; continue; }
    const src = raw.marks && raw.marks[h.id] && typeof raw.marks[h.id] === 'object' ? raw.marks[h.id] : {};
    const marks = {};
    for (const [k, v] of Object.entries(src)) if (isKey(k) && (v === 'done' || v === 'freeze')) marks[k] = v;
    const first = Object.keys(marks).sort()[0];
    habits.push({
      id: `x-${h.id.slice(0, 80)}`,
      name,
      color: /^#[0-9a-fA-F]{6}$/.test(h.color || '') ? h.color.toLowerCase() : '#0d9c8b',
      schedule,
      autoRule: null,
      since: isKey(h.since) ? h.since : first || dayKey(now),
      marks,
      createdAt: Number.isFinite(h.createdAt) ? h.createdAt : now,
      updatedAt: now,
    });
  }
  return { habits, warnings: skipped ? [`${skipped} broken habit(s) were skipped.`] : [] };
}
