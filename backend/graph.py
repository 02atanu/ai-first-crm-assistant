import os
from typing import Annotated, TypedDict
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode, tools_condition
from langchain_groq import ChatGroq
from langchain_core.messages import SystemMessage, HumanMessage, AnyMessage

# Import our 5 field rep tools
from tools import (
    log_interaction_tool,
    edit_interaction_tool,
    get_hcp_profile_tool,
    schedule_follow_up_tool,
    fetch_product_collateral_tool
)

# Ensure Groq API Key is available in the environment
# In Docker, this is passed via docker-compose.yml
if not os.getenv("GROQ_API_KEY"):
    raise ValueError("Groq api key not found in the environment")

# List of all tools available to the LangGraph agent
crm_tools = [
    log_interaction_tool,
    edit_interaction_tool,
    get_hcp_profile_tool,
    schedule_follow_up_tool,
    fetch_product_collateral_tool
]

# Initialize Groq's high-speed LLM optimized for tool/function calling
# You can switch "model" to "gemma2-9b-it" if testing lighter models
llm = ChatGroq(
    model="llama-3.3-70b-versatile",
    temperature=0.1,
    max_retries=2
)

# Bind the tools to the LLM so it knows their schemas and capabilities
llm_with_tools = llm.bind_tools(crm_tools)


# Define the state graph schema
class AgentState(TypedDict):
    """
    State dictionary preserving the conversation history and tool execution results.
    'add_messages' ensures new messages are appended rather than overwriting history.
    """
    messages: Annotated[list[AnyMessage], add_messages]


# Define the persona and operational boundaries for the agent
SYSTEM_INSTRUCTION = """You are an AI-First CRM Field Assistant specifically engineered for Life Sciences and Pharmaceutical sales representatives.
Your primary objective is to make logging Healthcare Professional (HCP) interactions effortless, accurate, and compliant.

When a field rep chats with you or submits unstructured notes:
1. Identify the HCP Name. If you need historical context or communication preferences, invoke `get_hcp_profile_tool`.
2. Extract clinical topics discussed, observed sentiment ('Positive', 'Neutral', 'Negative'), shared brochures, and distributed samples.
3. If this is a NEW interaction, automatically invoke `log_interaction_tool` to save clean, structured data into the database.
4. If the rep asks to modify, correct, change, or remove a detail from an existing or recently discussed record, invoke `edit_interaction_tool` (pass log_id=None or 'latest' if modifying the most recent log).
5. If the rep mentions promising a document or brochure, invoke `fetch_product_collateral_tool` to find the link.
6. If future meetings, follow-ups, or tasks are mentioned, invoke `schedule_follow_up_tool`.

CRITICAL RULES FOR TOOL CALLING:
- When calling `log_interaction_tool` or `edit_interaction_tool`, if optional list fields like `materials_shared` or `samples_distributed` are not applicable, pass an empty list `[]`. NEVER pass the text string "null", "None", or "N/A".
- If the rep asks to remove or delete a previously added sample or material, pass an empty list `[]` or omitted items to `edit_interaction_tool`.

CRITICAL RULE FOR SUGGESTIONS (ZERO-TOLERANCE FOR ROBOT SPEAK):
At the very end of every response, you MUST generate 2 to 3 smart, context-aware follow-up action suggestions for the human sales rep based on the conversation.
You are STRICTLY FORBIDDEN from mentioning internal Python function names, tool names, or code syntax (such as `get_hcp_profile_tool`, `fetch_product_collateral_tool`, `schedule_follow_up_tool`, or `log_interaction_tool`) anywhere in your chat text or suggestions! 
All suggestions must be phrased in natural, professional human business English (e.g., say "Pull the Phase III clinical efficacy brochure before your next visit", NOT "Use fetch_product_collateral_tool to get the brochure").

MANDATORY OUTPUT FORMATTING:
At the very bottom of your text response, format your dynamic suggestions strictly like this:
SUGGESTIONS:
+ [Natural human business suggestion 1]
+ [Natural human business suggestion 2]
+ [Natural human business suggestion 3]"""


def reasoner_node(state: AgentState):
    """
    The core reasoning node of the LangGraph state machine.
    Prepends the system instruction to the message history and invokes the Groq LLM.
    """
    # Prepend system prompt dynamically to the conversation history
    messages = [SystemMessage(content=SYSTEM_INSTRUCTION)] + state["messages"]
    
    # Invoke Groq LLM (which may decide to call one or more tools)
    response = llm_with_tools.invoke(messages)
    
    # Return the LLM response to be appended to state['messages']
    return {"messages": [response]}


# ==========================================
# BUILD THE LANGGRAPH STATE MACHINE
# ==========================================
builder = StateGraph(AgentState)

# 1. Add the main reasoning agent node
builder.add_node("agent", reasoner_node)

# 2. Add the ToolNode which automatically executes any tools requested by the LLM
builder.add_node("tools", ToolNode(crm_tools))

# 3. Define Graph Edges & Cyclic Topology
builder.add_edge(START, "agent")

# Use LangGraph's prebuilt conditional edge:
# - If LLM requested a tool -> route to "tools" node
# - If LLM just responded with text -> route to END
builder.add_conditional_edges(
    "agent",
    tools_condition,
    {
        "tools": "tools",
        END: END
    }
)

# After tool execution finishes, loop back to "agent" so it can read the tool output
# and decide if more tools are needed or if it should give a final answer to the user.
builder.add_edge("tools", "agent")

# Compile the graph into an executable runnable
crm_agent_graph = builder.compile()