# Semester OS

One phone web app where your **courses, study time, deadlines and habit chains talk to each other**,
synced across your devices with Firebase. It is a new app that brings together the core of three
others: **KU Course Planner** (the Planner tab), **Ders Zamanı**'s rain scene (Study tab) and **X**
(the Chains tab). Those apps themselves are not changed; their data is only read.

## Tabs
| Tab | What's there |
|---|---|
| **Today** | Plain-sentence alerts, the timer, this week's numbers, next deadlines, chains to tick |
| **Study** | The *Yağmur* scene (windows light up with today's study vs your daily goal; sun/moon follow the clock), timer for this term's courses, full-screen focus mode with synthesised rain + lofi guitar, manual entries, totals, sessions (Ders Zamanı's appear live, read-only) |
| **Deadlines** | Assignments and exams per course, estimates with your honest multiplier |
| **Planner** | Course Planner: CGPA, projected CGPA (current term's expected grades), target "need" for this term and the rest of the plan, credits toward graduation, GPA trend chart, years → terms → courses (add, move, delete, max 9 per term), grade sheet with a what-if CGPA for every letter, retakes, transfers, "counts in GPA", notes, course names on the chips, requirement pools (editable; a scrolling side panel on wide screens), fifth year. Same rules as Course Planner (A+ = A = 4.0; retakes replace the old attempt) |
| **Chains** | X: big X cards with the full tick animation, milestone parties (3, 7, 14, 21, 30…), freezes, chain-break notes, a month calendar to fix past days, Stats (tiles, 12-month heatmap, trophy shelf). A chain can tick itself from study time |

**Live:** https://gurkan-ozel.github.io/semester-os/ · repo `gurkan-ozel/semester-os`.
Install on iPhone: open the link in Safari → Share → Add to Home Screen, then always open it from that icon.
Sign in with your Ders Zamanı email and password.

Background: `../reports/Semester OS connected apps.md` (why these features, with evidence).

## What talks to what
| From | To | What happens |
|---|---|---|
| courses.csv (term + instructor) | Study, Deadlines | Pickers show only this term's courses, as "ECON 201 · Instructor" |
| Study sessions | Chains | A chain with an auto rule ticks itself (e.g. ≥ 25 min of any course). Delete the session and the tick goes too |
| Credits + last 3 weeks of hours | Today, Planner | "MATH 203 is 25% of your credits but 8% of your hours" |
| Deadline estimate + sessions linked to it | Deadlines | Progress bar; after 3 finished ones, "you usually take 1.4× your guess" |
| Exam date + study spread | Today | Cramming meter: "studied it on 1 of the last 10 days"; after the exam, share of prep in the last 72 h |
| Past expected vs real grades | Planner | Calibration hint next to this term's expected grade |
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
| `js/model/plan.js`, `js/model/plan-actions.js` | Course Planner's GPA maths (ported), and add/move/delete courses (moving re-points sessions, deadlines, chains, retakes) |
| `js/scene-rain.js`, `js/rain-sound.js` | The *Yağmur* scene and its sound, ported from Ders Zamanı 1.5.4 |
| `js/views/*.js` | today, study, focus (scene card + focus mode), deadlines, planner, habits (Chains), settings |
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

Add `?local` on localhost (e.g. http://127.0.0.1:8790/?local) for a throwaway device-only copy that never
touches Firebase, handy for testing.

## Firebase
Semester OS lives in the existing Firebase project **ders-zamani** (`ders-zamani-dc6b7`), next to Ders Zamanı:
- Sign-in: **email/password**, the same account as Ders Zamanı (Google sign-in is deliberately not used:
  adding it for the same email can break the password login).
- Semester OS writes only under `semester/{uid}/…`. It **reads** Ders Zamanı's `users/{uid}` document
  (`data` = Ders Zamanı's backup JSON) so its sessions appear live and read-only. It never writes there.
- `firestore.rules` is what's published (Ders Zamanı's rule unchanged + a `semester/{uid}` block).
- `gurkan-ozel.github.io` is an authorized domain. The web config is public by design; the rules protect the data.

## Data model (Firestore, under `semester/{uid}/`)
`courses/{CODE@TERM}`, `sessions/{id}`, `deadlines/{id}`, `habits/{id}` (marks, celebrated milestones inside),
`pools/{id}`, `meta/settings` (also target GPA, graduation credits, fifth year, daily study goal)
(current term, day start, the running timer so it continues on another device, import dates,
`dzLinks` = manual Ders Zamanı course → course links).

## Notes
- A day ends at 04:00 by default (Settings). Weeks are Monday–Sunday.
- Re-import courses.csv after changing courses or grades in Course Planner. It updates and never deletes,
  except in the mode *Replace future terms*, which makes every term after the current one match the file (preview + Undo).
- iOS: open the app from the home-screen icon. Web apps can't run in the background, so insights
  are worked out each time you open the app.
