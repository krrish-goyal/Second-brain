#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

user_problem_statement: "Make the Second Brain voice-recording app 100% free and work offline (no OpenAI/cloud). Personal Android-only project for Pixel 8."

frontend:
  - task: "Offline SQLite + local categorizer refactor"
    implemented: true
    working: true
    file: "frontend/src/services/database.ts, frontend/src/services/categorizer.ts, frontend/app/index.tsx, frontend/app/record.tsx, frontend/app/recording/[id].tsx, frontend/app/triggers.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
      - working: false
        agent: "main"
        comment: "Previous agent swapped backend for local SQLite + heuristic categorizer but broke compilation: wrong import for expo-speech-recognition (used .default instead of ExpoSpeechRecognitionModule), race-condition in getDatabase() causing wa-sqlite xLock + 'no such table: categories', and dashboard didn't refresh on focus."
      - working: true
        agent: "main"
        comment: "Fixed (1) record.tsx to use ExpoSpeechRecognitionModule + useSpeechRecognitionEvent hook per the package's public API, (2) getDatabase() now uses a promise-cache to serialize init and avoid worker races, (3) dashboard uses useFocusEffect to reload on return from /record, (4) metro.config.js adds 'wasm' to assetExts so expo-sqlite web worker resolves, (5) gracefully falls back to manual text entry when native speech module is absent (e.g. Expo Go / web). Verified end-to-end via screenshots: insert a thought → auto-categorized → appears on dashboard with action item extracted. Triggers/Categories screen CRUD works. On the actual Android dev build (EAS) expo-speech-recognition will provide on-device voice capture automatically."

  - task: "Google Calendar OAuth (kept as optional connector)"
    implemented: true
    working: "NA"
    file: "backend/server.py, frontend/app/index.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
      - working: "NA"
        agent: "main"
        comment: "Kept the existing FastAPI OAuth endpoints. The app is now offline-first; Calendar sync is optional. Pre-existing backend issue TypeError in update_category (NoneType) NOT touched; not used by the new offline flow. Will clean up backend on user's request."

metadata:
  created_by: "main_agent"
  version: "1.1"
  test_sequence: 0
  run_ui: false

test_plan:
  current_focus:
    - "Offline SQLite + local categorizer refactor"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
  - agent: "main"
    message: "Offline refactor is now stable on the web preview. Verified via screenshots that save→categorize→dashboard refresh works. Awaiting user direction on: (a) EAS dev-build instructions for real on-device voice on Pixel 8, (b) Google Calendar — keep/drop/port to expo-auth-session, (c) backend cleanup of obsolete MongoDB/OpenAI endpoints, (d) native Android lock-screen/Quick-Tap/Foreground Service from the original brief."
