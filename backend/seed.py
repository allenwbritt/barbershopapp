"""First-run seeding: default barbers, services, admin user."""
import logging

from core.config import ADMIN_EMAIL
from core.db import db, now_utc, make_id, gen_referral_code
from core.security import ADMIN_ROLES

logger = logging.getLogger("barbershop.seed")


async def seed_data():
    # Flagship location — foundation for multi-location architecture.
    if await db.locations.count_documents({}) == 0:
        await db.locations.insert_one({
            "id": make_id(),
            "name": "The Barbershop Inc. — Flagship",
            "address": "120 Lafayette St",
            "city": "New York, NY",
            "timezone": "America/New_York",
            "phone": "+1 (212) 555-0199",
            "hours": {"mon-fri": "10:00–20:00", "sat": "09:00–21:00", "sun": "10:00–18:00"},
            "active": True,
            "flagship": True,
            "created_at": now_utc(),
            "updated_at": now_utc(),
        })
        logger.info("Seeded flagship location")

    if await db.barbers.count_documents({}) == 0:
        barbers = [
            {"id": make_id(), "name": "Marcus Stone", "title": "Master Barber", "specialties": ["Skin Fade", "Beard Sculpt"], "rating": 4.9, "years_exp": 12, "avatar_url": "https://images.unsplash.com/photo-1595790753283-3c164baddb72?w=400", "status": "available", "next_opening_min": 0, "accepting_walkins": True, "walkin_queue": []},
            {"id": make_id(), "name": "Diego Vance", "title": "Senior Barber", "specialties": ["Classic Cut", "Hot Towel Shave"], "rating": 4.8, "years_exp": 8, "avatar_url": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400", "status": "busy", "next_opening_min": 25, "accepting_walkins": False, "walkin_queue": [{"name": "J. Bennett", "wait_min": 25}]},
            {"id": make_id(), "name": "Theo Russo", "title": "Lead Stylist", "specialties": ["Texture Cut", "Color"], "rating": 4.95, "years_exp": 15, "avatar_url": "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400", "status": "running_behind", "next_opening_min": 45, "accepting_walkins": True, "walkin_queue": []},
            {"id": make_id(), "name": "Kai Brooks", "title": "Barber", "specialties": ["Buzz", "Lineup"], "rating": 4.7, "years_exp": 5, "avatar_url": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400", "status": "available", "next_opening_min": 0, "accepting_walkins": True, "walkin_queue": []},
        ]
        await db.barbers.insert_many(barbers)
        logger.info(f"Seeded {len(barbers)} barbers")

    if await db.services.count_documents({}) == 0:
        services = [
            {"id": make_id(), "name": "Signature Cut", "duration_min": 45, "price_cents": 5500, "description": "Precision cut tailored to your style.", "icon": "scissors"},
            {"id": make_id(), "name": "Skin Fade", "duration_min": 60, "price_cents": 7000, "description": "Bladed fade with sharp detail work.", "icon": "zap"},
            {"id": make_id(), "name": "Beard Sculpt", "duration_min": 30, "price_cents": 4000, "description": "Hot towel and precision beard shaping.", "icon": "user"},
            {"id": make_id(), "name": "The Executive", "duration_min": 75, "price_cents": 9500, "description": "Cut, beard, hot towel, scalp treatment.", "icon": "award"},
            {"id": make_id(), "name": "Hot Towel Shave", "duration_min": 45, "price_cents": 6500, "description": "Classic straight razor experience.", "icon": "droplet"},
        ]
        await db.services.insert_many(services)
        logger.info(f"Seeded {len(services)} services")

    existing = await db.users.find_one({"email": ADMIN_EMAIL})
    if not existing:
        await db.users.insert_one({
            "id": make_id(), "email": ADMIN_EMAIL, "name": "Admin", "phone": None, "role": "admin",
            "membership_tier": None, "membership_started_at": None,
            "wallet_balance_cents": 0, "loyalty_points": 0, "visits": 0,
            "referral_code": gen_referral_code(),
            "preferred_barber_id": None, "haircut_preference": None,
            "created_at": now_utc(), "last_login": now_utc(),
        })
        logger.info(f"Seeded admin user: {ADMIN_EMAIL}")
    elif existing.get("role") not in ADMIN_ROLES:
        await db.users.update_one({"email": ADMIN_EMAIL}, {"$set": {"role": "admin"}})
        logger.info(f"Upgraded {ADMIN_EMAIL} to admin role")
