// Firebase: email/password sign-in (the same account as Ders Zamanı) + Firestore with an
// offline cache (IndexedDB). Semester OS writes only under semester/{uid}/…, and only *reads*
// Ders Zamanı's own document users/{uid} so its study sessions show up live. firestore.rules
// lets only that uid touch either path.
// The SDK is loaded as ES modules from SDK_BASE (one line to switch to vendor/firebase/).

import { firebaseConfig } from './firebase-config.js';
import { COLLECTIONS } from './store.js';

export const SDK_BASE = 'https://www.gstatic.com/firebasejs/13.5.0';

export function isConfigured() {
  return !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);
}

let sdk = null;
async function load() {
  if (sdk) return sdk;
  const [app, auth, fs] = await Promise.all([
    import(`${SDK_BASE}/firebase-app.js`),
    import(`${SDK_BASE}/firebase-auth.js`),
    import(`${SDK_BASE}/firebase-firestore.js`),
  ]);
  const fbApp = app.initializeApp(firebaseConfig);
  const db = fs.initializeFirestore(fbApp, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });
  const a = auth.getAuth(fbApp);
  await auth.setPersistence(a, auth.indexedDBLocalPersistence).catch(() => {});
  sdk = { app, auth, fs, fbApp, db, a };
  return sdk;
}

/** Calls back with the signed-in user (or null) now and on every change. */
export async function watchUser(cb) {
  const { auth, a } = await load();
  return auth.onAuthStateChanged(a, (u) => cb(u));
}

/** Same email and password as Ders Zamanı (no new account is created here). */
export async function signIn(email, password) {
  const { auth, a } = await load();
  await auth.signInWithEmailAndPassword(a, String(email).trim(), password);
}

export async function resetPassword(email) {
  const { auth, a } = await load();
  await auth.sendPasswordResetEmail(a, String(email).trim());
}

/** Plain-language messages for the common sign-in errors. */
export function authMessage(e) {
  const code = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return 'That email and password don’t match your Ders Zamanı account.';
  if (/too-many-requests/.test(code)) return 'Too many tries. Wait a minute, or reset your password.';
  if (/network/.test(code)) return 'No connection. The first sign-in needs the internet.';
  return `Sign-in didn’t work (${code || (e && e.message) || 'unknown error'}).`;
}

export async function signOut() {
  const { auth, a } = await load();
  await auth.signOut(a);
}

/**
 * A store backend that mirrors semester/{uid}/… into the store and writes back to it, and
 * listens (read-only) to Ders Zamanı's users/{uid} document.
 * Writes are fire-and-forget: Firestore applies them to its local cache at once (the listeners
 * echo them into the UI) and syncs when online. Awaiting them would hang while offline,
 * because their promises only resolve when the server confirms.
 */
export function firebaseBackend(uid, onError = (e) => console.error(e)) {
  const unsubs = [];
  let s = null;
  const col = (name) => s.fs.collection(s.db, 'semester', uid, name);
  const settingsRef = () => s.fs.doc(s.db, 'semester', uid, 'meta', 'settings');
  const dersZamaniRef = () => s.fs.doc(s.db, 'users', uid); // Ders Zamanı's data: read only, never written
  const clean = (o) => JSON.parse(JSON.stringify(o)); // drops undefined, which Firestore rejects
  const fire = (p) => { p.catch(onError); }; // see above: never await the server
  return {
    kind: 'firebase',
    async start(apply) {
      s = await load();
      const waits = [];
      for (const name of COLLECTIONS) {
        waits.push(new Promise((resolve) => {
          unsubs.push(s.fs.onSnapshot(col(name), (snap) => {
            const m = new Map();
            snap.forEach((d) => m.set(d.id, d.data()));
            apply(name, m);
            resolve();
          }, (err) => { console.error(name, err); resolve(); }));
        }));
      }
      waits.push(new Promise((resolve) => {
        unsubs.push(s.fs.onSnapshot(settingsRef(), (d) => { apply('settings', d.exists() ? d.data() : null); resolve(); },
          (err) => { console.error('settings', err); resolve(); }));
      }));
      // Ders Zamanı keeps its whole state as a JSON string in the `data` field.
      waits.push(new Promise((resolve) => {
        unsubs.push(s.fs.onSnapshot(dersZamaniRef(), (d) => {
          const data = d.exists() ? d.data().data : null;
          apply('dersZamani', typeof data === 'string' ? data : null);
          resolve();
        }, (err) => { console.error('ders zamani', err); apply('dersZamani', null); resolve(); }));
      }));
      await Promise.all(waits);
    },
    stop() { while (unsubs.length) unsubs.pop()(); },
    set(name, id, doc) { fire(s.fs.setDoc(s.fs.doc(col(name), id), clean(doc))); },
    setMany(name, docs) {
      for (let i = 0; i < docs.length; i += 400) {
        const b = s.fs.writeBatch(s.db);
        for (const d of docs.slice(i, i + 400)) b.set(s.fs.doc(col(name), d.key || d.id), clean(d));
        fire(b.commit());
      }
    },
    remove(name, id) { fire(s.fs.deleteDoc(s.fs.doc(col(name), id))); },
    // mergeFields replaces each named setting whole (plain merge would deep-merge maps,
    // so a key removed from e.g. dzLinks would never go away).
    patchSettings(patch) { const p = clean(patch); fire(s.fs.setDoc(settingsRef(), p, { mergeFields: Object.keys(p) })); },
  };
}
