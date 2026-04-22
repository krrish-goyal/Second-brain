"""
Second Brain — Slim backend.

The main app runs 100% offline on-device (SQLite + local categorizer + on-device LLM).
This backend exists only to proxy Google OAuth (which requires a secure
server-side client_secret) and to create/delete calendar events on demand.

Endpoints:
    GET    /api/                               — healthcheck
    GET    /api/oauth/calendar/login           — start OAuth flow, returns auth URL
    GET    /api/oauth/calendar/callback        — OAuth callback (browser-facing)
    GET    /api/oauth/calendar/status          — is calendar linked?
    DELETE /api/oauth/calendar/disconnect      — forget stored tokens
    POST   /api/calendar/events                — create a calendar event, returns id
    DELETE /api/calendar/events/{event_id}     — delete an event
"""

from fastapi import FastAPI, APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import requests as http_requests
from pathlib import Path
from typing import Optional
from datetime import datetime, timezone, timedelta
from dateutil import parser as dateutil_parser
from dotenv import load_dotenv

from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from google.auth.transport.requests import Request as GoogleRequest

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
GOOGLE_CLIENT_ID = os.environ["GOOGLE_CLIENT_ID"]
GOOGLE_CLIENT_SECRET = os.environ["GOOGLE_CLIENT_SECRET"]

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Second Brain OAuth Proxy")
api_router = APIRouter(prefix="/api")

CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar"]


# ── Models ──────────────────────────────────────────────────────────────
class CalendarEventIn(BaseModel):
    title: str
    description: str = ""
    reminder_datetime: str  # ISO-8601 with or without tz
    duration_minutes: int = 30


# ── Google OAuth helpers ────────────────────────────────────────────────
def get_google_flow(redirect_uri: str) -> Flow:
    return Flow.from_client_config(
        {
            "web": {
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
            }
        },
        scopes=CALENDAR_SCOPES,
        redirect_uri=redirect_uri,
    )


async def get_calendar_creds() -> Optional[Credentials]:
    token_doc = await db.google_tokens.find_one({"type": "calendar"}, {"_id": 0})
    if not token_doc:
        return None

    creds = Credentials(
        token=token_doc.get("access_token"),
        refresh_token=token_doc.get("refresh_token"),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
    )

    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(GoogleRequest())
            await db.google_tokens.update_one(
                {"type": "calendar"},
                {"$set": {"access_token": creds.token}},
            )
        except Exception as e:
            logger.error("Token refresh failed: %s", e)
            return None
    return creds


# ── Routes ──────────────────────────────────────────────────────────────
@api_router.get("/")
async def root():
    return {"message": "Second Brain OAuth proxy", "status": "ok"}


@api_router.get("/oauth/calendar/login")
async def calendar_login(request: Request):
    base_url = str(request.base_url).rstrip("/")
    forwarded_host = request.headers.get("x-forwarded-host")
    if forwarded_host:
        scheme = request.headers.get("x-forwarded-proto", "https")
        base_url = f"{scheme}://{forwarded_host}"
    redirect_uri = f"{base_url}/api/oauth/calendar/callback"

    flow = get_google_flow(redirect_uri)
    auth_url, state = flow.authorization_url(access_type="offline", prompt="consent")

    await db.oauth_state.update_one(
        {"type": "calendar"},
        {"$set": {
            "state": state,
            "redirect_uri": redirect_uri,
            "code_verifier": flow.code_verifier,
        }},
        upsert=True,
    )
    return {"authorization_url": auth_url}


@api_router.get("/oauth/calendar/callback")
async def calendar_callback(code: Optional[str] = None, error: Optional[str] = None):
    if error:
        logger.error("OAuth error: %s", error)
        return RedirectResponse("/?calendar_error=true")
    if not code:
        raise HTTPException(status_code=400, detail="No authorization code")

    state_doc = await db.oauth_state.find_one({"type": "calendar"}, {"_id": 0})
    redirect_uri = state_doc["redirect_uri"] if state_doc else ""
    code_verifier = state_doc.get("code_verifier") if state_doc else None

    token_data = {
        "code": code,
        "client_id": GOOGLE_CLIENT_ID,
        "client_secret": GOOGLE_CLIENT_SECRET,
        "redirect_uri": redirect_uri,
        "grant_type": "authorization_code",
    }
    if code_verifier:
        token_data["code_verifier"] = code_verifier

    token_resp = http_requests.post(
        "https://oauth2.googleapis.com/token", data=token_data
    ).json()
    if "error" in token_resp:
        logger.error("Token exchange error: %s", token_resp)
        return HTMLResponse(
            content="""<html><body style="background:#050505;color:#FF453A;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;">
<h2>Connection Failed</h2><p>Please go back to the app and try again.</p></body></html>""",
            status_code=200,
        )

    user_info = http_requests.get(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        headers={"Authorization": f"Bearer {token_resp['access_token']}"},
    ).json()

    await db.google_tokens.update_one(
        {"type": "calendar"},
        {"$set": {
            "access_token": token_resp.get("access_token"),
            "refresh_token": token_resp.get("refresh_token"),
            "email": user_info.get("email"),
            "name": user_info.get("name"),
            "connected_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )

    email = user_info.get("email", "")
    return HTMLResponse(
        content=f"""<html><body style="background:#050505;color:#EDEDED;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;text-align:center;padding:24px;">
<div style="background:#1A2E1A;border-radius:50%;width:80px;height:80px;display:flex;align-items:center;justify-content:center;font-size:36px;margin-bottom:24px;">✓</div>
<h2 style="color:#30D158;margin:0;">Calendar Connected!</h2>
<p style="color:#888;margin-top:12px;">Linked to <strong style="color:#EDEDED;">{email}</strong></p>
<p style="color:#888;margin-top:24px;">You can close this page and return to the app.<br>New reminders will automatically appear in your Google Calendar.</p>
</body></html>""",
        status_code=200,
    )


@api_router.get("/oauth/calendar/status")
async def calendar_status():
    token_doc = await db.google_tokens.find_one({"type": "calendar"}, {"_id": 0})
    if token_doc and token_doc.get("access_token"):
        return {
            "connected": True,
            "email": token_doc.get("email"),
            "name": token_doc.get("name"),
            "connected_at": token_doc.get("connected_at"),
        }
    return {"connected": False}


@api_router.delete("/oauth/calendar/disconnect")
async def calendar_disconnect():
    await db.google_tokens.delete_one({"type": "calendar"})
    return {"message": "Calendar disconnected"}


# ── Calendar event routes (called by offline client) ────────────────────
@api_router.post("/calendar/events")
async def create_calendar_event(payload: CalendarEventIn):
    creds = await get_calendar_creds()
    if not creds:
        raise HTTPException(status_code=401, detail="Calendar not connected")

    try:
        start_dt = dateutil_parser.parse(payload.reminder_datetime)
    except Exception:
        start_dt = datetime.now(timezone.utc) + timedelta(hours=1)
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)
    end_dt = start_dt + timedelta(minutes=max(5, payload.duration_minutes))

    event_body = {
        "summary": payload.title,
        "description": payload.description,
        "start": {"dateTime": start_dt.isoformat(), "timeZone": "Asia/Kolkata"},
        "end": {"dateTime": end_dt.isoformat(), "timeZone": "Asia/Kolkata"},
        "reminders": {
            "useDefault": False,
            "overrides": [{"method": "popup", "minutes": 10}],
        },
    }

    try:
        service = build("calendar", "v3", credentials=creds)
        result = service.events().insert(calendarId="primary", body=event_body).execute()
        logger.info("Calendar event created: %s", result.get("id"))
        return {"event_id": result.get("id"), "html_link": result.get("htmlLink")}
    except Exception as e:
        logger.error("Failed to create calendar event: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


@api_router.delete("/calendar/events/{event_id}")
async def delete_calendar_event(event_id: str):
    creds = await get_calendar_creds()
    if not creds:
        raise HTTPException(status_code=401, detail="Calendar not connected")
    try:
        service = build("calendar", "v3", credentials=creds)
        service.events().delete(calendarId="primary", eventId=event_id).execute()
        return {"message": "Event deleted"}
    except Exception as e:
        logger.warning("Failed to delete calendar event %s: %s", event_id, e)
        # Treat "already gone" as success
        return {"message": "Event not found or already deleted"}


# ── App setup ───────────────────────────────────────────────────────────
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
