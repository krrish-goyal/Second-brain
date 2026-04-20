from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException, Query
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import json
import tempfile
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone

from emergentintegrations.llm.openai import OpenAISpeechToText
from emergentintegrations.llm.chat import LlmChat, UserMessage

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

app = FastAPI()
api_router = APIRouter(prefix="/api")

# ─── Models ───

class RecordingOut(BaseModel):
    id: str
    category: str
    title: str
    transcript: str
    extracted_action: Optional[str] = None
    duration_seconds: float = 0
    created_at: str

class CategoryStats(BaseModel):
    category: str
    count: int

# ─── LLM System Prompt ───

CATEGORIZER_SYSTEM_PROMPT = """You are a backend routing engine. Output ONLY a valid JSON object. No markdown, no explanations.
Categorize the following transcript into EXACTLY ONE of these categories, prioritized in this order:
1. "Hopper" (Triggers: prebiotic soda, flavors, packaging, carbonation, marketing, distribution, hopper, ingredients, gut health, probiotics, retail, shelf life, recipe, formulation, brand, launch)
2. "Vinayak Screens" (Triggers: printing, clients, workshops, production, vinayak, nickel, cobalt, copper, scrap, mesh, screen printing, plating, filtration, metal, alloy, orders, shipment, factory)
3. "To-Dos" (Triggers: action items, tasks, "I need to", buy, send, fix, call, schedule, complete, finish, submit, prepare)
4. "Reminders" (Triggers: specific times, dates, remind, remember, tomorrow, next week, deadline, appointment, meeting, alarm, due date, follow up)
5. "Ideas / Brainstorm" (Default for general thoughts)

Output Schema:
{
  "category": "String",
  "title": "String (3-5 words)",
  "extracted_action": "String (or null)",
  "transcript": "String (the original text)"
}"""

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
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=CATEGORIZER_SYSTEM_PROMPT
    )
    chat.with_model("openai", "gpt-4o-mini")

    user_message = UserMessage(text=transcript)
    response = await chat.send_message(user_message)

    # Parse JSON from response
    try:
        # Try to extract JSON from the response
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
            "transcript": transcript
        }

    return result

# ─── Category Triggers Config ───

CATEGORY_TRIGGERS = {
    "Hopper": [
        "prebiotic soda", "flavors", "packaging", "carbonation", "marketing",
        "distribution", "hopper", "ingredients", "gut health", "probiotics",
        "retail", "shelf life", "recipe", "formulation", "brand", "launch"
    ],
    "Vinayak Screens": [
        "printing", "clients", "workshops", "production", "vinayak", "nickel",
        "cobalt", "copper", "scrap", "mesh", "screen printing", "plating",
        "filtration", "metal", "alloy", "orders", "shipment", "factory"
    ],
    "To-Dos": [
        "action items", "tasks", "I need to", "buy", "send", "fix", "call",
        "schedule", "complete", "finish", "submit", "prepare"
    ],
    "Reminders": [
        "specific times", "dates", "remind", "remember", "tomorrow",
        "next week", "deadline", "appointment", "meeting", "alarm",
        "due date", "follow up"
    ],
    "Ideas / Brainstorm": [
        "general thoughts", "what if", "brainstorm", "concept", "idea",
        "experiment", "explore", "pitch", "strategy", "vision"
    ],
}

# ─── Routes ───

@api_router.get("/")
async def root():
    return {"message": "Second Brain API"}

@api_router.post("/recordings/upload", response_model=RecordingOut)
async def upload_recording(
    audio: UploadFile = File(...),
    duration_seconds: float = 0
):
    logger.info(f"Received audio upload: {audio.filename}, size={audio.size}, content_type={audio.content_type}")

    # Save uploaded audio to temp file
    suffix = ".m4a"
    if audio.filename:
        suffix = Path(audio.filename).suffix or ".m4a"

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await audio.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        # Step A: Transcribe with Whisper
        logger.info("Transcribing audio with Whisper...")
        transcript = await transcribe_audio(tmp_path)
        logger.info(f"Transcript: {transcript[:100]}...")

        # Step B: Categorize with LLM
        logger.info("Categorizing with GPT-4o-mini...")
        categorized = await categorize_transcript(transcript)
        logger.info(f"Categorized as: {categorized.get('category')}")

        # Build recording document
        recording_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()

        doc = {
            "id": recording_id,
            "category": categorized.get("category", "Ideas / Brainstorm"),
            "title": categorized.get("title", "Untitled"),
            "transcript": categorized.get("transcript", transcript),
            "extracted_action": categorized.get("extracted_action"),
            "duration_seconds": duration_seconds,
            "created_at": now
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
    return CATEGORY_TRIGGERS

# ─── App setup ───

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
