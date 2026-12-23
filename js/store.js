// One store, two backends:
//  - local: this device's localStorage (used until Firebase is configured, and for tests)
//  - firebase: Firestore under semester/{uid}/…, live on every signed-in device (js/firebase.js)
// Views read `store.state` and re-render on `subscribe`. Writes go through the backend;
// Firestore echoes them back through its listeners (instantly, from its local cache).
//
// state.sessions = your own sessions + Ders Zamanı's sessions (live, read-only, marked
// `live: true`), matched to courses. The Firebase backend feeds Ders Zamanı's raw data.

import { parseDersZamani, resolveDersZamani } from './import/backups.js';
import { fillReview } from './model/sessions.js';

export const COLLECTIONS = ['courses', 'sessions', 'deadlines', 'habits', 'pools'];

export function defaultSettings() {
  return { currentTerm: 'SO1', dayStartHour: 4, active: null, imports: {}, lastBackupAt: null, dzLinks: {}, target: 3.5, gradCredits: 120, fifthYear: false, dailyGoalMin: 180 };
}

/** Ders Zamanı sessions for the store, or an empty result. Never throws. */
export function liveDersZamani(raw, courses, settings, now = Date.now()) {
  if (!raw) return { ready: [], unmatched: [], ok: false };
  try {
    const parsed = parseDersZamani(raw, { currentTerm: settings.currentTerm, dayStartHour: settings.dayStartHour, now });
    const res = resolveDersZamani(parsed, courses, settings.dzLinks || {}, now);
    for (const s of res.ready) { s.live = true; s.source = 'dersZamani'; }
    return { ...res, ok: true };
  } catch (e) {
    console.error('Ders Zamanı data could not be read', e);
    return { ready: [], unmatched: [], ok: false };
  }
}

export function createStore(backend) {
  const state = { ready: false, settings: defaultSettings(), ownSessions: new Map(), dersZamaniRaw: null, dersZamani: { ready: [], unmatched: [], ok: false } };
  for (const c of COLLECTIONS) state[c] = new Map();
  const merge = () => {
    state.dersZamani = liveDersZamani(state.dersZamaniRaw, state.courses, state.settings);
    const all = new Map();
    for (const s of state.dersZamani.ready) all.set(s.id, s);
    for (const [id, s] of state.ownSessions) all.set(id, fillReview(s, all.get(id))); // an imported copy (same id) wins
    state.sessions = all;
  };
  const subs = new Set();
  let queued = false;
  const emit = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; for (const fn of subs) fn(state); });
  };

  const apply = (col, payload) => {
    if (col === 'settings') state.settings = { ...defaultSettings(), ...(payload || {}) };
    else if (col === 'dersZamani') state.dersZamaniRaw = payload;
    else if (col === 'sessions') state.ownSessions = payload;
    else state[col] = payload;
    if (col === 'sessions' || col === 'dersZamani' || col === 'courses' || col === 'settings') merge();
    emit();
  };

  return {
    state,
    backend,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    async start() {
      await backend.start(apply);
      state.ready = true;
      emit();
    },
    stop() { backend.stop && backend.stop(); },
    put(col, doc) { return backend.set(col, doc.key || doc.id, doc); },
    putMany(col, docs) { return backend.setMany(col, docs); },
    remove(col, id) { return backend.remove(col, id); },
    patchSettings(patch) { return backend.patchSettings({ ...patch }); },
    list(col) { return [...state[col].values()]; },
  };
}

// ---------- Local backend ----------

const LOCAL_KEY = 'semesteros.local.v1';
const CORRUPT_KEY = 'semesteros.corrupt';

export function localBackend(storage = globalThis.localStorage) {
  let data = null;
  let push = null;
  const read = () => {
    const empty = { settings: defaultSettings() };
    for (const c of COLLECTIONS) empty[c] = {};
    const text = storage.getItem(LOCAL_KEY);
    if (!text) return empty;
    try {
      const raw = JSON.parse(text);
      for (const c of COLLECTIONS) empty[c] = raw[c] && typeof raw[c] === 'object' ? raw[c] : {};
      empty.settings = { ...defaultSettings(), ...(raw.settings || {}) };
      return empty;
    } catch {
      storage.setItem(CORRUPT_KEY, text); // keep the damaged copy aside instead of losing it
      return empty;
    }
  };
  const save = () => storage.setItem(LOCAL_KEY, JSON.stringify(data));
  const emit = (col) => push(col, col === 'settings' ? data.settings : new Map(Object.entries(data[col])));
  return {
    kind: 'local',
    async start(apply) {
      push = apply;
      data = read();
      for (const c of COLLECTIONS) emit(c);
      emit('settings');
    },
    async set(col, id, doc) { data[col][id] = doc; save(); emit(col); },
    async setMany(col, docs) { for (const d of docs) data[col][d.key || d.id] = d; save(); emit(col); },
    async remove(col, id) { delete data[col][id]; save(); emit(col); },
    async patchSettings(patch) { data.settings = { ...data.settings, ...patch }; save(); emit('settings'); },
    exportAll() { return JSON.parse(JSON.stringify(data)); },
  };
}

/** A full JSON backup of whatever the store holds. */
export function exportAll(state, now = Date.now()) {
  const out = { app: 'semester-os', version: 1, exportedAt: new Date(now).toISOString(), settings: state.settings };
  for (const c of COLLECTIONS) out[c] = [...(c === 'sessions' ? state.ownSessions : state[c]).values()];
  return out;
}

export function newId() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
