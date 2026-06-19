// app.js — controller: routing, rendering, events, modal, data I/O.
import * as store from './store.js';
import { parseQuickAdd } from './nlp.js';
import { todayStr, ymOf, addMonthYM } from './dates.js';
import { getTemplate, instantiateTemplate } from './templates.js';
import { buildICS } from './ics.js';
import { parseCSV, parseXLSX, mapRowsToTasks } from './sheet.js';
import {
  renderMain, renderSidebar, renderBottomNav, taskModalHTML, settingsModalHTML, templateApplyModalHTML,
  accountModalHTML, importPreviewModalHTML,
} from './views.js';

let pendingImport = null; // parsed { headers, rows } awaiting confirmation

const ctx = { route: ['dashboard'], search: '', boardFilter: '', today: todayStr(), calMonth: ymOf(todayStr()) };
let modalDraft = null;     // task object being edited in the modal, or null
let modalMode = null;      // 'task' | 'settings' | null
let dragId = null;

const $ = (sel) => document.querySelector(sel);

// ---------------------------------------------------------------- routing
function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  ctx.route = hash ? hash.split('/').filter(Boolean) : ['dashboard'];
  if (!ctx.route.length) ctx.route = ['dashboard'];
}

function go(route) { location.hash = '#/' + route; }

// ---------------------------------------------------------------- render
function render() {
  ctx.today = todayStr();
  $('#sidebar').innerHTML = renderSidebar(ctx);
  $('#view').innerHTML = renderMain(ctx);
  $('#bottomnav').innerHTML = renderBottomNav(ctx);
}

// ---------------------------------------------------------------- theme
function applyTheme() {
  const t = store.getSettings().theme || 'system';
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const cur = store.getSettings().theme || 'system';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  store.setSetting('theme', next);
  applyTheme();
  toast(`Theme: ${next}`);
}

// ---------------------------------------------------------------- toasts
function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); }, 2500);
}

// ---------------------------------------------------------------- quick add
function handleQuickAdd(e) {
  e.preventDefault();
  const input = $('#quickadd-input');
  const text = input.value.trim();
  if (!text) return;
  const parsed = parseQuickAdd(text, { accounts: store.getAccounts(), today: ctx.today });
  if (!parsed.title) { toast('Add a task description'); return; }
  store.addTask({ ...parsed, status: 'todo' });
  input.value = '';
  input.focus();
  toast('Task added');
}

// ---------------------------------------------------------------- search
let searchTimer = null;
function handleSearch(e) {
  clearTimeout(searchTimer);
  const v = e.target.value;
  searchTimer = setTimeout(() => { ctx.search = v; render(); }, 150);
}

// ---------------------------------------------------------------- modal
function newDraft() {
  return { id: '', title: '', notes: '', accountId: '', category: '', tags: [], priority: 4, due: '', status: 'todo', recurrence: 'none', subtasks: [], links: [] };
}
function openTaskModal(task) {
  modalMode = 'task';
  modalDraft = task ? structuredClone(task) : newDraft();
  renderModal();
}
function openNewTaskOnDay(date) {
  modalMode = 'task';
  modalDraft = { ...newDraft(), due: date };
  renderModal();
}
function openTemplateModal(tpl) {
  modalMode = 'template';
  $('#modal-root').innerHTML = `<div class="modal-overlay" data-overlay>${templateApplyModalHTML(tpl, store.getAccounts(), ctx.today)}</div>`;
  document.body.classList.add('modal-open');
}
function openAccountModal(acc) {
  modalMode = 'account';
  const data = acc ? { ...acc, taskCount: store.getAllTasks().filter((t) => t.accountId === acc.id).length } : {};
  $('#modal-root').innerHTML = `<div class="modal-overlay" data-overlay>${accountModalHTML(data)}</div>`;
  document.body.classList.add('modal-open');
  const n = $('#acc-name'); if (n) n.focus();
}
function openImportModal(parse) {
  modalMode = 'import';
  $('#modal-root').innerHTML = `<div class="modal-overlay" data-overlay>${importPreviewModalHTML(parse, store.getAccounts())}</div>`;
  document.body.classList.add('modal-open');
}
async function handleSheetFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      pendingImport = await parseXLSX(await file.arrayBuffer());
    } else {
      pendingImport = parseCSV(await file.text());
    }
    if (!pendingImport.headers.length || !pendingImport.rows.length) { toast('No rows found in file'); return; }
    openImportModal(pendingImport);
  } catch (err) {
    alert('Could not read that file: ' + err.message + '\n\nTip: in Excel use “Save As → CSV” if .xlsx import fails.');
  } finally {
    e.target.value = '';
  }
}
function downloadTemplate() {
  const csv = [
    'Title,Account,Due,Priority,Category,Tags,Notes,Recurrence',
    'Submit promo plan,Walmart,2026-07-01,1,Promo / Deal,promo|q3,Upload to portal,none',
    'Pull weekly scorecard,Walmart,2026-06-22,3,Data / Scorecard,scorecard,,weekly',
    'New item setup,Internal,2026-07-10,2,Item Setup / New Item,newitem,,none',
  ].join('\n');
  download('retail-tasks-import-template.csv', csv, 'text/csv');
  toast('Template downloaded');
}
function openSettings() {
  modalMode = 'settings';
  $('#modal-root').innerHTML = `<div class="modal-overlay" data-overlay>${settingsModalHTML()}</div>`;
  document.body.classList.add('modal-open');
}
function renderModal() {
  $('#modal-root').innerHTML = `<div class="modal-overlay" data-overlay>${taskModalHTML(modalDraft)}</div>`;
  document.body.classList.add('modal-open');
  const titleInput = $('#task-form [name="title"]');
  if (titleInput) titleInput.focus();
}
function closeModal() {
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
  modalMode = null; modalDraft = null;
}
function syncFormToDraft() {
  const f = $('#task-form');
  if (!f || !modalDraft) return;
  // Access by [name=...] rather than f.fieldName: the latter collides with
  // built-in element properties (e.g. f.title is the title attribute).
  const g = (name) => f.querySelector(`[name="${name}"]`);
  modalDraft.title = g('title').value;
  modalDraft.notes = g('notes').value;
  modalDraft.accountId = g('accountId').value || null;
  modalDraft.category = g('category').value.trim() || null;
  modalDraft.priority = Number(g('priority').value) || 4;
  modalDraft.due = g('due').value || null;
  modalDraft.recurrence = g('recurrence').value;
  modalDraft.status = g('status').value;
  modalDraft.tags = g('tags').value.split(',').map((s) => s.trim().replace(/^#/, '').toLowerCase()).filter(Boolean);
}
function saveModal() {
  syncFormToDraft();
  if (!modalDraft.title.trim()) { toast('Title is required'); return; }
  if (modalDraft.id) {
    const { id, ...patch } = modalDraft;
    store.updateTask(id, patch);
    toast('Saved');
  } else {
    const { id, ...rest } = modalDraft;
    store.addTask(rest);
    toast('Task added');
  }
  closeModal();
}

// ---------------------------------------------------------------- data I/O
function exportJSON() {
  download(`retail-tasks-backup-${ctx.today}.json`, store.exportJSON(), 'application/json');
  toast('Backup exported');
}
function exportCSV() {
  const cols = ['title', 'accountId', 'category', 'priority', 'due', 'status', 'recurrence', 'tags', 'notes'];
  const rows = [cols.join(',')];
  for (const t of store.getAllTasks()) {
    const vals = cols.map((c) => {
      let v = c === 'tags' ? (t.tags || []).join('|') : t[c];
      v = v == null ? '' : String(v);
      return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    });
    rows.push(vals.join(','));
  }
  download(`retail-tasks-${ctx.today}.csv`, rows.join('\n'), 'text/csv');
  toast('CSV exported');
}
function exportICS() {
  const ics = buildICS(store.getAllTasks(), {
    accountName: (id) => store.getAccount(id)?.name || null,
    calName: 'Retail Tasks',
  });
  download(`retail-tasks-${ctx.today}.ics`, ics, 'text/calendar');
  toast('Calendar (.ics) exported');
}
function download(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importData() { $('#import-file').click(); }
function handleImportFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const merge = confirm('Import backup:\n\nOK = MERGE into current data\nCancel = REPLACE everything');
      if (!merge && !confirm('Replace ALL current data? This cannot be undone.')) return;
      store.importJSON(reader.result, merge ? 'merge' : 'replace');
      toast('Import complete');
      if (modalMode === 'settings') closeModal();
    } catch (err) {
      alert('Could not import file: ' + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

// ---------------------------------------------------------------- reminders
function enableNotifs() {
  if (!('Notification' in window)) { toast('Notifications not supported'); return; }
  Notification.requestPermission().then((p) => {
    if (p === 'granted') { store.setSetting('notifs', true); toast('Reminders on'); checkReminders(true); }
    else toast('Permission denied');
  });
}
function checkReminders(force = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const last = localStorage.getItem('rtm:lastNotif');
  if (!force && last === ctx.today) return;
  const c = store.counts(ctx.today);
  const due = c.today; // overdue + due today
  if (due > 0) {
    new Notification(`${due} task${due > 1 ? 's' : ''} due`, {
      body: c.overdue > 0 ? `${c.overdue} overdue · ${due - c.overdue} due today` : 'Due today',
      tag: 'rtm-daily',
    });
    localStorage.setItem('rtm:lastNotif', ctx.today);
  }
}

// ---------------------------------------------------------------- click dispatch
function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const taskEl = el.closest('[data-id]');
  const id = taskEl?.dataset.id;

  switch (action) {
    case 'toggle-done': {
      const t = store.getTask(id);
      store.setStatus(id, t.status === 'done' ? 'todo' : 'done');
      break;
    }
    case 'cycle-status': {
      const t = store.getTask(id);
      const next = { todo: 'doing', doing: 'done', done: 'todo' }[t.status];
      store.setStatus(id, next);
      break;
    }
    case 'edit': openTaskModal(store.getTask(id)); break;
    case 'delete':
      if (confirm('Delete this task?')) { store.deleteTask(id); toast('Deleted'); }
      break;
    case 'goto': go(el.dataset.route); break;
    case 'filter-tag': e.stopPropagation(); go('tag/' + encodeURIComponent(el.dataset.tag)); break;
    case 'board-filter': ctx.boardFilter = el.dataset.acct || ''; render(); break;
    case 'focus-quickadd': $('#quickadd-input').focus(); window.scrollTo(0, 0); break;
    case 'export': exportJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'export-ics': exportICS(); break;
    case 'import': importData(); break;
    // calendar
    case 'cal-prev': ctx.calMonth = addMonthYM(ctx.calMonth, -1); render(); break;
    case 'cal-next': ctx.calMonth = addMonthYM(ctx.calMonth, 1); render(); break;
    case 'cal-today': ctx.calMonth = ymOf(ctx.today); render(); break;
    case 'new-on-day': openNewTaskOnDay(el.dataset.date); break;
    // templates
    case 'use-template': { const tpl = getTemplate(el.dataset.tpl); if (tpl) openTemplateModal(tpl); break; }
    // accounts & categories
    case 'add-account': openAccountModal(null); break;
    case 'edit-account': openAccountModal(store.getAccount(id || el.dataset.id)); break;
    case 'pick-color': { const c = $('#acc-color'); if (c) c.value = el.dataset.color; break; }
    case 'save-account': {
      const name = $('#acc-name').value.trim();
      if (!name) { toast('Name is required'); break; }
      const accId = $('#acc-id').value;
      const patch = { name, color: $('#acc-color').value, aliases: $('#acc-aliases').value };
      if (accId) { store.updateAccount(accId, patch); toast('Account updated'); }
      else { store.addAccount(patch); toast('Account added'); }
      closeModal();
      break;
    }
    case 'delete-account': {
      const accId = el.dataset.id;
      const n = store.getAllTasks().filter((t) => t.accountId === accId).length;
      if (confirm(`Delete this account?${n ? `\n\n${n} task(s) will move to “No account”.` : ''}`)) {
        store.deleteAccount(accId);
        closeModal();
        if (ctx.route[0] === 'account') go('manage');
        toast('Account removed');
      }
      break;
    }
    case 'add-category': { const v = prompt('New category name'); if (v) { store.addCategory(v); toast('Category added'); } break; }
    case 'rename-category': { const v = prompt('Rename category', el.dataset.cat); if (v && v !== el.dataset.cat) { store.renameCategory(el.dataset.cat, v); toast('Category renamed'); } break; }
    case 'delete-category': if (confirm(`Delete category “${el.dataset.cat}”? Tasks keep their current value.`)) { store.deleteCategory(el.dataset.cat); toast('Category deleted'); } break;
    // spreadsheet import
    case 'import-sheet': $('#sheet-file').click(); break;
    case 'download-template': downloadTemplate(); break;
    case 'import-confirm': {
      const mode = $('#import-account').value;
      const { tasks, skipped } = mapRowsToTasks(pendingImport, { accounts: store.getAccounts(), mode });
      if (!tasks.length) { toast('No valid rows to import'); break; }
      store.addTasks(tasks);
      pendingImport = null;
      closeModal();
      toast(`Imported ${tasks.length} item${tasks.length > 1 ? 's' : ''}${skipped ? ` (skipped ${skipped})` : ''}`);
      break;
    }
    case 'apply-template': {
      const tpl = getTemplate(document.querySelector('#tpl-id').value);
      const accountId = document.querySelector('#tpl-account').value || null;
      const anchor = document.querySelector('#tpl-anchor').value || ctx.today;
      const created = store.addTasks(instantiateTemplate(tpl, { accountId, anchor }));
      closeModal();
      toast(`Added ${created.length} tasks`);
      break;
    }
    case 'open-settings': openSettings(); break;
    case 'enable-notifs': enableNotifs(); break;
    case 'set-theme': store.setSetting('theme', el.dataset.theme); applyTheme(); toast(`Theme: ${el.dataset.theme}`); break;
    case 'clear-samples':
      if (confirm('Remove all tasks? Accounts and categories are kept.')) { store.clearSampleData(); closeModal(); toast('Tasks cleared'); }
      break;
    case 'reset-all':
      if (confirm('Reset EVERYTHING back to fresh sample data?')) { store.resetAll(); closeModal(); toast('Reset complete'); }
      break;
    // modal
    case 'modal-close': closeModal(); break;
    case 'modal-save': saveModal(); break;
    case 'modal-delete':
      if (confirm('Delete this task?')) { store.deleteTask(modalDraft.id); closeModal(); toast('Deleted'); }
      break;
    case 'modal-sub-toggle': {
      const sid = el.closest('[data-sub]').dataset.sub;
      const s = modalDraft.subtasks.find((x) => x.id === sid);
      if (s) s.done = !s.done;
      syncFormToDraft(); renderModal();
      break;
    }
    case 'modal-sub-del': {
      const sid = el.closest('[data-sub]').dataset.sub;
      modalDraft.subtasks = modalDraft.subtasks.filter((x) => x.id !== sid);
      syncFormToDraft(); renderModal();
      break;
    }
    case 'add-link': {
      const label = document.querySelector('#link-label').value.trim();
      const url = document.querySelector('#link-url').value.trim();
      if (!url) { toast('Enter a URL'); break; }
      syncFormToDraft();
      modalDraft.links = modalDraft.links || [];
      modalDraft.links.push({ id: 'lnk-' + Math.random().toString(36).slice(2, 8), label: label || url, url });
      renderModal();
      const li = document.querySelector('#link-label'); if (li) li.focus();
      break;
    }
    case 'del-link': {
      const lid = el.closest('[data-link]').dataset.link;
      modalDraft.links = (modalDraft.links || []).filter((x) => x.id !== lid);
      syncFormToDraft(); renderModal();
      break;
    }
    case 'menu-toggle': document.body.classList.toggle('nav-open'); break;
    case 'theme-toggle': cycleTheme(); break;
  }
}

// ---------------------------------------------------------------- keyboard
function onKeydown(e) {
  if (e.key === 'Escape') {
    if (modalMode) { closeModal(); return; }
    if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open');
    if (ctx.search) { $('#search-input').value = ''; ctx.search = ''; render(); }
    return;
  }
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey;
  if (typing || modalMode) return;
  if (e.key === 'q') { e.preventDefault(); $('#quickadd-input').focus(); }
  else if (e.key === 'n') { e.preventDefault(); openTaskModal(null); }
  else if (e.key === '/') { e.preventDefault(); $('#search-input').focus(); }
}

// ---------------------------------------------------------------- drag & drop (board)
function onDragStart(e) {
  const card = e.target.closest('.task--board');
  if (!card) return;
  dragId = card.dataset.id;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}
function onDragOver(e) {
  const list = e.target.closest('.board__list');
  if (!list) return;
  e.preventDefault();
  document.querySelectorAll('.board__list.over').forEach((n) => n.classList.remove('over'));
  list.classList.add('over');
}
function onDrop(e) {
  const list = e.target.closest('.board__list');
  if (!list || !dragId) return;
  e.preventDefault();
  store.setStatus(dragId, list.dataset.status);
  dragId = null;
}
function onDragEnd() {
  document.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging'));
  document.querySelectorAll('.over').forEach((n) => n.classList.remove('over'));
}

// ---------------------------------------------------------------- service worker
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW failed:', err));
}

// ---------------------------------------------------------------- nav close on link click (mobile drawer)
function onNavClick(e) {
  const link = e.target.closest('[data-nav]');
  if (link) { ctx.search = ''; $('#search-input').value = ''; document.body.classList.remove('nav-open'); }
}

// ---------------------------------------------------------------- init
function init() {
  store.load();
  applyTheme();
  parseRoute();
  store.subscribe(render);
  render();

  $('#quickadd-form').addEventListener('submit', handleQuickAdd);
  $('#search-input').addEventListener('input', handleSearch);
  $('#import-file').addEventListener('change', handleImportFile);
  $('#sheet-file').addEventListener('change', handleSheetFile);
  document.addEventListener('click', onClick);
  document.addEventListener('click', onNavClick);
  document.addEventListener('keydown', onKeydown);
  $('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));

  // modal: overlay click + Enter handling
  $('#modal-root').addEventListener('click', (e) => { if (e.target.dataset.overlay !== undefined) closeModal(); });
  $('#modal-root').addEventListener('submit', (e) => e.preventDefault()); // never reload on Enter
  $('#modal-root').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'sub-input') {
      e.preventDefault();
      const v = e.target.value.trim();
      if (v) {
        syncFormToDraft();
        modalDraft.subtasks.push({ id: 'sub-' + Math.random().toString(36).slice(2, 8), title: v, done: false });
        renderModal();
        const si = $('#sub-input'); if (si) si.focus();
      }
    } else if (e.target.id === 'link-url' || e.target.id === 'link-label') {
      e.preventDefault();
      document.querySelector('[data-action="add-link"]')?.click();
    }
  });

  // board drag and drop
  const view = $('#view');
  view.addEventListener('dragstart', onDragStart);
  view.addEventListener('dragover', onDragOver);
  view.addEventListener('drop', onDrop);
  view.addEventListener('dragend', onDragEnd);

  window.addEventListener('hashchange', () => { parseRoute(); render(); window.scrollTo(0, 0); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && todayStr() !== ctx.today) render(); });

  registerSW();
  if (store.getSettings().notifs) setTimeout(() => checkReminders(), 1500);
}

document.addEventListener('DOMContentLoaded', init);
