// Logic tests. Open tests/unit.html via a local server:
// python3 -m http.server 8790 → http://localhost:8790/tests/unit.html
import * as T from '../js/terms.js';
import { parseCSV, parseCoursesCsv } from '../js/import/csv.js';
import { parseDersZamani, resolveDersZamani, parseXChain, matchCourse } from '../js/import/backups.js';
import { mergeCourses, termCourses, courseLabel, shiftGrade, equivCodes, poolOptions, poolLabel, poolTaken, poolLine, parsePoolLine, poolDocs } from '../js/model/courses.js';
import * as SE from '../js/model/sessions.js';
import { coursesCsv } from '../js/export-csv.js';
const { cleanReview, fillReview } = SE;
import { cleanDeadline, dueTs, loggedMs } from '../js/model/deadlines.js';
import { cleanHabit, effectiveMarks, autoDays } from '../js/model/habits.js';
import { compute } from '../js/streak.js';
import * as I from '../js/insights.js';
import { dayKey } from '../js/date.js';
import * as P from '../js/model/plan.js';
import { newCourse, planMove, PlanError, termList, placeAt, undoPlan, moveIds, planReplace } from '../js/model/plan-actions.js';
import { dayStatus, shouldCelebrate, habitSettled } from '../js/model/day.js';
import { skyAt, SKY, createRainScene } from '../js/scene-rain.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, err: e && e.message }); }
}
function eq(a, b, msg = '') {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg} expected ${jb}, got ${ja}`);
}
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }
function throws(fn, msg) { try { fn(); } catch { return; } throw new Error(`expected throw: ${msg}`); }

const NOW = new Date(2026, 11, 12, 12, 0).getTime(); // Sat 12 Dec 2026, noon
const at = (m, d, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).getTime();
const HOUR = 3600000;
const settings = { currentTerm: 'SO1', dayStartHour: 4 };
const seg = (start, mins) => ({ start, end: start + mins * 60000 });
const sess = (id, courseKey, start, mins, extra = {}) => ({ id, courseKey, segments: [seg(start, mins)], ...extra });

// ---------- terms ----------
test('current fall term dates', () => eq(T.termRange('SO1', 'SO1', NOW), { start: '2026-09-01', end: '2027-01-31' }));
test('earlier terms anchor backwards', () => {
  eq(T.termRange('FR1', 'SO1', NOW).start, '2025-09-01');
  eq(T.termRange('FR2', 'SO1', NOW), { start: '2026-02-01', end: '2026-06-30' });
  eq(T.termRange('SUM-1', 'SO1', NOW).start, '2026-07-01');
});
test('January still belongs to the fall term', () => eq(T.termRange('SO1', 'SO1', new Date(2027, 0, 10).getTime()).start, '2026-09-01'));
test('spring anchor uses previous fall year', () => eq(T.termRange('SO2', 'SO2', new Date(2027, 2, 1).getTime()).start, '2027-02-01'));
test('termForDay', () => {
  eq(T.termForDay('2026-03-10', 'SO1', NOW), 'FR2');
  eq(T.termForDay('2026-12-01', 'SO1', NOW), 'SO1');
  eq(T.termForDay('2026-08-01', 'SO1', NOW), 'SUM-1');
});
test('code normalisation and display', () => {
  eq(T.normCode(' math 101 '), 'MATH101');
  eq(T.displayCode('ECON301'), 'ECON 301');
  eq(T.courseKey('Econ 301', 'SO1'), 'ECON301@SO1');
  eq(T.splitKey('ECON301@SO1'), { code: 'ECON301', term: 'SO1' });
});

// ---------- CSV ----------
const CSV = '﻿type,where,code,credits,grade,expected,instructor,transfer,transfer_for,transfer_from,retake_of,include_in_gpa,comments,id\n'
  + 'setting,currentSemId,SO1,,,,,,,,,,,\n'
  + 'course,FR1,ECON101,3,A,A,,,,,,yes,,a1\n'
  + 'course,FR1,MATH 101,4,B,A-,,,,,,yes,"note, with comma\nand a line break",a2\n'
  + 'course,FR2,HUMS 131,3,B+,A,,,,,,yes,,a3\n'
  + 'course,SO1,ECON 201,3,,B+,Ayşe Yılmaz,,,,,yes,,a4\n'
  + 'course,SO1,MATH203,4,,,,,,,,yes,,a5\n'
  + 'course,SO1,TRF100,3,,,,yes,,,,yes,,a6\n'
  + 'pool,pool:Electives,ECON400,3,,,,,,,,,,\n';
test('CSV parser keeps quoted commas and line breaks', () => {
  const rows = parseCSV('a,b\n"x, y","1\n2"\n');
  eq(rows, [['a', 'b'], ['x, y', '1\n2']]);
});
test('semicolon CSV (Turkish Excel)', () => eq(parseCSV('a;b\n1,5;2\n'), [['a', 'b'], ['1,5', '2']]));
test('parseCoursesCsv reads courses and settings', () => {
  const r = parseCoursesCsv(CSV);
  eq(r.settings.currentSemId, 'SO1');
  eq(r.courses.length, 6);
  const m = r.courses.find((c) => c.code === 'MATH101');
  eq([m.term, m.credits, m.grade, m.expected], ['FR1', 4, 'B', 'A-']);
  eq(r.courses.find((c) => c.code === 'ECON201').instructor, 'Ayşe Yılmaz');
});
test('export → import gives the same plan back', () => {
  const src = parseCoursesCsv(CSV);
  const courses = new Map(mergeCourses(new Map(), src.courses, NOW).writes.map((c) => [c.key, c]));
  const m = courses.get('MATH203@SO1');
  Object.assign(m, { instructor: 'Kaya, "Ali"; Ş.', notes: 'first || line\n[todo] second', retakeOf: 'MATH101@FR1', equivalents: 'MFIN 202, FIN 301', includeInGpa: false, order: 0 });
  courses.get('ECON201@SO1').order = 1;
  const pools = new Map(src.pools.map((p, i) => [String(i), { ...p, id: String(i) }]));
  const text = coursesCsv({ courses, pools, settings: { currentTerm: 'SO1', target: 3.5, gradCredits: 120, fifthYear: true, active: null } }, NOW);
  const back = parseCoursesCsv(text);
  eq(back.settings, { fifthYear: true, currentSemId: 'SO1', target: 3.5, gradCredits: 120 });
  eq(back.pools, src.pools);
  eq(back.warnings, []);
  eq(back.courses.filter((c) => c.term === 'SO1').slice(0, 2).map((c) => c.code), ['MATH203', 'ECON201'], 'board order kept');
  const b = back.courses.find((c) => c.code === 'MATH203');
  eq([b.instructor, b.notes, b.retakeOf, b.equivalents, b.includeInGpa], ['Kaya, "Ali"; Ş.', 'first / line\n[todo] second', 'MATH101@FR1', 'MFIN 202, FIN 301', false]);
  eq(back.courses.length, src.courses.length);
  eq(mergeCourses(courses, back.courses.filter((c) => c.code !== 'MATH203'), NOW).unchanged, 5);
});
test('parseCoursesCsv rejects other files', () => throws(() => parseCoursesCsv('a,b\n1,2'), 'no columns'));

function coursesMap() {
  const { writes } = mergeCourses(new Map(), parseCoursesCsv(CSV).courses, NOW);
  return new Map(writes.map((c) => [c.key, c]));
}
test('merge adds, then updates without deleting', () => {
  const first = coursesMap();
  eq(first.size, 6);
  const edited = CSV.replace('ECON 201,3,,B+,Ayşe Yılmaz', 'ECON 201,3,,A-,Ayşe Yılmaz').split('\n').filter((l) => !l.includes('MATH203')).join('\n');
  const r = mergeCourses(first, parseCoursesCsv(edited).courses, NOW + 1);
  eq([r.added, r.updated], [0, 1]);
  eq(r.writes[0].expected, 'A-');
  eq(r.writes[0].color, first.get('ECON201@SO1').color, 'colour kept');
});
test('re-import never blanks a value typed in the app', () => {
  const m = coursesMap();
  m.set('MATH203@SO1', { ...m.get('MATH203@SO1'), instructor: 'Typed Here', expected: 'B' });
  const r = mergeCourses(m, parseCoursesCsv(CSV).courses, NOW + 1);
  eq(r.writes.filter((w) => w.key === 'MATH203@SO1').length, 0, 'nothing to change');
  const blank = CSV.replace('ECON 201,3,,B+,Ayşe Yılmaz', 'ECON 201,4,,,');
  const r2 = mergeCourses(coursesMap(), parseCoursesCsv(blank).courses, NOW + 1);
  const e = r2.writes.find((w) => w.key === 'ECON201@SO1');
  eq([e.credits, e.instructor, e.expected], [4, 'Ayşe Yılmaz', 'B+']);
});
test('fill-mode re-import keeps Planner edits and only fills blanks', () => {
  const m = coursesMap();
  m.set('ECON201@SO1', { ...m.get('ECON201@SO1'), credits: 4, expected: 'A' });
  m.set('MATH203@SO1', { ...m.get('MATH203@SO1'), instructor: '' });
  const csv = CSV.replace('MATH203,4,,,,', 'MATH203,4,,,Kaya,');
  const r = mergeCourses(m, parseCoursesCsv(csv).courses, NOW + 1, { mode: 'fill' });
  eq(r.writes.map((w) => w.key), ['MATH203@SO1']);
  eq(r.writes[0].instructor, 'Kaya');
  const e = mergeCourses(m, parseCoursesCsv(csv).courses, NOW + 1).writes.find((w) => w.key === 'ECON201@SO1');
  eq([e.credits, e.expected], [3, 'B+'], 'csv mode: the file wins');
});
test('termCourses hides transfers; label has instructor', () => {
  const list = termCourses(coursesMap(), 'SO1');
  eq(list.map((c) => c.code), ['ECON201', 'MATH203']);
  eq(courseLabel(list[0]), 'ECON 201 · Ayşe Yılmaz');
});

// ---------- backups ----------
const DZ = JSON.stringify({
  app: 'ders-zamani', version: 2,
  courses: [{ id: 'e', name: 'ECON 201', color: '#000000' }, { id: 'p', name: 'PSYC 100', color: '#000000' }],
  sessions: [
    { id: 's1', courseId: 'e', source: 'timer', segments: [seg(at(11, 2, 10), 60)] },
    { id: 's2', courseId: 'p', source: 'timer', segments: [seg(at(11, 3, 10), 30)] },
    { id: 's3', courseId: 'e', segments: [{ start: 5, end: 1 }] },
  ],
});
test('Ders Zamanı import matches by code + term, lists the rest', () => {
  const parsed = parseDersZamani(DZ, { currentTerm: 'SO1', now: NOW });
  eq(parsed.warnings.length, 1);
  const r = resolveDersZamani(parsed, coursesMap(), {}, NOW);
  eq(r.ready.map((s) => [s.id, s.courseKey]), [['dz-s1', 'ECON201@SO1']]);
  eq(r.unmatched.map((u) => [u.name, u.count]), [['PSYC 100', 1]]);
  const linked = resolveDersZamani(parsed, coursesMap(), { p: 'MATH203@SO1' }, NOW);
  eq(linked.ready.length, 2);
  eq(resolveDersZamani(parsed, coursesMap(), { p: 'skip' }, NOW).unmatched.length, 0);
});
test('Ders Zamanı productivity and note come along', () => {
  const raw = JSON.parse(DZ);
  Object.assign(raw.sessions[0], { note: '  Ch. 4 ', mood: 5, ratings: { overall: 7, productivity: 9 } });
  Object.assign(raw.sessions[1], { note: 3, ratings: { productivity: 11 } });
  const all = parseDersZamani(JSON.stringify(raw), { currentTerm: 'SO1', now: NOW }).groups.flatMap((g) => g.sessions);
  eq([all[0].productivity, all[0].note], [9, 'Ch. 4']);
  eq(['productivity' in all[1], 'note' in all[1]], [false, false], 'broken values ignored');
});
test('session review: cleaning and filling', () => {
  eq(cleanReview({ productivity: 10, note: ' ok ' }), { productivity: 10, note: 'ok' });
  eq([0, 11, 5.5, '7', undefined].map((productivity) => cleanReview({ productivity }).productivity), [null, null, null, null, null]);
  eq(cleanReview({ note: 'x'.repeat(900) }).note.length, 500);
  eq(fillReview({ id: 1 }, { productivity: 8, note: 'a' }), { id: 1, productivity: 8, note: 'a' });
  eq(fillReview({ productivity: null, note: '' }, { productivity: 8, note: 'a' }), { productivity: null, note: '' }, 'cleared stays cleared');
});
test('loose course matching within a term', () => {
  const m = new Map([['BUMA2(MATH103)@SO1', { key: 'BUMA2(MATH103)@SO1', code: 'BUMA2(MATH103)', term: 'SO1' }],
    ['ETHC@SO1', { key: 'ETHC@SO1', code: 'ETHC', term: 'SO1' }],
    ['ECON201@SO1', { key: 'ECON201@SO1', code: 'ECON201', term: 'SO1' }],
    ['ECON2011@SO1', { key: 'ECON2011@SO1', code: 'ECON2011', term: 'SO1' }]]);
  eq(matchCourse('MATH103@SO1', m), 'BUMA2(MATH103)@SO1');
  eq(matchCourse('ETHC105@SO1', m), 'ETHC@SO1');
  eq(matchCourse('ECON201@SO1', m), 'ECON201@SO1', 'exact wins');
  eq(matchCourse('MATH103@SO2', m), null, 'other term');
  eq(matchCourse('ECON20@SO1', m), null, 'ambiguous');
});
test('Ders Zamanı v1 backup (no app field, no source)', () => {
  const v1 = JSON.stringify({ courses: [{ id: 'e', name: 'ECON201' }], sessions: [{ id: 'a', courseId: 'e', segments: [seg(at(10, 1), 20)] }] });
  eq(parseDersZamani(v1, { currentTerm: 'SO1', now: NOW }).groups[0].sessions.length, 1);
});
test('X import keeps habits and marks', () => {
  const r = parseXChain(JSON.stringify({ app: 'x-chain', version: 1, habits: [{ id: 'h', name: 'Read', schedule: { type: 'daily' }, color: '#FF6589' }], marks: { h: { '2026-12-01': 'done', bad: 'done' } } }), { now: NOW });
  eq(r.habits[0].id, 'x-h');
  eq(r.habits[0].marks, { '2026-12-01': 'done' });
  eq(r.habits[0].color, '#ff6589');
  throws(() => parseXChain('{"app":"other"}'), 'wrong app');
});

// ---------- sessions ----------
test('msByDay splits at the 04:00 day boundary', () => {
  const m = SE.msByDay([sess('a', 'k', at(12, 10, 23), 6 * 60)], 4); // 23:00 → 05:00
  eq(m.get('2026-12-10'), 5 * HOUR);
  eq(m.get('2026-12-11'), 1 * HOUR);
});
test('timer pause/resume/stop', () => {
  let a = SE.startTimer('k', null, at(12, 12, 10));
  a = SE.pauseTimer(a, at(12, 12, 10, 30));
  a = SE.resumeTimer(a, at(12, 12, 11));
  eq(SE.timerElapsed(a, at(12, 12, 11, 15)), 45 * 60000);
  const s = SE.stopTimer(a, at(12, 12, 11, 15), 'id1');
  eq(s.segments.length, 2);
  eq(SE.stopTimer(SE.startTimer('k', null, NOW), NOW + 30000, 'x'), null, 'under a minute');
});
test('manual session', () => {
  const s = SE.manualSession({ id: 'm', courseKey: 'k', day: '2026-12-11', startMin: 14 * 60, minutes: 90, now: NOW });
  eq(s.segments[0].end - s.segments[0].start, 90 * 60000);
  eq(SE.manualSession({ id: 'm', courseKey: 'k', day: '2026-12-11', startMin: 0, minutes: 0, now: NOW }), null);
});

// ---------- deadlines ----------
test('cleanDeadline validates and fills defaults', () => {
  throws(() => cleanDeadline({ courseKey: 'k' }, { id: 'd', now: NOW }), 'no date');
  const d = cleanDeadline({ courseKey: 'k', kind: 'midterm', dueDate: '2026-12-20', dueTime: '09:30', estHours: '6,5', weight: '30' }, { id: 'd', now: NOW });
  eq([d.title, d.estHours, d.weight, d.status], ['Midterm', 6.5, 30, 'todo']);
  eq(new Date(dueTs(d)).getHours(), 9);
});
test('loggedMs counts linked sessions only', () => {
  const ss = [sess('a', 'k', NOW - HOUR * 5, 60, { deadlineId: 'd' }), sess('b', 'k', NOW - HOUR * 3, 60)];
  eq(loggedMs({ id: 'd' }, ss), HOUR);
});

// ---------- habits ----------
test('auto rule ticks study days and untick after delete', () => {
  const h = cleanHabit({ name: 'Study', schedule: { type: 'daily' }, autoRule: { minMinutes: 25 } }, { id: 'h', now: NOW, todayKey: '2026-12-10' });
  const ss = [sess('a', 'k', at(12, 10, 10), 30), sess('b', 'k', at(12, 11, 10), 20)];
  eq([...autoDays(h, ss, 4)], ['2026-12-10']);
  const marks = effectiveMarks({ ...h, marks: { '2026-12-11': 'done', '2026-12-12': 'freeze' } }, ss, 4);
  eq(marks, { '2026-12-12': 'freeze', '2026-12-10': 'done' }, 'manual done ignored, freeze kept');
  eq(Object.keys(effectiveMarks(h, ss.slice(1), 4)).length, 0, 'deleted session removes tick');
  eq(compute(h, marks, '2026-12-10').current, 1);
  eq(compute(h, marks, '2026-12-12').current, 0, 'unmarked 11th breaks the chain');
});
test('earned freezes fill a missed day by themselves', () => {
  const h = { since: '2026-12-01', schedule: { type: 'daily' } };
  const days = (from, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-12-${String(from + i).padStart(2, '0')}`, 'done']));
  const short = { ...days(1, 6), ...days(8, 2) }; // 6 in a row, miss the 7th
  eq(compute(h, short, '2026-12-09').current, 2, 'no freeze before 7 in a row');
  const long = { ...days(1, 7), ...days(9, 2) }; // 7 in a row earns one, the 8th is missed
  const r = compute(h, long, '2026-12-10');
  eq([r.current, r.freezes, [...r.autoFrozen], r.totalFrozen], [9, 0, ['2026-12-08'], 1]);
  const two = { ...days(1, 7), ...days(10, 1) }; // two missed days, one freeze
  eq(compute(h, two, '2026-12-10').current, 1, 'second miss breaks');
  eq(compute(h, days(1, 15), '2026-12-15').freezes, 2, 'capped at two');
  eq(compute(h, days(1, 7), '2026-12-08').freezes, 1, 'today never spends one');
});
test('earned freezes cover a short week', () => {
  const h = { since: '2026-11-02', schedule: { type: 'weekly', times: 3 } };
  const m = { '2026-11-02': 'done', '2026-11-03': 'done', '2026-11-04': 'done', '2026-11-09': 'done', '2026-11-10': 'done', '2026-11-11': 'done',
    '2026-11-12': 'done', '2026-11-16': 'done', '2026-11-17': 'done', '2026-11-23': 'done' };
  const r = compute(h, m, '2026-11-24'); // 7th X earns one; week of 16th is one short
  eq([r.current, r.freezes, r.totalFrozen], [10, 0, 1]);
});
test('auto rule for one course', () => {
  const h = { autoRule: { minMinutes: 10, courseKey: 'A' }, marks: {} };
  eq([...autoDays(h, [sess('a', 'B', at(12, 10), 60)], 4)], []);
});

// ---------- insights ----------
function state(extra = {}) {
  return { courses: coursesMap(), sessions: [], deadlines: [], habits: [], settings, ...extra };
}
test('fair share flags a neglected course', () => {
  const sessions = [sess('a', 'ECON201@SO1', at(12, 8), 5 * 60), sess('b', 'MATH203@SO1', at(12, 9), 20)];
  const fs = I.fairShare(state({ sessions }), NOW);
  const m = fs.rows.find((r) => r.key === 'MATH203@SO1');
  ok(m.behind, 'MATH203 behind');
  eq(Math.round(m.creditShare * 100), 57);
  ok(I.alerts(state({ sessions }), NOW).some((a) => a.parts.some((p) => p.b === 'MATH 203')));
});
test('fair share stays quiet under 3 hours', () => {
  ok(!I.fairShare(state({ sessions: [sess('a', 'ECON201@SO1', at(12, 8), 60)] }), NOW).rows.some((r) => r.behind));
});
test('estimate multiplier is the median ratio, needs 3', () => {
  const mk = (id, est, mins) => ({ d: { id, status: 'done', estHours: est, doneAt: NOW }, s: sess('s' + id, 'k', NOW - 9 * HOUR, mins, { deadlineId: id }) });
  const items = [mk('1', 2, 180), mk('2', 4, 360), mk('3', 1, 120)];
  eq(I.estimateMultiplier({ deadlines: items.slice(0, 2).map((x) => x.d), sessions: items.map((x) => x.s) }), null);
  const m = I.estimateMultiplier({ deadlines: items.map((x) => x.d), sessions: items.map((x) => x.s) });
  eq(m, { ratio: 1.5, n: 3 });
  eq(I.suggestHours(6, m), 9);
});
test('cramming meter: upcoming exam', () => {
  const exam = { id: 'e', courseKey: 'ECON201@SO1', kind: 'midterm', dueDate: '2026-12-19', dueTime: null, status: 'todo' };
  const sessions = [sess('a', 'ECON201@SO1', at(12, 11), 30)];
  const m = I.cramming(exam, state({ sessions }), NOW);
  eq([m.upcoming, m.daysLeft, m.studiedDays], [true, 7, 1]);
  ok(I.alerts(state({ sessions, deadlines: [exam] }), NOW).some((a) => a.tone === 'warn'));
});
test('cramming meter: past exam share', () => {
  const exam = { id: 'e', courseKey: 'ECON201@SO1', kind: 'final', dueDate: '2026-12-10', dueTime: '10:00', status: 'todo' };
  const sessions = [sess('a', 'ECON201@SO1', at(12, 1), 60), sess('b', 'ECON201@SO1', at(12, 9), 180)];
  eq(Math.round(I.cramming(exam, state({ sessions }), NOW).lateShare * 100), 75);
});
test('calibration from past expected vs actual', () => {
  const cal = I.calibration(state());
  eq(cal.n, 3); // ECON101 A/A (0), MATH101 A-→B (2), HUMS131 A→B+ (2)
  eq(cal.mean, 1.3);
  eq(I.correctedExpected('B+', cal), 'B');
  eq(shiftGrade('A+', -3), 'A+');
});
test('crunch compares deadline hours with usual weeks', () => {
  const dl = cleanDeadline({ courseKey: 'ECON201@SO1', dueDate: '2026-12-15', estHours: 10 }, { id: 'd', now: NOW });
  const sessions = [sess('a', 'ECON201@SO1', at(11, 24), 4 * 60), sess('b', 'ECON201@SO1', at(12, 1), 4 * 60)];
  const c = I.crunch(state({ deadlines: [dl], sessions }), NOW);
  eq([c.needMs / HOUR, c.usualMs / HOUR, c.heavy], [10, 4, true]);
});
test('dayKey sanity at 03:59', () => eq(dayKey(at(12, 12, 3, 59), 4), '2026-12-11'));

// ---------- plan (Course Planner maths) ----------
const pc = (code, term, grade = '', extra = {}) => ({ key: `${code}@${term}`, code, term, credits: 3, grade, expected: '', transfer: false, includeInGpa: true, retakeOf: '', ...extra });
const PS = { currentTerm: 'SO1', fifthYear: false };
test('plan: cumulative GPA with A+ = 4.0 and per-term GPA', () => {
  const an = P.analyze([pc('A', 'FR1', 'A+'), pc('B', 'FR1', 'B'), pc('C', 'FR2', 'C', { credits: 4 })], PS);
  eq(+an.per.FR1.gpa.toFixed(2), 3.5);
  eq(+an.cum.toFixed(3), +((4 * 3 + 3 * 3 + 2 * 4) / 10).toFixed(3));
  eq([an.earned, an.planned], [10, 10]);
});
test('plan: retake replaces the old attempt, F earns nothing', () => {
  const an = P.analyze([pc('M', 'FR1', 'F'), pc('M', 'FR2', 'B', { retakeOf: 'M@FR1' })], PS);
  eq(an.cum, 3);
  eq(an.replaced.has('M@FR1'), true);
  eq([an.earned, an.planned], [3, 3]);
});
test('plan: transfer earns credit, not GPA; P passes; excluded course', () => {
  const an = P.analyze([pc('T', 'FR1', '', { transfer: true }), pc('P', 'FR1', 'P'), pc('X', 'FR1', 'A', { includeInGpa: false }), pc('G', 'FR1', 'B')], PS);
  eq([an.cum, an.cc, an.earned, an.transferCr], [3, 3, 12, 3]);
});
test('plan: projection uses expected grades of the current and later terms, not past ones', () => {
  const cs = [pc('A', 'FR1', 'B'), pc('P', 'FR2', '', { expected: 'A' }), pc('N', 'SO1', '', { expected: 'A' }), pc('L', 'SO2', '', { expected: 'F' })];
  eq(P.analyze(cs, PS).cum, 3);
  eq(+P.analyze(cs, PS, 'projected').cum.toFixed(4), +(7 / 3).toFixed(4));
  eq(P.analyze(cs, PS, 'projected').per.SO2.gpa, 0, 'a later term gets its own projected GPA');
  eq(P.whatIf(cs, PS, 'L@SO2', 'expected', 'A'), 11 / 3, 'what-if works for a later term');
});
test('plan: target need, secured and unreachable', () => {
  const cs = [pc('A', 'FR1', 'B'), pc('N', 'SO1'), pc('L', 'SO2')];
  const an = P.analyze(cs, PS);
  eq(P.remainingCredits(cs, an, true), 3);
  eq(P.remainingCredits(cs, an, false), 6);
  const line = P.targetLine(3.5, an, 6);
  eq([line.state, +line.need.toFixed(2), line.letter], ['need', 3.75, 'A']);
  eq(P.targetLine(4, an, 3).state, 'unreachable');
  eq(P.targetLine(1, an, 3).state, 'secured');
  eq(P.letterFor(3.1), 'B+');
});
test('plan: what-if CGPA for one course', () => {
  const cs = [pc('A', 'FR1', 'B'), pc('N', 'SO1')];
  eq(P.whatIf(cs, PS, 'N@SO1', 'grade', 'A'), 3.5);
  eq(P.whatIf(cs, PS, 'N@SO1', 'expected', 'C'), 2.5);
  eq(P.analyze(cs, PS).cum, 3, 'original untouched');
});
test('plan: honours and visible terms', () => {
  eq([P.honorOf(3.6), P.honorOf(3.2), P.honorOf(2.9)], ['High honor', 'Honor', null]);
  eq(P.visibleTerms({ fifthYear: false }).includes('FY1'), false);
  eq(P.yearOf('SUM-1'), 'FR');
});
test('CSV: pools, retakes, transfers and notes', () => {
  const csv = 'type,where,code,credits,grade,expected,instructor,transfer,transfer_for,transfer_from,retake_of,include_in_gpa,comments,id\n'
    + 'setting,gradCredits,124,,,,,,,,,,,\nsetting,fifthYear,true,,,,,,,,,,,\n'
    + 'course,FR1,MATH101,3,F,,,,,,,yes,,a\n'
    + 'course,FR2,MATH 101,3,B,,,,,,MATH 101@FR1,yes,"[2026-11-29T10:00] hard || retook",b\n'
    + 'course,FR2,TRF,3,,,,yes,ECON101,Bilkent,,yes,,c\n'
    + 'pool,pool:Minor,,,,,,,,,,,,p\ncourse,pool:Minor,MATH 205,3,,,,,,,,yes,,d\n';
  const r = parseCoursesCsv(csv);
  eq([r.settings.gradCredits, r.settings.fifthYear], [124, true]);
  const re = r.courses.find((c) => c.term === 'FR2' && c.code === 'MATH101');
  eq([re.retakeOf, re.notes], ['MATH101@FR1', 'hard\nretook']);
  eq(r.courses.find((c) => c.code === 'TRF').transferFrom, 'Bilkent');
  eq(r.pools, [{ title: 'Minor', courses: [{ code: 'MATH 205', credits: 3 }] }]);
});

test('plan: new course validates code, duplicates and the 9-course limit', () => {
  const st = { courses: new Map([['A@SO1', pc('A', 'SO1')]]) };
  eq(newCourse(st, 'econ 301', 'SO2').key, 'ECON301@SO2');
  throws(() => newCourse(st, 'A', 'SO1'), 'duplicate');
  throws(() => newCourse(st, '', 'SO1'), 'empty');
  const full = { courses: new Map(Array.from({ length: 9 }, (_, i) => [`C${i}@SO2`, pc(`C${i}`, 'SO2')])) };
  throws(() => newCourse(full, 'X', 'SO2'), 'limit');
});
test('plan: moving a course re-points sessions, deadlines, chains, retakes and links', () => {
  const st = {
    courses: new Map([['M@FR1', pc('M', 'FR1', 'F')], ['M@SO1', pc('M', 'SO1', '', { retakeOf: 'M@FR1' })]]),
    ownSessions: new Map([['s', { id: 's', courseKey: 'M@SO1' }]]),
    deadlines: new Map([['d', { id: 'd', courseKey: 'M@SO1' }]]),
    habits: new Map([['h', { id: 'h', autoRule: { minMinutes: 5, courseKey: 'M@SO1' } }]]),
    settings: { dzLinks: { x: 'M@SO1' }, active: { courseKey: 'M@SO1' } },
  };
  const m = planMove(st, 'M@SO1', 'SO2');
  eq([m.course.key, m.course.term, m.removeKey], ['M@SO2', 'SO2', 'M@SO1']);
  eq([m.sessions[0].courseKey, m.deadlines[0].courseKey, m.habits[0].autoRule.courseKey], ['M@SO2', 'M@SO2', 'M@SO2']);
  eq([m.settings.dzLinks.x, m.settings.active.courseKey], ['M@SO2', 'M@SO2']);
  eq(m.course.retakeOf, 'M@FR1', 'own retake link kept');
  const back = planMove({ ...st, courses: new Map([['M@FR1', pc('M', 'FR1')], ['M@SO1', pc('M', 'SO1')]]) }, 'M@FR1', 'FR2');
  eq(back.courses.length, 0);
  throws(() => planMove(st, 'M@SO1', 'FR1'), 'target has the same code');
});

// ---------- all done today (1.2) ----------
{
  const T = '2026-12-12';
  const hab = (id, marks = {}, schedule = { type: 'daily' }) => ({ ...cleanHabit({ name: id, schedule }, { id, now: at(12, 1), todayKey: '2026-12-01' }), marks });
  const dl = (id, dueDate, status = 'todo') => ({ id, courseKey: 'C', title: id, kind: 'assignment', dueDate, status });
  const study = (mins) => [sess('s1', 'C', at(12, 12, 9), mins)];
  const base = { settings: { dayStartHour: 4, dailyGoalMin: 180, active: null }, habits: [hab('a', { [T]: 'done' })], deadlines: [dl('d1', '2026-12-15')], sessions: study(180) };
  test('all done: chains ticked, nothing due today, goal met', () => {
    const r = dayStatus(base, NOW);
    eq([r.today, r.chains, r.deadlines, r.goal, r.all], [T, true, true, true, true]);
  });
  test('all done needs every part', () => {
    eq(dayStatus({ ...base, habits: [...base.habits, hab('b')] }, NOW).all, false, 'unticked chain');
    eq(dayStatus({ ...base, deadlines: [dl('d2', T)] }, NOW).all, false, 'open deadline due today');
    eq(dayStatus({ ...base, deadlines: [dl('d2', T, 'done'), dl('d3', '2026-12-10')] }, NOW).all, true, 'done today / overdue from before do not block');
    eq(dayStatus({ ...base, sessions: study(179) }, NOW).goal, false, 'one minute short');
    eq(dayStatus({ ...base, sessions: study(60), settings: { ...base.settings, dailyGoalMin: 60 } }, NOW).all, true, 'custom goal');
  });
  test('all done counts the running timer and rest days', () => {
    const active = SE.startTimer('C', null, NOW - 60 * 60000);
    eq(dayStatus({ ...base, sessions: study(120), settings: { ...base.settings, active } }, NOW).goal, true);
    const weekdaysOnly = hab('w', {}, { type: 'weekdays', days: [1, 2, 3, 4, 5] }); // the 12th is a Saturday
    ok(habitSettled(weekdaysOnly, [], T, 4), 'rest day counts as settled');
    eq(dayStatus({ ...base, habits: [weekdaysOnly] }, NOW).chains, true);
  });
  test('party plays once per day', () => {
    eq(shouldCelebrate(true, null, T), true);
    eq(shouldCelebrate(true, T, T), false, 'already celebrated today');
    eq(shouldCelebrate(true, '2026-12-11', T), true, 'yesterday’s flag does not count');
    eq(shouldCelebrate(false, null, T), false);
  });
}

test('rain scene sky follows the clock', () => {
  const noon = skyAt(new Date(2026, 11, 12, 12, 0));
  eq([noon.day, noon.night, !!noon.moon], [true, 0, false]);
  eq([Math.round(noon.sun.y), Math.round(noon.sun.x)], [SKY.peak, Math.round((SKY.x0 + SKY.x1) / 2)]);
  const late = skyAt(new Date(2026, 11, 12, 22, 40));
  eq([late.day, late.night, !!late.sun], [false, 1, false]);
  ok(skyAt(new Date(2026, 11, 12, 18, 0)).dusk === 1, 'sunset is full dusk');
});

test('rain loops seamlessly: the upper copy is the same drops one tile up', () => {
  const sc = createRainScene();
  for (const cls of ['rain-a', 'rain-b']) {
    const pts = sc.root.querySelector(`.${cls} path`).getAttribute('d').match(/M[-\d.]+ [-\d.]+/g).map((m) => m.slice(1).split(' ').map(Number));
    const n = pts.length / 2;
    ok(n > 20, 'enough drops');
    for (let i = 0; i < n; i++) {
      const [a, b] = [pts[i], pts[i + n]];
      ok(Math.abs(b[0] - a[0] - 73) < 0.11 && Math.abs(a[1] - b[1] - 200) < 0.11, `${cls} drop ${i} matches its copy`);
    }
  }
});

// ---------- plan board (1.4) ----------
test('termList: explicit order first, then code', () => {
  const m = new Map([['B@SO1', { key: 'B@SO1', code: 'B', term: 'SO1' }], ['A@SO1', { key: 'A@SO1', code: 'A', term: 'SO1' }],
    ['C@SO1', { key: 'C@SO1', code: 'C', term: 'SO1', order: 0 }], ['X@FR1', { key: 'X@FR1', code: 'X', term: 'FR1' }]]);
  eq(termList(m, 'SO1').map((c) => c.key), ['C@SO1', 'A@SO1', 'B@SO1']);
});
test('placeAt: insert, reorder, renumber only what changed', () => {
  const list = [{ key: 'a', order: 0 }, { key: 'b', order: 1 }, { key: 'c', order: 2 }];
  const r = placeAt(list, list[2], 0, 5);
  eq(r.list.map((c) => [c.key, c.order]), [['c', 0], ['a', 1], ['b', 2]]);
  eq(r.changed.map((c) => c.key).sort(), ['a', 'b', 'c']);
  const n = placeAt(list, { key: 'n' }, 99, 5);
  eq(n.list.map((c) => c.key), ['a', 'b', 'c', 'n']);
  eq(n.changed.map((c) => c.key), ['n'], 'only the new one changes');
});
test('undo of a move restores the old course, removes the new key, restores links', () => {
  const st = {
    courses: new Map([['M@SO1', { key: 'M@SO1', code: 'M', term: 'SO1', credits: 3 }]]),
    ownSessions: new Map([['s', { id: 's', courseKey: 'M@SO1' }]]), deadlines: new Map(), habits: new Map(),
    settings: { dzLinks: { x: 'M@SO1' } },
  };
  const m = planMove(st, 'M@SO1', 'SO2');
  const u = undoPlan(st, moveIds(m));
  eq(u.put.courses.map((c) => c.key), ['M@SO1']);
  eq(u.remove.courses, ['M@SO2']);
  eq(u.put.sessions[0].courseKey, 'M@SO1');
  eq(u.settings.dzLinks, { x: 'M@SO1' });
});

test('equivalent classes: parsed codes, CSV import, and re-import fills them', () => {
  eq(equivCodes({ equivalents: 'MFIN 202, fin-301 / ECON 2xx' }), ['MFIN202', 'FIN301', 'ECON2XX']);
  eq(equivCodes({}), []);
  const csv = 'type,where,code,credits,grade,expected,instructor,transfer,transfer_for,transfer_from,retake_of,include_in_gpa,comments,id,equivalents\ncourse,SO2,BUMA1,3,,A,,no,,,,yes,,x1,MFIN 202\n';
  const parsed = parseCoursesCsv(csv);
  eq(parsed.courses[0].equivalents, 'MFIN 202');
  const old = new Map([['BUMA1@SO2', { key: 'BUMA1@SO2', code: 'BUMA1', term: 'SO2', credits: 3, equivalents: '', color: '#fff' }]]);
  const r = mergeCourses(old, parsed.courses, 1, { mode: 'fill' });
  eq(r.writes[0].equivalents, 'MFIN 202');
});

test('pool entries: alternatives, labels, ticks, lines', () => {
  eq(poolOptions('ECON 312/314'), ['ECON312', 'ECON314']);
  eq(poolOptions('MGIS 301/410 OR QMBU420'), ['MGIS301', 'MGIS410', 'QMBU420']);
  eq(poolOptions('MFIN-ECON 403'), ['MFIN-ECON403']);
  eq([poolLabel('MFIN202'), poolLabel('ECON 312/314')], ['MFIN 202', 'ECON 312/314']);
  eq([poolTaken('ECON 312/314', new Set(['ECON314'])), poolTaken('ECON 312/314', new Set(['ECON311']))], [true, false]);
  eq(parsePoolLine(poolLine({ code: 'MATH 205', name: 'Algebra | I' })), { code: 'MATH 205', name: 'Algebra | I' });
});
test('course names: CSV round trip, and a file without names keeps them', () => {
  const c = { ...newCourse({ courses: new Map() }, 'ECON 499', 'SR1', { name: 'Capstone, Econ' }) };
  const pools = new Map([['p', { id: 'p', title: 'Minor', courses: [{ code: 'MATH 205', credits: 3, name: 'Algebra' }] }]]);
  const back = parseCoursesCsv(coursesCsv({ courses: new Map([[c.key, c]]), pools, settings: { currentTerm: 'SO1' } }, NOW));
  eq([back.courses[0].name, back.pools[0].courses[0].name], ['Capstone, Econ', 'Algebra']);
  eq(mergeCourses(new Map([[c.key, c]]), [{ ...back.courses[0], name: '' }], 1).writes, []);
  const old = new Map([['pool-minor', { id: 'pool-minor', title: 'Minor', courses: [{ code: 'MATH205', credits: 3, name: 'Algebra' }] }]]);
  eq(poolDocs([{ title: 'Minor', courses: [{ code: 'MATH 205', credits: 3 }] }], old, 1)[0].courses[0].name, 'Algebra');
});
test('renaming a course re-points everything, even in a full term', () => {
  const courses = new Map(Array.from({ length: P.MAX_PER_TERM }, (_, i) => [`C${i}@SO1`, { key: `C${i}@SO1`, code: `C${i}`, term: 'SO1', credits: 3 }]));
  const st = { courses, ownSessions: new Map([['s', { id: 's', courseKey: 'C0@SO1' }]]), deadlines: new Map(), habits: new Map(), settings: {} };
  const m = planMove(st, 'C0@SO1', 'SO1', 1, 'econ 312');
  eq([m.course.key, m.course.code, m.removeKey, m.sessions[0].courseKey], ['ECON312@SO1', 'ECON312', 'C0@SO1', 'ECON312@SO1']);
  eq(planMove(st, 'C0@SO1', 'SO1', 1, 'C0'), null);
  throws(() => planMove(st, 'C0@SO1', 'SO1', 1, 'C1'), 'duplicate');
});

test('replace future terms: adds, moves with links, deletes; past and current stay', () => {
  const mk = (code, term, x = {}) => [`${code}@${term}`, { key: `${code}@${term}`, code, term, credits: 3, grade: '', ...x }];
  const st = { courses: new Map([mk('A1', 'FR1', { grade: 'A' }), mk('M1', 'SO1'), mk('OLD', 'SO2'), mk('MOV', 'JR1', { notes: 'keep', instructor: 'X' }), mk('SAME', 'JR2')]),
    ownSessions: new Map([['s', { id: 's', courseKey: 'MOV@JR1' }]]), habits: new Map(),
    deadlines: new Map([['d1', { id: 'd1', courseKey: 'OLD@SO2' }], ['d2', { id: 'd2', courseKey: 'MOV@JR1' }]]), settings: { currentTerm: 'SO1' } };
  const f = (code, term) => ({ code, term, credits: 3 });
  const r = planReplace(st, [f('ZZ', 'SO1'), f('NEW', 'SO2'), f('MOV', 'SR1'), f('SAME', 'JR2')], 5);
  eq([r.added.map((c) => c.code), r.moved.map((m) => m.term), r.removed.map((c) => c.code)], [['NEW'], ['SR1'], ['OLD']]);
  eq(r.put.courses.map((c) => c.key).sort(), ['MOV@SR1', 'NEW@SO2', 'SAME@JR2']);
  eq(r.remove.courses.sort(), ['MOV@JR1', 'OLD@SO2']);
  const mov = r.put.courses.find((c) => c.code === 'MOV');
  eq([mov.notes, mov.instructor], ['keep', 'X']);
  eq([r.put.sessions[0].courseKey, r.put.deadlines[0].courseKey, r.remove.deadlines], ['MOV@SR1', 'MOV@SR1', ['d1']]);
  eq(st.courses.size, 5, 'the state itself is untouched');
  throws(() => planReplace(st, [f('ZZ', 'SO1')]), 'nothing for the future');
});

test('study shares: whole percentages that add up to 100', () => {
  const m = new Map([['a', 1], ['b', 1], ['c', 1]]);
  const r = SE.shares(m, ['a', 'b', 'c', 'z']);
  eq(r.map((x) => x.pct).reduce((a, b) => a + b, 0), 100);
  eq(r[3], { key: 'z', ms: 0, pct: 0 }, 'a course with no time stays at 0%');
  eq(SE.shares(new Map([['a', 3], ['b', 1]]), ['a', 'b']).map((x) => x.pct), [75, 25]);
  eq(SE.shares(new Map(), ['a']).map((x) => x.pct), [0]);
});
test('study periods: today, week, month, term ranges', () => {
  const t = '2026-12-15'; // a Tuesday
  eq(SE.periodRange('today', t, 4), SE.dayRange(t, t, 4));
  eq(SE.periodRange('week', t, 4), SE.dayRange('2026-12-14', '2026-12-20', 4));
  eq(SE.periodRange('month', t, 4), SE.dayRange('2026-12-01', '2026-12-31', 4));
  eq(SE.periodRange('month', '2027-02-10', 4), SE.dayRange('2027-02-01', '2027-02-28', 4));
  eq(SE.periodRange('term', t, 4, { start: '2026-09-01', end: '2027-01-31' }), SE.dayRange('2026-09-01', '2027-01-31', 4));
});

export { results };
