import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../js/nlp.js';
import { nextDue } from '../js/recur.js';
import { addDays, addMonths, diffDays, relativeDue, dueState, endOfMonth, monthGrid, addMonthYM, ymOf } from '../js/dates.js';
import { buildICS } from '../js/ics.js';
import { instantiateTemplate, getTemplate } from '../js/templates.js';

const accounts = [
  { id: 'walmart', name: 'Walmart', aliases: ['wmt', 'wm'] },
  { id: 'sams', name: "Sam's Club", aliases: ['sam', 'sams', 'sc'] },
  { id: 'target', name: 'Target', aliases: ['tgt'] },
  { id: 'costco', name: 'Costco', aliases: ['cost', 'cstco'] },
];
const TODAY = '2026-06-18'; // a Thursday

test('quick-add: account alias + tag + priority', () => {
  const r = parseQuickAdd('Submit promo plan @wmt #promo p1', { accounts, today: TODAY });
  assert.equal(r.accountId, 'walmart');
  assert.deepEqual(r.tags, ['promo']);
  assert.equal(r.priority, 1);
  assert.equal(r.title, 'Submit promo plan');
});

test('quick-add: "tomorrow" and recurrence', () => {
  const r = parseQuickAdd('Pull Retail Link report @walmart tomorrow *weekly', { accounts, today: TODAY });
  assert.equal(r.due, '2026-06-19');
  assert.equal(r.recurrence, 'weekly');
  assert.equal(r.title, 'Pull Retail Link report');
});

test('quick-add: bare weekday rolls forward, "next week"', () => {
  // Thursday -> next Monday is 2026-06-22
  assert.equal(parseQuickAdd('Buyer call mon', { accounts, today: TODAY }).due, '2026-06-22');
  // start of this week (Mon 6/15) + 7 = 6/22
  assert.equal(parseQuickAdd('Plan next week', { accounts, today: TODAY }).due, '2026-06-22');
});

test('quick-add: "in N days/weeks/months"', () => {
  assert.equal(parseQuickAdd('Follow up in 3 days', { accounts, today: TODAY }).due, '2026-06-21');
  assert.equal(parseQuickAdd('Review in 2 weeks', { accounts, today: TODAY }).due, '2026-07-02');
});

test('quick-add: numeric and month-name dates', () => {
  assert.equal(parseQuickAdd('Ship samples 7/4', { accounts, today: TODAY }).due, '2026-07-04');
  assert.equal(parseQuickAdd('Demo jun 20', { accounts, today: TODAY }).due, '2026-06-20');
  // past month-day rolls to next year
  assert.equal(parseQuickAdd('Recap jan 5', { accounts, today: TODAY }).due, '2027-01-05');
});

test('quick-add: eom / eow', () => {
  assert.equal(parseQuickAdd('Close month eom', { accounts, today: TODAY }).due, '2026-06-30');
  assert.equal(parseQuickAdd('Wrap eow', { accounts, today: TODAY }).due, '2026-06-19'); // Friday
});

test('quick-add: title preserved when no tokens match', () => {
  const r = parseQuickAdd('Email the buyer about pricing', { accounts, today: TODAY });
  assert.equal(r.title, 'Email the buyer about pricing');
  assert.equal(r.accountId, null);
  assert.equal(r.priority, 4);
});

test('recurrence advances correctly', () => {
  assert.equal(nextDue('2026-06-18', 'daily'), '2026-06-19');
  assert.equal(nextDue('2026-06-18', 'weekly'), '2026-06-25');
  assert.equal(nextDue('2026-06-18', 'biweekly'), '2026-07-02');
  assert.equal(nextDue('2026-06-18', 'monthly'), '2026-07-18');
  assert.equal(nextDue('2026-06-18', 'quarterly'), '2026-09-18');
  assert.equal(nextDue('2026-06-18', 'none'), null);
});

test('month math clamps to month end (Jan 31 + 1mo)', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(endOfMonth('2026-02-10'), '2026-02-28');
});

test('monthGrid: Monday-start, covers June 2026, trims overflow weeks', () => {
  const g = monthGrid('2026-06');
  assert.equal(g[0][0], '2026-06-01'); // June 1 2026 is a Monday -> first cell
  assert.ok(g.every((w) => w.length === 7), 'all weeks have 7 days');
  assert.ok(g.flat().includes('2026-06-30'), 'includes month end');
  // last week should not be entirely outside June
  assert.ok(g[g.length - 1].some((s) => ymOf(s) === '2026-06'));
});

test('addMonthYM rolls year boundaries', () => {
  assert.equal(addMonthYM('2026-06', 1), '2026-07');
  assert.equal(addMonthYM('2026-12', 1), '2027-01');
  assert.equal(addMonthYM('2026-01', -1), '2025-12');
});

test('buildICS produces valid all-day events with RRULE', () => {
  const ics = buildICS([
    { id: 't1', title: 'Promo plan', accountId: 'walmart', due: '2026-06-20', priority: 1, tags: ['promo'], recurrence: 'weekly', status: 'todo' },
    { id: 't2', title: 'No date', due: null, status: 'todo' },
    { id: 't3', title: 'Done one', due: '2026-06-10', status: 'done' },
  ], { accountName: (id) => (id === 'walmart' ? 'Walmart' : null), stamp: '20260618T000000Z' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('SUMMARY:Walmart: Promo plan'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20260620'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20260621')); // exclusive end = next day
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY'));
  assert.ok(!ics.includes('No date'), 'tasks without due are skipped');
  assert.ok(!ics.includes('Done one'), 'completed tasks skipped by default');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
});

test('instantiateTemplate sets dues from anchor and assigns account', () => {
  const tasks = instantiateTemplate(getTemplate('promo'), { accountId: 'target', anchor: '2026-06-18' });
  assert.equal(tasks.length, 5);
  assert.equal(tasks[0].due, '2026-06-18'); // offset 0
  assert.equal(tasks[3].due, '2026-06-21'); // offset 3
  assert.ok(tasks.every((t) => t.accountId === 'target'));
  assert.equal(tasks[3].priority, 1);
});

test('date helpers: diff, relative, state', () => {
  assert.equal(diffDays('2026-06-18', '2026-06-20'), 2);
  assert.equal(relativeDue('2026-06-18', '2026-06-18'), 'Today');
  assert.equal(relativeDue('2026-06-19', '2026-06-18'), 'Tomorrow');
  assert.equal(relativeDue('2026-06-16', '2026-06-18'), '2d overdue');
  assert.equal(dueState('2026-06-16', '2026-06-18'), 'overdue');
  assert.equal(dueState('2026-06-18', '2026-06-18'), 'today');
  assert.equal(dueState('2026-06-25', '2026-06-18'), 'later');
});
