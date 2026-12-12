// Where the data talks: pure functions that combine courses, sessions and deadlines.
// Nothing here predicts a grade from hours (hours alone barely relate to GPA). These are
// planning signals: fair share, honest estimates, spacing, calibration and crunch weeks.
//
// Sentences are arrays of parts: a string, or {b: text} for bold. The UI writes them with
// textContent only.

import { dayKey, addDays, diffDays, mondayOf } from './date.js';
import { HOUR, hours1 } from './time.js';
import { termCourses, courseShort, gradeIndex, shiftGrade } from './model/courses.js';
import { dayRange, totalsByCourse, msByDay, sessionMs } from './model/sessions.js';
import { isExam, isOpen, dueTs, loggedMs, kindLabel, byDue } from './model/deadlines.js';

// The store keeps Maps; tests pass arrays. Accept both.
const arr = (x) => (x instanceof Map ? [...x.values()] : x || []);
const norm = (st) => ({ ...st, sessions: arr(st.sessions), deadlines: arr(st.deadlines) });

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ---------- 1. Fair share: credits vs hours over the last 3 weeks ----------

export function fairShare(st, now) {
  const { courses, sessions, settings } = norm(st);
  const today = dayKey(now, settings.dayStartHour);
  const list = termCourses(courses, settings.currentTerm).filter((c) => c.credits > 0);
  const range = dayRange(addDays(today, -20), today, settings.dayStartHour);
  const totals = totalsByCourse(sessions, range);
  const credits = list.reduce((a, c) => a + c.credits, 0);
  const hours = list.reduce((a, c) => a + (totals.get(c.key) || 0), 0);
  const rows = list.map((c) => ({
    key: c.key,
    course: c,
    creditShare: credits ? c.credits / credits : 0,
    hourShare: hours ? (totals.get(c.key) || 0) / hours : 0,
    ms: totals.get(c.key) || 0,
  }));
  const enough = hours >= 3 * HOUR;
  for (const r of rows) r.behind = enough && r.creditShare >= 0.12 && r.hourShare < r.creditShare * 0.5;
  return { rows, totalMs: hours, enough };
}

// ---------- 2. Honest estimate multiplier ----------

/** Median of actual ÷ estimated over the last 10 finished deadlines with both. Null under 3. */
export function estimateMultiplier(st) {
  const { deadlines, sessions } = norm(st);
  const done = deadlines
    .filter((d) => d.status === 'done' && d.estHours > 0)
    .map((d) => ({ d, actual: loggedMs(d, sessions) / HOUR }))
    .filter((x) => x.actual > 0)
    .sort((a, b) => (b.d.doneAt || 0) - (a.d.doneAt || 0))
    .slice(0, 10);
  if (done.length < 3) return null;
  const ratio = median(done.map((x) => x.actual / x.d.estHours));
  return { ratio: Math.round(ratio * 10) / 10, n: done.length };
}

export function suggestHours(est, mult) {
  if (!mult || !(est > 0)) return null;
  return Math.round(est * mult.ratio * 2) / 2;
}

// ---------- 3. Cramming meter ----------

/**
 * Upcoming exam (within 14 days): on how many of the last 10 days you studied its course.
 * Past exam: the share of the 21 days of prep that fell in the final 72 hours.
 */
export function cramming(exam, st, now) {
  const { sessions, settings } = norm(st);
  const h = settings.dayStartHour;
  const due = dueTs(exam);
  const today = dayKey(now, h);
  const daysLeft = diffDays(today, dayKey(due, h));
  const own = (s) => s.courseKey === exam.courseKey;
  if (due > now) {
    if (daysLeft > 14) return null;
    const byDay = msByDay(sessions, h, own);
    let studied = 0;
    for (let i = 0; i < 10; i++) if ((byDay.get(addDays(today, -i)) || 0) >= 15 * 60000) studied++;
    return { upcoming: true, daysLeft, studiedDays: studied, window: 10 };
  }
  const prep = { start: due - 21 * 24 * HOUR, end: due };
  const last = { start: due - 72 * HOUR, end: due };
  let all = 0;
  let late = 0;
  for (const s of sessions) if (own(s)) { all += sessionMs(s, prep); late += sessionMs(s, last); }
  if (all < HOUR) return null;
  return { upcoming: false, lateShare: late / all, prepMs: all };
}

// ---------- 4. Calibration mirror ----------

/** Average notches by which past expected grades overshot real ones. Null under 3 pairs. */
export function calibration({ courses, settings }) {
  const pairs = [...courses.values()].filter((c) => c.term !== settings.currentTerm
    && gradeIndex(c.expected) >= 0 && gradeIndex(c.grade) >= 0);
  if (pairs.length < 3) return null;
  const diffs = pairs.map((c) => gradeIndex(c.grade) - gradeIndex(c.expected)); // + = got lower than expected
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  return { mean: Math.round(mean * 10) / 10, n: pairs.length, steps: Math.round(mean) };
}

export function correctedExpected(expected, cal) {
  if (!cal || cal.steps === 0 || gradeIndex(expected) < 0) return null;
  return shiftGrade(expected, cal.steps);
}

// ---------- 5. Crunch week ----------

/** Remaining estimated hours due in the next 7 days vs your usual weekly study. */
export function crunch(st, now) {
  const { deadlines, sessions, settings } = norm(st);
  const h = settings.dayStartHour;
  const horizon = now + 7 * 24 * HOUR;
  let needMs = 0;
  const items = [];
  for (const d of deadlines) {
    if (!isOpen(d) || !(d.estHours > 0)) continue;
    const t = dueTs(d);
    if (t < now || t > horizon) continue;
    const left = Math.max(0, d.estHours * HOUR - loggedMs(d, sessions));
    if (left > 0) { needMs += left; items.push(d); }
  }
  const mon = mondayOf(dayKey(now, h));
  const weeks = [];
  for (let i = 1; i <= 4; i++) {
    const a = addDays(mon, -7 * i);
    const ms = [...totalsByCourse(sessions, dayRange(a, addDays(a, 6), h)).values()].reduce((x, y) => x + y, 0);
    if (ms > 0) weeks.push(ms);
  }
  const usualMs = weeks.length >= 2 ? weeks.reduce((a, b) => a + b, 0) / weeks.length : null;
  return { needMs, usualMs, items, heavy: usualMs != null && needMs > usualMs };
}

// ---------- Alerts for the Today screen ----------

export const MAX_ALERTS = 3; // most important first; more than this turns into noise

export function alerts(st, now) {
  const state = norm(st);
  const out = [];
  const { courses } = state;
  const name = (key) => courseShort(courses.get(key), key);

  const c = crunch(state, now);
  if (c.heavy) {
    out.push({ tone: 'warn', icon: 'bell', parts: ['The next 7 days need about ', { b: `${hours1(c.needMs)} h` },
      ' of deadline work. You usually study ', { b: `${hours1(c.usualMs)} h` }, ' a week.'] });
  }

  const upcomingExams = state.deadlines.filter((d) => isOpen(d) && isExam(d) && dueTs(d) > now).sort(byDue);
  for (const ex of upcomingExams) {
    const m = cramming(ex, state, now);
    if (!m || !m.upcoming || m.studiedDays >= 4) continue;
    out.push({ tone: m.studiedDays <= 1 ? 'warn' : 'info', icon: 'star', parts: [
      { b: `${name(ex.courseKey)} ${kindLabel(ex.kind).toLowerCase()}` }, ` ${m.daysLeft === 0 ? 'today' : `in ${m.daysLeft} day${m.daysLeft === 1 ? '' : 's'}`}. You studied it on `,
      { b: `${m.studiedDays} of the last ${m.window} days` }, '. Spread-out sessions stick better than one long night.'] });
  }

  const fs = fairShare(state, now);
  const behind = fs.rows.filter((x) => x.behind);
  if (behind.length === 1) {
    const r = behind[0];
    out.push({ tone: 'info', icon: 'bars', parts: [{ b: name(r.key) }, ' is ', { b: `${Math.round(r.creditShare * 100)}%` },
      ' of your credits but ', { b: `${Math.round(r.hourShare * 100)}%` }, ' of your study hours in the last 3 weeks.'] });
  } else if (behind.length > 1) {
    const names = behind.map((r) => name(r.key));
    out.push({ tone: 'info', icon: 'bars', parts: [{ b: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` },
      ' get far less of your study time than their credits suggest (last 3 weeks).'] });
  }

  const recent = state.deadlines.filter((d) => isExam(d) && dueTs(d) <= now && now - dueTs(d) < 7 * 24 * HOUR);
  for (const ex of recent) {
    const m = cramming(ex, state, now);
    if (!m || m.upcoming || m.lateShare < 0.5) continue;
    out.push({ tone: 'info', icon: 'sparkle', parts: ['For the ', { b: `${name(ex.courseKey)} ${kindLabel(ex.kind).toLowerCase()}` },
      ', ', { b: `${Math.round(m.lateShare * 100)}%` }, ' of your prep was in the last 72 hours. Next time, try starting a week earlier.'] });
  }
  return out.slice(0, MAX_ALERTS);
}
