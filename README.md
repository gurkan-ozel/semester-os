# Semester OS

One phone web app where your **courses, study time, deadlines and habit chains talk to each other**,
synced across your devices with Firebase. It is a new app: Course Planner, Ders Zamanı and X are not
changed. Their files are only *read* once by the importers.

Background: `../reports/Semester OS connected apps.md` (why these features, with evidence).

## What talks to what
| From | To | What happens |
|---|---|---|
| courses.csv (term + instructor) | Study, Deadlines | Pickers show only this term's courses, as "ECON 201 · Instructor" |
| Study sessions | Chains | A chain with an auto rule ticks itself (e.g. ≥ 25 min of any course). Delete the session and the tick goes too |
| Credits + last 3 weeks of hours | Today, Courses | "MATH 203 is 25% of your credits but 8% of your hours" |
| Deadline estimate + sessions linked to it | Deadlines | Progress bar; after 3 finished ones, "you usually take 1.4× your guess" |
| Exam date + study spread | Today | Cramming meter: "studied it on 1 of the last 10 days"; after the exam, share of prep in the last 72 h |
| Past expected vs real grades | Courses | Calibration hint next to this term's expected grade |
| Deadlines due in 7 days + usual weekly hours | Today | Crunch warning |

## Files
| Path | What it does |
|---|---|
| `index.html`, `styles.css` | Shell and Cozy Cartoon look (base copied from X) |
| `js/app.js` | Boot, backend choice, tabs, live clock, service worker |
| `js/store.js` | One store; local backend (localStorage) |
| `js/firebase.js`, `js/firebase-config.js` | Google sign-in, Firestore backend with offline cache |
| `js/terms.js` | Course Planner term ids → dates; course keys `ECON301@SO1` |
| `js/model/*.js` | Courses, sessions + timer, deadlines, habits (pure logic) |
| `js/insights.js` | The cross-app features above (pure functions) |
| `js/import/*.js` | Read-only importers: courses.csv, Ders Zamanı and X backups |
| `js/views/*.js` | Today, Study, Deadlines, Courses, habits, Settings |
| `js/date.js`, `js/streak.js`, `js/anim.js`, `js/icons.js` | Copied from X; `js/time.js` from Ders Zamanı |
| `firestore.rules` | Only the signed-in owner can read or write `users/{uid}/…` |
| `tests/` | Logic tests that run in the browser |
| `tools/devserver.py` | Local server with caching off |

## Run locally (Mac)
```sh
python3 tools/devserver.py 8790
```
- App: http://127.0.0.1:8790
- Tests: http://127.0.0.1:8790/tests/unit.html (should say "All … tests passed")

While `js/firebase-config.js` is empty, the app runs in **this device only** mode (localStorage).

## Firebase setup (once)
1. console.firebase.google.com → **Add project** (free Spark plan).
2. **Authentication → Sign-in method → Google → Enable**. Under **Settings → Authorized domains**, add `gurkan-ozel.github.io`.
3. **Firestore Database → Create database** (production mode, location `eur3`).
4. **Firestore → Rules**: paste `firestore.rules` and **Publish**.
5. **Project settings → Your apps → Web** → copy the config into `js/firebase-config.js`.

The web config is public by design; the rules protect the data.

## Data model (Firestore, under `users/{uid}/`)
`courses/{CODE@TERM}`, `sessions/{id}`, `deadlines/{id}`, `habits/{id}` (marks inside), `meta/settings`
(current term, day start, the running timer so it continues on another device, import dates).

## Notes
- A day ends at 04:00 by default (Settings). Weeks are Monday–Sunday.
- Re-import courses.csv after changing courses or grades in Course Planner. It updates and never deletes.
- iOS: open the app from the home-screen icon. Web apps can't run in the background, so insights
  are worked out each time you open the app.
