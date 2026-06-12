"""
Lightweight per-user audit log.

We deliberately keep this simple:
- One document per event in collection `audit_log`.
- Indexed by (user_id, created_at desc).
- Capped at 1000 events per user (older events are pruned on insert).
- No PII in the event body — just an event_kind code + optional safe context.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

log = logging.getLogger(__name__)

_PER_USER_LIMIT = 1000

EVENT_KINDS = {
    "login_ok": "Signed in",
    "login_fail": "Failed sign-in attempt",
    "register": "Account created",
    "logout": "Signed out",
    "2fa_enroll": "Two-factor authentication enabled",
    "2fa_disable": "Two-factor authentication disabled",
    "2fa_challenge_fail": "Failed 2FA code",
    "password_change": "Password changed",
    "password_reset_requested": "Password reset link requested",
    "password_reset_completed": "Password reset via email",
    "google_connect": "Google Calendar connected",
    "google_disconnect": "Google Calendar disconnected",
    "export_encrypted": "Encrypted backup downloaded",
    "restore_encrypted": "Encrypted backup restored",
    "account_delete": "Account deleted",
    "session_revoked": "Device session revoked",
    "sessions_revoked_others": "Signed out other devices",
    "holding_added": "Investment holding added",
    "holding_deleted": "Investment holding deleted",
    "transaction_imported": "Transactions imported",
}


async def log_event(
    db,
    user_id: str,
    event_kind: str,
    *,
    request=None,
    detail: Optional[str] = None,
) -> None:
    try:
        ip = None
        ua = None
        if request is not None:
            fwd = request.headers.get("x-forwarded-for")
            ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
            ua = (request.headers.get("user-agent") or "")[:200]
        await db.audit_log.insert_one({
            "user_id": user_id,
            "event_kind": event_kind,
            "label": EVENT_KINDS.get(event_kind, event_kind),
            "detail": (detail or "")[:200],
            "ip": ip,
            "user_agent": ua,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        # Prune old events for this user above the per-user cap.
        count = await db.audit_log.count_documents({"user_id": user_id})
        if count > _PER_USER_LIMIT:
            excess = count - _PER_USER_LIMIT
            old = db.audit_log.find({"user_id": user_id}).sort("created_at", 1).limit(excess)
            ids = [doc["_id"] async for doc in old]
            if ids:
                await db.audit_log.delete_many({"_id": {"$in": ids}})
    except Exception as e:  # never let the audit log break a real operation
        log.warning("audit log write failed: %s", e)
