"""Central notification dispatcher.

Every code path that wants to inform a user MUST go through `notify()`.
It handles in-app feed writes, push delivery, preference checks, and is the
single extension point for future SMS / email / WhatsApp channels.
"""
import logging
from typing import Iterable, Optional

from core.config import WALLET_LOW_THRESHOLD_CENTS
from core.db import db, make_id, now_utc
from core.events import Event, default_prefs, render
from core.push import push_sender

logger = logging.getLogger("barbershop.notify")

DEFAULT_CHANNELS = ("inapp", "push")


async def _get_prefs(user: dict) -> dict:
    prefs = user.get("notification_prefs") or default_prefs()
    # Backfill any missing event keys with True (opt-out model).
    prefs.setdefault("push_enabled", True)
    prefs.setdefault("events", {})
    return prefs


async def notify(
    event: Event,
    user_id: str,
    context: Optional[dict] = None,
    channels: Iterable[str] = DEFAULT_CHANNELS,
) -> dict:
    """Fire a notification event for a user.

    Safety contract: this function NEVER raises. Errors are logged and a
    summary dict is returned. Callers can rely on this being a fire-and-forget
    side effect that won't crash the request path.

    - Always writes an in-app row (unless 'inapp' not in channels).
    - Sends push if 'push' in channels, user has devices, push_enabled, event not opted out.
    - Returns delivery summary {'inapp': bool, 'push_sent': int}.
    """
    try:
        ctx = context or {}
        user = await db.users.find_one({"id": user_id}, {"_id": 0})
        if not user:
            return {"inapp": False, "push_sent": 0}

        title, body = render(event, ctx)
        prefs = await _get_prefs(user)
        event_enabled = prefs["events"].get(event.value, True)

        inapp_written = False
        if "inapp" in channels and event_enabled:
            try:
                await db.notifications.insert_one({
                    "id": make_id(),
                    "user_id": user_id,
                    "event": event.value,
                    "title": title,
                    "body": body,
                    "type": event.value,  # legacy field used by mobile UI for icon mapping
                    "data": ctx,
                    "read": False,
                    "created_at": now_utc(),
                })
                inapp_written = True
            except Exception as e:
                logger.error(f"In-app write failed for {user_id}: {e}")

        push_sent = 0
        if "push" in channels and event_enabled and prefs.get("push_enabled", True):
            try:
                devices = await db.devices.find({"user_id": user_id}, {"_id": 0, "token": 1}).to_list(20)
                tokens = [d["token"] for d in devices]
                if tokens:
                    data = {"event": event.value}
                    for k, v in ctx.items():
                        if isinstance(v, (str, int, float, bool)):
                            data[k] = v
                    push_sent = await push_sender.send(tokens, title, body, data)
            except Exception as e:
                logger.error(f"Push send failed for {user_id}: {e}")

        return {"inapp": inapp_written, "push_sent": push_sent}
    except Exception as e:
        logger.error(f"notify() crashed for event={getattr(event,'value',event)} user={user_id}: {e}")
        return {"inapp": False, "push_sent": 0}


async def maybe_notify_wallet_low(user_id: str, new_balance: int, previous_balance: int):
    """Fire WALLET_LOW only when crossing the threshold downward.

    Avoids spamming the user on every debit while balance is already low.
    """
    if previous_balance >= WALLET_LOW_THRESHOLD_CENTS and new_balance < WALLET_LOW_THRESHOLD_CENTS:
        await notify(Event.WALLET_LOW, user_id, {"balance": new_balance})
