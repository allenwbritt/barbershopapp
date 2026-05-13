"""Backend tests for The Barbershop Inc.

Covers: auth (OTP), users, barbers, services, wallet (simulate + topup),
memberships, bookings (CRUD + checkin + cancel), notifications, barber dashboard.
"""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def auth(session):
    email = f"TEST_{uuid.uuid4().hex[:8]}@bbs.com"
    r = session.post(f"{API}/auth/send-otp", json={"email": email}, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "dev_otp" in data, "dev_otp must be present in DEV_MODE"
    otp = data["dev_otp"]

    r = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp}, timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "token" in body and "user" in body
    return {"email": email, "otp": otp, "token": body["token"], "user": body["user"]}


@pytest.fixture
def auth_headers(auth):
    return {"Authorization": f"Bearer {auth['token']}", "Content-Type": "application/json"}


# ---------- Health ----------
def test_root_health(session):
    r = session.get(f"{API}/", timeout=15)
    assert r.status_code == 200
    assert r.json().get("status") == "ok"


# ---------- Auth ----------
class TestAuth:
    def test_send_otp_returns_dev_otp(self, session):
        email = f"TEST_send_{uuid.uuid4().hex[:6]}@bbs.com"
        r = session.post(f"{API}/auth/send-otp", json={"email": email}, timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data.get("email") == email
        assert isinstance(data.get("dev_otp"), str) and len(data["dev_otp"]) == 6

    def test_verify_otp_wrong_returns_400(self, session):
        email = f"TEST_wrong_{uuid.uuid4().hex[:6]}@bbs.com"
        session.post(f"{API}/auth/send-otp", json={"email": email})
        r = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": "000000"})
        assert r.status_code == 400

    def test_verify_otp_correct_returns_token(self, session):
        email = f"TEST_correct_{uuid.uuid4().hex[:6]}@bbs.com"
        otp = session.post(f"{API}/auth/send-otp", json={"email": email}).json()["dev_otp"]
        r = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp})
        assert r.status_code == 200
        body = r.json()
        assert body["user"]["email"] == email
        assert body["user"]["role"] == "customer"
        assert body["user"]["wallet_balance_cents"] == 0


# ---------- User ----------
class TestMe:
    def test_get_me_with_token(self, session, auth_headers, auth):
        r = session.get(f"{API}/me", headers=auth_headers)
        assert r.status_code == 200
        assert r.json()["email"] == auth["email"]

    def test_get_me_without_token(self, session):
        r = session.get(f"{API}/me")
        assert r.status_code == 401


# ---------- Barbers & Services ----------
class TestCatalog:
    def test_list_barbers(self, session):
        r = session.get(f"{API}/barbers")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        # Seeded set is 4, but admin CRUD tests may add/remove rows over time.
        # Validate minimum seed coverage + correct shape instead of an exact count.
        assert len(data) >= 4, f"expected at least 4 barbers, got {len(data)}"
        for b in data:
            assert {"id", "name", "rating", "status"}.issubset(b.keys())

    def test_list_services(self, session):
        r = session.get(f"{API}/services")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        # Same rationale as barbers: tolerate residue from admin service CRUD tests.
        assert len(data) >= 5, f"expected at least 5 services, got {len(data)}"
        for s in data:
            assert {"id", "name", "price_cents", "duration_min"}.issubset(s.keys())


# ---------- Wallet ----------
class TestWallet:
    def test_get_wallet(self, session, auth_headers):
        r = session.get(f"{API}/wallet", headers=auth_headers)
        assert r.status_code == 200
        body = r.json()
        assert "balance_cents" in body
        assert "reload_options" in body and len(body["reload_options"]) == 4
        assert isinstance(body["transactions"], list)

    def test_topup_simulate_credits_wallet(self, session, auth_headers):
        before = session.get(f"{API}/wallet", headers=auth_headers).json()["balance_cents"]
        r = session.post(f"{API}/wallet/topup/simulate", headers=auth_headers,
                         json={"amount_cents": 10000})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "completed"
        # 100 + 10 bonus = 110
        assert body["credited_cents"] == 11000
        after = session.get(f"{API}/wallet", headers=auth_headers).json()["balance_cents"]
        assert after - before == 11000

    def test_topup_stripe_returns_checkout_url(self, session, auth_headers):
        r = session.post(f"{API}/wallet/topup", headers=auth_headers,
                         json={"amount_cents": 5000})
        # Stripe test mode key may not exist; accept 200 or 500 with stripe error
        if r.status_code == 200:
            body = r.json()
            assert body.get("checkout_url", "").startswith("http")
            assert "session_id" in body
        else:
            pytest.skip(f"Stripe checkout not available: {r.status_code} {r.text[:120]}")


# ---------- Memberships ----------
class TestMemberships:
    def test_list_memberships(self, session):
        r = session.get(f"{API}/memberships")
        assert r.status_code == 200
        data = r.json()
        assert len(data) == 4
        tiers = [p["tier"] for p in data]
        assert tiers == ["Gentleman", "Executive", "Black Tie", "Founders Club"]

    def test_subscribe_insufficient_balance(self, session):
        # New user, no balance
        email = f"TEST_nobal_{uuid.uuid4().hex[:6]}@bbs.com"
        otp = session.post(f"{API}/auth/send-otp", json={"email": email}).json()["dev_otp"]
        token = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp}).json()["token"]
        h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        r = session.post(f"{API}/memberships/subscribe", headers=h, json={"tier": "Gentleman"})
        assert r.status_code == 402

    def test_subscribe_after_topup(self, session):
        email = f"TEST_sub_{uuid.uuid4().hex[:6]}@bbs.com"
        otp = session.post(f"{API}/auth/send-otp", json={"email": email}).json()["dev_otp"]
        token = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp}).json()["token"]
        h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        # Fund wallet with 100 → 110
        session.post(f"{API}/wallet/topup/simulate", headers=h, json={"amount_cents": 10000})
        r = session.post(f"{API}/memberships/subscribe", headers=h, json={"tier": "Gentleman"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["membership_tier"] == "Gentleman"
        assert body["wallet_balance_cents"] == 11000 - 4900


# ---------- Bookings ----------
class TestBookings:
    def _book(self, session, auth_headers):
        services = session.get(f"{API}/services").json()
        barbers = session.get(f"{API}/barbers").json()
        slot = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
        r = session.post(f"{API}/bookings", headers=auth_headers, json={
            "barber_id": barbers[0]["id"],
            "service_id": services[0]["id"],
            "slot": slot,
        })
        return r

    def test_create_booking(self, session, auth_headers):
        r = self._book(session, auth_headers)
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["status"] == "confirmed"
        assert len(b["checkin_code"]) == 7
        assert b["id"]
        # GET verifies persistence
        g = session.get(f"{API}/bookings/{b['id']}", headers=auth_headers)
        assert g.status_code == 200
        assert g.json()["checkin_code"] == b["checkin_code"]

    def test_list_bookings(self, session, auth_headers):
        self._book(session, auth_headers)
        r = session.get(f"{API}/bookings", headers=auth_headers)
        assert r.status_code == 200
        assert len(r.json()) >= 1

    def test_checkin(self, session, auth_headers):
        b = self._book(session, auth_headers).json()
        r = session.post(f"{API}/bookings/checkin", headers=auth_headers,
                         json={"booking_id": b["id"]})
        assert r.status_code == 200
        assert r.json()["status"] == "checked_in"
        # verify
        g = session.get(f"{API}/bookings/{b['id']}", headers=auth_headers).json()
        assert g["status"] == "checked_in"

    def test_cancel(self, session, auth_headers):
        b = self._book(session, auth_headers).json()
        r = session.post(f"{API}/bookings/{b['id']}/cancel", headers=auth_headers)
        assert r.status_code == 200
        g = session.get(f"{API}/bookings/{b['id']}", headers=auth_headers).json()
        assert g["status"] == "cancelled"


# ---------- Notifications ----------
class TestNotifications:
    def test_list_and_mark_read(self, session, auth_headers):
        r = session.get(f"{API}/notifications", headers=auth_headers)
        assert r.status_code == 200
        notifs = r.json()
        assert isinstance(notifs, list) and len(notifs) >= 1
        nid = notifs[0]["id"]
        m = session.post(f"{API}/notifications/{nid}/read", headers=auth_headers)
        assert m.status_code == 200


# ---------- Barber dashboard ----------
class TestBarberDashboard:
    def test_dashboard(self, session, auth_headers):
        r = session.get(f"{API}/barber/dashboard", headers=auth_headers)
        assert r.status_code == 200
        body = r.json()
        assert "barber" in body
        assert "appointments" in body
        assert "earnings_today_cents" in body
