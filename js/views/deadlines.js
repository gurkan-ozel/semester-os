// Deadlines: assignments and exams per course, grouped by week, with honest estimates.

import { h, sheet, field, errorBox, toast, confirmSheet, select, parts } from '../ui.js';
import { KINDS, cleanDeadline, DeadlineError, dueTs, isOpen, byDue } from '../model/deadlines.js';
import { estimateMultiplier, suggestHours } from '../insights.js';
import { mondayOf, addDays, dayKey, formatShort } from '../date.js';
import { newId } from '../store.js';
import { displayCode } from '../terms.js';
import * as A from '../anim.js';
import * as SFX from '../sfx.js';
import { stickerX } from '../icons.js';
import { currentCourses, deadlinesOf, sessionsOf, today, courseSelect, deadlineRow, emptyState, emptyNote, courseColor, pageHeader, rememberNumbers, settle } from './common.js';

let filter = '';
let showDone = false;
const busy = new Set();

const freshRow = (id) => document.querySelector(`.row[data-id="${CSS.escape(id)}"]`);

/** Deadlines due this week (Mon–Sun of today). */
function thisWeek(st, now) {
  const mon = mondayOf(today(st, now));
  const sun = addDays(mon, 6);
  return deadlinesOf(st).filter((x) => x.dueDate >= mon && x.dueDate <= sun);
}

export async function toggleDone(ctx, d, btn) {
  if (busy.has(d.id)) return;
  const st = ctx.store.state;
  const done = isOpen(d);
  const write = () => ctx.store.put('deadlines', { ...d, status: done ? 'done' : 'todo', doneAt: done ? Date.now() : null, updatedAt: Date.now() });
  if (!done) { // undo
    SFX.play('untick');
    ctx.afterRender(() => { const r = freshRow(d.id); if (r) A.jiggle(r); });
    await write();
    return;
  }
  busy.add(d.id);
  SFX.play('tick'); A.haptic();
  const flip = rememberNumbers(); // e.g. Today's "Due in 7 days" tile
  const color = courseColor(st, d.courseKey);
  const week = thisWeek(st, Date.now());
  const cleared = week.some((x) => x.id === d.id) && week.filter(isOpen).length === 1;
  try {
    // The row leaves the open list when saved, so the X draws first and then the save happens.
    if (btn && btn.isConnected && !A.reduced()) {
      const x = stickerX({ size: 26, color: '#ffffff', width: 6 });
      btn.setAttribute('aria-pressed', 'true');
      btn.replaceChildren(x);
      A.squash(btn);
      A.drawX(x, { delay: 40 });
      const p = A.center(btn);
      setTimeout(() => A.burst(p.x, p.y, { color, count: 10, spread: 0.7 }), 220);
      await A.wait(560);
      const row = btn.closest('.row');
      if (row && row.isConnected) {
        await settle(row.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(14px) scale(.96)', opacity: 0 }],
          { duration: 240, easing: 'ease-in', fill: 'forwards' }), 240);
      }
    }
    ctx.afterRender(flip);
    await write();
  } finally { busy.delete(d.id); }
  if (cleared) {
    const n = week.length;
    await A.wait(A.reduced() ? 0 : 200);
    SFX.play('fanfare');
    await A.milestone({ n, color, unit: 'DONE THIS WEEK', title: 'Week cleared!', sub: 'Nothing left due this week. Go touch grass.' });
  }
}

export function renderDeadlines(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const courses = currentCourses(st);
  const openCount = deadlinesOf(st).filter(isOpen).length;
  const out = [pageHeader(ctx, { title: 'Deadlines', eyebrow: openCount ? `${openCount} open` : 'All clear' })];
  if (!courses.length) {
    out.push(emptyState('No courses yet', 'Deadlines belong to courses. Import courses.csv in Settings first, then nothing sneaks up on you.',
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
  if (!open.length) out.push(emptyNote('cal', 'No deadlines. Go touch grass, and add the next one when you hear about it.'));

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
        if (!old) {
          SFX.play('coin');
          ctx.afterRender(() => { const r = freshRow(doc.id); if (r) A.entrance([r]); });
        }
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
        old ? h('button', { class: 'danger-btn', type: 'button', onclick: () => confirmSheet('Delete this deadline?', 'Study sessions linked to it stay, just unlinked.', 'Delete', async () => {
          SFX.play('oops');
          const r = freshRow(old.id);
          if (r && !A.reduced()) await settle(r.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' }), 300);
          await ctx.store.remove('deadlines', old.id);
        }, { danger: true }) }, 'Delete') : null,
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  }, { color: old ? courseColor(st, old.courseKey) : null });
}
