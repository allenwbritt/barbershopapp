"""In-app notifications feed. Push delivery is a future module (Firebase)."""
from datetime import datetime
from fastapi import APIRouter, Depends

from core.db import db, utc_iso
from core.security import get_current_user

router = APIRouter()


@router.get("/notifications")
async def list_notifications(user=Depends(get_current_user)):
    notifs = await db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    for n in notifs:
        if isinstance(n.get("created_at"), datetime):
            n["created_at"] = utc_iso(n["created_at"])
    return notifs


@router.post("/notifications/{notif_id}/read")
async def mark_read(notif_id: str, user=Depends(get_current_user)):
    await db.notifications.update_one({"id": notif_id, "user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}
