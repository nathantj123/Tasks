import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseCSV, parseXLSX, mapRowsToTasks, coerceDate, coercePriority, matchAccount } from '../js/sheet.js';

const accounts = [
  { id: 'walmart', name: 'Walmart', aliases: ['wmt'] },
  { id: 'sams', name: "Sam's Club", aliases: ['sams'] },
  { id: 'internal', name: 'Internal', aliases: [] },
];

test('parseCSV handles quotes, commas and newlines in fields', () => {
  const csv = 'Title,Account,Notes\n"Submit, plan",Walmart,"line1\nline2"\nDemo,Internal,ok\n';
  const { headers, rows } = parseCSV(csv);
  assert.deepEqual(headers, ['Title', 'Account', 'Notes']);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['Submit, plan', 'Walmart', 'line1\nline2']);
});

test('mapRowsToTasks: column mode maps fields + matches accounts', () => {
  const parse = parseCSV('Item,Retailer,Due,Priority,Tags\nPromo plan,wmt,2026-07-01,P1,promo|q3\nNo acct row,,7/4/2026,high,\n');
  const { tasks, skipped, unmatchedAccounts } = mapRowsToTasks(parse, { accounts, mode: '__column__' });
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].title, 'Promo plan');
  assert.equal(tasks[0].accountId, 'walmart');     // alias "wmt"
  assert.equal(tasks[0].due, '2026-07-01');
  assert.equal(tasks[0].priority, 1);
  assert.deepEqual(tasks[0].tags, ['promo', 'q3']);
  assert.equal(tasks[1].accountId, null);          // blank account
  assert.equal(tasks[1].due, '2026-07-04');
  assert.equal(tasks[1].priority, 2);              // "high"
  assert.equal(skipped, 0);
  assert.deepEqual(unmatchedAccounts, []);
});

test('mapRowsToTasks: forced account mode + skips titleless rows + flags unknown accounts', () => {
  const parse = parseCSV('Title,Account\nA,Costco\n,Walmart\nB,Walmart\n');
  const forced = mapRowsToTasks(parse, { accounts, mode: 'internal' });
  assert.equal(forced.tasks.length, 2);            // empty-title row skipped
  assert.equal(forced.skipped, 1);
  assert.ok(forced.tasks.every((t) => t.accountId === 'internal'));

  const col = mapRowsToTasks(parse, { accounts, mode: '__column__' });
  assert.deepEqual(col.unmatchedAccounts, ['Costco']); // not in account list
});

test('coerceDate handles ISO, US, month-name and Excel serials', () => {
  assert.equal(coerceDate('2026-7-1'), '2026-07-01');
  assert.equal(coerceDate('7/1/2026'), '2026-07-01');
  assert.equal(coerceDate('Jul 1, 2026'), '2026-07-01');
  assert.equal(coerceDate('5'), null);             // too small to be a date serial
  const serial = Math.round(Date.UTC(2026, 6, 1) / 86400000) + 25569; // 2026-07-01
  assert.equal(coerceDate(String(serial)), '2026-07-01');
});

test('coercePriority + matchAccount', () => {
  assert.equal(coercePriority('P1'), 1);
  assert.equal(coercePriority('urgent'), 1);
  assert.equal(coercePriority('medium'), 2);
  assert.equal(coercePriority(''), 4);
  assert.equal(matchAccount("Sam's Club", accounts), 'sams');
  assert.equal(matchAccount('WMT', accounts), 'walmart');
  assert.equal(matchAccount('Kroger', accounts), null);
});

// ---- build a real .xlsx in-memory to exercise the ZIP + inflate + XML path ----
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return (~c) >>> 0;
}
function makeXlsx(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const data = Buffer.from(e.data);
    const comp = zlib.deflateRawSync(data);
    const name = Buffer.from(e.name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc32(data), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    local.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc32(data), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, eocd]);
}

test('parseXLSX reads a real (zipped) workbook with shared + numeric cells', async () => {
  const shared = '<?xml version="1.0"?><sst><si><t>Title</t></si><si><t>Account</t></si><si><t>Due</t></si><si><t>Submit promo plan</t></si><si><t>Walmart</t></si></sst>';
  const serial = Math.round(Date.UTC(2026, 6, 1) / 86400000) + 25569;
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>` +
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>` +
    `<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>${serial}</v></c></row>` +
    `</sheetData></worksheet>`;
  const buf = makeXlsx([
    { name: 'xl/sharedStrings.xml', data: shared },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
  ]);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const parsed = await parseXLSX(ab);
  assert.deepEqual(parsed.headers, ['Title', 'Account', 'Due']);
  assert.deepEqual(parsed.rows[0], ['Submit promo plan', 'Walmart', String(serial)]);

  const { tasks } = mapRowsToTasks(parsed, { accounts, mode: '__column__' });
  assert.equal(tasks[0].title, 'Submit promo plan');
  assert.equal(tasks[0].accountId, 'walmart');
  assert.equal(tasks[0].due, '2026-07-01'); // numeric serial coerced to date
});
