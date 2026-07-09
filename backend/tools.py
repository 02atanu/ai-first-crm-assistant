import json
import datetime
from typing import Optional, List
from langchain_core.tools import tool
from pydantic import BaseModel, Field
from database import SessionLocal, InteractionLog, HCPProfile


# ==========================================
# TOOL 1: Log Interaction (MANDATORY)
# ==========================================
from typing import List, Optional, Union
from pydantic import BaseModel, Field

class LogInteractionInput(BaseModel):
    hcp_name: str = Field(description="Name of the HCP (e.g. Dr. Sharma)")
    topics_discussed: str = Field(description="Summary of clinical topics or products discussed")
    sentiment: Optional[str] = Field(default="Neutral", description="Observed sentiment: Positive, Neutral, or Negative")
    interaction_type: Optional[str] = Field(default="Meeting", description="Type: Meeting, Virtual Call, Sample Drop, Email / Phone")
    outcomes: Optional[str] = Field(default=None, description="Agreed outcomes or next steps")
    follow_up_actions: Optional[str] = Field(default=None, description="Tasks or follow-up actions required")
    is_correction: Optional[bool] = Field(
        default=False, 
        description="Set to True ONLY if the user is explicitly correcting, changing, replacing, or removing a previously stated detail (e.g., 'actually change name to Dr. Patel', 'remove brochure', 'sentiment was negative not positive')."
    )
    
    # ⚠️ ADD Union[List[str], str] HERE so Pydantic never crashes when Groq sends a string!
    materials_shared: Optional[Union[List[str], str]] = Field(default=None, description="List of brochures/materials shared. Pass empty list [] if none.")
    samples_distributed: Optional[Union[List[str], str]] = Field(default=None, description="List of samples left with HCP. Pass empty list [] if none.")

@tool("log_interaction_tool", args_schema=LogInteractionInput)
def log_interaction_tool(
    hcp_name: str,
    topics_discussed: str,
    sentiment: str = "Neutral",
    interaction_type: str = "Meeting",
    outcomes: Optional[str] = None,
    follow_up_actions: Optional[str] = None,
    materials_shared: Optional[Union[List[str], str]] = None,
    samples_distributed: Optional[Union[List[str], str]] = None,
    is_correction: bool = False
) -> str:
    """
    Captures and logs a new HCP interaction into the CRM PostgreSQL database. 
    Use this tool whenever the field rep describes a meeting, sample drop, or conversation.
    """
    # =========================================================================
    # 1. SANITIZE LLM INPUTS BEFORE DATABASE INSERTION
    # =========================================================================
    
    # Clean up materials_shared (if LLM passed string "null" or a single item like "Brochure.pdf")
    if isinstance(materials_shared, str):
        if materials_shared.strip().lower() in ["null", "none", "n/a", "", "empty", "0"]:
            clean_materials = []
        else:
            clean_materials = [materials_shared.strip()]
    elif isinstance(materials_shared, list):
        clean_materials = [str(item) for item in materials_shared if str(item).strip().lower() not in ["null", "none", "n/a"]]
    else:
        clean_materials = []

    # Clean up samples_distributed (if LLM passed string "null")
    if isinstance(samples_distributed, str):
        if samples_distributed.strip().lower() in ["null", "none", "n/a", "", "empty", "0"]:
            clean_samples = []
        else:
            clean_samples = [samples_distributed.strip()]
    elif isinstance(samples_distributed, list):
        clean_samples = [str(item) for item in samples_distributed if str(item).strip().lower() not in ["null", "none", "n/a"]]
    else:
        clean_samples = []

    # Clean up text fields if LLM typed "null" as a literal string
    if outcomes and outcomes.strip().lower() in ["null", "none", "n/a"]:
        outcomes = ""
    if follow_up_actions and follow_up_actions.strip().lower() in ["null", "none", "n/a"]:
        follow_up_actions = ""

    # =========================================================================
    # 2. DATABASE INSERTION LOGIC
    # =========================================================================
    db = SessionLocal()
    try:
        new_log = InteractionLog(
            hcp_name=hcp_name,
            interaction_type=interaction_type,
            date=datetime.date.today().strftime("%Y-%m-%d"),
            time=datetime.datetime.now().strftime("%H:%M"),
            topics_discussed=topics_discussed,
            sentiment=sentiment,
            outcomes=outcomes or "",
            follow_up_actions=follow_up_actions or "",
            materials_shared=clean_materials,
            samples_distributed=clean_samples,
            logging_method="Conversational AI"
        )
        db.add(new_log)
        db.commit()
        db.refresh(new_log)
        return f"SUCCESS: Logged interaction #{new_log.id} for {hcp_name}. Sentiment recorded as '{sentiment}'."
    except Exception as e:
        db.rollback()
        return f"ERROR: Failed to save interaction log to database: {str(e)}"
    finally:
        db.close()


# ==========================================
# TOOL 2: Edit Interaction (MANDATORY)
# ==========================================
class EditInteractionInput(BaseModel):
    log_id: int = Field(description="The unique integer ID of the interaction log to modify.")
    updated_sentiment: Optional[str] = Field(None, description="New sentiment value: 'Positive', 'Neutral', or 'Negative'.")
    additional_topics: Optional[str] = Field(None, description="New discussion details to append to the existing notes.")
    updated_follow_up: Optional[str] = Field(None, description="New or modified follow-up action items.")
    updated_outcomes: Optional[str] = Field(None, description="New or modified outcomes.")

@tool("edit_interaction_tool", args_schema=EditInteractionInput)
def edit_interaction_tool(
    log_id: int,
    updated_sentiment: Optional[str] = None,
    additional_topics: Optional[str] = None,
    updated_follow_up: Optional[str] = None,
    updated_outcomes: Optional[str] = None
) -> str:
    """
    Modifies or updates an existing logged HCP interaction by its database ID.
    Use this when the user asks to change sentiment, append notes, or update follow-ups for a past log.
    """
    db = SessionLocal()
    try:
        log = db.query(InteractionLog).filter(InteractionLog.id == log_id).first()
        if not log:
            return f"ERROR: Interaction Log ID #{log_id} was not found in the database."
        
        if updated_sentiment:
            log.sentiment = updated_sentiment
        if additional_topics:
            log.topics_discussed = f"{log.topics_discussed or ''} | [UPDATE]: {additional_topics}".strip(" |")
        if updated_follow_up:
            log.follow_up_actions = updated_follow_up
        if updated_outcomes:
            log.outcomes = updated_outcomes
            
        db.commit()
        return f"SUCCESS: Interaction Log ID #{log_id} has been successfully updated."
    except Exception as e:
        db.rollback()
        return f"ERROR: Failed to update Log ID #{log_id}: {str(e)}"
    finally:
        db.close()


# ==========================================
# TOOL 3: Get HCP Profile Context
# ==========================================
class GetHCPProfileInput(BaseModel):
    hcp_name: str = Field(description="The name or partial name of the prescriber (e.g., 'Smith', 'Sharma').")

@tool("get_hcp_profile_tool", args_schema=GetHCPProfileInput)
def get_hcp_profile_tool(hcp_name: str) -> str:
    """
    Retrieves prescriber background details (specialty, tier, hospital, preferences) from the database.
    Use this tool before logging an interaction to gather context or check communication preferences.
    """
    db = SessionLocal()
    try:
        profile = db.query(HCPProfile).filter(HCPProfile.name.ilike(f"%{hcp_name}%")).first()
        if not profile:
            return f"No existing profile found for '{hcp_name}'. Treat as a new contact."
        
        info = {
            "Name": profile.name,
            "Specialty": profile.specialty,
            "Tier": profile.tier,
            "Hospital": profile.hospital,
            "Notes & Preferences": profile.notes
        }
        return f"HCP Profile Found: {json.dumps(info)}"
    except Exception as e:
        return f"ERROR: Could not query HCP profile: {str(e)}"
    finally:
        db.close()


# ==========================================
# TOOL 4: Schedule Follow-Up Calendar Task
# ==========================================
class ScheduleFollowUpInput(BaseModel):
    hcp_name: str = Field(description="The name of the HCP for the follow-up.")
    task_description: str = Field(description="What needs to be done (e.g., 'Send clinical trial PDF', 'Visit clinic').")
    target_date: str = Field(description="The date or timeframe for the task (e.g., 'Next Monday', '2025-04-26', 'in 2 weeks').")

@tool("schedule_follow_up_tool", args_schema=ScheduleFollowUpInput)
def schedule_follow_up_tool(hcp_name: str, task_description: str, target_date: str) -> str:
    """
    Schedules a follow-up reminder or task in the field representative's CRM calendar.
    Use this whenever a commitment or future meeting is mentioned in the chat.
    """
    # In a live enterprise CRM, this triggers MS Graph/Google Calendar APIs or writes to a Tasks table.
    return f"SCHEDULED TASK: '{task_description}' with Dr. {hcp_name} booked for [{target_date}] in the rep's calendar schedule."


# ==========================================
# TOOL 5: Fetch Product Collateral / Brochures
# ==========================================
class FetchCollateralInput(BaseModel):
    product_name: str = Field(description="The pharmaceutical product or trial name (e.g., 'OncoBoost', 'CardioPlus', 'NeuroCalm').")

@tool("fetch_product_collateral_tool", args_schema=FetchCollateralInput)
def fetch_product_collateral_tool(product_name: str) -> str:
    """
    Searches the life sciences digital document repository for approved detailing sheets, brochures, or clinical trial PDFs.
    Use this when an HCP requests clinical data or brochures to share with them.
    """
    collateral_db = {
        "oncoboost": "https://portal.lifesciences-crm.com/docs/OncoBoost_PhaseIII_Efficacy_Report.pdf",
        "cardioplus": "https://portal.lifesciences-crm.com/docs/CardioPlus_Dosing_Guidelines_2026.pdf",
        "neurocalm": "https://portal.lifesciences-crm.com/docs/NeuroCalm_Safety_Profile_Brochure.pdf",
        "product x": "https://portal.lifesciences-crm.com/docs/ProductX_Clinical_Overview.pdf"
    }
    
    clean_name = product_name.lower().strip()
    for key, url in collateral_db.items():
        if key in clean_name or clean_name in key:
            return f"FOUND COLLATERAL for '{product_name}': Approved PDF link -> {url}"
            
    return f"No specific digital collateral found matching '{product_name}'. Suggest sharing the general product catalog."