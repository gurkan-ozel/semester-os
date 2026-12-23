// Study sessions and the running timer. A session is a list of [start, end) segments
// (pauses are gaps), like Ders Zamanı.

import { dayKey, addDays, mondayOf } from '../date.js';
import { MINUTE, HOUR, overlap } from '../time.js';

export const MAX_SEGMENT = 16 * HOUR;

/** Local timestamp at which a logical day starts (e.g. 04:00). */
export function dayStartTs(key, startHour) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, startHour).getTime();
}

/** [start, end) of the logical days from key a to key b inclusive. */
export function dayRange(a, b, startHour) {
  return { start: dayStartTs(a, startHour), end: dayStartTs(addDays(b, 1), startHour) };
}

export function weekRange(todayKey, startHour) {
  const mon = mondayOf(todayKey);
  return dayRange(mon, addDays(mon, 6), startHour);
}

export function sessionMs(s, range) {
  let sum = 0;
  for (const g of s.segments || []) sum += range ? overlap(g, range) : Math.max(0, g.end - g.start);
  return sum;
}

/** Total ms per course key in a range (or all time without one). */
export function totalsByCourse(sessions, range) {
  const map = new Map();
  for (const s of sessions) {
    const v = sessionMs(s, range);
    if (v > 0) map.set(s.courseKey, (map.get(s.courseKey) || 0) + v);
  }
  return map;
}

/** Map of logical day key → ms, splitting segments that cross the day boundary. */
export function msByDay(sessions, startHour, filter = () => true) {
  const map = new Map();
  for (const s of sessions) {
    if (!filter(s)) continue;
    for (const g of s.segments || []) {
      let t = g.start;
      while (t < g.end) {
        const k = dayKey(t, startHour);
        const end = Math.min(g.end, dayStartTs(addDays(k, 1), startHour));
        map.set(k, (map.get(k) || 0) + (end - t));
        t = end;
      }
    }
  }
  return map;
}

// ---------- Running timer (stored in settings so another device sees it) ----------

export function startTimer(courseKey, deadlineId, now) {
  return { courseKey, deadlineId: deadlineId || null, segments: [], runningSince: now };
}

export function pauseTimer(active, now) {
  if (!active || active.runningSince == null) return active;
  const segs = active.segments.slice();
  if (now > active.runningSince) segs.push({ start: active.runningSince, end: now });
  return { ...active, segments: segs, runningSince: null };
}

export function resumeTimer(active, now) {
  if (!active || active.runningSince != null) return active;
  return { ...active, runningSince: now };
}

export function timerSegments(active, now) {
  if (!active) return [];
  const segs = active.segments.slice();
  if (active.runningSince != null && now > active.runningSince) segs.push({ start: active.runningSince, end: now });
  return segs;
}

export function timerElapsed(active, now) {
  return timerSegments(active, now).reduce((a, g) => a + (g.end - g.start), 0);
}

/** Turns the timer into a session, or null if it ran under a minute. */
export function stopTimer(active, now, id) {
  const segments = timerSegments(active, now).filter((g) => g.end - g.start > 0);
  const total = segments.reduce((a, g) => a + (g.end - g.start), 0);
  if (total < MINUTE) return null;
  return {
    id, courseKey: active.courseKey, deadlineId: active.deadlineId || null,
    segments, source: 'timer', createdAt: now, updatedAt: now,
  };
}

/** A manual entry: date key + start "HH:MM" + minutes. */
export function manualSession({ id, courseKey, deadlineId, day, startMin, minutes, now }) {
  const [y, m, d] = day.split('-').map(Number);
  const start = new Date(y, m - 1, d, Math.floor(startMin / 60), startMin % 60).getTime();
  const end = start + Math.round(minutes) * MINUTE;
  if (!(minutes > 0) || end - start > MAX_SEGMENT) return null;
  return {
    id, courseKey, deadlineId: deadlineId || null, segments: [{ start, end }],
    source: 'manual', createdAt: now, updatedAt: now,
  };
}

// ---------- How it went: productivity 1–10 and a comment (both optional) ----------

export const MAX_NOTE = 500;

/** {productivity: 1..10 | null, note: string} from anything typed or imported. */
export function cleanReview({ productivity, note } = {}) {
  return {
    productivity: Number.isInteger(productivity) && productivity >= 1 && productivity <= 10 ? productivity : null,
    note: typeof note === 'string' ? note.trim().slice(0, MAX_NOTE) : '',
  };
}

/** `s` with the review fields it never had taken from `other` (a cleared one stays cleared). */
export function fillReview(s, other) {
  if (!other || (s.productivity !== undefined && s.note !== undefined)) return s;
  const out = { ...s };
  for (const k of ['productivity', 'note']) if (out[k] === undefined && other[k] !== undefined) out[k] = other[k];
  return out;
}

export function sessionStart(s) {
  return s.segments && s.segments.length ? s.segments[0].start : 0;
}

/**
 * Each key's share of the total as whole percentages that add up to exactly 100
 * (largest remainders get the leftover points). [{ key, ms, pct }], in the keys' order.
 */
export function shares(totals, keys) {
  const rows = keys.map((key) => ({ key, ms: totals.get(key) || 0 }));
  const sum = rows.reduce((a, r) => a + r.ms, 0);
  if (!sum) return rows.map((r) => ({ ...r, pct: 0 }));
  const raw = rows.map((r) => (r.ms / sum) * 100);
  const out = rows.map((r, i) => ({ ...r, pct: Math.floor(raw[i]) }));
  let left = 100 - out.reduce((a, r) => a + r.pct, 0);
  [...raw.keys()].sort((a, b) => (raw[b] % 1) - (raw[a] % 1)).forEach((i) => { if (left > 0 && rows[i].ms) { out[i].pct += 1; left -= 1; } });
  return out;
}

/** The study range for a period of the Study tab: today, this week, this month or the term. */
export function periodRange(period, todayKey, startHour, term) {
  if (period === 'today') return dayRange(todayKey, todayKey, startHour);
  if (period === 'month') {
    const first = `${todayKey.slice(0, 7)}-01`;
    const [y, m] = first.split('-').map(Number);
    const last = `${first.slice(0, 8)}${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    return dayRange(first, last, startHour);
  }
  if (period === 'term') return term ? dayRange(term.start, term.end, startHour) : null;
  return weekRange(todayKey, startHour);
}
