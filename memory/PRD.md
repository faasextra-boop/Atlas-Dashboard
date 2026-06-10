# Atlas Finance — PRD

## Original problem statement
Build "Atlas Finance" — a modern, secure personal finance dashboard for a Dutch college student. Combine the experiences of Monarch Money, Personal Capital, YNAB and Wealthfront, with Apple-like design. Track bank accounts, cash, investments, spending, budgets, recurring bills, savings goals, net worth, cash runway, and travel. EUR + Dutch formatting.

## Architecture (delivered)
- **Frontend**: React + React Router + Tailwind + Shadcn UI + Recharts + next-themes
- **Backend**: FastAPI + Motor (MongoDB async)
- **Database**: MongoDB (atlas_finance)
- **Auth**: JWT (email/password, bcrypt) + Emergent Google Auth (cookie-based, 7-day sessions)
- **AI**: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) via Emergent Universal LLM Key

## What's been implemented (v1.1 — 2026-02-10)

### v1.0
- Email/password + Google sign-in
- Manual CRUD for accounts, transactions, budgets, recurring bills, goals, trips, categories
- Dashboard: net worth + 6-mo history chart, assets allocation donut, monthly spending, cash runway, upcoming bills, spending by category
- Cash Flow report, Investments view, Goals tracker, Travel with per-trip spent computation
- AI assistant (Claude Sonnet 4.5) — context-aware on user's actual data
- Demo seed (Dutch student persona)
- Light + dark themes with glass morphism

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
- JWT auth secure cookie + Emergent Google session, both supported on `/api/auth/me`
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
