"""Notification event catalog. Single source of truth for titles/bodies.

Every channel (in-app, push, future SMS/email) renders from these templates.
"""
from enum import Enum
from typing import Tuple


class Event(str, Enum):
    BOOKING_CONFIRMED = "booking_confirmed"
    BOOKING_CANCELLED = "booking_cancelled"
    BOOKING_RESCHEDULED = "booking_rescheduled"
    APPOINTMENT_REMINDER = "appointment_reminder"
    BARBER_READY = "barber_ready"
    WALLET_LOW = "wallet_low"
    WALLET_RELOAD = "wallet_reload"
    REFERRAL_REWARD = "referral_reward"
    MEMBERSHIP_UPDATED = "membership_updated"
    BROADCAST = "broadcast"
    WELCOME = "welcome"
    WALLET_ADJUSTED = "wallet_adjusted"
    CHECKIN = "checkin"


# Events the customer can toggle in preferences
USER_TOGGLEABLE = [
    Event.BOOKING_CONFIRMED,
    Event.BOOKING_CANCELLED,
    Event.BOOKING_RESCHEDULED,
    Event.APPOINTMENT_REMINDER,
    Event.BARBER_READY,
    Event.WALLET_LOW,
    Event.WALLET_RELOAD,
    Event.REFERRAL_REWARD,
    Event.MEMBERSHIP_UPDATED,
]


def default_prefs() -> dict:
    return {
        "push_enabled": True,
        "events": {e.value: True for e in USER_TOGGLEABLE},
    }


def _money(cents: int) -> str:
    return f"${cents/100:.2f}"


def render(event: Event, ctx: dict) -> Tuple[str, str]:
    """Return (title, body) for an event with the given context."""
    c = ctx or {}
    if event == Event.BOOKING_CONFIRMED:
        return "Appointment confirmed", f"{c.get('service','Your service')} with {c.get('barber','your barber')}"
    if event == Event.BOOKING_CANCELLED:
        return "Appointment cancelled", f"{c.get('service','Your service')} with {c.get('barber','your barber')} was cancelled."
    if event == Event.BOOKING_RESCHEDULED:
        return "Appointment rescheduled", f"New time: {c.get('slot','TBD')}"
    if event == Event.APPOINTMENT_REMINDER:
        return "Appointment reminder", f"{c.get('service','Your cut')} with {c.get('barber','your barber')} is coming up."
    if event == Event.BARBER_READY:
        return "Your barber is ready", f"{c.get('barber','Your barber')} is ready for you. Head to the chair."
    if event == Event.WALLET_LOW:
        return "Wallet running low", f"Balance is {_money(c.get('balance',0))}. Tap to reload and earn a bonus."
    if event == Event.WALLET_RELOAD:
        bonus = c.get("bonus", 0)
        amt = c.get("amount", 0)
        suffix = f" + {_money(bonus)} bonus" if bonus else ""
        return "Wallet topped up", f"{_money(amt)} added{suffix}."
    if event == Event.REFERRAL_REWARD:
        return "Referral reward earned", f"You earned {_money(c.get('amount',0))} for inviting {c.get('referee','a friend')}."
    if event == Event.MEMBERSHIP_UPDATED:
        return f"Welcome, {c.get('tier','member')}", "Your membership is active. Enjoy your perks."
    if event == Event.BROADCAST:
        return c.get("title", "A note from The Barbershop Inc."), c.get("body", "")
    if event == Event.WELCOME:
        return "Welcome to The Barbershop Inc.", "Your premium grooming membership ecosystem is ready."
    if event == Event.WALLET_ADJUSTED:
        delta = c.get("delta_cents", 0)
        verb = "Credited" if delta > 0 else "Debited"
        return "Wallet adjusted by team", f"{verb} {_money(abs(delta))}. {c.get('reason','')}".strip()
    if event == Event.CHECKIN:
        return "Checked in", f"{c.get('barber','Your barber')} has been notified."
    return c.get("title", "Notification"), c.get("body", "")
