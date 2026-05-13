"""Push-notification pipeline integration tests for The Barbershop Inc.

Focus areas (per test_plan.current_focus):
  1) notify() must never raise — all triggering endpoints must return 200 and an
     in-app row must appear in /api/notifications.
  2) /api/push/devices, /api/push/preferences, /api/push/test happy + edge paths.
  3) Unauth → 401 on all push endpoints.

Run from /app: `python -m pytest backend_test.py -v`
"""
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from dotenv import load_dotenv

# Load env so we hit the public preview URL through the K8s ingress.
load_dotenv("/app/frontend/.env")

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"
ADMIN_EMAIL = "admin@bbs.com"


# ---------------- helpers ----------------
def _send_otp(session, email):
    r = session.post(f"{API}/auth/send-otp", json={"email": email}, timeout=30)
    assert r.status_code == 200, f"send-otp failed for {email}: {r.status_code} {r.text}"
    return r.json()["dev_otp"]


def _verify_otp(session, email, otp):
    r = session.post(f"{API}/auth/verify-otp", json={"email": email, "otp": otp}, timeout=30)
    return r


def _login(session, email):
    otp = _send_otp(session, email)
    r = _verify_otp(session, email, otp)
    assert r.status_code == 200, f"verify-otp failed for {email}: {r.status_code} {r.text}"
    body = r.json()
    return body["token"], body["user"]


def _auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _fresh_customer_email():
    return f"TEST_push_{uuid.uuid4().hex[:8]}@bbs.com"


# ---------------- fixtures ----------------
@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_auth(session):
    token, user = _login(session, ADMIN_EMAIL)
    assert user.get("role") in {"admin", "owner", "manager"}, user
    return {"token": token, "user": user, "headers": _auth_headers(token)}


@pytest.fixture
def customer_auth(session):
    """A fresh customer per test (so WELCOME fires + we control device state)."""
    email = _fresh_customer_email()
    token, user = _login(session, email)
    assert user.get("role") == "customer"
    return {
        "email": email,
        "token": token,
        "user": user,
        "headers": _auth_headers(token),
    }


# =========================================================================
# 1) NOTIFY() DISPATCHER SAFETY — endpoints that fire events must return 200
#    and a notification row must surface in /api/notifications.
# =========================================================================
class TestNotifyDispatcher:
    def test_verify_otp_fires_welcome_on_first_login(self, session):
        """First-time verify-otp must succeed and create a WELCOME in-app row."""
        email = _fresh_customer_email()
        token, user = _login(session, email)
        h = _auth_headers(token)

        r = session.get(f"{API}/notifications", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        notifs = r.json()
        events = [n.get("event") or n.get("type") for n in notifs]
        assert "welcome" in events, f"WELCOME notification missing, got events={events}"

    def test_booking_create_fires_booking_confirmed(self, session, customer_auth):
        h = customer_auth["headers"]
        barbers = session.get(f"{API}/barbers", timeout=30).json()
        services = session.get(f"{API}/services", timeout=30).json()
        assert barbers and services
        slot = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()

        r = session.post(f"{API}/bookings", headers=h, json={
            "barber_id": barbers[0]["id"],
            "service_id": services[0]["id"],
            "slot": slot,
        }, timeout=30)
        assert r.status_code == 200, r.text
        bid = r.json()["id"]

        notifs = session.get(f"{API}/notifications", headers=h, timeout=30).json()
        assert any(
            (n.get("event") or n.get("type")) == "booking_confirmed"
            for n in notifs
        ), f"booking_confirmed missing. got={[n.get('event') or n.get('type') for n in notifs]}"

        # Cancel through customer endpoint
        rc = session.post(f"{API}/bookings/{bid}/cancel", headers=h, timeout=30)
        assert rc.status_code == 200, rc.text
        notifs2 = session.get(f"{API}/notifications", headers=h, timeout=30).json()
        assert any(
            (n.get("event") or n.get("type")) == "booking_cancelled"
            for n in notifs2
        ), "booking_cancelled missing after customer cancel"

    def test_admin_patch_booking_cancelled_fires_event(self, session, admin_auth, customer_auth):
        h_cust = customer_auth["headers"]
        h_admin = admin_auth["headers"]

        barbers = session.get(f"{API}/barbers", timeout=30).json()
        services = session.get(f"{API}/services", timeout=30).json()
        slot = (datetime.now(timezone.utc) + timedelta(days=4)).isoformat()
        r = session.post(f"{API}/bookings", headers=h_cust, json={
            "barber_id": barbers[0]["id"],
            "service_id": services[0]["id"],
            "slot": slot,
        }, timeout=30)
        assert r.status_code == 200, r.text
        bid = r.json()["id"]

        pr = session.patch(f"{API}/admin/bookings/{bid}", headers=h_admin,
                           json={"status": "cancelled"}, timeout=30)
        assert pr.status_code == 200, pr.text

        notifs = session.get(f"{API}/notifications", headers=h_cust, timeout=30).json()
        assert any(
            (n.get("event") or n.get("type")) == "booking_cancelled"
            for n in notifs
        )

    def test_wallet_simulate_fires_wallet_reload(self, session, customer_auth):
        h = customer_auth["headers"]
        r = session.post(f"{API}/wallet/topup/simulate", headers=h,
                         json={"amount_cents": 10000}, timeout=30)
        assert r.status_code == 200, r.text

        notifs = session.get(f"{API}/notifications", headers=h, timeout=30).json()
        assert any(
            (n.get("event") or n.get("type")) == "wallet_reload" for n in notifs
        ), f"wallet_reload missing. events={[n.get('event') or n.get('type') for n in notifs]}"

    def test_admin_wallet_adjust_fires_wallet_adjusted_and_low(
        self, session, admin_auth, customer_auth
    ):
        h_admin = admin_auth["headers"]
        h_cust = customer_auth["headers"]
        uid = customer_auth["user"]["id"]

        # Credit so we have a non-zero balance above the WALLET_LOW threshold.
        # WALLET_LOW_THRESHOLD_CENTS defaults to 1000 (~$10). Credit 5000 first.
        r1 = session.post(f"{API}/admin/customers/{uid}/wallet-adjust",
                          headers=h_admin,
                          json={"delta_cents": 5000, "reason": "TEST_seed"}, timeout=30)
        assert r1.status_code == 200, r1.text

        # Now debit below threshold to trigger WALLET_LOW
        r2 = session.post(f"{API}/admin/customers/{uid}/wallet-adjust",
                          headers=h_admin,
                          json={"delta_cents": -4500, "reason": "TEST_debit"}, timeout=30)
        assert r2.status_code == 200, r2.text

        notifs = session.get(f"{API}/notifications", headers=h_cust, timeout=30).json()
        events = [n.get("event") or n.get("type") for n in notifs]
        assert "wallet_adjusted" in events, f"wallet_adjusted missing. events={events}"
        # WALLET_LOW is best-effort — only required when threshold actually crosses.
        # We do require at least one wallet_low somewhere since we crossed the threshold.
        assert "wallet_low" in events, (
            f"wallet_low missing despite crossing threshold. events={events}"
        )

    def test_membership_subscribe_fires_membership_updated(self, session, customer_auth):
        h = customer_auth["headers"]
        # Top up so subscription succeeds
        session.post(f"{API}/wallet/topup/simulate", headers=h,
                     json={"amount_cents": 10000}, timeout=30)
        r = session.post(f"{API}/memberships/subscribe", headers=h,
                         json={"tier": "Gentleman"}, timeout=30)
        assert r.status_code == 200, r.text

        notifs = session.get(f"{API}/notifications", headers=h, timeout=30).json()
        assert any(
            (n.get("event") or n.get("type")) == "membership_updated" for n in notifs
        )

    def test_notify_never_crashes_request_path(self, session, customer_auth):
        """Smoke-check: even with no devices and toggles disabled, endpoints stay 200."""
        h = customer_auth["headers"]

        # Disable push entirely + all event toggles off.
        prefs_get = session.get(f"{API}/push/preferences", headers=h, timeout=30).json()
        all_off = {k: False for k in prefs_get["events"].keys()}
        r = session.patch(f"{API}/push/preferences", headers=h,
                          json={"push_enabled": False, "events": all_off}, timeout=30)
        assert r.status_code == 200, r.text

        # Make sure no devices registered
        devs = session.get(f"{API}/push/devices", headers=h, timeout=30).json()
        for d in devs:
            session.delete(f"{API}/push/devices/{d['token']}", headers=h, timeout=30)

        # Fire a wallet simulate — even with all off, endpoint must succeed (200).
        r2 = session.post(f"{API}/wallet/topup/simulate", headers=h,
                          json={"amount_cents": 5000}, timeout=30)
        assert r2.status_code == 200, r2.text


# =========================================================================
# 2) PUSH DEVICE + PREFERENCES ENDPOINTS
# =========================================================================
class TestPushDevices:
    def test_register_device_idempotent(self, session, customer_auth):
        h = customer_auth["headers"]
        token_str = f"ExponentPushToken[{uuid.uuid4().hex[:22]}]"

        r1 = session.post(f"{API}/push/devices", headers=h,
                          json={"token": token_str, "platform": "ios"}, timeout=30)
        assert r1.status_code == 200, r1.text
        body1 = r1.json()
        assert body1["ok"] is True
        assert body1["updated"] is False
        first_id = body1["id"]

        # Re-register same token + same user → updated=True, same id
        r2 = session.post(f"{API}/push/devices", headers=h,
                          json={"token": token_str, "platform": "ios"}, timeout=30)
        assert r2.status_code == 200, r2.text
        body2 = r2.json()
        assert body2["updated"] is True
        assert body2["id"] == first_id

    def test_list_devices_contains_registered_token(self, session, customer_auth):
        h = customer_auth["headers"]
        token_str = f"ExponentPushToken[{uuid.uuid4().hex[:22]}]"
        session.post(f"{API}/push/devices", headers=h,
                     json={"token": token_str, "platform": "android"}, timeout=30)

        r = session.get(f"{API}/push/devices", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        items = r.json()
        tokens = [d["token"] for d in items]
        assert token_str in tokens

    def test_delete_device(self, session, customer_auth):
        h = customer_auth["headers"]
        token_str = f"ExponentPushToken[{uuid.uuid4().hex[:22]}]"
        session.post(f"{API}/push/devices", headers=h,
                     json={"token": token_str, "platform": "ios"}, timeout=30)

        r = session.delete(f"{API}/push/devices/{token_str}", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        assert body["deleted"] == 1

        # Subsequent GET shouldn't include it
        items = session.get(f"{API}/push/devices", headers=h, timeout=30).json()
        assert all(d["token"] != token_str for d in items)


class TestPushPreferences:
    def test_get_preferences_shape(self, session, customer_auth):
        h = customer_auth["headers"]
        r = session.get(f"{API}/push/preferences", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "push_enabled" in body and isinstance(body["push_enabled"], bool)
        assert "events" in body and isinstance(body["events"], dict)
        assert "available_events" in body and isinstance(body["available_events"], list)

        expected_events = {
            "booking_confirmed", "booking_cancelled", "booking_rescheduled",
            "appointment_reminder", "barber_ready", "wallet_low",
            "wallet_reload", "referral_reward", "membership_updated",
        }
        assert expected_events.issubset(set(body["available_events"])), (
            f"available_events missing keys: {expected_events - set(body['available_events'])}"
        )
        for k in expected_events:
            assert k in body["events"]

    def test_patch_push_enabled_round_trip(self, session, customer_auth):
        h = customer_auth["headers"]
        r = session.patch(f"{API}/push/preferences", headers=h,
                          json={"push_enabled": False}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["push_enabled"] is False

        re_get = session.get(f"{API}/push/preferences", headers=h, timeout=30).json()
        assert re_get["push_enabled"] is False

        # Re-enable
        r2 = session.patch(f"{API}/push/preferences", headers=h,
                           json={"push_enabled": True}, timeout=30)
        assert r2.status_code == 200
        assert r2.json()["push_enabled"] is True

    def test_patch_event_toggle_and_ignore_invalid(self, session, customer_auth):
        h = customer_auth["headers"]
        r = session.patch(f"{API}/push/preferences", headers=h, json={
            "events": {
                "booking_confirmed": False,
                "not_a_real_event": True,  # should be silently ignored
            }
        }, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["events"]["booking_confirmed"] is False
        assert "not_a_real_event" not in body["events"]

        re_get = session.get(f"{API}/push/preferences", headers=h, timeout=30).json()
        assert re_get["events"]["booking_confirmed"] is False


class TestPushTest:
    def test_send_test_with_device_succeeds(self, session, customer_auth):
        h = customer_auth["headers"]
        token_str = f"ExponentPushToken[{uuid.uuid4().hex[:22]}]"
        reg = session.post(f"{API}/push/devices", headers=h,
                           json={"token": token_str, "platform": "ios"}, timeout=30)
        assert reg.status_code == 200, reg.text

        r = session.post(f"{API}/push/test", headers=h, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "sent" in body and "devices" in body
        assert body["devices"] >= 1
        assert body["sent"] >= 1

    def test_send_test_without_devices_returns_400(self, session, customer_auth):
        h = customer_auth["headers"]
        # Ensure no devices for this user
        devs = session.get(f"{API}/push/devices", headers=h, timeout=30).json()
        for d in devs:
            session.delete(f"{API}/push/devices/{d['token']}", headers=h, timeout=30)

        r = session.post(f"{API}/push/test", headers=h, timeout=30)
        assert r.status_code == 400, r.text


# =========================================================================
# 3) AUTH GUARDS — all push endpoints reject unauthenticated calls
# =========================================================================
class TestPushAuthGuards:
    def test_unauth_register_device(self, session):
        r = session.post(f"{API}/push/devices",
                         json={"token": "x", "platform": "ios"}, timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_unauth_list_devices(self, session):
        r = session.get(f"{API}/push/devices", timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_unauth_delete_device(self, session):
        r = session.delete(f"{API}/push/devices/sometoken", timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_unauth_get_preferences(self, session):
        r = session.get(f"{API}/push/preferences", timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_unauth_patch_preferences(self, session):
        r = session.patch(f"{API}/push/preferences",
                          json={"push_enabled": False}, timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_unauth_send_test(self, session):
        r = session.post(f"{API}/push/test", timeout=30)
        assert r.status_code in (401, 403), r.text


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))
