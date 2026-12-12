// Logical-day math. Every day is a local "YYYY-MM-DD" key.
// A day ends at `startHour` (default 04:00): a tick at 01:30 belongs to the previous day.
// Keys are built from local getFullYear/getMonth/getDate — never toISOString(), which is UTC
// and would move late-night ticks in Turkey (UTC+3) to the wrong day.

export const DAY_MS = 24 * 60 * 60 * 1000;
const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isKey(s) {
  if (typeof s !== 'string') return false;
  const m = KEY_RE.exec(s);
  if (!m) return false;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return ymd(d) === s;
}

/** Local noon of the key's date (noon keeps us clear of DST edges). */
export function keyToDate(k) {
  const m = KEY_RE.exec(k);
  return new Date(+m[1], +m[2] - 1, +m[3], 12);
}

/** Logical day for a timestamp: before `startHour` it is still "yesterday". */
export function dayKey(t, startHour = 4) {
  const d = new Date(t);
  if (d.getHours() < startHour) d.setDate(d.getDate() - 1);
  return ymd(d);
}

export function addDays(k, n) {
  const d = keyToDate(k);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Whole days from a to b (b − a). */
export function diffDays(a, b) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(k) {
  return keyToDate(k).getDay();
}

/** Monday of the key's week. */
export function mondayOf(k) {
  return addDays(k, -((weekday(k) + 6) % 7));
}

export function monthStart(k) {
  return `${k.slice(0, 7)}-01`;
}

export function addMonths(k, n) {
  const d = keyToDate(monthStart(k));
  d.setMonth(d.getMonth() + n);
  return ymd(d);
}

export function daysInMonth(k) {
  const d = keyToDate(monthStart(k));
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function minKey(a, b) { return a < b ? a : b; }
export function maxKey(a, b) { return a > b ? a : b; }

// ---------- Formatting (English UI) ----------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatLong(k) {
  const d = keyToDate(k);
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function formatShort(k) {
  const d = keyToDate(k);
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function formatMonthYear(k) {
  const d = keyToDate(k);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function monthShort(k) {
  return MONTHS[keyToDate(k).getMonth()].slice(0, 3);
}

export function formatRange(a, b) {
  if (a === b) return formatShort(a);
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  const thisYear = String(new Date().getFullYear());
  const yr = (k) => (sameYear && k.slice(0, 4) === thisYear ? '' : ` ${k.slice(0, 4)}`);
  if (a.slice(0, 7) === b.slice(0, 7)) {
    return `${formatShort(a)}–${keyToDate(b).getDate()}${yr(b)}`;
  }
  return `${formatShort(a)}${sameYear ? '' : yr(a)} – ${formatShort(b)}${yr(b)}`;
}
