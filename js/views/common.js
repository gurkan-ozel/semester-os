// Shared bits for the views: derived lists and small widgets.

import { h, ico, select } from '../ui.js';
import { dayKey, diffDays, formatShort } from '../date.js';
import { termCourses, courseLabel, courseShort } from '../model/courses.js';
import { dueTs, isOpen, byDue, kindLabel, isExam, loggedMs, relDays } from '../model/deadlines.js';
import { formatTime, hours1 } from '../time.js';
import { semLogo, xLogo } from '../icons.js';
import * as A from '../anim.js';
import * as SFX from '../sfx.js';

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
  return h('div', { class: cls, 'data-id': d.id, style: { '--c': courseColor(state, d.courseKey) } },
    h('button', { class: 'check', type: 'button', 'aria-pressed': String(!open), 'aria-label': open ? `Mark ${d.title} done` : `Mark ${d.title} not done`, onclick: onToggle },
      open ? '' : ico('x', { size: 20, stroke: '#ffffff', width: 6.5 })),
    h('button', { class: 'r-main', type: 'button', style: { border: '0', background: 'none', padding: '0', textAlign: 'left' }, onclick: onOpen },
      h('div', { class: 'r-title' }, d.title),
      h('div', { class: 'r-sub' },
        h('span', { class: `tag${isExam(d) ? ' exam' : ''}` }, kindLabel(d.kind)),
        courseChip(state, d.courseKey), dueText(d, state, now)),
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

/** Small pill in the course colour (deadline and session rows). */
export function courseChip(state, key) {
  return h('span', { class: 'course-chip', style: { '--cc': courseColor(state, key) } }, courseShort(state.courses.get(key), key));
}

export function emptyState(title, text, button, { art = semLogo(110) } = {}) {
  return h('div', { class: 'empty-state' },
    h('div', { class: 'empty-art' }, art),
    h('h2', {}, title), h('p', {}, text), button || null);
}

/** A friendly one-line empty note with a little sticker. */
export function emptyNote(emoji, text, ...more) {
  return h('p', { class: 'empty friendly' }, h('span', { class: 'empty-sticker', 'aria-hidden': 'true' }, emoji), h('span', {}, text, ...more));
}

/**
 * Every tab's header: logo (the one that throws the "all done today" party), eyebrow, title,
 * doodle dots behind it, and optional buttons on the right.
 */
export function pageHeader(ctx, { title, eyebrow, logo = 'sem', right = null }) {
  const done = ctx.day && ctx.day.all;
  return h('header', { class: `top doodle${done ? ' all-done' : ''}` },
    h('span', { class: `logo app-logo${logo === 'x' ? ' chains-logo' : ''}` }, logo === 'x' ? xLogo(52) : semLogo(52)),
    h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, done ? 'All done today ✨' : eyebrow), h('h1', {}, title)),
    right);
}

/**
 * One-line reaction: sound + squash + optional burst / "+1" label at an element.
 * Sounds always play; the anim helpers skip the big motion when reduced motion is on.
 */
export function celebrate(el, { sound, burst = false, color, count = 10, spread = 0.7, kinds, plus, squash = true, haptic = false } = {}) {
  if (sound) SFX.play(sound);
  if (haptic) A.haptic();
  if (!el || !el.isConnected) return null;
  if (squash) A.squash(el);
  const c = A.center(el);
  if (burst) A.burst(c.x, c.y, { color, count, spread, kinds });
  if (plus) A.plusOne(c.x + 10, c.y - 24, color || '#0d9c8b', plus);
  return c;
}

/** Numbers marked data-pop="name": remember them now, flip the ones that changed after the next render. */
export function rememberNumbers() {
  const old = new Map([...document.querySelectorAll('[data-pop]')].map((el) => [el.dataset.pop, el.textContent]));
  return () => {
    for (const el of document.querySelectorAll('[data-pop]')) {
      const was = old.get(el.dataset.pop);
      if (was != null && was !== el.textContent) A.popNumber(el, was);
    }
  };
}

/** Resolves when an animation ends, or after its planned time if frames are throttled. */
export function settle(anim, ms) {
  return Promise.race([anim.finished.catch(() => {}), A.wait(ms + 60)]);
}

/** Wraps a number so popNumber can flip it in place. */
export function popNum(name, text) {
  return h('span', { class: 'pop-host' }, h('span', { 'data-pop': name }, text));
}

export function sectionTitle(text, right) {
  return h('div', { class: 'row-between section-title' }, h('span', {}, text), right || null);
}
