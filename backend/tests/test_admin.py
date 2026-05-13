"""Admin backend tests for The Barbershop Inc.

Covers:
- admin OTP auth & role check
- /api/admin/overview KPIs (auth 401/403)
- /api/admin/bookings list + PATCH + audit
- /api/admin/customers + search + wallet-adjust + audit + negative balance
- /api/admin/barbers and /api/admin/services CRUD + audit entries
- /api/admin/transactions, /api/admin/memberships
- /api/admin/broadcast (audiences) + audit
- /api/admin/staff and /api/admin/users/{id}/role + audit
- /api/admin/reports
- /api/admin/audit
- customer regression: send/verify OTP for normal user still customer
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
ADMIN_EMAIL = "admin@bbs.com"


# ---------- helpers ----------
def _otp_login(session, email):
    r = session.post(f"{API}/auth/send-otp", json={"email": email}, timeout=30)
    assert r.status_code == 200, r.text
    otp = r.json()["dev_otp"]
    r = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp}, timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    return body["token"], body["user"]


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_auth(session):
    token, user = _otp_login(session, ADMIN_EMAIL)
    assert user.get("role") in {"admin", "owner", "manager"}, f"expected admin role, got {user}"
    return {"token": token, "user": user}


@pytest.fixture(scope="session")
def customer_auth(session):
    email = f"TEST_cust_{uuid.uuid4().hex[:8]}@bbs.com"
    token, user = _otp_login(session, email)
    assert user.get("role") == "customer"
    return {"email": email, "token": token, "user": user}


@pytest.fixture
def admin_headers(admin_auth):
    return {"Authorization": f"Bearer {admin_auth['token']}", "Content-Type": "application/json"}


@pytest.fixture
def cust_headers(customer_auth):
    return {"Authorization": f"Bearer {customer_auth['token']}", "Content-Type": "application/json"}


# ---------- Auth role check ----------
class TestAdminAuth:
    def test_admin_otp_returns_admin_role(self, session):
        r = session.post(f"{API}/auth/send-otp", json={"email": ADMIN_EMAIL})
        assert r.status_code == 200
        otp = r.json()["dev_otp"]
        r = session.post(f"{API}/auth/verify-otp", json={"email": ADMIN_EMAIL, "otp": otp})
        assert r.status_code == 200
        u = r.json()["user"]
        assert u["email"] == ADMIN_EMAIL
        assert u["role"] in {"admin", "owner", "manager"}, u


# ---------- Overview ----------
class TestOverview:
    def test_overview_unauth(self, session):
        r = session.get(f"{API}/admin/overview")
        assert r.status_code == 401

    def test_overview_forbidden_for_customer(self, session, cust_headers):
        r = session.get(f"{API}/admin/overview", headers=cust_headers)
        assert r.status_code == 403

    def test_overview_kpis_for_admin(self, session, admin_headers):
        r = session.get(f"{API}/admin/overview", headers=admin_headers)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in [
            "total_customers", "active_members", "today_bookings",
            "today_revenue_cents", "mrr_cents", "wallet_float_cents",
            "revenue_7d", "tier_counts",
        ]:
            assert k in d, f"missing key {k}"
        assert isinstance(d["revenue_7d"], list) and len(d["revenue_7d"]) == 7
        for row in d["revenue_7d"]:
            assert "date" in row and "revenue_cents" in row


# ---------- Bookings ----------
class TestAdminBookings:
    def test_list_bookings(self, session, admin_headers, customer_auth, cust_headers):
        # Ensure at least one booking exists
        services = session.get(f"{API}/services").json()
        barbers = session.get(f"{API}/barbers").json()
        # fund wallet so we can book (not required actually, booking endpoint may not require balance)
        slot = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        bk = session.post(f"{API}/bookings", headers=cust_headers, json={
            "barber_id": barbers[0]["id"],
            "service_id": services[0]["id"],
            "slot": slot,
        })
        assert bk.status_code == 200, bk.text
        bid = bk.json()["id"]

        r = session.get(f"{API}/admin/bookings", headers=admin_headers)
        assert r.status_code == 200
        items = r.json()
        assert any(b["id"] == bid for b in items)

        # filter
        r2 = session.get(f"{API}/admin/bookings?status=confirmed", headers=admin_headers)
        assert r2.status_code == 200
        for b in r2.json():
            assert b["status"] == "confirmed"

    def test_patch_booking_writes_audit(self, session, admin_headers, cust_headers):
        services = session.get(f"{API}/services").json()
        barbers = session.get(f"{API}/barbers").json()
        slot = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
        bk = session.post(f"{API}/bookings", headers=cust_headers, json={
            "barber_id": barbers[0]["id"], "service_id": services[0]["id"], "slot": slot,
        }).json()
        bid = bk["id"]

        r = session.patch(f"{API}/admin/bookings/{bid}", headers=admin_headers,
                          json={"status": "cancelled"})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "cancelled"

        # audit
        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        assert any(e["action"] == "booking.update" and e["target_id"] == bid for e in a)


# ---------- Customers + Wallet adjust ----------
class TestAdminCustomers:
    def test_list_and_search(self, session, admin_headers, customer_auth):
        r = session.get(f"{API}/admin/customers", headers=admin_headers)
        assert r.status_code == 200
        assert any(u["email"] == customer_auth["email"] for u in r.json())

        # search
        prefix = customer_auth["email"].split("@")[0][:8]
        r2 = session.get(f"{API}/admin/customers?q={prefix}", headers=admin_headers)
        assert r2.status_code == 200
        emails = [u["email"] for u in r2.json()]
        assert customer_auth["email"] in emails

    def test_wallet_adjust_credits_and_audit(self, session, admin_headers, customer_auth, cust_headers):
        uid = customer_auth["user"]["id"]
        before = session.get(f"{API}/wallet", headers=cust_headers).json()["balance_cents"]
        r = session.post(f"{API}/admin/customers/{uid}/wallet-adjust",
                         headers=admin_headers,
                         json={"delta_cents": 2500, "reason": "TEST_credit"})
        assert r.status_code == 200, r.text
        assert r.json()["balance_cents"] == before + 2500
        after = session.get(f"{API}/wallet", headers=cust_headers).json()["balance_cents"]
        assert after - before == 2500
        # audit
        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        assert any(e["action"] == "wallet.adjust" and e["target_id"] == uid for e in a)

    def test_wallet_adjust_negative_exceeds_balance(self, session, admin_headers, customer_auth):
        uid = customer_auth["user"]["id"]
        # try debit way more than balance
        r = session.post(f"{API}/admin/customers/{uid}/wallet-adjust",
                         headers=admin_headers,
                         json={"delta_cents": -10_000_000, "reason": "TEST_overdraft"})
        assert r.status_code == 400, r.text


# ---------- Barbers CRUD ----------
class TestAdminBarbersCRUD:
    def test_create_update_delete_with_audit(self, session, admin_headers):
        r = session.post(f"{API}/admin/barbers", headers=admin_headers,
                         json={"name": "TEST_Bobby", "title": "Tester"})
        assert r.status_code == 200, r.text
        bid = r.json()["id"]

        r2 = session.patch(f"{API}/admin/barbers/{bid}", headers=admin_headers,
                           json={"rating": 4.5})
        assert r2.status_code == 200
        assert r2.json()["rating"] == 4.5

        r3 = session.delete(f"{API}/admin/barbers/{bid}", headers=admin_headers)
        assert r3.status_code == 200

        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        actions = [e["action"] for e in a if e.get("target_id") == bid]
        assert "barber.create" in actions
        assert "barber.update" in actions
        assert "barber.delete" in actions


# ---------- Services CRUD ----------
class TestAdminServicesCRUD:
    def test_create_update_delete_with_audit(self, session, admin_headers):
        r = session.post(f"{API}/admin/services", headers=admin_headers,
                         json={"name": "TEST_Service", "duration_min": 30, "price_cents": 5000})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]

        r2 = session.patch(f"{API}/admin/services/{sid}", headers=admin_headers,
                           json={"price_cents": 5500})
        assert r2.status_code == 200
        assert r2.json()["price_cents"] == 5500

        r3 = session.delete(f"{API}/admin/services/{sid}", headers=admin_headers)
        assert r3.status_code == 200

        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        actions = [e["action"] for e in a if e.get("target_id") == sid]
        assert "service.create" in actions
        assert "service.update" in actions
        assert "service.delete" in actions


# ---------- Transactions ----------
class TestAdminTransactions:
    def test_transactions_have_user_fields(self, session, admin_headers):
        r = session.get(f"{API}/admin/transactions", headers=admin_headers)
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list)
        if items:
            for t in items[:5]:
                assert "user_email" in t
                assert "user_name" in t


# ---------- Memberships ----------
class TestAdminMemberships:
    def test_memberships_only_members(self, session, admin_headers, customer_auth, cust_headers):
        # Make customer a member by topping up and subscribing
        session.post(f"{API}/wallet/topup/simulate", headers=cust_headers, json={"amount_cents": 10000})
        sub = session.post(f"{API}/memberships/subscribe", headers=cust_headers, json={"tier": "Gentleman"})
        assert sub.status_code == 200, sub.text

        r = session.get(f"{API}/admin/memberships", headers=admin_headers)
        assert r.status_code == 200
        members = r.json()
        assert len(members) >= 1
        for m in members:
            assert m.get("membership_tier"), m


# ---------- Broadcast ----------
class TestAdminBroadcast:
    def test_broadcast_all_writes_audit(self, session, admin_headers):
        r = session.post(f"{API}/admin/broadcast", headers=admin_headers, json={
            "title": "TEST_BC", "body": "hello", "audience": "all"
        })
        assert r.status_code == 200, r.text
        assert "recipients" in r.json()
        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        assert any(e["action"] == "broadcast.send" for e in a)

    def test_broadcast_members_and_non_members(self, session, admin_headers):
        for aud in ["members", "non_members"]:
            r = session.post(f"{API}/admin/broadcast", headers=admin_headers, json={
                "title": f"TEST_{aud}", "body": "hi", "audience": aud,
            })
            assert r.status_code == 200, r.text
            assert "recipients" in r.json()


# ---------- Staff + role ----------
class TestAdminStaff:
    def test_list_staff(self, session, admin_headers):
        r = session.get(f"{API}/admin/staff", headers=admin_headers)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_role_change_writes_audit(self, session, admin_headers):
        # create a fresh customer to promote
        email = f"TEST_role_{uuid.uuid4().hex[:6]}@bbs.com"
        token, user = _otp_login(session, email)
        uid = user["id"]
        r = session.post(f"{API}/admin/users/{uid}/role", headers=admin_headers,
                         json={"role": "barber"})
        assert r.status_code == 200, r.text
        assert r.json()["role"] == "barber"

        a = session.get(f"{API}/admin/audit", headers=admin_headers).json()
        assert any(e["action"] == "role.change" and e["target_id"] == uid for e in a)


# ---------- Reports ----------
class TestAdminReports:
    def test_reports_shape(self, session, admin_headers):
        r = session.get(f"{API}/admin/reports", headers=admin_headers)
        assert r.status_code == 200
        d = r.json()
        for k in ["revenue_30d", "bookings_30d", "top_barbers", "tier_breakdown"]:
            assert k in d
        assert len(d["revenue_30d"]) == 30
        assert len(d["bookings_30d"]) == 30


# ---------- Audit ----------
class TestAdminAuditList:
    def test_audit_entries_have_admin_email(self, session, admin_headers):
        r = session.get(f"{API}/admin/audit", headers=admin_headers)
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list)
        # At this point many actions have occurred in earlier tests
        if items:
            sample = items[0]
            assert "admin_email" in sample
            assert "action" in sample
            assert "details" in sample


# ---------- Customer regression ----------
class TestCustomerRegression:
    def test_customer_otp_returns_customer_role(self, session):
        email = f"TEST_reg_{uuid.uuid4().hex[:6]}@bbs.com"
        token, user = _otp_login(session, email)
        assert user["role"] == "customer"
