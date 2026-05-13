"""JWT issuance, FastAPI auth dependencies, audit log writer."""
from datetime import timedelta
from typing import Optional

import jwt
from fastapi import Header, HTTPException, Depends

from core.config import JWT_SECRET
from core.db import db, now_utc, make_id

ADMIN_ROLES = {"admin", "owner", "manager"}


def create_jwt(user_id: str) -> str:
    payload = {"sub": user_id, "exp": now_utc() + timedelta(days=30)}
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def decode_jwt(token: str) -> str:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        return payload["sub"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    user_id = decode_jwt(authorization.split(" ", 1)[1])
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def get_current_admin(user=Depends(get_current_user)) -> dict:
    if user.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


async def write_audit(admin: dict, action: str, target_type: str, target_id: str, details: Optional[dict] = None):
    await db.audit_log.insert_one({
        "id": make_id(),
        "admin_id": admin["id"],
        "admin_email": admin["email"],
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "details": details or {},
        "created_at": now_utc(),
    })
