"""Atlas Finance backend tests"""
import os, uuid, time
import pytest
import requests

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://money-compass-138.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"


@pytest.fixture(scope="session")
def client():
    s = requests.Session()
    email = f"newuser+{uuid.uuid4().hex[:8]}@atlas.app"
    r = s.post(f"{API}/auth/register", json={"email": email, "password": "atlas1234", "name": "Tester"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["email"] == email
    s.headers.update({"Authorization": f"Bearer {data['access_token']}"})
    s.email = email
    s.token = data["access_token"]
    s.user_id = data["user_id"]
    return s


def test_health():
    r = requests.get(f"{API}/")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_register_duplicate(client):
    r = requests.post(f"{API}/auth/register", json={"email": client.email, "password": "x", "name": "n"})
    assert r.status_code == 400


def test_login(client):
    r = requests.post(f"{API}/auth/login", json={"email": client.email, "password": "atlas1234"})
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_login_bad(client):
    r = requests.post(f"{API}/auth/login", json={"email": client.email, "password": "wrong"})
    assert r.status_code == 401


def test_me(client):
    r = client.get(f"{API}/auth/me")
    assert r.status_code == 200
    assert r.json()["email"] == client.email


def test_me_unauth():
    r = requests.get(f"{API}/auth/me")
    assert r.status_code == 401


def test_seed_demo(client):
    r = client.post(f"{API}/seed/demo")
    assert r.status_code == 200
    # accounts created
    a = client.get(f"{API}/accounts").json()
    assert len(a) >= 4
    t = client.get(f"{API}/transactions").json()
    assert len(t) >= 10
    b = client.get(f"{API}/budgets", params={"month": time.strftime("%Y-%m")}).json()
    assert len(b) >= 5
    g = client.get(f"{API}/goals").json()
    assert len(g) >= 3
    rc = client.get(f"{API}/recurring").json()
    assert len(rc) >= 3
    tr = client.get(f"{API}/trips").json()
    assert len(tr) >= 1 and "spent" in tr[0]


def test_accounts_crud(client):
    r = client.post(f"{API}/accounts", json={"name": "TEST_acct", "type": "checking", "balance": 100})
    assert r.status_code == 200
    aid = r.json()["id"]
    assert "_id" not in r.json()
    r = client.delete(f"{API}/accounts/{aid}")
    assert r.status_code == 200


def test_transactions_create_and_balance(client):
    accts = client.get(f"{API}/accounts").json()
    aid = accts[0]["id"]
    before = accts[0]["balance"]
    r = client.post(f"{API}/transactions", json={
        "account_id": aid, "date": "2026-01-15", "description": "TEST_tx",
        "category": "Coffee", "amount": -10.0
    })
    assert r.status_code == 200
    tx_id = r.json()["id"]
    accts2 = client.get(f"{API}/accounts").json()
    a2 = next(a for a in accts2 if a["id"] == aid)
    assert abs(a2["balance"] - (before - 10.0)) < 0.01
    # filter
    r = client.get(f"{API}/transactions", params={"q": "TEST_tx"})
    assert any(t["id"] == tx_id for t in r.json())
    # delete reverses balance
    client.delete(f"{API}/transactions/{tx_id}")
    a3 = next(a for a in client.get(f"{API}/accounts").json() if a["id"] == aid)
    assert abs(a3["balance"] - before) < 0.01


def test_budgets_upsert(client):
    month = time.strftime("%Y-%m")
    r = client.post(f"{API}/budgets", json={"month": month, "category": "Coffee", "amount": 50})
    assert r.status_code == 200
    r2 = client.post(f"{API}/budgets", json={"month": month, "category": "Coffee", "amount": 75})
    assert r2.status_code == 200 and r2.json()["amount"] == 75


def test_goals_put(client):
    g = client.get(f"{API}/goals").json()[0]
    r = client.put(f"{API}/goals/{g['id']}", json={
        "name": g["name"], "target_amount": g["target_amount"], "current_amount": 999.0
    })
    assert r.status_code == 200 and r.json()["current_amount"] == 999.0


def test_dashboard_summary(client):
    r = client.get(f"{API}/dashboard/summary")
    assert r.status_code == 200
    d = r.json()
    for k in ["net_worth", "monthly_spent", "runway_months", "upcoming_bills", "cash", "savings", "investments"]:
        assert k in d
    assert isinstance(d["upcoming_bills"], list)


def test_net_worth_history(client):
    r = client.get(f"{API}/dashboard/net-worth-history")
    assert r.status_code == 200
    h = r.json()
    assert isinstance(h, list) and len(h) >= 6
    assert "month" in h[0] and "net_worth" in h[0]


def test_spending_by_category(client):
    r = client.get(f"{API}/dashboard/spending-by-category")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_ai_chat(client):
    r = client.post(f"{API}/ai/chat", json={"message": "What is my net worth?"}, timeout=60)
    assert r.status_code == 200, r.text
    assert "reply" in r.json() and len(r.json()["reply"]) > 5


def test_logout(client):
    # use a fresh cookie session
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": client.email, "password": "atlas1234"})
    assert r.status_code == 200
    assert "access_token" in s.cookies
    r = s.post(f"{API}/auth/logout")
    assert r.status_code == 200
