from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException, Query, Request
from fastapi.responses import RedirectResponse, HTMLResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import json
import tempfile
import uuid
import requests as http_requests
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from dateutil import parser as dateutil_parser

from emergentintegrations.llm.openai import OpenAISpeechToText
from emergentintegrations.llm.chat import LlmChat, UserMessage

from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from google.auth.transport.requests import Request as GoogleRequest

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Configure logging early
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ['EMERGENT_LLM_KEY']
GOOGLE_CLIENT_ID = os.environ['GOOGLE_CLIENT_ID']
GOOGLE_CLIENT_SECRET = os.environ['GOOGLE_CLIENT_SECRET']

app = FastAPI()
api_router = APIRouter(prefix="/api")

CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar"]

# ─── Models ───

class LinkItem(BaseModel):
    label: str
    url: str

class RecordingOut(BaseModel):
    id: str
    category: str
    title: str
    transcript: str
    extracted_action: Optional[str] = None
    reminder_datetime: Optional[str] = None
    calendar_event_id: Optional[str] = None
    links: List[LinkItem] = []
    duration_seconds: float = 0
    created_at: str

class RecordingUpdate(BaseModel):
    title: Optional[str] = None
    transcript: Optional[str] = None
    extracted_action: Optional[str] = None
    links: Optional[List[LinkItem]] = None
    category: Optional[str] = None

class CategoryStats(BaseModel):
    category: str
    count: int

class CategoryItem(BaseModel):
    name: str
    color: str
    triggers: List[str]
    order: int = 0

class CategoryCreate(BaseModel):
    name: str
    color: str = "#888888"
    triggers: List[str] = []

class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None
    triggers: Optional[List[str]] = None
    order: Optional[int] = None

# ─── LLM System Prompt ───

# ─── Default Categories (seeded to DB on startup) ───

DEFAULT_CATEGORIES = [
    {"name": "Hopper", "color": "#8E8E93", "order": 0, "triggers": [
        "prebiotic soda", "flavors", "packaging", "carbonation", "marketing",
        "distribution", "hopper", "ingredients", "gut health", "probiotics",
        "retail", "shelf life", "recipe", "formulation", "brand", "launch"
    ]},
    {"name": "Vinayak Screens", "color": "#5E5CE6", "order": 1, "triggers": [
        "printing", "clients", "workshops", "production", "vinayak", "nickel",
        "cobalt", "copper", "scrap", "mesh", "screen printing", "plating",
        "filtration", "metal", "alloy", "orders", "shipment", "factory"
    ]},
    {"name": "To-Dos", "color": "#30D158", "order": 2, "triggers": [
        "action items", "tasks", "I need to", "buy", "send", "fix", "call",
        "schedule", "complete", "finish", "submit", "prepare"
    ]},
    {"name": "Reminders", "color": "#FF9F0A", "order": 3, "triggers": [
        "specific times", "dates", "remind", "remember", "tomorrow",
        "next week", "deadline", "appointment", "meeting", "alarm",
        "due date", "follow up"
    ]},
    {"name": "Ideas / Brainstorm", "color": "#64D2FF", "order": 4, "triggers": [
        "general thoughts", "what if", "brainstorm", "concept", "idea",
        "experiment", "explore", "pitch", "strategy", "vision"
    ]},
]

# ─── Helper: Get categories from DB ───

async def get_categories_from_db() -> list:
    cats = await db.categories.find({}, {"_id": 0}).sort("order", 1).to_list(50)
    return cats

async def build_system_prompt() -> str:
    cats = await get_categories_from_db()
    cat_lines = []
    for i, cat in enumerate(cats, 1):
        triggers_str = ", ".join(cat["triggers"][:20])
        cat_lines.append(f'{i}. "{cat["name"]}" (Triggers: {triggers_str})')

    cats_text = "\n".join(cat_lines)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    return f"""You are a backend routing engine. Output ONLY a valid JSON object. No markdown, no explanations.
Categorize the following transcript into EXACTLY ONE of these categories, prioritized in this order:
{cats_text}

The LAST category in the list is the default fallback for general thoughts.

IMPORTANT: If the category is "Reminders", you MUST also extract the date and time from the transcript.
- Use ISO 8601 format: "2026-04-21T14:00:00+05:30"
- ALWAYS use Indian Standard Time (IST, UTC+05:30) since the user is in India.
- If only a day is mentioned (e.g., "Friday"), use the NEXT occurrence of that day from today's date.
- If only a time is mentioned, use today's date with that time.
- If no specific time, default to 09:00 IST.
- Today's date is: {today}

Output Schema:
{{
  "category": "String",
  "title": "String (3-5 words)",
  "extracted_action": "String (or null)",
  "reminder_datetime": "String ISO 8601 (or null, ONLY for Reminders category)",
  "transcript": "String (the original text)"
}}"""

# ─── Helper: Transcribe audio ───

async def transcribe_audio(file_path: str) -> str:
    stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
    with open(file_path, "rb") as audio_file:
        response = await stt.transcribe(
            file=audio_file,
            model="whisper-1",
            response_format="json",
            language="en"
        )
    return response.text

# ─── Helper: Categorize transcript ───

async def categorize_transcript(transcript: str) -> dict:
    session_id = str(uuid.uuid4())
    system_prompt = await build_system_prompt()
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system_prompt
    )
    chat.with_model("openai", "gpt-4o-mini")

    user_message = UserMessage(text=transcript)
    response = await chat.send_message(user_message)

    try:
        response_text = response.strip()
        if response_text.startswith("```"):
            lines = response_text.split("\n")
            response_text = "\n".join(lines[1:-1])
        result = json.loads(response_text)
    except json.JSONDecodeError:
        result = {
            "category": "Ideas / Brainstorm",
            "title": "Untitled Thought",
            "extracted_action": None,
            "reminder_datetime": None,
            "transcript": transcript
        }

    return result

# ─── Google Calendar Helpers ───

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

async def get_calendar_creds():
    """Get stored Google Calendar credentials."""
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
            logger.error(f"Failed to refresh token: {e}")
            return None

    return creds

async def create_calendar_event(title: str, description: str, reminder_dt: str) -> Optional[str]:
    """Create a Google Calendar event. Returns event ID or None."""
    creds = await get_calendar_creds()
    if not creds:
        logger.warning("No calendar credentials, skipping event creation")
        return None

    try:
        service = build("calendar", "v3", credentials=creds)

        # Parse the reminder datetime
        try:
            start_dt = dateutil_parser.parse(reminder_dt)
        except Exception:
            start_dt = datetime.now(timezone.utc) + timedelta(hours=1)

        if start_dt.tzinfo is None:
            start_dt = start_dt.replace(tzinfo=timezone.utc)

        end_dt = start_dt + timedelta(minutes=30)

        event = {
            "summary": title,
            "description": description,
            "start": {"dateTime": start_dt.isoformat(), "timeZone": "Asia/Kolkata"},
            "end": {"dateTime": end_dt.isoformat(), "timeZone": "Asia/Kolkata"},
            "reminders": {
                "useDefault": False,
                "overrides": [
                    {"method": "popup", "minutes": 10},
                ],
            },
        }

        result = service.events().insert(calendarId="primary", body=event).execute()
        logger.info(f"Calendar event created: {result.get('id')}")
        return result.get("id")
    except Exception as e:
        logger.error(f"Failed to create calendar event: {e}")
        return None

# ─── Routes ───

@api_router.get("/")
async def root():
    return {"message": "Second Brain API"}

# ─── Google Calendar OAuth Routes ───

@api_router.get("/oauth/calendar/login")
async def calendar_login(request: Request):
    # Build redirect URI dynamically
    base_url = str(request.base_url).rstrip("/")
    # In production behind proxy, use the forwarded host
    forwarded_host = request.headers.get("x-forwarded-host")
    if forwarded_host:
        scheme = request.headers.get("x-forwarded-proto", "https")
        base_url = f"{scheme}://{forwarded_host}"

    redirect_uri = f"{base_url}/api/oauth/calendar/callback"
    logger.info(f"Calendar OAuth redirect_uri: {redirect_uri}")

    flow = get_google_flow(redirect_uri)
    auth_url, state = flow.authorization_url(
        access_type="offline",
        prompt="consent",
    )

    # Store state, redirect_uri, and code_verifier for callback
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
async def calendar_callback(request: Request, code: str = None, error: str = None):
    if error:
        logger.error(f"OAuth error: {error}")
        return RedirectResponse("/?calendar_error=true")

    if not code:
        raise HTTPException(status_code=400, detail="No authorization code")

    # Get stored redirect_uri and code_verifier
    state_doc = await db.oauth_state.find_one({"type": "calendar"}, {"_id": 0})
    redirect_uri = state_doc["redirect_uri"] if state_doc else ""
    code_verifier = state_doc.get("code_verifier") if state_doc else None

    # Exchange code for tokens (include code_verifier for PKCE)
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
        "https://oauth2.googleapis.com/token",
        data=token_data,
    ).json()

    if "error" in token_resp:
        logger.error(f"Token exchange error: {token_resp}")
        return HTMLResponse(content="""
        <html><body style="background:#050505;color:#FF453A;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;">
        <h2>Connection Failed</h2>
        <p>Please go back to the app and try again.</p>
        </body></html>
        """, status_code=200)

    # Get user email
    user_info = http_requests.get(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        headers={"Authorization": f'Bearer {token_resp["access_token"]}'},
    ).json()

    # Store tokens
    await db.google_tokens.update_one(
        {"type": "calendar"},
        {
            "$set": {
                "access_token": token_resp.get("access_token"),
                "refresh_token": token_resp.get("refresh_token"),
                "email": user_info.get("email"),
                "name": user_info.get("name"),
                "connected_at": datetime.now(timezone.utc).isoformat(),
            }
        },
        upsert=True,
    )

    logger.info(f"Calendar connected for: {user_info.get('email')}")

    # Return success page for mobile (can't redirect back to Expo app easily)
    email = user_info.get('email', '')
    return HTMLResponse(content=f"""
    <html><body style="background:#050505;color:#EDEDED;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;text-align:center;padding:24px;">
    <div style="background:#1A2E1A;border-radius:50%;width:80px;height:80px;display:flex;align-items:center;justify-content:center;font-size:36px;margin-bottom:24px;">✓</div>
    <h2 style="color:#30D158;margin:0;">Calendar Connected!</h2>
    <p style="color:#888;margin-top:12px;">Linked to <strong style="color:#EDEDED;">{email}</strong></p>
    <p style="color:#888;margin-top:24px;">You can close this page and return to the app.<br>New reminders will automatically appear in your Google Calendar.</p>
    </body></html>
    """, status_code=200)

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

# ─── Recording Routes ───

@api_router.post("/recordings/upload", response_model=RecordingOut)
async def upload_recording(
    audio: UploadFile = File(...),
    duration_seconds: float = 0
):
    logger.info(f"Received audio upload: {audio.filename}, size={audio.size}, content_type={audio.content_type}")

    suffix = ".m4a"
    if audio.filename:
        suffix = Path(audio.filename).suffix or ".m4a"

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await audio.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        logger.info("Transcribing audio with Whisper...")
        transcript = await transcribe_audio(tmp_path)
        logger.info(f"Transcript: {transcript[:100]}...")

        logger.info("Categorizing with GPT-4o-mini...")
        categorized = await categorize_transcript(transcript)
        logger.info(f"Categorized as: {categorized.get('category')}")

        recording_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()

        calendar_event_id = None
        reminder_dt = categorized.get("reminder_datetime")

        # Auto-create calendar event for Reminders
        if categorized.get("category") == "Reminders" and reminder_dt:
            calendar_event_id = await create_calendar_event(
                title=categorized.get("title", "Reminder"),
                description=categorized.get("transcript", transcript),
                reminder_dt=reminder_dt,
            )

        doc = {
            "id": recording_id,
            "category": categorized.get("category", "Ideas / Brainstorm"),
            "title": categorized.get("title", "Untitled"),
            "transcript": categorized.get("transcript", transcript),
            "extracted_action": categorized.get("extracted_action"),
            "reminder_datetime": reminder_dt,
            "calendar_event_id": calendar_event_id,
            "duration_seconds": duration_seconds,
            "created_at": now,
        }

        await db.recordings.insert_one(doc)
        doc.pop("_id", None)

        return RecordingOut(**doc)

    finally:
        os.unlink(tmp_path)

@api_router.get("/recordings", response_model=List[RecordingOut])
async def get_recordings(category: Optional[str] = Query(None)):
    query = {}
    if category:
        query["category"] = category

    recordings = await db.recordings.find(query, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [RecordingOut(**r) for r in recordings]

@api_router.get("/recordings/{recording_id}", response_model=RecordingOut)
async def get_recording(recording_id: str):
    doc = await db.recordings.find_one({"id": recording_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Recording not found")
    return RecordingOut(**doc)

@api_router.delete("/recordings/{recording_id}")
async def delete_recording(recording_id: str):
    result = await db.recordings.delete_one({"id": recording_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Recording not found")
    return {"message": "Recording deleted"}

@api_router.put("/recordings/{recording_id}", response_model=RecordingOut)
async def update_recording(recording_id: str, update: RecordingUpdate):
    doc = await db.recordings.find_one({"id": recording_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Recording not found")

    update_fields = {}
    if update.title is not None:
        update_fields["title"] = update.title
    if update.transcript is not None:
        update_fields["transcript"] = update.transcript
    if update.extracted_action is not None:
        update_fields["extracted_action"] = update.extracted_action
    if update.links is not None:
        update_fields["links"] = [link.model_dump() for link in update.links]
    if update.category is not None:
        update_fields["category"] = update.category

    if update_fields:
        await db.recordings.update_one({"id": recording_id}, {"$set": update_fields})

    updated = await db.recordings.find_one({"id": recording_id}, {"_id": 0})
    return RecordingOut(**updated)

@api_router.get("/categories/stats", response_model=List[CategoryStats])
async def get_category_stats():
    pipeline = [
        {"$group": {"_id": "$category", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}}
    ]
    results = await db.recordings.aggregate(pipeline).to_list(20)
    return [CategoryStats(category=r["_id"], count=r["count"]) for r in results]

@api_router.get("/categories/triggers")
async def get_category_triggers():
    cats = await get_categories_from_db()
    return cats

@api_router.post("/categories", response_model=CategoryItem)
async def create_category(cat: CategoryCreate):
    existing = await db.categories.find_one({"name": cat.name})
    if existing:
        raise HTTPException(status_code=400, detail="Category already exists")
    max_order = await db.categories.count_documents({})
    doc = {"name": cat.name, "color": cat.color, "triggers": cat.triggers, "order": max_order}
    await db.categories.insert_one(doc)
    doc.pop("_id", None)
    return CategoryItem(**doc)

@api_router.put("/categories/{cat_name}", response_model=CategoryItem)
async def update_category(cat_name: str, update: CategoryUpdate):
    existing = await db.categories.find_one({"name": cat_name})
    if not existing:
        raise HTTPException(status_code=404, detail="Category not found")
    update_fields = {}
    if update.name is not None:
        # Also update recordings that reference old name
        if update.name != cat_name:
            await db.recordings.update_many({"category": cat_name}, {"$set": {"category": update.name}})
        update_fields["name"] = update.name
    if update.color is not None:
        update_fields["color"] = update.color
    if update.triggers is not None:
        update_fields["triggers"] = update.triggers
    if update.order is not None:
        update_fields["order"] = update.order
    if update_fields:
        await db.categories.update_one({"name": cat_name}, {"$set": update_fields})
    updated = await db.categories.find_one({"name": update.name or cat_name}, {"_id": 0})
    return CategoryItem(**updated)

@api_router.delete("/categories/{cat_name}")
async def delete_category(cat_name: str):
    result = await db.categories.delete_one({"name": cat_name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Category not found")
    return {"message": "Category deleted"}

# ─── App setup ───

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def seed_categories():
    count = await db.categories.count_documents({})
    if count == 0:
        logger.info("Seeding default categories...")
        await db.categories.insert_many(DEFAULT_CATEGORIES)
        logger.info(f"Seeded {len(DEFAULT_CATEGORIES)} categories")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
