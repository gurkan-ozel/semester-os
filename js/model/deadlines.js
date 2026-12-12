// Deadlines: assignments and exams, each tied to a course key.

import { isKey } from '../date.js';
import { parseHHMM } from '../time.js';

export const KINDS = [
  { id: 'assignment', label: 'Assignment', exam: false },
  { id: 'project', label: 'Project', exam: false },
  { id: 'quiz', label: 'Quiz', exam: true },
  { id: 'midterm', label: 'Midterm', exam: true },
  { id: 'final', label: 'Final', exam: true },
  { id: 'other', label: 'Other', exam: false },
];

export function kindLabel(id) {
  const k = KINDS.find((x) => x.id === id);
  return k ? k.label : 'Other';
}

export function isExam(d) {
  const k = KINDS.find((x) => x.id === d.kind);
  return !!(k && k.exam);
}

export class DeadlineError extends Error {}

/** Validates form input and returns a clean deadline document. */
export function cleanDeadline(input, { id, now, old } = {}) {
  const title = String(input.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!input.courseKey) throw new DeadlineError('Pick a course.');
  if (!isKey(input.dueDate)) throw new DeadlineError('Pick a due date.');
  const kind = KINDS.some((k) => k.id === input.kind) ? input.kind : 'assignment';
  const dueTime = input.dueTime && parseHHMM(input.dueTime) != null ? input.dueTime : null;
  const num = (v, max) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 10) / 10 : null;
  };
  const status = ['todo', 'doing', 'done'].includes(input.status) ? input.status : 'todo';
  return {
    ...(old || {}),
    id,
    courseKey: input.courseKey,
    kind,
    title: title || kindLabel(kind),
    dueDate: input.dueDate,
    dueTime,
    weight: num(input.weight, 100),
    estHours: num(input.estHours, 200),
    status,
    doneAt: status === 'done' ? (old && old.doneAt) || now : null,
    createdAt: (old && old.createdAt) || now,
    updatedAt: now,
  };
}

/** Due moment as a timestamp (end of day when no time is set). */
export function dueTs(d) {
  const [y, m, day] = d.dueDate.split('-').map(Number);
  const min = d.dueTime ? parseHHMM(d.dueTime) : 23 * 60 + 59;
  return new Date(y, m - 1, day, Math.floor(min / 60), min % 60).getTime();
}

export function isOpen(d) {
  return d.status !== 'done';
}

export function byDue(a, b) {
  return dueTs(a) - dueTs(b);
}

/** Time logged against a deadline (sessions linked with deadlineId). */
export function loggedMs(deadline, sessions) {
  let sum = 0;
  for (const s of sessions) {
    if (s.deadlineId !== deadline.id) continue;
    for (const g of s.segments || []) sum += Math.max(0, g.end - g.start);
  }
  return sum;
}

/** "in 3 days", "tomorrow", "today", "2 days ago" — by calendar day. */
export function relDays(days) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
