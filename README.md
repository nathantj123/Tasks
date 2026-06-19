# Retail Tasks

A fast, private task manager built for someone managing multiple **retail accounts**
for a food company — Walmart, Sam's Club, Target, and Costco — with the kind of
features you'd expect from best‑in‑class apps like Todoist, Things, and TickTick.

It's a **local‑first Progressive Web App (PWA)**: a single static site with no
backend and no login. Your data is stored privately **on your own device**, it
installs to your phone's home screen like a native app, and it works offline.
Hosting is **free** on GitHub Pages.

> **Privacy:** nothing is uploaded anywhere. There is no account and no server —
> tasks live in your browser's local storage. Use **Export backup** to keep a copy
> and to move data between devices.

---

## Features

**Organize by account**
- Pre‑loaded accounts: **Walmart, Sam's Club, Target, Costco** (color‑coded).
- **Add your own accounts/topics** anytime — e.g. *Internal*, a distributor, or a new retailer — each with its own color and quick‑add aliases. Edit or remove any account (its tasks fall back to “No account”). Everything in the app is data‑driven, so new accounts flow through every view, filter, the calendar, board, and exports.
- Per‑account view with open / overdue / due‑this‑week counts.
- Retail‑flavored categories out of the box: Line Review, Promo / Deal, Item Setup,
  Forecast / Replenishment, Deductions / Chargebacks, Data / Scorecard, Buyer Meeting,
  Samples / Demo / Roadshow, Pricing / Cost Change, and more.

**Stay on top of what's due**
- Smart views: **Dashboard**, **Today** (incl. overdue), **Upcoming** (30‑day agenda),
  **Overdue**, **All**, and **Completed**.
- Color‑coded due pills: overdue / today / soon / later.
- **Recurring tasks** — daily, weekly, every‑2‑weeks, monthly, quarterly. Completing one
  rolls it forward to the next occurrence automatically.

**Work the way you like**
- **Quick‑add with natural language** (see syntax below).
- **Kanban board** with drag‑and‑drop (To do → In progress → Done) and per‑account filter.
- **Month calendar** view of everything due, with quick‑add on any day.
- **Priorities** P1–P4, **tags**, **subtasks** with progress, **notes**, and **links/attachments** (deal sheets, portals, buyer contacts).
- Full‑text **search**, and one‑tap filtering by tag.
- **Light / dark / system** theme.
- **Keyboard shortcuts**: `q` quick‑add · `n` new task · `/` search · `Esc` close.

**Templates & cadences** — one‑click checklists tailored to retail workflows: New item setup, Promo/deal submission, Line review prep, Roadshow/demo, Quarterly business review, and a recurring weekly‑scorecard cadence. Pick an account and start date and it schedules the whole sequence.

**Spreadsheet import (Excel & CSV)** — bulk‑load your item lists from **Manage → Import items**. Upload an `.xlsx` or `.csv` (one row per item); it auto‑detects columns (Title, Account, Due, Priority, Category, Tags, Notes, Recurrence, Link), lets you assign everything to an account (or read an *Account* column), shows a preview, then imports. A downloadable template is provided. The `.xlsx` reader is built‑in — no libraries, works offline, your file never leaves the device.

**Calendar & backup**
- **Export to calendar (`.ics`)** — add your task due dates to Google Calendar or Apple Calendar so reminders hit your phone natively. Re‑export after changes to refresh.
- **Backup & portability**: export/import JSON, export CSV.
- Optional **due reminders** via browser notifications (while the app is open).

---

## Quick‑add syntax

Type one line in the bar at the top:

```
Submit promo plan @walmart #promo p1 fri *weekly
```

| Token | Meaning |
| --- | --- |
| `@walmart` `@sams` `@target` `@costco` | assign an account (aliases: `wmt`, `sam`, `tgt`, `cstco`, …) |
| `#promo` `#linereview` | add a tag/label |
| `p1` … `p4` (or `!1`…`!4`) | priority (P1 = urgent) |
| `today` `tomorrow` `mon`…`sun` `next week` | due date |
| `in 3 days` `7/4` `jun 20` `eom` `eow` | due date |
| `*daily` `*weekly` `*biweekly` `*monthly` `*quarterly` | make it repeat |

Anything left over becomes the task title. Prefer a form? Press `n` (or tap a task to edit)
for the full editor with notes, subtasks, category, and status.

---

## Host it for free on GitHub Pages

You only need to do this once. Two options:

### Option A — Deploy from a branch (simplest, no build)
1. Merge this branch into `main` (or push these files to `main`).
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source: Deploy from a branch**, branch **`main`**, folder **`/ (root)`**, then **Save**.
4. Your app appears at `https://<your-username>.github.io/<repo>/` within a minute.

### Option B — GitHub Actions (recommended; runs tests first)
1. Go to **Settings → Pages → Build and deployment** and set **Source: GitHub Actions**.
2. Push to `main`. The included workflow (`.github/workflows/deploy-pages.yml`) runs the
   unit tests and deploys automatically.

> A private repo works fine — the published Pages site can still be public, or you can keep
> it unlisted by simply not sharing the URL. (Truly private Pages requires a paid plan.)

---

## Install on your phone (mobile app)

Open the Pages URL on your phone, then:

- **iPhone/iPad (Safari):** Share → **Add to Home Screen**.
- **Android (Chrome):** menu → **Install app** / **Add to Home screen**.

It launches full‑screen with its own icon and works offline.

> **Note on devices:** because data is stored locally for privacy, each device has its own copy.
> Use **Export backup** on one device and **Import** on another to sync manually. If you want
> automatic cross‑device sync, see below.

---

## Want automatic cross‑device sync later?

This app is intentionally backend‑free for privacy and zero cost. If you later want your
phone and laptop to stay in sync automatically, the cleanest free upgrade is
[**Supabase**](https://supabase.com) (generous free tier):

1. Create a Supabase project and a `tasks` table.
2. Enable email magic‑link auth and row‑level security (so only you see your rows).
3. Replace the `localStorage` calls in `js/store.js` (`load`/`save`) with Supabase
   `select`/`upsert`. The rest of the app is unchanged because all persistence is isolated there.

Other options: Firebase, or a private GitHub Gist as a sync target. Ask and I can wire this up.

---

## Develop / test locally

```bash
npm test        # run the logic unit tests (dates, NL parsing, recurrence)
npm run serve   # static server at http://localhost:8080
```

To regenerate the app icons: `python3 scripts/gen_icons.py`.

## Project layout

```
index.html               app shell (static top bar, mount points)
css/styles.css           all styling (light/dark, responsive)
js/dates.js              date math + calendar grid (pure)
js/recur.js              recurrence logic (pure)
js/nlp.js                natural-language quick-add parser (pure)
js/ics.js                iCalendar (.ics) export (pure)
js/templates.js          retail task templates & cadences (pure)
js/sheet.js              CSV + .xlsx import, column mapping (pure, no deps)
js/store.js              state, localStorage persistence, CRUD, seeding
js/views.js              HTML rendering (escaped)
js/app.js                controller: routing, events, modal, import/export
manifest.webmanifest     PWA manifest
sw.js                    service worker (offline)
icons/                   app icons (generated)
tests/logic.test.mjs     unit tests
.github/workflows/       GitHub Pages deploy
```

---

Built as a starting point — tell me what to add (file attachments, comments, email/calendar
integration, a real shared backend) and it can grow from here.
