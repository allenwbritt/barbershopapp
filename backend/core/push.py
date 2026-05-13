"""Push sender abstraction.

Default = DevPushSender (logs only). Set PUSH_PROVIDER=firebase and
FIREBASE_CREDENTIALS_PATH in /app/backend/.env to switch to FCM.
"""
import logging
from abc import ABC, abstractmethod
from typing import Iterable, Optional

from core.config import PUSH_PROVIDER, FIREBASE_CREDENTIALS_PATH

logger = logging.getLogger("barbershop.push")


class PushSender(ABC):
    @abstractmethod
    async def send(self, tokens: Iterable[str], title: str, body: str, data: Optional[dict] = None) -> int:
        """Send a notification to multiple device tokens. Returns success count."""


class DevPushSender(PushSender):
    async def send(self, tokens, title, body, data=None):
        count = 0
        for t in tokens:
            logger.info(f"[PUSH] -> {t[:14]}… | {title} | {body}")
            count += 1
        return count


class FirebasePushSender(PushSender):
    """FCM via firebase-admin. Skeleton — add `firebase-admin` to requirements
    and uncomment the block below to activate.
    """

    _initialized = False

    async def send(self, tokens, title, body, data=None):
        # TODO: production wiring
        # if not FirebasePushSender._initialized:
        #     import firebase_admin
        #     from firebase_admin import credentials
        #     if not firebase_admin._apps:
        #         cred = credentials.Certificate(FIREBASE_CREDENTIALS_PATH)
        #         firebase_admin.initialize_app(cred)
        #     FirebasePushSender._initialized = True
        # from firebase_admin import messaging
        # token_list = list(tokens)
        # message = messaging.MulticastMessage(
        #     notification=messaging.Notification(title=title, body=body),
        #     data={k: str(v) for k, v in (data or {}).items()},
        #     tokens=token_list,
        # )
        # response = messaging.send_each_for_multicast(message)
        # return response.success_count
        logger.warning("FirebasePushSender not configured — using dev log")
        count = 0
        for t in tokens:
            logger.info(f"[PUSH/firebase-stub] -> {t[:14]}… | {title} | {body}")
            count += 1
        return count


def _select_sender() -> PushSender:
    if PUSH_PROVIDER == "firebase" and FIREBASE_CREDENTIALS_PATH:
        return FirebasePushSender()
    return DevPushSender()


push_sender: PushSender = _select_sender()
