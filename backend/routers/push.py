"""Device tokens + notification preferences + test push."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, make_id, now_utc
from core.events import USER_TOGGLEABLE, default_prefs
from core.push import push_sender
from core.security import get_current_user

router = APIRouter()


class DeviceIn(BaseModel):
    token: str
    platform: Literal["ios", "android", "web", "expo"]


class PrefsPatchIn(BaseModel):
    push_enabled: Optional[bool] = None
    events: Optional[dict] = None  # {"booking_confirmed": True, ...}


@router.post("/push/devices")
async def register_device(payload: DeviceIn, user=Depends(get_current_user)):
    existing = await db.devices.find_one({"user_id": user["id"], "token": payload.token}, {"_id": 0})
    if existing:
        await db.devices.update_one(
            {"id": existing["id"]},
            {"$set": {"last_used": now_utc(), "platform": payload.platform}},
        )
        return {"ok": True, "id": existing["id"], "updated": True}
    doc = {
        "id": make_id(),
        "user_id": user["id"],
        "token": payload.token,
        "platform": payload.platform,
        "created_at": now_utc(),
        "last_used": now_utc(),
    }
    await db.devices.insert_one(doc.copy())
    return {"ok": True, "id": doc["id"], "updated": False}


@router.delete("/push/devices/{token}")
async def unregister_device(token: str, user=Depends(get_current_user)):
    res = await db.devices.delete_one({"user_id": user["id"], "token": token})
    return {"ok": True, "deleted": res.deleted_count}


@router.get("/push/devices")
async def list_devices(user=Depends(get_current_user)):
    items = await db.devices.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0}).to_list(20)
    return items


@router.get("/push/preferences")
async def get_prefs(user=Depends(get_current_user)):
    prefs = user.get("notification_prefs") or default_prefs()
    events = prefs.get("events") or {}
    for e in USER_TOGGLEABLE:
        events.setdefault(e.value, True)
    return {
        "push_enabled": prefs.get("push_enabled", True),
        "events": events,
        "available_events": [e.value for e in USER_TOGGLEABLE],
    }


@router.patch("/push/preferences")
async def update_prefs(payload: PrefsPatchIn, user=Depends(get_current_user)):
    current = user.get("notification_prefs") or default_prefs()
    current.setdefault("events", {})
    if payload.push_enabled is not None:
        current["push_enabled"] = payload.push_enabled
    if payload.events is not None:
        valid = {e.value for e in USER_TOGGLEABLE}
        for k, v in payload.events.items():
            if k in valid:
                current["events"][k] = bool(v)
    await db.users.update_one({"id": user["id"]}, {"$set": {"notification_prefs": current}})
    return current


@router.post("/push/test")
async def send_test(user=Depends(get_current_user)):
    """Send a test push to current user's registered devices."""
    devices = await db.devices.find({"user_id": user["id"]}, {"_id": 0, "token": 1}).to_list(20)
    tokens = [d["token"] for d in devices]
    if not tokens:
        raise HTTPException(status_code=400, detail="No devices registered")
    sent = await push_sender.send(tokens, "Test notification", "Push pipeline is working.", data={"event": "test"})
    return {"sent": sent, "devices": len(tokens)}
