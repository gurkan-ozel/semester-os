// Chains: X ("don't break the chain") inside Semester OS — ported from x-chain/js/app.js.
// Big X cards with the full tick animation, milestone parties, chain-break notes, a month
// calendar to fix past days, and Stats (tiles, 12-month heatmap, trophy shelf).
// A chain can also tick itself from study time (autoRule); those days are derived from the
// sessions every time, so they need no tap and vanish if the session is deleted.

import { h, ico, sheet, field, errorBox, toast, confirmSheet, select, closeSheet } from '../ui.js';
import { compute, isRequired, crossedMilestone, EARN_EVERY, MAX_FREEZES } from '../streak.js';
import * as D from '../date.js';
import { cleanHabit, HabitError, effectiveMarks, autoDays, MAX_HABITS } from '../model/habits.js';
import { PALETTE, courseShort } from '../model/courses.js';
import { newId } from '../store.js';
import * as A from '../anim.js';
import { stickerX, xLogo } from '../icons.js';
import * as SFX from '../sfx.js';
import { habitsOf, sessionsOf, today, currentCourses, pageHeader } from './common.js';

const TILTS = ['-0.8deg', '0.6deg', '-0.4deg', '0.8deg'];
let statsHabitId = null;
let busy = false;

// ---------- derived state ----------

function view(ctx, habit) {
  const st = ctx.store.state;
  const t = today(st, Date.now());
  const sessions = sessionsOf(st);
  const h0 = st.settings.dayStartHour;
  const marks = effectiveMarks(habit, sessions, h0);
  const auto = habit.autoRule ? autoDays(habit, sessions, h0) : new Set();
  return { t, marks, auto, r: compute(habit, marks, t) };
}

function scheduleText(s) {
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'weekly') return `${s.times}× a week`;
  const d = [...s.days].sort().join(',');
  if (d === '1,2,3,4,5') return 'Weekdays';
  if (d === '0,6') return 'Weekends';
  return [1, 2, 3, 4, 5, 6, 0].filter((x) => s.days.includes(x)).map((x) => D.DAY_SHORT[x]).join(', ');
}

const unitWord = (habit, n) => (habit.schedule.type === 'daily' ? (n === 1 ? 'day' : 'days') : n === 1 ? 'X' : 'X’s');

function dayState(habit, v, k) {
  const m = v.marks[k];
  if (k > v.t) return 'future';
  if (m === 'done') return 'done';
  if (m === 'freeze' || v.r.autoFrozen.has(k)) return 'freeze';
  if (k < v.r.start) return 'pre';
  if (habit.schedule.type === 'weekdays' && !isRequired(habit.schedule, k)) return 'off';
  if (habit.schedule.type === 'weekly') return 'open';
  if (k < v.t && k >= v.r.start) return 'miss';
  return 'open';
}

function linkedDay(habit, v, k) {
  const { r, t } = v;
  if (r.runs.some((run) => !run.current && k >= run.start && k <= run.end)) return true;
  if (!r.currentRunStart || k < r.currentRunStart || k > t) return false;
  if (k < t) return true;
  const s = dayState(habit, v, k);
  return s === 'done' || s === 'freeze' || s === 'off';
}

function isSettled(habit, v) {
  if (v.r.todayMark) return true;
  if (habit.schedule.type === 'weekly') return !!(v.r.week && v.r.week.passed);
  return !v.r.todayRequired;
}

function allDoneToday(ctx) {
  const hs = habitsOf(ctx.store.state);
  return hs.length > 0 && hs.every((x) => isSettled(x, view(ctx, x)));
}

function ruleText(st, habit) {
  const r = habit.autoRule;
  return `${r.minMinutes} min of ${r.courseKey ? courseShort(st.courses.get(r.courseKey), r.courseKey) : 'any course'}`;
}

// ---------- the big card ----------

function buildCard(ctx, habit, idx) {
  const st = ctx.store.state;
  const v = view(ctx, habit);
  const { r, t } = v;
  const card = h('article', { class: 'habit-card', 'data-id': habit.id, style: { '--c': habit.color, '--tilt': TILTS[idx % TILTS.length] } });
  const head = h('header', { class: 'hc-head' },
    h('button', { type: 'button', class: 'hc-name', onclick: () => calendarSheet(ctx, habit.id), 'aria-label': `${habit.name}: open calendar` },
      h('span', { class: 'nm' }, habit.name), ico('chevR', { size: 16, width: 5 })),
    h('div', { class: 'hc-badges' },
      r.freezes > 0 ? h('span', { class: 'hc-freezes', title: `${r.freezes} saved freeze${r.freezes > 1 ? 's' : ''}: a missed day uses one by itself`,
        'aria-label': `${r.freezes} saved freeze${r.freezes > 1 ? 's' : ''}` }, ico('snow', { size: 16, width: 4 }), String(r.freezes)) : null,
      r.best > 0 ? h('span', { class: 'hc-best' }, ico('trophy', { size: 18, fill: '#ffd23f', width: 3.6 }), `best ${r.best}`) : null));

  const cur = r.current;
  const unit = cur === 0 ? (r.best > 0 ? 'start a new chain!' : "let's start!")
    : `${unitWord(habit, cur)} in a row${habit.schedule.type === 'weekly' && r.weeks ? ` · ${r.weeks} wk` : ''}`;
  const streak = h('div', { class: 'hc-streak' },
    h('div', { class: 'hc-num-wrap' },
      h('span', { class: `hc-flame ${cur > 0 ? 'lit' : 'out'}` }, ico('flame', { size: 40, width: 3.2 })),
      h('span', { class: `hc-num${cur === 0 ? ' zero' : ''}` }, String(cur))),
    h('div', { class: 'hc-unit' }, unit));

  const mark = r.todayMark;
  let btn;
  if (habit.autoRule) {
    btn = h('div', { class: `x-btn ${mark === 'done' ? 'done' : mark === 'freeze' ? 'frozen' : 'open'}`, role: 'img',
      'aria-label': mark === 'done' ? `${habit.name}: ticked by your study time today` : `${habit.name}: ticks itself after ${ruleText(st, habit)}` },
    mark === 'done' ? stickerX({ size: 74, color: '#ffffff', width: 7 }) : mark === 'freeze' ? ico('snow', { size: 58, width: 3.8 }) : ico('timer', { size: 56, width: 3.6, cls: 'x-ghost' }));
  } else {
    btn = h('button', {
      type: 'button', class: `x-btn ${mark === 'done' ? 'done' : mark === 'freeze' ? 'frozen' : 'open'}`,
      'aria-pressed': String(mark === 'done'),
      'aria-label': mark === 'done' ? `${habit.name}: done today. Tap to undo` : `Mark ${habit.name} as done today`,
      onclick: () => onTick(ctx, habit.id),
    }, mark === 'done' ? stickerX({ size: 74, color: '#ffffff', width: 7 }) : mark === 'freeze' ? ico('snow', { size: 58, width: 3.8 }) : ico('x', { size: 60, width: 5, cls: 'x-ghost' }));
  }

  const strip = h('div', { class: 'hc-strip' });
  for (let i = 6; i >= 0; i--) {
    const k = D.addDays(t, -i);
    const s = dayState(habit, v, k);
    const ring = h('span', { class: 'day-ring' });
    if (s === 'done') ring.append(v.auto.has(k) ? ico('timer', { size: 18, stroke: '#ffffff', width: 4.5 }) : ico('x', { size: 18, stroke: '#ffffff', width: 7.5 }));
    else if (s === 'freeze') ring.append(ico('snow', { size: 20, width: 4 }));
    if (i < 6) strip.append(h('i', { class: `connector${linkedDay(habit, v, D.addDays(k, -1)) && linkedDay(habit, v, k) ? ' on' : ''}` }));
    strip.append(h('div', { class: `day-cell ${s}${i === 0 ? ' today' : ''}`, 'data-day': k },
      h('span', { class: 'lbl' }, i === 0 ? 'Today' : D.DAY_LETTERS[D.weekday(k)]), ring));
  }

  const status = h('div', { class: 'hc-status' });
  if (mark !== 'done' && r.autoFrozen.has(D.addDays(t, -1))) status.append(h('span', { class: 'hc-saved' }, ico('snow', { size: 14, width: 4 }), 'A freeze saved yesterday'));
  if (mark === 'done') status.append(habit.autoRule ? 'Your study time secured it' : 'Chain secured for today');
  else if (mark === 'freeze') status.append('Frozen today: the chain is safe');
  else if (habit.schedule.type === 'weekly' && r.week) {
    const have = r.week.done + r.week.frozen;
    const pips = h('span', { class: 'week-pips', 'aria-hidden': 'true' });
    for (let i = 0; i < habit.schedule.times; i++) pips.append(h('i', { class: i < have ? 'on' : '' }));
    status.append('This week ', h('b', {}, `${have}/${habit.schedule.times}`), pips);
  } else if (habit.autoRule) status.append('Study ', h('b', {}, ruleText(st, habit)), ' to tick it');
  else if (!r.todayRequired) status.append('Rest day: tick for a bonus X');
  else if (cur > 0) status.append('Tap the X to make it ', h('b', {}, String(cur + 1)));
  else status.append('Tap the X to start your chain');

  const foot = h('footer', { class: 'hc-foot' }, status);
  if (mark !== 'done') {
    foot.append(h('button', { type: 'button', class: 'freeze-btn', 'aria-pressed': String(mark === 'freeze'),
      'aria-label': mark === 'freeze' ? 'Unfreeze today' : 'Freeze today (keeps the chain, adds nothing)',
      onclick: () => onFreeze(ctx, habit.id) }, ico('snow', { size: 18, width: 4 }), mark === 'freeze' ? 'Frozen' : 'Freeze'));
  }
  card.append(head, h('div', { class: 'hc-main' }, streak, btn), strip, foot);
  return card;
}

// ---------- ticking, with X's animation sequence ----------

async function setMark(ctx, habit, k, value, extra = {}) {
  const marks = { ...(habit.marks || {}) };
  if (value) marks[k] = value; else delete marks[k];
  await ctx.store.put('habits', { ...habit, ...extra, marks, updatedAt: Date.now() });
}

// The big card on Chains, or the mini row on Today: both tick through onTick.
const freshCard = (id) => document.querySelector(`.habit-card[data-id="${CSS.escape(id)}"], .chain-mini[data-id="${CSS.escape(id)}"]`);
const NUM = '.hc-num, .cm-num';

async function onTick(ctx, id) {
  if (busy) return;
  const habit = ctx.store.state.habits.get(id);
  if (!habit || habit.autoRule) return;
  A.haptic();
  const before = view(ctx, habit);
  const wasAll = allDoneToday(ctx);
  const card = freshCard(id);
  const oldNum = card ? card.querySelector(NUM).textContent : null;

  if (before.r.todayMark === 'done') {
    SFX.play('untick');
    busy = true;
    try { await A.eraseX(card && card.querySelector('.sticker-x')); } finally { busy = false; }
    ctx.afterRender(() => { const n = freshCard(id)?.querySelector(NUM); if (n && n.textContent !== oldNum) A.sagNumber(n); });
    await setMark(ctx, habit, before.t, null); // register the animation first: the save re-renders at once
    return;
  }
  SFX.play('tick');

  const marks = { ...(habit.marks || {}), [before.t]: 'done' };
  const after = compute(habit, marks, before.t);
  // milestone: once per chain run
  const m = crossedMilestone(before.r.current, after.current);
  let party = null;
  let celebrated = habit.celebrated;
  if (m) {
    const rec = celebrated && celebrated.runStart === after.currentRunStart ? { ...celebrated, hit: [...celebrated.hit] } : { runStart: after.currentRunStart, hit: [] };
    if (!rec.hit.includes(m)) { rec.hit.push(m); celebrated = rec; party = m; }
  }
  ctx.afterRender(async () => {
    const fresh = freshCard(id);
    if (!fresh) return;
    const mini = fresh.classList.contains('chain-mini');
    const btn = fresh.querySelector('.x-btn, .mini-x');
    const num = fresh.querySelector(NUM);
    A.squash(btn);
    A.drawX(btn.querySelector('.sticker-x'), { delay: 50 });
    const c = A.center(btn);
    setTimeout(() => A.burst(c.x, c.y, { color: habit.color, ...(mini ? { count: 10, spread: 0.7 } : {}) }), 240);
    if (after.current !== before.r.current) {
      A.popNumber(num, oldNum);
      const nc = A.center(num);
      setTimeout(() => { A.plusOne(nc.x + 20, nc.y - 30, habit.color, `+${after.current - before.r.current}`); SFX.play('coin'); }, 300);
    }
    const cells = fresh.querySelectorAll('.day-cell');
    const conns = fresh.querySelectorAll('.connector');
    if (cells.length) A.snapLink(cells[cells.length - 1], conns[conns.length - 1], fresh.querySelector('.hc-strip'));
    A.jiggle(fresh);
    if (party) {
      busy = true;
      await A.wait(A.reduced() ? 0 : 950);
      SFX.play('fanfare');
      await A.milestone({ ...milestoneCopy(party, habit), n: party, color: habit.color });
      busy = false;
    }
    // All chains done: a small logo hop, unless the whole-day party (js/app.js) takes over today.
    if (!wasAll && allDoneToday(ctx) && ctx.partyDay !== (ctx.day && ctx.day.today)) {
      const logo = document.querySelector('.top .app-logo');
      if (logo) A.happyLogo(logo);
      if (!party) setTimeout(() => { SFX.play('coin'); toast(habitsOf(ctx.store.state).length > 1 ? 'Every chain done today!' : 'Chain done for today!'); }, 700);
    }
  });
  await setMark(ctx, habit, before.t, 'done', celebrated ? { celebrated } : {}); // after registering: saving re-renders at once
}

async function onFreeze(ctx, id) {
  const habit = ctx.store.state.habits.get(id);
  if (!habit) return;
  A.haptic();
  const t = today(ctx.store.state, Date.now());
  const was = (habit.marks || {})[t] === 'freeze';
  SFX.play(was ? 'untick' : 'tap');
  ctx.afterRender(() => {
    const btn = freshCard(id)?.querySelector('.x-btn');
    if (!btn) return;
    if (!was) { A.freezeIn(btn, btn.querySelector('.ico-snow')); toast('Frozen: your chain is safe today.'); } else A.squash(btn);
  });
  await setMark(ctx, habit, t, was ? null : 'freeze');
}

function milestoneCopy(n, habit) {
  const daily = habit.schedule.type === 'daily';
  const w = daily ? 'days' : 'X’s';
  const T = {
    3: ['A chain is born!', `3 ${w} of ${habit.name}. Don't stop now!`],
    7: ['One whole week!', `7 ${w} in a row. That's a real chain now.`],
    14: ['Two weeks strong!', `14 ${w}. You're building something here.`],
    21: ['21! Habit unlocked', 'They say it takes 21 days to build a habit. You did it.'],
    30: ['A whole month!', `30 ${w}. Your chain is officially impressive.`],
    50: ['Fifty!', `Half a hundred ${w}. Wow.`],
    75: ['75 and rolling!', 'Three quarters of the way to 100.'],
    100: ['ONE HUNDRED!', 'Triple digits. Legendary chain.'],
    150: ['150!', "You're unstoppable."],
    200: ['200!!', 'Two hundred. Absolutely unreal.'],
    250: ['250!', 'A quarter of a thousand. Keep going.'],
    300: ['300!', 'This chain is a monument now.'],
    365: ['ONE FULL YEAR!', 'A whole year without breaking the chain.'],
  };
  const [title, sub] = T[n] || [`${n}!`, `${n} ${w} in a row. Incredible.`];
  return { title, sub, unit: daily ? 'DAYS IN A ROW' : 'X’S IN A ROW' };
}

// ---------- chain-break notes ----------

function breakNotes(ctx) {
  const notes = [];
  for (const habit of habitsOf(ctx.store.state)) {
    const v = view(ctx, habit);
    const lp = v.r.pastRuns[v.r.pastRuns.length - 1];
    if (!lp || lp.count < 3) continue;
    const key = `${lp.start}:${lp.end}`;
    if (habit.seenBreak === key || D.diffDays(lp.end, v.t) > 21) continue;
    const note = h('div', { class: 'note', style: { '--c': habit.color } },
      h('div', { class: 'note-ico' }, ico('trophy', { size: 34, fill: '#ffd23f', width: 3.4 })),
      h('div', { class: 'note-body' },
        'Your ', h('b', {}, `${lp.count}-${habit.schedule.type === 'daily' ? 'day' : 'X'}`), ' chain for ', h('b', {}, habit.name),
        ` ended on ${D.formatShort(lp.end)}. It's on your trophy shelf now. Every chain starts at 1!`,
        h('div', { class: 'note-actions' },
          h('button', { type: 'button', class: 'mini-btn solid', onclick: async (e) => {
            const n = e.currentTarget.closest('.note');
            await A.flyTo(n, document.querySelector('.stats-anchor') || document.querySelector('#tabbar button[aria-current="page"] .ti'));
            await ctx.store.put('habits', { ...habit, seenBreak: key, updatedAt: Date.now() });
          } }, 'Send to trophy shelf'),
          h('button', { type: 'button', class: 'mini-btn', onclick: () => calendarSheet(ctx, habit.id, D.monthStart(D.addDays(lp.end, 1))) }, habit.autoRule ? 'Freeze that day' : 'I forgot to tick'))));
    notes.push(note);
  }
  return notes;
}

// ---------- tabs ----------

/** Chains tab: notes, cards, then Stats for one chain. */
export function renderChains(ctx) {
  const st = ctx.store.state;
  const hs = habitsOf(st);
  const t = today(st, Date.now());
  const out = [pageHeader(ctx, { title: 'Chains', logo: 'x', eyebrow: hs.length && allDoneToday(ctx) ? 'Every chain done' : D.formatLong(t) })];
  if (!hs.length) {
    out.push(h('div', { class: 'empty-state' }, h('div', { class: 'empty-art' }, xLogo(120)),
      h('h2', {}, "Don't break the chain"),
      h('p', {}, 'Pick one thing. Do it every day. Put a big X on it. Or let your study timer tick it for you.'),
      h('button', { class: 'primary-btn', type: 'button', onclick: () => habitSheet(ctx) }, 'Start my first chain')));
    return out;
  }
  out.push(...breakNotes(ctx));
  out.push(h('div', { class: 'habit-list' }, hs.map((x, i) => buildCard(ctx, x, i))));
  if (hs.length < MAX_HABITS) out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => habitSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'New chain'));
  out.push(h('h2', { class: 'section-title stats-anchor' }, 'Stats'));
  out.push(...statsView(ctx));
  return out;
}

/** Compact chain rows for Today. */
export function chainsMini(ctx) {
  const st = ctx.store.state;
  return habitsOf(st).map((habit) => {
    const v = view(ctx, habit);
    const mark = v.r.todayMark;
    const tickBtn = habit.autoRule
      ? h('span', { class: `mini-x ${mark === 'done' ? 'done' : ''}`, title: `Ticks after ${ruleText(st, habit)}` }, mark === 'done' ? stickerX({ size: 30, color: '#ffffff', width: 7 }) : ico('timer', { size: 22, width: 4 }))
      : h('button', { type: 'button', class: `mini-x ${mark === 'done' ? 'done' : mark === 'freeze' ? 'frozen' : ''}`, 'aria-label': mark === 'done' ? `Undo ${habit.name}` : `Tick ${habit.name}`,
        onclick: () => onTick(ctx, habit.id) }, // same animation, sounds and milestone party as the big card
      mark === 'done' ? stickerX({ size: 30, color: '#ffffff', width: 7 }) : mark === 'freeze' ? ico('snow', { size: 22, width: 4 }) : ico('x', { size: 22, width: 5, cls: 'x-ghost' }));
    return h('div', { class: 'chain-mini', 'data-id': habit.id, style: { '--c': habit.color } },
      h('button', { type: 'button', class: 'cm-main', onclick: () => ctx.go('chains') },
        h('span', { class: 'cm-name' }, habit.name),
        h('span', { class: 'cm-streak' }, h('span', { class: 'pop-host' }, h('span', { class: 'cm-num' }, `${v.r.current}`)), h('span', { class: 'cm-unit' }, v.r.current === 1 ? ' day' : ' days'))),
      tickBtn);
  });
}

// ---------- Stats ----------

function tile(icon, label, val, sub) {
  return h('div', { class: 'tile' }, h('div', { class: 't-label' }, icon, label), h('div', { class: 't-val' }, val), h('div', { class: 't-sub' }, sub));
}

function statsView(ctx) {
  const st = ctx.store.state;
  const hs = habitsOf(st);
  if (!st.habits.has(statsHabitId)) statsHabitId = hs[0].id;
  const habit = st.habits.get(statsHabitId);
  const v = view(ctx, habit);
  const { r, t } = v;
  const w = habit.schedule.type === 'daily' ? 'days' : 'X’s';
  const out = [];
  if (hs.length > 1) {
    out.push(h('div', { class: 'chip-row' }, hs.map((x) => h('button', { type: 'button', class: 'chip', style: { '--c': x.color }, 'aria-pressed': String(x.id === statsHabitId),
      onclick: () => { statsHabitId = x.id; ctx.render(); } }, h('span', { class: 'dot' }), x.name))));
  }
  out.push(h('div', { class: 'tiles', style: { '--c': habit.color } },
    tile(ico('flame', { size: 16, width: 3.6 }), 'Current', String(r.current), `${w} in a row`),
    tile(ico('trophy', { size: 16, fill: '#ffd23f', width: 3.6 }), 'Best', String(r.best), `${w} in a row`),
    tile(ico('star', { size: 16, fill: '#ff6589', width: 3.6 }), 'Completion', r.completionPct == null ? '–' : `${r.completionPct}%`, habit.schedule.type === 'weekly' ? 'of weeks hit' : 'of scheduled days'),
    tile(ico('x', { size: 16, width: 6 }), 'Total X’s', String(r.totalDone), r.totalFrozen ? `+ ${r.totalFrozen} frozen` : 'since the start')));

  const heat = h('div', { class: 'heat', role: 'img', 'aria-label': `Year view of ${habit.name}` });
  const lastMon = D.mondayOf(t);
  let prevMonth = '';
  for (let mon = D.addDays(lastMon, -52 * 7); mon <= lastMon; mon = D.addDays(mon, 7)) {
    const sun = D.addDays(mon, 6);
    heat.append(h('span', { class: 'mlabel' }, sun.slice(0, 7) !== prevMonth ? D.monthShort(sun) : ''));
    prevMonth = sun.slice(0, 7);
    for (let i = 0; i < 7; i++) {
      const k = D.addDays(mon, i);
      const s = dayState(habit, v, k);
      const cls = s === 'future' ? 'none' : s === 'pre' ? 'pre' : s === 'done' ? 'done' : s === 'freeze' ? 'freeze' : '';
      heat.append(h('i', { class: `hd ${cls}${k === t ? ' today' : ''}`, title: D.formatLong(k) }));
    }
  }
  const heatWrap = h('div', { class: 'heat-wrap' }, heat);
  requestAnimationFrame(() => { heatWrap.scrollLeft = heatWrap.scrollWidth; });
  out.push(h('div', { class: 'card', style: { '--c': habit.color } },
    h('div', { class: 'row-between' }, h('b', {}, 'Last 12 months'), h('span', { class: 'muted small' }, scheduleText(habit.schedule))),
    heatWrap,
    h('div', { class: 'heat-legend' },
      h('span', {}, h('i', { style: { background: habit.color } }), habit.autoRule ? 'Studied' : 'X'),
      h('span', {}, h('i', { style: { background: '#dff1ff' } }), 'Frozen'),
      h('span', {}, h('i', { style: { background: '#ece8e2' } }), 'Empty'))));

  const runs = [...r.runs].sort((a, b) => b.count - a.count || (a.end < b.end ? 1 : -1));
  const shelf = h('div', { class: 'trophies' });
  if (!runs.length) shelf.append(h('p', { class: 'empty' }, 'Your finished chains will be displayed here like trophies.'));
  runs.slice(0, 20).forEach((run, i) => {
    const best = i === 0 && run.count === r.best;
    shelf.append(h('div', { class: `trophy-row${best ? ' best' : ''}${run.current ? ' live' : ''}` },
      h('div', { class: 'tr-ico' }, run.current ? ico('flame', { size: 30, width: 3 }) : ico('trophy', { size: 30, fill: best ? '#ffd23f' : '#ffffff', width: 3.4 })),
      h('div', { class: 'tr-main' }, h('div', { class: 'tr-count' }, `${run.count} ${unitWord(habit, run.count)}`),
        h('div', { class: 'tr-range' }, run.current ? `${D.formatShort(run.start)} – now` : D.formatRange(run.start, run.end))),
      run.current ? h('span', { class: 'tr-tag' }, 'Live') : best ? h('span', { class: 'tr-tag' }, 'Best') : null));
  });
  out.push(h('h2', { class: 'section-title' }, 'Trophy shelf'), h('div', { class: 'card', style: { '--c': habit.color } }, shelf));
  return out;
}

// ---------- calendar sheet (fix past days) ----------

export function calendarSheet(ctx, id, month) {
  const st = ctx.store.state;
  let mon = month || D.monthStart(today(st, Date.now()));
  sheet('', (close) => {
    const body = h('div', {});
    const fill = (animKey, animState) => {
      const habit = ctx.store.state.habits.get(id);
      if (!habit) { close(); return; }
      const v = view(ctx, habit);
      const { r, t } = v;
      body.closest('.sheet').style.setProperty('--c', habit.color);
      const grid = h('div', { class: 'cal' }, [1, 2, 3, 4, 5, 6, 0].map((w) => h('div', { class: 'wd' }, D.DAY_LETTERS[w])));
      for (let i = 0; i < (D.weekday(mon) + 6) % 7; i++) grid.append(h('div', { class: 'blank' }));
      for (let d = 1; d <= D.daysInMonth(mon); d++) {
        const k = `${mon.slice(0, 8)}${String(d).padStart(2, '0')}`;
        const s = dayState(habit, v, k);
        const isAuto = v.auto.has(k);
        const cell = h('button', { type: 'button', class: `cd ${s}${k === t ? ' today' : ''}`, 'data-day': k, disabled: k > t || isAuto,
          'aria-label': `${D.formatLong(k)}: ${isAuto ? 'studied' : s === 'done' ? 'done' : s === 'freeze' ? 'frozen' : 'empty'}`,
          onclick: async () => {
            A.haptic();
            const curMark = (habit.marks || {})[k] || null;
            const next = habit.autoRule ? (curMark === 'freeze' ? null : 'freeze') : curMark == null ? 'done' : curMark === 'done' ? 'freeze' : null;
            await setMark(ctx, habit, k, next);
            setTimeout(() => fill(k, next), 40);
          } }, h('span', { class: 'n' }, String(d)));
        if (s === 'done') cell.append(isAuto ? ico('timer', { size: 22, stroke: '#ffffff', width: 4.5 }) : ico('x', { size: 24, stroke: '#ffffff', width: 6.5 }));
        else if (s === 'freeze') cell.append(ico('snow', { size: 22, width: 4 }));
        grid.append(cell);
      }
      body.replaceChildren(
        h('h3', {}, habit.name),
        h('p', { class: 'muted small' }, scheduleText(habit.schedule), habit.autoRule ? ` · ticks after ${ruleText(ctx.store.state, habit)}` : ''),
        h('div', { class: 'sheet-stats' }, h('span', {}, `${r.current} now`), h('span', {}, ico('trophy', { size: 14, width: 4 }), ` best ${r.best}`), h('span', {}, ico('x', { size: 14, width: 5 }), ` ${r.totalDone} total`)),
        h('div', { class: 'cal-head' },
          h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Previous month', onclick: () => { mon = D.addMonths(mon, -1); fill(); } }, ico('chevL', { size: 20, width: 5 })),
          h('div', { class: 'cal-title' }, D.formatMonthYear(mon)),
          h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Next month', disabled: mon >= D.monthStart(t), onclick: () => { mon = D.addMonths(mon, 1); fill(); } }, ico('chevR', { size: 20, width: 5 }))),
        grid,
        h('p', { class: 'cal-legend' }, habit.autoRule ? 'Study days tick themselves. Tap a day to freeze it.' : 'Tap a day to cycle: X, then freeze, then empty.', ` Every ${EARN_EVERY} in a row earns a freeze (keep up to ${MAX_FREEZES}); a missed day uses one by itself.`),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'secondary-btn', onclick: () => { close(); setTimeout(() => habitSheet(ctx, ctx.store.state.habits.get(id)), 240); } }, 'Edit chain'),
          h('button', { type: 'button', class: 'ghost-btn', onclick: close }, 'Close')));
      if (animKey) {
        const c = grid.querySelector(`[data-day="${animKey}"]`);
        if (c && !A.reduced()) {
          c.animate([{ transform: 'scale(.6) rotate(-10deg)' }, { transform: 'scale(1.18) rotate(4deg)', offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
          const cc = A.center(c);
          if (animState === 'done') A.burst(cc.x, cc.y, { color: habit.color, count: 6, spread: 0.45 });
          if (animState === 'freeze') A.burst(cc.x, cc.y, { color: '#8ec5ff', count: 5, spread: 0.4, kinds: ['sparkle', 'snow'] });
        }
      }
    };
    queueMicrotask(() => fill());
    return [body];
  });
}

// ---------- new / edit chain ----------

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
      onclick: (e) => { if (days.has(d)) days.delete(d); else days.add(d); e.currentTarget.setAttribute('aria-pressed', String(days.has(d))); } }, D.DAY_LETTERS[d])));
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
      h('label', { class: 'form-field inline' }, autoOn, 'Tick it automatically from my study time'),
      autoBox,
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

export { closeSheet };
