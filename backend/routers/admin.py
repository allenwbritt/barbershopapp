"""Admin endpoints: overview, customers, barbers/services CRUD, broadcast, staff, audit, reports."""
from datetime import datetime, timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, make_id, utc_iso
from core.plans import MEMBERSHIP_PLANS
from core.security import get_current_admin, write_audit, ADMIN_ROLES
from core.serializers import serialize_user, serialize_booking
from core.events import Event
from core.notify import notify, maybe_notify_wallet_low

router = APIRouter(prefix="/admin")


class WalletAdjustIn(BaseModel):
    delta_cents: int
    reason: str


class BarberIn(BaseModel):
    name: str
    title: str = "Barber"
    specialties: List[str] = []
    rating: float = 4.8
    years_exp: int = 1
    avatar_url: str = "https://images.unsplash.com/photo-1595790753283-3c164baddb72?w=400"
    status: str = "available"
    next_opening_min: int = 0
    accepting_walkins: bool = True


class BarberPatchIn(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    specialties: Optional[List[str]] = None
    rating: Optional[float] = None
    years_exp: Optional[int] = None
    avatar_url: Optional[str] = None
    status: Optional[str] = None
    next_opening_min: Optional[int] = None
    accepting_walkins: Optional[bool] = None


class ServiceIn(BaseModel):
    name: str
    duration_min: int = Field(..., ge=5, le=240)
    price_cents: int = Field(..., ge=0)
    description: str = ""
    icon: str = "scissors"


class ServicePatchIn(BaseModel):
    name: Optional[str] = None
    duration_min: Optional[int] = None
    price_cents: Optional[int] = None
    description: Optional[str] = None
    icon: Optional[str] = None


class BroadcastIn(BaseModel):
    title: str
    body: str
    audience: Literal["all", "members", "non_members"] = "all"


class RoleIn(BaseModel):
    role: Literal["customer", "barber", "manager", "admin"]


@router.get("/overview")
async def overview(admin=Depends(get_current_admin)):
    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now_utc().replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    total_customers = await db.users.count_documents({"role": "customer"})
    active_members = await db.users.count_documents({"membership_tier": {"$ne": None}})
    today_bookings = await db.bookings.count_documents({"slot": {"$gte": today}})

    async def sum_revenue(start):
        agg = await db.wallet_transactions.aggregate([
            {"$match": {"created_at": {"$gte": start}, "type": "topup", "status": "completed"}},
            {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
        ]).to_list(1)
        return agg[0]["sum"] if agg else 0

    today_revenue_cents = await sum_revenue(today)
    month_revenue_cents = await sum_revenue(month_start)

    float_agg = await db.users.aggregate([{"$group": {"_id": None, "sum": {"$sum": "$wallet_balance_cents"}}}]).to_list(1)
    wallet_float_cents = float_agg[0]["sum"] if float_agg else 0

    tier_prices = {p["tier"]: p["monthly_cents"] for p in MEMBERSHIP_PLANS}
    members = await db.users.find({"membership_tier": {"$ne": None}}, {"_id": 0, "membership_tier": 1}).to_list(10000)
    mrr_cents = sum(tier_prices.get(m["membership_tier"], 0) for m in members)
    tier_counts: dict = {}
    for m in members:
        tier_counts[m["membership_tier"]] = tier_counts.get(m["membership_tier"], 0) + 1

    series = []
    for i in range(6, -1, -1):
        day_start = (now_utc() - timedelta(days=i)).replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        agg = await db.wallet_transactions.aggregate([
            {"$match": {"created_at": {"$gte": day_start, "$lt": day_end}, "type": "topup", "status": "completed"}},
            {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
        ]).to_list(1)
        series.append({
            "date": day_start.strftime("%a"),
            "iso": day_start.date().isoformat(),
            "revenue_cents": agg[0]["sum"] if agg else 0,
        })

    return {
        "total_customers": total_customers,
        "active_members": active_members,
        "today_bookings": today_bookings,
        "today_revenue_cents": today_revenue_cents,
        "month_revenue_cents": month_revenue_cents,
        "wallet_float_cents": wallet_float_cents,
        "mrr_cents": mrr_cents,
        "tier_counts": tier_counts,
        "revenue_7d": series,
    }


@router.get("/bookings")
async def list_bookings(status: Optional[str] = None, barber_id: Optional[str] = None, admin=Depends(get_current_admin)):
    q: dict = {}
    if status:
        q["status"] = status
    if barber_id:
        q["barber_id"] = barber_id
    items = await db.bookings.find(q, {"_id": 0}).sort("slot", -1).to_list(500)
    return [serialize_booking(b) for b in items]


@router.patch("/bookings/{booking_id}")
async def update_booking(booking_id: str, payload: dict, admin=Depends(get_current_admin)):
    update = {k: v for k, v in payload.items() if k == "status"}
    if not update:
        raise HTTPException(status_code=400, detail="No valid fields")
    res = await db.bookings.update_one({"id": booking_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "booking.update", "booking", booking_id, update)
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if update.get("status") == "cancelled":
        await notify(Event.BOOKING_CANCELLED, b["user_id"], {
            "service": b["service_name"], "barber": b["barber_name"], "booking_id": booking_id,
        })
    return serialize_booking(b)


@router.get("/customers")
async def list_customers(q: Optional[str] = None, admin=Depends(get_current_admin)):
    filt: dict = {}
    if q:
        filt["$or"] = [{"email": {"$regex": q, "$options": "i"}}, {"name": {"$regex": q, "$options": "i"}}]
    users = await db.users.find(filt, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [serialize_user(u) for u in users]


@router.get("/customers/{user_id}")
async def get_customer(user_id: str, admin=Depends(get_current_admin)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    bookings = await db.bookings.find({"user_id": user_id}, {"_id": 0}).sort("slot", -1).to_list(100)
    txs = await db.wallet_transactions.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    for t in txs:
        if isinstance(t.get("created_at"), datetime):
            t["created_at"] = utc_iso(t["created_at"])
    return {"user": serialize_user(u), "bookings": [serialize_booking(b) for b in bookings], "transactions": txs}


@router.post("/customers/{user_id}/wallet-adjust")
async def wallet_adjust(user_id: str, payload: WalletAdjustIn, admin=Depends(get_current_admin)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    new_balance = (u.get("wallet_balance_cents", 0) or 0) + payload.delta_cents
    if new_balance < 0:
        raise HTTPException(status_code=400, detail="Adjustment would result in negative balance")
    previous_balance = u.get("wallet_balance_cents", 0) or 0
    await db.users.update_one({"id": user_id}, {"$inc": {"wallet_balance_cents": payload.delta_cents}})
    await db.wallet_transactions.insert_one({
        "id": make_id(), "user_id": user_id, "type": "admin_adjust",
        "amount_cents": payload.delta_cents, "bonus_cents": 0, "status": "completed",
        "description": f"Admin adjustment: {payload.reason}",
        "created_at": now_utc(), "completed_at": now_utc(),
    })
    await write_audit(admin, "wallet.adjust", "user", user_id, {
        "delta_cents": payload.delta_cents, "reason": payload.reason, "new_balance_cents": new_balance,
    })
    await notify(Event.WALLET_ADJUSTED, user_id, {
        "delta_cents": payload.delta_cents, "reason": payload.reason,
    })
    await maybe_notify_wallet_low(user_id, new_balance, previous_balance)
    return {"balance_cents": new_balance}


@router.post("/barbers")
async def create_barber(payload: BarberIn, admin=Depends(get_current_admin)):
    barber = {"id": make_id(), **payload.dict(), "walkin_queue": []}
    await db.barbers.insert_one(barber.copy())
    await write_audit(admin, "barber.create", "barber", barber["id"], {"name": payload.name})
    barber.pop("_id", None)
    return barber


@router.patch("/barbers/{barber_id}")
async def update_barber(barber_id: str, payload: BarberPatchIn, admin=Depends(get_current_admin)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields")
    res = await db.barbers.update_one({"id": barber_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "barber.update", "barber", barber_id, update)
    return await db.barbers.find_one({"id": barber_id}, {"_id": 0})


@router.delete("/barbers/{barber_id}")
async def delete_barber(barber_id: str, admin=Depends(get_current_admin)):
    res = await db.barbers.delete_one({"id": barber_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "barber.delete", "barber", barber_id, {})
    return {"ok": True}


@router.post("/services")
async def create_service(payload: ServiceIn, admin=Depends(get_current_admin)):
    svc = {"id": make_id(), **payload.dict()}
    await db.services.insert_one(svc.copy())
    await write_audit(admin, "service.create", "service", svc["id"], payload.dict())
    svc.pop("_id", None)
    return svc


@router.patch("/services/{service_id}")
async def update_service(service_id: str, payload: ServicePatchIn, admin=Depends(get_current_admin)):
    update = {k: v for k, v in payload.dict().items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields")
    res = await db.services.update_one({"id": service_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "service.update", "service", service_id, update)
    return await db.services.find_one({"id": service_id}, {"_id": 0})


@router.delete("/services/{service_id}")
async def delete_service(service_id: str, admin=Depends(get_current_admin)):
    res = await db.services.delete_one({"id": service_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    await write_audit(admin, "service.delete", "service", service_id, {})
    return {"ok": True}


@router.get("/transactions")
async def transactions(admin=Depends(get_current_admin)):
    txs = await db.wallet_transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    user_ids = list({t["user_id"] for t in txs if t.get("user_id")})
    users = await db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "email": 1, "name": 1}).to_list(1000)
    umap = {u["id"]: u for u in users}
    for t in txs:
        u = umap.get(t.get("user_id"))
        t["user_email"] = u["email"] if u else None
        t["user_name"] = u["name"] if u else None
        if isinstance(t.get("created_at"), datetime):
            t["created_at"] = utc_iso(t["created_at"])
    return txs


@router.get("/memberships")
async def memberships(admin=Depends(get_current_admin)):
    subs = await db.users.find({"membership_tier": {"$ne": None}}, {"_id": 0}).sort("membership_started_at", -1).to_list(1000)
    return [serialize_user(u) for u in subs]


@router.post("/broadcast")
async def broadcast(payload: BroadcastIn, admin=Depends(get_current_admin)):
    q: dict = {"role": "customer"}
    if payload.audience == "members":
        q["membership_tier"] = {"$ne": None}
    elif payload.audience == "non_members":
        q["membership_tier"] = None
    users = await db.users.find(q, {"_id": 0, "id": 1}).to_list(10000)
    docs = [{
        "id": make_id(), "user_id": u["id"],
        "title": payload.title, "body": payload.body,
        "type": "broadcast", "read": False, "created_at": now_utc(),
    } for u in users]
    if docs:
        await db.notifications.insert_many(docs)
    await write_audit(admin, "broadcast.send", "notification", "-", {
        "audience": payload.audience, "recipients": len(docs), "title": payload.title,
    })
    return {"recipients": len(docs)}


@router.get("/staff")
async def list_staff(admin=Depends(get_current_admin)):
    users = await db.users.find(
        {"role": {"$in": list(ADMIN_ROLES) + ["barber"]}}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return [serialize_user(u) for u in users]


@router.post("/users/{user_id}/role")
async def set_role(user_id: str, payload: RoleIn, admin=Depends(get_current_admin)):
    if payload.role in {"admin", "owner"} and admin.get("role") not in {"admin", "owner"}:
        raise HTTPException(status_code=403, detail="Only admin/owner can grant admin role")
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Not found")
    old = u.get("role")
    await db.users.update_one({"id": user_id}, {"$set": {"role": payload.role}})
    await write_audit(admin, "role.change", "user", user_id, {"from": old, "to": payload.role, "email": u["email"]})
    updated = await db.users.find_one({"id": user_id}, {"_id": 0})
    return serialize_user(updated)


@router.get("/reports")
async def reports(admin=Depends(get_current_admin)):
    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    revenue_series = []
    bookings_series = []
    for i in range(29, -1, -1):
        day_start = today - timedelta(days=i)
        day_end = day_start + timedelta(days=1)
        rev_agg = await db.wallet_transactions.aggregate([
            {"$match": {"created_at": {"$gte": day_start, "$lt": day_end}, "type": "topup", "status": "completed"}},
            {"$group": {"_id": None, "sum": {"$sum": "$amount_cents"}}},
        ]).to_list(1)
        bk_count = await db.bookings.count_documents({"slot": {"$gte": day_start, "$lt": day_end}})
        revenue_series.append({"date": day_start.strftime("%m/%d"), "revenue_cents": rev_agg[0]["sum"] if rev_agg else 0})
        bookings_series.append({"date": day_start.strftime("%m/%d"), "count": bk_count})

    top_barbers = await db.bookings.aggregate([
        {"$group": {"_id": "$barber_id", "name": {"$first": "$barber_name"}, "count": {"$sum": 1}, "revenue": {"$sum": "$price_cents"}}},
        {"$sort": {"count": -1}}, {"$limit": 10},
    ]).to_list(10)
    for tb in top_barbers:
        tb["barber_id"] = tb.pop("_id")

    tier_agg = await db.users.aggregate([
        {"$match": {"membership_tier": {"$ne": None}}},
        {"$group": {"_id": "$membership_tier", "count": {"$sum": 1}}},
    ]).to_list(10)
    tier_breakdown = [{"tier": t["_id"], "count": t["count"]} for t in tier_agg]

    return {"revenue_30d": revenue_series, "bookings_30d": bookings_series, "top_barbers": top_barbers, "tier_breakdown": tier_breakdown}


@router.get("/audit")
async def audit_log(admin=Depends(get_current_admin), limit: int = 200):
    items = await db.audit_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    for it in items:
        if isinstance(it.get("created_at"), datetime):
            it["created_at"] = utc_iso(it["created_at"])
    return items


@router.post("/bookings/{booking_id}/notify-ready")
async def notify_ready(booking_id: str, admin=Depends(get_current_admin)):
    """Tell the customer their barber is ready."""
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Not found")
    res = await notify(Event.BARBER_READY, b["user_id"], {"barber": b["barber_name"], "booking_id": booking_id})
    return {"ok": True, **res}


@router.post("/bookings/{booking_id}/send-reminder")
async def send_reminder(booking_id: str, admin=Depends(get_current_admin)):
    """Manually trigger an appointment reminder (scheduler integration is future)."""
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Not found")
    res = await notify(Event.APPOINTMENT_REMINDER, b["user_id"], {
        "service": b["service_name"], "barber": b["barber_name"], "booking_id": booking_id,
    })
    return {"ok": True, **res}


class ReferralAwardIn(BaseModel):
    user_id: str
    amount_cents: int = 500
    referee: str = "a friend"


@router.post("/referrals/award")
async def award_referral(payload: ReferralAwardIn, admin=Depends(get_current_admin)):
    u = await db.users.find_one({"id": payload.user_id}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    await db.users.update_one(
        {"id": payload.user_id},
        {"$inc": {"wallet_balance_cents": payload.amount_cents, "loyalty_points": payload.amount_cents // 10}},
    )
    await db.wallet_transactions.insert_one({
        "id": make_id(), "user_id": payload.user_id, "type": "referral",
        "amount_cents": payload.amount_cents, "bonus_cents": 0, "status": "completed",
        "description": f"Referral reward ({payload.referee})",
        "created_at": now_utc(), "completed_at": now_utc(),
    })
    await write_audit(admin, "referral.award", "user", payload.user_id, {"amount_cents": payload.amount_cents, "referee": payload.referee})
    await notify(Event.REFERRAL_REWARD, payload.user_id, {"amount": payload.amount_cents, "referee": payload.referee})
    return {"ok": True}
