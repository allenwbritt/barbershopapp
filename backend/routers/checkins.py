"""QR / arrival check-ins. Future-ready for NFC, geofencing, facial recognition."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, make_id
from core.security import get_current_user

router = APIRouter()


class CheckInIn(BaseModel):
    booking_id: str


@router.post("/bookings/checkin")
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
