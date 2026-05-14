"""Referrals: invite friends, earn wallet credit on both sides.

Flow:
  1. Every user gets a unique referral_code at signup (already seeded).
  2. New user submits a code via POST /api/referrals/redeem (one-time only,
     before they've redeemed previously). Both parties get a wallet credit.
  3. GET /api/referrals/me returns the user's code, stats, and recent activity.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.config import REFERRAL_REWARD_CENTS
from core.db import db, now_utc, make_id
from core.events import Event
from core.notify import notify
from core.security import get_current_user

router = APIRouter()


class RedeemIn(BaseModel):
    code: str = Field(min_length=4, max_length=12)


@router.get("/referrals/me")
async def my_referrals(user=Depends(get_current_user)):
    # Already-redeemed marker is on the user doc.
    redeemed_code = user.get("redeemed_referral_code")
    referred_users = await db.users.count_documents({"referred_by": user["referral_code"]})
    rewards = await db.referral_rewards.find(
        {"$or": [{"referrer_id": user["id"]}, {"referee_id": user["id"]}]},
        {"_id": 0},
    ).sort("created_at", -1).to_list(20)
    total_cents = sum(r.get("amount_cents", 0) for r in rewards if r.get("referrer_id") == user["id"])
    return {
        "code": user.get("referral_code"),
        "reward_cents_per_referral": REFERRAL_REWARD_CENTS,
        "redeemed_code": redeemed_code,
        "referred_users": referred_users,
        "total_earned_cents": total_cents,
        "recent": rewards,
    }


@router.post("/referrals/redeem")
async def redeem_code(payload: RedeemIn, user=Depends(get_current_user)):
    """One-time redemption. Both parties earn REFERRAL_REWARD_CENTS in wallet."""
    if user.get("redeemed_referral_code"):
        raise HTTPException(status_code=400, detail="You've already redeemed a referral code")
    code = payload.code.strip().upper()
    if code == (user.get("referral_code") or "").upper():
        raise HTTPException(status_code=400, detail="You can't use your own code")
    referrer = await db.users.find_one({"referral_code": code}, {"_id": 0})
    if not referrer:
        raise HTTPException(status_code=404, detail="Invalid referral code")

    # Credit both wallets.
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {"redeemed_referral_code": code, "referred_by": code},
            "$inc": {"wallet_balance_cents": REFERRAL_REWARD_CENTS},
        },
    )
    await db.users.update_one(
        {"id": referrer["id"]},
        {"$inc": {"wallet_balance_cents": REFERRAL_REWARD_CENTS}},
    )

    # Audit.
    reward_doc = {
        "id": make_id(),
        "referrer_id": referrer["id"],
        "referee_id": user["id"],
        "amount_cents": REFERRAL_REWARD_CENTS,
        "code": code,
        "created_at": now_utc(),
    }
    await db.referral_rewards.insert_one(reward_doc.copy())

    # Notifications for both sides.
    await notify(
        Event.REFERRAL_REWARD,
        referrer["id"],
        {"amount": REFERRAL_REWARD_CENTS / 100, "friend": user.get("name") or user["email"]},
    )
    await notify(
        Event.WALLET_RELOAD,
        user["id"],
        {"amount": REFERRAL_REWARD_CENTS / 100, "reason": "Referral welcome credit"},
    )

    refreshed = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return {
        "ok": True,
        "credited_cents": REFERRAL_REWARD_CENTS,
        "new_wallet_balance_cents": refreshed.get("wallet_balance_cents", 0),
    }
