from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional
from sqlalchemy.orm import Session
from langchain_core.messages import HumanMessage
import re
import json

# Import our local modules
from database import get_db, init_db, InteractionLog, HCPProfile
from graph import crm_agent_graph as app_graph

# Initialize FastAPI application
app = FastAPI(
    title="AI-First CRM: HCP Module API",
    description="Backend API powering the dual-mode Log Interaction Screen for Life Sciences Field Reps.",
    version="1.0.0"
)

# Configure CORS (Cross-Origin Resource Sharing)
# Allows the React/Vite frontend (running on port 3000) to make requests to this backend (running on port 8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict to ["http://localhost:3000"]
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    """
    Triggers when the FastAPI server starts.
    Creates tables and seeds demo HCP data if they don't exist yet.
    """
    print("Initializing Database...")
    init_db()
    print("Database Ready. FastAPI server initialized.")


# ==========================================
# PYDANTIC REQUEST/RESPONSE SCHEMAS
# ==========================================

class ChatRequest(BaseModel):
    """Payload sent from the React AI Chat sidebar."""
    message: str = Field(..., description="The natural language notes or chat message from the rep.")
    thread_id: Optional[str] = Field("rep-session-1", description="Unique session ID for LangGraph memory persistence.")


class StructuredFormRequest(BaseModel):
    """Payload sent when submitting via the manual Structured Form UI."""
    hcpName: str
    interactionType: str = "Meeting"
    date: str
    time: str
    attendees: Optional[str] = None
    topicsDiscussed: Optional[str] = None
    materialsShared: Optional[List[str]] = []
    samplesDistributed: Optional[List[str]] = []
    sentiment: str = "Neutral"
    outcomes: Optional[str] = None
    followUpActions: Optional[str] = None


# ==========================================
# API ENDPOINTS
# ==========================================

@app.post("/api/v1/chat-log")
async def handle_chat_log(payload: ChatRequest):
    try:
        config = {"configurable": {"thread_id": payload.thread_id}}
        
        # Invoke your LangGraph agent
        result = app_graph.invoke(
            {"messages": [("user", payload.message)]}, 
            config=config
        )
        
        # Grab the final text reply from the AI
        final_msg = result["messages"][-1].content
        
        # 1. Standard Tool Call Extraction
        extracted_data = {}
        for msg in result["messages"]:
            if hasattr(msg, "tool_calls") and msg.tool_calls:
                for tc in msg.tool_calls:
                    if isinstance(tc.get("args"), dict):
                        extracted_data.update(tc["args"])

        # =====================================================================
        # 2. SYNTAX RESCUE FILTER (Intercepts Groq <function> hallucinations!)
        # =====================================================================
        if "<function" in final_msg:
            # Find all JSON blocks inside <function...>JSON</function>
            raw_jsons = re.findall(r'<function[^>]*>(.*?)</function>', final_msg, re.DOTALL)
            for raw_json in raw_jsons:
                try:
                    clean_json = json.loads(raw_json.strip())
                    if isinstance(clean_json, dict):
                        extracted_data.update(clean_json)
                except Exception:
                    pass
            
            # Strip the ugly <function> tags out of the chat text sent to the UI!
            final_msg = re.sub(r'<function[^>]*>.*?</function>', '', final_msg, flags=re.DOTALL).strip()
            
            # If stripping left an empty message, provide a clean human response
            if not final_msg:
                final_msg = "I've processed your update and adjusted your interaction log details accordingly!"
        
        return {
            "agent_response": final_msg,
            "extracted_data": extracted_data  # Now the UI receives rescued fields cleanly!
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/v1/structured-log")
async def save_structured_interaction(payload: StructuredFormRequest, db: Session = Depends(get_db)):
    """
    Fallback Deterministic Endpoint:
    Saves form data directly into PostgreSQL without LLM inference.
    """
    try:
        new_log = InteractionLog(
            hcp_name=payload.hcpName,
            interaction_type=payload.interactionType,
            date=payload.date,
            time=payload.time,
            attendees=payload.attendees,
            topics_discussed=payload.topicsDiscussed,
            materials_shared=payload.materialsShared,
            samples_distributed=payload.samplesDistributed,
            sentiment=payload.sentiment,
            outcomes=payload.outcomes,
            follow_up_actions=payload.followUpActions,
            logging_method="Structured Form"
        )
        db.add(new_log)
        
        # AUTO-CREATE PROFILE ON MANUAL SAVE!
        existing_profile = db.query(HCPProfile).filter(HCPProfile.name.ilike(f"%{payload.hcpName}%")).first()
        if not existing_profile and payload.hcpName.trim():
            new_profile = HCPProfile(
                name=payload.hcpName,
                specialty="General Practice / Specialist",
                preferences="Logged via Structured UI Form.",
                history=f"Interaction saved on {payload.date}."
            )
            db.add(new_profile)

        db.commit()
        db.refresh(new_log)
        
        return {
            "status": "success",
            "log_id": new_log.id,
            "message": f"Successfully logged interaction #{new_log.id} for Dr. {payload.hcpName} via Structured Form."
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Database Error: {str(e)}")

@app.get("/api/v1/logs")
async def get_recent_logs(limit: int = 10, db: Session = Depends(get_db)):
    """
    Fetches the most recent interaction logs from the database.
    Can be used to display a history dashboard or verify that tests succeeded.
    """
    logs = db.query(InteractionLog).order_by(InteractionLog.created_at.desc()).limit(limit).all()
    return {
        "status": "success",
        "count": len(logs),
        "data": logs
    }


@app.get("/api/v1/hcps")
async def get_all_hcps(db: Session = Depends(get_db)):
    """
    Returns all seeded HCP profiles.
    Useful if you want to populate an autocomplete dropdown on the frontend.
    """
    hcps = db.query(HCPProfile).all()
    return {
        "status": "success",
        "data": hcps
    }


if __name__ == "__main__":
    import uvicorn
    # Local debugging server launch
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)