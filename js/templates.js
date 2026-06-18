// templates.js — reusable retail task templates & cadences (pure).
import { addDays, todayStr } from './dates.js';

// offset = days from the chosen anchor date. recurrence on a single task = a cadence.
export const TEMPLATES = [
  {
    id: 'new-item',
    name: 'New item setup',
    desc: 'End-to-end checklist to get a new SKU set up and live.',
    icon: 'box',
    tasks: [
      { title: 'Complete item setup form', category: 'Item Setup / New Item', priority: 2, offset: 0, tags: ['newitem'] },
      { title: 'Submit images, copy & nutrition', category: 'Item Setup / New Item', priority: 2, offset: 1, tags: ['newitem'] },
      { title: 'Confirm cost & retail pricing', category: 'Pricing / Cost Change', priority: 3, offset: 2 },
      { title: 'Confirm DC routing / logistics', category: 'Supply Chain / Fill Rate', priority: 3, offset: 3 },
      { title: 'Confirm on-shelf / go-live date', category: 'Item Setup / New Item', priority: 2, offset: 7 },
    ],
  },
  {
    id: 'promo',
    name: 'Promo / deal submission',
    desc: 'Steps to plan, approve and submit a promotion.',
    icon: 'tag',
    tasks: [
      { title: 'Finalize promo price points', category: 'Promo / Deal', priority: 2, offset: 0, tags: ['promo'] },
      { title: 'Internal margin sign-off', category: 'Promo / Deal', priority: 2, offset: 1, tags: ['promo'] },
      { title: 'Confirm ad / feature dates', category: 'Promo / Deal', priority: 3, offset: 2, tags: ['promo'] },
      { title: 'Submit deal sheet in portal', category: 'Promo / Deal', priority: 1, offset: 3, tags: ['promo'] },
      { title: 'Confirm funding & accruals', category: 'Deductions / Chargebacks', priority: 3, offset: 5 },
    ],
  },
  {
    id: 'line-review',
    name: 'Line review / modular prep',
    desc: 'Build the category story for a buyer line review.',
    icon: 'chart',
    tasks: [
      { title: 'Pull category & item performance data', category: 'Data / Scorecard', priority: 3, offset: 0, tags: ['linereview'] },
      { title: 'Build assortment recommendation', category: 'Line Review / Modular', priority: 2, offset: 3, tags: ['linereview'] },
      { title: 'Build line review deck', category: 'Line Review / Modular', priority: 1, offset: 7, tags: ['linereview'] },
      { title: 'Internal sign-off on the story', category: 'Line Review / Modular', priority: 2, offset: 9 },
      { title: 'Send buyer pre-read', category: 'Buyer Meeting', priority: 2, offset: 12 },
      { title: 'Buyer line review meeting', category: 'Buyer Meeting', priority: 1, offset: 14, tags: ['meeting'] },
    ],
  },
  {
    id: 'roadshow',
    name: 'Roadshow / demo event',
    desc: 'Plan and execute an in-club demo or roadshow.',
    icon: 'star',
    tasks: [
      { title: 'Confirm dates & club/store location', category: 'Samples / Demo / Roadshow', priority: 2, offset: 0, tags: ['roadshow'] },
      { title: 'Order product samples', category: 'Samples / Demo / Roadshow', priority: 2, offset: 3, tags: ['roadshow'] },
      { title: 'Confirm staffing & assets', category: 'Samples / Demo / Roadshow', priority: 3, offset: 7 },
      { title: 'Post-event sales recap', category: 'Data / Scorecard', priority: 3, offset: 12 },
    ],
  },
  {
    id: 'qbr',
    name: 'Quarterly business review',
    desc: 'Prep and run a QBR / joint business plan with the buyer.',
    icon: 'chart',
    tasks: [
      { title: 'Pull quarterly scorecard', category: 'Data / Scorecard', priority: 3, offset: 0, tags: ['qbr'] },
      { title: 'Build performance recap', category: 'Data / Scorecard', priority: 2, offset: 3, tags: ['qbr'] },
      { title: 'Build joint business / growth plan', category: 'Buyer Meeting', priority: 1, offset: 7, tags: ['qbr'] },
      { title: 'Schedule & hold QBR', category: 'Buyer Meeting', priority: 1, offset: 14, tags: ['meeting'] },
    ],
  },
  {
    id: 'weekly-cadence',
    name: 'Weekly scorecard (recurring)',
    desc: 'A single repeating task to pull the weekly scorecard and flag risks.',
    icon: 'repeat',
    tasks: [
      { title: 'Pull weekly scorecard & flag risks', category: 'Data / Scorecard', priority: 3, offset: 0, recurrence: 'weekly', tags: ['scorecard'] },
    ],
  },
];

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}

/** Turn a template into concrete task partials ready for store.addTasks(). */
export function instantiateTemplate(tpl, { accountId = null, anchor = todayStr() } = {}) {
  return tpl.tasks.map((t) => ({
    title: t.title,
    notes: t.notes || '',
    accountId: accountId || null,
    category: t.category || null,
    tags: t.tags ? [...t.tags] : [],
    priority: t.priority || 4,
    due: t.offset != null ? addDays(anchor, t.offset) : null,
    recurrence: t.recurrence || 'none',
    status: 'todo',
    subtasks: [],
    links: [],
  }));
}
