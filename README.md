# 🚀 AI-First CRM Field Assistant

An enterprise-grade, conversational CRM platform engineered specifically for Life Sciences and Pharmaceutical field sales representatives. 

Instead of forcing users to navigate tedious, multi-screen forms after hospital visits, this system leverages a **LangGraph-powered AI Agent** to extract structured entities from natural language chat, execute database transactions, and dynamically update the React frontend in real time through intelligent state merging.

---

## ✨ Key Features

* **🗣️ Conversational Data Entry:** Field reps can type or paste unstructured meeting notes; the AI automatically extracts Doctor Names, Clinical Topics, Sentiment, Materials Shared, and Samples Distributed.
* **🧠 Stateful Agentic Workflow (LangGraph):** Powered by Groq's flagship LLMs, the backend maintains multi-turn conversation memory, routing intents between creating new records and editing existing ones.
* **🔄 Smart Cumulative State Merging:** The Redux store intelligently appends new details across multiple chat turns without overwriting established form fields or erasing prior context.
* **✏️ Conversational CRUD Control:** Users can modify or delete specific form fields (e.g., *"Actually, change the sentiment to Negative"* or *"Remove the Alday samples"*) directly through natural chat.
* **🛡️ Anti-Hallucination Guardrails:** Strict Pydantic schema validation and Python data-sanitization pipelines prevent LLM type errors and ensure database integrity.
* **💡 Human-Centric Action Items:** Automatically generates context-aware, strategic follow-up suggestions at the end of every interaction—strict zero-tolerance for internal code syntax or "robot speak."

---

## 🏗️ System Architecture & Tech Stack

| Layer | Technologies Used | Key Responsibilities |
| :--- | :--- | :--- |
| **Frontend** | React, Vite, Redux Toolkit, CSS | Responsive UI, real-time chat interface, dynamic form auto-filling, cumulative state management. |
| **Backend** | Python, FastAPI, Uvicorn, Pydantic | REST API endpoints, request validation, data sanitization pipelines. |
| **AI / Agentic Engine** | LangGraph, LangChain, Groq API | State graph compilation, LLM tool-calling, intent routing, entity extraction. |
| **Database** | PostgreSQL, SQLAlchemy | Persistent relational storage for Healthcare Professional (HCP) interaction logs. |
| **DevOps** | Docker, Docker Compose | Multi-container orchestration, live volume mounting, hot-reloading. |

---

## 🛠️ The 5 LangGraph Agent Tools

The backend agent is equipped with five specialized tools to handle the end-to-end field sales workflow:

1. **`get_hcp_profile_tool`**: Retrieves historical interaction data and communication preferences for a specified Healthcare Professional before a meeting.
2. **`log_interaction_tool`**: Captures and saves new interaction logs (meeting details, topics, sentiment, attendees, brochures, and drug samples) directly into PostgreSQL.
3. **`edit_interaction_tool`**: Performs targeted updates or deletions on existing database records based on conversational corrections without duplicating entries.
4. **`fetch_product_collateral_tool`**: Searches the internal document repository to return downloadable links for clinical trial summaries and drug safety brochures.
5. **`schedule_follow_up_tool`**: Handles calendar scheduling and task creation for future hospital visits or medical briefings.

---

## 🚀 Getting Started (Docker Setup)

This project is fully containerized. You do not need to install Python, Node.js, or PostgreSQL locally—everything runs inside Docker.

### Prerequisites
* [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.
* A free API key from [Groq Cloud](https://console.groq.com/).

### 1. Clone the Repository
```bash
git clone [https://github.com/yourusername/ai-first-crm-assistant.git](https://github.com/yourusername/ai-first-crm-assistant.git)
cd ai-first-crm-assistant