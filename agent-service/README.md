# Perch Agent Service

A companion to the Perch app: a LangGraph supervisor with three sub-agents, served by FastAPI, with a Streamlit chat.
The Perch app's "Chat with agent" page calls this service through an authenticated Express route (`/api/agent/chat`). The Streamlit screen is an optional test UI.

```mermaid
flowchart LR
  R[React: Chat with agent] --> E[Express: auth proxy] -->|SSE| API
  UI[Streamlit test UI] -->|REST / SSE| API[FastAPI + Pydantic]
  API --> S{Supervisor}
  S --> J[Job Agent] --> JT[search_jobs, match_skills]
  S --> C[Scam Agent] --> CT[check_scam]
  S --> I[Interview Agent] --> IT[interview_question_plan]
  S -.-> M[(Checkpointer)]
```

## Setup
```bash
cd agent-service
pip install -r requirements.txt
cp .env.example .env   # add your keys
uvicorn main:app --port 8000
streamlit run ui.py    # second terminal
pytest
```

## Sample prompts
- "Is this safe? Pay 2000 registration fee on Easypaisa" (Scam Agent)
- "I know React and Python. The job needs React and SQL" (Job Agent)
- "Find junior Python jobs in Karachi" (Job Agent, needs `JOOBLE_API_KEY`)
- "Interview me for a junior AI engineer role" (Interview Agent)

## Limits
Chat history is saved in `chats.db` (SQLite), one thread per signed-in user. Skill matching is simpler than the main app's scoring.
