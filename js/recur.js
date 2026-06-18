// recur.js — pure recurrence logic.
import { addDays, addMonths, todayStr } from './dates.js';

export const RECURRENCE = [
  { id: 'none', label: 'Does not repeat' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Every 2 weeks' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
];

/**
 * Given a task's due date and recurrence, compute the next occurrence's due date.
 * Advancing is anchored to the original due date (or today if it had none) so a
 * task completed late doesn't drift. Returns null when not recurring.
 */
export function nextDue(dueStr, recurrence, today = todayStr()) {
  const base = dueStr || today;
  switch (recurrence) {
    case 'daily': return addDays(base, 1);
    case 'weekly': return addDays(base, 7);
    case 'biweekly': return addDays(base, 14);
    case 'monthly': return addMonths(base, 1);
    case 'quarterly': return addMonths(base, 3);
    default: return null;
  }
}
