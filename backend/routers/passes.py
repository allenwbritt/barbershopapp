"""Wallet pass endpoints.

  GET    /api/passes                  -> list current user's passes (rendered)
  GET    /api/passes/{id}             -> single rendered pass (auth)
  GET    /api/passes/{id}/qr          -> refresh just the QR JWT (auth)
  GET    /api/passes/{id}/apple       -> .pkpass binary (503 until creds set)
  GET    /api/passes/{id}/google      -> Google Wallet save URL (503 until creds set)
  POST   /api/passes/issue            -> auth: explicitly issue a pass type
  GET    /api/passes/public/{token}   -> unauthenticated rendered pass for web viewer
  POST   /api/admin/passes/scan       -> admin verifies a scanned QR token
"""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from core.db import db
from core.passes import (
    PassType,
    apple_wallet_configured,
    build_apple_pkpass,
    build_google_wallet_link,
    decode_qr_jwt,
    find_pass,
    find_pass_by_share_token,
    get_or_create_pass,
    google_wallet_configured,
    list_user_passes,
    make_qr_jwt,
    render_pass,
    web_pass_url,
)
from core.security import get_current_admin, get_current_user

router = APIRouter()


class IssueIn(BaseModel):
    type: Literal["membership", "loyalty"]


class ScanIn(BaseModel):
    token: str


@router.get("/passes")
async def list_passes(user=Depends(get_current_user)):
    # Always make sure the loyalty pass exists for any signed-in user — it's
    # the default companion pass. Membership pass is only auto-issued when
    # the user actually subscribes (see routers/memberships.py).
    await get_or_create_pass(user, "loyalty")
    items = await list_user_passes(user["id"])
    return {
        "items": [render_pass(p, user) for p in items],
        "providers": {
            "apple": apple_wallet_configured(),
            "google": google_wallet_configured(),
        },
    }


@router.get("/passes/{pass_id}")
async def get_pass(pass_id: str, user=Depends(get_current_user)):
    p = await find_pass(pass_id)
    if not p or p["user_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Pass not found")
    if p.get("revoked"):
        raise HTTPException(status_code=410, detail="Pass revoked")
    return {
        "pass": render_pass(p, user),
        "share_url": web_pass_url(p["share_token"]),
        "providers": {
            "apple": apple_wallet_configured(),
            "google": google_wallet_configured(),
        },
    }


@router.get("/passes/{pass_id}/qr")
async def refresh_qr(pass_id: str, user=Depends(get_current_user)):
    p = await find_pass(pass_id)
    if not p or p["user_id"] != user["id"] or p.get("revoked"):
        raise HTTPException(status_code=404, detail="Pass not found")
    return {"token": make_qr_jwt(user["id"], p["id"], p["type"]), "ttl_seconds": 60}


@router.post("/passes/issue")
async def issue_pass(payload: IssueIn, user=Depends(get_current_user)):
    p = await get_or_create_pass(user, payload.type)
    return render_pass(p, user)


@router.get("/passes/public/{share_token}")
async def public_pass(share_token: str):
    """Unauthenticated web viewer. Returns the rendered pass and a fresh QR.

    Used by the `/pass/<token>` frontend route so users can pop the card open
    from a deep link, lock screen widget, or even open it on a desktop.
    """
    p = await find_pass_by_share_token(share_token)
    if not p or p.get("revoked"):
        raise HTTPException(status_code=404, detail="Pass not found")
    user = await db.users.find_one({"id": p["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="Owner not found")
    return render_pass(p, user)


@router.get("/passes/{pass_id}/apple")
async def apple_pass(pass_id: str, user=Depends(get_current_user)):
    p = await find_pass(pass_id)
    if not p or p["user_id"] != user["id"] or p.get("revoked"):
        raise HTTPException(status_code=404, detail="Pass not found")
    rendered = render_pass(p, user)
    try:
        body, filename = await build_apple_pkpass(rendered)
    except NotImplementedError as e:
        raise HTTPException(status_code=503, detail=str(e))
    return Response(
        content=body,
        media_type="application/vnd.apple.pkpass",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/passes/{pass_id}/google")
async def google_pass(pass_id: str, user=Depends(get_current_user)):
    p = await find_pass(pass_id)
    if not p or p["user_id"] != user["id"] or p.get("revoked"):
        raise HTTPException(status_code=404, detail="Pass not found")
    rendered = render_pass(p, user)
    try:
        save_url = await build_google_wallet_link(rendered)
    except NotImplementedError as e:
        raise HTTPException(status_code=503, detail=str(e))
    return {"save_url": save_url}


@router.post("/admin/passes/scan")
async def admin_scan_pass(payload: ScanIn, admin=Depends(get_current_admin)):
    """Verify a scanned QR JWT, then return the pass + customer summary.

    The admin scanner UI calls this on every QR decode. We return a uniform
    shape so the operator UI can decide whether to greet, check-in, or reject.
    """
    try:
        claims = decode_qr_jwt(payload.token)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid QR: {e}")
    p = await find_pass(claims["pid"])
    if not p or p["user_id"] != claims["sub"] or p.get("revoked"):
        raise HTTPException(status_code=404, detail="Pass not found or revoked")
    user = await db.users.find_one({"id": p["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=404, detail="Owner not found")
    return {
        "ok": True,
        "pass": render_pass(p, user),
        "customer": {
            "id": user["id"],
            "email": user.get("email"),
            "name": user.get("name"),
            "membership_tier": user.get("membership_tier"),
            "wallet_balance_cents": user.get("wallet_balance_cents", 0),
            "loyalty_points": user.get("loyalty_points", 0),
            "visits": user.get("visits", 0),
        },
    }
