// Pure streak engine. Nothing here is stored: runs, best and the trophy shelf are always
// derived from the marks, so editing any past day recomputes everything consistently.
//
// marks: { 'YYYY-MM-DD': 'done' | 'freeze' }
// schedule: {type:'daily'} | {type:'weekdays', days:[0..6]} | {type:'weekly', times:1..7}
//
// Rules
// - daily / weekdays: walk the days in order. done → +1, freeze → chain continues (+0),
//   an unmarked *required* day that is already over → chain breaks. Today never breaks.
//   For weekdays, unscheduled days are skipped; a tick on one counts as a bonus +1.
// - weekly N: a Mon–Sun week passes when done + freeze ≥ N. A failing finished week breaks
//   the chain (its ticks still belong to the chain that ends there). The current week never
//   breaks while in progress. The first week only needs as many days as it had left.
// - Earned freezes: every EARN_EVERY X's in one chain earn a freeze (at most MAX_FREEZES kept).
//   A missed required day (or a missing X in a finished week) spends one by itself instead of
//   breaking the chain. Derived like everything else, so they are never stored.

import { addDays, diffDays, mondayOf, weekday, minKey } from './date.js';

export const EARN_EVERY = 7;
export const MAX_FREEZES = 2;

export const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365];

export function isMilestone(n) {
  return MILESTONES.includes(n) || (n > 365 && n % 100 === 0);
}

/** The milestone crossed when going from `prev` to `next` (largest one), or null. */
export function crossedMilestone(prev, next) {
  let hit = null;
  for (let n = prev + 1; n <= next; n++) if (isMilestone(n)) hit = n;
  return hit;
}

export function isRequired(schedule, k) {
  if (schedule.type === 'weekdays') return schedule.days.includes(weekday(k));
  return true; // daily (weekly is handled per week)
}

function firstKey(habit, marks, today) {
  let start = habit.since || today;
  for (const k of Object.keys(marks)) if (k < start) start = k;
  return minKey(start, today);
}

export function compute(habit, marks = {}, today) {
  const start = firstKey(habit, marks, today);
  const res = habit.schedule.type === 'weekly'
    ? computeWeekly(habit.schedule.times, marks, start, today)
    : computeDaily(habit.schedule, marks, start, today);

  let totalDone = 0;
  let totalFrozen = 0;
  for (const [k, v] of Object.entries(marks)) {
    if (k > today) continue;
    if (v === 'done') totalDone++;
    else if (v === 'freeze') totalFrozen++;
  }
  totalFrozen += res.autoUsed;
  const runs = res.runs;
  const cur = runs.length && runs[runs.length - 1].current ? runs[runs.length - 1] : null;
  return {
    ...res,
    start,
    current: cur ? cur.count : 0,
    currentRunStart: cur ? cur.start : null,
    freezes: cur ? res.bank : 0,
    best: runs.reduce((m, r) => Math.max(m, r.count), 0),
    pastRuns: runs.filter((r) => !r.current && r.count > 0),
    totalDone,
    totalFrozen,
    todayMark: marks[today] || null,
    todayRequired: habit.schedule.type === 'weekly' ? true : isRequired(habit.schedule, today),
  };
}

function computeDaily(schedule, marks, start, today) {
  const runs = [];
  let run = null;
  let required = 0;
  let hit = 0;
  let bank = 0;
  const autoFrozen = new Set();
  const close = () => { if (run && run.count > 0) runs.push(run); run = null; bank = 0; };
  for (let k = start; k <= today; k = addDays(k, 1)) {
    const m = marks[k];
    const req = isRequired(schedule, k);
    if (m === 'done') {
      if (!run) run = { start: k, end: k, count: 0 };
      run.count++;
      run.end = k;
      if (run.count % EARN_EVERY === 0) bank = Math.min(MAX_FREEZES, bank + 1);
      if (req) { required++; hit++; }
    } else if (m === 'freeze') {
      if (run) run.end = k;
    } else if (req && k !== today) {
      if (run && bank > 0) { bank--; autoFrozen.add(k); run.end = k; continue; }
      required++;
      close();
    }
  }
  if (run && run.count > 0) runs.push({ ...run, current: true });
  return {
    runs: runs.map((r) => ({ current: false, ...r })),
    completionPct: required ? Math.round((hit / required) * 100) : null,
    bank,
    autoFrozen,
    autoUsed: autoFrozen.size,
  };
}

function computeWeekly(times, marks, start, today) {
  const runs = [];
  let run = null;
  let weeks = 0; // consecutive passing weeks in the current run
  let weeksTotal = 0;
  let weeksPassed = 0;
  let week = null;
  let bank = 0;
  let autoUsed = 0;
  const close = () => { if (run && run.count > 0) runs.push(run); run = null; weeks = 0; bank = 0; };
  const thisMonday = mondayOf(today);

  for (let mon = mondayOf(start); mon <= thisMonday; mon = addDays(mon, 7)) {
    const sun = addDays(mon, 6);
    const from = mon < start ? start : mon;
    const to = sun > today ? today : sun;
    let done = 0;
    let frozen = 0;
    const doneKeys = [];
    let lastKey = null;
    for (let k = from; k <= to; k = addDays(k, 1)) {
      if (marks[k] === 'done') { done++; doneKeys.push(k); lastKey = k; }
      else if (marks[k] === 'freeze') { frozen++; lastKey = k; }
    }
    // The first (partial) week only asks for as many days as it had.
    const need = Math.min(times, diffDays(from, sun) + 1);
    let passed = done + frozen >= need;
    const isCurrent = mon === thisMonday;

    if (doneKeys.length) {
      if (!run) run = { start: doneKeys[0], end: lastKey, count: 0 };
      for (let i = 0; i < done; i++) {
        run.count++;
        if (run.count % EARN_EVERY === 0) bank = Math.min(MAX_FREEZES, bank + 1);
      }
    }
    if (run && lastKey && lastKey > run.end) run.end = lastKey;
    const short = need - done - frozen;
    if (!passed && !isCurrent && run && short <= bank) { bank -= short; autoUsed += short; passed = true; }

    if (isCurrent) {
      week = { done, frozen, need, passed };
      if (passed) { weeks++; weeksTotal++; weeksPassed++; }
    } else {
      weeksTotal++;
      if (passed) { weeks++; weeksPassed++; } else close();
    }
  }
  if (run && run.count > 0) runs.push({ ...run, current: true });
  return {
    runs: runs.map((r) => ({ current: false, ...r })),
    completionPct: weeksTotal ? Math.round((weeksPassed / weeksTotal) * 100) : null,
    week,
    weeks: run ? weeks : 0,
    bank,
    autoFrozen: new Set(),
    autoUsed,
  };
}
