"""Shared (de)serializers for Mongo documents → JSON-safe responses."""
from datetime import datetime
from core.db import utc_iso


def serialize_user(user: dict) -> dict:
    out = {k: v for k, v in user.items() if k != "_id"}
    for key in ("created_at", "last_login", "membership_started_at"):
        if key in out and isinstance(out[key], datetime):
            out[key] = utc_iso(out[key])
    return out


def serialize_booking(b: dict) -> dict:
    out = {k: v for k, v in b.items() if k != "_id"}
    for k in ("slot", "checked_in_at", "completed_at", "created_at"):
        if k in out and isinstance(out[k], datetime):
            out[k] = utc_iso(out[k])
    return out
