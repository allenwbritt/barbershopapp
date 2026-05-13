"""Public services catalog."""
from fastapi import APIRouter
from core.db import db

router = APIRouter()


@router.get("/services")
async def list_services():
    return await db.services.find({}, {"_id": 0}).to_list(100)
