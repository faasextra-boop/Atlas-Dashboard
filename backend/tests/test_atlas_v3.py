"""Atlas Finance v3 tests — 2FA, password change, audit log, encrypted export/restore, account deletion."""
import os
import time
import uuid
import pytest
import requests
import pyotp

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://money-compass-138.preview.emergentagent.com").rstrip("/")
API = BASE_URL + "/api"


def _new_user():
    """Create a throwaway user. Returns (email, password, token, user_id)."""
    email = f"v3user_{uuid.uuid4().hex[:10]}@atlas.app"
    pwd = "passw0rd-test"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": pwd, "name": "V3"})
    assert r.status_code == 200, r.text
    data = r.json()
    return email, pwd, data["access_token"], data["user_id"]


def _h(token):
    return {"Authorization": f"Bearer {token}"}


# ---------- 2FA status / enroll / verify / login / disable ----------
class TestTwoFactor:
    def test_status_defaults(self):
        _, _, tok, _ = _new_user()
        r = requests.get(f"{API}/auth/2fa/status", headers=_h(tok))
        assert r.status_code == 200
        d = r.json()
        assert d["enabled"] is False
        assert d["pending"] is False
        assert d["backup_codes_remaining"] == 0

    def test_enroll_wrong_password(self):
        _, _, tok, _ = _new_user()
        r = requests.post(f"{API}/auth/2fa/enroll", headers=_h(tok), json={"password": "WRONG"})
        assert r.status_code == 401

    def test_enroll_returns_uri_secret_qr_and_is_idempotent(self):
        _, pwd, tok, _ = _new_user()
        r = requests.post(f"{API}/auth/2fa/enroll", headers=_h(tok), json={"password": pwd})
        assert r.status_code == 200
        d = r.json()
        assert "provisioning_uri" in d and d["provisioning_uri"].startswith("otpauth://")
        assert "secret" in d and len(d["secret"]) >= 16
        assert d["qr_png_base64"].startswith("data:image/png;base64,")
        # second call before activation must succeed (overwrites pending)
        r2 = requests.post(f"{API}/auth/2fa/enroll", headers=_h(tok), json={"password": pwd})
        assert r2.status_code == 200

    def test_full_2fa_flow_login_and_backup_code(self):
        email, pwd, tok, _ = _new_user()
        # enroll
        r = requests.post(f"{API}/auth/2fa/enroll", headers=_h(tok), json={"password": pwd})
        secret = r.json()["secret"]
        # verify with current code
        code = pyotp.TOTP(secret).now()
        r = requests.post(f"{API}/auth/2fa/verify", headers=_h(tok), json={"code": code})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        backups = body["backup_codes"]
        assert len(backups) == 10
        # status reflects enabled + 10 remaining
        r = requests.get(f"{API}/auth/2fa/status", headers=_h(tok))
        s = r.json()
        assert s["enabled"] is True and s["backup_codes_remaining"] == 10

        # login without TOTP -> 401 with 2FA in detail
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})
        assert r.status_code == 401
        assert "2FA" in r.text

        # login with TOTP -> 200
        # wait at least 1s in case of step boundary; reuse same code via valid_window
        code = pyotp.TOTP(secret).now()
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd, "totp": code})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("totp_enabled") is True and "access_token" in d
        new_tok = d["access_token"]

        # backup code works once
        bc = backups[0]
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd, "totp": bc})
        assert r.status_code == 200, r.text
        time.sleep(1.5)  # let async backup-code consumption flush
        # second use of same code must fail
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd, "totp": bc})
        assert r.status_code == 401, r.text
        # backup_codes_remaining decremented to 9
        r = requests.get(f"{API}/auth/2fa/status", headers=_h(new_tok))
        assert r.json()["backup_codes_remaining"] == 9

        # disable with wrong password
        c = pyotp.TOTP(secret).now()
        r = requests.post(f"{API}/auth/2fa/disable", headers=_h(new_tok), json={"password": "WRONG", "code": c})
        assert r.status_code == 401
        # disable with wrong code
        r = requests.post(f"{API}/auth/2fa/disable", headers=_h(new_tok), json={"password": pwd, "code": "000000"})
        assert r.status_code == 401
        # disable correctly
        c = pyotp.TOTP(secret).now()
        r = requests.post(f"{API}/auth/2fa/disable", headers=_h(new_tok), json={"password": pwd, "code": c})
        assert r.status_code == 200, r.text
        r = requests.get(f"{API}/auth/2fa/status", headers=_h(new_tok))
        assert r.json()["enabled"] is False


# ---------- Password change ----------
class TestPasswordChange:
    def test_wrong_current_password(self):
        _, _, tok, _ = _new_user()
        r = requests.post(f"{API}/auth/password", headers=_h(tok),
                          json={"current_password": "WRONG", "new_password": "newpass123"})
        assert r.status_code == 401

    def test_short_new_password(self):
        _, pwd, tok, _ = _new_user()
        r = requests.post(f"{API}/auth/password", headers=_h(tok),
                          json={"current_password": pwd, "new_password": "short"})
        assert r.status_code == 400

    def test_change_succeeds_and_login_with_new(self):
        email, pwd, tok, _ = _new_user()
        new_pw = "brandnew-9999"
        r = requests.post(f"{API}/auth/password", headers=_h(tok),
                          json={"current_password": pwd, "new_password": new_pw})
        assert r.status_code == 200, r.text
        # old must fail
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})
        assert r.status_code == 401
        # new must work
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": new_pw})
        assert r.status_code == 200


# ---------- Audit ----------
class TestAudit:
    def test_audit_returns_events_recent_first(self):
        email, pwd, tok, _ = _new_user()
        # generate a couple events
        requests.post(f"{API}/auth/login", json={"email": email, "password": "WRONG"})  # login_fail
        requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})       # login_ok
        time.sleep(0.5)
        r = requests.get(f"{API}/audit", headers=_h(tok))
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list) and len(items) >= 2
        kinds = [it["event_kind"] for it in items]
        assert "register" in kinds
        # sorted desc by created_at
        ts = [it["created_at"] for it in items]
        assert ts == sorted(ts, reverse=True)
        # ip + user_agent captured on at least one
        assert any(it.get("user_agent") for it in items)


# ---------- Encrypted export/restore ----------
class TestBackup:
    def test_export_too_short_password(self):
        _, _, tok, _ = _new_user()
        r = requests.post(f"{API}/export/encrypted", headers=_h(tok), json={"password": "short"})
        assert r.status_code == 400

    def test_export_returns_atlasv1_blob(self):
        _, _, tok, _ = _new_user()
        r = requests.post(f"{API}/export/encrypted", headers=_h(tok), json={"password": "pw-1234567"})
        assert r.status_code == 200
        assert r.content[:7] == b"ATLASv1"
        assert "octet-stream" in r.headers.get("Content-Type", "")
        assert "attachment" in r.headers.get("Content-Disposition", "")

    def test_restore_wrong_password_400(self):
        _, _, tok, _ = _new_user()
        # create an account row so backup has content
        requests.post(f"{API}/accounts", headers=_h(tok),
                      json={"name": "Bkup", "type": "checking", "balance": 100})
        r = requests.post(f"{API}/export/encrypted", headers=_h(tok), json={"password": "rightpass1"})
        blob = r.content
        files = {"file": ("b.atlas", blob, "application/octet-stream")}
        r = requests.post(f"{API}/export/restore", headers=_h(tok), files=files,
                          data={"password": "wrongpass1", "mode": "merge"})
        assert r.status_code == 400
        assert "rong password" in r.text or "corrupt" in r.text.lower()

    def test_restore_merge_and_replace(self):
        _, _, tok, _ = _new_user()
        a = requests.post(f"{API}/accounts", headers=_h(tok),
                          json={"name": "BackupMe", "type": "checking", "balance": 12.5}).json()
        r = requests.post(f"{API}/export/encrypted", headers=_h(tok), json={"password": "rightpass1"})
        blob = r.content
        # delete account; restore merge should bring it back
        requests.delete(f"{API}/accounts/{a['id']}", headers=_h(tok))
        files = {"file": ("b.atlas", blob, "application/octet-stream")}
        r = requests.post(f"{API}/export/restore", headers=_h(tok), files=files,
                          data={"password": "rightpass1", "mode": "merge"})
        assert r.status_code == 200, r.text
        accs = requests.get(f"{API}/accounts", headers=_h(tok)).json()
        assert any(x["id"] == a["id"] for x in accs)
        # replace mode wipes then inserts: add an extra account, restore replace should drop it
        requests.post(f"{API}/accounts", headers=_h(tok),
                      json={"name": "Extra", "type": "cash", "balance": 5}).json()
        files = {"file": ("b.atlas", blob, "application/octet-stream")}
        r = requests.post(f"{API}/export/restore", headers=_h(tok), files=files,
                          data={"password": "rightpass1", "mode": "replace"})
        assert r.status_code == 200, r.text
        accs = requests.get(f"{API}/accounts", headers=_h(tok)).json()
        names = [x["name"] for x in accs]
        assert "BackupMe" in names and "Extra" not in names


# ---------- Account deletion ----------
class TestAccountDelete:
    def test_delete_wrong_confirm_400(self):
        _, pwd, tok, _ = _new_user()
        r = requests.delete(f"{API}/auth/account", headers=_h(tok),
                            json={"password": pwd, "confirm": "delete"})
        assert r.status_code == 400

    def test_delete_wrong_password_401(self):
        _, _, tok, _ = _new_user()
        r = requests.delete(f"{API}/auth/account", headers=_h(tok),
                            json={"password": "WRONG", "confirm": "DELETE"})
        assert r.status_code == 401

    def test_delete_succeeds_and_token_dead(self):
        _, pwd, tok, _ = _new_user()
        r = requests.delete(f"{API}/auth/account", headers=_h(tok),
                            json={"password": pwd, "confirm": "DELETE"})
        assert r.status_code == 200
        # /auth/me with same token → 401
        r = requests.get(f"{API}/auth/me", headers=_h(tok))
        assert r.status_code == 401


# ---------- Authorization ----------
class TestAuthz:
    @pytest.mark.parametrize("method,path,kwargs", [
        ("GET", "/auth/2fa/status", {}),
        ("POST", "/auth/2fa/enroll", {"json": {"password": "x"}}),
        ("POST", "/auth/2fa/verify", {"json": {"code": "123456"}}),
        ("POST", "/auth/2fa/disable", {"json": {"password": "x", "code": "1"}}),
        ("POST", "/auth/password", {"json": {"current_password": "x", "new_password": "yyyyyyyy"}}),
        ("GET", "/audit", {}),
        ("POST", "/export/encrypted", {"json": {"password": "12345678"}}),
        ("DELETE", "/auth/account", {"json": {"password": "x", "confirm": "DELETE"}}),
    ])
    def test_requires_bearer(self, method, path, kwargs):
        r = requests.request(method, f"{API}{path}", **kwargs)
        assert r.status_code == 401, f"{method} {path} -> {r.status_code}"


# ---------- Device-aware sessions ----------
class TestDeviceSessions:
    def test_list_sessions_marks_current(self):
        email, pwd, tok, _ = _new_user()
        r = requests.get(f"{API}/sessions", headers=_h(tok))
        assert r.status_code == 200
        rows = r.json()
        assert len(rows) >= 1
        cur = [x for x in rows if x.get("is_current")]
        assert len(cur) == 1
        assert "device_label" in cur[0]

    def test_second_login_creates_second_session(self):
        email, pwd, t1, _ = _new_user()
        # Pretend to be a different browser
        r = requests.post(
            f"{API}/auth/login",
            json={"email": email, "password": pwd},
            headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/537.36 Chrome/120"},
        )
        assert r.status_code == 200
        t2 = r.json()["access_token"]
        # Each token sees itself as current; combined list has both.
        s1 = requests.get(f"{API}/sessions", headers=_h(t1)).json()
        s2 = requests.get(f"{API}/sessions", headers=_h(t2)).json()
        assert any(x["is_current"] for x in s1)
        assert any(x["is_current"] for x in s2)
        # T1's "current" must NOT be T2's "current"
        cur1 = [x["sid"] for x in s1 if x["is_current"]][0]
        cur2 = [x["sid"] for x in s2 if x["is_current"]][0]
        assert cur1 != cur2
        assert len(s1) >= 2

    def test_revoke_other_session_kills_its_token(self):
        email, pwd, t1, _ = _new_user()
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})
        t2 = r.json()["access_token"]
        s1 = requests.get(f"{API}/sessions", headers=_h(t1)).json()
        other_sid = [x["sid"] for x in s1 if not x["is_current"]][0]
        rr = requests.post(f"{API}/sessions/{other_sid}/revoke", headers=_h(t1))
        assert rr.status_code == 200
        # t2 must now be 401
        me = requests.get(f"{API}/auth/me", headers=_h(t2))
        assert me.status_code == 401
        # t1 still works
        me1 = requests.get(f"{API}/auth/me", headers=_h(t1))
        assert me1.status_code == 200

    def test_revoke_others_keeps_current(self):
        email, pwd, t1, _ = _new_user()
        requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})
        requests.post(f"{API}/auth/login", json={"email": email, "password": pwd})
        # Should have at least 3 sessions
        before = requests.get(f"{API}/sessions", headers=_h(t1)).json()
        assert len(before) >= 3
        r = requests.post(f"{API}/sessions/revoke_others", headers=_h(t1))
        assert r.status_code == 200
        assert r.json()["revoked"] >= 2
        # Only the current one remains
        after = requests.get(f"{API}/sessions", headers=_h(t1)).json()
        assert len(after) == 1
        assert after[0]["is_current"] is True
        # And t1 still works
        me1 = requests.get(f"{API}/auth/me", headers=_h(t1))
        assert me1.status_code == 200

    def test_logout_revokes_current_session(self):
        email, pwd, t1, _ = _new_user()
        rr = requests.post(f"{API}/auth/logout", headers=_h(t1))
        assert rr.status_code == 200
        # Token can't be reused
        me = requests.get(f"{API}/auth/me", headers=_h(t1))
        assert me.status_code == 401

    def test_revoke_endpoints_require_bearer(self):
        for method, path, kwargs in [
            ("GET", "/sessions", {}),
            ("POST", "/sessions/sess_x/revoke", {}),
            ("POST", "/sessions/revoke_others", {}),
        ]:
            r = requests.request(method, f"{API}{path}", **kwargs)
            assert r.status_code == 401, f"{method} {path} -> {r.status_code}"
