// Planner: KU Course Planner inside Semester OS.
// KPIs (CGPA, projection, target, credits) → This term (course cards with study insights) ·
// Plan (trend chart, years → terms → courses) · Pools (requirement lists).
// Numbers come from model/plan.js, which follows Course Planner's rules exactly.

import { h, ico, sheet, field, errorBox, toast, select, parts, confirmSheet } from '../ui.js';
import { svg } from '../icons.js';
import * as P from '../model/plan.js';
import { newCourse, planMove, applyMove, deleteImpact, PlanError } from '../model/plan-actions.js';
import { courseLabel, PALETTE } from '../model/courses.js';
import { fairShare, calibration, correctedExpected } from '../insights.js';
import * as SE from '../model/sessions.js';
import { termRange, termName, displayCode, normCode } from '../terms.js';
import { hours1, formatDuration } from '../time.js';
import { formatShort } from '../date.js';
import { currentCourses, sessionsOf, today, openDeadlines, dueText, pageHeader, emptyState, emptyNote, popNum, rememberNumbers, celebrate } from './common.js';
import { deadlineSheet } from './deadlines.js';
import * as A from '../anim.js';
import * as SFX from '../sfx.js';
import { newId } from '../store.js';

let section = 'term';

const settingsOf = (st) => ({ ...st.settings, target: +st.settings.target || 0, gradCredits: +st.settings.gradCredits || 0 });
const courseList = (st) => [...st.courses.values()];
const gradeCls = (g) => (!g ? '' : g[0] === 'A' ? 'g-a' : g[0] === 'B' ? 'g-b' : g[0] === 'C' ? 'g-c' : g[0] === 'D' || g === 'F' ? 'g-d' : 'g-o');

export function renderPlanner(ctx) {
  const st = ctx.store.state;
  const s = settingsOf(st);
  const out = [pageHeader(ctx, { title: 'Planner', eyebrow: termName(s.currentTerm),
    right: h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Settings', onclick: () => ctx.openSettings() }, ico('gear', { size: 24 })) })];

  if (!st.courses.size) {
    out.push(emptyState('Your degree plan lives here', 'Import courses.csv from Course Planner in Settings, or start adding courses term by term. Future you says thanks.',
      [h('button', { class: 'primary-btn', type: 'button', onclick: () => ctx.openSettings() }, 'Open Settings'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: () => { section = 'plan'; addCourseSheet(ctx, s.currentTerm); } }, 'Add a course')]));
    return out;
  }

  out.push(kpis(ctx));
  out.push(h('div', { class: 'segmented plan-seg', role: 'tablist' },
    [['term', 'This term'], ['plan', 'Plan'], ['pools', 'Pools']].map(([id, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-pressed': String(section === id), onclick: () => { section = id; ctx.render(); },
    }, label))));
  if (section === 'term') out.push(...thisTerm(ctx));
  else if (section === 'plan') out.push(...planView(ctx));
  else out.push(...poolsView(ctx));
  return out;
}

// ---------- KPIs ----------

function kpis(ctx) {
  const st = ctx.store.state;
  const s = settingsOf(st);
  const cs = courseList(st);
  const an = P.analyze(cs, s);
  const anP = P.analyze(cs, s, 'projected');
  const T = s.target;
  const lineEl = (label, L) => h('div', { class: 'need' }, `${label}: `,
    L.state === 'none' ? 'no ungraded credits'
      : L.state === 'secured' ? h('span', { class: 'ok' }, 'secured at any grade')
        : L.state === 'unreachable' ? [h('span', { class: 'no' }, 'not reachable'), ` (needs ${L.need.toFixed(2)})`]
          : [h('b', {}, L.need.toFixed(2)), ` ≈ ${L.letter} avg over ${L.R} cr`]);
  const rCur = P.remainingCredits(cs, an, true);
  const rAll = P.remainingCredits(cs, an, false);
  const delta = anP.cum != null && an.cum != null ? anP.cum - an.cum : null;
  const grad = s.gradCredits;
  const earnedPct = grad ? Math.min(100, (an.earned / grad) * 100) : 0;
  const plannedPct = grad ? Math.max(0, Math.min(100 - earnedPct, ((an.planned - an.earned) / grad) * 100)) : 0;
  const honor = P.honorOf(an.cum);

  const target = h('input', { class: 'inline-num', inputmode: 'decimal', value: String(st.settings.target ?? ''), 'aria-label': 'Target cumulative GPA',
    onchange: (e) => { const v = parseFloat(e.target.value.replace(',', '.')); if (v >= 0 && v <= 4) ctx.store.patchSettings({ target: v }); else e.target.value = st.settings.target; } });
  const gradIn = h('input', { class: 'inline-num', inputmode: 'numeric', value: String(st.settings.gradCredits ?? ''), 'aria-label': 'Credits required to graduate',
    onchange: (e) => { const v = parseInt(e.target.value, 10); if (v > 0 && v < 400) ctx.store.patchSettings({ gradCredits: v }); else e.target.value = st.settings.gradCredits; } });

  return h('section', { class: 'kpis', 'aria-label': 'GPA summary' },
    h('div', { class: 'kpi k1' }, h('div', { class: 'lbl' }, 'Cumulative GPA'),
      h('div', { class: 'val' }, popNum('cgpa', P.fmtGpa(an.cum)), h('small', {}, ' / 4.00')),
      h('div', { class: 'sub' }, an.cc ? `${an.cc} GPA credits${honor ? ` · ${honor}` : ''}` : 'No grades yet')),
    h('div', { class: 'kpi k2' }, h('div', { class: 'lbl' }, 'Projected'),
      h('div', { class: 'val' }, popNum('proj', P.fmtGpa(anP.cum)), delta != null && Math.abs(delta) >= 0.005 ? h('small', { class: delta > 0 ? 'up' : 'down' }, ` ${delta > 0 ? '+' : ''}${delta.toFixed(2)}`) : null),
      h('div', { class: 'sub' }, anP.cum !== an.cum ? `with ${termName(s.currentTerm).toLowerCase()} expected grades` : 'Set expected grades to see a projection')),
    h('div', { class: 'kpi k3' }, h('div', { class: 'lbl' }, 'Target ', target),
      T > 0 ? lineEl('This term', P.targetLine(T, an, rCur)) : null,
      T > 0 ? lineEl('Rest of plan', P.targetLine(T, an, rAll)) : null),
    h('div', { class: 'kpi k4' }, h('div', { class: 'lbl' }, 'Credits of ', gradIn),
      h('div', { class: 'val' }, popNum('earned', String(an.earned)), h('small', {}, ' earned')),
      h('div', { class: 'meter', 'aria-hidden': 'true' },
        h('i', { class: 'm-earned', style: { width: `${earnedPct}%` } }),
        h('i', { class: 'm-planned', style: { left: `${earnedPct}%`, width: `${plannedPct}%` } }),
        grad ? [1, 2, 3].map((k) => h('span', { class: 'tick', style: { left: `${k * 25}%` } })) : null),
      h('div', { class: 'sub' }, `${an.planned} planned${an.transferCr ? ` · ${an.transferCr} transfer` : ''}${grad ? ` · ${Math.max(0, grad - an.planned)} to plan` : ''}`)));
}

// ---------- This term: course cards with the study data ----------

function thisTerm(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const s = settingsOf(st);
  const courses = currentCourses(st);
  const out = [];
  if (!courses.length) {
    out.push(emptyNote('book', `No courses in ${termName(s.currentTerm)} yet. A blank page, full of possibility.`));
    out.push(addBtn(ctx, s.currentTerm));
    return out;
  }
  const sessions = sessionsOf(st);
  const h0 = s.dayStartHour;
  const week = SE.totalsByCourse(sessions, SE.weekRange(today(st, now), h0));
  const tr = termRange(s.currentTerm, s.currentTerm, now);
  const term = SE.totalsByCourse(sessions, SE.dayRange(tr.start, tr.end, h0));
  const fs = fairShare(st, now);
  const cal = calibration(st);
  const anP = P.analyze(courseList(st), s, 'projected');
  const tp = anP.per[s.currentTerm];

  out.push(h('div', { class: 'term-summary' },
    h('span', {}, h('b', {}, tp && tp.gpa != null ? P.fmtGpa(tp.gpa) : '—'), ' term GPA (projected)'),
    h('span', {}, h('b', {}, String(tp ? tp.planned : 0)), ' credits'),
    tp && P.honorOf(tp.gpa) ? h('span', { class: 'honor-chip' }, P.honorOf(tp.gpa)) : null));

  if (cal) {
    out.push(h('div', { class: 'alert' }, h('span', { class: 'a-ico' }, ico('target', { size: 22 })), h('span', {}, ...parts(cal.steps > 0
      ? ['Across ', { b: `${cal.n} past courses` }, ', your expected grade was on average ', { b: `${cal.mean} notch${cal.mean === 1 ? '' : 'es'}` }, ' above the real one. The hints below adjust for that.']
      : cal.steps < 0 ? ['Across ', { b: `${cal.n} past courses` }, ', you usually did ', { b: 'better' }, ' than you expected.']
        : ['Across ', { b: `${cal.n} past courses` }, ', your expected grades were ', { b: 'right on' }, '.']))));
  }

  const wrap = h('div', { class: 'wide-grid' });
  for (const c of courses) {
    const r = fs.rows.find((x) => x.key === c.key);
    const next = openDeadlines(st, c.key);
    const corr = correctedExpected(c.expected, cal);
    wrap.append(h('div', { class: 'card course-card', 'data-key': c.key, style: { '--c': c.color } },
      h('div', { class: 'row-between' },
        h('h3', {}, h('span', { class: 'dot' }), displayCode(c.code)),
        h('button', { class: `grade-chip ${gradeCls(c.grade || c.expected)}${!c.grade && c.expected ? ' pencil' : ''}`, type: 'button',
          'aria-label': `Grade for ${displayCode(c.code)}`, onclick: () => courseSheet(ctx, c.key) }, c.grade || c.expected || 'Grade')),
      h('div', { class: 'cc-sub' }, c.instructor || 'No instructor yet', ` · ${c.credits} credits`),
      h('div', { class: 'sheet-stats' },
        h('span', {}, `This week ${formatDuration(week.get(c.key) || 0)}`),
        h('span', {}, `Term ${hours1(term.get(c.key) || 0)} h`),
        h('span', {}, `${next.length} open`)),
      fs.enough && r ? h('div', { class: 'share' },
        h('span', {}, 'Credits'), h('div', { class: 'bar credit' }, h('i', { style: { width: `${r.creditShare * 100}%` } })),
        h('span', {}, 'Hours (3 wk)'), h('div', { class: `bar${r.behind ? ' over' : ''}` }, h('i', { style: { width: `${r.hourShare * 100}%` } }))) : null,
      corr && corr !== c.expected && !c.grade ? h('div', { class: 'hint' }, ...parts(['Expected ', { b: c.expected }, ', but your history says ', { b: corr }])) : null,
      next[0] ? h('div', { class: 'hint' }, ...parts(['Next: ', { b: next[0].title }, ` · ${dueText(next[0], st, now)}`])) : null,
      h('div', { class: 'row-between' },
        h('button', { class: 'link-btn', type: 'button', onclick: () => deadlineSheet(ctx, null, { courseKey: c.key }) }, '+ Deadline'),
        h('button', { class: 'link-btn', type: 'button', onclick: () => courseSheet(ctx, c.key) }, 'Details')),
    ));
  }
  out.push(wrap);
  if (!fs.enough) out.push(h('p', { class: 'grad-note' }, 'After 3 hours of logged study, each card compares its share of your credits with its share of your hours.'));
  out.push(addBtn(ctx, s.currentTerm));
  return out;
}

/** A new course row bounces in (sound + entrance after the save re-renders). */
function arrive(ctx, key) {
  SFX.play('tap');
  ctx.afterRender(() => {
    const el = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) { A.entrance([el]); const c = A.center(el); setTimeout(() => A.burst(c.x, c.y, { count: 6, spread: 0.5, kinds: ['star', 'sparkle'], color: '#ffd23f' }), 350); }
  });
}

const HONOR_RANK = { 'High honor': 2, Honor: 1 };

/**
 * Grade reactions: the CGPA numbers flip and flash green/red, an A gets stars, and crossing the
 * target or an honour line gets a little party on the KPI. Returns the sound to play.
 */
function gradeReaction(ctx, before, after, { field: f, grade, target }) {
  const crossedTarget = target > 0 && after.proj != null && (before.proj == null || before.proj < target) && after.proj >= target;
  const honor = P.honorOf(after.proj);
  const crossedHonor = honor && (HONOR_RANK[honor] || 0) > (HONOR_RANK[P.honorOf(before.proj)] || 0);
  const topGrade = f === 'grade' && grade && P.PTS[grade] >= 4;
  const flip = rememberNumbers();
  const dir = (a, b) => (a == null || b == null || Math.abs(a - b) < 0.005 ? 0 : a > b ? 1 : -1);
  const dCum = dir(after.cum, before.cum);
  const dProj = dir(after.proj, before.proj);
  ctx.afterRender(() => {
    flip();
    for (const [sel, d] of [['.kpi.k1 .val', dCum], ['.kpi.k2 .val', dProj]]) {
      const el = document.querySelector(sel);
      if (!el || !d) continue;
      el.classList.remove('flash-up', 'flash-down');
      void el.offsetWidth;
      el.classList.add(d > 0 ? 'flash-up' : 'flash-down');
    }
    if (crossedTarget || crossedHonor) {
      const k = document.querySelector('.kpi.k2') || document.querySelector('.kpi.k1');
      if (k && !A.reduced()) {
        k.animate([{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-4deg) scale(1.08)', offset: 0.3 },
          { transform: 'rotate(3deg) scale(1.04)', offset: 0.6 }, { transform: 'rotate(0) scale(1)' }], { duration: 700, delay: 200, easing: 'ease-out' });
        const c = A.center(k);
        setTimeout(() => A.burst(c.x, c.y, { count: 14, spread: 1.1, color: '#ffd23f', kinds: ['star', 'sparkle', 'heart', 'x'] }), 420);
      }
      setTimeout(() => toast(crossedTarget ? `Projected CGPA hits your ${target.toFixed(2)} target!` : `${honor} territory!`), 500);
    }
  });
  if (crossedTarget || crossedHonor || topGrade) return 'fanfare';
  if (!grade) return 'untick';
  return dCum > 0 || (f === 'expected' && dProj > 0) ? 'coin' : 'tap';
}

function addBtn(ctx, term) {
  return h('button', { class: 'add-btn', type: 'button', onclick: () => addCourseSheet(ctx, term) }, h('span', { class: 'add-plus' }, '+'), `Add a course to ${termName(term)}`);
}

// ---------- Plan: chart + years → terms ----------

function planView(ctx) {
  const st = ctx.store.state;
  const s = settingsOf(st);
  const cs = courseList(st);
  const an = P.analyze(cs, s);
  const anP = P.analyze(cs, s, 'projected');
  const out = [trendChart(an, anP, s)];
  for (const y of P.YEARS) {
    if (y.key === 'FY' && !s.fifthYear) continue;
    const terms = an.terms.filter((t) => P.yearOf(t) === y.key);
    const yp = terms.reduce((a, t) => a + an.per[t].p, 0);
    const yc = terms.reduce((a, t) => a + an.per[t].cr, 0);
    const ycr = terms.reduce((a, t) => a + an.per[t].planned, 0);
    out.push(h('div', { class: 'year-head' }, h('span', { class: 'yr-name' }, y.name),
      h('span', { class: 'rule' }), yc ? h('span', { class: 'meta' }, `yr ${(yp / yc).toFixed(2)}`) : null, h('span', { class: 'meta' }, `${ycr} cr`)));
    for (const t of terms) out.push(termCard(ctx, t, an, anP, cs));
  }
  out.push(s.fifthYear
    ? h('button', { class: 'link-btn', type: 'button', onclick: () => {
      if (cs.some((c) => /^(FY|SUM-5)/.test(c.term))) { toast('Move or delete the fifth-year courses first.'); return; }
      ctx.store.patchSettings({ fifthYear: false });
    } }, 'Hide the fifth year')
    : h('button', { class: 'ghost-btn', type: 'button', onclick: () => ctx.store.patchSettings({ fifthYear: true }) }, '+ Add a fifth year'));
  return out;
}

function termCard(ctx, t, an, anP, cs) {
  const st = ctx.store.state;
  const isCur = t === st.settings.currentTerm;
  const list = cs.filter((c) => c.term === t).sort((a, b) => a.code.localeCompare(b.code));
  const per = an.per[t];
  const perP = anP.per[t];
  const proj = isCur && perP.gpa != null && perP.gpa !== per.gpa;
  const g = proj ? perP.gpa : per.gpa;
  const summer = /^SUM|PREP/.test(t);
  if (summer && !list.length && !isCur) {
    return h('button', { class: 'term-mini', type: 'button', onclick: () => addCourseSheet(ctx, t) }, `+ ${termName(t)}`);
  }
  return h('div', { class: `term-card${isCur ? ' current' : ''}`, 'data-term': t },
    h('button', { class: 'term-head', type: 'button', onclick: () => termSheet(ctx, t) },
      h('span', { class: 'term-label' }, termName(t), isCur ? h('span', { class: 'now-tag' }, 'Now') : null),
      h('span', { class: 'term-gpa' }, g != null ? `${proj ? '≈ ' : ''}${g.toFixed(2)}` : '', P.honorOf(g) ? ico('star', { size: 14, width: 4, cls: 'honor-star' }) : ''),
      h('span', { class: 'term-cr' }, `${per.planned} cr${per.cum != null ? ` · cum ${per.cum.toFixed(2)}` : ''}`)),
    h('div', { class: 'term-courses' },
      list.map((c) => {
        const rep = an.replaced.has(c.key);
        const off = rep || c.includeInGpa === false;
        const gr = c.grade || (c.transfer ? 'TR' : '') || c.expected;
        return h('button', { class: `course-row${off ? ' off' : ''}`, type: 'button', 'data-key': c.key, style: { '--c': c.color }, onclick: () => courseSheet(ctx, c.key) },
          h('span', { class: 'dot' }),
          h('span', { class: 'cr-code' }, displayCode(c.code), c.retakeOf ? h('span', { class: 'mini-tag' }, 'retake') : null, c.transfer ? h('span', { class: 'mini-tag' }, 'transfer') : null),
          h('span', { class: 'cr-cr' }, `${c.credits}`),
          h('span', { class: `grade-chip sm ${gradeCls(gr)}${!c.grade && c.expected && !c.transfer ? ' pencil' : ''}` }, gr || '·'));
      }),
      list.length < P.MAX_PER_TERM ? h('button', { class: 'course-row add', type: 'button', onclick: () => addCourseSheet(ctx, t) }, '+ Add course') : null));
}

function trendChart(an, anP, s) {
  // Actual line: terms that have GPA grades. Projected: up to the current term with expected grades.
  // The axis runs from the first planned term to the later of the current term and the last graded one.
  const cur = an.terms.indexOf(s.currentTerm);
  const lastGraded = an.terms.reduce((m, t, i) => (an.per[t].cr > 0 ? i : m), -1);
  const end = Math.max(cur, lastGraded);
  const pts = an.terms.map((t, i) => ({ t, i, cum: an.per[t].cr > 0 ? an.per[t].cum : null,
    cp: i <= cur && anP.per[t].cr > 0 && (i === cur || an.per[t].cr > 0) ? anP.per[t].cum : null, has: an.per[t].count > 0 }))
    .filter((p) => p.i <= end && (p.has || p.i === cur));
  const W = 340, H = 170, L = 34, R = 10, T = 12, B = 28;
  const ys = pts.flatMap((p) => [p.cum, p.cp]).filter((v) => v != null);
  const yMin = Math.max(0, Math.min(2.5, ...ys) - 0.2);
  const x = (k) => L + (pts.length > 1 ? (k / (pts.length - 1)) * (W - L - R) : (W - L - R) / 2);
  const y = (v) => T + (1 - (v - yMin) / (4 - yMin)) * (H - T - B);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'img', 'aria-label': 'Cumulative GPA by term' });
  for (const [v, lbl] of [[3.5, 'High honor'], [3, 'Honor']]) {
    if (v < yMin) continue;
    root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'honor-line' }));
    const tx = svg('text', { x: W - R, y: y(v) - 4, class: 'honor-txt', 'text-anchor': 'end' }); tx.textContent = lbl; root.append(tx);
  }
  for (const v of [yMin, 4]) { const tx = svg('text', { x: L - 6, y: y(v) + 4, class: 'axis-txt', 'text-anchor': 'end' }); tx.textContent = v.toFixed(1); root.append(tx); }
  const path = (key, cls) => {
    const seg = pts.map((p, k) => [p[key], k]).filter(([v]) => v != null);
    if (!seg.length) return;
    root.append(svg('path', { d: seg.map(([v, k], j) => `${j ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' '), class: cls }));
    for (const [v, k] of seg) root.append(svg('circle', { cx: x(k), cy: y(v), r: 3.6, class: `${cls}-dot` }));
  };
  path('cp', 'proj');
  path('cum', 'act');
  pts.forEach((p, k) => {
    const tx = svg('text', { x: x(k), y: H - 8, class: `axis-txt${p.t === s.currentTerm ? ' cur' : ''}`, 'text-anchor': 'middle' });
    tx.textContent = p.t; root.append(tx);
  });
  return h('div', { class: 'card chart-card' },
    h('div', { class: 'row-between' }, h('b', {}, 'Cumulative GPA'), h('span', { class: 'legend' }, h('i', { class: 'lg act' }), 'actual ', h('i', { class: 'lg proj' }), 'projected')),
    pts.length ? root : h('p', { class: 'empty' }, 'Grades will draw your GPA line here.'));
}

// ---------- Pools ----------

function poolsView(ctx) {
  const st = ctx.store.state;
  const pools = [...st.pools.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.title.localeCompare(b.title));
  const taken = new Set(courseList(st).map((c) => normCode(c.code)));
  const out = [h('p', { class: 'small muted' }, 'Requirement lists (major, minor, electives). Tap a course to place it in a term; a tick means it is already in your plan.')];
  for (const p of pools) {
    out.push(h('div', { class: 'card pool-card' },
      h('div', { class: 'row-between' }, h('b', {}, p.title), h('button', { class: 'mini-btn', type: 'button', onclick: () => poolSheet(ctx, p) }, 'Edit')),
      h('div', { class: 'pool-chips' }, p.courses.length ? p.courses.map((pc) => {
        const has = taken.has(normCode(pc.code));
        return h('button', { class: `chip pool-chip${has ? ' has' : ''}`, type: 'button', onclick: () => placeFromPool(ctx, pc) }, has ? ico('check', { size: 14, width: 5 }) : null, pc.code);
      }) : h('span', { class: 'empty' }, 'No courses yet.'))));
  }
  out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => poolSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'New pool'));
  return out;
}

function placeFromPool(ctx, pc) {
  const st = ctx.store.state;
  const terms = P.visibleTerms(st.settings);
  sheet(`Add ${pc.code}`, (close) => {
    const err = errorBox();
    const term = select(terms.map((t) => ({ value: t, label: termName(t) })), st.settings.currentTerm);
    return [h('p', { class: 'muted' }, 'It stays in the pool too.'), field('Term', term), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          try {
            const c = newCourse(st, pc.code, term.value, { credits: pc.credits || 3 });
            arrive(ctx, c.key);
            await ctx.store.put('courses', c);
            close(); toast(`Added ${displayCode(c.code)} to ${termName(term.value)}.`);
          } catch (e) { if (e instanceof PlanError) err.show(e.message); else throw e; }
        } }, 'Add to plan'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

function poolSheet(ctx, old = null) {
  sheet(old ? old.title : 'New pool', (close) => {
    const err = errorBox();
    const title = h('input', { class: 'input', type: 'text', maxlength: '60', value: old ? old.title : '', placeholder: 'e.g. Math minor' });
    const codes = h('textarea', { class: 'input textarea', rows: '6', placeholder: 'One course per line, e.g.\nMATH 205\nMATH 301' });
    codes.value = old ? old.courses.map((c) => c.code).join('\n') : '';
    return [field('Name', title), field('Courses', codes), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          const t = title.value.trim();
          if (!t) return err.show('Give the pool a name.');
          const seen = new Set();
          const list = codes.value.split('\n').map((x) => x.trim()).filter(Boolean).filter((x) => { const n = normCode(x); if (seen.has(n)) return false; seen.add(n); return true; })
            .map((code) => ({ code: code.slice(0, 40), credits: (old && (old.courses.find((c) => normCode(c.code) === normCode(code)) || {}).credits) || 3 }));
          await ctx.store.put('pools', { ...(old || { id: newId(), createdAt: Date.now() }), title: t.slice(0, 60), courses: list, updatedAt: Date.now() });
          close();
        } }, 'Save'),
        old ? h('button', { class: 'danger-btn', type: 'button', onclick: () => confirmSheet(`Delete “${old.title}”?`, 'Only the list goes. Courses already in your plan stay.', 'Delete', () => ctx.store.remove('pools', old.id), { danger: true }) }, 'Delete pool') : null,
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

// ---------- Sheets: add course, term, course details ----------

export function addCourseSheet(ctx, term) {
  const st = ctx.store.state;
  sheet(`Add to ${termName(term)}`, (close) => {
    const err = errorBox();
    const code = h('input', { class: 'input', type: 'text', maxlength: '30', placeholder: 'ECON 301', autocapitalize: 'characters' });
    const credits = h('input', { class: 'input', type: 'number', min: '0', max: '20', step: '0.5', value: '3' });
    const save = async () => {
      try {
        const cr = parseFloat(credits.value);
        const c = newCourse(st, code.value, term, { credits: cr >= 0 && cr <= 20 ? cr : 3 });
        arrive(ctx, c.key);
        await ctx.store.put('courses', c);
        close(); toast(`Added ${displayCode(c.code)}.`);
      } catch (e) { if (e instanceof PlanError) err.show(e.message); else throw e; }
    };
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    return [h('div', { class: 'grid2' }, field('Course code', code), field('Credits', credits)), err,
      h('div', { class: 'actions' }, h('button', { class: 'primary-btn', type: 'button', onclick: save }, 'Add'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

function termSheet(ctx, t) {
  const st = ctx.store.state;
  const s = settingsOf(st);
  const an = P.analyze(courseList(st), s);
  const anP = P.analyze(courseList(st), s, 'projected');
  const per = an.per[t];
  const r = termRange(t, s.currentTerm, Date.now());
  sheet(termName(t), (close) => [
    h('p', { class: 'muted' }, `${t}${r ? ` · ${formatShort(r.start)} – ${formatShort(r.end)} ${r.end.slice(0, 4)}` : ''}`),
    h('div', { class: 'sheet-stats' },
      h('span', {}, `Term GPA ${P.fmtGpa(per.gpa)}`),
      t === s.currentTerm && anP.per[t].gpa !== per.gpa ? h('span', {}, `Projected ${P.fmtGpa(anP.per[t].gpa)}`) : null,
      h('span', {}, `Cumulative ${P.fmtGpa(per.cum)}`),
      h('span', {}, `${per.planned} cr planned · ${per.earned} earned`),
      P.honorOf(per.gpa) ? h('span', {}, ico('star', { size: 14, width: 4 }), ` ${P.honorOf(per.gpa)}`) : null),
    h('div', { class: 'actions' },
      t === s.currentTerm ? h('p', { class: 'hint' }, 'This is your current term: the timer and deadlines use its courses.')
        : h('div', {},
          h('p', { class: 'hint' }, 'Switch when this term has actually started: term dates are worked out from today, so switching early would file this term’s study sessions under the wrong term.'),
          h('button', { class: 'secondary-btn', type: 'button', onclick: async () => { await ctx.store.patchSettings({ currentTerm: t }); close(); toast(`${termName(t)} is now your current term.`); } }, 'Make this the current term')),
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => { close(); setTimeout(() => addCourseSheet(ctx, t), 200); } }, '+ Add a course'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Close')),
  ]);
}

/** Course details: grade picker with what-if CGPA, credits, transfer/retake, move, delete. */
export function courseSheet(ctx, key, opts = {}) {
  const st = ctx.store.state;
  const c = st.courses.get(key);
  if (!c) return;
  const s = settingsOf(st);
  const cs = courseList(st);
  const terms = P.visibleTerms(s);
  const ti = terms.indexOf(c.term);
  const ci = terms.indexOf(s.currentTerm);
  let field_ = opts.field || (c.grade || c.transfer || ti < ci ? 'grade' : 'expected');
  let cur = c; // local copy: Firestore's echo can lag a moment behind a tap
  const body = sheet(`${displayCode(c.code)}`, (close) => {
    const wrap = h('div', {});
    let details = null;
    const draw = () => {
      const all = cs.map((x) => (x.key === key ? cur : x));
      const base = P.analyze(all, s, field_ === 'expected' ? 'projected' : 'actual').cum;
      const val = cur[field_] || '';
      const letters = P.LETTER_GRADES;
      const pick = async (g) => {
        const next = val === g ? '' : g;
        const nums = (list) => ({ cum: P.analyze(list, s).cum, proj: P.analyze(list, s, 'projected').cum });
        const before = nums(all);
        cur = { ...cur, [field_]: next, updatedAt: Date.now() };
        const after = nums(cs.map((x) => (x.key === key ? cur : x)));
        const sound = gradeReaction(ctx, before, after, { field: field_, grade: next, target: s.target });
        await ctx.store.put('courses', cur); // reactions registered first: the save re-renders at once
        draw();
        const chip = wrap.querySelector(`.gbtn[data-g="${CSS.escape(g)}"]`);
        const top = field_ === 'grade' && next && P.PTS[next] >= 4;
        celebrate(chip, { sound, burst: top, color: cur.color, count: 9, spread: 0.6, kinds: ['star', 'sparkle'], haptic: true });
      };
      const grid = h('div', { class: 'grade-grid' }, letters.map((g) => {
        const wi = P.whatIf(all, s, key, field_, g);
        return h('button', { type: 'button', class: `gbtn ${gradeCls(g)}`, 'data-g': g, 'aria-pressed': String(val === g), onclick: () => pick(g) },
          h('b', {}, g), h('small', {}, wi == null ? '—' : wi.toFixed(2)));
      }),
      field_ === 'grade' ? P.OTHER_GRADES.map((g) => h('button', { type: 'button', class: 'gbtn g-o', 'data-g': g, 'aria-pressed': String(val === g), title: P.OTHER_LABEL[g], onclick: () => pick(g) }, h('b', {}, g), h('small', {}, P.OTHER_LABEL[g].slice(0, 5)))) : null);
      wrap.replaceChildren(
        h('p', { class: 'muted' }, `${termName(cur.term)} · ${cur.credits} credits${cur.instructor ? ` · ${cur.instructor}` : ''}`),
        h('div', { class: 'segmented two' },
          h('button', { type: 'button', 'aria-pressed': String(field_ === 'grade'), onclick: () => { field_ = 'grade'; draw(); } }, 'Final grade'),
          h('button', { type: 'button', 'aria-pressed': String(field_ === 'expected'), onclick: () => { field_ = 'expected'; draw(); } }, ico('pencil', { size: 15, width: 4 }), 'Expected')),
        h('p', { class: 'hint' }, ...parts(['Each box shows your ', { b: field_ === 'expected' ? 'projected' : 'cumulative' }, ` GPA with that grade (now ${P.fmtGpa(base)}). Tap again to clear.`])),
        grid,
        details || (details = detailsForm(ctx, () => cur, close)));
    };
    draw();
    return [wrap];
  }, { color: c.color });
  return body;
}

function detailsForm(ctx, getCur, close) {
  const st = ctx.store.state;
  const c = getCur();
  const s = settingsOf(st);
  const terms = P.visibleTerms(s);
  const err = errorBox();
  const credits = h('input', { class: 'input', type: 'number', min: '0', max: '20', step: '0.5', value: String(c.credits) });
  const instructor = h('input', { class: 'input', type: 'text', maxlength: '60', value: c.instructor || '', placeholder: 'Surname' });
  const notes = h('textarea', { class: 'input textarea', rows: '3', maxlength: '1000', placeholder: 'Notes (exam format, advice…)' });
  notes.value = c.notes || '';
  const inGpa = h('input', { type: 'checkbox', checked: c.includeInGpa !== false });
  const transfer = h('input', { type: 'checkbox', checked: !!c.transfer });
  const tFrom = h('input', { class: 'input', type: 'text', maxlength: '60', value: c.transferFrom || '', placeholder: 'Taken at' });
  const tFor = h('input', { class: 'input', type: 'text', maxlength: '40', value: c.transferFor || '', placeholder: 'Counts as (KU course)' });
  const tBox = h('div', { class: 'grid2' }, field('From', tFrom), field('Counts as', tFor));
  const syncT = () => { tBox.hidden = !transfer.checked; };
  transfer.addEventListener('change', syncT); syncT();
  const earlier = [...st.courses.values()].filter((x) => x.key !== c.key && terms.indexOf(x.term) < terms.indexOf(c.term) && terms.indexOf(x.term) > -1)
    .sort((a, b) => (normCode(a.code) === normCode(c.code) ? -1 : 0) - (normCode(b.code) === normCode(c.code) ? -1 : 0) || a.key.localeCompare(b.key));
  const retake = select([{ value: '', label: 'Not a retake' }, ...earlier.map((x) => ({ value: x.key, label: `${displayCode(x.code)} · ${termName(x.term)}${x.grade ? ` (${x.grade})` : ''}` }))], c.retakeOf || '');
  const move = select(terms.map((t) => ({ value: t, label: termName(t) })), c.term);
  let color = c.color;
  const pal = h('div', { class: 'palette' }, PALETTE.slice(0, 6).map((col) => h('button', { type: 'button', style: { '--c': col }, 'aria-label': `Colour ${col}`, 'aria-pressed': String(col === color),
    onclick: (e) => { color = col; pal.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } })));

  const save = async () => {
    const cr = parseFloat(credits.value);
    if (!(cr >= 0 && cr <= 20)) return err.show('Credits must be between 0 and 20.');
    const cur = getCur();
    const next = { ...cur, credits: cr, instructor: instructor.value.trim().slice(0, 60), notes: notes.value.slice(0, 1000),
      includeInGpa: inGpa.checked, transfer: transfer.checked, transferFrom: tFrom.value.trim(), transferFor: tFor.value.trim(),
      retakeOf: retake.value, color, updatedAt: Date.now() };
    if (move.value === cur.term) {
      await ctx.store.put('courses', next);
      toast('Saved.');
      close();
      return;
    }
    let m;
    try { m = planMove({ ...ctx.store.state, courses: new Map(ctx.store.state.courses).set(cur.key, next) }, cur.key, move.value); } catch (e) { if (e instanceof PlanError) { err.show(e.message); return; } throw e; }
    // The row flies to its new term card (on the Plan view), then the move is saved.
    close();
    SFX.play('coin');
    const row = document.querySelector(`.course-row[data-key="${CSS.escape(cur.key)}"]`);
    const target = document.querySelector(`.term-card[data-term="${CSS.escape(move.value)}"] .term-head`);
    if (row && target) await A.flyTo(row, target);
    await ctx.store.put('courses', next);
    if (m) {
      ctx.afterRender(() => { const el = document.querySelector(`[data-key="${CSS.escape(m.course.key)}"]`); if (el) A.entrance([el]); });
      await applyMove(ctx.store, m);
    }
    toast(`Moved to ${termName(move.value)}.`);
  };
  const del = () => {
    const imp = deleteImpact(st, c.key);
    confirmSheet(`Delete ${displayCode(c.code)}?`,
      `It leaves your plan${imp.deadlines.length ? ` with its ${imp.deadlines.length} deadline${imp.deadlines.length === 1 ? '' : 's'}` : ''}. Study sessions stay in your history.`,
      'Delete', async () => {
        SFX.play('oops');
        await ctx.store.remove('courses', c.key);
        for (const d of imp.deadlines) await ctx.store.remove('deadlines', d.id);
        close();
      }, { danger: true });
  };
  return h('div', { class: 'course-details' },
    h('div', { class: 'section-title' }, 'Details'),
    h('div', { class: 'grid2' }, field('Credits', credits), field('Move to', move)),
    field('Instructor', instructor),
    field('Retake of', retake),
    h('label', { class: 'form-field inline' }, inGpa, 'Counts in GPA'),
    h('label', { class: 'form-field inline' }, transfer, 'Transfer credit'),
    tBox,
    field('Notes', notes),
    field('Colour', pal),
    err,
    h('div', { class: 'actions' },
      h('button', { class: 'primary-btn', type: 'button', onclick: save }, 'Save details'),
      h('button', { class: 'danger-btn', type: 'button', onclick: del }, 'Delete course'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Close')));
}
