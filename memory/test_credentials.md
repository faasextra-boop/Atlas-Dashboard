# Atlas Finance — Test Credentials

## Admin / Test User
A test user can be created via the registration endpoint.

- **Email**: `test@atlas.app`
- **Password**: `atlas1234`
- **Provider**: email

To create:
```
curl -X POST $REACT_APP_BACKEND_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@atlas.app","password":"atlas1234","name":"Test Student"}'
```

## Auth endpoints
- `POST /api/auth/register` — `{email, password, name}`
- `POST /api/auth/login` — `{email, password}`
- `POST /api/auth/session` — Emergent Google session_id exchange
- `GET  /api/auth/me`
- `POST /api/auth/logout`

## Notes
- Currency fixed to EUR with nl-NL locale.
- JWT cookies: `access_token` (HttpOnly, SameSite=None, Secure, 7 days)
- Google session: `session_token` cookie (HttpOnly)
- After login, call `POST /api/seed/demo` to load sample data.
