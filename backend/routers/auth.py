"""Auth (Email OTP + JWT) and /me profile endpoints."""
import secrets
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr

from core.config import DEV_MODE
from core.db import db, now_utc, make_id, gen_otp, gen_referral_code
from core.email import email_sender
from core.security import create_jwt, get_current_user
from core.serializers import serialize_user
from core.events import Event
from core.notify import notify
from core.passes import get_or_create_pass

router = APIRouter()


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


@router.post("/auth/send-otp")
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
    await email_sender.send_otp(payload.email, code)
    response = {"message": "OTP sent", "email": payload.email}
    if DEV_MODE:
        response["dev_otp"] = code
    return response


@router.post("/auth/verify-otp")
async def verify_otp(payload: OTPVerifyIn):
    record = await db.otps.find_one({"email": payload.email}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=400, detail="OTP not found")

    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        from datetime import timezone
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
        await notify(Event.WELCOME, user["id"], channels=("inapp",))
        # Auto-issue the loyalty/wallet pass on first sign-in. Membership pass
        # is created when the user subscribes. Errors are swallowed so login
        # never breaks because of pass issuance.
        try:
            await get_or_create_pass(user, "loyalty")
        except Exception:
            pass
    else:
        await db.users.update_one({"id": user["id"]}, {"$set": {"last_login": now_utc()}})

    await db.otps.delete_one({"email": payload.email})
    token = create_jwt(user["id"])
    return {"token": token, "user": serialize_user(user)}


@router.get("/me")
async def get_me(user=Depends(get_current_user)):
    return serialize_user(user)


@router.patch("/me")
async def update_me(payload: ProfileUpdateIn, user=Depends(get_current_user)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if update:
        await db.users.update_one({"id": user["id"]}, {"$set": update})
    updated = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return serialize_user(updated)
