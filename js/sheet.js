// sheet.js — dependency-free spreadsheet import. Parses CSV and real .xlsx
// (ZIP via DecompressionStream + minimal XML parsing), then maps rows to tasks.
import { toDateStr } from './dates.js';

// ----------------------------------------------------------------- CSV
export function parseCSV(text) {
  text = String(text || '').replace(/^﻿/, ''); // strip BOM
  const rows = [];
  let row = [], field = '', inQ = false, i = 0;
  while (i < text.length) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQ = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const cleaned = rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  const headers = (cleaned.shift() || []).map((h) => h.trim());
  return { headers, rows: cleaned };
}

// ----------------------------------------------------------------- XLSX
const u16 = (dv, o) => dv.getUint16(o, true);
const u32 = (dv, o) => dv.getUint32(o, true);

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new Error('File is too small to be a .xlsx');
  const min = Math.max(0, bytes.length - 22 - 65536);
  let eo = -1;
  for (let i = bytes.length - 22; i >= min; i--) { if (u32(dv, i) === 0x06054b50) { eo = i; break; } }
  if (eo < 0) throw new Error('Not a valid .xlsx (ZIP end record not found)');
  const count = u16(dv, eo + 10);
  let p = u32(dv, eo + 16);
  const out = {};
  for (let n = 0; n < count; n++) {
    if (u32(dv, p) !== 0x02014b50) break;
    const comp = u16(dv, p + 10);
    const compSize = u32(dv, p + 20);
    const nameLen = u16(dv, p + 28);
    const extraLen = u16(dv, p + 30);
    const commentLen = u16(dv, p + 32);
    const lho = u32(dv, p + 42);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const lExtra = u16(dv, lho + 28);
    const lName = u16(dv, lho + 26);
    const dataStart = lho + 30 + lName + lExtra;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    out[name] = comp === 8 ? await inflateRaw(data) : data.slice();
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function unescapeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&amp;/g, '&');
}

function parseSharedStrings(xml) {
  const out = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml))) {
    let text = '';
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(m[1]))) text += tm[1];
    out.push(unescapeXml(text));
  }
  return out;
}

function colToIndex(ref) {
  const letters = (ref.match(/[A-Za-z]+/) || ['A'])[0].toUpperCase();
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseSheet(xml, shared) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xml))) {
    const cells = [];
    const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cRe.exec(rm[1]))) {
      const attrs = cm[1] || '';
      const inner = cm[2] || '';
      const rAttr = (attrs.match(/r="([^"]+)"/) || [])[1];
      const tAttr = (attrs.match(/t="([^"]+)"/) || [])[1];
      let val = '';
      if (tAttr === 'inlineStr') {
        const t = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        val = t ? unescapeXml(t[1]) : '';
      } else {
        const v = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        val = v ? v[1] : '';
        if (tAttr === 's') val = shared[Number(val)] ?? '';
        else val = unescapeXml(val);
      }
      const idx = rAttr ? colToIndex(rAttr) : cells.length;
      cells[idx] = val;
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = '';
    rows.push(cells);
  }
  const cleaned = rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  const headers = (cleaned.shift() || []).map((h) => String(h).trim());
  return { headers, rows: cleaned };
}

export async function parseXLSX(arrayBuffer) {
  const files = await readZip(arrayBuffer);
  const dec = new TextDecoder();
  const shared = files['xl/sharedStrings.xml'] ? parseSharedStrings(dec.decode(files['xl/sharedStrings.xml'])) : [];
  const sheetName =
    Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d*\.xml$/i.test(n)).sort()[0] ||
    Object.keys(files).find((n) => /^xl\/worksheets\/.*\.xml$/i.test(n));
  if (!sheetName) throw new Error('No worksheet found in the file');
  return parseSheet(dec.decode(files[sheetName]), shared);
}

// ----------------------------------------------------------------- coercion
export function coerceDate(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) { // Excel serial number
    const n = Number(s);
    if (n >= 20000 && n <= 80000) {
      const d = new Date(Math.round((n - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    }
    return null;
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{2,4})$/);
  if (m) { let yr = Number(m[3]); if (yr < 100) yr += 2000; return `${yr}-${String(+m[1]).padStart(2, '0')}-${String(+m[2]).padStart(2, '0')}`; }
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  m = s.toLowerCase().match(/^([a-z]{3,})\s+(\d{1,2}),?\s*(\d{4})?$/);
  if (m && months[m[1].slice(0, 3)]) {
    const yr = m[3] ? +m[3] : new Date().getFullYear();
    return `${yr}-${String(months[m[1].slice(0, 3)]).padStart(2, '0')}-${String(+m[2]).padStart(2, '0')}`;
  }
  return null;
}

export function coercePriority(v) {
  const s = String(v ?? '').trim().toLowerCase();
  const d = s.match(/[1-4]/);
  if (d) return Number(d[0]);
  if (/urgent|critical|highest/.test(s)) return 1;
  if (/high/.test(s)) return 2;
  if (/med/.test(s)) return 2;
  if (/low/.test(s)) return 3;
  return 4;
}

export function matchAccount(value, accounts) {
  const norm = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!norm) return null;
  for (const a of accounts) {
    if (a.id.toLowerCase() === norm) return a.id;
    if (a.name.toLowerCase().replace(/[^a-z0-9]/g, '') === norm) return a.id;
    if ((a.aliases || []).some((al) => String(al).toLowerCase().replace(/[^a-z0-9]/g, '') === norm)) return a.id;
  }
  return null;
}

const FIELD_ALIASES = {
  title: ['title', 'task', 'item', 'name', 'description', 'itemname', 'product', 'itemdescription', 'items'],
  account: ['account', 'retailer', 'customer', 'channel'],
  due: ['due', 'duedate', 'date', 'deadline'],
  priority: ['priority', 'p', 'prio'],
  category: ['category', 'type', 'dept', 'department'],
  tags: ['tags', 'tag', 'labels', 'label'],
  notes: ['notes', 'note', 'details', 'comment', 'comments'],
  status: ['status'],
  recurrence: ['recurrence', 'repeat', 'recurring'],
  links: ['link', 'links', 'url', 'urls'],
};

/**
 * Map parsed sheet rows to task partials.
 * @param mode '__column__' to read the Account column, '' for none, or an account id to force all.
 */
export function mapRowsToTasks({ headers, rows }, { accounts = [], mode = '__column__' } = {}) {
  const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const idx = {};
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const f in FIELD_ALIASES) if (idx[f] == null && FIELD_ALIASES[f].includes(n)) idx[f] = i;
  });
  const RECUR = new Set(['none', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly']);
  const STAT = new Set(['todo', 'doing', 'done']);
  const tasks = [];
  let skipped = 0;
  const unmatched = new Set();
  for (const r of rows) {
    const get = (f) => (idx[f] != null ? String(r[idx[f]] ?? '').trim() : '');
    const title = get('title');
    if (!title) { skipped++; continue; }
    let accountId = null;
    if (mode === '__column__') {
      const v = get('account');
      if (v) { accountId = matchAccount(v, accounts); if (!accountId) unmatched.add(v); }
    } else {
      accountId = mode || null;
    }
    const tags = get('tags') ? get('tags').split(/[,|;]/).map((s) => s.trim().replace(/^#/, '').toLowerCase()).filter(Boolean) : [];
    const links = get('links') ? get('links').split(/[\s,]+/).filter(Boolean).map((u) => ({ id: 'lnk-' + Math.random().toString(36).slice(2, 8), label: u, url: u })) : [];
    const status = STAT.has(get('status').toLowerCase()) ? get('status').toLowerCase() : 'todo';
    const recurrence = RECUR.has(get('recurrence').toLowerCase()) ? get('recurrence').toLowerCase() : 'none';
    tasks.push({
      title, accountId, due: coerceDate(get('due')), priority: coercePriority(get('priority')),
      category: get('category') || null, tags, notes: get('notes') || '', status, recurrence, links, subtasks: [],
    });
  }
  return { tasks, total: rows.length, skipped, unmatchedAccounts: [...unmatched] };
}
