// Plan board (1.4): Course Planner's year → term rows → course chips, in the Cozy Cartoon style.
// Hold a chip (or drag it with a mouse) to move it to another term or reorder it inside a term;
// dropping it outside every term changes nothing, except on the trash bin that shows while a course is
// dragged. Pool chips can be dragged into a term; the pool keeps them, so they get no bin. Tap one to edit it. Every change gets an Undo toast. Tap a grade bubble for a quick grade picker; tap
// a code for the full course sheet; the (+) at the end of a term adds a course inline.
// Dragging uses pointer events (works with touch on iPhone, unlike HTML5 drag and drop).

import { h, ico, toast } from '../ui.js';
import * as P from '../model/plan.js';
import { newCourse, planMove, applyMove, PlanError, termList, placeAt, undoPlan, applyUndo, moveIds, deleteImpact } from '../model/plan-actions.js';
import { termName, displayCode, normCode } from '../terms.js';
import { equivCodes, poolOptions, poolLabel, poolTaken } from '../model/courses.js';
import * as A from '../anim.js';
import * as SFX from '../sfx.js';
import { settingsOf, gradeCls, gradeReaction, courseSheet, termSheet, trendChart, poolSheet, poolCourseSheet, poolText, pickOptionSheet } from './planner.js';
import { celebrate } from './common.js';

const HOLD_MS = 320; // touch: hold this long to pick a chip up
const SLOP = 9; // px a finger may wander during the hold (more = it's a scroll)
let poolScroll = 0; // the pools panel keeps its scroll position when the page re-renders
let addingTerm = null; // the term whose (+) is an open text field

const courseList = (st) => [...st.courses.values()];
const fresh = (key) => document.querySelector(`.plan-board .pchip[data-key="${CSS.escape(key)}"]`);

// ---------- rendering ----------

export function planBoard(ctx) {
  installDrag(ctx);
  const st = ctx.store.state;
  const s = settingsOf(st);
  const cs = courseList(st);
  const an = P.analyze(cs, s);
  const anP = P.analyze(cs, s, 'projected');
  const board = h('div', { class: 'plan-board' });
  let cumCr = 0;
  for (const y of P.YEARS) {
    if (y.key === 'FY' && !s.fifthYear) continue;
    const terms = an.terms.filter((t) => P.yearOf(t) === y.key);
    const yp = terms.reduce((a, t) => a + an.per[t].p, 0);
    const yc = terms.reduce((a, t) => a + an.per[t].cr, 0);
    const ycr = terms.reduce((a, t) => a + an.per[t].planned, 0);
    const card = h('section', { class: 'year-card' },
      h('div', { class: 'yc-head' },
        h('span', { class: 'yc-tag' }, y.key === 'FY' ? 'Year 5' : `Year ${P.YEARS.indexOf(y) + 1}`),
        h('h3', {}, y.name),
        h('span', { class: 'yc-pills' }, yc ? h('span', { class: 'pill' }, `yr ${(yp / yc).toFixed(2)}`) : null, h('span', { class: 'pill' }, `${ycr} cr`))));
    for (const t of terms) {
      cumCr += an.per[t].planned;
      card.append(termRow(ctx, t, an, anP, cs, cumCr));
    }
    board.append(card);
  }
  // wide screens: the pools sit in their own scrolling panel to the right; phones: below the board
  const pools = poolsTray(ctx, cs);
  const wide = h('div', { class: 'plan-wide' }, trendChart(an, anP, s), board, pools ? h('div', { class: 'pools-rail' }, pools) : null);
  wide.append(h('p', { class: 'grad-note board-hint' }, 'Hold a course and drag it to another term or to a new spot in its term, or drop it on the bin to delete it. Tap a grade to change it; tap a code for details, its name or to rename it. Tap a pool course to edit it.'));
  wide.append(s.fifthYear
    ? h('button', { class: 'link-btn', type: 'button', onclick: () => {
      if (cs.some((c) => /^(FY|SUM-5)/.test(c.term))) { toast('Move or delete the fifth-year courses first.'); return; }
      ctx.store.patchSettings({ fifthYear: false });
    } }, 'Hide the fifth year')
    : h('button', { class: 'ghost-btn', type: 'button', onclick: () => ctx.store.patchSettings({ fifthYear: true }) }, '+ Add a fifth year'));
  return [wide];
}

/** "Freshman fall" → "Fall" (the year card already says Freshman). */
function shortName(t) {
  const n = termName(t).replace(/^(Freshman|Sophomore|Junior|Senior|Fifth year) /i, '');
  return n[0].toUpperCase() + n.slice(1);
}

function termRow(ctx, t, an, anP, cs, cumCr) {
  const st = ctx.store.state;
  const isCur = t === st.settings.currentTerm;
  const list = termList(st.courses, t);
  const per = an.per[t];
  const perP = anP.per[t];
  const future = P.visibleTerms(st.settings).indexOf(t) >= P.visibleTerms(st.settings).indexOf(st.settings.currentTerm);
  const proj = future && perP.gpa != null && perP.gpa !== per.gpa;
  const g = proj ? perP.gpa : per.gpa;
  const honor = P.honorOf(g);
  const summer = /^SUM|PREP/.test(t);
  const chips = h('div', { class: 'tr-chips' }, list.map((c) => chip(ctx, c, an)));
  if (list.length < P.MAX_PER_TERM) chips.append(addInline(ctx, t));
  return h('div', { class: `term-row${isCur ? ' current' : ''}${summer && !list.length ? ' quiet' : ''}`, 'data-term': t },
    h('button', { class: 'tr-head', type: 'button', onclick: () => termSheet(ctx, t), 'aria-label': `${termName(t)}: details` },
      h('span', { class: 'tr-name' }, h('span', { class: 'tr-id' }, t), ' ', shortName(t), isCur ? h('span', { class: 'now-tag' }, 'Now') : null),
      h('span', { class: 'tr-meta' },
        h('span', {}, `${per.planned} cr`), h('span', { class: 'tr-sum' }, `Σ ${cumCr}`),
        g != null ? h('b', {}, `${proj ? '≈ ' : ''}${g.toFixed(2)}`) : null),
      honor ? h('span', { class: 'honor-pill' }, honor) : null),
    chips);
}

function chip(ctx, c, an) {
  const off = an.replaced.has(c.key) || c.includeInGpa === false;
  const gr = c.grade || (c.transfer ? 'TR' : '') || c.expected;
  const pencil = !c.grade && c.expected && !c.transfer;
  return h('div', { class: `pchip${off ? ' off' : ''}`, 'data-key': c.key, style: { '--c': c.color } },
    h('button', { type: 'button', class: 'pc-main', onclick: () => courseSheet(ctx, c.key), 'aria-label': `${displayCode(c.code)}, ${c.credits} credits: open` },
      h('span', { class: 'pc-text' },
        h('span', { class: 'pc-line' },
          h('span', { class: 'pc-code' }, displayCode(c.code), c.equivalents && c.equivalents.trim() ? h('span', { class: 'pc-eq' }, `≡ ${c.equivalents.trim()}`) : null),
          h('span', { class: 'pc-cr' }, String(c.credits)),
          c.retakeOf ? h('span', { class: 'pc-tag' }, 'R') : null),
        c.name ? h('span', { class: 'pc-name', title: c.name }, c.name) : null)),
    h('button', { type: 'button', class: `pc-grade ${gradeCls(gr)}${pencil ? ' pencil' : ''}${gr ? '' : ' empty'}`,
      'aria-label': gr ? `${displayCode(c.code)} grade ${gr}: change` : `Set a grade for ${displayCode(c.code)}`,
      onclick: (e) => gradePicker(ctx, c.key, e.currentTarget) }, gr || ico('plus', { size: 14, width: 5 })));
}

function addInline(ctx, t) {
  if (addingTerm !== t) {
    return h('button', { type: 'button', class: 'pc-add', 'aria-label': `Add a course to ${termName(t)}`, onclick: () => {
      addingTerm = t;
      ctx.render();
      const i = document.querySelector('.pc-add-input');
      if (i) i.focus({ preventScroll: true });
    } }, ico('plus', { size: 18, width: 4.5 }));
  }
  const input = h('input', { class: 'pc-add-input', type: 'text', maxlength: '30', placeholder: 'ECON 350', autocapitalize: 'characters', 'aria-label': `New course code for ${termName(t)}` });
  const close = () => { if (addingTerm === t) { addingTerm = null; ctx.render(); } };
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = input.value.trim();
    if (!code) { close(); return; }
    addingTerm = null;
    await addCourse(ctx, code, t, termList(ctx.store.state.courses, t).length, {});
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  return input;
}

function poolsTray(ctx, cs) {
  const st = ctx.store.state;
  const pools = [...st.pools.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.title.localeCompare(b.title));
  if (!pools.length) return null;
  const taken = new Set(cs.flatMap((c) => [normCode(c.code), ...equivCodes(c)]));
  const list = h('div', { class: 'pt-list' }, pools.map((p) => h('div', { class: 'pt-pool' },
    h('div', { class: 'pt-head' }, h('span', { class: 'pt-title' }, p.title),
      h('button', { type: 'button', class: 'pt-edit', 'aria-label': `Edit the pool ${p.title}`, onclick: () => poolSheet(ctx, p) }, ico('pencil', { size: 16, width: 4 }))),
    h('div', { class: 'tr-chips' },
      p.courses.map((pc) => {
        const has = poolTaken(pc.code, taken);
        return h('button', { type: 'button', class: `pool-chip${has ? ' has' : ''}`, 'data-code': pc.code, 'data-credits': String(pc.credits ?? 3), 'data-name': pc.name || null,
          'aria-label': `${poolLabel(pc.code)}${pc.name ? `, ${pc.name}` : ''}: edit`, onclick: () => poolCourseSheet(ctx, p.id, pc.code) },
        has ? ico('check', { size: 13, width: 5 }) : null, poolText(pc), h('span', { class: 'pc-cr' }, String(pc.credits ?? 3)));
      }),
      h('button', { type: 'button', class: 'pc-add', 'aria-label': `Add a course to ${p.title}`, onclick: () => poolCourseSheet(ctx, p.id) }, ico('plus', { size: 16, width: 4.5 }))))),
  h('button', { type: 'button', class: 'link-btn', onclick: () => poolSheet(ctx) }, '+ New pool'));
  list.addEventListener('scroll', () => { poolScroll = list.scrollTop; }, { passive: true });
  const keep = poolScroll;
  ctx.afterRender(() => { list.scrollTop = keep; });
  return h('section', { class: 'year-card pools-tray', 'aria-label': 'Course pools' },
    h('div', { class: 'yc-head' }, h('span', { class: 'yc-tag pool' }, 'Pools'), h('h3', {}, 'Drag into a term')), list);
}

// ---------- actions (each with Undo) ----------

function undoToast(ctx, text, u) {
  toast(text, { action: { label: 'Undo', run: async () => { SFX.play('untick'); await applyUndo(ctx.store, u); toast('Undone.'); } } });
}

function settleIn(ctx, key) {
  ctx.afterRender(() => { const el = fresh(key); if (el) { A.entrance([el]); const c = A.center(el); setTimeout(() => A.burst(c.x, c.y, { count: 6, spread: 0.45, color: el.style.getPropertyValue('--c') || '#ffd23f', kinds: ['star', 'sparkle'] }), 260); } });
}

async function addCourse(ctx, code, term, index, extra) {
  const st = ctx.store.state;
  let c;
  try { c = newCourse(st, code, term, extra); } catch (e) { if (e instanceof PlanError) { SFX.play('oops'); toast(e.message); ctx.render(); return; } throw e; }
  const { changed } = placeAt(termList(st.courses, term), c, index);
  const u = undoPlan(st, { courses: changed.map((x) => x.key) });
  SFX.play('coin');
  settleIn(ctx, c.key);
  await ctx.store.putMany('courses', changed);
  undoToast(ctx, `Added ${displayCode(c.code)} to ${termName(term)}.`, u);
}

async function moveCourse(ctx, key, term, index) {
  const st = ctx.store.state;
  const c = st.courses.get(key);
  if (!c) return;
  if (c.term === term) { // reorder inside the term
    const { list, changed } = placeAt(termList(st.courses, term), c, index);
    if (list.every((x, i) => x.key === termList(st.courses, term)[i].key)) return; // same place
    const u = undoPlan(st, { courses: changed.map((x) => x.key) });
    SFX.play('tap');
    settleIn(ctx, key);
    await ctx.store.putMany('courses', changed);
    undoToast(ctx, `Moved ${displayCode(c.code)}.`, u);
    return;
  }
  let m;
  try { m = planMove(st, key, term); } catch (e) { if (e instanceof PlanError) { SFX.play('oops'); toast(e.message); return; } throw e; }
  // its place in the new term; renumbered neighbours ride along with the move
  const { changed } = placeAt(termList(st.courses, term), m.course, index);
  for (const d of changed) {
    if (d.key === m.course.key) { m.course = d; continue; }
    const i = m.courses.findIndex((x) => x.key === d.key);
    if (i >= 0) m.courses[i] = { ...m.courses[i], order: d.order }; else m.courses.push(d);
  }
  const u = undoPlan(st, moveIds(m));
  SFX.play('coin');
  settleIn(ctx, m.course.key);
  await applyMove(ctx.store, m);
  undoToast(ctx, `Moved ${displayCode(c.code)} to ${termName(term)}.`, u);
}

/** Dropped on the bin: the course leaves with its deadlines, as in the course sheet. Study sessions stay. */
async function trashCourse(ctx, key) {
  const st = ctx.store.state;
  const c = st.courses.get(key);
  if (!c) return;
  const ids = deleteImpact(st, key).deadlines.map((x) => x.id);
  const u = undoPlan(st, { courses: [key], deadlines: ids });
  SFX.play('oops'); A.haptic();
  await ctx.store.remove('courses', key);
  for (const id of ids) await ctx.store.remove('deadlines', id);
  undoToast(ctx, `Deleted ${displayCode(c.code)}${ids.length ? ` and its ${ids.length} deadline${ids.length === 1 ? '' : 's'}` : ''}.`, u);
}

// ---------- grade bubble picker ----------

let pop = null;
let popY = 0;
// a real scroll closes the picker; the 1 px nudge a tap can cause does not
function onScroll() { if (Math.abs(window.scrollY - popY) > 40) closePop(); }
function closePop() {
  if (!pop) return;
  pop.remove();
  pop = null;
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', escPop);
  window.removeEventListener('scroll', onScroll, true);
}
function outside(e) { if (pop && !pop.contains(e.target)) closePop(); }
function escPop(e) { if (e.key === 'Escape') closePop(); }

function gradePicker(ctx, key, anchor) {
  if (pop && pop.dataset.key === key) { closePop(); return; }
  closePop();
  const st = ctx.store.state;
  const s = settingsOf(st);
  const c0 = st.courses.get(key);
  if (!c0) return;
  const terms = P.visibleTerms(s);
  let field = c0.grade || c0.transfer || terms.indexOf(c0.term) < terms.indexOf(s.currentTerm) ? 'grade' : 'expected';
  pop = h('div', { class: 'grade-pop', role: 'dialog', 'aria-label': `Grade for ${displayCode(c0.code)}`, 'data-key': key, style: { '--c': c0.color } });
  const draw = () => {
    const c = ctx.store.state.courses.get(key) || c0;
    const val = c[field] || '';
    const letters = field === 'grade' ? [...P.LETTER_GRADES, ...P.OTHER_GRADES] : P.LETTER_GRADES;
    pop.replaceChildren(
      h('div', { class: 'gp-seg' },
        h('button', { type: 'button', 'aria-pressed': String(field === 'grade'), onclick: () => { field = 'grade'; draw(); } }, 'Final'),
        h('button', { type: 'button', 'aria-pressed': String(field === 'expected'), onclick: () => { field = 'expected'; draw(); } }, ico('pencil', { size: 13, width: 4 }), 'Expected')),
      h('div', { class: 'gp-grid' }, letters.map((g) => h('button', { type: 'button', class: `gbtn ${gradeCls(g)}`, 'aria-pressed': String(val === g), onclick: () => pick(g) }, g))),
      val ? h('button', { type: 'button', class: 'link-btn gp-clear', onclick: () => pick(val) }, 'Clear') : '');
  };
  const pick = async (g) => {
    const cs = courseList(ctx.store.state);
    const c = ctx.store.state.courses.get(key);
    if (!c) { closePop(); return; }
    const next = c[field] === g ? '' : g;
    const nums = (list) => ({ cum: P.analyze(list, s).cum, proj: P.analyze(list, s, 'projected').cum });
    const updated = { ...c, [field]: next, updatedAt: Date.now() };
    const sound = gradeReaction(ctx, nums(cs), nums(cs.map((x) => (x.key === key ? updated : x))), { field, grade: next, target: s.target });
    closePop();
    const top = field === 'grade' && next && P.PTS[next] >= 4;
    ctx.afterRender(() => { const b = fresh(key)?.querySelector('.pc-grade'); celebrate(b, { sound, burst: top, color: c.color, count: 9, spread: 0.6, kinds: ['star', 'sparkle'], haptic: true }); });
    await ctx.store.put('courses', updated);
  };
  draw();
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, ht = pop.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 8 + ht < window.innerHeight - 70;
  pop.style.left = `${left}px`;
  pop.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - ht - 8)}px`;
  SFX.play('tap');
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escPop);
    popY = window.scrollY;
    window.addEventListener('scroll', onScroll, true);
  }, 0);
}

// ---------- drag engine ----------

let installed = false;
let d = null; // the drag in progress: { el, kind, key|code, x0, y0, id, started, timer, ghost, … }
let swallowClick = false;
let ctxRef = null;

function installDrag(ctx) {
  ctxRef = ctx;
  if (installed) return;
  installed = true;
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove, { passive: false });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', () => abort(true));
  // once a chip is lifted, the finger drags it instead of scrolling the page
  document.addEventListener('touchmove', (e) => { if (d && d.started) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (d) e.preventDefault(); });
  document.addEventListener('click', (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && d && d.started) abort(true); });
}

function onDown(e) {
  if (e.button !== 0 || d) return;
  const el = e.target.closest('.plan-board .pchip, .pools-tray .pool-chip');
  if (!el || e.target.closest('.grade-pop, input')) return;
  d = { el, kind: el.classList.contains('pool-chip') ? 'pool' : 'course', key: el.dataset.key, code: el.dataset.code, credits: Number(el.dataset.credits ?? 3), name: el.dataset.name || '',
    x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse', started: false };
  if (d.touch) d.timer = setTimeout(() => { if (d && !d.started) start(); }, HOLD_MS);
}

function onMove(e) {
  if (!d || e.pointerId !== d.id) return;
  d.x = e.clientX; d.y = e.clientY;
  const far = Math.hypot(d.x - d.x0, d.y - d.y0);
  if (!d.started) {
    if (d.touch) { if (far > SLOP) abort(false); } // moved before the hold: it's a scroll
    else if (far > 6) start();
    return;
  }
  e.preventDefault();
  follow();
}

function onUp(e) {
  if (!d || e.pointerId !== d.id) return;
  if (!d.started) { abort(false); return; }
  swallowClick = true;
  setTimeout(() => { swallowClick = false; }, 350);
  drop();
}

function start() {
  const r = d.el.getBoundingClientRect();
  d.started = true;
  clearTimeout(d.timer);
  closePop();
  d.dx = d.x0 - r.left; d.dy = d.y0 - r.top;
  const ghost = d.el.cloneNode(true);
  ghost.classList.add('drag-ghost');
  ghost.removeAttribute('data-key');
  Object.assign(ghost.style, { width: `${r.width}px`, left: '0px', top: '0px' });
  ghost.append(h('span', { class: 'dg-hint' }));
  document.body.append(ghost);
  d.ghost = ghost;
  if (d.kind === 'course') {
    d.bin = h('div', { class: 'trash-bin', 'aria-hidden': 'true' }, ico('trash', { size: 34, width: 3.6 }), h('span', {}, 'Delete'));
    document.body.append(d.bin);
  }
  d.el.classList.add('drag-src');
  document.documentElement.classList.add('is-dragging');
  A.haptic();
  SFX.play('tap');
  follow();
  scrollLoop();
}

function follow() {
  const g = d.ghost;
  g.style.transform = `translate(${d.x - d.dx}px, ${d.y - d.dy}px) rotate(-3deg) scale(1.06)`;
  const t = targetAt(d.x, d.y);
  if (!sameTarget(t, d.target)) { showTarget(t); d.target = t; }
}

function overBin(x, y) {
  if (!d.bin) return false;
  const r = d.bin.getBoundingClientRect(), pad = 8;
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

/** Where a drop at (x, y) would land: { row, term, index, ok, why }, { trash } or null (outside every term). */
function targetAt(x, y) {
  if (overBin(x, y)) return { trash: true, ok: true };
  const under = document.elementFromPoint(x, y);
  const row = under && under.closest('.plan-board .term-row');
  if (!row) return null;
  const term = row.dataset.term;
  const st = ctxRef.store.state;
  const chips = [...row.querySelectorAll('.pchip:not(.drag-src)')];
  let index = 0;
  for (const c of chips) {
    const r = c.getBoundingClientRect();
    const cy = r.top + r.height / 2;
    if (r.bottom < y - 4 || (Math.abs(cy - y) <= r.height / 2 + 6 && r.left + r.width / 2 < x)) index += 1;
  }
  const list = termList(st.courses, term);
  let ok = true, why = '';
  if (d.kind === 'course') {
    const c = st.courses.get(d.key);
    if (c && c.term !== term) {
      if (list.length >= P.MAX_PER_TERM) { ok = false; why = 'Term is full'; }
      else if (list.some((x) => x.code === c.code)) { ok = false; why = 'Already there'; }
    }
  } else if ((poolOptions(d.code).length ? poolOptions(d.code) : [normCode(d.code)]).every((o) => list.some((x) => x.code === o))) { ok = false; why = 'Already there'; }
  else if (list.length >= P.MAX_PER_TERM) { ok = false; why = 'Term is full'; }
  return { row, term, index, ok, why, chips };
}

const sameTarget = (a, b) => (!a && !b) || (a && b && a.trash === b.trash && a.row === b.row && a.index === b.index && a.ok === b.ok);

function showTarget(t) {
  document.querySelectorAll('.term-row.drop, .term-row.nope').forEach((r) => r.classList.remove('drop', 'nope'));
  document.querySelectorAll('.drop-mark').forEach((m) => m.remove());
  const g = d.ghost;
  const hint = g.querySelector('.dg-hint');
  g.classList.toggle('nope', !t || !t.ok);
  if (d.bin) d.bin.classList.toggle('over', !!(t && t.trash));
  if (!t || t.trash) { hint.textContent = ''; return; }
  t.row.classList.add(t.ok ? 'drop' : 'nope');
  hint.textContent = t.ok ? '' : t.why;
  if (!t.ok) return;
  const mark = h('i', { class: 'drop-mark' });
  const box = t.row.querySelector('.tr-chips');
  const before = t.chips[t.index] || box.querySelector('.pc-add, .pc-add-input');
  box.insertBefore(mark, before || null);
}

function scrollLoop() {
  if (!d || !d.started) return;
  const edge = 70, bottom = window.innerHeight - 90;
  let v = 0;
  if (d.y < edge) v = -Math.ceil((edge - d.y) / 5);
  else if (d.y > bottom) v = Math.ceil((d.y - bottom) / 5);
  const rail = document.querySelector('.pools-rail');
  const r = rail && getComputedStyle(rail).position === 'absolute' ? rail.getBoundingClientRect() : null;
  if (v && !overBin(d.x, d.y) && !(r && d.x >= r.left)) { // over the side panel the board stays put
    window.scrollBy(0, v);
    follow();
  }
  requestAnimationFrame(scrollLoop);
}

function cleanup() {
  if (!d) return;
  clearTimeout(d.timer);
  document.querySelectorAll('.term-row.drop, .term-row.nope').forEach((r) => r.classList.remove('drop', 'nope'));
  document.querySelectorAll('.drop-mark').forEach((m) => m.remove());
  document.querySelectorAll('.drag-src').forEach((x) => x.classList.remove('drag-src'));
  document.documentElement.classList.remove('is-dragging');
  if (d.ghost) d.ghost.remove();
  if (d.bin) d.bin.remove();
  d = null;
}

/** Cancel: the chip flies back home (if it was lifted). */
function abort(animate) {
  if (!d) return;
  if (animate && d.started && d.ghost && !A.reduced() && d.el.isConnected) {
    const g = d.ghost, r = d.el.getBoundingClientRect();
    const end = g.animate([{ transform: g.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: 220, easing: 'ease-out', fill: 'forwards' });
    const dd = d;
    d = null;
    const finish = () => { d = dd; cleanup(); };
    Promise.race([end.finished.catch(() => {}), A.wait(300)]).then(finish);
    return;
  }
  cleanup();
}

function drop() {
  const t = d.target !== undefined ? d.target : targetAt(d.x, d.y);
  const { kind, key, code, credits, name } = d;
  const ctx = ctxRef;
  if (t && !t.ok) { SFX.play('oops'); abort(true); return; }
  if (!t) { abort(true); return; } // outside every term: nothing changes, the chip goes home
  if (t.trash) {
    const p = A.center(d.bin), color = d.el.style.getPropertyValue('--c');
    cleanup();
    A.burst(p.x, p.y, { count: 8, spread: 0.6, color, kinds: ['sparkle'] });
    trashCourse(ctx, key);
    return;
  }
  cleanup();
  if (kind === 'course') moveCourse(ctx, key, t.term, t.index);
  else {
    const opts = poolOptions(code);
    const add = (c) => addCourse(ctx, c, t.term, t.index, { credits, name });
    if (opts.length > 1) pickOptionSheet(poolLabel(code), opts, add); else add(code);
  }
}
