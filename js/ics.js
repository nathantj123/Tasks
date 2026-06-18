// ics.js — build an RFC-5545 iCalendar feed from tasks (pure). Lets the user
// subscribe/import their task due dates into Google Calendar, Apple Calendar, etc.

const RRULE = {
  daily: 'FREQ=DAILY',
  weekly: 'FREQ=WEEKLY',
  biweekly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  quarterly: 'FREQ=MONTHLY;INTERVAL=3',
};

function escICS(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

const ymd = (s) => s.replace(/-/g, '');

function addDayYMD(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
}

/** Fold long lines to 75 octets per RFC 5545. */
function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  let rest = line.slice(75);
  while (rest.length > 74) { parts.push(' ' + rest.slice(0, 74)); rest = rest.slice(74); }
  parts.push(' ' + rest);
  return parts.join('\r\n');
}

/**
 * @param {Array} tasks
 * @param {object} opts { accountName: (id)=>string, calName, stamp, includeDone }
 */
export function buildICS(tasks, opts = {}) {
  const calName = opts.calName || 'Retail Tasks';
  const accountName = opts.accountName || (() => null);
  const stamp = opts.stamp || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Retail Tasks//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + escICS(calName),
  ];
  for (const t of tasks) {
    if (!t.due) continue;
    if (t.status === 'done' && !opts.includeDone) continue;
    const acct = accountName(t.accountId);
    const summary = (acct ? acct + ': ' : '') + t.title;
    const descParts = [];
    if (t.category) descParts.push('Category: ' + t.category);
    if (t.priority && t.priority < 4) descParts.push('Priority: P' + t.priority);
    if (t.tags?.length) descParts.push('Tags: ' + t.tags.join(', '));
    if (t.notes) descParts.push(t.notes);
    lines.push('BEGIN:VEVENT');
    lines.push('UID:' + t.id + '@retail-tasks');
    lines.push('DTSTAMP:' + stamp);
    lines.push('DTSTART;VALUE=DATE:' + ymd(t.due));
    lines.push('DTEND;VALUE=DATE:' + addDayYMD(t.due));
    lines.push(fold('SUMMARY:' + escICS(summary)));
    if (descParts.length) lines.push(fold('DESCRIPTION:' + escICS(descParts.join('\n'))));
    if (RRULE[t.recurrence]) lines.push('RRULE:' + RRULE[t.recurrence]);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
