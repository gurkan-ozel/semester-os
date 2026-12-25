// Semester OS: app shell. Picks the backend (Firebase when configured, else this device),
// renders the active tab, keeps the timer clock ticking and registers the service worker.

import { h, ico, closeSheet, toast } from './ui.js';
import { createStore, localBackend } from './store.js';
import { isConfigured, watchUser, signIn, signOut, resetPassword, authMessage, firebaseBackend } from './firebase.js';
import { timerElapsed } from './model/sessions.js';
import { formatClock } from './time.js';
import { semLogo } from './icons.js';
import { renderToday } from './views/today.js';
import { renderStudy } from './views/study.js';
import { renderDeadlines } from './views/deadlines.js';
import { renderPlanner } from './views/planner.js';
import { renderChains } from './views/habits.js';
import { openSettings } from './views/settings.js';
import { tickScene, renderOverlay, isFocusOpen } from './views/focus.js';
import { startStudy, pauseStudy, resumeStudy, stopStudy } from './views/study.js';
import * as Rain from './rain-sound.js';
import * as SFX from './sfx.js';
import * as A from './anim.js';
import { dayStatus, shouldCelebrate, studiedTodayMs, goalMinutes } from './model/day.js';
import { sessionsOf, deadlinesOf, habitsOf } from './views/common.js';
import { flickerScene } from './views/focus.js';

export const APP_VERSION = '1.7.0';

const TABS = [
  { id: 'today', label: 'Today', icon: 'sparkle', render: renderToday },
  { id: 'study', label: 'Study', icon: 'timer', render: renderStudy },
  { id: 'deadlines', label: 'Deadlines', icon: 'cal', render: renderDeadlines },
  { id: 'planner', label: 'Planner', icon: 'book', render: renderPlanner },
  { id: 'chains', label: 'Chains', icon: 'chain', render: renderChains },
];

const main = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

const pendingAfter = [];
const ctx = {
  version: APP_VERSION,
  store: null,
  mode: 'local',
  user: null,
  tab: 'today',
  go(tab) { location.hash = tab; },
  render,
  /** Runs fn once, right after the next render (for animations on freshly built elements). */
  afterRender(fn) { pendingAfter.push(fn); },
  openSettings: () => openSettings(ctx),
  study: { start: (key) => startStudy(ctx, key), pause: () => pauseStudy(ctx), resume: () => resumeStudy(ctx), stop: (btn) => stopStudy(ctx, btn) },
  day: null, // today's "all done" status, worked out on every render
  partyDay: null, // the day this device already threw the party (in memory, so a slow echo can't repeat it)
  sfx: SFX,
  dayStatus: () => (ctx.store ? statusOf(ctx.store.state) : null),
  async signOut() { closeSheet(); await signOut(); },
};

function tabFromHash() {
  let id = location.hash.slice(1);
  if (id === 'courses') id = 'planner'; // old link
  return TABS.some((t) => t.id === id) ? id : 'today';
}

function statusOf(st) {
  return dayStatus({ habits: habitsOf(st), deadlines: deadlinesOf(st), sessions: sessionsOf(st), settings: st.settings }, Date.now());
}

const seenTabs = new Set();

function render() {
  if (!ctx.store || !ctx.store.state.ready) return;
  ctx.tab = tabFromHash();
  ctx.day = statusOf(ctx.store.state);
  const tab = TABS.find((t) => t.id === ctx.tab);
  main.replaceChildren(...tab.render(ctx).filter(Boolean));
  tabbar.hidden = false;
  tabbar.replaceChildren(...TABS.map((t) => h('button', { type: 'button', 'aria-current': t.id === ctx.tab ? 'page' : null,
    onclick: () => {
      if (t.id === ctx.tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      ctx.afterRender(() => { const ti = tabbar.querySelector('button[aria-current="page"] .ti'); if (ti) A.squash(ti); });
      ctx.go(t.id); window.scrollTo(0, 0);
    } },
  h('span', { class: 'ti' }, ico(t.icon, { size: 24 })), t.label)));
  if (!seenTabs.has(ctx.tab)) { // cards bounce in on a tab's first render only
    seenTabs.add(ctx.tab);
    A.entrance([...main.children].slice(0, 8));
  }
  tick();
  if (isFocusOpen()) renderOverlay(ctx);
  const fns = pendingAfter.splice(0);
  if (fns.length) requestAnimationFrame(() => fns.forEach((f) => { try { f(); } catch (e) { console.error(e); } }));
  maybeParty();
}

// ---------- "all done today" party (once per day, on any tab) ----------

function maybeParty() {
  const st = ctx.store.state;
  const d = ctx.day;
  if (!d || document.hidden || ctx.partyDay === d.today) return;
  if (!shouldCelebrate(d.all, st.settings.celebratedDay, d.today)) return;
  ctx.partyDay = d.today;
  ctx.afterRender(() => party()); // registered before the write: saving re-renders at once
  ctx.store.patchSettings({ celebratedDay: d.today });
}

async function party() {
  // let a milestone overlay finish first
  for (let i = 0; i < 120 && document.querySelector('.ms-overlay'); i++) await A.wait(300);
  await A.wait(250);
  const logo = document.querySelector('.top .app-logo');
  SFX.play('fanfare');
  A.haptic();
  if (logo && !A.reduced()) {
    A.happyLogo(logo);
    const c = A.center(logo);
    const ring = h('div', { class: 'fx-ring dashed' });
    document.getElementById('fx').append(ring);
    ring.animate([
      { transform: `translate(${c.x - 45}px, ${c.y - 45}px) scale(.4) rotate(0)`, opacity: 1 },
      { transform: `translate(${c.x - 45}px, ${c.y - 45}px) scale(1.6) rotate(90deg)`, opacity: 0 },
    ], { duration: 1100, delay: 700, easing: 'cubic-bezier(.15, .85, .3, 1)', fill: 'backwards' }).finished.then(() => ring.remove()).catch(() => ring.remove());
    setTimeout(() => A.burst(c.x, c.y, { count: 16, spread: 1.3, color: '#ffd23f', kinds: ['x', 'x', 'star', 'heart', 'sparkle'] }), 1150);
  }
  setTimeout(() => toast('All done today: chains, deadlines and study goal.'), 900);
}

// ---------- daily goal reached (watched live, so a reload never repeats it) ----------

let goalSeen = null; // { day, reached }
function checkGoal(st) {
  const now = Date.now();
  const d = ctx.day ? ctx.day.today : null;
  const reached = studiedTodayMs({ sessions: sessionsOf(st), settings: st.settings }, now) >= goalMinutes(st.settings) * 60000;
  const before = goalSeen && goalSeen.day === d ? goalSeen.reached : null;
  if (document.hidden) { if (before == null) goalSeen = { day: d, reached }; return; } // celebrate when you come back
  goalSeen = { day: d, reached };
  if (before === false && reached) goalParty(st);
}

async function goalParty(st) {
  const min = goalMinutes(st.settings);
  const whole = min % 60 === 0;
  flickerScene();
  SFX.play('fanfare');
  await A.milestone({ n: whole ? min / 60 : min, unit: whole ? (min === 60 ? 'HOUR TODAY' : 'HOURS TODAY') : 'MINUTES TODAY', color: '#6a58e6',
    title: 'Goal reached!', sub: 'Every window in the city is lit. Anything more is a bonus.' });
}

/** Updates running clocks without re-rendering the page. */
function tick() {
  if (ctx.store && ctx.store.state.ready) {
    // the timer may have been paused or stopped on another device
    const a = ctx.store.state.settings.active;
    if (Rain.isPlaying() && !(a && a.runningSince != null)) Rain.stop();
    tickScene(ctx.store.state);
    checkGoal(ctx.store.state);
  }
  const a = ctx.store && ctx.store.state.settings.active;
  if (!a) return;
  const text = formatClock(timerElapsed(a, Date.now()));
  document.querySelectorAll('[data-clock]').forEach((el) => { if (el.textContent !== text) el.textContent = text; });
}
setInterval(tick, 1000);

async function useStore(backend) {
  if (ctx.store) ctx.store.stop();
  ctx.store = createStore(backend);
  ctx.mode = backend.kind;
  ctx.store.subscribe(render);
  await ctx.store.start();
}

function signInScreen(error) {
  tabbar.hidden = true;
  const msg = h('p', { class: 'error', role: 'alert', hidden: !error }, error || '');
  const show = (t) => { msg.textContent = t; msg.hidden = false; };
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'username', inputmode: 'email', placeholder: 'Email', 'aria-label': 'Email' });
  const password = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: 'Password', 'aria-label': 'Password' });
  const go = h('button', { class: 'primary-btn', type: 'submit' }, 'Sign in');
  const form = h('form', { class: 'signin-form', onsubmit: async (e) => {
    e.preventDefault();
    go.disabled = true;
    msg.hidden = true;
    try { await signIn(email.value, password.value); } catch (err) { show(authMessage(err)); go.disabled = false; }
  } }, email, password, go);
  main.replaceChildren(h('div', { class: 'signin' },
    h('div', { class: 'empty-art' }, semLogo(120)),
    h('h1', {}, 'Semester OS'),
    h('p', {}, 'Sign in with your Ders Zamanı account. Your study sessions from Ders Zamanı show up here automatically.'),
    form, msg,
    h('button', { class: 'link-btn', type: 'button', onclick: async () => {
      if (!email.value.trim()) { show('Type your email first, then tap “Forgot password?”.'); return; }
      try { await resetPassword(email.value); show('A reset link is on its way to your email.'); } catch (err) { show(authMessage(err)); }
    } }, 'Forgot password?'),
    h('p', { class: 'grad-note' }, 'Only you can read your data: Firebase rules tie it to your account.')));
}

async function boot() {
  main.replaceChildren(h('div', { class: 'signin' }, h('div', { class: 'empty-art' }, semLogo(96))));
  // ?local on localhost = a throwaway device-only copy for testing (never touches Firebase)
  const devLocal = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('local');
  if (!isConfigured() || devLocal) {
    await useStore(localBackend());
    return;
  }
  try {
    await watchUser(async (user) => {
      ctx.user = user;
      if (!user) { if (ctx.store) ctx.store.stop(); ctx.store = null; signInScreen(); return; }
      await useStore(firebaseBackend(user.uid, (e) => { console.error(e); toast(`Couldn't sync a change (${e.code || 'error'}).`); }));
    });
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'signin' }, h('h1', {}, 'Can’t reach Firebase'),
      h('p', {}, 'The first start needs an internet connection. Check it and reload.')));
  }
}

window.addEventListener('hashchange', () => { closeSheet(); render(); });
document.addEventListener('click', (e) => SFX.tapFor(e)); // quiet tap for every button without its own sound
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
setInterval(() => { if (!document.hidden && !document.querySelector('.sheet')) render(); }, 60000);

// ---------- service worker (skipped on localhost unless ?sw, so edits always show) ----------
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && (!local || location.search.includes('sw'))) {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const show = (w) => {
      const bar = document.getElementById('update-bar');
      bar.hidden = false;
      document.getElementById('update-btn').onclick = () => w.postMessage('SKIP_WAITING');
    };
    if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast('Something went wrong saving that. Check your connection.');
});

boot();
window.__semester = ctx; // for debugging in the console
