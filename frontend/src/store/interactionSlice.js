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
        const ext = action.payload.extractedData || {};
        const userText = action.payload.userMsg;
        const lowerMsg = userText.toLowerCase();

        // Helper: returns true if string is junk/default fallback from LLM
        const isJunk = (val) => !val || ['not provided', 'unknown', 'null', 'none', 'n/a', '', '0'].includes(String(val).trim().toLowerCase());

        // =================================================================
        // 1. INTENT DETECTION: IS THIS A CORRECTION OR REMOVAL?
        // =================================================================
        const isCorrection = ext.is_correction || lowerMsg.includes('change') || lowerMsg.includes('actually') || lowerMsg.includes('replace') || lowerMsg.includes('instead') || lowerMsg.includes('wrong') || lowerMsg.includes('update') || lowerMsg.includes('modify');
        const isRemoval = lowerMsg.includes('remove') || lowerMsg.includes('delete') || lowerMsg.includes("didn't") || lowerMsg.includes('did not') || lowerMsg.includes('clear') || lowerMsg.includes('take off');

        // =================================================================
        // 2. DELETION / REMOVAL MODE
        // =================================================================
        if (isRemoval) {
          // Remove from Samples array
          if (lowerMsg.includes('sample') || lowerMsg.includes('tablet') || lowerMsg.includes('box') || ext.samples_distributed) {
            const toRemove = Array.isArray(ext.samples_distributed) ? ext.samples_distributed : [ext.samples_distributed || userText];
            state.formData.samplesDistributed = state.formData.samplesDistributed.filter(
              (item) => !toRemove.some((r) => String(r) && (item.toLowerCase().includes(String(r).toLowerCase()) || lowerMsg.includes(item.toLowerCase())))
            );
          }
          // Remove from Materials array
          if (lowerMsg.includes('material') || lowerMsg.includes('brochure') || lowerMsg.includes('pdf') || ext.materials_shared) {
            const toRemove = Array.isArray(ext.materials_shared) ? ext.materials_shared : [ext.materials_shared || userText];
            state.formData.materialsShared = state.formData.materialsShared.filter(
              (item) => !toRemove.some((r) => String(r) && (item.toLowerCase().includes(String(r).toLowerCase()) || lowerMsg.includes(item.toLowerCase())))
            );
          }
          // Clear text fields if explicitly asked
          if (lowerMsg.includes('topic') || lowerMsg.includes('discussion')) state.formData.topicsDiscussed = '';
          if (lowerMsg.includes('attendee')) state.formData.attendees = '';
        }

        // =================================================================
        // 3. OVERWRITE vs. APPEND MERGING LOGIC
        // =================================================================
        
        // HCP Name: If correction mode is active, OVERWRITE. Otherwise, only fill if empty!
        const incomingName = ext.hcp_name || ext.hcpName || ext.name;
        if (!isJunk(incomingName)) {
          if (isCorrection && (lowerMsg.includes('name') || lowerMsg.includes('dr') || lowerMsg.includes('doctor'))) {
            state.formData.hcpName = incomingName; // Overwrite!
          } else if (state.formData.hcpName && (lowerMsg.includes('attend') || lowerMsg.includes('also') || lowerMsg.includes('with'))) {
            const curAtt = state.formData.attendees;
            if (!curAtt.includes(incomingName)) state.formData.attendees = curAtt ? `${curAtt}, ${incomingName}` : incomingName;
          } else if (!state.formData.hcpName) {
            state.formData.hcpName = incomingName;
          }
        }

        // Attendees: Overwrite on correction, otherwise append
        const incomingAtt = ext.attendees || ext.other_attendees;
        if (!isJunk(incomingAtt)) {
          if (isCorrection && lowerMsg.includes('attendee')) {
            state.formData.attendees = incomingAtt;
          } else {
            const curAtt = state.formData.attendees;
            if (!curAtt.includes(incomingAtt)) state.formData.attendees = curAtt ? `${curAtt}, ${incomingAtt}` : incomingAtt;
          }
        }

        // Topics Discussed: Overwrite on correction, otherwise append
        const incomingTopics = ext.topics || ext.topics_discussed || ext.topicsDiscussed;
        if (!isJunk(incomingTopics)) {
          if (isCorrection && (lowerMsg.includes('topic') || lowerMsg.includes('discuss'))) {
            state.formData.topicsDiscussed = incomingTopics; // Replace text!
          } else if (!state.formData.topicsDiscussed) {
            state.formData.topicsDiscussed = incomingTopics;
          } else if (!state.formData.topicsDiscussed.toLowerCase().includes(incomingTopics.toLowerCase())) {
            state.formData.topicsDiscussed += `\n• ${incomingTopics}`;
          }
        }

        // Sentiment: Always allow explicit sentiment updates or corrections to overwrite!
        const incomingSent = ext.sentiment;
        if (!isJunk(incomingSent)) {
          if (isCorrection || lowerMsg.includes('positive') || lowerMsg.includes('negative') || lowerMsg.includes('neutral')) {
            state.formData.sentiment = incomingSent;
          } else if (incomingSent !== 'Neutral' || state.formData.sentiment === 'Neutral') {
            state.formData.sentiment = incomingSent;
          }
        }

        // Materials & Samples: If not removing, merge cleanly without duplicates
        if (!isRemoval) {
          const mat = ext.materials_shared || ext.materialsShared;
          if (mat) {
            const matList = Array.isArray(mat) ? mat : [mat];
            matList.forEach((item) => {
              const cleanItem = String(item).trim();
              if (!isJunk(cleanItem) && !state.formData.materialsShared.includes(cleanItem)) {
                state.formData.materialsShared.push(cleanItem);
              }
            });
          }

          const samp = ext.samples_distributed || ext.samplesDistributed || ext.samples;
          if (samp) {
            const sampList = Array.isArray(samp) ? samp : [samp];
            sampList.forEach((item) => {
              const cleanItem = String(item).trim();
              if (!isJunk(cleanItem) && !state.formData.samplesDistributed.includes(cleanItem)) {
                state.formData.samplesDistributed.push(cleanItem);
              }
            });
          }
        }

        // =================================================================
        // 4. CLIENT-SIDE HEURISTICS (INSTANT OVERRIDE SUPPORT)
        // =================================================================
        if (isCorrection && lowerMsg.includes('dr')) {
          const drMatch = userText.match(/(Dr\.|Doctor|Prof\.|Professor)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/i);
          if (drMatch && lowerMsg.includes('name')) state.formData.hcpName = `${drMatch[1]} ${drMatch[2]}`;
        }
        if (lowerMsg.includes('positive') || lowerMsg.includes('receptive')) state.formData.sentiment = 'Positive';
        else if (lowerMsg.includes('negative') || lowerMsg.includes('skeptical') || lowerMsg.includes('refused')) state.formData.sentiment = 'Negative';

        // =================================================================
        // 5. PARSE DYNAMIC FOLLOW-UP SUGGESTIONS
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
            
          if (dynamicSuggestions.length > 0) state.aiSuggestions = dynamicSuggestions;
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