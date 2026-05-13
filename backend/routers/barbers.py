"""Public barbers list and barber dashboard."""
from fastapi import APIRouter, Depends, HTTPException

from core.db import db, now_utc
from core.security import get_current_user
from core.serializers import serialize_booking

router = APIRouter()


@router.get("/barbers")
async def list_barbers():
    return await db.barbers.find({}, {"_id": 0}).to_list(100)


@router.get("/barbers/{barber_id}")
async def get_barber(barber_id: str):
    barber = await db.barbers.find_one({"id": barber_id}, {"_id": 0})
    if not barber:
        raise HTTPException(status_code=404, detail="Barber not found")
    return barber


@router.get("/barber/dashboard")
async def barber_dashboard(user=Depends(get_current_user)):
    """Demo barber dashboard (any authenticated user can view)."""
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
