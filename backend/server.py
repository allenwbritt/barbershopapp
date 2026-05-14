"""The Barbershop Inc. — FastAPI entrypoint.

Routes are mounted under /api with the following structure:

  routers/auth.py          → /api/auth/*, /api/me
  routers/barbers.py       → /api/barbers/*, /api/barber/dashboard
  routers/services.py      → /api/services
  routers/wallet.py        → /api/wallet/*
  routers/bookings.py      → /api/bookings + /api/bookings/{id}/cancel
  routers/checkins.py      → /api/bookings/checkin
  routers/memberships.py   → /api/memberships/*
  routers/notifications.py → /api/notifications/*
  routers/admin.py         → /api/admin/*
"""
import logging

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.db import client
from routers import (
    admin,
    auth,
    barbers,
    bookings,
    checkins,
    locations,
    memberships,
    notifications,
    passes,
    push,
    referrals,
    services,
    wallet,
)
from seed import seed_data

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("barbershop")

app = FastAPI(title="The Barbershop Inc API")
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"service": "barbershop-inc", "status": "ok"}


for r in (auth, barbers, services, wallet, bookings, checkins, locations, memberships, notifications, passes, push, referrals, admin):
    api.include_router(r.router)

app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    await seed_data()


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
