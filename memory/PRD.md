# Atlas Finance — PRD

## Original problem statement
Build "Atlas Finance" — a modern, secure personal finance dashboard for a Dutch college student. Combine the experiences of Monarch Money, Personal Capital, YNAB and Wealthfront, with Apple-like design. Track bank accounts, cash, investments, spending, budgets, recurring bills, savings goals, net worth, cash runway, and travel. EUR + Dutch formatting.

## Architecture (delivered)
- **Frontend**: React + React Router + Tailwind + Shadcn UI + Recharts + next-themes
- **Backend**: FastAPI + Motor (MongoDB async)
- **Database**: MongoDB (atlas_finance)
- **Auth**: JWT (email/password, bcrypt) + Emergent Google Auth. **Strict re-login**: JWT stored in `sessionStorage` + `Authorization: Bearer` header, no auth cookies. Re-auth required every browser session.
- **AI**: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) via Emergent Universal LLM Key

## What's been implemented (v1.11 — 2026-02-12)

### v1.11 (device-aware sessions — 2026-02-12)
- **Device-aware sessions**. Every JWT now embeds a `sid` that maps to a row in the new `device_sessions` collection (sid, user_id, ip, user_agent, device_label, created_at, last_seen_at, expires_at, revoked).
- **`get_current_user`** now validates the session is non-revoked + refreshes `last_seen_at`, and stashes the `sid` in `request.state.sid` so endpoints know which row is "current".
- **New endpoints**: `GET /api/sessions` (lists active sessions with `is_current` flag), `POST /api/sessions/{sid}/revoke`, `POST /api/sessions/revoke_others`. Logout also revokes the current session's sid.
- **User-agent → friendly label** via tiny `_ua_label()` helper (e.g. `Safari on iPhone`, `Chrome on Mac`).
- **Frontend `Devices` tab** in `SecurityPanel`: icon (phone/tablet/laptop) + label + IP + signed-in timestamp + last-active + per-row Revoke/Sign-out, plus a "Sign out other devices" CTA when >1 session exists. "This device" green badge highlights the current row. Revoking your own session signs you out and redirects to `/login`. New audit-log events `session_revoked` and `sessions_revoked_others`.
- **Pytest coverage**: 6 new `TestDeviceSessions` cases in `test_atlas_v3.py` (current-session flagging, second-device login, individual revoke kills the other token, revoke_others keeps current, logout revokes current sid, endpoints require Bearer). Full suite: 29/29 passing.
- **`device_sessions`** added to the wiping list in account deletion.
- **Frontend smoke test** confirmed visually: "Chrome on Linux" row with "THIS DEVICE" green badge, IP and timestamps shown, Sign-out button present.

## What's been implemented (v1.10 — 2026-02-12)

### v1.10 (16-hour sessions, demo-data removed, unified README — 2026-02-12)
- **16-hour rolling sessions** replacing strict-per-browser-open re-login. Backend `create_access_token` now issues JWTs with `SESSION_HOURS = 16` expiry. Frontend stores token + expiry timestamp in `localStorage` (`atlas-auth-token`, `atlas-auth-expiry`); `lib/api.js#getAuthToken` returns null & clears storage once `Date.now() > expiry`. Closing the browser no longer signs the user out, but a stolen device after 16 h is automatically locked.
- **Removed the 20-minute idle auto-logout** (`useIdleLogout` hook still exists in repo but no longer wired into `AppShell`). Conflicted with the new "log in once a day" model.
- **Removed the "Try demo data / Load demo" Settings card** and its `reseed` handler. (`POST /api/seed/demo` is still in the backend for first-account auto-seed but not exposed in UI.)
- **README completely rewritten** as a single, unified guide with five clearly labelled parts:
  - Part A: Push to GitHub (built-in button or manual)
  - Part B: Run on your own laptop (Docker, fully local, zero cloud)
  - Part C: Cloud host (Render + Netlify + MongoDB Atlas)
  - Part D: First-run checklist (sign up → enable 2FA → download encrypted backup → import statements → connect calendar)
  - Part E: Security model
  - Part F: Troubleshooting table
- `FIELD_ENCRYPTION_KEY` and `JWT_SECRET` generation commands documented inline for both local and cloud paths.
- Explicit "no admin password reset" + "lost backup password = unrecoverable" warnings.

## What's been implemented (v1.9 — 2026-02-12)

### v1.9 (privacy hardening: 2FA + encrypted backups + audit log + account deletion — 2026-02-12)
- **Two-factor authentication (TOTP)**. New endpoints `/auth/2fa/{status,enroll,verify,disable}`. Enroll returns a Google-Authenticator-compatible `otpauth://` URI + an embedded base64 QR PNG + the raw secret. Verify activates 2FA and returns 10 one-time backup codes (bcrypt-hashed at rest, stored in `users.totp_backup_hashes`). Login challenges TOTP with the new `data.totp` field; if missing, server returns `{"needs_2fa": true}` (401) so the frontend can switch into the prompt cleanly. Backup codes are single-use (one bcrypt hash removed per successful use). TOTP secrets are Fernet-encrypted at rest via `FIELD_ENCRYPTION_KEY`.
- **Encrypted local backup / restore.** New `crypto_utils.encrypt_backup()` / `decrypt_backup()` (Fernet + PBKDF2-SHA256 480k iters, OWASP 2023 baseline) on top of the per-user collections. Endpoints `POST /export/encrypted` (returns `.atlas` binary attachment beginning `ATLASv1` + 16-byte salt + Fernet token) and `POST /export/restore` (multipart `file` + form fields `password` + `mode=merge|replace` — moved off the query string so the password never lands in proxy logs).
- **Per-user audit log**. New `audit_log` collection + `audit.log_event()` helper. Captures the event, label, IP (x-forwarded-for aware), user-agent (≤200 chars), and ISO timestamp. Capped at 1000 events per user (oldest pruned on insert). Tracked events: `login_ok`, `login_fail`, `register`, `2fa_enroll`, `2fa_disable`, `2fa_challenge_fail`, `password_change`, `export_encrypted`, `restore_encrypted`. Exposed via `GET /api/audit?limit=…`.
- **Password change** via `POST /auth/password` (rejects wrong current pw 401, rejects <8 char new pw 400).
- **Account deletion** via `DELETE /api/auth/account` (requires password + literal "DELETE" confirmation; wipes every user-owned collection including google_tokens, audit_log, and the user record itself). Renamed account-resource delete to `delete_account_resource()` to avoid the Python name shadowing the testing agent flagged.
- **Frontend `SecurityPanel`** in Settings with 5 tabs: Two-factor, Password, Encrypted backup (export + restore), Activity log, Danger zone (delete account). Login page auto-shows the TOTP input when the backend returns `needs_2fa:true`.
- **Critical bug caught + fixed by testing agent**: `_verify_totp_or_backup` was using `asyncio.create_task(motor.update_one(...))` which silently broke backup-code consumption. Now `async`+`await`ed correctly. Regression covered by 23 pytest cases in `tests/test_atlas_v3.py` (100% passing).

## What's been implemented (v1.8 — 2026-02-12)

### v1.8 (holdings UX, encryption, rate-limit, local self-host — 2026-02-12)
- **Fix**: new users can now add holdings — the "Add holding" button used to be disabled when the user had no investment account. Fix: button always enabled; if no investment account exists, frontend (`Investments.jsx`) auto-creates a default `Brokerage` account before saving. Modal shows a friendly inline notice instead of a required dropdown.
- **At-rest encryption** for Google OAuth tokens via Fernet (AES-128-CBC + HMAC). New `backend/crypto_utils.py` (`encrypt_str` / `decrypt_str` with `fenc:` marker); wired into `_get_google_creds()` and the OAuth callback. Activates when `FIELD_ENCRYPTION_KEY` env var is set (auto in `.env`, marked `sync: false` in `render.yaml`, documented in README).
- **Brute-force protection** on `/auth/register` and `/auth/login`: in-memory IP rate limit, 8 failed attempts per 15-min window → HTTP 429. Falls back to peer IP if no `x-forwarded-for`.
- **Local self-host via Docker Compose** — new `docker-compose.yml` runs Mongo + backend + frontend bound to `127.0.0.1` only (zero LAN/internet exposure of the DB). New `.env.docker.example` with key-generation instructions. New README Section 12 with step-by-step walkthrough + daily backup commands.
- **README overhauled**: new Section 9 (security model), Section 10 (troubleshooting), Section 12 (local self-host). UptimeRobot cold-start mitigation documented.
- Trips endpoint optimized (N+1 collapsed to a single `$in` aggregation).

## What's been implemented (v1.7 — 2026-02-11)

### v1.7 (notifications, reports, recurring calendar, idle logout — 2026-02-11)
- **Subtle in-app notifications** — bell icon in topbar with a small colored dot, glass popover with bills due (<=3 days), budgets exceeded (>100% of category for current month) and large transactions (above user-set threshold from `prefs.large_txn_threshold`). Per-item Dismiss + Clear all, persisted via `POST /api/notifications/dismiss`. Endpoint computes on every call from existing data, no separate notifications collection.
- **Reports page (`/reports`)** with presets (this month / last / YTD / last year / all / custom), KPI cards (income, spent, net, savings rate), month-by-month bar chart, spending by category, largest 10 transactions. Backend `GET /api/reports/summary`, `GET /api/reports/csv` (attachment), `GET /api/reports/pdf` (reportlab — single-page A4 with KPIs + category + monthly + largest tables). Frontend downloads via `fetch()` + explicit `Authorization: Bearer` header.
- **Recurring bills calendar view** — list/calendar toggle on Planning > Recurring. Calendar grid shows each bill on its `due_day` as color-coded chips (legend above), prev/next month nav. Per-bill `CalendarPlus` button + "Sync month to Google" button push events to the user's primary Google Calendar via `POST /api/calendar/events`. Buttons disabled until Google Calendar is connected.
- **Idle auto-logout (20 min)** — new `useIdleLogout` hook listens to `mousemove`/`keydown`/`click`/`touchstart`/`scroll` + `visibilitychange`; wired in `AppShell`. Combined with strict sessionStorage re-login, the app sees you out after 20 min of inactivity.
- **Drag-and-drop dashboard widgets** — already shipped previously, retained and verified.

## What's been implemented (v1.6 — 2026-02-11)

### v1.6 (strict re-login + calendar chip colors — 2026-02-11)
- **Strict "log in every time" enforcement** — frontend JWT moved from cookies to `sessionStorage` (`atlas-auth-token`); axios sends `Authorization: Bearer <token>`; `withCredentials=false`. Closing the browser/tab clears the token → user MUST re-authenticate every visit. Google Auth callback now also stores its JWT in sessionStorage so the same rule applies. Verified via Playwright: visiting `/dashboard` with empty sessionStorage redirects to `/login`.
- **Google Calendar event chips colored per calendar** — event chips in the Plan grid now use `colorOf(ev, calendarMap)` (`event.colorId` override → calendar background color → default), matching the legend chips above.
- **CSV import — account selection** — confirmed: the import modal already has a "Target account" dropdown so the user explicitly chooses which bank account the CSV belongs to. (User chose manual CSV + bank selection over IMAP forwarding.)

## What's been implemented (v1.1 — 2026-02-10)

### v1.0
- Email/password + Google sign-in
- Manual CRUD for accounts, transactions, budgets, recurring bills, goals, trips, categories
- Dashboard: net worth + 6-mo history chart, assets allocation donut, monthly spending, cash runway, upcoming bills, spending by category
- Cash Flow report, Investments view, Goals tracker, Travel with per-trip spent computation
- AI assistant (Claude Sonnet 4.5) — context-aware on user's actual data
- Demo seed (Dutch student persona)
- Light + dark themes with glass morphism

### v1.5 (universal date range + top-down budgets + stock charts — 2026-02-10)
- **Universal date range component** — shared picker with presets (7d/30d/90d/YTD/1y/All) + custom from/to. Applied to Cash Flow (replaces fixed monthly view) and ready for more pages.
- **Cash Flow over any range** — new `/api/dashboard/cash-flow?date_from=&date_to=` endpoint. Returns income, spent, net, savings rate, transaction count for any period.
- **Top-down budgeting** — set a total monthly budget (e.g. €1500), then auto-distribute via "By past 90d spending" (proportional) or "Even split". New endpoints `/api/budgets/distribute` and `/api/budgets/total`.
- **Per-stock line chart** — clicking any holding row opens a detail modal with full price chart (1M/3M/6M/1Y/5Y ranges), share count × current price, all-time gain since purchase. Edit moved to a pencil icon.
- **Auto-sync banks: honest explanation** — PSD2 (EU Open Banking) regulation requires every aggregator (Plaid/GoCardless/TrueLayer/Tink) to register the developer. Cannot be bypassed. CSV + AI categorization remains the most "automatic" path without that.

### v1.4 (historical cost basis + UX polish — 2026-02-10)
- **Historical cost basis for old purchases** — new `purchase_date` field + "Lookup" button that fetches the price on that exact date from Yahoo Finance. Bought VWCE 5 years ago? Set the date → click Lookup → cost basis filled automatically.
- **Portfolio value chart with date range** — Investments page now shows historical portfolio value (1M/3M/1Y/5Y) computed from holdings × historical prices. Respects each holding's purchase date.
- **Clear form labels** — every field on the Add Holding modal has a proper label above the input ("Quantity (number of shares)", "Purchase date", etc.) plus inline help. No more guessing.
- **Friendly budget month picker** — replaced the cramped native `<input type=month>` with `< Juni 2026 >` prev/next + Today button. Localized to Dutch month names.

### v1.3 (investments + filters + budget UX — 2026-02-10)
- **Holdings management** — full CRUD for stocks/ETFs (`/api/holdings`): symbol, quantity, avg cost, current price. Account balance auto-recomputes from holdings × price.
- **Live price refresh** — "Refresh prices" button pulls real-time quotes from Yahoo Finance (free, no API key). Supports EU (.AS, .DE, .L) and US tickers.
- **Date range filter on Money page** — `date_from` / `date_to` query params + frontend date pickers + 30d/90d/YTD/1y presets + Clear.
- **Compact Budgets layout** — single row per category (was tall cards), inline edit + Enter to save, top summary bar with total vs budget.

### v1.2 (consolidation + receipts + inline customization — 2026-02-10)
- **Receipt photos** — attach JPEG/PNG/PDF to any transaction (paperclip icon → upload → view modal with delete). Stored via Emergent Object Storage.
- **Page consolidation** — 11 nav items → 7. `Money` (accounts + transactions), `Planning` (budgets + recurring + goals tabs), `Wealth` (investments + cash flow tabs), Dashboard, Travel, Assistant, Settings.
- **Inline dashboard customization** — "Customize" button on Dashboard reveals X on each widget + "Hidden widgets" restore tray. Removed from Settings.
- **Smart CSV import** — auto-detects ABN AMRO / ING / Rabobank / Generic formats; drag-and-drop UI; parses NL number formats (`1.234,56`)
- **AI auto-categorization** — Claude bulk-categorizes uncategorized transactions
- **Custom categories** — full CRUD with colors and icons
- **Dashboard customization** — per-user widget visibility toggles (`/api/preferences`)
- Imports accessible from both Transactions and Accounts pages

## Core requirements (static)
- EUR / nl-NL formatting everywhere
- Mobile responsive, dark + light modes
- JWT auth via `Authorization: Bearer` header from `sessionStorage` (strict re-login). Also supports Emergent Google session via the same Bearer flow.
- All endpoints prefixed `/api`
- `data-testid` on every interactive element

## Test credentials
Stored at `/app/memory/test_credentials.md`. Demo user: `test@atlas.app` / `atlas1234`.

## Backlog (P0 → P2)

### P1 (next)
- Notifications (in-app + email) for bills due, budget exceeded, large transactions
- PDF / CSV export for monthly + annual reports
- Calendar view for recurring bills
- Drag-and-drop dashboard widget ordering (not just toggle)
- Multi-currency support beyond EUR

### P2
- Two-factor auth (TOTP + backup codes)
- Apple OAuth
- Recurring transactions auto-creation
- Cash flow forecast / "what-if" projections
- Tax tracking (NL-specific)
- Family / shared budgets

### Deferred (need API keys + business approval)
- Plaid / GoCardless / TrueLayer / Tink — real PSD2 auto-sync for banks
- Plaid Investments — automatic broker holdings sync

## Files
- `/app/backend/server.py` — all endpoints
- `/app/frontend/src/pages/*` — all routes
- `/app/frontend/src/components/atlas/` — CSVImportModal, CategoryManager
- `/app/design_guidelines.json` — design system
