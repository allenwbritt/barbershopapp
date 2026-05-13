"""Centralized configuration & environment loading."""
import os
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
STRIPE_API_KEY = os.environ["STRIPE_API_KEY"]
DEV_MODE = os.environ.get("DEV_MODE", "true").lower() == "true"
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@bbs.com")
EMAIL_PROVIDER = os.environ.get("EMAIL_PROVIDER", "dev").lower()
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
SENDGRID_API_KEY = os.environ.get("SENDGRID_API_KEY", "")
EMAIL_FROM = os.environ.get("EMAIL_FROM", "no-reply@thebarbershopinc.com")
PUBLIC_BACKEND_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "")
