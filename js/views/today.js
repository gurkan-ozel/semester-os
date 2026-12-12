// Today: what the data says right now: alerts, the timer, the next deadlines and your chains.

import { h, ico, parts } from '../ui.js';
import { formatLong } from '../date.js';
import { alerts } from '../insights.js';
import * as SE from '../model/sessions.js';
import { formatDuration, hours1 } from '../time.js';
import { dueTs, isOpen, byDue } from '../model/deadlines.js';
import { today, sessionsOf, deadlinesOf, deadlineRow, currentCourses, sectionTitle, pageHeader, emptyNote, popNum } from './common.js';
import { timerCard, zoomBtn } from './study.js';
import { toggleDone, deadlineSheet } from './deadlines.js';
import { chainsMini, habitSheet } from './habits.js';

export function renderToday(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const t = today(st, now);
  const h0 = st.settings.dayStartHour;
  const sessions = sessionsOf(st);
  const out = [];

  out.push(pageHeader(ctx, { title: 'Today', eyebrow: formatLong(t),
    right: h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Settings', onclick: () => ctx.openSettings() }, ico('gear', { size: 24 })) }));

  if (!currentCourses(st).length) {
    out.push(h('div', { class: 'note' }, h('span', { class: 'note-ico' }, ico('sparkle', { size: 30 })),
      h('div', { class: 'note-body' }, h('b', {}, 'Start here: '), 'import courses.csv from Course Planner. Then the timer, deadlines and chains all know your courses.',
        h('div', { class: 'note-actions' }, h('button', { class: 'mini-btn solid', type: 'button', onclick: () => ctx.openSettings() }, 'Open Settings')))));
  }

  for (const a of alerts(st, now)) {
    out.push(h('div', { class: `alert ${a.tone}` }, h('span', { class: 'a-ico' }, ico(a.icon, { size: 22 })), h('span', {}, ...parts(a.parts))));
  }

  if (st.settings.active) out.push(timerCard(ctx, { compact: true }));
  else if (currentCourses(st).length) {
    out.push(h('div', { class: 'start-row' },
      h('button', { class: 'primary-btn', type: 'button', onclick: () => ctx.go('study') }, ico('play', { size: 20 }), 'Start studying'),
      zoomBtn(ctx)));
  }

  const dayMs = [...SE.totalsByCourse(sessions, SE.dayRange(t, t, h0)).values()].reduce((a, b) => a + b, 0)
    + (st.settings.active ? SE.timerElapsed(st.settings.active, now) : 0);
  const weekMs = [...SE.totalsByCourse(sessions, SE.weekRange(t, h0)).values()].reduce((a, b) => a + b, 0);
  const open = deadlinesOf(st).filter(isOpen).sort(byDue);
  const soon = open.filter((d) => dueTs(d) - now < 7 * 24 * 3600000);
  out.push(h('div', { class: 'tiles three' },
    h('div', { class: 'tile' }, h('div', { class: 't-label' }, ico('timer', { size: 16 }), 'Today'), h('div', { class: 't-val', 'data-today': '' }, popNum('today-ms', formatDuration(dayMs).replace(' min', 'm').replace(' h', 'h'))), h('div', { class: 't-sub' }, 'studied')),
    h('div', { class: 'tile' }, h('div', { class: 't-label' }, ico('bars', { size: 16 }), 'This week'), h('div', { class: 't-val' }, popNum('today-week', `${hours1(weekMs)}h`)), h('div', { class: 't-sub' }, 'Mon–Sun')),
    h('div', { class: 'tile' }, h('div', { class: 't-label' }, ico('cal', { size: 16 }), 'Deadlines'), h('div', { class: 't-val' }, popNum('today-due', String(soon.length))),
      h('div', { class: 't-sub' }, soon.length ? 'due in 7 days' : open.length ? `none this week, ${open.length} later` : 'all clear')),
  ));

  out.push(sectionTitle('Coming up', h('button', { class: 'mini-btn', type: 'button', onclick: () => deadlineSheet(ctx) }, '+ Add')));
  if (open.length) {
    out.push(h('div', { class: 'list' }, open.slice(0, 5).map((d) => deadlineRow(d, st, now, { onToggle: (e) => toggleDone(ctx, d, e.currentTarget), onOpen: () => deadlineSheet(ctx, d) }))));
    if (open.length > 5) out.push(h('button', { class: 'link-btn', type: 'button', onclick: () => ctx.go('deadlines') }, `See all ${open.length}`));
  } else out.push(emptyNote('cal', 'No open deadlines. Go touch grass, and add the next one when you hear about it.'));

  out.push(sectionTitle('Chains', h('button', { class: 'mini-btn', type: 'button', onclick: () => ctx.go('chains') }, 'Open')));
  const minis = chainsMini(ctx);
  if (minis.length) out.push(h('div', { class: 'chain-minis' }, minis));
  else out.push(emptyNote('chain', 'No chains yet. ', h('button', { class: 'link-btn', type: 'button', onclick: () => habitSheet(ctx) }, 'Start one'), ': “Study 25 min a day” ticks itself from your timer.'));
  return out;
}
