from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import asyncio
import logging
import uuid
import secrets
import httpx
import bcrypt
import jwt
import requests
from datetime import datetime, timezone, timedelta, date
from typing import List, Optional, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends, Query, UploadFile, File, Header, Form
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict

from crypto_utils import encrypt_str, decrypt_str, encrypt_backup, decrypt_backup
from audit import log_event
from email_utils import send_password_reset, send_new_device_alert

# ---------- Setup ----------
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGO = "HS256"
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI = f"{os.environ.get('FRONTEND_URL', '').rstrip('/')}/api/oauth/calendar/callback"
GOOGLE_CAL_SCOPES = ["https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/userinfo.email"]
FRONTEND_URL = os.environ.get("FRONTEND_URL", "")

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Atlas Finance API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("atlas")


# ---------- Models ----------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: Optional[str] = None


class UserOut(BaseModel):
    user_id: str
    email: str
    name: Optional[str] = None
    picture: Optional[str] = None
    provider: str = "email"


class AccountIn(BaseModel):
    name: str
    type: Literal["checking", "savings", "cash", "investment", "credit_card", "loan"]
    institution: Optional[str] = ""
    balance: float = 0.0
    currency: str = "EUR"
    notes: Optional[str] = ""


class TransactionIn(BaseModel):
    account_id: str
    date: str  # YYYY-MM-DD
    description: str
    category: str = "Uncategorized"
    amount: float  # positive=income, negative=expense
    notes: Optional[str] = ""
    trip_id: Optional[str] = None
    receipt_path: Optional[str] = None


class CategoryIn(BaseModel):
    name: str
    kind: Literal["income", "expense"] = "expense"
    color: Optional[str] = "#007AFF"
    icon: Optional[str] = "circle"


class BudgetIn(BaseModel):
    month: str  # YYYY-MM
    category: str
    amount: float


class RecurringIn(BaseModel):
    name: str
    amount: float
    category: str = "Bills"
    due_day: int = 1
    account_id: Optional[str] = None
    active: bool = True


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    totp: Optional[str] = None  # 2FA challenge code (TOTP or backup code)


class TOTPEnrollIn(BaseModel):
    password: str  # re-confirm password before showing the secret


class TOTPVerifyIn(BaseModel):
    code: str


class TOTPDisableIn(BaseModel):
    password: str
    code: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str
    new_password: str


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str


class AccountDeleteIn(BaseModel):
    password: str
    confirm: str  # must be the literal string "DELETE"


class BackupExportIn(BaseModel):
    password: str  # used to encrypt the export (NOT necessarily the account password)


class GoalIn(BaseModel):
    name: str
    target_amount: float
    current_amount: float = 0.0
    target_date: Optional[str] = None


class TripIn(BaseModel):
    destination: str
    start_date: str
    end_date: str
    budget: float = 0.0


class HoldingIn(BaseModel):
    account_id: str
    symbol: str
    name: Optional[str] = ""
    quantity: float
    avg_cost: float = 0.0
    current_price: float = 0.0
    purchase_date: Optional[str] = None  # YYYY-MM-DD


class AIChatIn(BaseModel):
    message: str
    session_id: Optional[str] = None


# ---------- Helpers ----------
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


SESSION_HOURS = 16  # how long a JWT is valid; user re-authenticates after this window


def _ua_label(user_agent: str) -> str:
    """Cheap user-agent → human label. Avoids pulling in a heavy UA parser."""
    if not user_agent:
        return "Unknown device"
    ua = user_agent
    # OS
    if "iPhone" in ua: os_ = "iPhone"
    elif "iPad" in ua: os_ = "iPad"
    elif "Android" in ua: os_ = "Android"
    elif "Mac OS X" in ua or "Macintosh" in ua: os_ = "Mac"
    elif "Windows" in ua: os_ = "Windows"
    elif "Linux" in ua: os_ = "Linux"
    elif "CrOS" in ua: os_ = "ChromeOS"
    else: os_ = "Unknown OS"
    # Browser
    if "Edg/" in ua: br = "Edge"
    elif "OPR/" in ua or "Opera" in ua: br = "Opera"
    elif "Firefox/" in ua: br = "Firefox"
    elif "Chrome/" in ua and "Chromium" not in ua: br = "Chrome"
    elif "Safari/" in ua: br = "Safari"
    elif "HeadlessChrome" in ua: br = "Headless Chrome"
    else: br = "Browser"
    return f"{br} on {os_}"


async def _create_device_session(user_id: str, request: Request) -> str:
    """Create a new device-session row and return its sid (embedded in the JWT).

    Also fires a "new sign-in" email when the (user_id, UA-fingerprint) combo
    has never been seen before. The first session for a brand-new user does NOT
    trigger an alert (you're literally signing up right now).
    """
    sid = f"sess_{uuid.uuid4().hex[:16]}"
    fwd = request.headers.get("x-forwarded-for")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
    ua = (request.headers.get("user-agent") or "")[:300]
    device_label = _ua_label(ua)
    now = now_iso()

    # "Have we ever issued a session for this user with this device label before?"
    seen = await db.device_sessions.find_one(
        {"user_id": user_id, "device_label": device_label}, {"_id": 0, "sid": 1}
    )

    await db.device_sessions.insert_one({
        "sid": sid,
        "user_id": user_id,
        "ip": ip,
        "user_agent": ua,
        "device_label": device_label,
        "revoked": False,
        "created_at": now,
        "last_seen_at": now,
        "expires_at": (datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)).isoformat(),
    })

    if seen is None:
        # First-ever sign-in from this device label → send a heads-up.
        try:
            user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "email": 1, "_session_count": 1})
            if user and (user.get("email")):
                # Skip the email for the very first session of a brand-new account.
                total = await db.device_sessions.count_documents({"user_id": user_id})
                if total > 1:
                    frontend = (os.environ.get("FRONTEND_URL") or "").rstrip("/") or "https://atlas.local"
                    asyncio.create_task(send_new_device_alert(
                        user["email"],
                        device_label=device_label,
                        ip=ip,
                        when_iso=now,
                        sessions_url=f"{frontend}/settings",
                    ))
        except Exception:
            log_event_logger = logging.getLogger(__name__)
            log_event_logger.exception("new-device alert dispatch failed")
    return sid


def create_access_token(user_id: str, email: str, sid: Optional[str] = None) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS),
        "type": "access",
    }
    if sid:
        payload["sid"] = sid
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def set_auth_cookie(response: Response, token: str):
    # Session cookie: no max_age / expires → cleared when browser closes
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )


def clear_auth_cookie(response: Response):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("session_token", path="/")


async def get_current_user(request: Request) -> dict:
    # 1. JWT access_token cookie or Authorization header
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if token:
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
            if payload.get("type") == "access":
                # Validate device-session if this token carries one
                sid = payload.get("sid")
                if sid:
                    sess = await db.device_sessions.find_one({"sid": sid, "user_id": payload["sub"]}, {"_id": 0})
                    if not sess or sess.get("revoked"):
                        raise HTTPException(status_code=401, detail="Session revoked")
                    # Refresh last_seen_at on a best-effort basis (no IP / UA churn — only timestamp)
                    await db.device_sessions.update_one(
                        {"sid": sid}, {"$set": {"last_seen_at": now_iso()}}
                    )
                    request.state.sid = sid  # so endpoints can identify "current device"
                user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0, "password_hash": 0})
                if user:
                    return user
        except HTTPException:
            raise
        except jwt.PyJWTError:
            pass

    # 2. Emergent Google session_token cookie
    st = request.cookies.get("session_token")
    if st:
        sess = await db.user_sessions.find_one({"session_token": st}, {"_id": 0})
        if sess:
            exp = sess.get("expires_at")
            if isinstance(exp, str):
                exp = datetime.fromisoformat(exp)
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp >= datetime.now(timezone.utc):
                user = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0, "password_hash": 0})
                if user:
                    return user

    raise HTTPException(status_code=401, detail="Not authenticated")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------- Defaults ----------
DEFAULT_CATEGORIES = [
    {"name": "Rent", "kind": "expense", "color": "#FF453A", "icon": "home"},
    {"name": "Insurance", "kind": "expense", "color": "#FF9F0A", "icon": "shield"},
    {"name": "Phone", "kind": "expense", "color": "#0A84FF", "icon": "smartphone"},
    {"name": "Groceries", "kind": "expense", "color": "#32D74B", "icon": "shopping-cart"},
    {"name": "Restaurants", "kind": "expense", "color": "#FF6482", "icon": "utensils"},
    {"name": "Coffee", "kind": "expense", "color": "#BF5AF2", "icon": "coffee"},
    {"name": "Public Transit", "kind": "expense", "color": "#64D2FF", "icon": "train"},
    {"name": "Rideshare", "kind": "expense", "color": "#FFD60A", "icon": "car"},
    {"name": "Entertainment", "kind": "expense", "color": "#FF375F", "icon": "film"},
    {"name": "Shopping", "kind": "expense", "color": "#5E5CE6", "icon": "shopping-bag"},
    {"name": "Subscriptions", "kind": "expense", "color": "#30D158", "icon": "repeat"},
    {"name": "Travel", "kind": "expense", "color": "#FF9F0A", "icon": "plane"},
    {"name": "Health", "kind": "expense", "color": "#FF453A", "icon": "heart"},
    {"name": "Education", "kind": "expense", "color": "#0A84FF", "icon": "book"},
    {"name": "Salary", "kind": "income", "color": "#32D74B", "icon": "briefcase"},
    {"name": "Freelance", "kind": "income", "color": "#30D158", "icon": "laptop"},
    {"name": "Other Income", "kind": "income", "color": "#64D2FF", "icon": "trending-up"},
]


async def seed_user_defaults(user_id: str):
    existing = await db.categories.count_documents({"user_id": user_id})
    if existing == 0:
        docs = [
            {"id": str(uuid.uuid4()), "user_id": user_id, **c, "created_at": now_iso()}
            for c in DEFAULT_CATEGORIES
        ]
        await db.categories.insert_many(docs)


# ---------- Auth Endpoints ----------
# Simple in-memory rate limiter for auth endpoints — protects against brute-force.
# Tracks {ip: [timestamp, ...]} keeping only timestamps within the window.
_auth_attempts: dict[str, list[float]] = {}
_AUTH_WINDOW_SEC = 15 * 60     # 15 minutes
_AUTH_MAX_FAILS = 8            # 8 attempts per IP per window


def _client_ip(request: Request) -> str:
    # Trust the proxy headers that Render / Netlify / nginx set; fall back to peer.
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check_auth_rate_limit(request: Request) -> None:
    import time
    ip = _client_ip(request)
    now = time.time()
    bucket = [t for t in _auth_attempts.get(ip, []) if now - t < _AUTH_WINDOW_SEC]
    if len(bucket) >= _AUTH_MAX_FAILS:
        raise HTTPException(
            status_code=429,
            detail="Too many login attempts. Try again in 15 minutes.",
        )
    _auth_attempts[ip] = bucket


def _record_auth_failure(request: Request) -> None:
    import time
    ip = _client_ip(request)
    _auth_attempts.setdefault(ip, []).append(time.time())


# -------- 2FA (TOTP) helpers --------
def _hash_backup_code(code: str) -> str:
    """Hash a backup code with bcrypt so we never store it in plaintext."""
    return bcrypt.hashpw(code.upper().encode(), bcrypt.gensalt(rounds=10)).decode()


async def _verify_totp_or_backup(user: dict, supplied: str) -> bool:
    """Verify the 6-digit TOTP code OR consume a one-time backup code."""
    import pyotp
    code = (supplied or "").replace(" ", "").replace("-", "").strip()
    if not code:
        return False
    secret_enc = user.get("totp_secret")
    secret = decrypt_str(secret_enc) if secret_enc else None
    # TOTP path
    if code.isdigit() and len(code) == 6 and secret:
        if pyotp.TOTP(secret).verify(code, valid_window=1):
            return True
    # Backup code path (case-insensitive, hyphenated or not)
    backups = user.get("totp_backup_hashes", []) or []
    for i, bh in enumerate(backups):
        try:
            ok = bcrypt.checkpw(code.upper().encode(), bh.encode())
        except Exception as e:
            log.warning("backup checkpw error idx=%s: %s", i, e)
            continue
        if ok:
            # consume the backup code so it can't be reused
            new_list = backups[:i] + backups[i+1:]
            await db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {"totp_backup_hashes": new_list}},
            )
            return True
    return False


@api.post("/auth/register")
async def register(data: RegisterIn, request: Request, response: Response):
    _check_auth_rate_limit(request)
    email = data.email.lower().strip()
    if await db.users.find_one({"email": email}):
        _record_auth_failure(request)
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    user_doc = {
        "user_id": user_id,
        "email": email,
        "name": data.name or email.split("@")[0],
        "password_hash": hash_password(data.password),
        "provider": "email",
        "picture": None,
        "created_at": now_iso(),
    }
    await db.users.insert_one(user_doc)
    await seed_user_defaults(user_id)
    sid = await _create_device_session(user_id, request)
    token = create_access_token(user_id, email, sid=sid)
    set_auth_cookie(response, token)
    await log_event(db, user_id, "register", request=request)
    return {"user_id": user_id, "email": email, "name": user_doc["name"], "provider": "email", "access_token": token}


@api.post("/auth/login")
async def login(data: LoginIn, request: Request, response: Response):
    _check_auth_rate_limit(request)
    email = data.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not user.get("password_hash") or not verify_password(data.password, user["password_hash"]):
        _record_auth_failure(request)
        if user:
            await log_event(db, user["user_id"], "login_fail", request=request)
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # 2FA challenge if enrolled
    if user.get("totp_enabled"):
        if not data.totp:
            # Structured response so the frontend can switch into the 2FA prompt
            # without parsing a free-text detail string.
            return JSONResponse(
                status_code=401,
                content={"needs_2fa": True, "detail": "2FA code required"},
                headers={"X-2FA": "required"},
            )
        if not await _verify_totp_or_backup(user, data.totp):
            _record_auth_failure(request)
            await log_event(db, user["user_id"], "2fa_challenge_fail", request=request)
            raise HTTPException(status_code=401, detail="Invalid 2FA code")

    await seed_user_defaults(user["user_id"])
    sid = await _create_device_session(user["user_id"], request)
    token = create_access_token(user["user_id"], email, sid=sid)
    set_auth_cookie(response, token)
    await log_event(db, user["user_id"], "login_ok", request=request)
    return {
        "user_id": user["user_id"],
        "email": email,
        "name": user.get("name"),
        "picture": user.get("picture"),
        "provider": user.get("provider", "email"),
        "totp_enabled": bool(user.get("totp_enabled")),
        "access_token": token,
    }


# ---------- 2FA (TOTP) ----------
@api.get("/auth/2fa/status")
async def totp_status(user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {
        "enabled": bool(full and full.get("totp_enabled")),
        "pending": bool(full and full.get("totp_pending_secret")),
        "backup_codes_remaining": len(full.get("totp_backup_hashes", []) or []) if full and full.get("totp_enabled") else 0,
    }


@api.post("/auth/2fa/enroll")
async def totp_enroll(data: TOTPEnrollIn, request: Request, user: dict = Depends(get_current_user)):
    """Step 1 of enrollment: re-confirm password and receive a provisioning URI + QR PNG (base64)."""
    import pyotp, qrcode, io, base64
    full = await db.users.find_one({"user_id": user["user_id"]})
    if not full or not full.get("password_hash") or not verify_password(data.password, full["password_hash"]):
        raise HTTPException(401, "Wrong password")
    if full.get("totp_enabled"):
        raise HTTPException(400, "2FA already enabled — disable it first")
    secret = pyotp.random_base32()
    uri = pyotp.TOTP(secret).provisioning_uri(name=user["email"], issuer_name="Atlas Finance")
    # Encrypted pending secret (cleared on verify or disable)
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"totp_pending_secret": encrypt_str(secret)}},
    )
    # Render QR as PNG → base64 data-URL so the frontend can <img src=…>
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    qr_b64 = base64.b64encode(buf.getvalue()).decode()
    return {
        "provisioning_uri": uri,
        "secret": secret,  # show so the user can save it manually if they prefer
        "qr_png_base64": f"data:image/png;base64,{qr_b64}",
    }


@api.post("/auth/2fa/verify")
async def totp_verify(data: TOTPVerifyIn, request: Request, user: dict = Depends(get_current_user)):
    """Step 2 of enrollment: verify the first code, activate, and return one-time backup codes (shown ONCE)."""
    import pyotp
    full = await db.users.find_one({"user_id": user["user_id"]})
    pending = decrypt_str(full.get("totp_pending_secret")) if full else None
    if not pending:
        raise HTTPException(400, "No pending 2FA enrollment — call /auth/2fa/enroll first")
    code = (data.code or "").replace(" ", "").strip()
    if not pyotp.TOTP(pending).verify(code, valid_window=1):
        raise HTTPException(401, "Invalid code — try again with the latest 6-digit code")
    # Generate 10 single-use backup codes, hash them, store hashes only.
    backup_codes = [secrets.token_hex(4).upper() for _ in range(10)]
    backup_hashes = [_hash_backup_code(c) for c in backup_codes]
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {
            "$set": {
                "totp_enabled": True,
                "totp_secret": encrypt_str(pending),
                "totp_backup_hashes": backup_hashes,
                "totp_enabled_at": now_iso(),
            },
            "$unset": {"totp_pending_secret": ""},
        },
    )
    await log_event(db, user["user_id"], "2fa_enroll", request=request)
    return {"ok": True, "backup_codes": [f"{c[:4]}-{c[4:]}" for c in backup_codes]}


@api.post("/auth/2fa/disable")
async def totp_disable(data: TOTPDisableIn, request: Request, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"user_id": user["user_id"]})
    if not full or not full.get("password_hash") or not verify_password(data.password, full["password_hash"]):
        raise HTTPException(401, "Wrong password")
    if not full.get("totp_enabled"):
        return {"ok": True, "already_disabled": True}
    if not await _verify_totp_or_backup(full, data.code):
        raise HTTPException(401, "Invalid 2FA code")
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$unset": {"totp_enabled": "", "totp_secret": "", "totp_backup_hashes": "", "totp_pending_secret": ""}},
    )
    await log_event(db, user["user_id"], "2fa_disable", request=request)
    return {"ok": True}


# ---------- Password change ----------

# ---------- Forgot / reset password (email) ----------
@api.post("/auth/forgot-password")
async def forgot_password(data: ForgotPasswordIn, request: Request):
    """
    Always returns 200 — we deliberately do NOT reveal whether the email exists
    (prevents email enumeration). Rate-limited by the IP auth limiter.
    """
    _check_auth_rate_limit(request)
    email = data.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if user:
        token = secrets.token_urlsafe(40)
        await db.password_reset_tokens.insert_one({
            "token": token,
            "user_id": user["user_id"],
            "email": email,
            "created_at": now_iso(),
            "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat(),
            "used": False,
        })
        frontend = (os.environ.get("FRONTEND_URL") or "").rstrip("/") or "http://localhost:3000"
        reset_url = f"{frontend}/reset-password?token={token}"
        # Fire-and-forget so the response stays fast even if SMTP/Resend is slow.
        asyncio.create_task(send_password_reset(email, reset_url, expires_minutes=30))
        await log_event(db, user["user_id"], "password_reset_requested", request=request)
    # Same response shape regardless — never leak whether the email exists.
    return {"ok": True, "message": "If that email is registered, a reset link is on its way."}


@api.post("/auth/reset-password")
async def reset_password(data: ResetPasswordIn, request: Request):
    if len(data.new_password) < 8:
        raise HTTPException(400, "New password must be at least 8 characters")
    rec = await db.password_reset_tokens.find_one({"token": data.token, "used": False}, {"_id": 0})
    if not rec:
        raise HTTPException(400, "Invalid or already-used reset link")
    try:
        exp = datetime.fromisoformat(rec["expires_at"])
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise HTTPException(400, "Reset link has expired — request a new one")
    except (ValueError, KeyError):
        raise HTTPException(400, "Malformed reset token")

    user_id = rec["user_id"]
    await db.users.update_one(
        {"user_id": user_id},
        {"$set": {"password_hash": hash_password(data.new_password), "password_changed_at": now_iso()}},
    )
    # Burn the token + revoke every existing device session for the user
    await db.password_reset_tokens.update_one(
        {"token": data.token}, {"$set": {"used": True, "used_at": now_iso()}}
    )
    await db.device_sessions.update_many(
        {"user_id": user_id, "revoked": {"$ne": True}},
        {"$set": {"revoked": True, "revoked_at": now_iso(), "revoked_reason": "password_reset"}},
    )
    await log_event(db, user_id, "password_reset_completed", request=request)
    return {"ok": True}



@api.post("/auth/password")
async def change_password(data: PasswordChangeIn, request: Request, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"user_id": user["user_id"]})
    if not full or not full.get("password_hash") or not verify_password(data.current_password, full["password_hash"]):
        raise HTTPException(401, "Current password is wrong")
    if len(data.new_password) < 8:
        raise HTTPException(400, "New password must be at least 8 characters")
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"password_hash": hash_password(data.new_password), "password_changed_at": now_iso()}},
    )
    await log_event(db, user["user_id"], "password_change", request=request)
    return {"ok": True}


# ---------- Audit log ----------
@api.get("/audit")
async def audit_log_get(user: dict = Depends(get_current_user), limit: int = 100):
    limit = max(1, min(500, int(limit)))
    items = await db.audit_log.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return items


# ---------- Encrypted export / restore ----------
_USER_COLLECTIONS = [
    "accounts", "transactions", "budgets", "recurring", "goals", "trips",
    "holdings", "categories", "todos", "calendars", "preferences",
    "events_local",  # if used
]


@api.post("/export/encrypted")
async def export_encrypted(data: BackupExportIn, request: Request, user: dict = Depends(get_current_user)):
    """Return a password-encrypted JSON backup of all the user's data."""
    if len(data.password) < 8:
        raise HTTPException(400, "Backup password must be at least 8 characters")
    import json as _json
    payload: dict = {"schema_version": 1, "exported_at": now_iso(), "user": {}}
    full = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0, "totp_secret": 0, "totp_pending_secret": 0, "totp_backup_hashes": 0})
    payload["user"] = full or {}
    for coll in _USER_COLLECTIONS:
        try:
            rows = await db[coll].find({"user_id": user["user_id"]}, {"_id": 0}).to_list(50000)
            payload[coll] = rows
        except Exception:
            payload[coll] = []
    plaintext = _json.dumps(payload, default=str).encode("utf-8")
    blob = encrypt_backup(plaintext, data.password)
    await log_event(db, user["user_id"], "export_encrypted", request=request, detail=f"{sum(len(v) if isinstance(v, list) else 1 for v in payload.values())} rows")
    from fastapi.responses import Response as FastResponse
    fname = f"atlas-backup-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.atlas"
    return FastResponse(
        content=blob,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@api.post("/export/restore")
async def restore_encrypted(
    request: Request,
    file: UploadFile = File(...),
    password: str = Form(...),
    mode: str = Form("merge"),
    user: dict = Depends(get_current_user),
):
    """Restore from an Atlas .atlas backup file.

    - mode=merge   → upsert; existing docs with the same id are overwritten by the backup.
    - mode=replace → DELETE all existing user rows first, then insert from backup.

    Password is passed as a multipart form field (NOT a query string) so it never
    appears in proxy/access logs.
    """
    if mode not in ("merge", "replace"):
        raise HTTPException(400, "mode must be 'merge' or 'replace'")
    import json as _json
    blob = await file.read()
    try:
        plaintext = decrypt_backup(blob, password)
    except ValueError as e:
        raise HTTPException(400, str(e))
    try:
        payload = _json.loads(plaintext.decode("utf-8"))
    except Exception:
        raise HTTPException(400, "Backup file is corrupted (invalid JSON)")
    if not isinstance(payload, dict) or "schema_version" not in payload:
        raise HTTPException(400, "Not an Atlas backup")

    uid = user["user_id"]
    inserted = {}
    if mode == "replace":
        for coll in _USER_COLLECTIONS:
            await db[coll].delete_many({"user_id": uid})
    for coll in _USER_COLLECTIONS:
        rows = payload.get(coll) or []
        if not isinstance(rows, list) or not rows:
            continue
        # Re-stamp user_id to current user (in case the backup came from another user/account)
        for r in rows:
            r["user_id"] = uid
        if mode == "merge":
            for r in rows:
                key = {"user_id": uid, "id": r.get("id")} if r.get("id") else {"user_id": uid}
                await db[coll].update_one(key, {"$set": r}, upsert=True)
        else:
            await db[coll].insert_many(rows)
        inserted[coll] = len(rows)
    await log_event(db, uid, "restore_encrypted", request=request, detail=f"mode={mode} {sum(inserted.values())} rows")
    return {"ok": True, "mode": mode, "inserted": inserted}


# ---------- Account deletion ----------
@api.delete("/auth/account")
async def delete_account(data: AccountDeleteIn, request: Request, user: dict = Depends(get_current_user)):
    if data.confirm != "DELETE":
        raise HTTPException(400, "Type DELETE to confirm")
    full = await db.users.find_one({"user_id": user["user_id"]})
    if not full or not full.get("password_hash") or not verify_password(data.password, full["password_hash"]):
        raise HTTPException(401, "Wrong password")
    uid = user["user_id"]
    # Wipe every user-owned collection
    for coll in _USER_COLLECTIONS + ["google_tokens", "user_sessions", "device_sessions", "oauth_states", "audit_log"]:
        try:
            await db[coll].delete_many({"user_id": uid})
        except Exception:
            pass
    # finally remove the user record itself
    await db.users.delete_one({"user_id": uid})
    return {"ok": True}




@api.post("/auth/session")
async def google_session(request: Request, response: Response):
    """Exchange Emergent Google session_id for our session_token."""
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")
    async with httpx.AsyncClient(timeout=20) as cx:
        r = await cx.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id},
        )
        if r.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session")
        data = r.json()

    email = data["email"].lower()
    user = await db.users.find_one({"email": email})
    if not user:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "email": email,
            "name": data.get("name"),
            "picture": data.get("picture"),
            "provider": "google",
            "created_at": now_iso(),
        }
        await db.users.insert_one(user)
    else:
        user_id = user["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": data.get("name"), "picture": data.get("picture")}},
        )
    await seed_user_defaults(user_id)

    session_token = data["session_token"]
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        "created_at": now_iso(),
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )
    return {
        "user_id": user_id,
        "email": email,
        "name": data.get("name"),
        "picture": data.get("picture"),
        "provider": "google",
        "access_token": create_access_token(user_id, email, sid=await _create_device_session(user_id, request)),
    }


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@api.post("/auth/logout")
async def logout(request: Request, response: Response):
    st = request.cookies.get("session_token")
    if st:
        await db.user_sessions.delete_one({"session_token": st})
    # Also revoke the current device-session (if the JWT carried a sid)
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            payload = jwt.decode(auth[7:], JWT_SECRET, algorithms=[JWT_ALGO])
            sid = payload.get("sid")
            if sid:
                await db.device_sessions.update_one(
                    {"sid": sid}, {"$set": {"revoked": True, "revoked_at": now_iso(), "revoked_reason": "logout"}}
                )
        except jwt.PyJWTError:
            pass
    clear_auth_cookie(response)
    return {"ok": True}


# ---------- Device-aware sessions ----------
@api.get("/sessions")
async def list_sessions(request: Request, user: dict = Depends(get_current_user)):
    """List the user's active (non-revoked, non-expired) device sessions."""
    current_sid = getattr(request.state, "sid", None)
    now = datetime.now(timezone.utc)
    rows = await db.device_sessions.find(
        {"user_id": user["user_id"], "revoked": {"$ne": True}}, {"_id": 0}
    ).sort("last_seen_at", -1).to_list(200)
    out = []
    for r in rows:
        # Filter out expired sessions
        exp = r.get("expires_at")
        if exp and isinstance(exp, str):
            try:
                if datetime.fromisoformat(exp) < now:
                    continue
            except Exception:
                pass
        r["is_current"] = (r.get("sid") == current_sid)
        out.append(r)
    return out


@api.post("/sessions/{sid}/revoke")
async def revoke_session(sid: str, request: Request, user: dict = Depends(get_current_user)):
    sess = await db.device_sessions.find_one({"sid": sid, "user_id": user["user_id"]}, {"_id": 0})
    if not sess:
        raise HTTPException(404, "Session not found")
    await db.device_sessions.update_one(
        {"sid": sid, "user_id": user["user_id"]},
        {"$set": {"revoked": True, "revoked_at": now_iso(), "revoked_reason": "user_revoke"}},
    )
    await log_event(db, user["user_id"], "session_revoked", request=request, detail=sess.get("device_label", "")[:80])
    return {"ok": True}


@api.post("/sessions/revoke_others")
async def revoke_other_sessions(request: Request, user: dict = Depends(get_current_user)):
    """Revoke every session except the one making this request. Great for the
    "Sign me out of all other devices" button."""
    current_sid = getattr(request.state, "sid", None)
    q = {"user_id": user["user_id"], "revoked": {"$ne": True}}
    if current_sid:
        q["sid"] = {"$ne": current_sid}
    result = await db.device_sessions.update_many(
        q, {"$set": {"revoked": True, "revoked_at": now_iso(), "revoked_reason": "revoke_others"}}
    )
    await log_event(db, user["user_id"], "sessions_revoked_others", request=request, detail=f"{result.modified_count} sessions")
    return {"ok": True, "revoked": result.modified_count}


# ---------- Accounts ----------
@api.get("/accounts")
async def list_accounts(user: dict = Depends(get_current_user)):
    docs = await db.accounts.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    return docs


@api.post("/accounts")
async def create_account(data: AccountIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.accounts.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/accounts/{account_id}")
async def update_account(account_id: str, data: AccountIn, user: dict = Depends(get_current_user)):
    res = await db.accounts.update_one(
        {"id": account_id, "user_id": user["user_id"]},
        {"$set": data.model_dump()},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Account not found")
    doc = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    return doc


@api.delete("/accounts/{account_id}")
async def delete_account_resource(account_id: str, user: dict = Depends(get_current_user)):
    await db.accounts.delete_one({"id": account_id, "user_id": user["user_id"]})
    await db.transactions.delete_many({"account_id": account_id, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- Transactions ----------
@api.get("/transactions")
async def list_transactions(
    user: dict = Depends(get_current_user),
    month: Optional[str] = None,  # YYYY-MM
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    category: Optional[str] = None,
    account_id: Optional[str] = None,
    trip_id: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 500,
):
    query: dict = {"user_id": user["user_id"]}
    if month:
        query["date"] = {"$regex": f"^{month}"}
    elif date_from or date_to:
        date_q = {}
        if date_from:
            date_q["$gte"] = date_from
        if date_to:
            date_q["$lte"] = date_to
        query["date"] = date_q
    if category:
        query["category"] = category
    if account_id:
        query["account_id"] = account_id
    if trip_id:
        query["trip_id"] = trip_id
    if q:
        query["description"] = {"$regex": q, "$options": "i"}
    docs = await db.transactions.find(query, {"_id": 0}).sort("date", -1).to_list(limit)
    return docs


@api.post("/transactions")
async def create_transaction(data: TransactionIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.transactions.insert_one(doc)
    # update balance
    await db.accounts.update_one(
        {"id": data.account_id, "user_id": user["user_id"]},
        {"$inc": {"balance": data.amount}},
    )
    doc.pop("_id", None)
    return doc


@api.delete("/transactions/{tx_id}")
async def delete_transaction(tx_id: str, user: dict = Depends(get_current_user)):
    tx = await db.transactions.find_one({"id": tx_id, "user_id": user["user_id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Not found")
    await db.transactions.delete_one({"id": tx_id})
    await db.accounts.update_one(
        {"id": tx["account_id"], "user_id": user["user_id"]},
        {"$inc": {"balance": -tx["amount"]}},
    )
    return {"ok": True}


# ---------- Categories ----------
@api.get("/categories")
async def list_categories(user: dict = Depends(get_current_user)):
    docs = await db.categories.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    return docs


@api.post("/categories")
async def create_category(data: CategoryIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.categories.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/categories/{cid}")
async def update_category(cid: str, data: CategoryIn, user: dict = Depends(get_current_user)):
    res = await db.categories.update_one(
        {"id": cid, "user_id": user["user_id"]},
        {"$set": data.model_dump()},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    return await db.categories.find_one({"id": cid}, {"_id": 0})


@api.delete("/categories/{cid}")
async def delete_category(cid: str, user: dict = Depends(get_current_user)):
    await db.categories.delete_one({"id": cid, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- User Preferences ----------
class PreferencesIn(BaseModel):
    dashboard_widgets: Optional[List[str]] = None
    dashboard_layout: Optional[List[dict]] = None  # [{i, x, y, w, h}]
    primary_currency: Optional[str] = None
    large_txn_threshold: Optional[float] = None  # EUR, default 250
    dismissed_notifications: Optional[List[str]] = None  # list of notification ids


@api.get("/preferences")
async def get_preferences(user: dict = Depends(get_current_user)):
    doc = await db.preferences.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        doc = {
            "user_id": user["user_id"],
            "dashboard_widgets": ["net_worth", "allocation", "monthly_spending", "runway", "upcoming_bills", "spending_by_category"],
            "dashboard_layout": [],
            "primary_currency": "EUR",
            "large_txn_threshold": 250.0,
            "dismissed_notifications": [],
        }
    doc.setdefault("primary_currency", "EUR")
    doc.setdefault("dashboard_layout", [])
    doc.setdefault("large_txn_threshold", 250.0)
    doc.setdefault("dismissed_notifications", [])
    return doc


@api.put("/preferences")
async def update_preferences(data: PreferencesIn, user: dict = Depends(get_current_user)):
    update = {k: v for k, v in data.model_dump().items() if v is not None}
    await db.preferences.update_one(
        {"user_id": user["user_id"]},
        {"$set": update, "$setOnInsert": {"user_id": user["user_id"]}},
        upsert=True,
    )
    return await db.preferences.find_one({"user_id": user["user_id"]}, {"_id": 0})


# ---------- Smart CSV Import ----------
import csv as _csv
import io as _io

BANK_FORMATS = {
    "ABN AMRO": {"date": ["transactiondate", "date"], "desc": ["description", "omschrijving"],
                 "amount": ["amount", "transactionamount", "bedrag"]},
    "ING": {"date": ["date", "datum"], "desc": ["description", "name / description", "naam / omschrijving"],
            "amount": ["amount (eur)", "bedrag (eur)", "amount"]},
    "Rabobank": {"date": ["date", "datum"], "desc": ["description", "omschrijving-1"],
                 "amount": ["amount", "bedrag"]},
    "Generic": {"date": ["date"], "desc": ["description", "memo", "notes"], "amount": ["amount", "value"]},
}


def _norm(s):
    return (s or "").strip().lower()


def detect_bank(headers):
    h = [_norm(x) for x in headers]
    if any("ing" in x for x in h) or "name / description" in h:
        return "ING"
    if "transactiondate" in h:
        return "ABN AMRO"
    if "omschrijving-1" in h:
        return "Rabobank"
    return "Generic"


def parse_amount(v):
    if v is None:
        return 0.0
    s = str(v).strip().replace("€", "").replace(" ", "")
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except Exception:
        return 0.0


class CSVImportIn(BaseModel):
    account_id: str
    csv_text: str
    auto_categorize: bool = True


@api.post("/transactions/import-csv")
async def import_csv_smart(data: CSVImportIn, user: dict = Depends(get_current_user)):
    if not await db.accounts.find_one({"id": data.account_id, "user_id": user["user_id"]}):
        raise HTTPException(404, "Account not found")

    # try common delimiters
    text = data.csv_text.strip()
    delim = ";" if text.count(";") > text.count(",") else ","
    reader = _csv.DictReader(_io.StringIO(text), delimiter=delim)
    rows = list(reader)
    if not rows:
        raise HTTPException(400, "Empty CSV")

    headers = reader.fieldnames or []
    bank = detect_bank(headers)
    fmt = BANK_FORMATS[bank]

    def pick(row, keys):
        for k in row.keys():
            if _norm(k) in keys:
                return row[k]
        return ""

    docs = []
    total = 0.0
    for r in rows:
        date_v = pick(r, fmt["date"])
        desc_v = pick(r, fmt["desc"]) or ""
        amt_v = pick(r, fmt["amount"])
        # parse date — try several formats
        d = None
        for fmt_s in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y%m%d"):
            try:
                d = datetime.strptime(date_v.strip()[:10], fmt_s).date().isoformat()
                break
            except Exception:
                pass
        if not d:
            continue
        amt = parse_amount(amt_v)
        if amt == 0:
            continue
        docs.append({
            "id": str(uuid.uuid4()), "user_id": user["user_id"], "account_id": data.account_id,
            "date": d, "description": str(desc_v).strip()[:200],
            "category": "Uncategorized", "amount": amt, "notes": "",
            "created_at": now_iso(),
        })
        total += amt

    if not docs:
        raise HTTPException(400, "No valid rows found")

    await db.transactions.insert_many(docs)
    await db.accounts.update_one(
        {"id": data.account_id, "user_id": user["user_id"]},
        {"$inc": {"balance": total}},
    )

    categorized = 0
    if data.auto_categorize:
        cats = await db.categories.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
        categorized = await ai_categorize_helper(user["user_id"], cats, [d["id"] for d in docs])

    return {"imported": len(docs), "bank_detected": bank, "categorized": categorized}


async def ai_categorize_helper(user_id: str, cats: list, tx_ids: list) -> int:
    """Use Claude to categorize uncategorized transactions in bulk."""
    if not EMERGENT_LLM_KEY or not cats:
        return 0
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception:
        return 0

    txs = await db.transactions.find(
        {"user_id": user_id, "id": {"$in": tx_ids}, "category": "Uncategorized"},
        {"_id": 0},
    ).to_list(1000)
    if not txs:
        return 0

    cat_names = [c["name"] for c in cats]
    # process in batches of 30
    updated = 0
    for i in range(0, len(txs), 30):
        batch = txs[i:i + 30]
        prompt = (
            "Categorize each transaction. Output ONLY a JSON array of objects with keys 'id' and 'category'. "
            f"Available categories: {', '.join(cat_names)}. Use 'Uncategorized' if unsure.\n\n"
            "Transactions:\n"
            + "\n".join(f"- id={t['id']} | {t['description']} | amount={t['amount']}" for t in batch)
        )
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"categorize_{user_id}_{i}",
            system_message="You are a transaction categorizer. Output only valid JSON, no other text.",
        ).with_model("anthropic", "claude-sonnet-4-5-20250929")
        try:
            reply = await chat.send_message(UserMessage(text=prompt))
            # extract json array
            import json
            import re
            m = re.search(r"\[.*\]", reply, re.DOTALL)
            if m:
                items = json.loads(m.group(0))
                for it in items:
                    if it.get("category") and it["category"] in cat_names:
                        res = await db.transactions.update_one(
                            {"id": it["id"], "user_id": user_id},
                            {"$set": {"category": it["category"]}},
                        )
                        if res.modified_count:
                            updated += 1
        except Exception as e:
            log.warning(f"AI categorize batch failed: {e}")
    return updated


@api.post("/transactions/ai-categorize")
async def ai_categorize_all(user: dict = Depends(get_current_user)):
    """Categorize all 'Uncategorized' transactions for this user."""
    cats = await db.categories.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    pending = await db.transactions.find(
        {"user_id": user["user_id"], "category": "Uncategorized"}, {"_id": 0},
    ).to_list(2000)
    if not pending:
        return {"updated": 0, "message": "Nothing to categorize"}
    updated = await ai_categorize_helper(user["user_id"], cats, [p["id"] for p in pending])
    return {"updated": updated, "total_pending": len(pending)}


# ---------- Budgets ----------
@api.get("/budgets")
async def list_budgets(month: str, user: dict = Depends(get_current_user)):
    docs = await db.budgets.find({"user_id": user["user_id"], "month": month}, {"_id": 0}).to_list(1000)
    return docs


@api.post("/budgets")
async def upsert_budget(data: BudgetIn, user: dict = Depends(get_current_user)):
    await db.budgets.update_one(
        {"user_id": user["user_id"], "month": data.month, "category": data.category},
        {"$set": {"amount": data.amount, "updated_at": now_iso()},
         "$setOnInsert": {"id": str(uuid.uuid4()), "user_id": user["user_id"],
                          "month": data.month, "category": data.category}},
        upsert=True,
    )
    doc = await db.budgets.find_one(
        {"user_id": user["user_id"], "month": data.month, "category": data.category},
        {"_id": 0},
    )
    return doc


@api.delete("/budgets/{budget_id}")
async def delete_budget(budget_id: str, user: dict = Depends(get_current_user)):
    await db.budgets.delete_one({"id": budget_id, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- Top-down budget ----------
class BudgetDistributeIn(BaseModel):
    month: str
    total: float
    method: Literal["proportional", "even"] = "proportional"


@api.post("/budgets/distribute")
async def distribute_budget(data: BudgetDistributeIn, user: dict = Depends(get_current_user)):
    """Distribute a total budget across expense categories.
    - proportional: use last 3 months' spending proportions
    - even: evenly split across all expense categories
    Existing budgets for the month are overwritten.
    """
    uid = user["user_id"]
    cats = await db.categories.find({"user_id": uid, "kind": "expense"}, {"_id": 0}).to_list(1000)
    cat_names = [c["name"] for c in cats]
    if not cat_names:
        raise HTTPException(400, "No expense categories yet")

    if data.method == "even":
        share = data.total / len(cat_names)
        weights = {n: share for n in cat_names}
    else:
        # proportional: spending in last 90 days
        from_date = (datetime.now(timezone.utc) - timedelta(days=90)).date().isoformat()
        pipeline = [
            {"$match": {"user_id": uid, "amount": {"$lt": 0}, "date": {"$gte": from_date}}},
            {"$group": {"_id": "$category", "spent": {"$sum": "$amount"}}},
            {"$project": {"category": "$_id", "_id": 0, "spent": {"$abs": "$spent"}}},
        ]
        rows = await db.transactions.aggregate(pipeline).to_list(200)
        total_past = sum(r["spent"] for r in rows if r["category"] in cat_names)
        if total_past <= 0:
            # fallback to even
            share = data.total / len(cat_names)
            weights = {n: share for n in cat_names}
        else:
            weights = {n: 0.0 for n in cat_names}
            for r in rows:
                if r["category"] in weights:
                    weights[r["category"]] = (r["spent"] / total_past) * data.total

    # write
    for cat, amt in weights.items():
        await db.budgets.update_one(
            {"user_id": uid, "month": data.month, "category": cat},
            {"$set": {"amount": round(amt, 2), "updated_at": now_iso()},
             "$setOnInsert": {"id": str(uuid.uuid4()), "user_id": uid,
                              "month": data.month, "category": cat}},
            upsert=True,
        )
    # store total
    await db.budget_totals.update_one(
        {"user_id": uid, "month": data.month},
        {"$set": {"total": data.total, "method": data.method, "updated_at": now_iso()},
         "$setOnInsert": {"user_id": uid, "month": data.month}},
        upsert=True,
    )
    return {"ok": True, "categories": len(weights), "total": data.total}


@api.get("/budgets/total")
async def get_total(month: str, user: dict = Depends(get_current_user)):
    doc = await db.budget_totals.find_one({"user_id": user["user_id"], "month": month}, {"_id": 0})
    return doc or {"month": month, "total": 0}


# ---------- Stock history ----------
@api.get("/holdings/{hid}/history")
async def holding_history(hid: str, days: int = 90, user: dict = Depends(get_current_user)):
    h = await db.holdings.find_one({"id": hid, "user_id": user["user_id"]}, {"_id": 0})
    if not h:
        raise HTTPException(404, "Not found")
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    interval = "1d" if days <= 365 else "1wk"
    async with httpx.AsyncClient(timeout=15, follow_redirects=True) as cx:
        r = await cx.get(
            f"https://query2.finance.yahoo.com/v8/finance/chart/{h['symbol']}",
            params={"period1": int(start.timestamp()), "period2": int(end.timestamp()), "interval": interval},
            headers={"User-Agent": "Mozilla/5.0"},
        )
        if r.status_code != 200:
            return []
        j = r.json()
        res = j.get("chart", {}).get("result", [])
        if not res:
            return []
        ts_list = res[0].get("timestamp", [])
        closes = res[0].get("indicators", {}).get("quote", [{}])[0].get("close", [])
        qty = h.get("quantity") or 0
        return [
            {
                "date": datetime.fromtimestamp(t, tz=timezone.utc).date().isoformat(),
                "price": round(c, 2),
                "value": round(c * qty, 2),
            }
            for t, c in zip(ts_list, closes) if c is not None
        ]


# ---------- Recurring Bills ----------
@api.get("/recurring")
async def list_recurring(user: dict = Depends(get_current_user)):
    docs = await db.recurring.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    return docs


@api.post("/recurring")
async def create_recurring(data: RecurringIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.recurring.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.delete("/recurring/{rid}")
async def delete_recurring(rid: str, user: dict = Depends(get_current_user)):
    await db.recurring.delete_one({"id": rid, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- Goals ----------
@api.get("/goals")
async def list_goals(user: dict = Depends(get_current_user)):
    docs = await db.goals.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    return docs


@api.post("/goals")
async def create_goal(data: GoalIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.goals.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/goals/{gid}")
async def update_goal(gid: str, data: GoalIn, user: dict = Depends(get_current_user)):
    res = await db.goals.update_one(
        {"id": gid, "user_id": user["user_id"]}, {"$set": data.model_dump()}
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Goal not found")
    return await db.goals.find_one({"id": gid}, {"_id": 0})


@api.delete("/goals/{gid}")
async def delete_goal(gid: str, user: dict = Depends(get_current_user)):
    await db.goals.delete_one({"id": gid, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- Holdings (Investments) ----------
@api.get("/holdings/lookup")
async def lookup_price(symbol: str, date_str: Optional[str] = None, user: dict = Depends(get_current_user)):
    """Fetch latest or historical price for a symbol from Yahoo Finance."""
    sym = symbol.upper().strip()
    async with httpx.AsyncClient(timeout=15, follow_redirects=True) as cx:
        try:
            if date_str:
                # historical: get chart for ~7 days around the date and pick closest
                target = datetime.fromisoformat(date_str)
                start_ts = int((target - timedelta(days=4)).timestamp())
                end_ts = int((target + timedelta(days=4)).timestamp())
                r = await cx.get(
                    f"https://query2.finance.yahoo.com/v8/finance/chart/{sym}",
                    params={"period1": start_ts, "period2": end_ts, "interval": "1d"},
                    headers={"User-Agent": "Mozilla/5.0"},
                )
            else:
                r = await cx.get(
                    f"https://query2.finance.yahoo.com/v8/finance/chart/{sym}",
                    headers={"User-Agent": "Mozilla/5.0"},
                )
            if r.status_code != 200:
                raise HTTPException(404, f"Symbol {sym} not found")
            j = r.json()
            res = j.get("chart", {}).get("result", [])
            if not res:
                raise HTTPException(404, "No data")
            result = res[0]
            meta = result.get("meta", {})
            name = meta.get("longName") or meta.get("shortName") or sym
            currency = meta.get("currency", "EUR")
            if date_str:
                ts_list = result.get("timestamp", [])
                closes = result.get("indicators", {}).get("quote", [{}])[0].get("close", [])
                if not ts_list or not closes:
                    raise HTTPException(404, "No historical data")
                target_ts = datetime.fromisoformat(date_str).timestamp()
                # find closest valid close
                best = None
                for t, c in zip(ts_list, closes):
                    if c is None:
                        continue
                    diff = abs(t - target_ts)
                    if best is None or diff < best[0]:
                        best = (diff, c, t)
                if not best:
                    raise HTTPException(404, "No price near that date")
                price = best[1]
            else:
                price = meta.get("regularMarketPrice") or meta.get("previousClose")
                if price is None:
                    raise HTTPException(404, "No current price")
            return {"symbol": sym, "name": name, "price": float(price), "currency": currency, "date": date_str}
        except HTTPException:
            raise
        except Exception as e:
            log.warning(f"Lookup failed for {sym}: {e}")
            raise HTTPException(500, f"Lookup failed: {e}")


@api.get("/holdings")
async def list_holdings(user: dict = Depends(get_current_user), account_id: Optional[str] = None):
    q = {"user_id": user["user_id"]}
    if account_id:
        q["account_id"] = account_id
    return await db.holdings.find(q, {"_id": 0}).to_list(1000)


@api.post("/holdings")
async def create_holding(data: HoldingIn, user: dict = Depends(get_current_user)):
    acc = await db.accounts.find_one({"id": data.account_id, "user_id": user["user_id"]})
    if not acc:
        raise HTTPException(404, "Account not found")
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "symbol": data.symbol.upper().strip(),
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.holdings.insert_one(doc)
    await recompute_investment_balance(user["user_id"], data.account_id)
    doc.pop("_id", None)
    return doc


@api.put("/holdings/{hid}")
async def update_holding(hid: str, data: HoldingIn, user: dict = Depends(get_current_user)):
    res = await db.holdings.update_one(
        {"id": hid, "user_id": user["user_id"]},
        {"$set": {**data.model_dump(), "symbol": data.symbol.upper().strip(), "updated_at": now_iso()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    await recompute_investment_balance(user["user_id"], data.account_id)
    return await db.holdings.find_one({"id": hid}, {"_id": 0})


@api.delete("/holdings/{hid}")
async def delete_holding(hid: str, user: dict = Depends(get_current_user)):
    h = await db.holdings.find_one({"id": hid, "user_id": user["user_id"]}, {"_id": 0})
    if not h:
        raise HTTPException(404, "Not found")
    await db.holdings.delete_one({"id": hid})
    await recompute_investment_balance(user["user_id"], h["account_id"])
    return {"ok": True}


async def recompute_investment_balance(user_id: str, account_id: str):
    """Sum holdings value → set as account balance."""
    holdings = await db.holdings.find({"user_id": user_id, "account_id": account_id}, {"_id": 0}).to_list(1000)
    total = sum((h.get("current_price") or 0) * (h.get("quantity") or 0) for h in holdings)
    if holdings:  # only auto-update if user is using holdings
        await db.accounts.update_one(
            {"id": account_id, "user_id": user_id},
            {"$set": {"balance": total}},
        )


@api.post("/holdings/refresh-prices")
async def refresh_prices(user: dict = Depends(get_current_user)):
    """Pull live prices from Yahoo Finance (free, no key needed)."""
    holdings = await db.holdings.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    if not holdings:
        return {"updated": 0, "message": "No holdings yet"}

    updated = 0
    failed = []
    affected_accounts = set()
    async with httpx.AsyncClient(timeout=15, follow_redirects=True) as cx:
        for h in holdings:
            sym = h["symbol"]
            try:
                r = await cx.get(
                    f"https://query2.finance.yahoo.com/v8/finance/chart/{sym}",
                    headers={"User-Agent": "Mozilla/5.0"},
                )
                if r.status_code == 200:
                    j = r.json()
                    meta = j.get("chart", {}).get("result", [{}])[0].get("meta", {})
                    price = meta.get("regularMarketPrice") or meta.get("previousClose")
                    if price:
                        await db.holdings.update_one(
                            {"id": h["id"]},
                            {"$set": {"current_price": float(price), "updated_at": now_iso()}},
                        )
                        updated += 1
                        affected_accounts.add(h["account_id"])
                        continue
                failed.append(sym)
            except Exception as e:
                log.warning(f"Price fetch failed for {sym}: {e}")
                failed.append(sym)

    for acc_id in affected_accounts:
        await recompute_investment_balance(user["user_id"], acc_id)

    return {"updated": updated, "failed": failed, "total": len(holdings)}


@api.get("/holdings/history")
async def holdings_history(
    days: int = 90,
    user: dict = Depends(get_current_user),
):
    """Build portfolio value history (sum of holdings * historical price) over given range."""
    holdings = await db.holdings.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    if not holdings:
        return []

    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    start_ts = int(start.timestamp())
    end_ts = int(end.timestamp())
    interval = "1d" if days <= 365 else "1wk"

    # cache price series per symbol
    series = {}
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as cx:
        for h in holdings:
            sym = h["symbol"]
            if sym in series:
                continue
            try:
                r = await cx.get(
                    f"https://query2.finance.yahoo.com/v8/finance/chart/{sym}",
                    params={"period1": start_ts, "period2": end_ts, "interval": interval},
                    headers={"User-Agent": "Mozilla/5.0"},
                )
                if r.status_code == 200:
                    j = r.json()
                    res = j.get("chart", {}).get("result", [])
                    if res:
                        ts_list = res[0].get("timestamp", [])
                        closes = res[0].get("indicators", {}).get("quote", [{}])[0].get("close", [])
                        series[sym] = list(zip(ts_list, closes))
            except Exception as e:
                log.warning(f"History fetch failed for {sym}: {e}")

    if not series:
        return []

    # build aligned date list from longest series
    longest = max(series.values(), key=len)
    history = []
    for ts, _ in longest:
        total = 0.0
        for h in holdings:
            s = series.get(h["symbol"], [])
            # find closest <= ts
            price = None
            for t, c in s:
                if t > ts:
                    break
                if c is not None:
                    price = c
            # respect purchase_date: only count if owned then
            pd = h.get("purchase_date")
            if pd:
                try:
                    pd_ts = datetime.fromisoformat(pd).timestamp()
                    if ts < pd_ts:
                        continue
                except Exception:
                    pass
            if price is not None:
                total += price * (h.get("quantity") or 0)
        d = datetime.fromtimestamp(ts, tz=timezone.utc).date().isoformat()
        history.append({"date": d, "value": round(total, 2)})
    return history


# ---------- Trips ----------
@api.get("/trips")
async def list_trips(user: dict = Depends(get_current_user)):
    trips = await db.trips.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(1000)
    trip_ids = [t["id"] for t in trips]
    spent_by_trip: dict = {}
    if trip_ids:
        pipeline = [
            {"$match": {"user_id": user["user_id"], "trip_id": {"$in": trip_ids}}},
            {"$group": {"_id": "$trip_id", "spent": {"$sum": "$amount"}}},
        ]
        async for row in db.transactions.aggregate(pipeline):
            spent_by_trip[row["_id"]] = abs(row.get("spent", 0))
    for t in trips:
        t["spent"] = spent_by_trip.get(t["id"], 0.0)
    return trips


@api.post("/trips")
async def create_trip(data: TripIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        **data.model_dump(),
        "created_at": now_iso(),
    }
    await db.trips.insert_one(doc)
    doc.pop("_id", None)
    doc["spent"] = 0.0
    return doc


@api.delete("/trips/{tid}")
async def delete_trip(tid: str, user: dict = Depends(get_current_user)):
    await db.trips.delete_one({"id": tid, "user_id": user["user_id"]})
    return {"ok": True}


# ---------- Dashboard ----------
@api.get("/dashboard/summary")
async def dashboard_summary(user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    accounts = await db.accounts.find({"user_id": uid}, {"_id": 0}).to_list(1000)

    assets = 0.0
    liabilities = 0.0
    cash = 0.0
    investments = 0.0
    savings = 0.0
    for a in accounts:
        b = a["balance"]
        if a["type"] in ("credit_card", "loan"):
            liabilities += abs(b)
        else:
            assets += b
            if a["type"] in ("checking", "cash"):
                cash += b
            elif a["type"] == "savings":
                savings += b
            elif a["type"] == "investment":
                investments += b

    net_worth = assets - liabilities

    # Monthly spending (current month)
    today = datetime.now(timezone.utc)
    cur_month = today.strftime("%Y-%m")
    txs = await db.transactions.find(
        {"user_id": uid, "date": {"$regex": f"^{cur_month}"}}, {"_id": 0}
    ).to_list(5000)
    spent = sum(-t["amount"] for t in txs if t["amount"] < 0)
    income = sum(t["amount"] for t in txs if t["amount"] > 0)

    # Total budget for month
    budgets = await db.budgets.find({"user_id": uid, "month": cur_month}, {"_id": 0}).to_list(1000)
    total_budget = sum(b["amount"] for b in budgets)

    # Average monthly spending (last 3 months) -> cash runway
    months_back = []
    for i in range(1, 4):
        m = (today.replace(day=1) - timedelta(days=30 * i)).strftime("%Y-%m")
        months_back.append(m)
    past_txs = await db.transactions.find(
        {"user_id": uid, "date": {"$regex": "|".join(months_back)}}, {"_id": 0}
    ).to_list(10000) if months_back else []
    past_spend = sum(-t["amount"] for t in past_txs if t["amount"] < 0)
    avg_monthly_spend = (past_spend / 3) if past_spend else max(spent, 1)
    liquid = cash + savings
    runway_months = (liquid / avg_monthly_spend) if avg_monthly_spend > 0 else 0

    # Upcoming bills (next 30 days based on due_day)
    bills = await db.recurring.find({"user_id": uid, "active": True}, {"_id": 0}).to_list(1000)
    today_day = today.day
    upcoming = []
    for b in bills:
        dd = b.get("due_day", 1)
        due = today.replace(day=min(dd, 28))
        if dd < today_day:
            # next month
            nm = today.month + 1
            ny = today.year + (1 if nm > 12 else 0)
            nm = 1 if nm > 12 else nm
            due = due.replace(year=ny, month=nm)
        days_until = (due.date() - today.date()).days
        upcoming.append({**b, "next_due_date": due.date().isoformat(), "days_until": days_until})
    upcoming.sort(key=lambda x: x["days_until"])

    return {
        "net_worth": net_worth,
        "assets": assets,
        "liabilities": liabilities,
        "cash": cash,
        "investments": investments,
        "savings": savings,
        "monthly_spent": spent,
        "monthly_income": income,
        "monthly_budget": total_budget,
        "runway_months": runway_months,
        "upcoming_bills": upcoming[:5],
        "savings_rate": ((income - spent) / income) if income > 0 else 0,
    }


@api.get("/dashboard/net-worth-history")
async def net_worth_history(months: int = 6, user: dict = Depends(get_current_user)):
    """Synthetic month-by-month net worth based on transactions before each month-end."""
    uid = user["user_id"]
    accounts = await db.accounts.find({"user_id": uid}, {"_id": 0}).to_list(1000)
    current_nw = sum(
        a["balance"] if a["type"] not in ("credit_card", "loan") else -abs(a["balance"])
        for a in accounts
    )

    today = datetime.now(timezone.utc).replace(day=1)
    history = []
    for i in range(months, -1, -1):
        m_date = today - timedelta(days=30 * i)
        m_str = m_date.strftime("%Y-%m")
        # txs after that month (we subtract their net effect)
        future_txs = await db.transactions.find(
            {"user_id": uid, "date": {"$gt": f"{m_str}-31"}}, {"_id": 0}
        ).to_list(10000)
        future_net = sum(t["amount"] for t in future_txs)
        nw_at_month = current_nw - future_net
        history.append({"month": m_str, "net_worth": round(nw_at_month, 2)})
    return history


@api.get("/dashboard/spending-by-category")
async def spending_by_category(
    month: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    match: dict = {"user_id": user["user_id"], "amount": {"$lt": 0}}
    if month:
        match["date"] = {"$regex": f"^{month}"}
    elif date_from or date_to:
        dq = {}
        if date_from:
            dq["$gte"] = date_from
        if date_to:
            dq["$lte"] = date_to
        match["date"] = dq
    else:
        match["date"] = {"$regex": f"^{datetime.now(timezone.utc).strftime('%Y-%m')}"}
    pipeline = [
        {"$match": match},
        {"$group": {"_id": "$category", "spent": {"$sum": "$amount"}}},
        {"$project": {"category": "$_id", "_id": 0, "spent": {"$abs": "$spent"}}},
        {"$sort": {"spent": -1}},
    ]
    return await db.transactions.aggregate(pipeline).to_list(100)


@api.get("/dashboard/cash-flow")
async def cash_flow(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    """Income + expenses + savings rate over arbitrary date range."""
    q: dict = {"user_id": user["user_id"]}
    if date_from or date_to:
        dq = {}
        if date_from:
            dq["$gte"] = date_from
        if date_to:
            dq["$lte"] = date_to
        q["date"] = dq
    else:
        q["date"] = {"$regex": f"^{datetime.now(timezone.utc).strftime('%Y-%m')}"}
    txs = await db.transactions.find(q, {"_id": 0}).to_list(20000)
    income = sum(t["amount"] for t in txs if t["amount"] > 0)
    spent = sum(-t["amount"] for t in txs if t["amount"] < 0)
    return {
        "income": income, "spent": spent,
        "net": income - spent,
        "savings_rate": ((income - spent) / income) if income > 0 else 0,
        "count": len(txs),
    }


# ---------- AI Assistant ----------
@api.post("/ai/chat")
async def ai_chat(data: AIChatIn, user: dict = Depends(get_current_user)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "AI key not configured")
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
    except Exception as e:
        raise HTTPException(500, f"emergentintegrations missing: {e}")

    uid = user["user_id"]
    summary = await dashboard_summary(user)  # type: ignore
    cur_month = datetime.now(timezone.utc).strftime("%Y-%m")
    by_cat = await spending_by_category(cur_month, user)  # type: ignore
    recent = await db.transactions.find(
        {"user_id": uid}, {"_id": 0}
    ).sort("date", -1).to_list(30)

    def fmt_eur(v):
        return f"€{v:,.2f}"

    context = (
        f"User: {user.get('name', user['email'])}\n"
        f"Net Worth: {fmt_eur(summary['net_worth'])}\n"
        f"Cash: {fmt_eur(summary['cash'])} | Savings: {fmt_eur(summary['savings'])} | "
        f"Investments: {fmt_eur(summary['investments'])} | Liabilities: {fmt_eur(summary['liabilities'])}\n"
        f"This month — Income: {fmt_eur(summary['monthly_income'])} | "
        f"Spent: {fmt_eur(summary['monthly_spent'])} | Budget: {fmt_eur(summary['monthly_budget'])}\n"
        f"Cash runway: {summary['runway_months']:.1f} months\n"
        f"Spending by category ({cur_month}): "
        + ", ".join(f"{c['category']}={fmt_eur(c['spent'])}" for c in by_cat[:10])
        + "\n"
        "Recent transactions (latest 30):\n"
        + "\n".join(
            f"- {t['date']} {t['description']} ({t['category']}) {fmt_eur(t['amount'])}"
            for t in recent
        )
    )

    session_id = data.session_id or f"chat_{uid}"
    system_message = (
        "You are Atlas, a personal finance assistant for a college student in the Netherlands. "
        "Use only the user's data below to answer. Be concise, friendly, and actionable. "
        "Format amounts in EUR. Offer one specific suggestion per response when relevant.\n\n"
        f"=== USER FINANCIAL DATA ===\n{context}\n=== END ==="
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system_message,
    ).with_model("anthropic", "claude-sonnet-4-5-20250929")

    reply = await chat.send_message(UserMessage(text=data.message))

    await db.ai_chats.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "session_id": session_id,
        "user_message": data.message,
        "assistant_message": reply,
        "created_at": now_iso(),
    })
    return {"reply": reply, "session_id": session_id}


# ---------- CSV Import ----------
@api.post("/transactions/import")
async def import_csv(payload: dict, user: dict = Depends(get_current_user)):
    """Accepts {account_id, rows: [{date, description, category, amount}]}"""
    account_id = payload.get("account_id")
    rows = payload.get("rows", [])
    if not account_id or not rows:
        raise HTTPException(400, "account_id and rows required")
    docs = []
    total = 0.0
    for r in rows:
        try:
            amt = float(r["amount"])
        except Exception:
            continue
        docs.append({
            "id": str(uuid.uuid4()),
            "user_id": user["user_id"],
            "account_id": account_id,
            "date": r.get("date", datetime.now(timezone.utc).date().isoformat()),
            "description": r.get("description", ""),
            "category": r.get("category", "Uncategorized"),
            "amount": amt,
            "notes": r.get("notes", ""),
            "created_at": now_iso(),
        })
        total += amt
    if docs:
        await db.transactions.insert_many(docs)
        await db.accounts.update_one(
            {"id": account_id, "user_id": user["user_id"]},
            {"$inc": {"balance": total}},
        )
    return {"imported": len(docs)}


# ---------- Seed Demo ----------
@api.post("/seed/demo")
async def seed_demo(user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    # only seed if no accounts yet
    if await db.accounts.count_documents({"user_id": uid}) > 0:
        return {"ok": True, "skipped": True}

    accs = [
        {"id": str(uuid.uuid4()), "user_id": uid, "name": "ABN AMRO Checking", "type": "checking",
         "institution": "ABN AMRO", "balance": 0, "currency": "EUR", "notes": "", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "user_id": uid, "name": "ING Savings", "type": "savings",
         "institution": "ING", "balance": 4200, "currency": "EUR", "notes": "", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "user_id": uid, "name": "DEGIRO Portfolio", "type": "investment",
         "institution": "DEGIRO", "balance": 3850, "currency": "EUR", "notes": "ETF + stocks", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "user_id": uid, "name": "Wallet", "type": "cash",
         "institution": "Cash", "balance": 120, "currency": "EUR", "notes": "", "created_at": now_iso()},
    ]
    await db.accounts.insert_many(accs)
    checking = accs[0]["id"]

    today = datetime.now(timezone.utc).date()
    cur_month = today.strftime("%Y-%m")
    sample_txs = [
        (-850.00, "Rent — Amsterdam Studio", "Rent", 1),
        (-45.99, "Vodafone Phone Bill", "Phone", 2),
        (-12.50, "Spotify Premium", "Subscriptions", 3),
        (-9.99, "Netflix", "Subscriptions", 5),
        (-67.30, "Albert Heijn Groceries", "Groceries", 4),
        (-23.40, "HEMA", "Shopping", 6),
        (-4.80, "Coffee — Bocca", "Coffee", 7),
        (-14.20, "Train — NS Amsterdam-Utrecht", "Public Transit", 8),
        (-32.00, "Foppen Restaurant", "Restaurants", 9),
        (-89.00, "Zalando Order", "Shopping", 10),
        (-6.50, "Coffee — Lot Sixty One", "Coffee", 11),
        (-52.10, "AH XL Weekly Shop", "Groceries", 12),
        (-18.00, "Cinema — Pathé", "Entertainment", 13),
        (1450.00, "Part-time Job Salary", "Salary", 14),
        (-7.50, "Uber Eats", "Restaurants", 15),
        (-3.20, "Croissant + Coffee", "Coffee", 16),
        (-29.99, "Bol.com — Book", "Education", 17),
    ]
    docs = []
    for amt, desc, cat, day in sample_txs:
        try:
            d = today.replace(day=day)
        except Exception:
            continue
        docs.append({
            "id": str(uuid.uuid4()), "user_id": uid, "account_id": checking,
            "date": d.isoformat(), "description": desc, "category": cat,
            "amount": amt, "notes": "", "created_at": now_iso(),
        })
    await db.transactions.insert_many(docs)
    # update checking balance with net
    net = sum(t["amount"] for t in docs)
    await db.accounts.update_one({"id": checking}, {"$inc": {"balance": net}})

    # budgets
    bdg = [
        ("Rent", 900), ("Groceries", 200), ("Restaurants", 80), ("Coffee", 40),
        ("Subscriptions", 30), ("Public Transit", 60), ("Entertainment", 50),
        ("Shopping", 100), ("Phone", 50),
    ]
    for cat, amt in bdg:
        await db.budgets.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "month": cur_month,
            "category": cat, "amount": amt, "updated_at": now_iso(),
        })

    # recurring
    rec = [
        ("Rent — Amsterdam Studio", 850, "Rent", 1),
        ("Vodafone Phone Bill", 45.99, "Phone", 2),
        ("Spotify", 12.50, "Subscriptions", 3),
        ("Netflix", 9.99, "Subscriptions", 5),
        ("Health Insurance — CZ", 138, "Insurance", 25),
    ]
    for n, a, c, d in rec:
        await db.recurring.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "name": n,
            "amount": a, "category": c, "due_day": d,
            "account_id": checking, "active": True, "created_at": now_iso(),
        })

    # goals
    goals = [
        ("Emergency Fund", 5000, 2100, None),
        ("Summer Trip — Lisbon", 1200, 400, None),
        ("New Laptop", 1800, 650, None),
    ]
    for n, t, c, dt in goals:
        await db.goals.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "name": n,
            "target_amount": t, "current_amount": c, "target_date": dt,
            "created_at": now_iso(),
        })

    # trips
    trip = {
        "id": str(uuid.uuid4()), "user_id": uid, "destination": "Lisbon, Portugal",
        "start_date": "2026-07-15", "end_date": "2026-07-22", "budget": 1200,
        "created_at": now_iso(),
    }
    await db.trips.insert_one(trip)

    return {"ok": True}


# ---------- Object Storage (Receipts) ----------
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
APP_NAME = "atlas-finance"
_storage_key: Optional[str] = None


def init_storage() -> Optional[str]:
    global _storage_key
    if _storage_key:
        return _storage_key
    if not EMERGENT_LLM_KEY:
        return None
    try:
        r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_LLM_KEY}, timeout=30)
        r.raise_for_status()
        _storage_key = r.json()["storage_key"]
        log.info("Object storage initialized")
        return _storage_key
    except Exception as e:
        log.error(f"Storage init failed: {e}")
        return None


def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    if not key:
        raise HTTPException(503, "Storage unavailable")
    r = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data, timeout=120,
    )
    r.raise_for_status()
    return r.json()


def get_object(path: str):
    key = init_storage()
    if not key:
        raise HTTPException(503, "Storage unavailable")
    r = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key}, timeout=60,
    )
    r.raise_for_status()
    return r.content, r.headers.get("Content-Type", "application/octet-stream")


MIME = {
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
    "gif": "image/gif", "webp": "image/webp", "heic": "image/heic", "pdf": "application/pdf",
}


@api.post("/transactions/{tx_id}/receipt")
async def attach_receipt(
    tx_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    tx = await db.transactions.find_one({"id": tx_id, "user_id": user["user_id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaction not found")
    ext = (file.filename or "bin").rsplit(".", 1)[-1].lower()
    if ext not in MIME:
        raise HTTPException(400, f"Unsupported file type .{ext}")
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(400, "File too large (max 10MB)")
    path = f"{APP_NAME}/receipts/{user['user_id']}/{uuid.uuid4().hex}.{ext}"
    ct = file.content_type or MIME[ext]
    result = put_object(path, content, ct)

    await db.files.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "storage_path": result["path"],
        "original_filename": file.filename,
        "content_type": ct,
        "size": result.get("size", len(content)),
        "tx_id": tx_id,
        "is_deleted": False,
        "created_at": now_iso(),
    })
    await db.transactions.update_one(
        {"id": tx_id, "user_id": user["user_id"]},
        {"$set": {"receipt_path": result["path"]}},
    )
    return {"receipt_path": result["path"]}


@api.delete("/transactions/{tx_id}/receipt")
async def delete_receipt(tx_id: str, user: dict = Depends(get_current_user)):
    tx = await db.transactions.find_one({"id": tx_id, "user_id": user["user_id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Not found")
    if tx.get("receipt_path"):
        await db.files.update_many(
            {"storage_path": tx["receipt_path"], "user_id": user["user_id"]},
            {"$set": {"is_deleted": True}},
        )
    await db.transactions.update_one(
        {"id": tx_id, "user_id": user["user_id"]},
        {"$set": {"receipt_path": None}},
    )
    return {"ok": True}


@api.get("/files/{path:path}")
async def serve_file(
    path: str,
    request: Request,
    auth: Optional[str] = Query(None),
):
    # Auth via cookie (preferred) or ?auth=<token>
    user = None
    try:
        user = await get_current_user(request)
    except HTTPException:
        if auth:
            try:
                payload = jwt.decode(auth, JWT_SECRET, algorithms=[JWT_ALGO])
                user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0, "password_hash": 0})
            except Exception:
                pass
    if not user:
        raise HTTPException(401, "Not authenticated")

    record = await db.files.find_one(
        {"storage_path": path, "user_id": user["user_id"], "is_deleted": False},
        {"_id": 0},
    )
    if not record:
        raise HTTPException(404, "File not found")
    data, ct = get_object(path)
    return Response(content=data, media_type=record.get("content_type") or ct)


# ---------- Google Calendar ----------
from fastapi.responses import RedirectResponse


async def _get_google_creds(user_id: str):
    """Return refreshed google Credentials for user, or None if not connected."""
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request as GoogleRequest

    tokens = await db.google_tokens.find_one({"user_id": user_id}, {"_id": 0})
    if not tokens:
        return None
    creds = Credentials(
        token=decrypt_str(tokens.get("access_token")),
        refresh_token=decrypt_str(tokens.get("refresh_token")),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        scopes=GOOGLE_CAL_SCOPES,
    )
    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(GoogleRequest())
            await db.google_tokens.update_one(
                {"user_id": user_id},
                {"$set": {"access_token": encrypt_str(creds.token), "updated_at": now_iso()}},
            )
        except Exception as e:
            log.warning(f"Google token refresh failed: {e}")
            return None
    return creds


@api.get("/calendar/status")
async def calendar_status(user: dict = Depends(get_current_user)):
    tokens = await db.google_tokens.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {"connected": bool(tokens), "email": tokens.get("email") if tokens else None}


@api.get("/calendar/auth/start")
async def calendar_auth_start(user: dict = Depends(get_current_user)):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(500, "Google Calendar not configured")
    from urllib.parse import urlencode
    state = secrets.token_urlsafe(24)
    await db.oauth_states.insert_one({
        "state": state, "user_id": user["user_id"],
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(),
    })
    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(GOOGLE_CAL_SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return {"authorization_url": f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"}


@api.get("/oauth/calendar/callback")
async def calendar_callback(code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None):
    if error or not code or not state:
        return RedirectResponse(f"{FRONTEND_URL}/plan?google=error")
    record = await db.oauth_states.find_one({"state": state}, {"_id": 0})
    if not record:
        return RedirectResponse(f"{FRONTEND_URL}/plan?google=invalid")
    await db.oauth_states.delete_one({"state": state})
    user_id = record["user_id"]

    async with httpx.AsyncClient(timeout=20) as cx:
        token_resp = await cx.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            log.error(f"Token exchange failed: {token_resp.text}")
            return RedirectResponse(f"{FRONTEND_URL}/plan?google=token_fail")
        tokens = token_resp.json()
        info = await cx.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
        )
        email = info.json().get("email") if info.status_code == 200 else None

    await db.google_tokens.update_one(
        {"user_id": user_id},
        {"$set": {
            "user_id": user_id,
            "access_token": encrypt_str(tokens.get("access_token")),
            "refresh_token": encrypt_str(tokens.get("refresh_token")),
            "expiry": tokens.get("expires_in"),
            "email": email,
            "updated_at": now_iso(),
        }},
        upsert=True,
    )
    return RedirectResponse(f"{FRONTEND_URL}/plan?google=ok")


@api.post("/calendar/disconnect")
async def calendar_disconnect(user: dict = Depends(get_current_user)):
    await db.google_tokens.delete_one({"user_id": user["user_id"]})
    return {"ok": True}


@api.get("/calendar/list")
async def list_calendars(user: dict = Depends(get_current_user)):
    """Return the user's Google calendar list with id, summary, color."""
    creds = await _get_google_creds(user["user_id"])
    if not creds:
        raise HTTPException(400, "Google Calendar not connected")
    from googleapiclient.discovery import build
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    try:
        result = service.calendarList().list().execute()
        items = result.get("items", [])
        return [
            {
                "id": c["id"],
                "summary": c.get("summary", ""),
                "description": c.get("description", ""),
                "background_color": c.get("backgroundColor", "#0A84FF"),
                "foreground_color": c.get("foregroundColor", "#FFFFFF"),
                "primary": c.get("primary", False),
                "selected": c.get("selected", True),
                "access_role": c.get("accessRole", "reader"),
            }
            for c in items
        ]
    except Exception as e:
        raise HTTPException(500, f"Calendar list error: {e}")


@api.get("/calendar/events")
async def list_calendar_events(
    time_min: Optional[str] = None,
    time_max: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    """Fetch events from ALL user calendars (not just primary)."""
    creds = await _get_google_creds(user["user_id"])
    if not creds:
        raise HTTPException(400, "Google Calendar not connected")
    from googleapiclient.discovery import build
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    try:
        cal_list = service.calendarList().list().execute().get("items", [])
        all_events = []
        time_min_v = time_min or datetime.now(timezone.utc).isoformat()
        for cal in cal_list:
            if not cal.get("selected", True):
                continue
            try:
                result = service.events().list(
                    calendarId=cal["id"],
                    timeMin=time_min_v,
                    timeMax=time_max,
                    maxResults=250,
                    singleEvents=True,
                    orderBy="startTime",
                ).execute()
                for ev in result.get("items", []):
                    ev["_calendarId"] = cal["id"]
                    ev["_calendarSummary"] = cal.get("summary", "")
                    ev["_calendarColor"] = cal.get("backgroundColor", "#0A84FF")
                    all_events.append(ev)
            except Exception as e:
                log.warning(f"Failed to fetch events from {cal['id']}: {e}")
        all_events.sort(key=lambda e: (e.get("start", {}).get("dateTime") or e.get("start", {}).get("date") or ""))
        return all_events
    except Exception as e:
        raise HTTPException(500, f"Calendar API error: {e}")


class CalendarEventIn(BaseModel):
    title: str
    start: str  # ISO datetime or YYYY-MM-DD for all-day
    end: Optional[str] = None
    description: Optional[str] = ""
    all_day: bool = False
    color_id: Optional[str] = None
    calendar_id: Optional[str] = "primary"


def _build_event_body(data: CalendarEventIn):
    body = {"summary": data.title, "description": data.description or ""}
    if data.color_id:
        body["colorId"] = data.color_id
    if data.all_day:
        body["start"] = {"date": data.start[:10]}
        body["end"] = {"date": (data.end or data.start)[:10]}
    else:
        body["start"] = {"dateTime": data.start, "timeZone": "Europe/Amsterdam"}
        body["end"] = {"dateTime": data.end or data.start, "timeZone": "Europe/Amsterdam"}
    return body


@api.post("/calendar/events")
async def create_calendar_event(data: CalendarEventIn, user: dict = Depends(get_current_user)):
    creds = await _get_google_creds(user["user_id"])
    if not creds:
        raise HTTPException(400, "Google Calendar not connected")
    from googleapiclient.discovery import build
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    try:
        return service.events().insert(calendarId=data.calendar_id or "primary", body=_build_event_body(data)).execute()
    except Exception as e:
        raise HTTPException(500, f"Could not create event: {e}")


@api.put("/calendar/events/{event_id}")
async def update_calendar_event(event_id: str, data: CalendarEventIn, user: dict = Depends(get_current_user)):
    creds = await _get_google_creds(user["user_id"])
    if not creds:
        raise HTTPException(400, "Google Calendar not connected")
    from googleapiclient.discovery import build
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    try:
        return service.events().update(calendarId=data.calendar_id or "primary", eventId=event_id, body=_build_event_body(data)).execute()
    except Exception as e:
        raise HTTPException(500, f"Could not update event: {e}")


@api.delete("/calendar/events/{event_id}")
async def delete_calendar_event(event_id: str, calendar_id: str = "primary", user: dict = Depends(get_current_user)):
    creds = await _get_google_creds(user["user_id"])
    if not creds:
        raise HTTPException(400, "Google Calendar not connected")
    from googleapiclient.discovery import build
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    try:
        service.events().delete(calendarId=calendar_id, eventId=event_id).execute()
        return {"ok": True}
    except Exception as e:
        raise HTTPException(500, f"Could not delete event: {e}")


# ---------- Notifications (computed, subtle) ----------
@api.get("/notifications")
async def get_notifications(user: dict = Depends(get_current_user)):
    """
    Compute notifications on the fly from existing data.
    Categories: bills due in <=3 days, budget exceeded (>100% of category for current month),
    large recent transactions (above user threshold).
    """
    uid = user["user_id"]
    prefs = await db.preferences.find_one({"user_id": uid}, {"_id": 0}) or {}
    threshold = float(prefs.get("large_txn_threshold", 250.0))
    dismissed = set(prefs.get("dismissed_notifications", []) or [])

    today = datetime.now(timezone.utc)
    today_day = today.day
    cur_month = today.strftime("%Y-%m")
    items: list = []

    # --- 1. Bills due within 3 days ---
    bills = await db.recurring.find({"user_id": uid, "active": True}, {"_id": 0}).to_list(1000)
    for b in bills:
        dd = b.get("due_day", 1)
        due_year, due_month = today.year, today.month
        if dd < today_day:
            due_month += 1
            if due_month > 12:
                due_month = 1
                due_year += 1
        try:
            due_date = date(due_year, due_month, min(dd, 28))
        except Exception:
            continue
        days = (due_date - today.date()).days
        if 0 <= days <= 3:
            nid = f"bill:{b['id']}:{due_date.isoformat()}"
            if nid in dismissed:
                continue
            items.append({
                "id": nid,
                "kind": "bill_due",
                "severity": "info" if days > 1 else "warn",
                "title": f"{b.get('name','Bill')} due {'today' if days == 0 else 'tomorrow' if days == 1 else f'in {days} days'}",
                "body": f"€{b.get('amount', 0):.2f} • {b.get('category','Bills')}",
                "amount": b.get("amount", 0),
                "created_at": now_iso(),
                "link": "/planning",
            })

    # --- 2. Budget exceeded (current month) ---
    budgets = await db.budgets.find({"user_id": uid, "month": cur_month}, {"_id": 0}).to_list(1000)
    if budgets:
        txs = await db.transactions.find(
            {"user_id": uid, "date": {"$regex": f"^{cur_month}"}, "amount": {"$lt": 0}}, {"_id": 0}
        ).to_list(10000)
        spent_by_cat: dict = {}
        for t in txs:
            spent_by_cat[t.get("category", "Other")] = spent_by_cat.get(t.get("category", "Other"), 0) + (-t["amount"])
        for b in budgets:
            cat = b.get("category")
            bgt = float(b.get("amount", 0))
            spent = float(spent_by_cat.get(cat, 0))
            if bgt > 0 and spent > bgt:
                nid = f"budget:{cur_month}:{cat}"
                if nid in dismissed:
                    continue
                pct = int((spent / bgt) * 100)
                items.append({
                    "id": nid,
                    "kind": "budget_exceeded",
                    "severity": "warn",
                    "title": f"{cat} budget exceeded ({pct}%)",
                    "body": f"Spent €{spent:.2f} of €{bgt:.2f}",
                    "amount": spent,
                    "created_at": now_iso(),
                    "link": "/planning",
                })

    # --- 3. Large recent transactions (last 14 days) ---
    cutoff = (today - timedelta(days=14)).date().isoformat()
    big_txs = await db.transactions.find(
        {"user_id": uid, "date": {"$gte": cutoff}, "amount": {"$lt": -threshold}},
        {"_id": 0},
    ).sort("date", -1).to_list(50)
    for t in big_txs:
        nid = f"largetxn:{t['id']}"
        if nid in dismissed:
            continue
        items.append({
            "id": nid,
            "kind": "large_txn",
            "severity": "info",
            "title": f"Large transaction · €{-t['amount']:.2f}",
            "body": f"{t.get('description','—')} • {t.get('category','Other')} • {t.get('date','')[:10]}",
            "amount": -t["amount"],
            "created_at": now_iso(),
            "link": "/money",
        })

    # newest-first by created_at not meaningful here; keep bills > budgets > txns ordering with sub-sort
    return items


class DismissIn(BaseModel):
    ids: List[str]


@api.post("/notifications/dismiss")
async def dismiss_notifications(data: DismissIn, user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    pref = await db.preferences.find_one({"user_id": uid}) or {}
    dismissed = set(pref.get("dismissed_notifications", []) or [])
    dismissed.update(data.ids)
    # keep list bounded
    dismissed_list = list(dismissed)[-500:]
    await db.preferences.update_one(
        {"user_id": uid},
        {"$set": {"dismissed_notifications": dismissed_list}, "$setOnInsert": {"user_id": uid}},
        upsert=True,
    )
    return {"ok": True, "count": len(dismissed_list)}


# ---------- Reports (CSV + PDF) ----------
def _report_data(uid: str, txs: list, accounts: list, budgets: list) -> dict:
    total_in = sum(t["amount"] for t in txs if t["amount"] > 0)
    total_out = sum(-t["amount"] for t in txs if t["amount"] < 0)
    net = total_in - total_out
    by_cat: dict = {}
    for t in txs:
        if t["amount"] < 0:
            by_cat[t.get("category", "Other")] = by_cat.get(t.get("category", "Other"), 0) + (-t["amount"])
    by_cat_sorted = sorted(by_cat.items(), key=lambda x: x[1], reverse=True)
    # by month
    by_month: dict = {}
    for t in txs:
        m = (t.get("date") or "")[:7]
        if not m:
            continue
        d = by_month.setdefault(m, {"income": 0.0, "spent": 0.0})
        if t["amount"] >= 0:
            d["income"] += t["amount"]
        else:
            d["spent"] += -t["amount"]
    largest = sorted(txs, key=lambda x: abs(x["amount"]), reverse=True)[:10]
    return {
        "income": total_in,
        "spent": total_out,
        "net": net,
        "savings_rate": (net / total_in) if total_in > 0 else 0,
        "by_category": [{"category": k, "amount": v} for k, v in by_cat_sorted],
        "by_month": [{"month": k, **v} for k, v in sorted(by_month.items())],
        "largest": largest,
        "tx_count": len(txs),
    }


async def _fetch_report(uid: str, date_from: str, date_to: str):
    txs = await db.transactions.find(
        {"user_id": uid, "date": {"$gte": date_from, "$lte": date_to}}, {"_id": 0}
    ).to_list(20000)
    accounts = await db.accounts.find({"user_id": uid}, {"_id": 0}).to_list(1000)
    budgets = await db.budgets.find({"user_id": uid}, {"_id": 0}).to_list(2000)
    return _report_data(uid, txs, accounts, budgets), txs


@api.get("/reports/summary")
async def report_summary(date_from: str, date_to: str, user: dict = Depends(get_current_user)):
    data, _ = await _fetch_report(user["user_id"], date_from, date_to)
    return {"date_from": date_from, "date_to": date_to, **data}


@api.get("/reports/csv")
async def report_csv(date_from: str, date_to: str, user: dict = Depends(get_current_user)):
    """Stream all transactions in range as a CSV."""
    _, txs = await _fetch_report(user["user_id"], date_from, date_to)
    txs.sort(key=lambda x: x.get("date", ""))
    buf = _io.StringIO()
    w = _csv.writer(buf)
    w.writerow(["Date", "Description", "Category", "Amount (EUR)", "Account ID"])
    for t in txs:
        w.writerow([
            (t.get("date") or "")[:10],
            t.get("description", ""),
            t.get("category", ""),
            f"{t.get('amount', 0):.2f}",
            t.get("account_id", ""),
        ])
    from fastapi.responses import Response as FastResponse
    fname = f"atlas-transactions-{date_from}_to_{date_to}.csv"
    return FastResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@api.get("/reports/pdf")
async def report_pdf(date_from: str, date_to: str, user: dict = Depends(get_current_user)):
    """Render a single-page PDF report."""
    data, _ = await _fetch_report(user["user_id"], date_from, date_to)
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

    buf = _io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=18 * mm, bottomMargin=18 * mm,
                            title=f"Atlas Finance Report {date_from} → {date_to}")
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("title", parent=styles["Title"], fontName="Helvetica-Bold",
                                  fontSize=22, leading=26, textColor=colors.HexColor("#0a0a0a"))
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontName="Helvetica-Bold",
                        fontSize=11, leading=14, textColor=colors.HexColor("#555"),
                        spaceBefore=14, spaceAfter=4, letterSpacing=1.5)
    body = ParagraphStyle("body", parent=styles["BodyText"], fontName="Helvetica", fontSize=10, leading=14)
    muted = ParagraphStyle("muted", parent=body, textColor=colors.HexColor("#888"), fontSize=9)

    story = []
    story.append(Paragraph("Atlas Finance Report", title_style))
    story.append(Paragraph(f"{date_from} → {date_to} • {user.get('name') or user.get('email','')}", muted))
    story.append(Spacer(1, 14))

    # KPI cards as a table
    kpi = [
        ["INCOME", "SPENT", "NET", "SAVINGS RATE"],
        [f"€{data['income']:,.2f}", f"€{data['spent']:,.2f}", f"€{data['net']:,.2f}",
         f"{data['savings_rate'] * 100:.1f}%"],
    ]
    t = Table(kpi, colWidths=[42 * mm] * 4)
    t.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#888")),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 1), (-1, 1), 16),
        ("LINEABOVE", (0, 1), (-1, 1), 0.5, colors.HexColor("#e5e5e5")),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(t)

    # By category
    if data["by_category"]:
        story.append(Paragraph("SPENDING BY CATEGORY", h2))
        rows = [["Category", "Amount", "% of total"]]
        total = data["spent"] or 1
        for c in data["by_category"][:15]:
            rows.append([c["category"], f"€{c['amount']:,.2f}", f"{(c['amount']/total)*100:.1f}%"])
        tab = Table(rows, colWidths=[80 * mm, 40 * mm, 40 * mm])
        tab.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#888")),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#fafafa")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fbfbfb")]),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ]))
        story.append(tab)

    # Monthly breakdown
    if len(data["by_month"]) > 1:
        story.append(Paragraph("MONTH-BY-MONTH", h2))
        rows = [["Month", "Income", "Spent", "Net"]]
        for m in data["by_month"]:
            rows.append([m["month"], f"€{m['income']:,.2f}", f"€{m['spent']:,.2f}",
                         f"€{m['income'] - m['spent']:,.2f}"])
        tab = Table(rows, colWidths=[40 * mm, 40 * mm, 40 * mm, 40 * mm])
        tab.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#888")),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#fafafa")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fbfbfb")]),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(tab)

    # Largest transactions
    if data["largest"]:
        story.append(Paragraph("LARGEST TRANSACTIONS", h2))
        rows = [["Date", "Description", "Category", "Amount"]]
        for tx in data["largest"][:10]:
            rows.append([
                (tx.get("date") or "")[:10],
                (tx.get("description") or "")[:48],
                tx.get("category", "—"),
                f"€{tx.get('amount', 0):,.2f}",
            ])
        tab = Table(rows, colWidths=[25 * mm, 75 * mm, 35 * mm, 30 * mm])
        tab.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#888")),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#fafafa")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fbfbfb")]),
            ("ALIGN", (3, 0), (3, -1), "RIGHT"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(tab)

    story.append(Spacer(1, 18))
    story.append(Paragraph(f"Generated by Atlas Finance • {now_iso()[:10]}", muted))

    doc.build(story)
    pdf = buf.getvalue()
    from fastapi.responses import Response as FastResponse
    fname = f"atlas-report-{date_from}_to_{date_to}.pdf"
    return FastResponse(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# ---------- Health ----------
@api.get("/")
async def health():
    return {"app": "Atlas Finance", "status": "ok"}


# ---------- Startup ----------
@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.accounts.create_index("user_id")
    await db.transactions.create_index([("user_id", 1), ("date", -1)])
    await db.budgets.create_index([("user_id", 1), ("month", 1), ("category", 1)], unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    init_storage()
    log.info("Atlas Finance backend started")


app.include_router(api)

# CORS
origins = os.environ.get("CORS_ORIGINS", "").split(",")
origins = [o.strip() for o in origins if o.strip()]
if FRONTEND_URL and FRONTEND_URL not in origins:
    origins.append(FRONTEND_URL)
if not origins:
    origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    client.close()
