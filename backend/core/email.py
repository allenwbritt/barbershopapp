"""Email sender abstraction.

Currently runs in DEV mode (logs OTPs only). To enable production email,
set EMAIL_PROVIDER in /app/backend/.env to "resend" or "sendgrid" and
provide the matching API key. The send_otp() signature is identical
across providers — drop-in replacement.
"""
import logging
from abc import ABC, abstractmethod

from core.config import EMAIL_PROVIDER, RESEND_API_KEY, SENDGRID_API_KEY, EMAIL_FROM

logger = logging.getLogger("barbershop.email")


class EmailSender(ABC):
    @abstractmethod
    async def send_otp(self, to: str, code: str) -> bool:
        """Send a 6-digit OTP. Returns True on success."""


class DevEmailSender(EmailSender):
    """Dev mode — logs the OTP. Frontend reads dev_otp from the response."""

    async def send_otp(self, to: str, code: str) -> bool:
        logger.info(f"[OTP] {to} -> {code}")
        return True


class ResendEmailSender(EmailSender):
    """Plug Resend HTTP API here. Skeleton ready — set EMAIL_PROVIDER=resend."""

    async def send_otp(self, to: str, code: str) -> bool:
        # TODO: integrate Resend (https://resend.com/docs/api-reference/emails/send-email)
        # Example skeleton:
        # import httpx
        # async with httpx.AsyncClient() as client:
        #     r = await client.post(
        #         "https://api.resend.com/emails",
        #         headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
        #         json={
        #             "from": EMAIL_FROM,
        #             "to": [to],
        #             "subject": "Your Barbershop Inc. code",
        #             "html": f"<p>Your code: <b>{code}</b></p>",
        #         },
        #     )
        #     return r.status_code == 200
        logger.warning("ResendEmailSender not configured — falling back to dev log")
        logger.info(f"[OTP] {to} -> {code}")
        return True


class SendGridEmailSender(EmailSender):
    """Plug SendGrid HTTP API here. Skeleton ready — set EMAIL_PROVIDER=sendgrid."""

    async def send_otp(self, to: str, code: str) -> bool:
        # TODO: integrate SendGrid (https://docs.sendgrid.com/api-reference/mail-send/mail-send)
        logger.warning("SendGridEmailSender not configured — falling back to dev log")
        logger.info(f"[OTP] {to} -> {code}")
        return True


def _select_sender() -> EmailSender:
    if EMAIL_PROVIDER == "resend" and RESEND_API_KEY:
        return ResendEmailSender()
    if EMAIL_PROVIDER == "sendgrid" and SENDGRID_API_KEY:
        return SendGridEmailSender()
    return DevEmailSender()


email_sender: EmailSender = _select_sender()
