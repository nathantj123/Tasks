// store.js — single source of truth: state, persistence, CRUD, selectors.
// Persists to localStorage so data stays private on the user's device.
import { todayStr, addDays } from './dates.js';
import { nextDue } from './recur.js';

const STORAGE_KEY = 'rtm:data:v2';
const SCHEMA = 2;

const uid = () =>
  (globalThis.crypto?.randomUUID?.() ??
    'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

export const PRIORITIES = {
  1: { label: 'P1 · Urgent', short: 'P1' },
  2: { label: 'P2 · High', short: 'P2' },
  3: { label: 'P3 · Medium', short: 'P3' },
  4: { label: 'P4 · Normal', short: 'P4' },
};

export const STATUSES = {
  todo: { label: 'To do' },
  doing: { label: 'In progress' },
  done: { label: 'Done' },
};

const DEFAULT_ACCOUNTS = [
  { id: 'walmart', name: 'Walmart', color: '#0071dc', aliases: ['wmt', 'wm'] },
  { id: 'sams', name: "Sam's Club", color: '#0d9488', aliases: ['sam', 'sams', 'sc'] },
  { id: 'target', name: 'Target', color: '#e11d48', aliases: ['tgt', 'tj'] },
  { id: 'costco', name: 'Costco', color: '#6d28d9', aliases: ['cost', 'cstco', 'cc'] },
];

const DEFAULT_CATEGORIES = [
  'Line Review / Modular',
  'Promo / Deal',
  'Item Setup / New Item',
  'Forecast / Replenishment',
  'Supply Chain / Fill Rate',
  'Deductions / Chargebacks',
  'Data / Scorecard',
  'Buyer Meeting',
  'Samples / Demo / Roadshow',
  'Pricing / Cost Change',
  'Marketing / Content',
  'Admin / Internal',
];

let db = blankDB();
const listeners = new Set();

function blankDB() {
  return {
    schema: SCHEMA,
    accounts: DEFAULT_ACCOUNTS.map((a) => ({ ...a })),
    categories: [...DEFAULT_CATEGORIES],
    tasks: [],
    settings: { theme: 'system' },
  };
}

// ---- persistence ---------------------------------------------------------
export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      db = blankDB();
      seedSampleData();
      save();
      return;
    }
    const parsed = JSON.parse(raw);
    db = normalize(parsed);
  } catch (err) {
    console.error('Failed to load data, starting fresh:', err);
    db = blankDB();
  }
}

function normalize(parsed) {
  const base = blankDB();
  return {
    schema: SCHEMA,
    accounts: Array.isArray(parsed.accounts) && parsed.accounts.length ? parsed.accounts : base.accounts,
    categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : base.categories,
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks.map(normalizeTask) : [],
    settings: { ...base.settings, ...(parsed.settings || {}) },
  };
}

function normalizeTask(t) {
  return {
    id: t.id || uid(),
    title: t.title || '(untitled)',
    notes: t.notes || '',
    accountId: t.accountId ?? null,
    category: t.category ?? null,
    tags: Array.isArray(t.tags) ? t.tags : [],
    priority: [1, 2, 3, 4].includes(t.priority) ? t.priority : 4,
    due: t.due || null,
    status: t.status in STATUSES ? t.status : 'todo',
    recurrence: t.recurrence || 'none',
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
    links: Array.isArray(t.links) ? t.links : [],
    createdAt: t.createdAt || new Date().toISOString(),
    updatedAt: t.updatedAt || new Date().toISOString(),
    completedAt: t.completedAt || null,
  };
}

export function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Save failed (storage full or blocked):', err);
  }
}

// ---- pub/sub -------------------------------------------------------------
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  save();
  for (const fn of listeners) fn();
}

// ---- accessors -----------------------------------------------------------
export const getAccounts = () => db.accounts;
export const getAccount = (id) => db.accounts.find((a) => a.id === id) || null;
export const getCategories = () => db.categories;
export const getSettings = () => db.settings;
export const getAllTasks = () => db.tasks;

export function getTask(id) {
  return db.tasks.find((t) => t.id === id) || null;
}

export function setSetting(key, value) {
  db.settings[key] = value;
  emit();
}

// ---- task CRUD -----------------------------------------------------------
export function addTask(partial) {
  const now = new Date().toISOString();
  const task = normalizeTask({ ...partial, id: uid(), createdAt: now, updatedAt: now });
  db.tasks.push(task);
  emit();
  return task;
}

/** Add many tasks at once (e.g. from a template) with a single save/render. */
export function addTasks(partials) {
  const now = new Date().toISOString();
  const created = partials.map((p) => normalizeTask({ ...p, id: uid(), createdAt: now, updatedAt: now }));
  db.tasks.push(...created);
  emit();
  return created;
}

export function updateTask(id, patch) {
  const t = getTask(id);
  if (!t) return null;
  Object.assign(t, patch, { updatedAt: new Date().toISOString() });
  emit();
  return t;
}

export function deleteTask(id) {
  db.tasks = db.tasks.filter((t) => t.id !== id);
  emit();
}

/**
 * Set status. Completing a recurring task spawns the next occurrence and
 * resets the current one back to its template (so history isn't duplicated;
 * we instead roll the same task forward — matching Todoist's behavior).
 */
export function setStatus(id, status) {
  const t = getTask(id);
  if (!t) return;
  if (status === 'done' && t.recurrence !== 'none') {
    const upcoming = nextDue(t.due, t.recurrence);
    t.due = upcoming;
    t.status = 'todo';
    t.subtasks = t.subtasks.map((s) => ({ ...s, done: false }));
    t.updatedAt = new Date().toISOString();
  } else {
    t.status = status;
    t.completedAt = status === 'done' ? new Date().toISOString() : null;
    t.updatedAt = new Date().toISOString();
  }
  emit();
}

export function addSubtask(taskId, title) {
  const t = getTask(taskId);
  if (!t || !title.trim()) return;
  t.subtasks.push({ id: uid(), title: title.trim(), done: false });
  t.updatedAt = new Date().toISOString();
  emit();
}

export function toggleSubtask(taskId, subId) {
  const t = getTask(taskId);
  const s = t?.subtasks.find((x) => x.id === subId);
  if (s) { s.done = !s.done; emit(); }
}

export function deleteSubtask(taskId, subId) {
  const t = getTask(taskId);
  if (t) { t.subtasks = t.subtasks.filter((x) => x.id !== subId); emit(); }
}

// ---- accounts ------------------------------------------------------------
const ACCOUNT_COLORS = ['#0071dc', '#0d9488', '#e11d48', '#6d28d9', '#ea580c', '#0891b2', '#16a34a', '#db2777', '#2563eb', '#ca8a04', '#9333ea', '#0ea5e9'];

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
function uniqueAccountId(name) {
  const base = slugify(name) || 'account';
  let id = base, i = 2;
  while (getAccount(id)) id = `${base}-${i++}`;
  return id;
}
const parseAliases = (a) =>
  Array.isArray(a) ? a.map((x) => String(x).toLowerCase().trim()).filter(Boolean)
    : String(a || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

export function upsertAccount(acc) {
  const existing = getAccount(acc.id);
  if (existing) Object.assign(existing, acc);
  else db.accounts.push({ aliases: [], ...acc, id: acc.id || uid() });
  emit();
}

export function addAccount({ name, color, aliases } = {}) {
  const clean = (name || '').trim();
  if (!clean) return null;
  const acc = {
    id: uniqueAccountId(clean),
    name: clean,
    color: color || ACCOUNT_COLORS[db.accounts.length % ACCOUNT_COLORS.length],
    aliases: parseAliases(aliases),
  };
  db.accounts.push(acc);
  emit();
  return acc;
}

export function updateAccount(id, { name, color, aliases } = {}) {
  const a = getAccount(id);
  if (!a) return null;
  if (name != null && name.trim()) a.name = name.trim();
  if (color) a.color = color;
  if (aliases != null) a.aliases = parseAliases(aliases);
  emit();
  return a;
}

/** Remove an account; any tasks assigned to it fall back to "No account". Returns count moved. */
export function deleteAccount(id) {
  if (!getAccount(id)) return 0;
  let moved = 0;
  for (const t of db.tasks) if (t.accountId === id) { t.accountId = null; moved++; }
  db.accounts = db.accounts.filter((x) => x.id !== id);
  emit();
  return moved;
}

// ---- categories ----------------------------------------------------------
export function addCategory(name) {
  const c = (name || '').trim();
  if (c && !db.categories.includes(c)) { db.categories.push(c); emit(); }
}
export function renameCategory(oldName, newName) {
  const nn = (newName || '').trim();
  if (!nn) return;
  const i = db.categories.indexOf(oldName);
  if (i >= 0) db.categories[i] = nn;
  for (const t of db.tasks) if (t.category === oldName) t.category = nn;
  emit();
}
export function deleteCategory(name) {
  db.categories = db.categories.filter((c) => c !== name);
  emit();
}

// ---- selectors -----------------------------------------------------------
export function accountStats(accountId, today = todayStr()) {
  const list = db.tasks.filter((t) => t.accountId === accountId && t.status !== 'done');
  return {
    open: list.length,
    overdue: list.filter((t) => t.due && t.due < today).length,
    dueThisWeek: list.filter((t) => t.due && t.due >= today && t.due <= addDays(today, 6)).length,
  };
}

export function counts(today = todayStr()) {
  const active = db.tasks.filter((t) => t.status !== 'done');
  return {
    today: active.filter((t) => t.due && t.due <= today).length, // overdue rolls into Today
    overdue: active.filter((t) => t.due && t.due < today).length,
    upcoming: active.filter((t) => t.due && t.due > today && t.due <= addDays(today, 7)).length,
    all: active.length,
    completed: db.tasks.filter((t) => t.status === 'done').length,
  };
}

// ---- import / export -----------------------------------------------------
export function exportJSON() {
  return JSON.stringify(db, null, 2);
}

export function importJSON(jsonStr, mode = 'replace') {
  const parsed = JSON.parse(jsonStr);
  const incoming = normalize(parsed);
  if (mode === 'merge') {
    const existingIds = new Set(db.tasks.map((t) => t.id));
    for (const t of incoming.tasks) if (!existingIds.has(t.id)) db.tasks.push(t);
    // union categories
    for (const c of incoming.categories) if (!db.categories.includes(c)) db.categories.push(c);
  } else {
    db = incoming;
  }
  emit();
}

export function resetAll() {
  db = blankDB();
  seedSampleData();
  emit();
}

export function clearSampleData() {
  db.tasks = [];
  emit();
}

// ---- sample data ---------------------------------------------------------
function seedSampleData() {
  const t = todayStr();
  const samples = [
    { title: 'Submit Q3 promo plan', accountId: 'walmart', category: 'Promo / Deal', tags: ['promo', 'q3'], priority: 1, due: addDays(t, -2), recurrence: 'none',
      notes: 'Upload deal sheet to the promo portal and confirm funding with the buyer.',
      subtasks: [['Finalize price points', true], ['Confirm ad dates', false], ['Get internal margin sign-off', false]] },
    { title: 'Pull weekly Retail Link scorecard', accountId: 'walmart', category: 'Data / Scorecard', tags: ['data'], priority: 3, due: t, recurrence: 'weekly' },
    { title: 'Item setup — new 12oz SKU', accountId: 'sams', category: 'Item Setup / New Item', tags: ['newitem'], priority: 2, due: addDays(t, 1), recurrence: 'none',
      subtasks: [['Complete item form', false], ['Submit images & nutrition', false]] },
    { title: 'MVM / roadshow recap deck', accountId: 'sams', category: 'Samples / Demo / Roadshow', tags: ['roadshow'], priority: 2, due: addDays(t, 3) },
    { title: 'Line review prep — modular', accountId: 'target', category: 'Line Review / Modular', tags: ['linereview'], priority: 1, due: addDays(t, 5),
      notes: 'Build the category story and assortment recommendation for the buyer meeting.' },
    { title: 'Resolve open deductions', accountId: 'target', category: 'Deductions / Chargebacks', tags: ['finance'], priority: 2, due: addDays(t, -1) },
    { title: 'Costco roadshow logistics', accountId: 'costco', category: 'Samples / Demo / Roadshow', tags: ['roadshow'], priority: 2, due: addDays(t, 8) },
    { title: 'Submit cost change request', accountId: 'costco', category: 'Pricing / Cost Change', tags: ['pricing'], priority: 3, due: addDays(t, 2) },
    { title: 'Update rolling forecast', accountId: null, category: 'Forecast / Replenishment', tags: ['forecast'], priority: 3, due: addDays(t, 4), recurrence: 'monthly' },
    { title: 'Weekly internal account review', accountId: null, category: 'Admin / Internal', tags: ['internal'], priority: 4, due: addDays(t, 6), recurrence: 'weekly' },
  ];
  for (const s of samples) {
    const subtasks = (s.subtasks || []).map(([title, done]) => ({ id: uid(), title, done }));
    addTaskSilently({ ...s, subtasks });
  }
}

function addTaskSilently(partial) {
  const now = new Date().toISOString();
  db.tasks.push(normalizeTask({ ...partial, id: uid(), createdAt: now, updatedAt: now }));
}
