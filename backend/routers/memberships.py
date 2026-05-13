"""Membership plans + customer subscription."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, make_id
from core.plans import MEMBERSHIP_PLANS
from core.security import get_current_user
from core.serializers import serialize_user

router = APIRouter()


class MembershipSubscribeIn(BaseModel):
    tier: Literal["Gentleman", "Executive", "Black Tie", "Founders Club"]


@router.get("/memberships")
async def list_memberships():
    return MEMBERSHIP_PLANS


@router.post("/memberships/subscribe")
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
