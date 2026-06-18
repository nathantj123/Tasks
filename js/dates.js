// dates.js — pure, dependency-free date helpers.
// All "due" values are date-only strings: 'YYYY-MM-DD' (no time, no timezone),
// which avoids UTC-shift bugs that plague Date.toISOString() based storage.

export const DAY_MS = 86400000;

/** Local 'YYYY-MM-DD' for a Date (defaults to now). */
export function toDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse 'YYYY-MM-DD' into a local Date at midnight. */
export function fromDateStr(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function todayStr() {
  return toDateStr(new Date());
}

export function addDays(s, n) {
  const d = fromDateStr(s) || new Date();
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function addMonths(s, n) {
  const d = fromDateStr(s) || new Date();
  const targetDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  // Clamp to last day of the resulting month (e.g. Jan 31 + 1mo -> Feb 28/29).
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(targetDay, lastDay));
  return toDateStr(d);
}

/** Whole-day difference b - a (both 'YYYY-MM-DD'). Positive => b is later. */
export function diffDays(a, b) {
  const da = fromDateStr(a);
  const db = fromDateStr(b);
  if (!da || !db) return null;
  return Math.round((db - da) / DAY_MS);
}

/** Monday-based start of week. */
export function startOfWeek(s) {
  const d = fromDateStr(s) || new Date();
  const dow = (d.getDay() + 6) % 7; // 0 = Monday
  d.setDate(d.getDate() - dow);
  return toDateStr(d);
}

/** Friday — the practical end of a retail work week. */
export function endOfWorkWeek(s) {
  return addDays(startOfWeek(s), 4);
}

export function endOfMonth(s) {
  const d = fromDateStr(s) || new Date();
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

const WEEKDAY_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekdayLabel(s) {
  const d = fromDateStr(s);
  return d ? WEEKDAY_LABEL[d.getDay()] : '';
}

/** "Jun 20" or "Jun 20, 2027" when not the current year. */
export function shortDate(s, refYear = new Date().getFullYear()) {
  const d = fromDateStr(s);
  if (!d) return '';
  const base = `${MONTH_LABEL[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === refYear ? base : `${base}, ${d.getFullYear()}`;
}

/** Human friendly relative label used on due-date pills. */
export function relativeDue(s, today = todayStr()) {
  const n = diffDays(today, s);
  if (n === null) return '';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < -1) return `${Math.abs(n)}d overdue`;
  if (n > 1 && n <= 6) return weekdayLabel(s);
  return shortDate(s);
}

/** Classifies a due date for color/status styling. */
export function dueState(s, today = todayStr()) {
  if (!s) return 'none';
  const n = diffDays(today, s);
  if (n < 0) return 'overdue';
  if (n === 0) return 'today';
  if (n <= 2) return 'soon';
  return 'later';
}

// ---- month / calendar helpers -------------------------------------------
/** 'YYYY-MM' for a date string (defaults to today). */
export function ymOf(s = todayStr()) { return s.slice(0, 7); }

/** Shift a 'YYYY-MM' by n months. */
export function addMonthYM(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return toDateStr(d).slice(0, 7);
}

/** "June 2026" label for a 'YYYY-MM'. */
export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/**
 * Monday-start calendar grid for a month: an array of weeks, each an array of
 * 7 'YYYY-MM-DD' strings, including leading/trailing days from adjacent months.
 * Trailing weeks fully outside the month are trimmed.
 */
export function monthGrid(ym) {
  const [y, m] = ym.split('-').map(Number);
  const startDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday = 0
  let cur = new Date(y, m - 1, 1 - startDow);
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      week.push(toDateStr(cur));
      cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
    }
    weeks.push(week);
  }
  while (weeks.length > 4 && weeks[weeks.length - 1].every((s) => ymOf(s) !== ym)) weeks.pop();
  return weeks;
}
