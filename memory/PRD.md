# Second Brain - Voice Recording App PRD

## Overview
A "second brain" voice-recording app designed for speed. Record a thought, and the app automatically transcribes it using OpenAI Whisper and categorizes it using GPT-4o-mini.

## Target Platform
- Android (Google Pixel 8)
- React Native / Expo (cross-platform capable)

## Core Features

### 1. Voice Recording
- Instant recording via FAB button
- Haptic feedback on start/stop
- Pulsing animation during recording
- Live timer display
- Auto-upload after stopping

### 2. AI Pipeline (Backend)
- **Step A - Transcription**: OpenAI Whisper (whisper-1) via Emergent LLM Key
- **Step B - Categorization**: GPT-4o-mini via Emergent LLM Key
- Returns structured JSON: category, title, extracted_action, transcript

### 3. Categories
| Category | Color | Triggers |
|---|---|---|
| Hopper | #8E8E93 | prebiotic soda, flavors, packaging, carbonation, marketing, distribution, hopper, ingredients, gut health, probiotics, retail, shelf life, recipe, formulation, brand, launch |
| Vinayak Screens | #5E5CE6 | printing, clients, workshops, production, vinayak, nickel, cobalt, copper, scrap, mesh, screen printing, plating, filtration, metal, alloy, orders, shipment, factory |
| To-Dos | #30D158 | action items, tasks, "I need to", buy, send, fix, call, schedule, complete, finish, submit, prepare |
| Reminders | #FF9F0A | specific times, dates, remind, remember, tomorrow, next week, deadline, appointment, meeting, alarm, due date, follow up |
| Ideas / Brainstorm | #64D2FF | general thoughts, what if, brainstorm, concept, idea, experiment, explore, pitch, strategy, vision |

### 4. Dashboard
- Categorized list of past recordings
- Horizontal scrollable category pills for filtering
- Recording cards with category label, title, transcript preview, action items
- Delete functionality
- Pull-to-refresh

### 5. Recording Detail View
- Full transcript display
- Category badge
- Action item highlight
- Delete option

## Tech Stack
- **Frontend**: Expo SDK 54, React Native, expo-router, expo-audio, react-native-reanimated, lucide-react-native
- **Backend**: FastAPI, Python, emergentintegrations library
- **Database**: MongoDB (motor async driver)
- **AI**: OpenAI Whisper (STT), GPT-4o-mini (categorization) via Emergent LLM Key

## API Endpoints
| Method | Path | Description |
|---|---|---|
| GET | /api/ | Health check |
| POST | /api/recordings/upload | Upload audio → transcribe → categorize → save (+ auto-create calendar event for Reminders) |
| GET | /api/recordings | List all recordings (optional ?category= filter) |
| GET | /api/recordings/{id} | Get single recording |
| DELETE | /api/recordings/{id} | Delete recording |
| GET | /api/categories/stats | Category counts |
| GET | /api/categories/triggers | Category trigger keywords |
| GET | /api/oauth/calendar/login | Start Google Calendar OAuth flow |
| GET | /api/oauth/calendar/callback | Handle OAuth callback |
| GET | /api/oauth/calendar/status | Check calendar connection status |
| DELETE | /api/oauth/calendar/disconnect | Disconnect Google Calendar |

## Design System
- **Theme**: Deep Obsidian (Dark Mode Only)
- **Primary BG**: #050505
- **Card BG**: #141414
- **Recording Active**: #FF453A
- **AI Processing**: #9D4EDD
- **Text**: #EDEDED / #888888

## Authentication
- None (single-user local app)

## Status
- [x] Backend API complete
- [x] Dashboard with category filtering
- [x] Recording screen with pulse animation
- [x] Recording detail view
- [x] Delete functionality
- [x] AI transcription pipeline (Whisper + GPT-4o-mini)
- [x] Seed data for demo
- [x] Triggers Quick List screen (view all category triggers)
- [x] Removed "The Vault" category (user request)
- [x] Enriched triggers for all categories
- [x] Google Calendar OAuth integration
- [x] Auto-create calendar events for Reminders (with parsed date/time)
- [x] "Link Calendar" button on dashboard
- [x] "In Calendar" badge on reminder cards
- [x] Tab order: All, Hopper, Ideas/Brainstorm, Vinayak Screens, Reminders, To-Dos

## Business Enhancement
- **Subscription model**: Offer premium categories or export-to-Notion/Google Docs integration for power users who want to sync their "second brain" across tools.
