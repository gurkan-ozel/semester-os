// Study: the timer (only this term's courses), manual entries, totals and recent sessions.

import { h, ico, sheet, field, errorBox, toast, confirmSheet, select } from '../ui.js';
import { courseLabel, courseShort } from '../model/courses.js';
import * as SE from '../model/sessions.js';
import { formatClock, formatDuration, parseHHMM, hours1 } from '../time.js';
import { newId } from '../store.js';
import { termRange, termName } from '../terms.js';
import * as A from '../anim.js';
import * as SFX from '../sfx.js';
import * as Rain from '../rain-sound.js';
import { sceneCard, isFocusOpen, openFocus } from './focus.js';
import { currentCourses, sessionsOf, today, courseSelect, openDeadlines, sessionRowText, emptyState, sectionTitle, courseColor, courseChip, pageHeader, rememberNumbers, popNum } from './common.js';
import { formatLong } from '../date.js';

// ---------- timer actions (used by Today too) ----------

/** After the timer changes: the timer card (or focus clock) gives a little bounce. */
function bounceTimer(ctx) {
  ctx.afterRender(() => {
    const card = document.querySelector('.timer-card');
    if (card) A.squash(card.querySelector('.timer-clock'));
    const f = document.querySelector('.focus-overlay .f-clock');
    if (f) A.squash(f);
    const scene = document.querySelector('.scene-card');
    if (scene) A.jiggle(scene);
  });
}

export async function startStudy(ctx, courseKey, deadlineId = null) {
  SFX.play('start'); A.haptic();
  if (Rain.isOn()) Rain.play(); // inside the tap, as iOS requires
  bounceTimer(ctx);
  await ctx.store.patchSettings({ active: SE.startTimer(courseKey, deadlineId, Date.now()) });
}

export async function pauseStudy(ctx) {
  const a = ctx.store.state.settings.active;
  if (!a) return;
  SFX.play('pause');
  Rain.stop();
  bounceTimer(ctx);
  await ctx.store.patchSettings({ active: SE.pauseTimer(a, Date.now()) });
}

export async function resumeStudy(ctx) {
  const a = ctx.store.state.settings.active;
  if (!a) return;
  SFX.play('start');
  if (Rain.isOn()) Rain.play();
  bounceTimer(ctx);
  await ctx.store.patchSettings({ active: SE.resumeTimer(a, Date.now()) });
}

export async function stopStudy(ctx, btn) {
  const { store } = ctx;
  const active = store.state.settings.active;
  if (!active) return;
  SFX.play('stop'); A.haptic();
  Rain.stop();
  const s = SE.stopTimer(active, Date.now(), newId());
  const p = btn && btn.isConnected ? A.center(btn) : null; // before saving: the save rebuilds the page
  const color = courseColor(store.state, active.courseKey);
  if (s) {
    const mins = Math.round(SE.sessionMs(s) / 60000);
    if (p) { A.burst(p.x, p.y, { color }); A.plusOne(p.x, p.y - 30, color, `+${mins} min`); }
    setTimeout(() => SFX.play('coin'), 380);
    ctx.afterRender(rememberNumbers()); // flip the totals that changed
    await store.put('sessions', s); // save first, then clear the timer
  }
  await store.patchSettings({ active: null });
  if (!s) { toast('Under a minute, so nothing was saved.'); return; }
  setTimeout(() => reviewSheet(ctx, s), A.reduced() ? 0 : 500); // let the "+min" reaction show first
}

// ---------- how it went: productivity 1–10 + a comment ----------

/** The two optional inputs, shared by every session sheet. `value()` returns the cleaned review. */
function reviewFields(s = {}) {
  let score = s.productivity || null;
  const buttons = Array.from({ length: 10 }, (_, i) => h('button', {
    type: 'button', 'aria-label': `Productivity ${i + 1} out of 10`,
    onclick: () => { score = score === i + 1 ? null : i + 1; paint(); }, // tap again to clear
  }, String(i + 1)));
  const paint = () => buttons.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(score === i + 1));
    b.classList.toggle('on', score != null && i < score);
  });
  paint();
  const note = h('textarea', { class: 'input textarea', maxlength: String(SE.MAX_NOTE), placeholder: 'What did you work on? What helped, what got in the way?', value: s.note || '' });
  return {
    nodes: [
      h('div', { class: 'form-field', role: 'group', 'aria-label': 'Productivity' },
        h('span', { class: 'row-between' }, h('span', {}, 'How productive was it?'), h('span', { class: 'small' }, '1 not at all · 10 very')),
        h('div', { class: 'score-row' }, buttons)),
      field('Comment (optional)', note),
    ],
    value: () => SE.cleanReview({ productivity: score, note: note.value }),
  };
}

/** Opens right after "Stop & save". The session is already saved, so skipping loses nothing. */
function reviewSheet(ctx, s) {
  const { state } = ctx.store;
  sheet('How did it go?', (close) => {
    const review = reviewFields(s);
    return [
      h('p', { class: 'muted' }, `Saved ${formatDuration(SE.sessionMs(s))} of ${courseShort(state.courses.get(s.courseKey), s.courseKey)}.`),
      ...review.nodes,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          const cur = ctx.store.state.ownSessions.get(s.id);
          close();
          if (!cur) return; // deleted meanwhile on another device
          SFX.play('coin');
          await ctx.store.put('sessions', { ...cur, ...review.value(), updatedAt: Date.now() });
        } }, 'Save'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Skip')),
    ];
  }, { color: courseColor(state, s.courseKey) });
}

/** The "Zoom" pill: opens the rain scene full screen (with or without a running timer). */
export function zoomBtn(ctx) {
  return h('button', { class: 'mini-btn zoom-btn', type: 'button', 'aria-label': 'Open the rain scene in focus mode', onclick: () => openFocus(ctx) },
    ico('expand', { size: 16, width: 4 }), 'Zoom');
}

export function timerCard(ctx, { compact = false } = {}) {
  const { store } = ctx;
  const st = store.state;
  const a = st.settings.active;
  const c = st.courses.get(a.courseKey);
  const running = a.runningSince != null;
  const clock = h('div', { class: `timer-clock${running ? '' : ' paused'}`, 'data-clock': '' }, formatClock(SE.timerElapsed(a, Date.now())));
  const deadlines = openDeadlines(st, a.courseKey);
  const working = deadlines.length ? select(
    [{ value: '', label: 'Not linked to a deadline' }, ...deadlines.map((d) => ({ value: d.id, label: `Working on: ${d.title}` }))],
    a.deadlineId || '',
    { 'aria-label': 'Deadline this session counts toward', onchange: (e) => store.patchSettings({ active: { ...st.settings.active, deadlineId: e.target.value || null } }) },
  ) : null;
  const stopBtn = h('button', { class: 'primary-btn', type: 'button', onclick: (e) => stopStudy(ctx, e.currentTarget) }, ico('stop', { size: 20 }), 'Stop & save');
  return h('div', { class: 'card timer-card', style: { '--c': courseColor(st, a.courseKey) } },
    compact ? zoomBtn(ctx) : null,
    h('div', { class: 'eyebrow' }, running ? 'Studying now' : 'Paused'),
    h('div', { class: 'timer-course' }, courseLabel(c)),
    clock,
    compact ? null : h('div', { style: { marginBottom: '12px' } }, working),
    h('div', { class: 'btn-row' },
      running
        ? h('button', { class: 'secondary-btn', type: 'button', onclick: () => pauseStudy(ctx) }, ico('pause', { size: 20 }), 'Pause')
        : h('button', { class: 'secondary-btn', type: 'button', onclick: () => resumeStudy(ctx) }, ico('play', { size: 20 }), 'Resume'),
      stopBtn),
    compact ? null : h('button', { class: 'link-btn', type: 'button', onclick: () => confirmSheet('Discard this session?', 'The time on the clock will not be saved.', 'Discard', () => { SFX.play('oops'); Rain.stop(); return store.patchSettings({ active: null }); }, { danger: true }) }, 'Discard'),
  );
}

// ---------- the Study tab ----------

let period = 'week';
const PERIODS = [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['term', 'Term']];
const PERIOD_TITLE = { today: 'Today', week: 'This week', month: 'This month', term: 'This term' };

function totalsCard(ctx, courses, now) {
  const st = ctx.store.state;
  const t = today(st, now);
  const range = SE.periodRange(period, t, st.settings.dayStartHour, termRange(st.settings.currentTerm, st.settings.currentTerm, now));
  const totals = SE.totalsByCourse(sessionsOf(st), range);
  const rows = SE.shares(totals, courses.map((c) => c.key));
  const total = rows.reduce((a, r) => a + r.ms, 0);
  return [
    sectionTitle(PERIOD_TITLE[period], h('span', { class: 'muted small' }, popNum(`total-${period}`, total < 3600000 ? formatDuration(total) : `${hours1(total)} h`))),
    h('div', { class: 'segmented period-seg', role: 'tablist', 'aria-label': 'Period' }, PERIODS.map(([id, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-pressed': String(period === id), onclick: () => { period = id; ctx.render(); } }, label))),
    h('div', { class: 'card totals-card' }, courses.map((c, i) => {
      const r = rows[i];
      return h('div', { class: 'tot-row', style: { '--c': c.color } },
        h('div', { class: 'row-between small' }, h('b', {}, courseShort(c)),
          h('span', { class: 'muted' }, popNum(`${period}-${c.key}`, formatDuration(r.ms)), h('b', { class: 'tot-pct' }, `${r.pct}%`))),
        h('div', { class: 'bar' }, h('i', { style: { width: `${r.pct}%` } })));
    }), total ? null : h('p', { class: 'empty small' }, period === 'today' ? 'Nothing yet today. Tap a course above to start.' : 'No study time in this period yet.')),
  ];
}

export function renderStudy(ctx) {
  const { store } = ctx;
  const st = store.state;
  const now = Date.now();
  const courses = currentCourses(st);
  const out = [pageHeader(ctx, { title: 'Study', eyebrow: formatLong(today(st, now)) })];

  if (!courses.length) {
    out.push(emptyState('No courses yet', `Import your courses.csv in Settings so the timer knows this term's courses (${termName(st.settings.currentTerm)}). Then pick one and let it rain.`,
      h('button', { class: 'primary-btn', type: 'button', onclick: () => ctx.openSettings() }, 'Open Settings')));
    return out;
  }

  out.push(isFocusOpen() ? h('div', { class: 'card scene-card' }, h('p', { class: 'muted' }, 'The rain is in focus mode.')) : sceneCard(ctx));
  if (st.settings.active) out.push(timerCard(ctx));
  else {
    out.push(h('div', { class: 'section-title' }, 'Tap a course to start'));
    out.push(h('div', { class: 'course-picks' }, courses.map((c) => {
      const next = openDeadlines(st, c.key)[0];
      return h('button', { class: 'course-pick', type: 'button', style: { '--c': c.color }, onclick: () => startStudy(ctx, c.key) },
        h('span', { class: 'dot' }),
        h('span', { class: 'cp-main' }, courseLabel(c), next ? h('span', { class: 'cp-sub' }, `Next: ${next.title}`) : null),
        ico('play', { size: 22 }));
    })));
  }
  out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => manualSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'Add time by hand'));

  // totals for one period, with each course's share
  out.push(...totalsCard(ctx, courses, now));

  // recent
  const sessions = sessionsOf(st);
  const recent = sessions.sort((a, b) => SE.sessionStart(b) - SE.sessionStart(a)).slice(0, 15);
  if (recent.length) {
    out.push(h('div', { class: 'section-title' }, 'Recent sessions'));
    out.push(h('div', { class: 'list' }, recent.map((s) => h('button', { class: 'row', type: 'button', style: { '--c': courseColor(st, s.courseKey) }, onclick: () => editSessionSheet(ctx, s) },
      h('span', { class: 'dot' }),
      h('span', { class: 'r-main' },
        h('div', { class: 'r-title' }, courseChip(st, s.courseKey)),
        h('div', { class: 'r-sub' }, sessionRowText(s), s.deadlineId && st.deadlines.get(s.deadlineId) ? ` · ${st.deadlines.get(s.deadlineId).title}` : '', s.live ? ' · Ders Zamanı' : s.source === 'import' ? ' · imported' : ''),
        s.note ? h('div', { class: 'r-note' }, s.note) : null),
      h('span', { class: 'r-side' }, formatDuration(SE.sessionMs(s)), s.productivity ? h('span', { class: 'score-tag', 'aria-label': `Productivity ${s.productivity} out of 10` }, `${s.productivity}/10`) : null)))));
  }
  return out;
}

function deadlinePicker(st, courseKey, value) {
  const list = openDeadlines(st, courseKey);
  const cur = value && st.deadlines.get(value);
  const opts = [{ value: '', label: 'Not linked' }, ...list.map((d) => ({ value: d.id, label: d.title }))];
  if (cur && !list.includes(cur)) opts.push({ value: cur.id, label: cur.title });
  return select(opts, value || '');
}

function manualSheet(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  sheet('Add time by hand', (close) => {
    const err = errorBox();
    const course = courseSelect(st, currentCourses(st)[0] && currentCourses(st)[0].key);
    const dlWrap = h('div', {});
    const refreshDl = () => { dlWrap.replaceChildren(field('Counts toward (optional)', deadlinePicker(st, course.value, ''))); };
    course.addEventListener('change', refreshDl);
    refreshDl();
    const day = h('input', { class: 'input', type: 'date', value: today(st, now) });
    const start = h('input', { class: 'input', type: 'time', value: '14:00' });
    const mins = h('input', { class: 'input', type: 'number', min: '1', max: '960', inputmode: 'numeric', value: '60' });
    const review = reviewFields();
    return [
      field('Course', course), dlWrap,
      h('div', { class: 'grid2' }, field('Day', day), field('Start', start)),
      field('Minutes', mins), ...review.nodes, err,
      h('div', { class: 'actions' }, h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
        const s = SE.manualSession({ id: newId(), courseKey: course.value, deadlineId: dlWrap.querySelector('select').value || null,
          day: day.value, startMin: parseHHMM(start.value) ?? 0, minutes: Number(mins.value), now: Date.now() });
        if (!course.value) return err.show('Pick a course.');
        if (!s || !day.value) return err.show('Check the day and minutes (1 to 960).');
        SFX.play('coin');
        ctx.afterRender(rememberNumbers());
        await ctx.store.put('sessions', { ...s, ...review.value() });
        close();
        toast(`Added ${formatDuration(SE.sessionMs(s))}.`);
      } }, 'Add'), h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  });
}

function editSessionSheet(ctx, s) {
  const st = ctx.store.state;
  if (s.live) {
    sheet('Session from Ders Zamanı', (close) => [
      h('p', { class: 'muted' }, `${courseLabel(st.courses.get(s.courseKey))} · ${sessionRowText(s)} · ${formatDuration(SE.sessionMs(s))}`),
      s.productivity ? h('p', {}, 'Productivity: ', h('b', {}, `${s.productivity}/10`)) : null,
      s.note ? h('p', { class: 'session-note' }, s.note) : null,
      h('p', {}, 'This comes live from Ders Zamanı, so Semester OS only reads it. To change or delete it, use Ders Zamanı.'),
      h('div', { class: 'actions' }, h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'OK')),
    ]);
    return;
  }
  sheet('Session', (close) => {
    const course = courseSelect(st, s.courseKey);
    const dlWrap = h('div', {});
    const refreshDl = (keep) => dlWrap.replaceChildren(field('Counts toward', deadlinePicker(st, course.value, keep ? s.deadlineId : '')));
    course.addEventListener('change', () => refreshDl(false));
    refreshDl(true);
    const review = reviewFields(s);
    return [
      h('p', { class: 'muted' }, `${sessionRowText(s)} · ${formatDuration(SE.sessionMs(s))}`),
      field('Course', course), dlWrap, ...review.nodes,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          await ctx.store.put('sessions', { ...s, courseKey: course.value, deadlineId: dlWrap.querySelector('select').value || null, ...review.value(), updatedAt: Date.now() });
          close();
        } }, 'Save'),
        h('button', { class: 'danger-btn', type: 'button', onclick: () => confirmSheet('Delete this session?', 'Chains it ticked will update too.', 'Delete', () => { SFX.play('oops'); return ctx.store.remove('sessions', s.id); }, { danger: true }) }, 'Delete'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  });
}
