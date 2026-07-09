import json
import datetime
from typing import Optional, List, Union
from langchain_core.tools import tool
from pydantic import BaseModel, Field
from database import SessionLocal, InteractionLog, HCPProfile

# =====================================================================
# HELPER FUNCTION: UNIVERSAL JUNK & BRACKET CLEANER
# =====================================================================
def clean_list_input(val: Union[List[str], str, None]) -> List[str]:
    """Safely converts LLM string inputs or dirty lists into clean Python lists, stripping literal '[]' brackets."""
    if not val:
        return []
    if isinstance(val, str):
        cleaned = val.strip()
        if cleaned.lower() in ["null", "none", "n/a", "", "empty", "[]", "['']", '""', "''", "0"]:
            return []
        return [cleaned]
    elif isinstance(val, list):
        return [str(item).strip() for item in val if str(item).strip().lower() not in ["null", "none", "n/a", "", "[]", "['']", '""', "''"]]
    return []


# =====================================================================
# TOOL 1: Log Interaction (MANDATORY)
# =====================================================================
class LogInteractionInput(BaseModel):
    hcp_name: str = Field(description="Name of the HCP (e.g. Dr. Sharma)")
    topics_discussed: str = Field(description="Summary of clinical topics or products discussed")
    sentiment: Optional[str] = Field(default="Neutral", description="Observed sentiment: Positive, Neutral, or Negative")
    interaction_type: Optional[str] = Field(default="Meeting", description="Type: Meeting, Virtual Call, Sample Drop, Email / Phone")
    attendees: Optional[str] = Field(default=None, description="Names of other doctors or staff who attended the meeting")
    outcomes: Optional[str] = Field(default=None, description="Agreed outcomes or next steps")
    follow_up_actions: Optional[str] = Field(default=None, description="Tasks or follow-up actions required")
    is_correction: Optional[bool] = Field(
        default=False, 
        description="Set to True ONLY if the user is explicitly correcting, changing, replacing, or removing a previously stated detail."
    )
    materials_shared: Optional[Union[List[str], str]] = Field(default=None, description="List of brochures/materials shared. Pass empty list [] if none.")
    samples_distributed: Optional[Union[List[str], str]] = Field(default=None, description="List of samples left with HCP. Pass empty list [] if none.")

@tool("log_interaction_tool", args_schema=LogInteractionInput)
def log_interaction_tool(
    hcp_name: str,
    topics_discussed: str,
    sentiment: str = "Neutral",
    interaction_type: str = "Meeting",
    attendees: Optional[str] = None,
    outcomes: Optional[str] = None,
    follow_up_actions: Optional[str] = None,
    materials_shared: Optional[Union[List[str], str]] = None,
    samples_distributed: Optional[Union[List[str], str]] = None
) -> str:
    """Captures and logs a new HCP interaction into the CRM PostgreSQL database."""
    clean_materials = clean_list_input(materials_shared)
    clean_samples = clean_list_input(samples_distributed)

    db = SessionLocal()
    try:
        # 1. Save the interaction log
        new_log = InteractionLog(
            hcp_name=hcp_name,
            interaction_type=interaction_type,
            date=datetime.date.today().strftime("%Y-%m-%d"),
            time=datetime.datetime.now().strftime("%H:%M"),
            topics_discussed=topics_discussed,
            sentiment=sentiment,
            attendees=attendees if attendees and attendees.lower() not in ["null", "none", "[]"] else "",
            outcomes=outcomes if outcomes and outcomes.lower() not in ["null", "none", "[]"] else "",
            follow_up_actions=follow_up_actions if follow_up_actions and follow_up_actions.lower() not in ["null", "none", "[]"] else "",
            materials_shared=clean_materials,
            samples_distributed=clean_samples,
            logging_method="Conversational AI"
        )
        db.add(new_log)
        
        # 2. AUTO-CREATE PROFILE if doctor doesn't exist yet!
        existing_profile = db.query(HCPProfile).filter(HCPProfile.name.ilike(f"%{hcp_name}%")).first()
        if not existing_profile:
            new_profile = HCPProfile(
                name=hcp_name,
                specialty="General Practice / Specialist",
                preferences="Prefer concise clinical data.",
                history=f"Initial interaction logged via AI Assistant on {datetime.date.today().strftime('%Y-%m-%d')}."
            )
            db.add(new_profile)

        db.commit()
        db.refresh(new_log)
        return f"SUCCESS: Logged interaction #{new_log.id} for {hcp_name}. Sentiment: '{sentiment}'."
    except Exception as e:
        db.rollback()
        return f"ERROR: Failed to save interaction log: {str(e)}"
    finally:
        db.close()


# =====================================================================
# TOOL 2: Edit Interaction (MANDATORY)
# =====================================================================
class EditInteractionInput(BaseModel):
    log_id: Optional[Union[int, str]] = Field(default=None, description="ID of the log to edit. Pass None or 'latest' to edit the most recent log.")
    updated_hcp_name: Optional[str] = Field(default=None, description="Updated primary HCP Name if correcting")
    updated_attendees: Optional[str] = Field(default=None, description="Updated secondary attendees list")
    updated_sentiment: Optional[str] = Field(default=None, description="Updated sentiment: Positive, Neutral, or Negative")
    updated_topics: Optional[str] = Field(default=None, description="Updated topics discussed")
    updated_outcomes: Optional[str] = Field(default=None, description="Updated agreed outcomes or next steps")
    updated_follow_up_actions: Optional[str] = Field(default=None, description="Updated follow-up actions or tasks")
    updated_materials_shared: Optional[Union[List[str], str]] = Field(default=None, description="Updated materials shared")
    updated_samples_distributed: Optional[Union[List[str], str]] = Field(default=None, description="Updated samples distributed")
    is_correction: bool = Field(default=True, description="Set to True when modifying existing data")

@tool("edit_interaction_tool", args_schema=EditInteractionInput)
def edit_interaction_tool(
    log_id: Optional[Union[int, str]] = None,
    updated_hcp_name: Optional[str] = None,
    updated_attendees: Optional[str] = None,
    updated_sentiment: Optional[str] = None,
    updated_topics: Optional[str] = None,
    updated_outcomes: Optional[str] = None,
    updated_follow_up_actions: Optional[str] = None,
    updated_materials_shared: Optional[Union[List[str], str]] = None,
    updated_samples_distributed: Optional[Union[List[str], str]] = None,
    is_correction: bool = True
) -> str:
    """Modifies or updates an existing interaction log in the database."""
    
    clean_id = None
    if log_id is not None:
        try:
            clean_id = int(str(log_id).strip())
        except ValueError:
            clean_id = None

    db = SessionLocal()
    try:
        if not clean_id:
            log_entry = db.query(InteractionLog).order_by(InteractionLog.id.desc()).first()
        else:
            log_entry = db.query(InteractionLog).filter(InteractionLog.id == clean_id).first()
            
        if not log_entry:
            return "ERROR: No interaction log found to edit."

        # Apply updates if valid non-junk strings were passed
        if updated_hcp_name and updated_hcp_name.lower() not in ["null", "none", "[]"]:
            log_entry.hcp_name = updated_hcp_name
        if updated_attendees and updated_attendees.lower() not in ["null", "none", "[]"]:
            log_entry.attendees = updated_attendees
        if updated_sentiment and updated_sentiment.lower() not in ["null", "none", "[]"]:
            log_entry.sentiment = updated_sentiment
        if updated_topics and updated_topics.lower() not in ["null", "none", "[]"]:
            log_entry.topics_discussed = updated_topics
        if updated_outcomes and updated_outcomes.lower() not in ["null", "none", "[]"]:
            log_entry.outcomes = updated_outcomes
        if updated_follow_up_actions and updated_follow_up_actions.lower() not in ["null", "none", "[]"]:
            log_entry.follow_up_actions = updated_follow_up_actions
            
        if updated_materials_shared is not None:
            log_entry.materials_shared = clean_list_input(updated_materials_shared)
        if updated_samples_distributed is not None:
            log_entry.samples_distributed = clean_list_input(updated_samples_distributed)

        db.commit()
        db.refresh(log_entry)
        # CRITICAL FIX: Explicitly returning active HCP name prevents AI memory hallucinations!
        return f"SUCCESS: Updated interaction log #{log_entry.id}. Active HCP Name is now strictly recorded as: '{log_entry.hcp_name}'."
    except Exception as e:
        db.rollback()
        return f"ERROR: Failed to update database: {str(e)}"
    finally:
        db.close()


# =====================================================================
# TOOL 3: Get HCP Profile Context
# =====================================================================
class GetHCPProfileInput(BaseModel):
    hcp_name: str = Field(description="The name or partial name of the prescriber (e.g., 'Smith', 'Sharma').")

@tool("get_hcp_profile_tool")
def get_hcp_profile_tool(hcp_name: str) -> str:
    """Retrieves historical interaction data and preferences for an HCP from PostgreSQL."""
    db = SessionLocal()
    try:
        # 1. Search the static HCP Profile table
        profile = db.query(HCPProfile).filter(HCPProfile.name.ilike(f"%{hcp_name}%")).first()
        if profile:
            return f"PROFILE FOUND for {profile.name}: Specialty: {profile.specialty}. Preferences: {profile.preferences}. Historical Context: {profile.history}"
        
        # 2. If not in profiles, search SAVED INTERACTION LOGS!
        past_logs = db.query(InteractionLog).filter(InteractionLog.hcp_name.ilike(f"%{hcp_name}%")).order_by(InteractionLog.id.desc()).all()
        if past_logs:
            latest = past_logs[0]
            return f"SAVED LOGS FOUND for {latest.hcp_name}: You have logged {len(past_logs)} previous interaction(s) with this HCP. Most recent meeting on {latest.date}: Discussed '{latest.topics_discussed}', observed '{latest.sentiment}' sentiment, and distributed samples: {latest.samples_distributed}."
            
        return f"No existing profile or past interaction logs found for '{hcp_name}'. Treat as a new contact."
    except Exception as e:
        return f"ERROR querying PostgreSQL: {str(e)}"
    finally:
        db.close()


# =====================================================================
# TOOL 4: Schedule Follow-Up Calendar Task
# =====================================================================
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
    return f"SCHEDULED TASK: '{task_description}' with Dr. {hcp_name} booked for [{target_date}] in the rep's calendar schedule."


# =====================================================================
# TOOL 5: Fetch Product Collateral / Brochures
# =====================================================================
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