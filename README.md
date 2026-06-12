# Atlas Finance

A modern, privacy-first personal finance dashboard built for a college student in the Netherlands. **React + FastAPI + MongoDB**, multi-currency, with an AI assistant and Google Calendar integration. You can run it **on your own laptop** for full data control, or **deploy it to the cloud** (Render + Netlify + MongoDB Atlas) in about 25 minutes.

---

## Feature tour

- **Sign-in**: email/password (bcrypt, brute-force lockout) or Google OAuth. **16-hour rolling sessions** — you log in roughly once a day, not every browser open.
- **Two-factor authentication (TOTP)** with one-time backup codes (any authenticator app: Google Authenticator, Authy, 1Password, Bitwarden, iOS Passwords, …).
- **Accounts** of every kind (cash, current, savings, credit, investment) with **multi-currency** balances.
- **Transactions** with CSV import (ABN AMRO, ING, Rabobank, generic) + per-import bank-account selection + AI auto-categorization (Claude Sonnet 4.5).
- **Budgets** (top-down or per category), **recurring bills** with a calendar view + one-click "Sync month to Google Calendar".
- **Savings goals**, **travel expenses**, **net-worth history**, **cash-flow runway**.
- **Investments** with live Yahoo Finance prices, per-stock charts, performance vs cost basis.
- **Customizable, drag-and-drop dashboard** with 10 widgets (react-grid-layout).
- **AI assistant** with full context on your data — ask "how am I doing this month?".
- **Plan page**: Google Calendar two-way sync (multi-calendar, color-coded) + a local to-do list.
- **Reports**: monthly + annual breakdowns, CSV and PDF export (reportlab).
- **Subtle notifications**: bills due, budgets exceeded, large transactions.
- **Encrypted local backup**: one-click `.atlas` file (AES-128 + HMAC, PBKDF2-SHA256, 480k iterations). Restore with a password.
- **Per-user audit log**: every sign-in, security change, export, and restore — last 1000 events.
- **Permanent account deletion** (password + "DELETE" confirmation).
- Light + dark theme, mobile responsive.

---

# Part A — Push to GitHub

You only need to do this once.

### Option 1 — Use the built-in button (recommended)

Click **"Save to GitHub"** in the Emergent chat input. Pick a repo name. Done.

### Option 2 — Manual

```bash
# Download the project from Emergent (Files → Download), unzip somewhere, then:
cd atlas-finance
git init
git add .
git commit -m "Initial commit — Atlas Finance"
git branch -M main
git remote add origin https://github.com/<your-user>/atlas-finance.git
git push -u origin main
```

> The repo includes a strict `.gitignore` that excludes `backend/.env`, `frontend/.env`, `.env.docker`, `node_modules`, build artefacts and the `memory/` folder. Run `git status` before pushing — you should never see any `.env` file listed.

---

# Part B — Run it on your own laptop (fully local, zero cloud)

Best privacy posture: your data never leaves your machine. Recommended for sensitive personal finance use.

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Mac / Windows / Linux). Free.
- Python 3 (only to generate two secrets). Optional — you can use any online Fernet generator you trust.

### Steps

```bash
# 1. Clone the repo or unzip the project
git clone https://github.com/<your-user>/atlas-finance.git
cd atlas-finance

# 2. Create your local secrets file (gitignored — stays on your machine)
cp .env.docker.example .env.docker

# 3. Generate the two secrets and paste them into .env.docker
python3 -c "import secrets; print('JWT_SECRET=' + secrets.token_hex(32))"
python3 -c "from cryptography.fernet import Fernet; print('FIELD_ENCRYPTION_KEY=' + Fernet.generate_key().decode())"

# (Optional) If you want the AI assistant + Google Calendar locally, also fill in
# EMERGENT_LLM_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET in .env.docker.

# 4. Bring everything up
docker compose up -d

# 5. Open http://localhost:3000 — sign up — done.
```

To stop: `docker compose down`. To wipe data and start over: `docker compose down -v`.

### What you get

| Service | Bound to | Notes |
|---|---|---|
| MongoDB 7 | `127.0.0.1:27017` | Loopback-only — invisible to LAN/internet |
| FastAPI backend | `127.0.0.1:8001` | Same |
| React frontend | `127.0.0.1:3000` | Same |
| Persistent volume | `atlas-mongo-data` | Survives container restarts |

### Optional cloud calls (all opt-in, all off by default)

| Feature | Set in `.env.docker` | Talks to |
|---|---|---|
| Yahoo Finance prices | (always on; just don't use Investments to disable) | query1.finance.yahoo.com |
| AI Assistant (Claude) | `EMERGENT_LLM_KEY=…` | Emergent proxy → api.anthropic.com |
| Google Calendar sync | `GOOGLE_CLIENT_ID=…` + `GOOGLE_CLIENT_SECRET=…` | accounts.google.com |

If you leave all three blank, the only outbound call the app makes is the optional Yahoo Finance lookup when you click "Refresh prices" on the Investments page.

### Local backups

```bash
# Daily Mongo dump → copy to iCloud / Dropbox / external drive
docker exec atlas-mongo sh -c 'mongodump --archive --gzip' > "atlas-$(date +%F).gz"

# Restore later if needed
gunzip -c atlas-2026-02-15.gz | docker exec -i atlas-mongo mongorestore --archive --gzip --drop
```

> Even better: from **Settings → Encrypted backup** you can download a password-encrypted `.atlas` file that contains your entire account. The file is unreadable without your backup password — even to me. Keep a copy on a USB drive.

---

# Part C — Host it in the cloud (Render + Netlify + MongoDB Atlas)

All free-tier. Setup time: ~25 min.

### Prerequisites
| Service | Why | Free? |
|---|---|---|
| **MongoDB Atlas** — https://cloud.mongodb.com | Database | Yes (M0 shared) |
| **Render** — https://dashboard.render.com | Backend host | Yes |
| **Netlify** — https://app.netlify.com | Frontend host | Yes |
| **Google Cloud** — https://console.cloud.google.com | OAuth + Calendar API | Yes |
| **Emergent LLM Key** | Claude AI assistant (optional) | In your Emergent profile |

### Step 1 — MongoDB Atlas (5 min)

1. Create a free **M0 cluster** (a Europe region near you: Ireland or Frankfurt).
2. **Database Access** → add a user with password authentication.
3. **Network Access** → add IP `0.0.0.0/0` (allow from anywhere — easiest; lock it down later).
4. **Database → Connect → Drivers** → copy the connection string:

```
mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
```

### Step 2 — Render backend (10 min)

1. https://dashboard.render.com → **New → Blueprint** → choose your GitHub repo.
2. Render reads `render.yaml` automatically and proposes the `atlas-finance-api` service (Docker, Frankfurt, free plan).
3. Render prompts you for the non-synced secrets — fill in:

   | Variable | Value |
   |---|---|
   | `MONGO_URL` | Atlas connection string from Step 1 |
   | `CORS_ORIGINS` | Leave as `https://placeholder` for now |
   | `FRONTEND_URL` | Same placeholder for now |
   | `EMERGENT_LLM_KEY` | Optional — from your Emergent profile (only for the AI assistant) |
   | `GOOGLE_CLIENT_ID` | Fill in after Step 4 |
   | `GOOGLE_CLIENT_SECRET` | Fill in after Step 4 |
   | `JWT_SECRET` | Auto-generated by Render |
   | `FIELD_ENCRYPTION_KEY` | Generate now: `python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |

4. Click **Apply**. Wait ~3–5 min for the first build.
5. Visit `/api/` on the Render URL — you should see `{"ok": true}`.

> 💤 Render's free tier sleeps after 15 min of inactivity → first request after a sleep takes ~30 s. Free fix is in **Step 6** below (UptimeRobot).

### Step 3 — Netlify frontend (5 min)

1. https://app.netlify.com → **Add new site → Import from Git** → choose the same repo.
2. Netlify auto-reads `netlify.toml`. No manual build config needed.
3. **Site settings → Environment variables** → add:

   | Variable | Value |
   |---|---|
   | `REACT_APP_BACKEND_URL` | Render URL from Step 2 (e.g. `https://atlas-finance-api.onrender.com`) |

4. **Deploys → Trigger deploy → Deploy site**. Wait ~2 min.
5. You get a URL like `https://atlas-finance.netlify.app`. Rename it under **Domain management → Options → Edit site name**.

### Step 4 — Google OAuth (5 min, optional but needed for Calendar)

1. https://console.cloud.google.com → create a project.
2. **APIs & Services → Library** → enable **Google Calendar API**.
3. **OAuth consent screen** → External → app name + your email. Add yourself as a **test user**.
4. **Credentials → Create credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins**: `https://<your-site>.netlify.app`
   - **Authorized redirect URIs**: `https://<your-api>.onrender.com/api/oauth/calendar/callback`
5. Copy **Client ID** + **Client secret** → paste into Render env vars (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`). Render redeploys automatically.

### Step 5 — Wire CORS together

Back in Render → `atlas-finance-api` → **Environment**:

| Variable | Value |
|---|---|
| `CORS_ORIGINS` | `https://<your-site>.netlify.app` (no trailing slash) |
| `FRONTEND_URL` | `https://<your-site>.netlify.app` |

Save → Render redeploys. After ~1 min, visit the Netlify URL → sign up → start using Atlas Finance.

### Step 6 — Skip Render cold starts (free, 2 min)

1. Sign up at https://uptimerobot.com (free, 50 monitors).
2. **+ Add new monitor → HTTP(s)** → URL `https://<your-api>.onrender.com/api/`, interval 5 min.
3. Done. Your backend stays warm 24/7.

---

# Part D — First-run setup checklist (do this after either install)

Do these once, in this order:

### 1. Sign up for an account

The first user you create is just your normal account. No "admin" magic.

### 2. Enable two-factor authentication

1. **Settings → Two-factor**.
2. Enter your password to begin.
3. Scan the QR code with your authenticator app (Google Authenticator, Authy, 1Password, Bitwarden, iOS Passwords).
4. Type the 6-digit code → click **Verify & enable**.
5. **Save the 10 backup codes** to your password manager *immediately* — you only see them once. Each code works exactly one time if you lose your authenticator.

### 3. Download an encrypted backup

**Settings → Encrypted backup** → pick a strong backup password → **Download encrypted backup**. The `.atlas` file is unreadable without the password. Keep a copy on a USB stick or in iCloud / Dropbox. Repeat monthly.

### 4. Add your accounts and import statements

- **Money → Add account** for each bank account, credit card, investment broker, cash wallet.
- **Money → Import CSV** → choose the target bank account → drop the CSV. Atlas auto-detects ABN AMRO / ING / Rabobank / Generic formats and auto-categorizes via Claude.

### 5. Connect Google Calendar (optional)

- **Plan → Connect Google Calendar**, pick the calendars to show.
- **Planning → Recurring → Calendar view → Sync month to Google** to push each month's bills to your Google primary calendar as all-day events.

---

# Part E — Security model

Atlas is built to hold real financial data. The defaults:

- **Bcrypt** (cost 12) for passwords. Never logged, never stored in plaintext.
- **Brute-force lockout**: 8 failed sign-in/registration attempts per IP per 15 min → HTTP 429.
- **Two-factor authentication (TOTP)** via any RFC 6238 authenticator. Secrets Fernet-encrypted at rest.
- **One-time backup codes**: 10 generated at enrollment, bcrypt-hashed. Each consumed atomically on use.
- **16-hour rolling sessions**: JWT stored in `localStorage` with an expiry timestamp, sent via `Authorization: Bearer` header. No persistent cookies.
- **At-rest encryption** (Fernet — AES-128-CBC + HMAC-SHA256) for Google OAuth tokens whenever `FIELD_ENCRYPTION_KEY` is set.
- **Encrypted local backups** with PBKDF2-SHA256 (480 000 iterations, OWASP 2023) + Fernet. Password sent via multipart form so it never lands in proxy logs.
- **Per-user data isolation** enforced on every endpoint. Every record carries `user_id` and every query filters by it.
- **CORS strictly locked** to `FRONTEND_URL`. No wildcard origins.
- **HTTPS everywhere** (Render + Netlify auto-provision certs).
- **Per-user audit log** — every sign-in, security change, export, restore. Capped at 1000 events.
- **One-click permanent account deletion** with password + literal "DELETE" confirmation.
- **No third-party trackers**, no analytics SDKs, no Sentry.
- **No secrets in the React bundle** — only `REACT_APP_BACKEND_URL` is public.

---

# Part F — Troubleshooting

| Symptom | Fix |
|---|---|
| `Login keeps failing on the live site` | `CORS_ORIGINS` in Render must match your Netlify URL exactly (no trailing slash). |
| `Calendar OAuth 400/404` | The **Authorized redirect URI** in Google Cloud must be exactly `https://<api>.onrender.com/api/oauth/calendar/callback`. |
| `Render says "Application failed to respond"` | Cold start — wait 30 s, or set up UptimeRobot (Part C → Step 6). |
| `AI assistant returns blank` | `EMERGENT_LLM_KEY` is missing or out of credit (Emergent Profile → Universal Key → Add balance). |
| `Atlas connection refused` | Atlas → Network Access → add `0.0.0.0/0`. |
| `Frontend builds but page is blank` | `REACT_APP_BACKEND_URL` typo in Netlify env. Must start with `https://`. |
| `2FA code keeps rejecting` | Time drift on your phone. Make sure your phone clock is set to "Automatic" / NTP. Or use a backup code. |
| `Lost authenticator and all backup codes` | The only recovery path is **Account deletion** (Part D / Settings → Danger zone) → re-create. Sorry — there is no admin password reset. |
| `Forgot encrypted backup password` | The file is unrecoverable. Always store the backup password in your password manager. |

---

## License

MIT. Use it, modify it, host it however you like.
