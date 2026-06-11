"""Atlas Finance backend tests — v2 features: notifications, preferences threshold, reports."""
import os
import uuid
import pytest
import requests

BASE = (os.environ.get("REACT_APP_BACKEND_URL") or "https://money-compass-138.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    email = f"v2user+{uuid.uuid4().hex[:8]}@atlas.app"
    r = s.post(f"{API}/auth/register", json={"email": email, "password": "atlas1234", "name": "V2"})
    assert r.status_code == 200, r.text
    s.headers.update({"Authorization": f"Bearer {r.json()['access_token']}"})
    # Seed demo
    r = s.post(f"{API}/seed/demo")
    assert r.status_code == 200
    return s


# -------- Preferences: large_txn_threshold + dismissed_notifications defaults --------
def test_prefs_defaults_include_new_fields(client):
    r = client.get(f"{API}/preferences")
    assert r.status_code == 200
    d = r.json()
    assert "large_txn_threshold" in d
    assert "dismissed_notifications" in d
    assert isinstance(d["dismissed_notifications"], list)
    assert d["large_txn_threshold"] == 250.0 or isinstance(d["large_txn_threshold"], (int, float))


def test_prefs_threshold_persist(client):
    r = client.put(f"{API}/preferences", json={"large_txn_threshold": 100})
    assert r.status_code == 200, r.text
    assert r.json()["large_txn_threshold"] == 100
    # GET should reflect
    r2 = client.get(f"{API}/preferences").json()
    assert r2["large_txn_threshold"] == 100


# -------- Notifications --------
def test_notifications_list(client):
    r = client.get(f"{API}/notifications")
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    # Each item must have shape
    for it in items:
        assert "id" in it and "kind" in it and "title" in it


def test_notifications_lower_threshold_yields_more_largetxn(client):
    # set threshold high first
    client.put(f"{API}/preferences", json={"large_txn_threshold": 100000})
    high = client.get(f"{API}/notifications").json()
    high_lg = [x for x in high if x["kind"] == "large_txn"]
    # set threshold very low
    client.put(f"{API}/preferences", json={"large_txn_threshold": 1})
    low = client.get(f"{API}/notifications").json()
    low_lg = [x for x in low if x["kind"] == "large_txn"]
    assert len(low_lg) >= len(high_lg)
    # restore
    client.put(f"{API}/preferences", json={"large_txn_threshold": 250})


def test_notifications_dismiss_persists(client):
    # Make sure there's at least one notification: seed a recent large tx
    accts = client.get(f"{API}/accounts").json()
    aid = accts[0]["id"]
    import datetime as dt
    today = dt.date.today().isoformat()
    tx = client.post(f"{API}/transactions", json={
        "account_id": aid, "date": today, "description": "TEST_big",
        "category": "Other", "amount": -999.99
    }).json()
    # lower threshold to ensure
    client.put(f"{API}/preferences", json={"large_txn_threshold": 50})
    items = client.get(f"{API}/notifications").json()
    assert len(items) >= 1
    target = next((x for x in items if x["kind"] == "large_txn"), items[0])
    # dismiss
    r = client.post(f"{API}/notifications/dismiss", json={"ids": [target["id"]]})
    assert r.status_code == 200
    items2 = client.get(f"{API}/notifications").json()
    ids2 = {x["id"] for x in items2}
    assert target["id"] not in ids2
    # cleanup tx
    client.delete(f"{API}/transactions/{tx['id']}")


def test_notifications_unauth():
    r = requests.get(f"{API}/notifications")
    assert r.status_code == 401
    r = requests.post(f"{API}/notifications/dismiss", json={"ids": []})
    assert r.status_code == 401


# -------- Reports --------
def test_report_summary(client):
    r = client.get(f"{API}/reports/summary", params={"date_from": "2026-01-01", "date_to": "2026-12-31"})
    assert r.status_code == 200, r.text
    d = r.json()
    for k in ["income", "spent", "net", "savings_rate", "by_category", "by_month", "largest", "tx_count"]:
        assert k in d, f"missing {k}"
    assert isinstance(d["by_category"], list)
    assert isinstance(d["largest"], list)


def test_report_csv(client):
    r = client.get(f"{API}/reports/csv", params={"date_from": "2026-01-01", "date_to": "2026-12-31"})
    assert r.status_code == 200
    assert r.headers.get("content-type", "").startswith("text/csv")
    cd = r.headers.get("content-disposition", "")
    assert "attachment" in cd.lower()
    first_line = r.text.splitlines()[0]
    assert first_line == "Date,Description,Category,Amount (EUR),Account ID"


def test_report_pdf(client):
    r = client.get(f"{API}/reports/pdf", params={"date_from": "2026-01-01", "date_to": "2026-12-31"})
    assert r.status_code == 200
    assert r.headers.get("content-type", "").startswith("application/pdf")
    assert r.content[:4] == b"%PDF"


def test_reports_unauth():
    for path in ["/reports/summary", "/reports/csv", "/reports/pdf"]:
        r = requests.get(f"{API}{path}", params={"date_from": "2026-01-01", "date_to": "2026-12-31"})
        assert r.status_code == 401, path
