"""Locations / shops: foundation for multi-location franchise architecture.

For MVP we seed a single flagship location; barbers + bookings + NFC tags
each carry an optional `location_id`. This module provides public/list and
admin CRUD endpoints so the platform is ready to scale to multi-shop.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, make_id
from core.security import get_current_admin, write_audit

router = APIRouter()


class LocationIn(BaseModel):
    name: str
    address: str = ""
    city: str = ""
    timezone: str = "America/New_York"
    phone: Optional[str] = None
    hours: Optional[dict] = None  # {"mon":"10-19", ...}
    active: bool = True
    flagship: bool = False


def _serialize(loc: dict) -> dict:
    return {
        "id": loc.get("id"),
        "name": loc.get("name"),
        "address": loc.get("address", ""),
        "city": loc.get("city", ""),
        "timezone": loc.get("timezone", "America/New_York"),
        "phone": loc.get("phone"),
        "hours": loc.get("hours") or {},
        "active": loc.get("active", True),
        "flagship": loc.get("flagship", False),
    }


@router.get("/locations")
async def list_locations():
    """Public list — used by booking screen to let customers pick a shop."""
    items = await db.locations.find({"active": True}, {"_id": 0}).to_list(50)
    return [_serialize(l) for l in items]


@router.post("/admin/locations")
async def create_location(payload: LocationIn, admin=Depends(get_current_admin)):
    doc = {
        "id": make_id(),
        **payload.model_dump(),
        "created_at": now_utc(),
        "updated_at": now_utc(),
    }
    await db.locations.insert_one(doc.copy())
    await write_audit(admin, "location.create", "location", doc["id"], {"name": doc["name"]})
    return _serialize(doc)


@router.patch("/admin/locations/{loc_id}")
async def update_location(loc_id: str, payload: LocationIn, admin=Depends(get_current_admin)):
    existing = await db.locations.find_one({"id": loc_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Location not found")
    update = {**payload.model_dump(), "updated_at": now_utc()}
    await db.locations.update_one({"id": loc_id}, {"$set": update})
    await write_audit(admin, "location.update", "location", loc_id, {})
    fresh = await db.locations.find_one({"id": loc_id}, {"_id": 0})
    return _serialize(fresh)


@router.delete("/admin/locations/{loc_id}")
async def delete_location(loc_id: str, admin=Depends(get_current_admin)):
    res = await db.locations.update_one({"id": loc_id}, {"$set": {"active": False, "updated_at": now_utc()}})
    if not res.modified_count:
        raise HTTPException(status_code=404, detail="Location not found")
    await write_audit(admin, "location.deactivate", "location", loc_id, {})
    return {"ok": True}
