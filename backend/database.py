import os
import datetime
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Date, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# Retrieve Database URL from environment variables.
# Default points to the Docker Compose service name 'postgres_db' on container port 5432.
# Note: From your local host machine (outside Docker), you will connect via port 5433.
DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "postgresql://postgres:password123@postgres_db:5432/crm_db"
)

# Initialize SQLAlchemy Engine and Session
engine = create_engine(DATABASE_URL, echo=False)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class InteractionLog(Base):
    """
    Stores all HCP interactions logged either via the Structured Form or 
    the LangGraph Conversational AI Chat. Maps 1:1 to the frontend UI fields.
    """
    __tablename__ = "interaction_logs"

    id = Column(Integer, primary_key=True, index=True)
    
    # Core Interaction Details
    hcp_name = Column(String(255), index=True, nullable=False)
    interaction_type = Column(String(100), default="Meeting")  # e.g., Meeting, Virtual Call, Sample Drop
    date = Column(String(50), default=lambda: datetime.date.today().strftime("%Y-%m-%d"))
    time = Column(String(50), default=lambda: datetime.datetime.now().strftime("%H:%M"))
    attendees = Column(String(500), nullable=True)
    
    # Discussion & Voice Notes
    topics_discussed = Column(Text, nullable=True)
    
    # Materials & Samples (Stored as JSON lists of strings)
    materials_shared = Column(JSON, default=list)
    samples_distributed = Column(JSON, default=list)
    
    # Sentiment & Outcomes
    sentiment = Column(String(50), default="Neutral")  # Positive, Neutral, Negative
    outcomes = Column(Text, nullable=True)
    follow_up_actions = Column(Text, nullable=True)
    
    # System Metadata
    logging_method = Column(String(50), default="Structured Form")  # "Structured Form" vs "Conversational AI"
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class HCPProfile(Base):
    """
    Reference table storing background details of prescribers.
    Used by LangGraph tools (get_hcp_profile_tool) to enrich chat interactions.
    """
    __tablename__ = "hcp_profiles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), unique=True, index=True, nullable=False)
    specialty = Column(String(150), nullable=True)
    tier = Column(String(50), nullable=True)       # e.g., "Tier 1 - High Prescriber"
    hospital = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)


def get_db():
    """
    Dependency generator that yields a database session and ensures clean closure.
    Used in FastAPI route endpoints.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """
    Creates all database tables and seeds initial HCP demo data if empty.
    Call this on startup in main.py.
    """
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    try:
        # Check if we already have demo HCPs seeded
        if db.query(HCPProfile).count() == 0:
            demo_hcps = [
                HCPProfile(
                    name="Dr. Smith",
                    specialty="Oncology",
                    tier="Tier 1 - High Prescriber",
                    hospital="Metro General Hospital",
                    notes="Interested in Phase III OncoBoost clinical trial efficacy data."
                ),
                HCPProfile(
                    name="Dr. Rajesh Sharma",
                    specialty="Cardiology",
                    tier="Tier 1 - Key Opinion Leader",
                    hospital="Apex Heart Institute",
                    notes="Prefers morning sample drops. Skeptical about GI side effects of CardioPlus."
                ),
                HCPProfile(
                    name="Dr. Anita Patel",
                    specialty="Neurology",
                    tier="Tier 2 - Medium Prescriber",
                    hospital="City Care Clinic",
                    notes="Requested brochures for NeuroCalm."
                )
            ]
            db.add_all(demo_hcps)
            db.commit()
            print("SUCCESS: Demo HCP profiles seeded into the database.")
    except Exception as e:
        db.rollback()
        print(f"ERROR: Could not seed demo data: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    # Allows running this script directly to test table creation
    init_db()