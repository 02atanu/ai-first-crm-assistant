import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

// Retrieve backend URL from Docker environment variables or fallback to localhost
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

// ==========================================
// ASYNC THUNKS (API CALLS)
// ==========================================

// Send unstructured chat notes to FastAPI + LangGraph Agent
// Send unstructured chat notes to FastAPI + LangGraph Agent
// 1. UPDATE THE THUNK TO RETURN EXTRACTED DATA FROM FASTAPI
export const sendChatMessage = createAsyncThunk(
  'interaction/sendChatMessage',
  async (messageText, { rejectWithValue }) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/chat-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: messageText, thread_id: 'field-rep-1' }),
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.detail || `HTTP Error ${response.status}`);
      }
      
      const data = await response.json();
      return { 
        userMsg: messageText, 
        aiMsg: data.agent_response,
        extractedData: data.extracted_data || {} // <--- Pass extracted fields to reducer
      };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to connect to LangGraph AI Agent');
    }
  }
);

// Submit structured form directly to database
export const submitStructuredLog = createAsyncThunk(
  'interaction/submitStructuredLog',
  async (formData, { rejectWithValue }) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/structured-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      if (!response.ok) throw new Error('Failed to save structured log');
      return await response.json();
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to save log');
    }
  }
);

// ==========================================
// INITIAL STATE
// ==========================================

const initialState = {
  formData: {
    hcpName: '',
    interactionType: 'Meeting',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
    attendees: '',
    topicsDiscussed: '',
    materialsShared: [],
    samplesDistributed: [],
    sentiment: 'Neutral',
    outcomes: '',
    followUpActions: '',
  },
  aiSuggestions: [
    '+ Schedule follow-up meeting in 2 weeks',
    '+ Send OncoBoost Phase III PDF',
    '+ Add Dr. Sharma to advisory board invite list',
  ],
  chatMessages: [
    {
      sender: 'ai',
      text: 'Log interaction details here (e.g., "Met Dr. Smith, discussed Product X efficacy, positive sentiment, shared brochure") or ask for help.',
    },
  ],
  status: 'idle',
  error: null,
};

// ==========================================
// SLICE DEFINITION
// ==========================================

const interactionSlice = createSlice({
  name: 'interaction',
  initialState,
  reducers: {
    // General form field update handler
    updateFormField: (state, action) => {
      const { field, value } = action.payload;
      state.formData[field] = value;
    },
    
    // Appends an AI suggestion to the Follow-up Actions textarea
    appendFollowUpAction: (state, action) => {
      const current = state.formData.followUpActions;
      const cleanSuggestion = action.payload.replace(/^[\+\-]\s*/, '').trim();
      state.formData.followUpActions = current
        ? `${current}\n• ${cleanSuggestion}`
        : `• ${cleanSuggestion}`;
    },
    
    // Interactive Materials actions
    addMaterial: (state, action) => {
      if (action.payload && !state.formData.materialsShared.includes(action.payload)) {
        state.formData.materialsShared.push(action.payload);
      }
    },
    removeMaterial: (state, action) => {
      state.formData.materialsShared = state.formData.materialsShared.filter(
        (item) => item !== action.payload
      );
    },
    
    // Interactive Samples actions
    addSample: (state, action) => {
      if (action.payload && !state.formData.samplesDistributed.includes(action.payload)) {
        state.formData.samplesDistributed.push(action.payload);
      }
    },
    removeSample: (state, action) => {
      state.formData.samplesDistributed = state.formData.samplesDistributed.filter(
        (item) => item !== action.payload
      );
    },
    
    // Resets the structured form back to initial defaults
    resetForm: (state) => {
      state.formData = initialState.formData;
    },
  },
  extraReducers: (builder) => {
    builder
      // Handle Chat Thunk
      .addCase(sendChatMessage.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(sendChatMessage.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.chatMessages.push({ sender: 'user', text: action.payload.userMsg });
        
        const rawAiText = action.payload.aiMsg;
        const ext = action.payload.extractedData;
        const userText = action.payload.userMsg;
        const lowerMsg = userText.toLowerCase();

        // =================================================================
        // 1. AUTO-FILL FORM FROM BACKEND LANGGRAPH TOOL EXTRACTIONS
        // =================================================================
        if (ext.hcp_name || ext.hcpName || ext.name) {
          state.formData.hcpName = ext.hcp_name || ext.hcpName || ext.name;
        }
        if (ext.topics || ext.topics_discussed || ext.topicsDiscussed) {
          state.formData.topicsDiscussed = ext.topics || ext.topics_discussed || ext.topicsDiscussed;
        }
        if (ext.outcomes) {
          state.formData.outcomes = ext.outcomes;
        }
        if (ext.follow_up_actions || ext.followUpActions) {
          state.formData.followUpActions = ext.follow_up_actions || ext.followUpActions;
        }
        if (ext.materials_shared || ext.materialsShared) {
          const mat = ext.materials_shared || ext.materialsShared;
          if (Array.isArray(mat)) state.formData.materialsShared = mat;
          else if (typeof mat === 'string' && !state.formData.materialsShared.includes(mat)) {
            state.formData.materialsShared.push(mat);
          }
        }
        if (ext.samples_distributed || ext.samplesDistributed || ext.samples) {
          const samp = ext.samples_distributed || ext.samplesDistributed || ext.samples;
          if (Array.isArray(samp)) state.formData.samplesDistributed = samp;
          else if (typeof samp === 'string' && !state.formData.samplesDistributed.includes(samp)) {
            state.formData.samplesDistributed.push(samp);
          }
        }

        // =================================================================
        // 2. SMART CLIENT-SIDE HEURISTIC FALLBACKS (INSTANT UX MAGIC)
        // =================================================================
        // Auto-extract Doctor name from chat text if not already filled
        if (!state.formData.hcpName) {
          const drMatch = userText.match(/(Dr\.|Doctor|Prof\.|Professor)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/i);
          if (drMatch) state.formData.hcpName = `${drMatch[1]} ${drMatch[2]}`;
        }

        // Auto-detect sentiment
        if (lowerMsg.includes('positive') || lowerMsg.includes('great') || lowerMsg.includes('happy') || lowerMsg.includes('receptive') || (ext.sentiment && ext.sentiment.toLowerCase().includes('pos'))) {
          state.formData.sentiment = 'Positive';
        } else if (lowerMsg.includes('negative') || lowerMsg.includes('skeptical') || lowerMsg.includes('concerned') || lowerMsg.includes('refused') || (ext.sentiment && ext.sentiment.toLowerCase().includes('neg'))) {
          state.formData.sentiment = 'Negative';
        } else if (ext.sentiment) {
          state.formData.sentiment = 'Neutral';
        }

        // Auto-detect samples mentioned in text if tool didn't catch it
        if (lowerMsg.includes('sample') || lowerMsg.includes('box') || lowerMsg.includes('pack')) {
          const sampleMatch = userText.match(/(\d+\s*(?:boxes|packs|samples)?\s*(?:of\s*)?[A-Z][a-zA-Z0-9\s]+)/i);
          if (sampleMatch && !state.formData.samplesDistributed.includes(sampleMatch[0].trim())) {
            state.formData.samplesDistributed.push(sampleMatch[0].trim());
          }
        }

        // =================================================================
        // 3. PARSE DYNAMIC FOLLOW-UP SUGGESTIONS
        // =================================================================
        if (rawAiText.includes('SUGGESTIONS:')) {
          const parts = rawAiText.split('SUGGESTIONS:');
          const cleanChatText = parts[0].trim();
          const suggestionsText = parts[1];
          
          const dynamicSuggestions = suggestionsText
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.startsWith('+') || line.startsWith('-'))
            .map((line) => (line.startsWith('+') ? line : `+ ${line.substring(1).trim()}`));
            
          if (dynamicSuggestions.length > 0) {
            state.aiSuggestions = dynamicSuggestions;
          }
          
          state.chatMessages.push({ sender: 'ai', text: cleanChatText });
        } else {
          state.chatMessages.push({ sender: 'ai', text: rawAiText });
        }
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload;
        state.chatMessages.push({
          sender: 'ai',
          text: `⚠️ Error communicating with AI Agent: ${action.payload}. Ensure your Docker backend is running on port 8000.`,
        });
      })
      
      // Handle Structured Form Thunk
      .addCase(submitStructuredLog.fulfilled, (state) => {
        state.status = 'succeeded';
        alert('SUCCESS: Structured HCP interaction saved to database!');
      });
  },
});

// Export actions and default reducer
export const { 
  updateFormField, 
  appendFollowUpAction, 
  addMaterial, 
  removeMaterial, 
  addSample, 
  removeSample, 
  resetForm 
} = interactionSlice.actions;

export default interactionSlice.reducer;