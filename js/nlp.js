// nlp.js — natural-language quick-add parser. Pure (no DOM / storage).
//
// Lets you type one line and get a structured task, e.g.:
//   "Submit promo plan @walmart #promo p1 fri *weekly"
//   "Line review deck @target next week !p2"
//   "Follow up on deductions @sams in 3 days #finance"
import { todayStr, fromDateStr, toDateStr, addDays, addMonths, startOfWeek, endOfWorkWeek, endOfMonth } from './dates.js';

const WEEKDAYS = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5, sat: 6, saturday: 6,
};
const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};
const RECUR_WORDS = {
  daily: 'daily', weekly: 'weekly', biweekly: 'biweekly',
  monthly: 'monthly', quarterly: 'quarterly',
};

const clean = (w) => w.toLowerCase().replace(/[.,;:!?]+$/, '');

/** Next date (>= tomorrow) that falls on the given weekday index. */
function nextWeekday(targetDow, today) {
  const base = fromDateStr(today);
  const cur = base.getDay();
  let delta = (targetDow - cur + 7) % 7;
  if (delta === 0) delta = 7; // "monday" said on a Monday means next Monday
  return toDateStr(addDaysDate(base, delta));
}
function addDaysDate(d, n) {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

/**
 * Try to consume a date phrase starting at tokens[i].
 * Returns { due, consumed } or null.
 */
function matchDate(tokens, i, today) {
  const t = clean(tokens[i]);
  const t1 = tokens[i + 1] ? clean(tokens[i + 1]) : '';
  const t2 = tokens[i + 2] ? clean(tokens[i + 2]) : '';

  if (t === 'today' || t === 'tod') return { due: today, consumed: 1 };
  if (t === 'tomorrow' || t === 'tmr' || t === 'tmrw' || t === 'tom') return { due: addDays(today, 1), consumed: 1 };
  if (t === 'eow') return { due: endOfWorkWeek(today), consumed: 1 };
  if (t === 'eom') return { due: endOfMonth(today), consumed: 1 };

  if (t === 'next') {
    if (t1 === 'week') return { due: addDays(startOfWeek(today), 7), consumed: 2 };
    if (t1 === 'month') return { due: addMonths(today, 1), consumed: 2 };
    if (t1 in WEEKDAYS) return { due: nextWeekday(WEEKDAYS[t1], today), consumed: 2 };
  }

  // "in 3 days / 2 weeks / 1 month"
  if (t === 'in' && /^\d+$/.test(t1)) {
    const n = Number(t1);
    if (/^days?$/.test(t2)) return { due: addDays(today, n), consumed: 3 };
    if (/^weeks?$/.test(t2)) return { due: addDays(today, n * 7), consumed: 3 };
    if (/^months?$/.test(t2)) return { due: addMonths(today, n), consumed: 3 };
  }

  // Bare weekday: "fri", "monday"
  if (t in WEEKDAYS) return { due: nextWeekday(WEEKDAYS[t], today), consumed: 1 };

  // Month name + day: "jun 20" / "june 20"
  if (t in MONTHS && /^\d{1,2}$/.test(t1)) {
    const due = buildDate(new Date().getFullYear(), MONTHS[t], Number(t1), today);
    return { due, consumed: 2 };
  }

  // Numeric M/D or M/D/Y
  const slash = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (slash) {
    const mo = Number(slash[1]) - 1;
    const day = Number(slash[2]);
    let yr = slash[3] ? Number(slash[3]) : new Date().getFullYear();
    if (yr < 100) yr += 2000;
    if (mo >= 0 && mo <= 11 && day >= 1 && day <= 31) {
      const due = slash[3] ? toDateStr(new Date(yr, mo, day)) : buildDate(yr, mo, day, today);
      return { due, consumed: 1 };
    }
  }
  return null;
}

/** Build a date; if it has already passed this year, roll to next year. */
function buildDate(year, monthIdx, day, today) {
  let s = toDateStr(new Date(year, monthIdx, day));
  if (s < today) s = toDateStr(new Date(year + 1, monthIdx, day));
  return s;
}

/**
 * Parse a quick-add string into a partial task.
 * @param {string} text
 * @param {object} opts { accounts: [{id, aliases:[]}], today: 'YYYY-MM-DD' }
 * @returns {{title, accountId, tags, priority, due, recurrence}}
 */
export function parseQuickAdd(text, opts = {}) {
  const today = opts.today || todayStr();
  const accounts = opts.accounts || [];
  const aliasToId = {};
  for (const a of accounts) {
    aliasToId[a.id.toLowerCase()] = a.id;
    aliasToId[a.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = a.id;
    for (const al of a.aliases || []) aliasToId[al.toLowerCase()] = a.id;
  }

  const tokens = (text || '').trim().split(/\s+/).filter(Boolean);
  const out = { title: '', accountId: null, tags: [], priority: 4, due: null, recurrence: 'none' };
  const titleParts = [];

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const tok = clean(raw);

    // @account
    if (raw[0] === '@' && raw.length > 1) {
      const key = tok.slice(1).replace(/[^a-z0-9]/g, '');
      if (aliasToId[key]) { out.accountId = aliasToId[key]; continue; }
      titleParts.push(raw); continue;
    }
    // #tag
    if (raw[0] === '#' && raw.length > 1) {
      const tag = raw.slice(1).replace(/[^\w-]/g, '');
      if (tag) out.tags.push(tag.toLowerCase());
      continue;
    }
    // *recurrence
    if (raw[0] === '*' && raw.length > 1) {
      const r = RECUR_WORDS[tok.slice(1)];
      if (r) { out.recurrence = r; continue; }
      titleParts.push(raw); continue;
    }
    // priority: p1..p4, !1..!4, !p1..!p4
    const pm = tok.match(/^!?p?([1-4])$/);
    if (pm && /[!p]/.test(tok)) { out.priority = Number(pm[1]); continue; }

    // date phrases (may consume multiple tokens)
    const dm = matchDate(tokens, i, today);
    if (dm) { out.due = dm.due; i += dm.consumed - 1; continue; }

    titleParts.push(raw);
  }

  out.title = titleParts.join(' ').trim();
  return out;
}
