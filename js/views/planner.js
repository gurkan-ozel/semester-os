// Planner: KU Course Planner inside Semester OS.
// KPIs (CGPA, projection, target, credits) → This term (course cards with study insights) ·
// Plan (trend chart, years → terms → courses) · Pools (requirement lists).
// Numbers come from model/plan.js, which follows Course Planner's rules exactly.

import { h, ico, sheet, field, errorBox, toast, select, parts, confirmSheet } from '../ui.js';
import { svg } from '../icons.js';
import * as P from '../model/plan.js';
import { newCourse, planMove, applyMove, deleteImpact, undoPlan, moveIds, applyUndo, PlanError } from '../model/plan-actions.js';
import { courseLabel, PALETTE, equivCodes, poolOptions, poolLabel, poolTaken, poolLine, parsePoolLine } from '../model/courses.js';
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
import { planBoard } from './plan-board.js';

let section = 'term';

export const settingsOf = (st) => ({ ...st.settings, target: +st.settings.target || 0, gradCredits: +st.settings.gradCredits || 0 });
const courseList = (st) => [...st.courses.values()];
export const gradeCls = (g) => (!g ? '' : g[0] === 'A' ? 'g-a' : g[0] === 'B' ? 'g-b' : g[0] === 'C' ? 'g-c' : g[0] === 'D' || g === 'F' ? 'g-d' : 'g-o');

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
  else if (section === 'plan') out.push(...planBoard(ctx));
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
      h('div', { class: 'sub' }, anP.cum !== an.cum ? 'with your expected grades from this term on' : 'Set expected grades to see a projection')),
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
export function gradeReaction(ctx, before, after, { field: f, grade, target }) {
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

export function trendChart(an, anP, s) {
  // Cumulative GPA line (actual, filled), term GPA bars behind it, the projection dashed, and
  // the honour bands. Drawn at the card's real width so text stays a normal size everywhere.
  // the projection runs from the current term through every later term with expected grades
  const cur = an.terms.indexOf(s.currentTerm);
  const lastGraded = an.terms.reduce((m, t, i) => (an.per[t].cr > 0 ? i : m), -1);
  const lastProj = an.terms.reduce((m, t, i) => (i >= cur && anP.per[t].cr > 0 ? i : m), -1);
  const end = Math.max(cur, lastGraded, lastProj);
  const pts = an.terms.map((t, i) => {
    const future = i >= cur;
    return { t, i, cum: an.per[t].cr > 0 ? an.per[t].cum : null,
      cp: future && anP.per[t].cr > 0 && anP.per[t].cr !== an.per[t].cr ? anP.per[t].cum : null,
      tg: future && anP.per[t].gpa != null ? anP.per[t].gpa : an.per[t].gpa, proj: future && an.per[t].cr === 0, has: an.per[t].count > 0 };
  }).filter((p) => p.i <= end && (p.has || p.i === cur));
  const card = (body) => h('div', { class: 'card chart-card' },
    h('div', { class: 'row-between' }, h('b', {}, 'Cumulative GPA'),
      h('span', { class: 'legend' }, h('i', { class: 'lg act' }), 'cumulative', h('i', { class: 'lg bar' }), 'term', h('i', { class: 'lg proj' }), 'projected')),
    body);
  if (!pts.length) return card(h('p', { class: 'empty' }, 'Grades will draw your GPA line here.'));
  const appW = (document.getElementById('app') || {}).clientWidth || 360;
  const W = Math.round(Math.max(300, Math.min(900, appW - 40)));
  const H = W < 480 ? 220 : 260;
  const L = 38, R = 14, T = 26, B = 30;
  const ys = pts.flatMap((p) => [p.cum, p.cp, p.tg]).filter((v) => v != null);
  const yMin = Math.max(0, Math.min(3.4, Math.floor((Math.min(...ys) - 0.3) * 10) / 10));
  const span = 4 - yMin;
  const step = span <= 0.8 ? 0.1 : span <= 1.6 ? 0.25 : 0.5;
  const n = pts.length;
  const slot = (W - L - R) / n;
  const x = (k) => L + slot * (k + 0.5);
  const y = (v) => T + (1 - (Math.max(yMin, v) - yMin) / span) * (H - T - B);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'trend', role: 'img', 'aria-label': 'Cumulative GPA and term GPA by term' });
  const id = `tg${Math.random().toString(36).slice(2, 7)}`;
  const defs = svg('defs');
  const grad = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svg('stop', { offset: 0, 'stop-color': '#0d9c8b', 'stop-opacity': 0.32 }), svg('stop', { offset: 1, 'stop-color': '#0d9c8b', 'stop-opacity': 0.02 }));
  defs.append(grad);
  root.append(defs);
  // honour bands
  for (const [hi, lo, cls, lbl] of [[4, 3.5, 'band-hh', 'High honor'], [3.5, 3, 'band-h', 'Honor']]) {
    if (lo >= 4 || hi <= yMin) continue;
    const y1 = y(hi), y2 = y(Math.max(lo, yMin));
    root.append(svg('rect', { x: L, y: y1, width: W - L - R, height: y2 - y1, class: cls }));
    const tx = svg('text', { x: W - R - 6, y: y2 - 6, class: `band-txt ${cls}-t`, 'text-anchor': 'end' }); tx.textContent = lbl; root.append(tx);
  }
  // grid + y labels
  for (let v = Math.ceil(yMin / step - 1e-9) * step; v <= 4 + 1e-9; v += step) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    const tx = svg('text', { x: L - 7, y: y(v) + 4, class: 'axis-txt', 'text-anchor': 'end' }); const lbl = String(+v.toFixed(2)); tx.textContent = lbl.includes('.') ? lbl : `${lbl}.0`; root.append(tx);
  }
  // term GPA bars
  const bw = Math.min(46, slot * 0.42);
  pts.forEach((p, k) => {
    if (p.tg == null) return;
    const top = y(p.tg), base = H - B;
    root.append(svg('rect', { x: x(k) - bw / 2, y: top, width: bw, height: Math.max(2, base - top), rx: 7, class: `tbar${p.proj ? ' proj' : ''}` }));
  });
  // cumulative: area + line + dots with value pills
  const seg = (key) => pts.map((p, k) => [p[key], k]).filter(([v]) => v != null);
  const act = seg('cum');
  const line = (s2) => s2.map(([v, k], j) => `${j ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const proj = seg('cp');
  if (proj.length > 1 || (proj.length === 1 && act.length)) {
    const joined = act.length && proj[0][1] > act[act.length - 1][1] ? [act[act.length - 1], ...proj] : proj;
    root.append(svg('path', { d: line(joined), class: 'proj' }));
  }
  if (act.length) {
    if (act.length > 1) root.append(svg('path', { d: `${line(act)} L${x(act[act.length - 1][1]).toFixed(1)} ${H - B} L${x(act[0][1]).toFixed(1)} ${H - B}Z`, fill: `url(#${id})` }));
    root.append(svg('path', { d: line(act), class: 'act' }));
  }
  const pill = (v, k, cls) => {
    const g = svg('g', { class: `vpill ${cls}`, transform: `translate(${x(k).toFixed(1)} ${(y(v) - 15).toFixed(1)})` });
    g.append(svg('rect', { x: -19, y: -10, width: 38, height: 18, rx: 9 }));
    const tx = svg('text', { y: 3.5, 'text-anchor': 'middle' }); tx.textContent = v.toFixed(2); g.append(tx);
    return g;
  };
  for (const [v, k] of proj) if (!act.some(([, kk]) => kk === k)) { root.append(svg('circle', { cx: x(k), cy: y(v), r: 5.5, class: 'proj-dot' })); root.append(pill(v, k, 'p')); }
  for (const [v, k] of act) { root.append(svg('circle', { cx: x(k), cy: y(v), r: 5.5, class: 'act-dot' })); root.append(pill(v, k, 'a')); }
  pts.forEach((p, k) => {
    const tx = svg('text', { x: x(k), y: H - 9, class: `axis-txt term${p.t === s.currentTerm ? ' cur' : ''}`, 'text-anchor': 'middle' });
    tx.textContent = p.t; root.append(tx);
  });
  return card(h('div', { class: 'trend-wrap' }, root));
}

// ---------- Pools ----------

function poolsView(ctx) {
  const st = ctx.store.state;
  const pools = [...st.pools.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.title.localeCompare(b.title));
  const taken = new Set(courseList(st).flatMap((c) => [normCode(c.code), ...equivCodes(c)]));
  const out = [h('p', { class: 'small muted' }, 'Requirement lists (major, minor, electives). Tap a course to edit it or place it in a term; a tick means it is already in your plan.')];
  for (const p of pools) {
    out.push(h('div', { class: 'card pool-card' },
      h('div', { class: 'row-between' }, h('b', {}, p.title), h('button', { class: 'mini-btn', type: 'button', onclick: () => poolSheet(ctx, p) }, 'Edit')),
      h('div', { class: 'pool-chips' }, p.courses.length ? p.courses.map((pc) => {
        const has = poolTaken(pc.code, taken);
        return h('button', { class: `chip pool-chip${has ? ' has' : ''}`, type: 'button', onclick: () => poolCourseSheet(ctx, p.id, pc.code) }, has ? ico('check', { size: 14, width: 5 }) : null, poolText(pc));
      }) : h('span', { class: 'empty' }, 'No courses yet.'))));
  }
  out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => poolSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'New pool'));
  return out;
}

/** Code with its name under it (pool chips here and on the Plan board). */
export function poolText(pc) {
  return h('span', { class: 'pc-text' }, h('span', { class: 'pc-code' }, poolLabel(pc.code)), pc.name ? h('span', { class: 'pc-name', title: pc.name }, pc.name) : null);
}

/** One pool course: edit its code, name, credits and pool, remove it, or place it in a term. No `code` = a new one. */
export function poolCourseSheet(ctx, poolId, code0 = null) {
  const pool0 = ctx.store.state.pools.get(poolId);
  const old = pool0 && code0 != null ? pool0.courses.find((c) => c.code === code0) : null;
  if (!pool0 || (code0 != null && !old)) return;
  sheet(old ? poolLabel(old.code) : `Add to ${pool0.title}`, (close) => {
    const err = errorBox();
    const code = h('input', { class: 'input', type: 'text', maxlength: '40', value: old ? old.code : '', placeholder: 'ECON 312 or ECON 312/314', autocapitalize: 'characters' });
    const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: (old && old.name) || '', placeholder: 'e.g. Behavioral Economics' });
    const credits = h('input', { class: 'input', type: 'number', min: '0', max: '20', step: '0.5', value: String(old ? old.credits ?? 3 : 3) });
    const pools = [...ctx.store.state.pools.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.title.localeCompare(b.title));
    const where = select(pools.map((p) => ({ value: p.id, label: p.title })), poolId);
    const write = async (docs, text) => {
      const before = docs.map((d) => ctx.store.state.pools.get(d.id));
      close();
      await ctx.store.putMany('pools', docs.map((d) => ({ ...d, updatedAt: Date.now() })));
      toast(text, { action: { label: 'Undo', run: () => ctx.store.putMany('pools', before) } });
    };
    const save = async () => {
      const n = normCode(code.value);
      if (!n) return err.show('Type a course code.');
      const cr = parseFloat(credits.value);
      if (!(cr >= 0 && cr <= 20)) return err.show('Credits must be between 0 and 20.');
      const from = ctx.store.state.pools.get(poolId);
      const to = ctx.store.state.pools.get(where.value);
      if (!from || !to) return err.show('That pool is gone.');
      if (to.courses.some((c) => normCode(c.code) === n && !(to.id === from.id && old && c.code === old.code))) return err.show(`${poolLabel(code.value)} is already in ${to.title}.`);
      const nm = name.value.trim().slice(0, 80);
      const item = { code: code.value.trim().toUpperCase().slice(0, 40), credits: cr, ...(nm ? { name: nm } : {}) };
      if (to.id === from.id) {
        const courses = old ? from.courses.map((c) => (c.code === old.code ? item : c)) : [...from.courses, item];
        return write([{ ...from, courses }], old ? 'Saved.' : `Added ${poolLabel(item.code)}.`);
      }
      const docs = [{ ...to, courses: [...to.courses, item] }];
      if (old) docs.push({ ...from, courses: from.courses.filter((c) => c.code !== old.code) });
      return write(docs, `${old ? 'Moved' : 'Added'} ${poolLabel(item.code)} to ${to.title}.`);
    };
    for (const i of [code, name, credits]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    return [field('Course name', name), h('div', { class: 'grid2' }, field('Course code', code), field('Credits', credits)), field('Pool', where), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: save }, old ? 'Save' : 'Add'),
        old ? h('button', { class: 'secondary-btn', type: 'button', onclick: () => placeFromPool(ctx, old) }, 'Add to a term…') : null,
        old ? h('button', { class: 'danger-btn', type: 'button', onclick: () => {
          const from = ctx.store.state.pools.get(poolId);
          if (from) write([{ ...from, courses: from.courses.filter((c) => c.code !== old.code) }], `Removed ${poolLabel(old.code)} from ${from.title}.`);
        } }, 'Remove from pool') : null,
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

function placeFromPool(ctx, pc) {
  const st = ctx.store.state;
  const terms = P.visibleTerms(st.settings);
  const opts = poolOptions(pc.code);
  sheet(`Add ${poolLabel(pc.code)}`, (close) => {
    const err = errorBox();
    const which = select(opts.map((c) => ({ value: c, label: displayCode(c) })), opts[0]);
    const term = select(terms.map((t) => ({ value: t, label: termName(t) })), st.settings.currentTerm);
    return [h('p', { class: 'muted' }, 'It stays in the pool too.'), opts.length > 1 ? field('Which one', which) : null, field('Term', term), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          try {
            const c = newCourse(ctx.store.state, opts.length > 1 ? which.value : pc.code, term.value, { credits: pc.credits ?? 3, name: pc.name || '' });
            arrive(ctx, c.key);
            await ctx.store.put('courses', c);
            close(); toast(`Added ${displayCode(c.code)} to ${termName(term.value)}.`);
          } catch (e) { if (e instanceof PlanError) err.show(e.message); else throw e; }
        } }, 'Add to plan'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

/** A pool entry with several courses ("ECON 312/314") was dropped on a term: ask which one it is. */
export function pickOptionSheet(label, codes, onPick) {
  sheet(`Which one? ${label}`, (close) => [
    h('div', { class: 'actions' },
      codes.map((c) => h('button', { class: 'secondary-btn', type: 'button', onclick: () => { close(); onPick(c); } }, displayCode(c))),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))]);
}

export function poolSheet(ctx, old = null) {
  sheet(old ? old.title : 'New pool', (close) => {
    const err = errorBox();
    const title = h('input', { class: 'input', type: 'text', maxlength: '60', value: old ? old.title : '', placeholder: 'e.g. Math minor' });
    const codes = h('textarea', { class: 'input textarea', rows: '6', placeholder: 'One course per line, name after a | if you like:\nMATH 205 | Abstract Algebra\nMATH 301' });
    codes.value = old ? old.courses.map(poolLine).join('\n') : '';
    return [field('Name', title), field('Courses', codes), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          const t = title.value.trim();
          if (!t) return err.show('Give the pool a name.');
          const seen = new Set();
          const list = codes.value.split('\n').map(parsePoolLine).filter((x) => { const n = normCode(x.code); if (!n || seen.has(n)) return false; seen.add(n); return true; })
            .map(({ code, name }) => ({ code, credits: (old && (old.courses.find((c) => normCode(c.code) === normCode(code)) || {}).credits) ?? 3, ...(name ? { name } : {}) }));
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

export function termSheet(ctx, t) {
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
        h('p', { class: 'muted' }, `${cur.name ? `${cur.name} · ` : ''}${termName(cur.term)} · ${cur.credits} credits${cur.equivalents ? ` · ≡ ${cur.equivalents}` : ''}${cur.instructor ? ` · ${cur.instructor}` : ''}`),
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
  const code = h('input', { class: 'input', type: 'text', maxlength: '30', value: displayCode(c.code), autocapitalize: 'characters' });
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: c.name || '', placeholder: 'e.g. Behavioral Economics' });
  const credits = h('input', { class: 'input', type: 'number', min: '0', max: '20', step: '0.5', value: String(c.credits) });
  const instructor = h('input', { class: 'input', type: 'text', maxlength: '60', value: c.instructor || '', placeholder: 'Surname' });
  const equiv = h('input', { class: 'input', type: 'text', maxlength: '80', value: c.equivalents || '', placeholder: 'e.g. MFIN 202 (comma between several)', autocapitalize: 'characters' });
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
    if (!normCode(code.value)) return err.show('Type a course code.');
    const renamed = normCode(code.value) !== cur.code;
    const next = { ...cur, name: name.value.trim().slice(0, 80), credits: cr, instructor: instructor.value.trim().slice(0, 60), notes: notes.value.slice(0, 1000),
      includeInGpa: inGpa.checked, transfer: transfer.checked, transferFrom: tFrom.value.trim(), transferFor: tFor.value.trim(),
      equivalents: equiv.value.trim().slice(0, 80), retakeOf: retake.value, color, updatedAt: Date.now() };
    if (move.value === cur.term && !renamed) {
      await ctx.store.put('courses', next);
      toast('Saved.');
      close();
      return;
    }
    let m;
    try { m = planMove({ ...ctx.store.state, courses: new Map(ctx.store.state.courses).set(cur.key, next) }, cur.key, move.value, Date.now(), code.value); } catch (e) { if (e instanceof PlanError) { err.show(e.message); return; } throw e; }
    if (move.value === cur.term) { // only the code changed: everything linked to the course follows it
      const u = undoPlan(ctx.store.state, moveIds(m));
      close();
      await applyMove(ctx.store, m);
      toast(`Renamed to ${displayCode(m.course.code)}.`, { action: { label: 'Undo', run: () => applyUndo(ctx.store, u) } });
      return;
    }
    // The row flies to its new term card (on the Plan view), then the move is saved.
    close();
    SFX.play('coin');
    const row = document.querySelector(`.pchip[data-key="${CSS.escape(cur.key)}"]`);
    const target = document.querySelector(`.term-row[data-term="${CSS.escape(move.value)}"] .tr-head`);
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
    field('Course name', name),
    h('div', { class: 'grid2' }, field('Course code', code), field('Credits', credits)),
    field('Move to', move),
    field('Instructor', instructor),
    field('Equivalent class(es)', equiv, h('span', { class: 'hint' }, 'Other codes this course counts as. Pools tick them off too.')),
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
