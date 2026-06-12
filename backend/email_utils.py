"""
Minimal Resend wrapper. Falls back to a no-op (with WARNING log) when
RESEND_API_KEY is missing — so local Docker installs work out of the box.
"""
from __future__ import annotations

import asyncio
import logging
import os
from typing import Optional

import resend

log = logging.getLogger(__name__)

_warned = False


def _ready() -> bool:
    global _warned
    key = (os.environ.get("RESEND_API_KEY") or "").strip()
    if not key:
        if not _warned:
            log.warning("RESEND_API_KEY not set — emails will be logged to stdout instead of sent.")
            _warned = True
        return False
    resend.api_key = key
    return True


def _from() -> str:
    return (os.environ.get("SENDER_EMAIL") or "Atlas Finance <onboarding@resend.dev>").strip()


async def _send(to: str, subject: str, html: str) -> bool:
    if not _ready():
        log.info("[EMAIL DRY-RUN] to=%s subject=%s\n--- html ---\n%s\n---", to, subject, html[:600])
        return False
    try:
        params = {"from": _from(), "to": [to], "subject": subject, "html": html}
        await asyncio.to_thread(resend.Emails.send, params)
        return True
    except Exception as e:
        log.error("Resend send failed (to=%s): %s", to, e)
        return False


def _wrap(title: str, body_html: str, cta_label: Optional[str] = None, cta_url: Optional[str] = None) -> str:
    """Bare-bones, email-safe HTML template — inline CSS, table-based layout."""
    cta_block = ""
    if cta_label and cta_url:
        cta_block = f"""
        <tr><td align="center" style="padding:24px 0 8px;">
          <a href="{cta_url}" style="display:inline-block;background:#0a0a0a;color:#ffffff;
             padding:14px 24px;border-radius:9999px;text-decoration:none;font-family:system-ui,Helvetica,Arial,sans-serif;
             font-size:14px;font-weight:600;">{cta_label}</a>
        </td></tr>"""

    return f"""<!doctype html>
<html><body style="margin:0;background:#f5f5f5;padding:32px 0;font-family:system-ui,Helvetica,Arial,sans-serif;color:#111;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center">
      <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;padding:36px;">
        <tr><td>
          <div style="font-weight:700;font-size:13px;letter-spacing:0.18em;text-transform:uppercase;color:#888;">Atlas Finance</div>
          <h1 style="font-size:24px;font-weight:700;margin:8px 0 16px;line-height:1.3;">{title}</h1>
          <div style="font-size:15px;line-height:1.55;color:#333;">{body_html}</div>
          {cta_block}
          <div style="margin-top:32px;padding-top:18px;border-top:1px solid #eee;font-size:12px;color:#888;line-height:1.5;">
            You're receiving this because someone signed in or requested a change for your Atlas Finance account.
            If you didn't expect this email, you can safely ignore it.
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""


async def send_password_reset(to: str, reset_url: str, expires_minutes: int = 30) -> bool:
    body = (
        f"<p>We received a request to reset the password on your Atlas Finance account.</p>"
        f"<p>This link expires in <strong>{expires_minutes} minutes</strong>. If you didn't request a reset, "
        f"ignore this email — your password stays the same.</p>"
    )
    html = _wrap("Reset your password", body, cta_label="Reset password", cta_url=reset_url)
    return await _send(to, "Reset your Atlas Finance password", html)


async def send_new_device_alert(
    to: str,
    *,
    device_label: str,
    ip: Optional[str],
    when_iso: str,
    sessions_url: str,
) -> bool:
    line_when = (when_iso or "")[:19].replace("T", " ") + " UTC"
    body = (
        f"<p>A new device just signed in to your Atlas Finance account:</p>"
        f"<table cellpadding='6' cellspacing='0' style='font-size:14px;background:#fafafa;border-radius:12px;width:100%;'>"
        f"  <tr><td style='color:#888;width:120px;'>Device</td><td><strong>{device_label}</strong></td></tr>"
        f"  <tr><td style='color:#888;'>IP address</td><td>{ip or '—'}</td></tr>"
        f"  <tr><td style='color:#888;'>When</td><td>{line_when}</td></tr>"
        f"</table>"
        f"<p style='margin-top:18px;'>If this was you, you can ignore this email.</p>"
        f"<p>If it wasn't you, open <strong>Settings → Devices</strong> and revoke this session, "
        f"then change your password.</p>"
    )
    html = _wrap("New sign-in detected", body, cta_label="Review active devices", cta_url=sessions_url)
    return await _send(to, "New sign-in to your Atlas Finance account", html)
