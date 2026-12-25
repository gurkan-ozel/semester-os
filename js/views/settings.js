// Settings: account, term, day start, imports (read-only on the old apps) and backup.

import { h, ico, sheet, field, select, toast, pickFile, download, closeSheet } from '../ui.js';
import { parseCoursesCsv, ImportError } from '../import/csv.js';
import { parseDersZamani, resolveDersZamani, parseXChain } from '../import/backups.js';
import { mergeCourses, courseLabel, poolDocs } from '../model/courses.js';
import { TERM_IDS, termName, termRange, displayCode } from '../terms.js';
import { formatShort } from '../date.js';
import { exportAll } from '../store.js';
import { planReplace, undoPlan, applyUndo, PlanError } from '../model/plan-actions.js';
import { coursesCsv } from '../export-csv.js';
import { formatDuration } from '../time.js';
import { sessionMs, fillReview } from '../model/sessions.js';
import * as SFX from '../sfx.js';

export function openSettings(ctx) {
  const st = ctx.store.state;
  const s = st.settings;
  sheet('Settings', () => {
    const r = termRange(s.currentTerm, s.currentTerm, Date.now());
    const term = select(TERM_IDS.map((id) => ({ value: id, label: `${id} · ${termName(id)}` })), s.currentTerm, {
      onchange: (e) => ctx.store.patchSettings({ currentTerm: e.target.value }).then(() => openSettings(ctx)),
    });
    const dayStart = select([0, 1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: n === 0 ? 'Midnight' : `${String(n).padStart(2, '0')}:00` })), String(s.dayStartHour), {
      onchange: (e) => ctx.store.patchSettings({ dayStartHour: Number(e.target.value) }),
    });
    const imp = s.imports || {};
    const when = (k) => (imp[k] ? ` · last ${new Date(imp[k]).toLocaleDateString()}` : '');
    return [
      h('div', { class: 'card' },
        h('div', { class: 'row-between' }, h('b', {}, 'Account'),
          h('span', { class: `mode-pill${ctx.mode === 'firebase' ? ' cloud' : ''}` }, ctx.mode === 'firebase' ? 'Synced' : 'This device only')),
        ctx.user ? h('p', { class: 'small muted' }, `Signed in as ${ctx.user.email || 'you'} (your Ders Zamanı account). Everything syncs to your other devices.`)
          : h('p', { class: 'small muted' }, 'Firebase is not set up, so data stays in this browser.'),
        ctx.user ? h('button', { class: 'ghost-btn', type: 'button', onclick: () => ctx.signOut() }, 'Sign out') : null),
      ctx.mode === 'firebase' ? dersZamaniCard(ctx) : null,

      field('Current term', term, h('span', { class: 'hint' }, r ? `${formatShort(r.start)} – ${formatShort(r.end)} ${r.end.slice(0, 4)}` : '')),
      field('A day ends at', dayStart, h('span', { class: 'hint' }, 'Late-night study before this time counts for the day before.')),
      soundsCard(),

      h('div', { class: 'section-title' }, 'Bring in your data'),
      h('p', { class: 'small muted' }, 'Reads the files only. Course Planner, Ders Zamanı and X stay exactly as they are.'),
      h('button', { class: 'primary-btn', type: 'button', onclick: () => importCourses(ctx) }, `Import courses.csv${when('courses')}`),
      ctx.mode === 'firebase' ? null : h('button', { class: 'ghost-btn', type: 'button', onclick: () => importDersZamani(ctx) }, `Import Ders Zamanı backup${when('dersZamani')}`),
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => importX(ctx) }, `Import X backup${when('x')}`),
      h('p', { class: 'hint' }, 'Re-importing asks whether your Planner changes or the file wins. It never deletes anything.'),

      h('div', { class: 'section-title' }, 'Take your plan to Course Planner'),
      h('button', { class: 'secondary-btn', type: 'button', onclick: () => {
        const { courses, pools, settings } = ctx.store.state;
        if (!courses.size) { toast('No courses to export yet.'); return; }
        download('courses.csv', coursesCsv({ courses, pools, settings }));
        toast(`courses.csv saved with ${courses.size} course${courses.size === 1 ? '' : 's'}.`);
      } }, 'Export courses.csv'),
      h('p', { class: 'hint' }, 'Has your terms, grades, notes and pools. In Course Planner, open Data and choose Load CSV: the file replaces the whole plan there. Comments on a term exist only in Course Planner, so they are not in the file.'),

      h('div', { class: 'section-title' }, 'Backup'),
      h('button', { class: 'secondary-btn', type: 'button', onclick: () => {
        download(`semester-os-backup-${new Date().toISOString().slice(0, 10)}.json`, exportAll(ctx.store.state));
        ctx.store.patchSettings({ lastBackupAt: Date.now() });
      } }, 'Download a JSON backup'),
      h('p', { class: 'about small muted' }, `Semester OS ${ctx.version} · `, ctx.mode === 'firebase' ? 'data in your private Firebase project' : 'data in this browser'),
    ];
  });
}

/** Sound effects: on/off and volume, saved on this device only. */
function soundsCard() {
  const on = h('input', { type: 'checkbox', checked: SFX.isOn() });
  const vol = h('input', { type: 'range', min: '0.05', max: '1', step: '0.05', value: String(SFX.volume()), 'aria-label': 'Sound volume', disabled: !SFX.isOn() });
  on.addEventListener('change', () => { SFX.setOn(on.checked); vol.disabled = !on.checked; if (on.checked) SFX.play('coin'); });
  vol.addEventListener('change', () => { SFX.setVolume(vol.value); SFX.play('tick'); });
  return h('div', { class: 'card sounds-card' },
    h('label', { class: 'form-field inline' }, on, 'Sounds'),
    h('label', { class: 'f-vol' }, ico('speakerOff', { size: 20 }), vol, ico('speaker', { size: 20 })),
    h('p', { class: 'hint' }, 'Little clicks, chimes and a fanfare when you finish things. On iPhone they follow the silent switch; the haptics still work.'));
}

/** Live link to Ders Zamanı: how many sessions arrive, and pickers for courses it can't match. */
function dersZamaniCard(ctx) {
  const st = ctx.store.state;
  const dz = st.dersZamani;
  const options = [...st.courses.values()].sort((a, b) => a.key.localeCompare(b.key))
    .map((c) => ({ value: c.key, label: `${courseLabel(c)} · ${c.term}` }));
  const total = dz.ready.reduce((a, s) => a + sessionMs(s), 0);
  const setLink = async (id, value) => {
    const links = { ...(st.settings.dzLinks || {}) };
    if (value) links[id] = value; else delete links[id];
    await ctx.store.patchSettings({ dzLinks: links });
    setTimeout(() => openSettings(ctx), 60); // let the local write echo back first
  };
  return h('div', { class: 'card' },
    h('div', { class: 'row-between' }, h('b', {}, 'Ders Zamanı'), h('span', { class: `mode-pill${dz.ok ? ' cloud' : ''}` }, dz.ok ? 'Live' : 'No data')),
    dz.ok
      ? h('p', { class: 'small muted' }, `${dz.ready.length} study sessions (${formatDuration(total)}) come in live. Semester OS only reads them; Ders Zamanı stays as it is.`)
      : h('p', { class: 'small muted' }, 'No Ders Zamanı data found for this account yet.'),
    dz.unmatched.length ? h('div', {},
      h('p', { class: 'small' }, h('b', {}, 'Which course is this? '), 'These Ders Zamanı courses didn’t match one from courses.csv.'),
      h('div', { class: 'link-list' }, dz.unmatched.map((u) => h('label', {}, `${u.name} · ${u.count} session${u.count === 1 ? '' : 's'}`,
        select([{ value: '', label: 'Choose…' }, { value: 'skip', label: 'Ignore these sessions' }, ...options], '', {
          onchange: (e) => setLink(u.dzId, e.target.value),
        }))))) : null,
    Object.keys(st.settings.dzLinks || {}).length ? h('button', { class: 'link-btn', type: 'button', onclick: async () => { await ctx.store.patchSettings({ dzLinks: {} }); setTimeout(() => openSettings(ctx), 60); } }, 'Reset course links') : null);
}

function showError(e) {
  toast(e instanceof ImportError ? e.message : 'That file could not be read.');
  if (!(e instanceof ImportError)) console.error(e);
}

/** Import mode "Replace future terms": shows what changes, then does it in one go, with Undo. */
function futureImport(ctx, parsed, close) {
  const st = ctx.store.state;
  let r;
  try { r = planReplace(st, parsed.courses); } catch (e) { if (e instanceof PlanError) return [h('p', { class: 'hint' }, e.message)]; throw e; }
  const pools = poolDocs(parsed.pools, st.pools, Date.now(), { mode: 'fill' });
  const where = (code, term) => `${displayCode(code)} (${term})`;
  const line = (label, list) => (list.length ? h('li', {}, h('b', {}, `${label} ${list.length}: `), list.join(', ')) : null);
  const deadlines = r.remove.deadlines.length;
  return [
    h('p', { class: 'hint' }, `Every term after ${termName(st.settings.currentTerm)} becomes what the file says. Past terms, this term, grades and your pools stay as they are.`),
    h('ul', { class: 'summary-list' },
      line('Adds', r.added.map((c) => where(c.code, c.term))),
      line('Moves', r.moved.map((m) => `${where(m.course.code, m.course.term)} → ${m.term}`)),
      line('Deletes', r.removed.map((c) => where(c.code, c.term))),
      deadlines ? h('li', {}, `${deadlines} deadline${deadlines === 1 ? '' : 's'} of the deleted courses go too`) : null,
      line('New pools', pools.map((p) => p.title)),
      parsed.warnings.map((w) => h('li', {}, w))),
    h('div', { class: 'actions' },
      h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
        // worked out again from the latest data, in case another device changed something meanwhile
        let now;
        try { now = planReplace(ctx.store.state, parsed.courses); } catch (e) { if (e instanceof PlanError) { toast(e.message); return; } throw e; }
        const u = undoPlan(ctx.store.state, now.ids);
        close();
        await applyUndo(ctx.store, now); // same shape: put, remove, settings
        if (pools.length) await ctx.store.putMany('pools', pools);
        toast('Future terms replaced.', { ms: 20000, action: { label: 'Undo', run: async () => {
          await applyUndo(ctx.store, u);
          for (const p of pools) await ctx.store.remove('pools', p.id);
          toast('Undone.');
        } } });
      } }, 'Replace future terms'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
  ];
}

async function importCourses(ctx) {
  const f = await pickFile('.csv,text/csv');
  if (!f) return;
  let parsed;
  try { parsed = parseCoursesCsv(f.text); } catch (e) { showError(e); return; }
  const st = ctx.store.state;
  const termFromCsv = parsed.settings.currentSemId;
  // With a plan already here, the safe default keeps Planner edits and only fills blanks.
  let mode = st.courses.size ? 'fill' : 'csv';
  sheet('Import courses.csv', (close) => {
    const body = h('div', {});
    const modes = () => h('div', { class: 'segmented' },
      [['fill', 'Keep my changes'], ['csv', 'Use the file'], ['future', 'Replace future terms']].map(([id, label]) => h('button', {
        type: 'button', 'aria-pressed': String(mode === id), onclick: () => { mode = id; draw(); } }, label)));
    const draw = () => {
      if (mode === 'future') { body.replaceChildren(modes(), ...futureImport(ctx, parsed, close)); return; }
      const merge = mergeCourses(st.courses, parsed.courses, Date.now(), { mode });
      const pools = poolDocs(parsed.pools, st.pools, Date.now(), { mode });
      body.replaceChildren(...[
        st.courses.size ? modes() : null,
        st.courses.size ? h('p', { class: 'hint' }, mode === 'fill'
          ? 'Adds new courses and fills only empty fields. Grades, credits and pools you changed here stay. (A course you deleted or moved here may come back from the file.)'
          : 'The file wins: credits, grades and flags follow courses.csv and its pools replace yours. Nothing is deleted.') : null,
        h('ul', { class: 'summary-list' },
          h('li', {}, `${parsed.courses.length} courses in the file`),
          h('li', {}, `${merge.added} new · ${merge.updated} updated · ${merge.unchanged} unchanged`),
          termFromCsv ? h('li', {}, `Current term in Course Planner: ${termFromCsv} (${termName(termFromCsv)})`) : null,
          parsed.pools.length ? h('li', {}, `${pools.length} of ${parsed.pools.length} requirement pool${parsed.pools.length === 1 ? '' : 's'} will be written`) : null,
          parsed.warnings.map((w) => h('li', {}, w))),
        h('div', { class: 'actions' },
          h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
            if (merge.writes.length) await ctx.store.putMany('courses', merge.writes);
            if (pools.length) await ctx.store.putMany('pools', pools);
            const ps = parsed.settings;
            const keep = mode === 'fill' && st.courses.size;
            await ctx.store.patchSettings({
              ...(termFromCsv && !keep ? { currentTerm: termFromCsv } : {}),
              ...(ps.target != null && !keep ? { target: ps.target } : {}),
              ...(ps.gradCredits != null && !keep ? { gradCredits: ps.gradCredits } : {}),
              ...(ps.fifthYear != null && !keep ? { fifthYear: ps.fifthYear } : {}),
              imports: { ...(st.settings.imports || {}), courses: Date.now() },
            });
            close();
            toast(`Courses imported: ${merge.added + merge.updated} changed.`);
          } }, 'Import'),
          h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
      ].filter(Boolean));
    };
    draw();
    return [body];
  });
}

async function importDersZamani(ctx) {
  const st = ctx.store.state;
  if (!st.courses.size) { toast('Import courses.csv first, so sessions can find their courses.'); return; }
  const f = await pickFile('.json,application/json');
  if (!f) return;
  let parsed;
  try { parsed = parseDersZamani(f.text, { currentTerm: st.settings.currentTerm, dayStartHour: st.settings.dayStartHour }); } catch (e) { showError(e); return; }
  const links = {};
  const options = [...st.courses.values()].sort((a, b) => a.key.localeCompare(b.key))
    .map((c) => ({ value: c.key, label: `${courseLabel(c)} · ${c.term}` }));
  const show = () => {
    const res = resolveDersZamani(parsed, st.courses, links, Date.now());
    const total = res.ready.reduce((a, s) => a + sessionMs(s), 0);
    sheet('Import Ders Zamanı', (close) => [
      h('ul', { class: 'summary-list' },
        h('li', {}, `${res.ready.length} sessions ready (${formatDuration(total)})`),
        parsed.warnings.map((w) => h('li', {}, w))),
      res.unmatched.length ? h('div', {},
        h('p', { class: 'small' }, h('b', {}, 'Link these courses: '), 'their name or dates didn’t match a course from courses.csv.'),
        h('div', { class: 'link-list' }, res.unmatched.map((u) => h('label', {}, `${u.name} · ${u.count} session${u.count === 1 ? '' : 's'}`,
          select([{ value: '', label: 'Choose…' }, { value: 'skip', label: 'Skip these sessions' }, ...options], links[u.dzId] || '', {
            onchange: (e) => { links[u.dzId] = e.target.value || undefined; show(); },
          }))))) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', disabled: res.unmatched.length > 0 || !res.ready.length, onclick: async () => {
          // importing again must not replace a rating or comment given here
          await ctx.store.putMany('sessions', res.ready.map((s) => {
            const { productivity, note } = ctx.store.state.ownSessions.get(s.id) || {};
            return { ...s, ...fillReview({ productivity, note }, s) };
          }));
          await ctx.store.patchSettings({ imports: { ...(st.settings.imports || {}), dersZamani: Date.now() } });
          close();
          toast(`${res.ready.length} sessions imported.`);
        } }, res.unmatched.length ? `Link ${res.unmatched.length} more to import` : 'Import'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
    ]);
  };
  show();
}

async function importX(ctx) {
  const f = await pickFile('.json,application/json');
  if (!f) return;
  let parsed;
  try { parsed = parseXChain(f.text); } catch (e) { showError(e); return; }
  sheet('Import X', (close) => [
    h('ul', { class: 'summary-list' }, parsed.habits.map((x) => h('li', {}, `${x.name} · ${Object.keys(x.marks).length} marked days`)), parsed.warnings.map((w) => h('li', {}, w))),
    h('p', { class: 'small muted' }, 'Importing again replaces these chains with the backup’s version.'),
    h('div', { class: 'actions' },
      h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
        await ctx.store.putMany('habits', parsed.habits);
        await ctx.store.patchSettings({ imports: { ...(ctx.store.state.settings.imports || {}), x: Date.now() } });
        closeSheet();
        toast(`${parsed.habits.length} chains imported.`);
      } }, 'Import'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
  ]);
}
