// Courses: this term's cards (hours, fair share, deadlines, calibrated expectations) and past terms.

import { h, sheet, field, errorBox, toast, select, parts } from '../ui.js';
import { courseLabel, PALETTE } from '../model/courses.js';
import { LETTERS } from '../import/csv.js';
import { fairShare, calibration, correctedExpected } from '../insights.js';
import * as SE from '../model/sessions.js';
import { termRange, termName, displayCode, TERM_IDS, courseKey, normCode } from '../terms.js';
import { hours1, formatDuration } from '../time.js';
import { currentCourses, sessionsOf, today, openDeadlines, dueText, emptyState } from './common.js';
import { deadlineSheet } from './deadlines.js';

export function renderCourses(ctx) {
  const st = ctx.store.state;
  const now = Date.now();
  const courses = currentCourses(st);
  const out = [h('header', { class: 'top plain' }, h('div', { class: 'grow' },
    h('div', { class: 'eyebrow' }, termName(st.settings.currentTerm)), h('h1', {}, 'Courses')))];
  if (!courses.length) {
    out.push(emptyState('No courses this term', 'Import courses.csv from Course Planner in Settings, or add a course by hand.',
      h('div', {}, h('button', { class: 'primary-btn', type: 'button', onclick: () => ctx.openSettings() }, 'Open Settings'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: () => courseSheet(ctx) }, 'Add a course by hand'))));
    return out;
  }
  const sessions = sessionsOf(st);
  const h0 = st.settings.dayStartHour;
  const week = SE.totalsByCourse(sessions, SE.weekRange(today(st, now), h0));
  const tr = termRange(st.settings.currentTerm, st.settings.currentTerm, now);
  const term = SE.totalsByCourse(sessions, SE.dayRange(tr.start, tr.end, h0));
  const fs = fairShare(st, now);
  const cal = calibration(st);

  if (cal) {
    out.push(h('div', { class: 'alert' }, h('span', { class: 'a-ico' }, '🎯'), h('span', {}, ...parts(cal.steps > 0
      ? ['Across ', { b: `${cal.n} past courses` }, ', your expected grade was on average ', { b: `${cal.mean} notch${cal.mean === 1 ? '' : 'es'}` }, ' above the real one. The hints below adjust for that.']
      : cal.steps < 0 ? ['Across ', { b: `${cal.n} past courses` }, ', you usually did ', { b: 'better' }, ' than you expected. Be kinder to yourself!']
        : ['Across ', { b: `${cal.n} past courses` }, ', your expected grades were ', { b: 'right on' }, '. Nice calibration.']))));
  }

  const wrap = h('div', { class: 'wide-grid' });
  for (const c of courses) {
    const r = fs.rows.find((x) => x.key === c.key);
    const next = openDeadlines(st, c.key);
    const corr = correctedExpected(c.expected, cal);
    const expected = select([{ value: '', label: '—' }, ...LETTERS.map((g) => ({ value: g, label: g }))], c.expected || '', {
      class: 'select small-select', 'aria-label': `Expected grade for ${displayCode(c.code)}`,
      onchange: (e) => ctx.store.put('courses', { ...c, expected: e.target.value, updatedAt: Date.now() }),
    });
    wrap.append(h('div', { class: 'card course-card', style: { '--c': c.color } },
      h('div', { class: 'row-between' },
        h('h3', {}, h('span', { class: 'dot' }), displayCode(c.code)),
        h('button', { class: 'mini-btn', type: 'button', onclick: () => courseSheet(ctx, c) }, 'Edit')),
      h('div', { class: 'cc-sub' }, c.instructor || 'No instructor yet', ` · ${c.credits} credits`),
      h('div', { class: 'sheet-stats' },
        h('span', {}, `This week ${formatDuration(week.get(c.key) || 0)}`),
        h('span', {}, `Term ${hours1(term.get(c.key) || 0)} h`),
        h('span', {}, `${next.length} open`)),
      fs.enough && r ? h('div', { class: 'share' },
        h('span', {}, 'Credits'), h('div', { class: 'bar credit' }, h('i', { style: { width: `${r.creditShare * 100}%` } })),
        h('span', {}, 'Hours (3 wk)'), h('div', { class: `bar${r.behind ? ' over' : ''}` }, h('i', { style: { width: `${r.hourShare * 100}%` } }))) : null,
      h('div', { class: 'form-field inline', style: { marginTop: '10px', fontWeight: '800', fontSize: '14px', color: 'var(--muted)' } }, 'Expected grade', expected,
        corr && corr !== c.expected ? h('span', { class: 'hint' }, ...parts(['history says ', { b: corr }])) : null),
      next[0] ? h('div', { class: 'hint' }, ...parts(['Next: ', { b: next[0].title }, ` · ${dueText(next[0], st, now)}`])) : null,
      h('button', { class: 'link-btn', type: 'button', onclick: () => deadlineSheet(ctx, null, { courseKey: c.key }) }, '+ Add a deadline'),
    ));
  }
  out.push(wrap);
  if (!fs.enough) out.push(h('p', { class: 'grad-note' }, 'After 3 hours of logged study, each card compares its share of your credits with its share of your hours.'));
  out.push(h('button', { class: 'add-btn', type: 'button', onclick: () => courseSheet(ctx) }, h('span', { class: 'add-plus' }, '+'), 'Add a course by hand'));

  // past terms
  const past = [...st.courses.values()].filter((c) => c.term !== st.settings.currentTerm);
  if (past.length) {
    const all = SE.totalsByCourse(sessions);
    out.push(h('div', { class: 'section-title' }, 'Past and future terms'));
    for (const t of TERM_IDS) {
      const list = past.filter((c) => c.term === t).sort((a, b) => a.code.localeCompare(b.code));
      if (!list.length) continue;
      out.push(h('details', { class: 'card' }, h('summary', { style: { fontWeight: '900', cursor: 'pointer' } }, `${termName(t)} · ${list.length} courses`),
        h('div', { class: 'list', style: { marginTop: '10px' } }, list.map((c) => h('div', { class: 'row', style: { '--c': c.color } },
          h('span', { class: 'r-main' }, h('div', { class: 'r-title' }, courseLabel(c)),
            h('div', { class: 'r-sub' }, `${c.credits} cr${c.expected ? ` · expected ${c.expected}` : ''}${all.get(c.key) ? ` · ${hours1(all.get(c.key))} h studied` : ''}`)),
          h('span', { class: 'r-side' }, c.grade || (c.transfer ? 'Transfer' : '—')))))));
    }
  }
  return out;
}

export function courseSheet(ctx, old = null) {
  const st = ctx.store.state;
  sheet(old ? `Edit ${displayCode(old.code)}` : 'Add a course', (close) => {
    const err = errorBox();
    const code = h('input', { class: 'input', type: 'text', maxlength: '20', placeholder: 'ECON 301', value: old ? displayCode(old.code) : '', disabled: !!old });
    const instructor = h('input', { class: 'input', type: 'text', maxlength: '60', value: old ? old.instructor : '' });
    const credits = h('input', { class: 'input', type: 'number', min: '0', max: '20', step: '0.5', value: old ? old.credits : 3 });
    let color = old ? old.color : PALETTE[st.courses.size % PALETTE.length];
    const pal = h('div', { class: 'palette' }, PALETTE.slice(0, 6).map((c) => h('button', { type: 'button', style: { '--c': c }, 'aria-label': `Colour ${c}`, 'aria-pressed': String(c === color),
      onclick: (e) => { color = c; pal.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } })));
    return [
      field('Course code', code),
      old ? h('p', { class: 'hint' }, 'Codes and grades come from courses.csv; re-import it after changing them in Course Planner.') : null,
      field('Instructor', instructor),
      field('Credits', credits),
      field('Colour', pal), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          const cr = parseFloat(credits.value);
          if (!old && !normCode(code.value)) return err.show('Type the course code.');
          if (!(cr >= 0 && cr <= 20)) return err.show('Credits must be between 0 and 20.');
          const now = Date.now();
          const key = old ? old.key : courseKey(code.value, st.settings.currentTerm);
          if (!old && st.courses.has(key)) return err.show('That course is already in this term.');
          await ctx.store.put('courses', {
            ...(old || { key, code: normCode(code.value), term: st.settings.currentTerm, grade: '', expected: '', transfer: false, includeInGpa: true, createdAt: now }),
            instructor: instructor.value.trim().slice(0, 60), credits: cr, color, updatedAt: now,
          });
          close();
          toast(old ? 'Saved.' : 'Course added.');
        } }, old ? 'Save' : 'Add'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ];
  }, { color: old ? old.color : null });
}
