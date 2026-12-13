// The "Yağmur" scene in Semester OS: an inline card on the Study tab and a full-screen focus mode.
// The scene is built once and moved between places, so its animation never restarts.
// Windows light up with today's study time against the daily goal (all courses, Ders Zamanı
// included); the bookmark is the running course's colour. Motion runs only while the timer runs
// and the page is visible; rain sound follows the timer when switched on.

import { h, ico, sheet, field, errorBox, toast } from '../ui.js';
import { createRainScene } from '../scene-rain.js';
import * as Rain from '../rain-sound.js';
import * as SFX from '../sfx.js';
import * as SE from '../model/sessions.js';
import { courseLabel, courseShort } from '../model/courses.js';
import { formatClock, formatDuration } from '../time.js';
import { today, sessionsOf, currentCourses, courseColor } from './common.js';

let scene = null;
let overlay = null;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Petting the cat: a real meow every tap; the 5th tap in a row (each within 1.5 s of the last)
// gets the full purr instead, and the count starts over.
let petStreak = 0;
let lastPet = 0;
function onPet() {
  const now = performance.now();
  petStreak = now - lastPet < 1500 ? petStreak + 1 : 1;
  lastPet = now;
  if (petStreak >= 5) { petStreak = 0; SFX.play('purr'); } else SFX.play('meow');
}

function getScene() {
  if (!scene) {
    SFX.preload();
    scene = createRainScene({ onPet });
  }
  return scene;
}

/** Today's numbers for the scene (sessions + the running timer). */
export function sceneData(st, now = Date.now()) {
  const t = today(st, now);
  const range = SE.dayRange(t, t, st.settings.dayStartHour);
  const byCourse = SE.totalsByCourse(sessionsOf(st), range);
  const a = st.settings.active;
  if (a) byCourse.set(a.courseKey, (byCourse.get(a.courseKey) || 0) + SE.timerElapsed(a, now));
  const total = [...byCourse.values()].reduce((x, y) => x + y, 0);
  const goalMin = Math.max(10, +st.settings.dailyGoalMin || 180);
  const first = currentCourses(st)[0];
  const color = a ? courseColor(st, a.courseKey) : first ? first.color : '#6a58e6';
  const colors = [...byCourse.keys()].map((k) => courseColor(st, k));
  return { now, total, goalMs: goalMin * 60000, progress: total / (goalMin * 60000), color, colors: colors.length ? colors : [color], running: !!(a && a.runningSince != null) };
}

/** Called every second by the app shell. */
export function tickScene(st) {
  if (!scene || !scene.root.isConnected) return;
  const d = sceneData(st);
  scene.update(d);
  scene.root.classList.toggle('still', !d.running || document.hidden || reduced());
  const txt = document.querySelectorAll('[data-scene-progress]');
  if (txt.length) { const s = progressText(d); txt.forEach((el) => { if (el.textContent !== s) el.textContent = s; }); }
  if (overlay) {
    const a = st.settings.active;
    const c = overlay.querySelector('[data-focus-clock]');
    if (c) c.textContent = a ? formatClock(SE.timerElapsed(a, Date.now())) : formatDuration(d.total);
  }
}

function progressText(d) {
  const pct = Math.min(100, Math.round(d.progress * 100));
  return `${formatDuration(d.total)} of ${formatDuration(d.goalMs)} today · ${pct}%`;
}

function soundBtn(ctx, { big = false } = {}) {
  const on = Rain.isOn();
  return h('button', { type: 'button', class: `${big ? 'f-btn' : 'mini-btn'} sound-btn${on ? ' on' : ''}`, 'aria-pressed': String(on),
    'aria-label': on ? 'Turn the rain sound off' : 'Turn the rain sound on',
    onclick: () => {
      const next = !Rain.isOn();
      Rain.setOn(next);
      const a = ctx.store.state.settings.active;
      if (next && a && a.runningSince != null) Rain.play();
      if (next && !(a && a.runningSince != null)) toast('The rain plays while the timer runs.');
      ctx.render();
      if (overlay) renderOverlay(ctx);
    } }, ico(on ? 'speaker' : 'speakerOff', { size: 18 }), on ? 'Sound on' : 'Sound off');
}

/** The scene card at the top of the Study tab. */
export function sceneCard(ctx) {
  const st = ctx.store.state;
  const sc = getScene();
  const d = sceneData(st);
  sc.update(d);
  sc.root.classList.toggle('still', !d.running || reduced());
  return h('div', { class: 'card scene-card', style: { '--c': d.color } },
    h('div', { class: 'scene-wrap' }, sc.root),
    h('div', { class: 'scene-meta' },
      h('button', { type: 'button', class: 'link-btn scene-goal', onclick: () => goalSheet(ctx), 'aria-label': 'Change the daily goal' },
        h('span', { 'data-scene-progress': '' }, progressText(d))),
      h('div', { class: 'scene-actions' },
        soundBtn(ctx),
        h('button', { type: 'button', class: 'mini-btn solid', onclick: () => openFocus(ctx) }, ico('expand', { size: 16, width: 4 }), 'Focus'))));
}

function goalSheet(ctx) {
  const st = ctx.store.state;
  sheet('Daily study goal', (close) => {
    const err = errorBox();
    const hours = h('input', { class: 'input', type: 'number', min: '0.5', max: '16', step: '0.5', inputmode: 'decimal', value: String((+st.settings.dailyGoalMin || 180) / 60) });
    return [h('p', { class: 'muted' }, 'Each lit window in the rain scene is a slice of this goal. All your study counts, Ders Zamanı included.'),
      field('Hours a day', hours), err,
      h('div', { class: 'actions' },
        h('button', { class: 'primary-btn', type: 'button', onclick: async () => {
          const v = parseFloat(String(hours.value).replace(',', '.'));
          if (!(v >= 0.5 && v <= 16)) return err.show('Pick between 0.5 and 16 hours.');
          await ctx.store.patchSettings({ dailyGoalMin: Math.round(v * 60) });
          close();
        } }, 'Save'),
        h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel'))];
  });
}

// ---------- full-screen focus mode ----------

export function openFocus(ctx) {
  if (overlay) return;
  overlay = h('div', { class: 'focus-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Focus mode' });
  document.documentElement.classList.add('focus-lock');
  document.body.append(overlay);
  renderOverlay(ctx);
  document.addEventListener('keydown', onKey);
}

function onKey(e) { if (e.key === 'Escape') closeFocus(); }

export function closeFocus(ctx) {
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  document.documentElement.classList.remove('focus-lock');
  document.removeEventListener('keydown', onKey);
  if (ctx) ctx.render(); // puts the scene back into its card
}

/** Rebuilt whenever the store changes while focus mode is open. */
export function renderOverlay(ctx) {
  if (!overlay) return;
  const st = ctx.store.state;
  const a = st.settings.active;
  const sc = getScene();
  const d = sceneData(st);
  sc.update(d);
  sc.root.classList.toggle('still', !d.running || reduced());
  const course = a ? st.courses.get(a.courseKey) : null;
  const actions = ctx.study;
  overlay.style.setProperty('--c', d.color);
  overlay.replaceChildren(...[
    h('div', { class: 'f-top' },
      h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Close focus mode', onclick: () => closeFocus(ctx) }, ico('close', { size: 20, width: 5 })),
      h('div', { class: 'f-title' }, a ? (a.runningSince != null ? 'Studying' : 'Paused') : 'Focus'),
      soundBtn(ctx, { big: true })),
    h('div', { class: 'f-stage' }, sc.root),
    h('div', { class: 'f-clock', 'data-focus-clock': '' }, a ? formatClock(SE.timerElapsed(a, Date.now())) : formatDuration(d.total)),
    h('div', { class: 'f-sub', 'data-scene-progress': '' }, progressText(d)),
    a ? h('div', { class: 'f-course' }, h('span', { class: 'dot' }), courseLabel(course)) : null,
    Rain.isOn() ? h('label', { class: 'f-vol' }, ico('speakerOff', { size: 20 }), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(Rain.volume()), 'aria-label': 'Rain volume',
      oninput: (e) => Rain.setVolume(e.target.value) }), ico('speaker', { size: 20 })) : null,
    a ? h('div', { class: 'btn-row f-btns' },
      a.runningSince != null
        ? h('button', { class: 'secondary-btn', type: 'button', onclick: () => actions.pause() }, ico('pause', { size: 20 }), 'Pause')
        : h('button', { class: 'secondary-btn', type: 'button', onclick: () => actions.resume() }, ico('play', { size: 20 }), 'Resume'),
      h('button', { class: 'primary-btn', type: 'button', onclick: async (e) => { const b = e.currentTarget; await actions.stop(b); closeFocus(ctx); } }, ico('stop', { size: 20 }), 'Stop & save'))
      : currentCourses(st).length
        ? h('div', { class: 'f-start' },
          h('p', { class: 'f-hint' }, 'Pick a course to start. The rain begins with the timer.'),
          h('div', { class: 'f-picks' }, currentCourses(st).map((c) => h('button', { class: 'f-pick', type: 'button', style: { '--c': c.color }, onclick: () => actions.start(c.key), 'aria-label': `Start studying ${courseShort(c)}` },
            h('span', { class: 'dot' }), courseShort(c), ico('play', { size: 16 })))))
        : h('p', { class: 'f-hint' }, 'Import your courses in Settings, then start one here.'),
  ].filter(Boolean)); // replaceChildren would print a null as the text "null"
}

export const isFocusOpen = () => !!overlay;

/** A quick window flicker when the daily goal is reached. */
export function flickerScene() {
  if (!scene || reduced()) return;
  const el = scene.root;
  el.classList.remove('goal-flicker');
  void el.getBoundingClientRect();
  el.classList.add('goal-flicker');
  setTimeout(() => el.classList.remove('goal-flicker'), 1400);
}
