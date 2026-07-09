import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

// Retrieve backend URL from Docker environment variables or fallback to localhost
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

// ==========================================
// ASYNC THUNKS (API CALLS)
// ==========================================

// Send unstructured chat notes to FastAPI + LangGraph Agent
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

        // ⚠️ AGGRESSIVE JUNK FILTER: Bans literal '[]', 'null', 'none', and empty strings
        const isJunk = (val) => !val || ['not provided', 'unknown', 'null', 'none', 'n/a', '', '0', '[]', "['']", '""', "''", 'empty'].includes(String(val).trim().toLowerCase());

        // =================================================================
        // 1. INTENT & FIELD MAPPING (CATCHES BOTH LOGGING AND EDITING TOOLS)
        // =================================================================
        const isCorrection = ext.is_correction || lowerMsg.includes('change') || lowerMsg.includes('actually') || lowerMsg.includes('replace') || lowerMsg.includes('instead') || lowerMsg.includes('update') || lowerMsg.includes('modify');
        const isRemoval = lowerMsg.includes('remove') || lowerMsg.includes('delete') || lowerMsg.includes("didn't") || lowerMsg.includes('did not') || lowerMsg.includes('clear') || lowerMsg.includes('take off');

        // Map both standard names AND 'updated_' edit names!
        const incomingName = ext.hcp_name || ext.hcpName || ext.name || ext.updated_hcp_name;
        const incomingAtt = ext.attendees || ext.other_attendees || ext.updated_attendees; // <--- ADDED ATTENDEES MAPPING!
        const incomingTopics = ext.topics || ext.topics_discussed || ext.topicsDiscussed || ext.updated_topics;
        const incomingSent = ext.sentiment || ext.updated_sentiment;
        const incomingOutcomes = ext.outcomes || ext.updated_outcomes || ext.updatedOutcomes;
        const incomingActions = ext.follow_up_actions || ext.followUpActions || ext.updated_follow_up_actions || ext.updatedFollowUpActions;
        const incomingMaterials = ext.materials_shared || ext.materialsShared || ext.updated_materials_shared || ext.updatedMaterialsShared;
        const incomingSamples = ext.samples_distributed || ext.samplesDistributed || ext.samples || ext.updated_samples_distributed || ext.updatedSamplesDistributed;

        // =================================================================
        // 2. DELETION / REMOVAL MODE
        // =================================================================
        if (isRemoval) {
          if (lowerMsg.includes('sample') || lowerMsg.includes('tablet') || lowerMsg.includes('alday') || incomingSamples) {
            const toRemove = Array.isArray(incomingSamples) ? incomingSamples : [incomingSamples || userText];
            state.formData.samplesDistributed = state.formData.samplesDistributed.filter(
              (item) => !toRemove.some((r) => String(r) && (item.toLowerCase().includes(String(r).toLowerCase()) || lowerMsg.includes(item.toLowerCase())))
            );
          }
          if (lowerMsg.includes('material') || lowerMsg.includes('brochure') || lowerMsg.includes('pdf') || incomingMaterials) {
            const toRemove = Array.isArray(incomingMaterials) ? incomingMaterials : [incomingMaterials || userText];
            state.formData.materialsShared = state.formData.materialsShared.filter(
              (item) => !toRemove.some((r) => String(r) && (item.toLowerCase().includes(String(r).toLowerCase()) || lowerMsg.includes(item.toLowerCase())))
            );
          }
          if (lowerMsg.includes('outcome')) state.formData.outcomes = '';
          if (lowerMsg.includes('follow up') || lowerMsg.includes('action') || lowerMsg.includes('task')) state.formData.followUpActions = '';
        }

        // =================================================================
        // 3. SMART FIELD UPDATING & MERGING
        // =================================================================
        
        // HCP Name (Handles explicit corrections like "change name to Dr. Gupta" or "change doctor to...")
        if (!isJunk(incomingName)) {
          if (isCorrection && (lowerMsg.includes('name') || lowerMsg.includes('dr') || lowerMsg.includes('doctor'))) {
            state.formData.hcpName = incomingName;
          } else if (!state.formData.hcpName) {
            state.formData.hcpName = incomingName;
          }
        }

        // Attendees (Guarantees filling without overwriting primary HCP)
        if (!isJunk(incomingAtt)) {
          if (isCorrection && lowerMsg.includes('attendee')) {
            state.formData.attendees = incomingAtt;
          } else {
            const curAtt = state.formData.attendees || '';
            if (!curAtt.toLowerCase().includes(incomingAtt.toLowerCase())) {
              state.formData.attendees = curAtt ? `${curAtt}, ${incomingAtt}` : incomingAtt;
            }
          }
        } else if (lowerMsg.includes('attend') || lowerMsg.includes('also') || lowerMsg.includes('with')) {
          // Client-side fallback: catches "Dr. Reddy also attended" if backend tool missed it
          const allDrs = [...userText.matchAll(/(Dr\.|Doctor|Prof\.|Professor)\s+([A-Z][a-zA-Z]+)/gi)];
          allDrs.forEach((match) => {
            const fullDrName = `${match[1]} ${match[2]}`;
            if (fullDrName !== state.formData.hcpName && !(state.formData.attendees || '').includes(fullDrName)) {
              state.formData.attendees = state.formData.attendees ? `${state.formData.attendees}, ${fullDrName}` : fullDrName;
            }
          });
        }

        // Topics Discussed
        if (!isJunk(incomingTopics)) {
          if (isCorrection && (lowerMsg.includes('topic') || lowerMsg.includes('discuss'))) state.formData.topicsDiscussed = incomingTopics;
          else if (!state.formData.topicsDiscussed) state.formData.topicsDiscussed = incomingTopics;
          else if (!state.formData.topicsDiscussed.toLowerCase().includes(incomingTopics.toLowerCase())) state.formData.topicsDiscussed += `\n• ${incomingTopics}`;
        }

        // Sentiment
        if (!isJunk(incomingSent)) {
          if (isCorrection || lowerMsg.includes('positive') || lowerMsg.includes('negative') || lowerMsg.includes('neutral')) {
            state.formData.sentiment = incomingSent;
          } else if (incomingSent !== 'Neutral' || state.formData.sentiment === 'Neutral') {
            state.formData.sentiment = incomingSent;
          }
        }

        // Outcomes (Agreed results)
        if (!isJunk(incomingOutcomes)) {
          if (isCorrection && lowerMsg.includes('outcome')) {
            state.formData.outcomes = incomingOutcomes; // Overwrite on correction
          } else {
            state.formData.outcomes = state.formData.outcomes ? `${state.formData.outcomes}\n• ${incomingOutcomes}` : incomingOutcomes;
          }
        } else if (lowerMsg.includes('outcome:') || lowerMsg.includes('agreed:')) {
          // Client-side heuristic: if user types "Outcome: Doctor agreed to trial", capture it!
          const match = userText.split(/(?:outcome|agreed)\s*:\s*/i)[1];
          if (match) state.formData.outcomes = state.formData.outcomes ? `${state.formData.outcomes}\n• ${match.trim()}` : match.trim();
        }

        // Follow-up Actions (Tasks)
        if (!isJunk(incomingActions)) {
          if (isCorrection && (lowerMsg.includes('action') || lowerMsg.includes('follow') || lowerMsg.includes('task'))) {
            state.formData.followUpActions = incomingActions; // Overwrite on correction
          } else {
            state.formData.followUpActions = state.formData.followUpActions ? `${state.formData.followUpActions}\n• ${incomingActions}` : incomingActions;
          }
        } else if (lowerMsg.includes('action:') || lowerMsg.includes('follow up:') || lowerMsg.includes('task:')) {
          // Client-side heuristic: if user types "Action: Send samples next week", capture it!
          const match = userText.split(/(?:action|follow up|task)\s*:\s*/i)[1];
          if (match) state.formData.followUpActions = state.formData.followUpActions ? `${state.formData.followUpActions}\n• ${match.trim()}` : match.trim();
        }

        // Materials Shared (Guarantees NO '[]' pills ever render!)
        if (!isRemoval && incomingMaterials) {
          const matList = Array.isArray(incomingMaterials) ? incomingMaterials : [incomingMaterials];
          if (isCorrection && lowerMsg.includes('material')) state.formData.materialsShared = []; // Clear before adding if correcting
          matList.forEach((item) => {
            const clean = String(item).trim();
            if (!isJunk(clean) && !state.formData.materialsShared.includes(clean)) state.formData.materialsShared.push(clean);
          });
        }

        // Samples Distributed (Guarantees NO '[]' pills ever render!)
        if (!isRemoval && incomingSamples) {
          const sampList = Array.isArray(incomingSamples) ? incomingSamples : [incomingSamples];
          if (isCorrection && lowerMsg.includes('sample')) state.formData.samplesDistributed = []; // Clear before adding if correcting
          sampList.forEach((item) => {
            const clean = String(item).trim();
            if (!isJunk(clean) && !state.formData.samplesDistributed.includes(clean)) state.formData.samplesDistributed.push(clean);
          });
        }

        // =================================================================
        // 4. PARSE HUMAN-READABLE SUGGESTIONS
        // =================================================================
        if (rawAiText.includes('SUGGESTIONS:')) {
          const parts = rawAiText.split('SUGGESTIONS:');
          const cleanChatText = parts[0].trim();
          const suggestionsText = parts[1];
          
          const dynamicSuggestions = suggestionsText
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.startsWith('+') || line.startsWith('-'))
            .map((line) => {
              // Strip out any accidental backticks or code formatting if the LLM slips up
              let cleanLine = line.replace(/`[^`]+`/g, 'the system tools').replace(/_/g, ' ');
              return cleanLine.startsWith('+') ? cleanLine : `+ ${cleanLine.substring(1).trim()}`;
            });
            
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