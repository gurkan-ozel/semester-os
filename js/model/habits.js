// Habits (X-style chains). A habit may have an autoRule: days on which you studied at least
// `minMinutes` (any course, or one course) count as done. Those days are derived from the
// sessions every time, never stored, so deleting a session also removes its tick.

import { cleanSchedule } from './schedule.js';
import { msByDay } from './sessions.js';
import { MINUTE } from '../time.js';

export const MAX_HABITS = 8;
export const MAX_NAME = 30;

export class HabitError extends Error {}

export function cleanName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

export function cleanHabit(input, { id, now, old, todayKey }) {
  const name = cleanName(input.name);
  if (!name) throw new HabitError('Give your habit a name.');
  const schedule = cleanSchedule(input.schedule);
  if (!schedule) throw new HabitError('Pick when this habit is due.');
  let autoRule = null;
  if (input.autoRule) {
    const min = Math.round(Number(input.autoRule.minMinutes));
    if (!(min >= 1 && min <= 600)) throw new HabitError('Minutes must be between 1 and 600.');
    autoRule = { minMinutes: min, courseKey: input.autoRule.courseKey || null };
  }
  return {
    ...(old || {}),
    id,
    name,
    color: input.color || (old && old.color) || '#0d9c8b',
    schedule,
    autoRule,
    since: (old && old.since) || todayKey,
    marks: (old && old.marks) || {},
    createdAt: (old && old.createdAt) || now,
    updatedAt: now,
  };
}

/** Day keys on which the auto rule is met. */
export function autoDays(habit, sessions, startHour) {
  const out = new Set();
  const r = habit.autoRule;
  if (!r) return out;
  const filter = r.courseKey ? (s) => s.courseKey === r.courseKey : () => true;
  for (const [k, ms] of msByDay(sessions, startHour, filter)) {
    if (ms >= r.minMinutes * MINUTE) out.add(k);
  }
  return out;
}

/** Stored marks plus auto days → what the streak engine sees. Auto wins over freeze. */
export function effectiveMarks(habit, sessions, startHour) {
  const marks = { ...(habit.marks || {}) };
  if (habit.autoRule) {
    for (const k of Object.keys(marks)) if (marks[k] === 'done') delete marks[k]; // no manual ticks
    for (const k of autoDays(habit, sessions, startHour)) marks[k] = 'done';
  }
  return marks;
}
