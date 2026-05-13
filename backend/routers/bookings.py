"""Bookings: create, list, get, cancel. Check-in lives in routers/checkins.py."""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, make_id, gen_referral_code
from core.events import Event
from core.notify import notify
from core.security import get_current_user
from core.serializers import serialize_booking

router = APIRouter()


class BookingCreateIn(BaseModel):
    barber_id: str
    service_id: str
    slot: str  # ISO datetime


@router.post("/bookings")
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
    await notify(Event.BOOKING_CONFIRMED, user["id"], {
        "service": service["name"],
        "barber": barber["name"],
        "slot": slot_dt.isoformat(),
        "booking_id": booking["id"],
    })
    return serialize_booking(booking)


@router.get("/bookings")
async def list_bookings(user=Depends(get_current_user)):
    bookings = await db.bookings.find({"user_id": user["id"]}, {"_id": 0}).sort("slot", -1).to_list(100)
    return [serialize_booking(b) for b in bookings]


@router.get("/bookings/{booking_id}")
async def get_booking(booking_id: str, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    return serialize_booking(b)


@router.post("/bookings/{booking_id}/cancel")
async def cancel_booking(booking_id: str, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"], "status": "confirmed"}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found or already cancelled")
    await db.bookings.update_one({"id": booking_id}, {"$set": {"status": "cancelled"}})
    await notify(Event.BOOKING_CANCELLED, user["id"], {
        "service": b["service_name"],
        "barber": b["barber_name"],
        "booking_id": booking_id,
    })
    return {"status": "cancelled"}
