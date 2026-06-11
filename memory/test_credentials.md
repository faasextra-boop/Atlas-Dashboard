# Atlas Finance — Test Credentials

## Admin / Test User
A test user is pre-seeded:

- **Email**: `test@atlas.app`
- **Password**: `atlas1234`
- **Provider**: email

To create (idempotent — 400 if already exists):
```
curl -X POST $REACT_APP_BACKEND_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@atlas.app","password":"atlas1234","name":"Test Student"}'
```

## Auth endpoints
- `POST /api/auth/register` — `{email, password, name}` → returns `{access_token, ...}`
- `POST /api/auth/login` — `{email, password}` → returns `{access_token, ...}`
- `POST /api/auth/session` — Emergent Google `session_id` exchange → returns `{access_token, ...}`
- `GET  /api/auth/me` — requires `Authorization: Bearer <token>`
- `POST /api/auth/logout`

## Auth model (strict re-login)
- Frontend stores JWT in **`sessionStorage`** under key `atlas-auth-token`.
- All API calls send `Authorization: Bearer <token>` (no cookies — `withCredentials: false`).
- Closing the browser/tab clears `sessionStorage` → user MUST re-authenticate every time.
- JWT lifetime: 24 h (server side).
- After login, call `POST /api/seed/demo` to load sample data.
