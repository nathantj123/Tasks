// views.js — pure render functions returning HTML strings.
// All user-provided text is escaped via esc() to prevent injection.
import {
  getAccounts, getAccount, getCategories, getAllTasks, counts, accountStats,
  PRIORITIES, STATUSES,
} from './store.js';
import { RECURRENCE } from './recur.js';
import { TEMPLATES, getTemplate } from './templates.js';
import { todayStr, addDays, relativeDue, dueState, fromDateStr, weekdayLabel, shortDate,
  monthGrid, monthLabel, ymOf } from './dates.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Only allow safe link schemes; bare domains get https://. Blocks javascript:/data:. */
export function safeUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '#';
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '#'; // unknown/unsafe scheme
  return 'https://' + s;
}

function linkRows(links) {
  if (!links || !links.length) return '<li class="sub-empty">No links yet.</li>';
  return links.map((l) => `<li class="link-row" data-link="${esc(l.id)}">
    <a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer" class="link-row__a">${iconLink()}<span>${esc(l.label || l.url)}</span></a>
    <button type="button" class="icon-btn icon-btn--sm danger" data-action="del-link">${iconTrash()}</button>
  </li>`).join('');
}

// ---------- small components ----------
function priorityDot(p) {
  return `<span class="pdot pdot--${p}" title="${esc(PRIORITIES[p].label)}"></span>`;
}

function accountChip(accountId, { dot = false } = {}) {
  const a = getAccount(accountId);
  if (!a) return '';
  if (dot) return `<span class="acct-dot" style="--c:${esc(a.color)}"></span>`;
  return `<span class="chip chip--acct" style="--c:${esc(a.color)}">
    <span class="acct-dot" style="--c:${esc(a.color)}"></span>${esc(a.name)}</span>`;
}

function duePill(task, today) {
  if (!task.due) return '';
  const state = dueState(task.due, today);
  return `<span class="pill pill--${state}" title="Due ${esc(task.due)}">
    ${iconCal()} ${esc(relativeDue(task.due, today))}</span>`;
}

function tagChips(tags) {
  return (tags || []).map((t) => `<button class="tag" data-action="filter-tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join('');
}

function recurBadge(task) {
  if (!task.recurrence || task.recurrence === 'none') return '';
  const label = RECURRENCE.find((r) => r.id === task.recurrence)?.label || '';
  return `<span class="badge badge--recur" title="Repeats: ${esc(label)}">${iconRepeat()} ${esc(label)}</span>`;
}

function subtaskProgress(task) {
  const subs = task.subtasks || [];
  if (!subs.length) return '';
  const done = subs.filter((s) => s.done).length;
  return `<span class="badge" title="Subtasks">${iconCheck()} ${done}/${subs.length}</span>`;
}

function linkBadge(task) {
  const n = (task.links || []).length;
  return n ? `<span class="badge" title="${n} link${n > 1 ? 's' : ''}">${iconLink()} ${n}</span>` : '';
}

// ---------- task card ----------
export function taskCard(task, today = todayStr(), { board = false } = {}) {
  const done = task.status === 'done';
  const cls = ['task', `prio-${task.priority}`];
  if (done) cls.push('task--done');
  if (board) cls.push('task--board');
  const draggable = board ? 'draggable="true"' : '';
  const catLine = task.category ? `<span class="meta-cat">${esc(task.category)}</span>` : '';
  const statusBadge = !board && task.status === 'doing'
    ? `<span class="badge badge--doing">In progress</span>` : '';

  return `<article class="${cls.join(' ')}" data-id="${esc(task.id)}" ${draggable}>
    <button class="task__check" data-action="toggle-done" aria-label="Toggle complete">
      ${done ? iconCheckCircle() : iconCircle()}
    </button>
    <div class="task__body" data-action="edit">
      <div class="task__title">${priorityDot(task.priority)}<span>${esc(task.title)}</span></div>
      <div class="task__meta">
        ${accountChip(task.accountId)}
        ${duePill(task, today)}
        ${statusBadge}
        ${recurBadge(task)}
        ${subtaskProgress(task)}
        ${linkBadge(task)}
        ${catLine}
        ${tagChips(task.tags)}
      </div>
    </div>
    <div class="task__actions">
      ${board ? '' : `<button class="icon-btn icon-btn--sm" data-action="cycle-status" title="Move status">${iconFlow()}</button>`}
      <button class="icon-btn icon-btn--sm" data-action="edit" title="Edit">${iconEdit()}</button>
      <button class="icon-btn icon-btn--sm danger" data-action="delete" title="Delete">${iconTrash()}</button>
    </div>
  </article>`;
}

// ---------- sorting & filtering ----------
export function smartSort(a, b) {
  // due date asc (nulls last), then priority asc, then created asc
  const ad = a.due || '9999-99-99';
  const bd = b.due || '9999-99-99';
  if (ad !== bd) return ad < bd ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
}

function activeTasks() {
  return getAllTasks().filter((t) => t.status !== 'done');
}

// ---------- main view router ----------
export function renderMain(ctx) {
  if (ctx.search && ctx.search.trim()) return renderSearch(ctx);
  const [seg, arg] = ctx.route;
  switch (seg) {
    case 'dashboard': return renderDashboard(ctx);
    case 'today': return renderList(ctx, 'Today', todayList(ctx.today));
    case 'upcoming': return renderAgenda(ctx);
    case 'overdue': return renderList(ctx, 'Overdue', activeTasks().filter((t) => t.due && t.due < ctx.today).sort(smartSort));
    case 'all': return renderList(ctx, 'All tasks', activeTasks().slice().sort(smartSort));
    case 'completed': return renderCompleted(ctx);
    case 'board': return renderBoard(ctx);
    case 'calendar': return renderCalendar(ctx);
    case 'templates': return renderTemplates(ctx);
    case 'manage': return renderManage(ctx);
    case 'account': return renderAccount(ctx, arg);
    case 'category': return renderList(ctx, decodeURIComponent(arg || ''), activeTasks().filter((t) => t.category === decodeURIComponent(arg || '')).sort(smartSort));
    case 'tag': return renderList(ctx, `#${decodeURIComponent(arg || '')}`, activeTasks().filter((t) => (t.tags || []).includes(decodeURIComponent(arg || ''))).sort(smartSort));
    default: return renderDashboard(ctx);
  }
}

function todayList(today) {
  // Today view shows overdue + due-today (best-in-class convention).
  return activeTasks().filter((t) => t.due && t.due <= today).sort(smartSort);
}

// ---------- list ----------
function viewHeader(title, count, subtitle = '') {
  return `<div class="view-head">
    <div><h1 class="view-title">${esc(title)}</h1>${subtitle ? `<p class="view-sub">${esc(subtitle)}</p>` : ''}</div>
    <span class="view-count">${count}</span>
  </div>`;
}

function renderList(ctx, title, tasks, subtitle = '') {
  const body = tasks.length
    ? `<div class="task-list">${tasks.map((t) => taskCard(t, ctx.today)).join('')}</div>`
    : emptyState('All clear', 'No tasks here. Add one with the quick-add bar above.');
  return viewHeader(title, tasks.length, subtitle) + body;
}

// ---------- agenda (Upcoming, grouped by day) ----------
function renderAgenda(ctx) {
  const today = ctx.today;
  const horizon = addDays(today, 30);
  const tasks = activeTasks()
    .filter((t) => t.due && t.due >= today && t.due <= horizon)
    .sort(smartSort);

  const groups = new Map();
  for (const t of tasks) {
    if (!groups.has(t.due)) groups.set(t.due, []);
    groups.get(t.due).push(t);
  }
  let body = '';
  if (!groups.size) {
    body = emptyState('Nothing coming up', 'No tasks due in the next 30 days.');
  } else {
    for (const [date, items] of groups) {
      const rel = relativeDue(date, today);
      const full = `${weekdayLabel(date)} · ${shortDate(date)}`;
      body += `<div class="agenda-group">
        <div class="agenda-date"><span class="agenda-rel pill pill--${dueState(date, today)}">${esc(rel)}</span><span class="agenda-full">${esc(full)}</span></div>
        <div class="task-list">${items.map((t) => taskCard(t, today)).join('')}</div>
      </div>`;
    }
  }
  return viewHeader('Upcoming', tasks.length, 'Next 30 days, grouped by due date') + body;
}

// ---------- completed ----------
function renderCompleted(ctx) {
  const tasks = getAllTasks()
    .filter((t) => t.status === 'done')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const body = tasks.length
    ? `<div class="task-list">${tasks.map((t) => taskCard(t, ctx.today)).join('')}</div>`
    : emptyState('No completed tasks yet', 'Finished tasks will appear here.');
  return viewHeader('Completed', tasks.length) + body;
}

// ---------- search ----------
function renderSearch(ctx) {
  const q = ctx.search.trim().toLowerCase();
  const tasks = getAllTasks().filter((t) =>
    t.title.toLowerCase().includes(q) ||
    (t.notes || '').toLowerCase().includes(q) ||
    (t.category || '').toLowerCase().includes(q) ||
    (t.tags || []).some((tag) => tag.toLowerCase().includes(q))
  ).sort(smartSort);
  const body = tasks.length
    ? `<div class="task-list">${tasks.map((t) => taskCard(t, ctx.today)).join('')}</div>`
    : emptyState('No matches', `Nothing found for “${esc(ctx.search)}”.`);
  return viewHeader(`Search`, tasks.length, `Results for “${ctx.search}”`) + body;
}

// ---------- board (kanban) ----------
function renderBoard(ctx) {
  const filter = ctx.boardFilter;
  let tasks = activeTasks();
  if (filter) tasks = tasks.filter((t) => t.accountId === filter);
  const cols = ['todo', 'doing', 'done'];
  const colTasks = {
    todo: tasks.filter((t) => t.status === 'todo').sort(smartSort),
    doing: tasks.filter((t) => t.status === 'doing').sort(smartSort),
    done: getAllTasks().filter((t) => t.status === 'done' && (!filter || t.accountId === filter))
      .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')).slice(0, 30),
  };
  const filterChips = `<div class="board-filter">
    <button class="seg-btn ${!filter ? 'active' : ''}" data-action="board-filter" data-acct="">All</button>
    ${getAccounts().map((a) => `<button class="seg-btn ${filter === a.id ? 'active' : ''}" data-action="board-filter" data-acct="${esc(a.id)}"><span class="acct-dot" style="--c:${esc(a.color)}"></span>${esc(a.name)}</button>`).join('')}
  </div>`;

  const board = `<div class="board">${cols.map((c) => `
    <section class="board__col" data-status="${c}">
      <header class="board__head"><span>${esc(STATUSES[c].label)}</span><span class="view-count">${colTasks[c].length}</span></header>
      <div class="board__list" data-status="${c}">
        ${colTasks[c].map((t) => taskCard(t, ctx.today, { board: true })).join('') || `<p class="board__empty">Drop tasks here</p>`}
      </div>
    </section>`).join('')}</div>`;

  return `<div class="view-head"><h1 class="view-title">Board</h1></div>${filterChips}${board}`;
}

// ---------- calendar ----------
function renderCalendar(ctx) {
  const today = ctx.today;
  const ym = ctx.calMonth || ymOf(today);
  const grid = monthGrid(ym);
  const byDue = {};
  for (const t of activeTasks()) if (t.due) (byDue[t.due] ||= []).push(t);
  for (const k in byDue) byDue[k].sort(smartSort);

  const dows = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayCell = (date) => {
    const items = byDue[date] || [];
    const cls = ['cal-cell'];
    if (ymOf(date) !== ym) cls.push('cal-cell--out');
    if (date === today) cls.push('cal-cell--today');
    const chips = items.slice(0, 3).map((t) => {
      const a = getAccount(t.accountId);
      const c = a ? a.color : 'var(--text-mute)';
      return `<button class="cal-chip prio-${t.priority}" data-action="edit" data-id="${esc(t.id)}" style="--c:${esc(c)}" title="${esc(t.title)}">
        <span class="acct-dot" style="--c:${esc(c)}"></span><span class="cal-chip__t">${esc(t.title)}</span></button>`;
    }).join('');
    const more = items.length > 3 ? `<span class="cal-more">+${items.length - 3} more</span>` : '';
    return `<div class="${cls.join(' ')}" data-action="new-on-day" data-date="${esc(date)}">
      <div class="cal-daynum">${Number(date.slice(8, 10))}</div>
      <div class="cal-chips">${chips}${more}</div>
    </div>`;
  };

  const head = `<div class="view-head cal-head">
    <h1 class="view-title">${esc(monthLabel(ym))}</h1>
    <div class="cal-nav">
      <button class="icon-btn" data-action="cal-prev" aria-label="Previous month">${iconChevL()}</button>
      <button class="btn btn--ghost" data-action="cal-today">Today</button>
      <button class="icon-btn" data-action="cal-next" aria-label="Next month">${iconChevR()}</button>
    </div>
  </div>`;
  const cells = dows.map((d) => `<div class="cal-dow">${d}</div>`).join('') + grid.flat().map(dayCell).join('');
  return head + `<div class="cal-grid">${cells}</div>`;
}

// ---------- templates ----------
function renderTemplates(ctx) {
  const icons = { box: iconBox(), tag: iconTag(), chart: iconChart(), star: iconStar(), repeat: iconRepeat() };
  const cards = TEMPLATES.map((tpl) => `
    <div class="tpl-card">
      <div class="tpl-card__icon">${icons[tpl.icon] || iconLayers()}</div>
      <div class="tpl-card__body">
        <h3>${esc(tpl.name)}</h3>
        <p>${esc(tpl.desc)}</p>
        <span class="tpl-card__count">${tpl.tasks.length} task${tpl.tasks.length > 1 ? 's' : ''}${tpl.tasks.some((t) => t.recurrence) ? ' · recurring' : ''}</span>
      </div>
      <button class="btn btn--primary" data-action="use-template" data-tpl="${esc(tpl.id)}">Use</button>
    </div>`).join('');
  return viewHeader('Templates & cadences', TEMPLATES.length, 'One-click checklists and recurring routines for your accounts') +
    `<div class="tpl-grid">${cards}</div>`;
}

export function templateApplyModalHTML(tpl, accounts, today) {
  const opt = (val, label, sel) => `<option value="${esc(val)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
  const preview = tpl.tasks.map((t) => {
    const when = t.offset === 0 ? 'Day 1' : `+${t.offset}d`;
    return `<li><span class="tpl-prev-when">${esc(when)}</span> ${esc(t.title)}${t.recurrence ? ' <em>(repeats)</em>' : ''}</li>`;
  }).join('');
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Use template">
    <header class="modal__head"><h2>Use: ${esc(tpl.name)}</h2>
      <button class="icon-btn" data-action="modal-close" aria-label="Close">${iconX()}</button></header>
    <div class="modal__body">
      <input type="hidden" id="tpl-id" value="${esc(tpl.id)}">
      <p class="view-sub">${esc(tpl.desc)} Adds ${tpl.tasks.length} task${tpl.tasks.length > 1 ? 's' : ''}, scheduled relative to the start date.</p>
      <div class="form-grid">
        <label class="field"><span class="field__label">Account</span>
          <select class="input" id="tpl-account">${opt('', 'No account', true)}${accounts.map((a) => opt(a.id, a.name, false)).join('')}</select>
        </label>
        <label class="field"><span class="field__label">Start date</span>
          <input class="input" type="date" id="tpl-anchor" value="${esc(today)}"></label>
      </div>
      <div class="field"><span class="field__label">Preview</span>
        <ul class="tpl-preview">${preview}</ul></div>
    </div>
    <footer class="modal__foot"><div class="modal__foot-right">
      <button class="btn btn--ghost" data-action="modal-close">Cancel</button>
      <button class="btn btn--primary" data-action="apply-template">Add ${tpl.tasks.length} task${tpl.tasks.length > 1 ? 's' : ''}</button>
    </div></footer>
  </div>`;
}

// ---------- manage accounts & categories ----------
export const ACCOUNT_SWATCHES = ['#0071dc', '#0d9488', '#e11d48', '#6d28d9', '#ea580c', '#0891b2', '#16a34a', '#db2777', '#2563eb', '#ca8a04', '#9333ea', '#0ea5e9', '#64748b'];

function renderManage(ctx) {
  const accts = getAccounts();
  const cats = getCategories();
  const acctRows = accts.map((a) => {
    const s = accountStats(a.id, ctx.today);
    const al = (a.aliases || []).length ? ' · ' + a.aliases.map((x) => '@' + esc(x)).join(' ') : '';
    return `<div class="manage-row">
      <span class="acct-dot acct-dot--lg" style="--c:${esc(a.color)}"></span>
      <div class="manage-row__main"><strong>${esc(a.name)}</strong>
        <span class="manage-row__sub">@${esc(a.id)}${al} · ${s.open} open</span></div>
      <button class="btn btn--ghost" data-action="edit-account" data-id="${esc(a.id)}">Edit</button>
    </div>`;
  }).join('');
  const catRows = cats.map((c) => `<div class="manage-row">
      <span class="manage-row__main">${esc(c)}</span>
      <button class="icon-btn icon-btn--sm" data-action="rename-category" data-cat="${esc(c)}" title="Rename">${iconEdit()}</button>
      <button class="icon-btn icon-btn--sm danger" data-action="delete-category" data-cat="${esc(c)}" title="Delete">${iconTrash()}</button>
    </div>`).join('');

  return `<div class="view-head"><h1 class="view-title">Manage</h1></div>
    <section class="manage-card">
      <div class="manage-card__head"><h2>Accounts &amp; topics</h2>
        <button class="btn btn--primary" data-action="add-account">${iconPlus()} Add account</button></div>
      <p class="view-sub">Add any account or topic — e.g. <em>Internal</em>, a distributor, or a new retailer. Aliases let you use <code>@shortcut</code> in quick-add.</p>
      <div class="manage-list">${acctRows}</div>
    </section>
    <section class="manage-card">
      <div class="manage-card__head"><h2>Import items</h2></div>
      <p class="view-sub">Bulk-add your items from a spreadsheet — one row per item. Works with <strong>.xlsx</strong> and <strong>.csv</strong>. Assign them to an account on import.</p>
      <div class="help__actions">
        <button class="btn btn--primary" data-action="import-sheet">${iconUpload()} Upload spreadsheet</button>
        <button class="btn btn--ghost" data-action="download-template">Download template</button>
      </div>
    </section>
    <section class="manage-card">
      <div class="manage-card__head"><h2>Categories</h2>
        <button class="btn btn--ghost" data-action="add-category">${iconPlus()} Add</button></div>
      <div class="manage-list">${catRows}</div>
    </section>`;
}

export function accountModalHTML(acc) {
  const isNew = !acc.id;
  const count = acc.taskCount || 0;
  const swatches = ACCOUNT_SWATCHES.map((c) => `<button type="button" class="swatch" data-action="pick-color" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('');
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="${isNew ? 'Add account' : 'Edit account'}">
    <header class="modal__head"><h2>${isNew ? 'Add account / topic' : 'Edit account'}</h2>
      <button class="icon-btn" data-action="modal-close" aria-label="Close">${iconX()}</button></header>
    <div class="modal__body">
      <input type="hidden" id="acc-id" value="${esc(acc.id || '')}">
      <label class="field"><span class="field__label">Name</span>
        <input class="input" id="acc-name" value="${esc(acc.name || '')}" placeholder="e.g. Internal, Kroger, Distributor" autofocus></label>
      <div class="field"><span class="field__label">Color</span>
        <div class="color-row"><input type="color" id="acc-color" value="${esc(acc.color || '#4f46e5')}">
          <div class="swatches">${swatches}</div></div></div>
      <label class="field"><span class="field__label">Quick-add aliases <small>(comma separated, optional)</small></span>
        <input class="input" id="acc-aliases" value="${esc((acc.aliases || []).join(', '))}" placeholder="e.g. int, hq"></label>
      ${!isNew && count ? `<p class="help__meta">${count} task${count > 1 ? 's' : ''} use this account. Deleting moves them to “No account”.</p>` : ''}
    </div>
    <footer class="modal__foot">
      ${isNew ? '' : `<button class="btn btn--ghost danger" data-action="delete-account" data-id="${esc(acc.id)}">Delete</button>`}
      <div class="modal__foot-right">
        <button class="btn btn--ghost" data-action="modal-close">Cancel</button>
        <button class="btn btn--primary" data-action="save-account">${isNew ? 'Add' : 'Save'}</button>
      </div>
    </footer>
  </div>`;
}

export function importPreviewModalHTML(parse, accounts) {
  const { headers, rows } = parse;
  const hasAcctCol = headers.some((h) => /^(account|retailer|customer|channel)$/i.test(String(h).replace(/\s+/g, '')));
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;
  const head = headers.map((h) => `<th>${esc(h)}</th>`).join('');
  const body = rows.slice(0, 5).map((r) => `<tr>${headers.map((_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('');
  return `<div class="modal modal--wide" role="dialog" aria-modal="true" aria-label="Import items">
    <header class="modal__head"><h2>Import items</h2>
      <button class="icon-btn" data-action="modal-close" aria-label="Close">${iconX()}</button></header>
    <div class="modal__body">
      <p class="view-sub">${rows.length} row${rows.length !== 1 ? 's' : ''} found. Review and import.</p>
      <label class="field"><span class="field__label">Assign these items to</span>
        <select class="input" id="import-account">
          ${opt('__column__', hasAcctCol ? 'Use the “Account” column' : 'Account column (none detected)', hasAcctCol)}
          ${accounts.map((a) => opt(a.id, a.name, false)).join('')}
          ${opt('', 'No account', !hasAcctCol)}
        </select></label>
      <div class="import-preview"><table class="import-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
      <p class="help__meta">Recognized columns: <strong>Title</strong> (required), Account, Due, Priority (P1–P4), Category, Tags, Notes, Recurrence, Link. Other columns are ignored. Rows without a title are skipped.</p>
    </div>
    <footer class="modal__foot"><div class="modal__foot-right">
      <button class="btn btn--ghost" data-action="modal-close">Cancel</button>
      <button class="btn btn--primary" data-action="import-confirm">Import ${rows.length} item${rows.length !== 1 ? 's' : ''}</button>
    </div></footer>
  </div>`;
}

// ---------- account ----------
function renderAccount(ctx, id) {
  const a = getAccount(id);
  if (!a) return emptyState('Account not found', '');
  const stats = accountStats(id, ctx.today);
  const tasks = activeTasks().filter((t) => t.accountId === id).sort(smartSort);
  const head = `<div class="view-head">
    <div class="acct-head"><span class="acct-dot acct-dot--lg" style="--c:${esc(a.color)}"></span>
      <div><h1 class="view-title">${esc(a.name)}</h1>
      <p class="view-sub">${stats.open} open · ${stats.overdue} overdue · ${stats.dueThisWeek} due this week</p></div></div>
    <button class="btn btn--ghost" data-action="edit-account" data-id="${esc(a.id)}">${iconEdit()} Edit</button>
  </div>`;
  const body = tasks.length
    ? `<div class="task-list">${tasks.map((t) => taskCard(t, ctx.today)).join('')}</div>`
    : emptyState(`No open tasks for ${a.name}`, 'Add one with the quick-add bar.');
  return head + body;
}

// ---------- dashboard ----------
function renderDashboard(ctx) {
  const today = ctx.today;
  const c = counts(today);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const dueTodayCount = activeTasks().filter((t) => t.due === today).length;
  const stats = `<div class="stat-grid">
    ${statCard('overdue', 'Overdue', c.overdue, 'pill--overdue')}
    ${statCard('today', 'Due today', dueTodayCount, 'pill--today')}
    ${statCard('upcoming', 'Next 7 days', c.upcoming, 'pill--soon')}
    ${statCard('all', 'Open total', c.all, '')}
  </div>`;

  const accountsGrid = `<h2 class="section-title">Accounts</h2>
    <div class="accounts-grid">
      ${getAccounts().map((a) => {
        const s = accountStats(a.id, today);
        return `<button class="acct-card" data-action="goto" data-route="account/${esc(a.id)}" style="--c:${esc(a.color)}">
          <div class="acct-card__top"><span class="acct-dot acct-dot--lg" style="--c:${esc(a.color)}"></span><span class="acct-card__name">${esc(a.name)}</span></div>
          <div class="acct-card__stats">
            <span><strong>${s.open}</strong> open</span>
            <span class="${s.overdue ? 'is-bad' : ''}"><strong>${s.overdue}</strong> overdue</span>
            <span><strong>${s.dueThisWeek}</strong> this week</span>
          </div>
        </button>`;
      }).join('')}
      <button class="acct-card acct-card--add" data-action="add-account"><span>${iconPlus()} Add account</span></button>
    </div>`;

  const upNext = activeTasks().filter((t) => t.due && t.due <= addDays(today, 7)).sort(smartSort).slice(0, 8);
  const agenda = `<h2 class="section-title">Up next</h2>
    ${upNext.length ? `<div class="task-list">${upNext.map((t) => taskCard(t, today)).join('')}</div>`
      : emptyState('Nothing due this week', 'Enjoy the breathing room.')}`;

  return `<div class="dash">
    <div class="view-head"><div><h1 class="view-title">${greet}</h1><p class="view-sub">${esc(humanToday(today))}</p></div></div>
    ${stats}
    ${accountsGrid}
    ${agenda}
  </div>`;
}

function statCard(route, label, num, pill) {
  return `<button class="stat ${pill}" data-action="goto" data-route="${route}">
    <span class="stat__num">${num}</span><span class="stat__label">${esc(label)}</span></button>`;
}

function humanToday(t) {
  const d = fromDateStr(t);
  return d ? d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : '';
}

// ---------- sidebar ----------
export function renderSidebar(ctx) {
  const c = counts(ctx.today);
  const link = (route, label, icon, count) => {
    const active = '#/' + ctx.route.join('/') === '#/' + route || (ctx.route[0] === route);
    return `<a class="nav__link ${active && !ctx.search ? 'active' : ''}" href="#/${route}" data-nav>
      <span class="nav__icon">${icon}</span><span class="nav__label">${esc(label)}</span>
      ${count != null && count > 0 ? `<span class="nav__count">${count}</span>` : ''}</a>`;
  };
  const acctActive = (id) => ctx.route[0] === 'account' && ctx.route[1] === id;

  return `
    <div class="brand"><span class="brand__mark">${iconLogo()}</span><span class="brand__name">Retail&nbsp;Tasks</span></div>
    <nav class="nav">
      ${link('dashboard', 'Dashboard', iconHome())}
      ${link('today', 'Today', iconStar(), c.today)}
      ${link('upcoming', 'Upcoming', iconCal(), c.upcoming)}
      ${link('overdue', 'Overdue', iconAlert(), c.overdue)}
      ${link('all', 'All tasks', iconList(), c.all)}
      ${link('calendar', 'Calendar', iconCal())}
      ${link('board', 'Board', iconBoard())}
      ${link('templates', 'Templates', iconLayers())}
      ${link('completed', 'Completed', iconCheck(), null)}
    </nav>
    <div class="nav__section-title"><span>Accounts</span>
      <button class="nav__addbtn" data-action="add-account" title="Add account" aria-label="Add account">${iconPlus()}</button></div>
    <nav class="nav">
      ${getAccounts().map((a) => {
        const s = accountStats(a.id, ctx.today);
        return `<a class="nav__link ${acctActive(a.id) ? 'active' : ''}" href="#/account/${esc(a.id)}" data-nav>
          <span class="acct-dot" style="--c:${esc(a.color)}"></span>
          <span class="nav__label">${esc(a.name)}</span>
          ${s.overdue ? `<span class="nav__count nav__count--bad">${s.overdue}</span>` : (s.open ? `<span class="nav__count">${s.open}</span>` : '')}</a>`;
      }).join('')}
    </nav>
    <div class="nav__spacer"></div>
    <nav class="nav nav--footer">
      <a class="nav__link ${ctx.route[0] === 'manage' ? 'active' : ''}" href="#/manage" data-nav>${iconSliders()}<span class="nav__label">Manage accounts</span></a>
      <button class="nav__link" data-action="export">${iconDownload()}<span class="nav__label">Export backup</span></button>
      <button class="nav__link" data-action="import">${iconUpload()}<span class="nav__label">Import</span></button>
      <button class="nav__link" data-action="open-settings">${iconGear()}<span class="nav__label">Settings &amp; help</span></button>
    </nav>`;
}

// ---------- bottom nav (mobile) ----------
export function renderBottomNav(ctx) {
  const item = (route, label, icon) => {
    const active = ctx.route[0] === route && !ctx.search;
    return `<a class="bottomnav__item ${active ? 'active' : ''}" href="#/${route}" data-nav>
      ${icon}<span>${esc(label)}</span></a>`;
  };
  return `${item('dashboard', 'Home', iconHome())}
    ${item('today', 'Today', iconStar())}
    <button class="bottomnav__item bottomnav__add" data-action="focus-quickadd" aria-label="Add task">${iconPlus()}</button>
    ${item('upcoming', 'Upcoming', iconCal())}
    ${item('board', 'Board', iconBoard())}`;
}

// ---------- task editor modal ----------
export function taskModalHTML(task) {
  const isNew = !task.id;
  const accounts = getAccounts();
  const cats = getCategories();
  const opt = (val, label, sel) => `<option value="${esc(val)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
  const subs = (task.subtasks || []).map((s) => `
    <li class="sub-row" data-sub="${esc(s.id)}">
      <input type="checkbox" data-action="modal-sub-toggle" ${s.done ? 'checked' : ''}>
      <span class="${s.done ? 'sub--done' : ''}">${esc(s.title)}</span>
      <button type="button" class="icon-btn icon-btn--sm danger" data-action="modal-sub-del">${iconTrash()}</button>
    </li>`).join('');

  return `<div class="modal" role="dialog" aria-modal="true" aria-label="${isNew ? 'New task' : 'Edit task'}">
    <header class="modal__head">
      <h2>${isNew ? 'New task' : 'Edit task'}</h2>
      <button class="icon-btn" data-action="modal-close" aria-label="Close">${iconX()}</button>
    </header>
    <form id="task-form" class="modal__body">
      <input type="hidden" name="id" value="${esc(task.id || '')}">
      <label class="field">
        <span class="field__label">Title</span>
        <input class="input" name="title" value="${esc(task.title || '')}" placeholder="What needs doing?" required autofocus>
      </label>
      <div class="form-grid">
        <label class="field">
          <span class="field__label">Account</span>
          <select class="input" name="accountId">
            ${opt('', 'No account', !task.accountId)}
            ${accounts.map((a) => opt(a.id, a.name, task.accountId === a.id)).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">Priority</span>
          <select class="input" name="priority">
            ${[1, 2, 3, 4].map((p) => opt(p, PRIORITIES[p].label, (task.priority || 4) === p)).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">Due date</span>
          <input class="input" type="date" name="due" value="${esc(task.due || '')}">
        </label>
        <label class="field">
          <span class="field__label">Repeat</span>
          <select class="input" name="recurrence">
            ${RECURRENCE.map((r) => opt(r.id, r.label, (task.recurrence || 'none') === r.id)).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">Category</span>
          <input class="input" name="category" list="cat-list" value="${esc(task.category || '')}" placeholder="Optional">
          <datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        </label>
        <label class="field">
          <span class="field__label">Status</span>
          <select class="input" name="status">
            ${Object.entries(STATUSES).map(([k, v]) => opt(k, v.label, (task.status || 'todo') === k)).join('')}
          </select>
        </label>
      </div>
      <label class="field">
        <span class="field__label">Tags <small>(comma separated)</small></span>
        <input class="input" name="tags" value="${esc((task.tags || []).join(', '))}" placeholder="promo, q3, linereview">
      </label>
      <label class="field">
        <span class="field__label">Notes</span>
        <textarea class="input" name="notes" rows="3" placeholder="Details, links, context…">${esc(task.notes || '')}</textarea>
      </label>
      <div class="field">
        <span class="field__label">Subtasks</span>
        <ul class="sub-list">${subs || '<li class="sub-empty">No subtasks yet.</li>'}</ul>
        <div class="sub-add">
          <input class="input" id="sub-input" placeholder="Add a subtask and press Enter">
        </div>
      </div>
      <div class="field">
        <span class="field__label">Links <small>(deal sheets, portals, contacts)</small></span>
        <ul class="link-list">${linkRows(task.links)}</ul>
        <div class="link-add">
          <input class="input" id="link-label" placeholder="Label">
          <input class="input" id="link-url" placeholder="https://… or mailto:buyer@…">
          <button type="button" class="btn btn--ghost" data-action="add-link">Add</button>
        </div>
      </div>
    </form>
    <footer class="modal__foot">
      ${isNew ? '' : `<button class="btn btn--ghost danger" data-action="modal-delete">Delete</button>`}
      <div class="modal__foot-right">
        <button class="btn btn--ghost" data-action="modal-close">Cancel</button>
        <button class="btn btn--primary" data-action="modal-save">${isNew ? 'Add task' : 'Save'}</button>
      </div>
    </footer>
  </div>`;
}

// ---------- settings / help modal ----------
export function settingsModalHTML() {
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Settings and help">
    <header class="modal__head"><h2>Settings &amp; help</h2>
      <button class="icon-btn" data-action="modal-close" aria-label="Close">${iconX()}</button></header>
    <div class="modal__body">
      <section class="help">
        <h3>Quick-add syntax</h3>
        <p>Type one line in the bar at the top. Examples:</p>
        <ul class="help__list">
          <li><code>Submit promo plan @walmart #promo p1 fri</code></li>
          <li><code>Pull scorecard @walmart *weekly today</code></li>
          <li><code>Line review deck @target next week !p2</code></li>
        </ul>
        <table class="help__table">
          <tr><td><code>@walmart @sams @target @costco</code></td><td>assign account (aliases: wmt, sam, tgt, cstco…)</td></tr>
          <tr><td><code>#tag</code></td><td>add a label</td></tr>
          <tr><td><code>p1</code>…<code>p4</code></td><td>priority (P1 = urgent)</td></tr>
          <tr><td><code>today, tomorrow, fri, next week</code></td><td>due date</td></tr>
          <tr><td><code>in 3 days, 7/4, jun 20, eom, eow</code></td><td>due date</td></tr>
          <tr><td><code>*weekly *monthly *quarterly</code></td><td>make it repeat</td></tr>
        </table>
      </section>
      <section class="help">
        <h3>Keyboard shortcuts</h3>
        <table class="help__table">
          <tr><td><kbd>q</kbd></td><td>focus quick-add</td></tr>
          <tr><td><kbd>n</kbd></td><td>new task (full form)</td></tr>
          <tr><td><kbd>/</kbd></td><td>search</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>close dialog</td></tr>
        </table>
      </section>
      <section class="help">
        <h3>Your data</h3>
        <p>Everything is stored privately on this device. Use <strong>Export backup</strong> regularly, and <strong>Import</strong> to move data to another device.</p>
        <div class="help__actions">
          <button class="btn btn--ghost" data-action="export">Export backup (.json)</button>
          <button class="btn btn--ghost" data-action="export-csv">Export CSV</button>
          <button class="btn btn--ghost" data-action="export-ics">Export calendar (.ics)</button>
          <button class="btn btn--ghost" data-action="import">Import…</button>
          <button class="btn btn--ghost" data-action="enable-notifs">Enable due reminders</button>
        </div>
        <p class="help__meta">Add the <code>.ics</code> file to Google or Apple Calendar to see due dates there. Re-export after changes to refresh.</p>
        <div class="help__actions">
          <button class="btn btn--ghost danger" data-action="clear-samples">Clear sample data</button>
          <button class="btn btn--ghost danger" data-action="reset-all">Reset everything</button>
        </div>
        <p class="help__meta">Theme:
          <button class="btn btn--ghost" data-action="set-theme" data-theme="system">System</button>
          <button class="btn btn--ghost" data-action="set-theme" data-theme="light">Light</button>
          <button class="btn btn--ghost" data-action="set-theme" data-theme="dark">Dark</button>
        </p>
      </section>
    </div>
  </div>`;
}

function emptyState(title, sub) {
  return `<div class="empty"><div class="empty__icon">${iconInbox()}</div>
    <h3>${esc(title)}</h3><p>${esc(sub)}</p></div>`;
}

// ---------- inline SVG icons (no external deps) ----------
const svg = (p, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${p}</svg>`;
function iconHome() { return svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'); }
function iconStar() { return svg('<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.2l1-5.8L3.5 9.2l5.9-.9z"/>'); }
function iconCal() { return svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'); }
function iconAlert() { return svg('<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/>'); }
function iconList() { return svg('<path d="M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01"/>'); }
function iconBoard() { return svg('<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="14" rx="1"/>'); }
function iconCheck() { return svg('<path d="M5 13l4 4L19 7"/>'); }
function iconCheckCircle() { return svg('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'); }
function iconCircle() { return svg('<circle cx="12" cy="12" r="9"/>'); }
function iconRepeat() { return svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/>'); }
function iconEdit() { return svg('<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="M14 6l4 4"/>'); }
function iconTrash() { return svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>'); }
function iconFlow() { return svg('<path d="M5 7h9M14 7l-3-3M14 7l-3 3"/><path d="M19 17h-9M10 17l3-3M10 17l3 3"/>'); }
function iconDownload() { return svg('<path d="M12 3v12M7 11l5 5 5-5"/><path d="M5 21h14"/>'); }
function iconUpload() { return svg('<path d="M12 21V9M7 13l5-5 5 5"/><path d="M5 3h14"/>'); }
function iconGear() { return svg('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1l2-1.5-2-3.5-2.4 1a7 7 0 00-1.7-1L14.5 3h-5l-.3 2.5a7 7 0 00-1.7 1l-2.4-1-2 3.5L5 11a7 7 0 000 2l-2 1.5 2 3.5 2.4-1a7 7 0 001.7 1l.3 2.5h5l.3-2.5a7 7 0 001.7-1l2.4 1 2-3.5-2-1.5a7 7 0 00.1-1z"/>'); }
function iconPlus() { return svg('<path d="M12 5v14M5 12h14"/>'); }
function iconX() { return svg('<path d="M6 6l12 12M18 6L6 18"/>'); }
function iconInbox() { return svg('<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>'); }
function iconLogo() { return svg('<rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" stroke="none"/><path d="M8 12.5l2.5 2.5 5-6" stroke="#fff" stroke-width="2.2"/>'); }
function iconLink() { return svg('<path d="M10 13a5 5 0 007 0l2-2a5 5 0 00-7-7l-1 1"/><path d="M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l1-1"/>'); }
function iconChevL() { return svg('<path d="M15 6l-6 6 6 6"/>'); }
function iconChevR() { return svg('<path d="M9 6l6 6-6 6"/>'); }
function iconLayers() { return svg('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>'); }
function iconBox() { return svg('<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'); }
function iconTag() { return svg('<path d="M3 11l8-8 9 9-8 8z"/><circle cx="8" cy="8" r="1.4"/>'); }
function iconChart() { return svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'); }
function iconSliders() { return svg('<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'); }
