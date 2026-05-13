"""The Barbershop Inc - Premium Barbershop Ecosystem Backend"""
import os
import logging
import uuid
import secrets
import string
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
import jwt
import stripe

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Env
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
STRIPE_API_KEY = os.environ["STRIPE_API_KEY"]
DEV_MODE = os.environ.get("DEV_MODE", "true").lower() == "true"

stripe.api_key = STRIPE_API_KEY

# DB
client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# Logger
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("barbershop")

app = FastAPI(title="The Barbershop Inc API")
api = APIRouter(prefix="/api")


# ---------- Helpers ----------
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def utc_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def make_id() -> str:
    return str(uuid.uuid4())


def gen_otp() -> str:
    return "".join(secrets.choice(string.digits) for _ in range(6))


def gen_referral_code() -> str:
    return "".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(7))


def create_jwt(user_id: str) -> str:
    payload = {"sub": user_id, "exp": now_utc() + timedelta(days=30)}
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def decode_jwt(token: str) -> str:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        return payload["sub"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    user_id = decode_jwt(authorization.split(" ", 1)[1])
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


ADMIN_ROLES = {"admin", "owner", "manager"}


async def get_current_admin(user=Depends(get_current_user)) -> dict:
    if user.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


async def write_audit(admin: dict, action: str, target_type: str, target_id: str, details: dict | None = None):
    await db.audit_log.insert_one({
        "id": make_id(),
        "admin_id": admin["id"],
        "admin_email": admin["email"],
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "details": details or {},
        "created_at": now_utc(),
    })


# ---------- Models ----------
TIERS = ["Gentleman", "Executive", "Black Tie", "Founders Club"]


class OTPSendIn(BaseModel):
    email: EmailStr


class OTPVerifyIn(BaseModel):
    email: EmailStr
    otp: str


class ProfileUpdateIn(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    preferred_barber_id: Optional[str] = None
    haircut_preference: Optional[str] = None


class TopUpIn(BaseModel):
    amount_cents: int = Field(..., ge=500, le=100000)  # $5 - $1000


class TopUpConfirmIn(BaseModel):
    session_id: str


class BookingCreateIn(BaseModel):
    barber_id: str
    service_id: str
    slot: str  # ISO datetime


class MembershipSubscribeIn(BaseModel):
    tier: Literal["Gentleman", "Executive", "Black Tie", "Founders Club"]


class CheckInIn(BaseModel):
    booking_id: str


# ---------- Auth ----------
@api.post("/auth/send-otp")
async def send_otp(payload: OTPSendIn):
    code = gen_otp()
    await db.otps.update_one(
        {"email": payload.email},
        {"$set": {
            "email": payload.email,
            "otp": code,
            "created_at": now_utc(),
            "expires_at": now_utc() + timedelta(minutes=10),
            "attempts": 0,
        }},
        upsert=True,
    )
    logger.info(f"[OTP] {payload.email} -> {code}")
    # MOCKED email send. In production, integrate Resend/SendGrid here.
    response = {"message": "OTP sent", "email": payload.email}
    if DEV_MODE:
        response["dev_otp"] = code  # Only in dev for testing
    return response


@api.post("/auth/verify-otp")
async def verify_otp(payload: OTPVerifyIn):
    record = await db.otps.find_one({"email": payload.email}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=400, detail="OTP not found")

    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now_utc() > expires_at:
        await db.otps.delete_one({"email": payload.email})
        raise HTTPException(status_code=400, detail="OTP expired")

    if record.get("attempts", 0) >= 5:
        await db.otps.delete_one({"email": payload.email})
        raise HTTPException(status_code=429, detail="Too many attempts")

    if not secrets.compare_digest(record["otp"], payload.otp):
        await db.otps.update_one({"email": payload.email}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Invalid OTP")

    # Find or create user
    user = await db.users.find_one({"email": payload.email}, {"_id": 0})
    if not user:
        user = {
            "id": make_id(),
            "email": payload.email,
            "name": payload.email.split("@")[0].title(),
            "phone": None,
            "role": "customer",
            "membership_tier": None,
            "membership_started_at": None,
            "wallet_balance_cents": 0,
            "loyalty_points": 0,
            "visits": 0,
            "referral_code": gen_referral_code(),
            "preferred_barber_id": None,
            "haircut_preference": None,
            "created_at": now_utc(),
            "last_login": now_utc(),
        }
        await db.users.insert_one(user.copy())
        user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
        # Welcome notification
        await db.notifications.insert_one({
            "id": make_id(),
            "user_id": user["id"],
            "title": "Welcome to The Barbershop Inc.",
            "body": "Your premium grooming membership ecosystem is ready.",
            "type": "welcome",
            "read": False,
            "created_at": now_utc(),
        })
    else:
        await db.users.update_one({"id": user["id"]}, {"$set": {"last_login": now_utc()}})

    await db.otps.delete_one({"email": payload.email})
    token = create_jwt(user["id"])
    return {"token": token, "user": serialize_user(user)}


def serialize_user(user: dict) -> dict:
    out = {k: v for k, v in user.items() if k != "_id"}
    for key in ("created_at", "last_login", "membership_started_at"):
        if key in out and isinstance(out[key], datetime):
            out[key] = utc_iso(out[key])
    return out


# ---------- User ----------
@api.get("/me")
async def get_me(user=Depends(get_current_user)):
    return serialize_user(user)


@api.patch("/me")
async def update_me(payload: ProfileUpdateIn, user=Depends(get_current_user)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if update:
        await db.users.update_one({"id": user["id"]}, {"$set": update})
    updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return serialize_user(updated)


# ---------- Barbers & Services ----------
@api.get("/barbers")
async def list_barbers():
    barbers = await db.barbers.find({}, {"_id": 0}).to_list(100)
    return barbers


@api.get("/barbers/{barber_id}")
async def get_barber(barber_id: str):
    barber = await db.barbers.find_one({"id": barber_id}, {"_id": 0})
    if not barber:
        raise HTTPException(status_code=404, detail="Barber not found")
    return barber


@api.get("/services")
async def list_services():
    services = await db.services.find({}, {"_id": 0}).to_list(100)
    return services


# ---------- Wallet ----------
RELOAD_BONUSES = [
    {"amount_cents": 5000, "bonus_cents": 0, "label": "$50"},
    {"amount_cents": 10000, "bonus_cents": 1000, "label": "$100 → $110"},
    {"amount_cents": 25000, "bonus_cents": 3500, "label": "$250 → $285"},
    {"amount_cents": 50000, "bonus_cents": 10000, "label": "$500 → $600"},
]


@api.get("/wallet")
async def get_wallet(user=Depends(get_current_user)):
    txs = await db.wallet_transactions.find(
        {"user_id": user["id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    for t in txs:
        if isinstance(t.get("created_at"), datetime):
            t["created_at"] = utc_iso(t["created_at"])
    return {
        "balance_cents": user.get("wallet_balance_cents", 0),
        "transactions": txs,
        "reload_options": RELOAD_BONUSES,
    }


@api.post("/wallet/topup")
async def wallet_topup(payload: TopUpIn, user=Depends(get_current_user)):
    """Create Stripe Checkout Session for wallet top-up with reload bonus."""
    bonus = 0
    for option in RELOAD_BONUSES:
        if option["amount_cents"] == payload.amount_cents:
            bonus = option["bonus_cents"]
            break

    backend_url = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://example.com")
    try:
        session = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[{
                "price_data": {
                    "currency": "usd",
                    "product_data": {
                        "name": "The Barbershop Inc. Wallet Top-Up",
                        "description": f"${payload.amount_cents/100:.2f} + ${bonus/100:.2f} bonus" if bonus else f"${payload.amount_cents/100:.2f}",
                    },
                    "unit_amount": payload.amount_cents,
                },
                "quantity": 1,
            }],
            mode="payment",
            success_url=f"{backend_url}/api/wallet/topup/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{backend_url}/api/wallet/topup/cancel",
            metadata={
                "user_id": user["id"],
                "amount_cents": str(payload.amount_cents),
                "bonus_cents": str(bonus),
            },
        )
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=500, detail=f"Stripe error: {str(e)}")

    # Track pending tx
    await db.wallet_transactions.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "type": "topup_pending",
        "amount_cents": payload.amount_cents,
        "bonus_cents": bonus,
        "status": "pending",
        "stripe_session_id": session.id,
        "created_at": now_utc(),
    })
    return {"checkout_url": session.url, "session_id": session.id}


@api.post("/wallet/topup/verify")
async def wallet_topup_verify(payload: TopUpConfirmIn, user=Depends(get_current_user)):
    """Poll endpoint - confirm payment & credit wallet."""
    try:
        session = stripe.checkout.Session.retrieve(payload.session_id)
    except stripe.error.StripeError as e:
        raise HTTPException(status_code=500, detail=str(e))

    if session.metadata.get("user_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Session does not belong to user")

    tx = await db.wallet_transactions.find_one({"stripe_session_id": payload.session_id})
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if tx["status"] == "completed":
        updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
        return {"status": "completed", "balance_cents": updated["wallet_balance_cents"]}

    if session.payment_status == "paid":
        amount = int(session.metadata.get("amount_cents", 0))
        bonus = int(session.metadata.get("bonus_cents", 0))
        credit = amount + bonus
        await db.users.update_one(
            {"id": user["id"]},
            {"$inc": {"wallet_balance_cents": credit, "loyalty_points": amount // 100}},
        )
        await db.wallet_transactions.update_one(
            {"stripe_session_id": payload.session_id},
            {"$set": {"status": "completed", "type": "topup", "completed_at": now_utc()}},
        )
        await db.notifications.insert_one({
            "id": make_id(),
            "user_id": user["id"],
            "title": "Wallet topped up",
            "body": f"${amount/100:.2f} added" + (f" + ${bonus/100:.2f} bonus" if bonus else ""),
            "type": "wallet",
            "read": False,
            "created_at": now_utc(),
        })
        updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
        return {"status": "completed", "balance_cents": updated["wallet_balance_cents"], "credited_cents": credit}

    return {"status": session.payment_status}


# Dev-only simulator for previewing flow when Stripe Checkout unreachable in Expo
@api.post("/wallet/topup/simulate")
async def wallet_topup_simulate(payload: TopUpIn, user=Depends(get_current_user)):
    """Dev-only: instantly credits wallet without Stripe (for Expo preview testing)."""
    if not DEV_MODE:
        raise HTTPException(status_code=403, detail="Disabled")
    bonus = 0
    for option in RELOAD_BONUSES:
        if option["amount_cents"] == payload.amount_cents:
            bonus = option["bonus_cents"]
            break
    credit = payload.amount_cents + bonus
    await db.users.update_one(
        {"id": user["id"]},
        {"$inc": {"wallet_balance_cents": credit, "loyalty_points": payload.amount_cents // 100}},
    )
    await db.wallet_transactions.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "type": "topup",
        "amount_cents": payload.amount_cents,
        "bonus_cents": bonus,
        "status": "completed",
        "stripe_session_id": None,
        "created_at": now_utc(),
        "completed_at": now_utc(),
    })
    await db.notifications.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "title": "Wallet topped up",
        "body": f"${payload.amount_cents/100:.2f} added" + (f" + ${bonus/100:.2f} bonus" if bonus else ""),
        "type": "wallet",
        "read": False,
        "created_at": now_utc(),
    })
    updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return {"status": "completed", "balance_cents": updated["wallet_balance_cents"], "credited_cents": credit}


# ---------- Bookings ----------
@api.post("/bookings")
async def create_booking(payload: BookingCreateIn, user=Depends(get_current_user)):
    barber = await db.barbers.find_one({"id": payload.barber_id}, {"_id": 0})
    if not barber:
        raise HTTPException(status_code=404, detail="Barber not found")
    service = await db.services.find_one({"id": payload.service_id}, {"_id": 0})
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    try:
        slot_dt = datetime.fromisoformat(payload.slot.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid slot format")

    booking = {
        "id": make_id(),
        "user_id": user["id"],
        "barber_id": payload.barber_id,
        "barber_name": barber["name"],
        "service_id": payload.service_id,
        "service_name": service["name"],
        "duration_min": service["duration_min"],
        "price_cents": service["price_cents"],
        "slot": slot_dt,
        "status": "confirmed",
        "checkin_code": gen_referral_code(),
        "checked_in_at": None,
        "completed_at": None,
        "created_at": now_utc(),
    }
    await db.bookings.insert_one(booking.copy())

    await db.notifications.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "title": "Appointment confirmed",
        "body": f"{service['name']} with {barber['name']}",
        "type": "booking",
        "read": False,
        "created_at": now_utc(),
    })
    return serialize_booking(booking)


def serialize_booking(b: dict) -> dict:
    out = {k: v for k, v in b.items() if k != "_id"}
    for k in ("slot", "checked_in_at", "completed_at", "created_at"):
        if k in out and isinstance(out[k], datetime):
            out[k] = utc_iso(out[k])
    return out


@api.get("/bookings")
async def list_bookings(user=Depends(get_current_user)):
    bookings = await db.bookings.find({"user_id": user["id"]}, {"_id": 0}).sort("slot", -1).to_list(100)
    return [serialize_booking(b) for b in bookings]


@api.get("/bookings/{booking_id}")
async def get_booking(booking_id: str, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    return serialize_booking(b)


@api.post("/bookings/{booking_id}/cancel")
async def cancel_booking(booking_id: str, user=Depends(get_current_user)):
    res = await db.bookings.update_one(
        {"id": booking_id, "user_id": user["id"], "status": "confirmed"},
        {"$set": {"status": "cancelled"}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Booking not found or already cancelled")
    return {"status": "cancelled"}


@api.post("/bookings/checkin")
async def checkin(payload: CheckInIn, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": payload.booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    if b["status"] != "confirmed":
        raise HTTPException(status_code=400, detail="Booking not confirmable")
    await db.bookings.update_one(
        {"id": payload.booking_id},
        {"$set": {"status": "checked_in", "checked_in_at": now_utc()}},
    )
    await db.notifications.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "title": "Checked in",
        "body": f"{b['barber_name']} has been notified.",
        "type": "checkin",
        "read": False,
        "created_at": now_utc(),
    })
    return {"status": "checked_in"}


# ---------- Memberships ----------
MEMBERSHIP_PLANS = [
    {
        "tier": "Gentleman",
        "monthly_cents": 4900,
        "perks": ["1 haircut/month", "5% wallet reload bonus", "Standard booking"],
        "accent": "#8A8A8E",
    },
    {
        "tier": "Executive",
        "monthly_cents": 9900,
        "perks": ["2 haircuts/month", "10% wallet reload bonus", "Priority booking", "Beard trim included"],
        "accent": "#D4AF37",
    },
    {
        "tier": "Black Tie",
        "monthly_cents": 19900,
        "perks": ["Unlimited haircuts", "15% wallet bonus", "Premium time slots", "Hot towel + facial"],
        "accent": "#FCF6BA",
    },
    {
        "tier": "Founders Club",
        "monthly_cents": 49900,
        "perks": ["Everything in Black Tie", "Personal barber concierge", "Early access to events", "Lifetime status"],
        "accent": "#B38728",
    },
]


@api.get("/memberships")
async def list_memberships():
    return MEMBERSHIP_PLANS


@api.post("/memberships/subscribe")
async def subscribe_membership(payload: MembershipSubscribeIn, user=Depends(get_current_user)):
    plan = next((p for p in MEMBERSHIP_PLANS if p["tier"] == payload.tier), None)
    if not plan:
        raise HTTPException(status_code=404, detail="Tier not found")
    if user.get("wallet_balance_cents", 0) < plan["monthly_cents"]:
        raise HTTPException(status_code=402, detail="Insufficient wallet balance")
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {"membership_tier": payload.tier, "membership_started_at": now_utc()},
            "$inc": {"wallet_balance_cents": -plan["monthly_cents"]},
        },
    )
    await db.wallet_transactions.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "type": "membership",
        "amount_cents": -plan["monthly_cents"],
        "bonus_cents": 0,
        "status": "completed",
        "description": f"{payload.tier} membership",
        "created_at": now_utc(),
        "completed_at": now_utc(),
    })
    await db.notifications.insert_one({
        "id": make_id(),
        "user_id": user["id"],
        "title": f"Welcome, {payload.tier} member",
        "body": "Your membership is active. Enjoy your perks.",
        "type": "membership",
        "read": False,
        "created_at": now_utc(),
    })
    updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return serialize_user(updated)


# ---------- Notifications ----------
@api.get("/notifications")
async def list_notifications(user=Depends(get_current_user)):
    notifs = await db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    for n in notifs:
        if isinstance(n.get("created_at"), datetime):
            n["created_at"] = utc_iso(n["created_at"])
    return notifs


@api.post("/notifications/{notif_id}/read")
async def mark_read(notif_id: str, user=Depends(get_current_user)):
    await db.notifications.update_one({"id": notif_id, "user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


# ---------- Barber Dashboard ----------
@api.get("/barber/dashboard")
async def barber_dashboard(user=Depends(get_current_user)):
    """Return demo barber dashboard data (any user can view)."""
    # Find a "demo" barber for stats
    barber = await db.barbers.find_one({}, {"_id": 0})
    if not barber:
        return {"barber": None, "appointments": [], "earnings_today_cents": 0, "queue": []}
    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    upcoming = await db.bookings.find(
        {"barber_id": barber["id"], "slot": {"$gte": today}},
        {"_id": 0},
    ).sort("slot", 1).to_list(20)
    earnings_today_cents = sum(
        b["price_cents"] for b in upcoming if b.get("status") in ("confirmed", "checked_in", "completed")
    )
    return {
        "barber": barber,
        "appointments": [serialize_booking(b) for b in upcoming],
        "earnings_today_cents": earnings_today_cents,
        "queue": barber.get("walkin_queue", []),
    }


# ---------- Health ----------
@api.get("/")
async def root():
    return {"service": "barbershop-inc", "status": "ok"}


# =========================================================
# ADMIN ENDPOINTS
# =========================================================
class WalletAdjustIn(BaseModel):
    delta_cents: int  # positive credits, negative debits
    reason: str


class BarberIn(BaseModel):
    name: str
    title: str = "Barber"
    specialties: List[str] = []
    rating: float = 4.8
    years_exp: int = 1
    avatar_url: str = "https://images.unsplash.com/photo-1595790753283-3c164baddb72?w=400"
    status: str = "available"
    next_opening_min: int = 0
    accepting_walkins: bool = True


class BarberPatchIn(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    specialties: Optional[List[str]] = None
    rating: Optional[float] = None
    years_exp: Optional[int] = None
    avatar_url: Optional[str] = None
    status: Optional[str] = None
    next_opening_min: Optional[int] = None
    accepting_walkins: Optional[bool] = None


class ServiceIn(BaseModel):
    name: str
    duration_min: int = Field(..., ge=5, le=240)
    price_cents: int = Field(..., ge=0)
    description: str = ""
    icon: str = "scissors"


class ServicePatchIn(BaseModel):
    name: Optional[str] = None
    duration_min: Optional[int] = None
    price_cents: Optional[int] = None
    description: Optional[str] = None
    icon: Optional[str] = None


class BroadcastIn(BaseModel):
    title: str
    body: str
    audience: Literal["all", "members", "non_members"] = "all"


class RoleIn(BaseModel):
    role: Literal["customer", "barber", "manager", "admin"]


@api.get("/admin/overview")
async def admin_overview(admin=Depends(get_current_admin)):
    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now_utc().replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    total_customers = await db.users.count_documents({"role": "customer"})
    active_members = await db.users.count_documents({"membership_tier": {"$ne": None}})
    today_bookings = await db.bookings.count_documents({"slot": {"$gte": today}})

    today_revenue_agg = await db.wallet_transactions.aggregate([
        {"$match": {"created_at": {"$gte": today}, "type": "topup", "status": "completed"}},
        {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
    ]).to_list(1)
    today_revenue_cents = today_revenue_agg[0]["sum"] if today_revenue_agg else 0

    month_revenue_agg = await db.wallet_transactions.aggregate([
        {"$match": {"created_at": {"$gte": month_start}, "type": "topup", "status": "completed"}},
        {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
    ]).to_list(1)
    month_revenue_cents = month_revenue_agg[0]["sum"] if month_revenue_agg else 0

    wallet_float_agg = await db.users.aggregate([
        {"$group": {"_id": None, "sum": {"$sum": "$wallet_balance_cents"}}},
    ]).to_list(1)
    wallet_float_cents = wallet_float_agg[0]["sum"] if wallet_float_agg else 0

    tier_prices = {p["tier"]: p["monthly_cents"] for p in MEMBERSHIP_PLANS}
    members = await db.users.find({"membership_tier": {"$ne": None}}, {"_id": 0, "membership_tier": 1}).to_list(10000)
    mrr_cents = sum(tier_prices.get(m["membership_tier"], 0) for m in members)

    # Tier breakdown
    tier_counts = {}
    for m in members:
        t = m["membership_tier"]
        tier_counts[t] = tier_counts.get(t, 0) + 1

    # Last 7 days revenue series
    series = []
    for i in range(6, -1, -1):
        day_start = (now_utc() - timedelta(days=i)).replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        agg = await db.wallet_transactions.aggregate([
            {"$match": {"created_at": {"$gte": day_start, "$lt": day_end}, "type": "topup", "status": "completed"}},
            {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
        ]).to_list(1)
        series.append({
            "date": day_start.strftime("%a"),
            "iso": day_start.date().isoformat(),
            "revenue_cents": agg[0]["sum"] if agg else 0,
        })

    return {
        "total_customers": total_customers,
        "active_members": active_members,
        "today_bookings": today_bookings,
        "today_revenue_cents": today_revenue_cents,
        "month_revenue_cents": month_revenue_cents,
        "wallet_float_cents": wallet_float_cents,
        "mrr_cents": mrr_cents,
        "tier_counts": tier_counts,
        "revenue_7d": series,
    }


@api.get("/admin/bookings")
async def admin_list_bookings(
    status: Optional[str] = None,
    barber_id: Optional[str] = None,
    admin=Depends(get_current_admin),
):
    q: dict = {}
    if status:
        q["status"] = status
    if barber_id:
        q["barber_id"] = barber_id
    items = await db.bookings.find(q, {"_id": 0}).sort("slot", -1).to_list(500)
    return [serialize_booking(b) for b in items]


@api.patch("/admin/bookings/{booking_id}")
async def admin_update_booking(booking_id: str, payload: dict, admin=Depends(get_current_admin)):
    allowed = {"status"}
    update = {k: v for k, v in payload.items() if k in allowed}
    if not update:
        raise HTTPException(status_code=400, detail="No valid fields")
    res = await db.bookings.update_one({"id": booking_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "booking.update", "booking", booking_id, update)
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    return serialize_booking(b)


@api.get("/admin/customers")
async def admin_list_customers(q: Optional[str] = None, admin=Depends(get_current_admin)):
    filt: dict = {}
    if q:
        filt["$or"] = [
            {"email": {"$regex": q, "$options": "i"}},
            {"name": {"$regex": q, "$options": "i"}},
        ]
    users = await db.users.find(filt, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [serialize_user(u) for u in users]


@api.get("/admin/customers/{user_id}")
async def admin_get_customer(user_id: str, admin=Depends(get_current_admin)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    bookings = await db.bookings.find({"user_id": user_id}, {"_id": 0}).sort("slot", -1).to_list(100)
    txs = await db.wallet_transactions.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    for t in txs:
        if isinstance(t.get("created_at"), datetime):
            t["created_at"] = utc_iso(t["created_at"])
    return {
        "user": serialize_user(u),
        "bookings": [serialize_booking(b) for b in bookings],
        "transactions": txs,
    }


@api.post("/admin/customers/{user_id}/wallet-adjust")
async def admin_wallet_adjust(user_id: str, payload: WalletAdjustIn, admin=Depends(get_current_admin)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    new_balance = (u.get("wallet_balance_cents", 0) or 0) + payload.delta_cents
    if new_balance < 0:
        raise HTTPException(status_code=400, detail="Adjustment would result in negative balance")
    await db.users.update_one({"id": user_id}, {"$inc": {"wallet_balance_cents": payload.delta_cents}})
    await db.wallet_transactions.insert_one({
        "id": make_id(),
        "user_id": user_id,
        "type": "admin_adjust",
        "amount_cents": payload.delta_cents,
        "bonus_cents": 0,
        "status": "completed",
        "description": f"Admin adjustment: {payload.reason}",
        "created_at": now_utc(),
        "completed_at": now_utc(),
    })
    await write_audit(admin, "wallet.adjust", "user", user_id, {
        "delta_cents": payload.delta_cents,
        "reason": payload.reason,
        "new_balance_cents": new_balance,
    })
    await db.notifications.insert_one({
        "id": make_id(),
        "user_id": user_id,
        "title": "Wallet adjusted by team",
        "body": f"{'Credited' if payload.delta_cents > 0 else 'Debited'} ${abs(payload.delta_cents)/100:.2f}. Reason: {payload.reason}",
        "type": "wallet",
        "read": False,
        "created_at": now_utc(),
    })
    return {"balance_cents": new_balance}


# Barbers CRUD
@api.post("/admin/barbers")
async def admin_create_barber(payload: BarberIn, admin=Depends(get_current_admin)):
    barber = {"id": make_id(), **payload.dict(), "walkin_queue": []}
    await db.barbers.insert_one(barber.copy())
    await write_audit(admin, "barber.create", "barber", barber["id"], {"name": payload.name})
    barber.pop("_id", None)
    return barber


@api.patch("/admin/barbers/{barber_id}")
async def admin_update_barber(barber_id: str, payload: BarberPatchIn, admin=Depends(get_current_admin)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields")
    res = await db.barbers.update_one({"id": barber_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "barber.update", "barber", barber_id, update)
    barber = await db.barbers.find_one({"id": barber_id}, {"_id": 0})
    return barber


@api.delete("/admin/barbers/{barber_id}")
async def admin_delete_barber(barber_id: str, admin=Depends(get_current_admin)):
    res = await db.barbers.delete_one({"id": barber_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "barber.delete", "barber", barber_id, {})
    return {"ok": True}


# Services CRUD
@api.post("/admin/services")
async def admin_create_service(payload: ServiceIn, admin=Depends(get_current_admin)):
    svc = {"id": make_id(), **payload.dict()}
    await db.services.insert_one(svc.copy())
    await write_audit(admin, "service.create", "service", svc["id"], payload.dict())
    svc.pop("_id", None)
    return svc


@api.patch("/admin/services/{service_id}")
async def admin_update_service(service_id: str, payload: ServicePatchIn, admin=Depends(get_current_admin)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields")
    res = await db.services.update_one({"id": service_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "service.update", "service", service_id, update)
    svc = await db.services.find_one({"id": service_id}, {"_id": 0})
    return svc


@api.delete("/admin/services/{service_id}")
async def admin_delete_service(service_id: str, admin=Depends(get_current_admin)):
    res = await db.services.delete_one({"id": service_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "service.delete", "service", service_id, {})
    return {"ok": True}


# Transactions
@api.get("/admin/transactions")
async def admin_transactions(admin=Depends(get_current_admin)):
    txs = await db.wallet_transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    # Attach user email/name
    user_ids = list({t["user_id"] for t in txs if t.get("user_id")})
    users = await db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "email": 1, "name": 1}).to_list(1000)
    umap = {u["id"]: u for u in users}
    for t in txs:
        u = umap.get(t.get("user_id"))
        t["user_email"] = u["email"] if u else None
        t["user_name"] = u["name"] if u else None
        if isinstance(t.get("created_at"), datetime):
            t["created_at"] = utc_iso(t["created_at"])
    return txs


# Memberships subscribers
@api.get("/admin/memberships")
async def admin_memberships(admin=Depends(get_current_admin)):
    subs = await db.users.find(
        {"membership_tier": {"$ne": None}}, {"_id": 0}
    ).sort("membership_started_at", -1).to_list(1000)
    return [serialize_user(u) for u in subs]


# Broadcast
@api.post("/admin/broadcast")
async def admin_broadcast(payload: BroadcastIn, admin=Depends(get_current_admin)):
    q: dict = {"role": "customer"}
    if payload.audience == "members":
        q["membership_tier"] = {"$ne": None}
    elif payload.audience == "non_members":
        q["membership_tier"] = None
    users = await db.users.find(q, {"_id": 0, "id": 1}).to_list(10000)
    docs = [{
        "id": make_id(),
        "user_id": u["id"],
        "title": payload.title,
        "body": payload.body,
        "type": "broadcast",
        "read": False,
        "created_at": now_utc(),
    } for u in users]
    if docs:
        await db.notifications.insert_many(docs)
    await write_audit(admin, "broadcast.send", "notification", "-", {
        "audience": payload.audience,
        "recipients": len(docs),
        "title": payload.title,
    })
    return {"recipients": len(docs)}


# Staff role management
@api.get("/admin/staff")
async def admin_list_staff(admin=Depends(get_current_admin)):
    users = await db.users.find(
        {"role": {"$in": list(ADMIN_ROLES) + ["barber"]}}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return [serialize_user(u) for u in users]


@api.post("/admin/users/{user_id}/role")
async def admin_set_role(user_id: str, payload: RoleIn, admin=Depends(get_current_admin)):
    # Only owner/admin can grant admin-level roles
    if payload.role in {"admin", "owner"} and admin.get("role") not in {"admin", "owner"}:
        raise HTTPException(status_code=403, detail="Only admin/owner can grant admin role")
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    old = u.get("role")
    await db.users.update_one({"id": user_id}, {"$set": {"role": payload.role}})
    await write_audit(admin, "role.change", "user", user_id, {"from": old, "to": payload.role, "email": u["email"]})
    updated = await db.users.find_one({"id": user_id}, {"_id": 0})
    return serialize_user(updated)


# Reports
@api.get("/admin/reports")
async def admin_reports(admin=Depends(get_current_admin)):
    # 30-day revenue + bookings
    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    revenue_series = []
    bookings_series = []
    for i in range(29, -1, -1):
        day_start = today - timedelta(days=i)
        day_end = day_start + timedelta(days=1)
        rev_agg = await db.wallet_transactions.aggregate([
            {"$match": {"created_at": {"$gte": day_start, "$lt": day_end}, "type": "topup", "status": "completed"}},
            {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
        ]).to_list(1)
        bk_count = await db.bookings.count_documents({"slot": {"$gte": day_start, "$lt": day_end}})
        revenue_series.append({
            "date": day_start.strftime("%m/%d"),
            "revenue_cents": rev_agg[0]["sum"] if rev_agg else 0,
        })
        bookings_series.append({"date": day_start.strftime("%m/%d"), "count": bk_count})

    # Top barbers (by bookings count)
    top_barbers_agg = await db.bookings.aggregate([
        {"$group": {"_id": "$barber_id", "name": {"$first": "$barber_name"}, "count": {"$sum": 1}, "revenue": {"$sum": "$price_cents"}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ]).to_list(10)
    for tb in top_barbers_agg:
        tb["barber_id"] = tb.pop("_id")

    # Tier breakdown
    tier_agg = await db.users.aggregate([
        {"$match": {"membership_tier": {"$ne": None}}},
        {"$group": {"_id": "$membership_tier", "count": {"$sum": 1}}},
    ]).to_list(10)
    tier_breakdown = [{"tier": t["_id"], "count": t["count"]} for t in tier_agg]

    return {
        "revenue_30d": revenue_series,
        "bookings_30d": bookings_series,
        "top_barbers": top_barbers_agg,
        "tier_breakdown": tier_breakdown,
    }


# Audit log
@api.get("/admin/audit")
async def admin_audit_log(admin=Depends(get_current_admin), limit: int = 200):
    items = await db.audit_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    for it in items:
        if isinstance(it.get("created_at"), datetime):
            it["created_at"] = utc_iso(it["created_at"])
    return items


# ---------- Seed ----------
async def seed_data():
    if await db.barbers.count_documents({}) == 0:
        barbers = [
            {
                "id": make_id(),
                "name": "Marcus Stone",
                "title": "Master Barber",
                "specialties": ["Skin Fade", "Beard Sculpt"],
                "rating": 4.9,
                "years_exp": 12,
                "avatar_url": "https://images.unsplash.com/photo-1595790753283-3c164baddb72?w=400",
                "status": "available",
                "next_opening_min": 0,
                "accepting_walkins": True,
                "walkin_queue": [],
            },
            {
                "id": make_id(),
                "name": "Diego Vance",
                "title": "Senior Barber",
                "specialties": ["Classic Cut", "Hot Towel Shave"],
                "rating": 4.8,
                "years_exp": 8,
                "avatar_url": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400",
                "status": "busy",
                "next_opening_min": 25,
                "accepting_walkins": False,
                "walkin_queue": [{"name": "J. Bennett", "wait_min": 25}],
            },
            {
                "id": make_id(),
                "name": "Theo Russo",
                "title": "Lead Stylist",
                "specialties": ["Texture Cut", "Color"],
                "rating": 4.95,
                "years_exp": 15,
                "avatar_url": "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400",
                "status": "running_behind",
                "next_opening_min": 45,
                "accepting_walkins": True,
                "walkin_queue": [],
            },
            {
                "id": make_id(),
                "name": "Kai Brooks",
                "title": "Barber",
                "specialties": ["Buzz", "Lineup"],
                "rating": 4.7,
                "years_exp": 5,
                "avatar_url": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400",
                "status": "available",
                "next_opening_min": 0,
                "accepting_walkins": True,
                "walkin_queue": [],
            },
        ]
        await db.barbers.insert_many(barbers)
        logger.info(f"Seeded {len(barbers)} barbers")

    if await db.services.count_documents({}) == 0:
        services = [
            {"id": make_id(), "name": "Signature Cut", "duration_min": 45, "price_cents": 5500, "description": "Precision cut tailored to your style.", "icon": "scissors"},
            {"id": make_id(), "name": "Skin Fade", "duration_min": 60, "price_cents": 7000, "description": "Bladed fade with sharp detail work.", "icon": "zap"},
            {"id": make_id(), "name": "Beard Sculpt", "duration_min": 30, "price_cents": 4000, "description": "Hot towel and precision beard shaping.", "icon": "user"},
            {"id": make_id(), "name": "The Executive", "duration_min": 75, "price_cents": 9500, "description": "Cut, beard, hot towel, scalp treatment.", "icon": "award"},
            {"id": make_id(), "name": "Hot Towel Shave", "duration_min": 45, "price_cents": 6500, "description": "Classic straight razor experience.", "icon": "droplet"},
        ]
        await db.services.insert_many(services)
        logger.info(f"Seeded {len(services)} services")

    # Seed default admin user if missing
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@bbs.com")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "id": make_id(),
            "email": admin_email,
            "name": "Admin",
            "phone": None,
            "role": "admin",
            "membership_tier": None,
            "membership_started_at": None,
            "wallet_balance_cents": 0,
            "loyalty_points": 0,
            "visits": 0,
            "referral_code": gen_referral_code(),
            "preferred_barber_id": None,
            "haircut_preference": None,
            "created_at": now_utc(),
            "last_login": now_utc(),
        })
        logger.info(f"Seeded admin user: {admin_email}")
    elif existing.get("role") not in ADMIN_ROLES:
        await db.users.update_one({"email": admin_email}, {"$set": {"role": "admin"}})
        logger.info(f"Upgraded {admin_email} to admin role")


@app.on_event("startup")
async def on_startup():
    await seed_data()


@app.on_event("shutdown")
async def on_shutdown():
    client.close()


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
