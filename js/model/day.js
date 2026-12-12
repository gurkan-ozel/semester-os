// "All done today": every chain settled, nothing due today left open, and the daily study goal met.
// Pure functions, so the rule and the once-a-day party flag are unit-tested.

import { compute } from '../streak.js';
import { effectiveMarks } from './habits.js';
import { isOpen } from './deadlines.js';
import * as SE from './sessions.js';
import { dayKey } from '../date.js';

/** A chain is settled today when it's ticked/frozen, its weekly target is met, or today is a rest day. */
export function habitSettled(habit, sessions, todayKey, startHour) {
  const r = compute(habit, effectiveMarks(habit, sessions, startHour), todayKey);
  if (r.todayMark) return true;
  if (habit.schedule.type === 'weekly') return !!(r.week && r.week.passed);
  return !r.todayRequired;
}

export const goalMinutes = (settings) => Math.max(10, +settings.dailyGoalMin || 180);

/** Study time today: saved sessions plus the running timer. */
export function studiedTodayMs({ sessions, settings }, now) {
  const t = dayKey(now, settings.dayStartHour);
  const ms = [...SE.totalsByCourse(sessions, SE.dayRange(t, t, settings.dayStartHour)).values()].reduce((a, b) => a + b, 0);
  return ms + (settings.active ? SE.timerElapsed(settings.active, now) : 0);
}

/**
 * {habits, deadlines, sessions: arrays; settings} → {today, chains, deadlines, goal, all}.
 * With no chains the chain part counts as done; the study goal always has to be met.
 */
export function dayStatus({ habits, deadlines, sessions, settings }, now) {
  const t = dayKey(now, settings.dayStartHour);
  const chains = habits.every((x) => habitSettled(x, sessions, t, settings.dayStartHour));
  const dueOpen = deadlines.filter((d) => isOpen(d) && d.dueDate === t).length;
  const goal = studiedTodayMs({ sessions, settings }, now) >= goalMinutes(settings) * 60000;
  return { today: t, chains, deadlines: dueOpen === 0, goal, all: chains && dueOpen === 0 && goal };
}

/** The party plays once per day: only when all done and not yet celebrated today. */
export function shouldCelebrate(allDone, celebratedDay, todayKey) {
  return !!allDone && celebratedDay !== todayKey;
}
