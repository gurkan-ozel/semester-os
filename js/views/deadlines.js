// Deadlines: assignments and exams per course, grouped by week, with honest estimates.

import { h, sheet, field, errorBox, toast, confirmSheet, select, parts } from '../ui.js';
import { KINDS, cleanDeadline, DeadlineError, dueTs, isOpen, byDue } from '../model/deadlines.js';
import { estimateMultiplier, suggestHours } from '../insights.js';
import { mondayOf, addDays, dayKey, formatShort } from '../date.js';
import { newId } from '../store.js';
import { displayCode } from '../terms.js';
import { burst, center } from '../anim.js';
import { currentCourses, deadlinesOf, sessionsOf, today, courseSelect, deadlineRow, emptyState, courseColor } from './common.js';

let filter = '';
let showDone = false;

export async function toggleDone(ctx, d, btn) {
  const done = isOpen(d);
  await ctx.store.put('deadlines', { ...d, status: done ? 'done' : 'todo', doneAt: done ? Date.now() : null, updatedAt: Date.now() });
  if (done && btn) { const p = center(btn); burst(p.x, p.y, { color: courseColor(ctx.store.state, d.courseKey), count: 10 }); }
}

export function renderDeadlines(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const courses = currentCourses(st);
  const out = [h('header', { class: 'top plain' }, h('h1', {}, 'Deadlines'))];
  if (!courses.length) {
    out.push(emptyState('No courses yet', 'Deadlines belong to courses. Import courses.csv in Settings first.',
      h('button', { class: 'primary-btn', type: 'button', onclick: () => ctx.openSettings() }, 'Open Settings')));
    return out;
  }
  out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => deadlineSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'Add assignment or exam'));

  out.push(h('div', { class: 'chip-row' },
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!filter), style: { '--c': 'var(--ink)' }, onclick: () => { filter = ''; ctx.render(); } }, 'All'),
    courses.map((c) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === c.key), style: { '--c': c.color }, onclick: () => { filter = c.key; ctx.render(); } },
      h('span', { class: 'dot' }), displayCode(c.code)))));

  const all = deadlinesOf(st).filter((d) => !filter || d.courseKey === filter).sort(byDue);
  const open = all.filter(isOpen);
  const done = all.filter((d) => !isOpen(d)).reverse();
  if (!open.length) out.push(h('p', { class: 'empty' }, 'Nothing open. Add the next assignment or exam when you hear about it.'));

  const thisMon = mondayOf(today(st, now));
  let lastHead = null;
  const list = h('div', { class: 'list' });
  for (const d of open) {
    const mon = mondayOf(dayKey(dueTs(d), 0));
    const head = dueTs(d) < now ? 'Overdue' : mon === thisMon ? 'This week' : mon === addDays(thisMon, 7) ? 'Next week' : `Week of ${formatShort(mon)}`;
    if (head !== lastHead) { list.append(h('div', { class: 'week-head' }, head)); lastHead = head; }
    list.append(deadlineRow(d, st, now, { onToggle: (e) => toggleDone(ctx, d, e.currentTarget), onOpen: () => deadlineSheet(ctx, d) }));
  }
  out.push(list);

  if (done.length) {
    out.push(h('button', { class: 'link-btn', type: 'button', onclick: () => { showDone = !showDone; ctx.render(); } }, showDone ? 'Hide done' : `Show done (${done.length})`));
    if (showDone) out.push(h('div', { class: 'list' }, done.map((d) => deadlineRow(d, st, now, { onToggle: () => toggleDone(ctx, d), onOpen: () => deadlineSheet(ctx, d) }))));
  }
  return out;
}

export function deadlineSheet(ctx, old = null, preset = {}) {
  const st = ctx.store.state;
  const mult = estimateMultiplier({ deadlines: deadlinesOf(st), sessions: sessionsOf(st) });
  sheet(old ? 'Edit deadline' : 'New deadline', (close) => {
    const err = errorBox();
    const course = courseSelect(st, old ? old.courseKey : preset.courseKey || filter || '');
    const kind = select(KINDS.map((k) => ({ value: k.id, label: k.label })), old ? old.kind : 'assignment');
    const title = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'e.g. Problem set 4', value: old ? old.title : '' });
    const date = h('input', { class: 'input', type: 'date', value: old ? old.dueDate : '' });
    const time = h('input', { class: 'input', type: 'time', value: old && old.dueTime ? old.dueTime : '' });
    const weight = h('input', { class: 'input', type: 'number', min: '0', max: '100', step: '1', inputmode: 'decimal', placeholder: '%', value: old && old.weight ? old.weight : '' });
    const est = h('input', { class: 'input', type: 'number', min: '0', max: '200', step: '0.5', inputmode: 'decimal', placeholder: 'hours', value: old && old.estHours ? old.estHours : '' });
    const hint = h('div', { class: 'hint' });
    const updateHint = () => {
      const s = suggestHours(parseFloat(est.value), mult);
      hint.replaceChildren(...(s && s !== parseFloat(est.value)
        ? parts(['You usually take ', { b: `${mult.ratio}×` }, ` your guess (last ${mult.n}). Plan `, { b: `${s} h` }, '? '])
          .concat(h('button', { class: 'mini-btn', type: 'button', onclick: () => { est.value = s; updateHint(); } }, `Use ${s} h`))
        : mult ? [] : ['After 3 finished deadlines with estimates, I’ll show how your guesses compare with your real hours.']));
    };
    est.addEventListener('input', updateHint);
    updateHint();
    const save = async () => {
      try {
        const doc = cleanDeadline({ courseKey: course.value, kind: kind.value, title: title.value, dueDate: date.value, dueTime: time.value,
          weight: weight.value, estHours: est.value, status: old ? old.status : 'todo' }, { id: old ? old.id : newId(), now: Date.now(), old });
        await ctx.store.put('deadlines', doc);
        close();
        toast(old ? 'Saved.' : 'Added. The timer can now count toward it.');
      } catch (e) {
        if (e instanceof DeadlineError) err.show(e.message); else throw e;
      }
    };
    return [
      field('Course', course),
      h('div', { class: 'grid2' }, field('Type', kind), field('Due date', date)),
      field('Title', title),
      h('div', { class: 'grid2' }, field('Time (optional)', time), field('Weight % (optional)', weight)),
      field('Estimated hours (optional)', est, hint),
      err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: save }, old ? 'Save' : 'Add'),
        old ? h('button', { class: 'danger-btn', type: 'button', onclick: () => confirmSheet('Delete this deadline?', 'Study sessions linked to it stay, just unlinked.', 'Delete', () => ctx.store.remove('deadlines', old.id), { danger: true }) }, 'Delete') : null,
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  }, { color: old ? courseColor(st, old.courseKey) : null });
}
