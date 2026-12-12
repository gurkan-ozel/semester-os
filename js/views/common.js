// Shared bits for the views: derived lists and small widgets.

import { h, ico, select } from '../ui.js';
import { dayKey, diffDays, formatShort } from '../date.js';
import { termCourses, courseLabel, courseShort } from '../model/courses.js';
import { dueTs, isOpen, byDue, kindLabel, isExam, loggedMs, relDays } from '../model/deadlines.js';
import { formatTime, hours1 } from '../time.js';

export function today(state, now) {
  return dayKey(now, state.settings.dayStartHour);
}

export function currentCourses(state) {
  return termCourses(state.courses, state.settings.currentTerm);
}

export const sessionsOf = (state) => [...state.sessions.values()];
export const deadlinesOf = (state) => [...state.deadlines.values()];
export const habitsOf = (state) => [...state.habits.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

export function courseColor(state, key) {
  const c = state.courses.get(key);
  return (c && c.color) || '#a39fac';
}

/** Course <select> for this term (plus the current value if it's from another term). */
export function courseSelect(state, value, attrs = {}) {
  const list = currentCourses(state);
  const opts = list.map((c) => ({ value: c.key, label: courseLabel(c) }));
  if (value && !opts.some((o) => o.value === value)) {
    opts.unshift({ value, label: courseLabel(state.courses.get(value)) || value });
  }
  if (!value) opts.unshift({ value: '', label: 'Choose a course…' });
  return select(opts, value || '', attrs);
}

export function openDeadlines(state, courseKey) {
  return deadlinesOf(state).filter((d) => isOpen(d) && (!courseKey || d.courseKey === courseKey)).sort(byDue);
}

export function dueText(d, state, now) {
  const days = diffDays(today(state, now), dayKey(dueTs(d), 0));
  const time = d.dueTime ? ` · ${d.dueTime}` : '';
  return `${formatShort(d.dueDate)}${time} · ${relDays(days)}`;
}

/** One deadline row; `onToggle` flips done, `onOpen` edits. */
export function deadlineRow(d, state, now, { onToggle, onOpen }) {
  const sessions = sessionsOf(state);
  const t = dueTs(d);
  const days = diffDays(today(state, now), dayKey(t, 0));
  const open = isOpen(d);
  const logged = loggedMs(d, sessions);
  const cls = ['row', !open && 'done', open && t < now && 'late', open && t >= now && days <= 2 && 'soon'].filter(Boolean).join(' ');
  return h('div', { class: cls, style: { '--c': courseColor(state, d.courseKey) } },
    h('button', { class: 'check', type: 'button', 'aria-pressed': String(!open), 'aria-label': open ? `Mark ${d.title} done` : `Mark ${d.title} not done`, onclick: onToggle }, open ? '' : '✓'),
    h('button', { class: 'r-main', type: 'button', style: { border: '0', background: 'none', padding: '0', textAlign: 'left' }, onclick: onOpen },
      h('div', { class: 'r-title' }, d.title),
      h('div', { class: 'r-sub' },
        h('span', { class: `tag${isExam(d) ? ' exam' : ''}` }, kindLabel(d.kind)),
        courseShort(state.courses.get(d.courseKey), d.courseKey), ' · ', dueText(d, state, now)),
      d.estHours ? h('div', {},
        h('div', { class: `bar${logged > d.estHours * 3600000 ? ' over' : ''}` }, h('i', { style: { width: `${Math.min(100, (logged / (d.estHours * 3600000)) * 100)}%` } })),
        h('div', { class: 'r-sub' }, `${hours1(logged)} of ${d.estHours} h logged`)) : null),
  );
}

export function sessionRowText(s) {
  const segs = s.segments || [];
  if (!segs.length) return '';
  return `${formatShort(dayKey(segs[0].start, 0))} · ${formatTime(segs[0].start)}–${formatTime(segs[segs.length - 1].end)}`;
}

export function emptyState(title, text, button) {
  return h('div', { class: 'empty-state' },
    h('div', { class: 'empty-art' }, ico('book', { size: 96 })),
    h('h2', {}, title), h('p', {}, text), button || null);
}

export function sectionTitle(text, right) {
  return h('div', { class: 'row-between section-title' }, h('span', {}, text), right || null);
}
