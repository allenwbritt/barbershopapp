"""QR / NFC / arrival check-ins.

Three flavors:
  1. Customer self-checkin: POST /bookings/checkin {booking_id}
  2. Staff scanner: POST /bookings/scan-checkin {qr_token, booking_id?}
       — staff decodes the customer's signed JWT QR (from their wallet pass)
         and checks them into their next confirmed booking, or a specific one.
  3. NFC station tap: POST /checkins/nfc {tag_id, user_id?}
       — an NFC station scans the customer's pass token OR a registered tag
         maps to a user; we check them into their next confirmed booking.

QR and NFC share the same backend: both produce or accept the signed JWT from
core/passes.py, so any hardware that can read the signed token can check in.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, make_id
from core.events import Event
from core.notify import notify
from core.passes import decode_qr_jwt
from core.security import get_current_admin, get_current_user, ADMIN_ROLES

router = APIRouter()


class CheckInIn(BaseModel):
    booking_id: str


class ScanCheckInIn(BaseModel):
    qr_token: str
    booking_id: Optional[str] = None


class NfcCheckInIn(BaseModel):
    tag_id: Optional[str] = None
    qr_token: Optional[str] = None
    location_id: Optional[str] = None


async def _check_in_booking(booking: dict, source: str = "qr"):
    await db.bookings.update_one(
        {"id": booking["id"]},
        {"$set": {"status": "checked_in", "checked_in_at": now_utc(), "checkin_source": source}},
    )
    await notify(
        Event.WELCOME if source == "nfc" else Event.BARBER_READY,
        booking["user_id"],
        {"barber": booking.get("barber_name"), "service": booking.get("service_name"), "source": source},
    )
    return {"status": "checked_in", "source": source, "booking_id": booking["id"]}


async def _next_confirmed_booking(user_id: str) -> Optional[dict]:
    b = await db.bookings.find_one(
        {"user_id": user_id, "status": "confirmed"},
        {"_id": 0},
        sort=[("slot", 1)],
    )
    return b


@router.post("/bookings/checkin")
async def checkin(payload: CheckInIn, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": payload.booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    if b["status"] != "confirmed":
        raise HTTPException(status_code=400, detail="Booking not confirmable")
    return await _check_in_booking(b, source="self")


@router.post("/bookings/scan-checkin")
async def scan_checkin(payload: ScanCheckInIn, staff=Depends(get_current_user)):
    """Staff scans a customer's QR (from their wallet pass) to check them in.

    Anyone with the admin/staff/barber role can scan. The QR is a signed JWT
    we trust because it's freshly minted by our backend.
    """
    if staff.get("role") not in (*ADMIN_ROLES, "barber"):
        raise HTTPException(status_code=403, detail="Staff role required")
    try:
        claims = decode_qr_jwt(payload.qr_token)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid QR: {e}")
    customer_id = claims["sub"]
    if payload.booking_id:
        b = await db.bookings.find_one({"id": payload.booking_id, "user_id": customer_id}, {"_id": 0})
        if not b:
            raise HTTPException(status_code=404, detail="Booking not found for this customer")
    else:
        b = await _next_confirmed_booking(customer_id)
        if not b:
            raise HTTPException(status_code=404, detail="No confirmed booking to check in")
    if b["status"] != "confirmed":
        raise HTTPException(status_code=400, detail=f"Booking already {b['status']}")
    return await _check_in_booking(b, source="staff-scan")


@router.post("/checkins/nfc")
async def nfc_checkin(payload: NfcCheckInIn, staff=Depends(get_current_user)):
    """Tap an NFC station tag — typically wall-mounted near reception.

    Two modes:
      a. payload.qr_token present → identical to scan-checkin (the station
         scanned the customer's pass).
      b. payload.tag_id present → looks up the registered NFC tag in
         db.nfc_tags (admin-provisioned) which maps to a user_id (the
         customer's personal NFC keyfob).
    """
    if staff.get("role") not in (*ADMIN_ROLES, "barber"):
        # Allow customers to self-tap their own keyfob too.
        if not payload.qr_token:
            raise HTTPException(status_code=403, detail="Staff role required")

    user_id: Optional[str] = None
    if payload.qr_token:
        try:
            claims = decode_qr_jwt(payload.qr_token)
            user_id = claims["sub"]
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"Invalid QR: {e}")
    elif payload.tag_id:
        tag = await db.nfc_tags.find_one({"tag_id": payload.tag_id, "active": True}, {"_id": 0})
        if not tag:
            raise HTTPException(status_code=404, detail="Unknown NFC tag")
        user_id = tag.get("user_id")
    else:
        raise HTTPException(status_code=400, detail="Provide qr_token or tag_id")

    if not user_id:
        raise HTTPException(status_code=404, detail="No customer mapped to that token/tag")

    b = await _next_confirmed_booking(user_id)
    if not b:
        raise HTTPException(status_code=404, detail="No confirmed booking to check in")
    return await _check_in_booking(b, source="nfc")


# -----------------------------------------------------------------------------
# Admin NFC tag provisioning (link physical keyfobs to users)
# -----------------------------------------------------------------------------
class NfcTagIn(BaseModel):
    tag_id: str
    user_id: str
    label: Optional[str] = None
    location_id: Optional[str] = None
    active: bool = True


@router.post("/admin/nfc-tags")
async def register_nfc_tag(payload: NfcTagIn, admin=Depends(get_current_admin)):
    """Provision a customer's personal NFC keyfob. Idempotent on tag_id."""
    user = await db.users.find_one({"id": payload.user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    existing = await db.nfc_tags.find_one({"tag_id": payload.tag_id}, {"_id": 0})
    doc = {
        "tag_id": payload.tag_id,
        "user_id": payload.user_id,
        "label": payload.label,
        "location_id": payload.location_id,
        "active": payload.active,
        "updated_at": now_utc(),
    }
    if existing:
        await db.nfc_tags.update_one({"tag_id": payload.tag_id}, {"$set": doc})
    else:
        doc["id"] = make_id()
        doc["created_at"] = now_utc()
        await db.nfc_tags.insert_one(doc.copy())
    return {"ok": True, "tag_id": payload.tag_id, "user_id": payload.user_id, "updated": bool(existing)}


@router.get("/admin/nfc-tags")
async def list_nfc_tags(admin=Depends(get_current_admin)):
    items = await db.nfc_tags.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return items
