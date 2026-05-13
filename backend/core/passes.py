"""Wallet passes service.

Premium membership + loyalty cards that live in a user's Apple Wallet / Google
Wallet (or our web fallback at `/pass/[token]`).

This module is the single source of truth for:
  - issuing/looking up passes for a user
  - rendering pass payloads (title, subtitle, fields, accent color)
  - generating signed JWT QR payloads that the admin scanner can verify
  - integrating with Apple PassKit (.pkpass) and Google Wallet JWT links

Apple / Google providers are scaffolded — they activate only when the relevant
credentials exist in the environment. Until then, the web fallback viewer is
the live experience.
"""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta
from typing import Literal, Optional, Tuple

import jwt

from core.config import JWT_SECRET, PUBLIC_BACKEND_URL
from core.db import db, make_id, now_utc, utc_iso
from core.plans import MEMBERSHIP_PLANS

logger = logging.getLogger("barbershop.passes")

PassType = Literal["membership", "loyalty"]

# How long a single QR JWT is valid before it must be re-rendered.
QR_TTL_SECONDS = 60


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _tier_accent(tier: Optional[str]) -> str:
    for plan in MEMBERSHIP_PLANS:
        if plan["tier"] == tier:
            return plan.get("accent", "#D4AF37")
    return "#D4AF37"


def _format_cents(cents: int) -> str:
    return f"${(cents or 0) / 100:,.2f}"


def make_qr_jwt(user_id: str, pass_id: str, pass_type: PassType, ttl_seconds: int = QR_TTL_SECONDS) -> str:
    """Short-lived, signed token that the admin scanner posts to /api/passes/scan."""
    payload = {
        "sub": user_id,
        "pid": pass_id,
        "typ": pass_type,
        "iat": int(now_utc().timestamp()),
        "exp": int((now_utc() + timedelta(seconds=ttl_seconds)).timestamp()),
        "iss": "barbershop.passes",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def decode_qr_jwt(token: str) -> dict:
    """Decode + verify a scanned QR. Raises ValueError on any failure."""
    try:
        return jwt.decode(
            token,
            JWT_SECRET,
            algorithms=["HS256"],
            options={"require": ["sub", "pid", "typ", "exp"]},
            issuer="barbershop.passes",
        )
    except jwt.PyJWTError as e:
        raise ValueError(str(e))


# ---------------------------------------------------------------------------
# CRUD
# ---------------------------------------------------------------------------
async def get_or_create_pass(user: dict, pass_type: PassType) -> dict:
    """Idempotent: one pass-per-user-per-type."""
    existing = await db.passes.find_one({"user_id": user["id"], "type": pass_type}, {"_id": 0})
    if existing:
        return existing
    doc = {
        "id": make_id(),
        "user_id": user["id"],
        "type": pass_type,
        # `share_token` lets non-authenticated browsers open the web fallback.
        "share_token": secrets.token_urlsafe(24),
        "created_at": now_utc(),
        "updated_at": now_utc(),
        "revoked": False,
    }
    await db.passes.insert_one(doc.copy())
    return doc


async def revoke_pass(pass_id: str, user_id: Optional[str] = None) -> bool:
    q = {"id": pass_id}
    if user_id:
        q["user_id"] = user_id
    res = await db.passes.update_one(q, {"$set": {"revoked": True, "updated_at": now_utc()}})
    return res.modified_count > 0


async def list_user_passes(user_id: str) -> list[dict]:
    return await db.passes.find({"user_id": user_id, "revoked": {"$ne": True}}, {"_id": 0}).to_list(20)


async def find_pass(pass_id: str) -> Optional[dict]:
    return await db.passes.find_one({"id": pass_id}, {"_id": 0})


async def find_pass_by_share_token(token: str) -> Optional[dict]:
    return await db.passes.find_one({"share_token": token}, {"_id": 0})


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------
def render_pass(p: dict, user: dict) -> dict:
    """Build a JSON payload the frontend & native pass templates render from."""
    typ: PassType = p["type"]
    tier = user.get("membership_tier")
    accent = _tier_accent(tier)
    balance = user.get("wallet_balance_cents", 0) or 0
    points = user.get("loyalty_points", 0) or 0
    visits = user.get("visits", 0) or 0
    name = user.get("name") or user.get("email", "Member").split("@")[0].title()
    member_since = user.get("membership_started_at") or user.get("created_at")
    member_since_iso = utc_iso(member_since) if isinstance(member_since, datetime) else None

    if typ == "membership":
        title = "The Barbershop Inc."
        subtitle = tier or "Guest"
        primary = {"label": "Member", "value": name.upper()}
        secondary = [
            {"label": "Tier", "value": tier or "—"},
            {"label": "Member since", "value": _short_date(member_since_iso) if member_since_iso else "—"},
            {"label": "Visits", "value": str(visits)},
        ]
    else:  # loyalty
        title = "Wallet & Loyalty"
        subtitle = name
        primary = {"label": "Balance", "value": _format_cents(balance)}
        secondary = [
            {"label": "Points", "value": str(points)},
            {"label": "Tier", "value": tier or "Non-member"},
            {"label": "Visits", "value": str(visits)},
        ]

    qr = make_qr_jwt(user["id"], p["id"], typ)
    return {
        "id": p["id"],
        "type": typ,
        "share_token": p.get("share_token"),
        "title": title,
        "subtitle": subtitle,
        "accent": accent,
        "primary": primary,
        "secondary": secondary,
        "perks": _perks_for_tier(tier) if typ == "membership" else [],
        "qr": {
            "token": qr,
            "ttl_seconds": QR_TTL_SECONDS,
        },
        "user": {
            "id": user["id"],
            "name": name,
            "email": user.get("email"),
            "referral_code": user.get("referral_code"),
        },
        "issued_at": utc_iso(p.get("created_at")) if isinstance(p.get("created_at"), datetime) else None,
        "updated_at": utc_iso(p.get("updated_at")) if isinstance(p.get("updated_at"), datetime) else None,
    }


def _short_date(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%b %Y")
    except Exception:
        return iso


def _perks_for_tier(tier: Optional[str]) -> list[str]:
    if not tier:
        return []
    for plan in MEMBERSHIP_PLANS:
        if plan["tier"] == tier:
            return plan.get("perks", [])
    return []


# ---------------------------------------------------------------------------
# Apple / Google Wallet provider scaffolding
# ---------------------------------------------------------------------------
import os  # noqa: E402  (imported here to keep top imports lean)

APPLE_PASS_TYPE_ID = os.environ.get("APPLE_PASS_TYPE_ID", "")
APPLE_TEAM_ID = os.environ.get("APPLE_TEAM_ID", "")
APPLE_PASS_CERT_PATH = os.environ.get("APPLE_PASS_CERT_PATH", "")
APPLE_PASS_KEY_PATH = os.environ.get("APPLE_PASS_KEY_PATH", "")
APPLE_PASS_WWDR_PATH = os.environ.get("APPLE_PASS_WWDR_PATH", "")

GOOGLE_WALLET_ISSUER_ID = os.environ.get("GOOGLE_WALLET_ISSUER_ID", "")
GOOGLE_WALLET_SA_PATH = os.environ.get("GOOGLE_WALLET_SA_PATH", "")
GOOGLE_WALLET_CLASS_ID_PREFIX = os.environ.get("GOOGLE_WALLET_CLASS_ID_PREFIX", "barbershop")


def apple_wallet_configured() -> bool:
    return bool(
        APPLE_PASS_TYPE_ID
        and APPLE_TEAM_ID
        and APPLE_PASS_CERT_PATH
        and APPLE_PASS_KEY_PATH
        and APPLE_PASS_WWDR_PATH
    )


def google_wallet_configured() -> bool:
    return bool(GOOGLE_WALLET_ISSUER_ID and GOOGLE_WALLET_SA_PATH)


async def build_apple_pkpass(rendered: dict) -> Tuple[bytes, str]:
    """Build & sign a .pkpass bundle. Returns (bytes, filename).

    Production wiring requires the `wallet-py` or `applepassgenerator` lib +
    Apple Pass Type ID cert + WWDR cert + private key. Until those are present
    this raises NotImplementedError so the router can return 503 cleanly.
    """
    if not apple_wallet_configured():
        raise NotImplementedError("Apple Wallet not configured")
    # TODO: production wiring
    # from wallet.models import Pass, Generic, Barcode
    # ... build pass.json, manifest, signature ...
    raise NotImplementedError("Apple Wallet signing pipeline not implemented yet")


async def build_google_wallet_link(rendered: dict) -> str:
    """Return a `https://pay.google.com/gp/v/save/<jwt>` URL.

    Requires a Google Wallet API service account + pre-created LoyaltyClass.
    """
    if not google_wallet_configured():
        raise NotImplementedError("Google Wallet not configured")
    # TODO: production wiring
    # from google.oauth2 import service_account
    # from google.auth import jwt as gjwt
    # ... build LoyaltyObject + sign claims with the service account ...
    raise NotImplementedError("Google Wallet save link not implemented yet")


def web_pass_url(share_token: str) -> str:
    base = PUBLIC_BACKEND_URL.rstrip("/")
    # We always use the public frontend host (without /api). PUBLIC_BACKEND_URL
    # is the API host; the web pass viewer lives at the same origin via Expo
    # web export (ingress strips /api). Most users land via deep link from
    # in-app share so this is informational only.
    return f"{base}/pass/{share_token}"
