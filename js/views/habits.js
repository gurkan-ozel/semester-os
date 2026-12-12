// Habits: X-style chains. A chain can tick itself from study sessions (autoRule).

import { h, ico, sheet, field, errorBox, toast, confirmSheet, select } from '../ui.js';
import { compute } from '../streak.js';
import { addDays, DAY_LETTERS, weekday } from '../date.js';
import { cleanHabit, HabitError, effectiveMarks, autoDays, MAX_HABITS } from '../model/habits.js';
import { scheduleText } from '../model/schedule.js';
import { PALETTE, courseShort } from '../model/courses.js';
import { newId } from '../store.js';
import { squash, burst, center } from '../anim.js';
import { stickerX } from '../icons.js';
import { habitsOf, sessionsOf, today, currentCourses } from './common.js';

export function habitCards(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const t = today(st, now);
  const sessions = sessionsOf(st);
  const h0 = st.settings.dayStartHour;
  return habitsOf(st).map((habit, i) => {
    const marks = effectiveMarks(habit, sessions, h0);
    const auto = habit.autoRule ? autoDays(habit, sessions, h0) : new Set();
    const r = compute(habit, marks, t);
    const mark = marks[t];
    const strip = h('div', { class: 'hc-strip' });
    for (let d = -6; d <= 0; d++) {
      const k = addDays(t, d);
      const m = marks[k];
      const cls = ['day-cell', m === 'done' && 'done', m === 'freeze' && 'freeze', d === 0 && 'today', k < habit.since && 'pre'].filter(Boolean).join(' ');
      strip.append(h('div', { class: cls }, h('span', { class: 'lbl' }, DAY_LETTERS[weekday(k)]),
        h('span', { class: 'day-ring' }, auto.has(k) ? ico('timer', { size: 16, stroke: '#fff', width: 4 }) : m === 'done' ? ico('x', { size: 16, stroke: '#fff', width: 5 }) : m === 'freeze' ? ico('snow', { size: 16 }) : null)));
    }
    const xBtn = habit.autoRule
      ? h('div', { class: `x-btn ${mark === 'done' ? 'done' : 'open'}`, 'aria-label': mark === 'done' ? 'Ticked by your study time' : 'Ticks itself when you study' },
        mark === 'done' ? stickerX({ size: 66 }) : ico('timer', { size: 52, cls: 'x-ghost' }))
      : h('button', { class: `x-btn ${mark === 'done' ? 'done' : mark === 'freeze' ? 'frozen' : 'open'}`, type: 'button', 'aria-pressed': String(mark === 'done'),
        'aria-label': mark === 'done' ? `Untick ${habit.name} for today` : `Tick ${habit.name} for today`,
        onclick: (e) => tick(ctx, habit, t, e.currentTarget) },
      mark === 'done' ? stickerX({ size: 66 }) : mark === 'freeze' ? ico('snow', { size: 52 }) : ico('x', { size: 60, cls: 'x-ghost', width: 6 }));
    const rule = habit.autoRule
      ? h('span', { class: 'auto-badge' }, ico('timer', { size: 16 }), `Auto: ${habit.autoRule.minMinutes} min of ${habit.autoRule.courseKey ? courseShort(st.courses.get(habit.autoRule.courseKey), habit.autoRule.courseKey) : 'any course'}`)
      : h('span', { class: 'hc-status' }, scheduleText(habit.schedule));
    return h('div', { class: 'habit-card', style: { '--c': habit.color, '--tilt': `${[-0.6, 0.5, -0.3, 0.7][i % 4]}deg` } },
      h('div', { class: 'hc-head' }, h('button', { class: 'hc-name', type: 'button', onclick: () => habitSheet(ctx, habit) }, h('span', { class: 'nm' }, habit.name)),
        h('span', { class: 'hc-best' }, ico('trophy', { size: 16 }), `Best ${r.best}`)),
      h('div', { class: 'hc-main' },
        h('div', { class: 'hc-streak' }, h('div', { class: 'hc-num-wrap' }, h('span', { class: `hc-num${r.current ? '' : ' zero'}` }, String(r.current)),
          h('span', { class: `hc-flame ${r.current ? 'lit' : 'out'}` }, ico('flame', { size: 40 }))), h('div', { class: 'hc-unit' }, 'day streak')),
        xBtn),
      strip,
      h('div', { class: 'hc-foot' }, rule,
        h('button', { class: 'freeze-btn', type: 'button', 'aria-pressed': String(mark === 'freeze'), onclick: () => freeze(ctx, habit, t) }, ico('snow', { size: 18 }), mark === 'freeze' ? 'Frozen' : 'Freeze')),
    );
  });
}

async function tick(ctx, habit, t, btn) {
  const marks = { ...(habit.marks || {}) };
  const on = marks[t] !== 'done';
  if (on) marks[t] = 'done'; else delete marks[t];
  squash(btn);
  if (on) { const p = center(btn); burst(p.x, p.y, { color: habit.color }); }
  await ctx.store.put('habits', { ...habit, marks, updatedAt: Date.now() });
}

async function freeze(ctx, habit, t) {
  const marks = { ...(habit.marks || {}) };
  if (marks[t] === 'freeze') delete marks[t]; else marks[t] = 'freeze';
  await ctx.store.put('habits', { ...habit, marks, updatedAt: Date.now() });
}

export function habitSheet(ctx, old = null) {
  const st = ctx.store.state;
  if (!old && st.habits.size >= MAX_HABITS) { toast(`You can keep up to ${MAX_HABITS} chains.`); return; }
  sheet(old ? old.name : 'New chain', (close) => {
    const err = errorBox();
    const name = h('input', { class: 'input', type: 'text', maxlength: '30', placeholder: 'e.g. Study', value: old ? old.name : '' });
    const sched = old ? old.schedule : { type: 'daily' };
    const type = select([{ value: 'daily', label: 'Every day' }, { value: 'weekly', label: 'N times a week' }, { value: 'weekdays', label: 'Specific weekdays' }], sched.type);
    const times = h('input', { class: 'input', type: 'number', min: '1', max: '7', value: sched.times || 3 });
    const days = new Set(sched.days || [1, 2, 3, 4, 5]);
    const picks = h('div', { class: 'weekday-picks' }, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(days.has(d)),
      onclick: (e) => { if (days.has(d)) days.delete(d); else days.add(d); e.currentTarget.setAttribute('aria-pressed', String(days.has(d))); } }, DAY_LETTERS[d])));
    const timesF = field('Times a week', times);
    const syncType = () => { timesF.hidden = type.value !== 'weekly'; picks.hidden = type.value !== 'weekdays'; };
    type.addEventListener('change', syncType);
    syncType();

    const autoOn = h('input', { type: 'checkbox', checked: !!(old && old.autoRule) });
    const mins = h('input', { class: 'input', type: 'number', min: '1', max: '600', value: old && old.autoRule ? old.autoRule.minMinutes : 25 });
    const ruleKey = old && old.autoRule ? old.autoRule.courseKey || '' : '';
    const courseOpts = [{ value: '', label: 'Any course' }, ...currentCourses(st).map((c) => ({ value: c.key, label: courseShort(c) }))];
    if (ruleKey && !courseOpts.some((o) => o.value === ruleKey)) courseOpts.push({ value: ruleKey, label: courseShort(st.courses.get(ruleKey), ruleKey) });
    const courseSel = select(courseOpts, ruleKey);
    const autoBox = h('div', {}, h('div', { class: 'grid2' }, field('At least (minutes)', mins), field('Of', courseSel)));
    const syncAuto = () => { autoBox.hidden = !autoOn.checked; };
    autoOn.addEventListener('change', syncAuto);
    syncAuto();

    let color = old ? old.color : PALETTE[st.habits.size % 6];
    const pal = h('div', { class: 'palette' }, PALETTE.slice(0, 6).map((c) => h('button', { type: 'button', style: { '--c': c }, 'aria-label': `Colour ${c}`, 'aria-pressed': String(c === color),
      onclick: (e) => { color = c; pal.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } })));

    return [
      field('Name', name),
      field('When', type), timesF, picks,
      h('label', { class: 'form-field inline' }, autoOn, 'Tick it automatically from my study timer'),
      autoBox,
      currentCourses(st).length ? null : h('p', { class: 'hint' }, 'Tip: import your courses first to tie a chain to one course.'),
      field('Colour', pal), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          try {
            const schedule = type.value === 'weekly' ? { type: 'weekly', times: Number(times.value) }
              : type.value === 'weekdays' ? { type: 'weekdays', days: [...days] } : { type: 'daily' };
            const doc = cleanHabit({ name: name.value, schedule, color, autoRule: autoOn.checked ? { minMinutes: mins.value, courseKey: courseSel.value || null } : null },
              { id: old ? old.id : newId(), now: Date.now(), old, todayKey: today(st, Date.now()) });
            await ctx.store.put('habits', doc);
            close();
          } catch (e) { if (e instanceof HabitError) err.show(e.message); else throw e; }
        } }, old ? 'Save' : 'Add chain'),
        old ? h('button', { class: 'danger-btn', type: 'button', onclick: () => confirmSheet(`Delete “${old.name}”?`, 'Its whole history goes too. This can’t be undone.', 'Delete', () => ctx.store.remove('habits', old.id), { danger: true }) }, 'Delete') : null,
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  }, { color: old ? old.color : null });
}
