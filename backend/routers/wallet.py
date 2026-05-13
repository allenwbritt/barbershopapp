"""Wallet: balance, transactions, Stripe top-ups, dev simulate."""
import os
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
import stripe

from core.config import STRIPE_API_KEY, DEV_MODE, PUBLIC_BACKEND_URL
from core.db import db, now_utc, make_id, utc_iso
from core.plans import RELOAD_BONUSES
from core.security import get_current_user

stripe.api_key = STRIPE_API_KEY
router = APIRouter()


class TopUpIn(BaseModel):
    amount_cents: int = Field(..., ge=500, le=100000)


class TopUpConfirmIn(BaseModel):
    session_id: str


@router.get("/wallet")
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


@router.post("/wallet/topup")
async def wallet_topup(payload: TopUpIn, user=Depends(get_current_user)):
    bonus = next((o["bonus_cents"] for o in RELOAD_BONUSES if o["amount_cents"] == payload.amount_cents), 0)
    backend_url = PUBLIC_BACKEND_URL or "https://example.com"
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


@router.post("/wallet/topup/verify")
async def wallet_topup_verify(payload: TopUpConfirmIn, user=Depends(get_current_user)):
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


@router.post("/wallet/topup/simulate")
async def wallet_topup_simulate(payload: TopUpIn, user=Depends(get_current_user)):
    """Dev-only: instantly credit wallet without Stripe."""
    if not DEV_MODE:
        raise HTTPException(status_code=403, detail="Disabled")
    bonus = next((o["bonus_cents"] for o in RELOAD_BONUSES if o["amount_cents"] == payload.amount_cents), 0)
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
