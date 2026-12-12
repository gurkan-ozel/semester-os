// Logic tests. Open tests/unit.html via a local server:
// python3 -m http.server 8790 → http://localhost:8790/tests/unit.html
import * as T from '../js/terms.js';
import { parseCSV, parseCoursesCsv } from '../js/import/csv.js';
import { parseDersZamani, resolveDersZamani, parseXChain, matchCourse } from '../js/import/backups.js';
import { mergeCourses, termCourses, courseLabel, shiftGrade } from '../js/model/courses.js';
import * as SE from '../js/model/sessions.js';
import { cleanDeadline, dueTs, loggedMs } from '../js/model/deadlines.js';
import { cleanHabit, effectiveMarks, autoDays } from '../js/model/habits.js';
import { compute } from '../js/streak.js';
import * as I from '../js/insights.js';
import { dayKey } from '../js/date.js';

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

export { results };
