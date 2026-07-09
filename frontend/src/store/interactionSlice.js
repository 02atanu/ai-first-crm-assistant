import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

// Retrieve backend URL from Docker environment variables or fallback to localhost
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

// ==========================================
// TIME-TRAVEL SNAPSHOT HELPER
// ==========================================
// Creates a clean deep-copy snapshot of the screen state before any changes occur
const captureSnapshot = (state) => {
  return JSON.parse(JSON.stringify({
    formData: state.formData,
    chatMessages: state.chatMessages,
    aiSuggestions: state.aiSuggestions,
  }));
};

// ==========================================
// ASYNC THUNKS (API CALLS)
// ==========================================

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
        extractedData: data.extracted_data || {} 
      };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to connect to LangGraph AI Agent');
    }
  }
);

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
  // ⚠️ THE TIME-TRAVEL MEMORY BANKS
  history: {
    past: [],
    future: [],
  },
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
    updateFormField: (state, action) => {
      const { field, value } = action.payload;
      state.formData[field] = value;
    },
    
    appendFollowUpAction: (state, action) => {
      const current = state.formData.followUpActions;
      const cleanSuggestion = action.payload.replace(/^[\+\-]\s*/, '').trim();
      state.formData.followUpActions = current
        ? `${current}\n• ${cleanSuggestion}`
        : `• ${cleanSuggestion}`;
    },
    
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
    
    resetForm: (state) => {
      state.formData = initialState.formData;
      state.history = { past: [], future: [] };
    },

    // ==========================================
    // ⚠️ TIME-TRAVEL REDUCERS (UNDO & REDO)
    // ==========================================
    undo: (state) => {
      if (state.history.past.length > 0) {
        state.history.future.push(captureSnapshot(state));
        const previousState = state.history.past.pop();
        state.formData = previousState.formData;
        state.chatMessages = previousState.chatMessages;
        state.aiSuggestions = previousState.aiSuggestions;
      }
    },
    redo: (state) => {
      if (state.history.future.length > 0) {
        state.history.past.push(captureSnapshot(state));
        const nextState = state.history.future.pop();
        state.formData = nextState.formData;
        state.chatMessages = nextState.chatMessages;
        state.aiSuggestions = nextState.aiSuggestions;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // ⚠️ TAKES A SNAPSHOT RIGHT BEFORE THE AI CHANGES THE SCREEN!
      .addCase(sendChatMessage.pending, (state) => {
        state.status = 'loading';
        state.history.past.push(captureSnapshot(state));
        state.history.future = []; // Clear redo stack on new action
      })
      .addCase(sendChatMessage.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.chatMessages.push({ sender: 'user', text: action.payload.userMsg });
        
        const rawAiText = action.payload.aiMsg;
        const ext = action.payload.extractedData || {};
        const userText = action.payload.userMsg;
        const lowerMsg = userText.toLowerCase();

        const isJunk = (val) => !val || ['not provided', 'unknown', 'null', 'none', 'n/a', '', '0', '[]', "['']", '""', "''", 'empty'].includes(String(val).trim().toLowerCase());

        // =================================================================
        // 1. UNIVERSAL PARAMETER MAPPING (Catches all LangGraph Tools!)
        // =================================================================
        const isCorrection = ext.is_correction || lowerMsg.includes('change') || lowerMsg.includes('actually') || lowerMsg.includes('replace') || lowerMsg.includes('instead') || lowerMsg.includes('update') || lowerMsg.includes('modify');
        const isRemoval = lowerMsg.includes('remove') || lowerMsg.includes('delete') || lowerMsg.includes("didn't") || lowerMsg.includes('did not') || lowerMsg.includes('clear') || lowerMsg.includes('take off');

        const incomingName = ext.hcp_name || ext.hcpName || ext.name || ext.updated_hcp_name;
        const incomingAtt = ext.attendees || ext.other_attendees || ext.updated_attendees;
        const incomingTopics = ext.topics || ext.topics_discussed || ext.topicsDiscussed || ext.updated_topics || ext.agenda;
        const incomingSent = ext.sentiment || ext.updated_sentiment;
        const incomingOutcomes = ext.outcomes || ext.updated_outcomes || ext.updatedOutcomes;
        
        // CATCHES SCHEDULE_FOLLOW_UP_TOOL OUTPUTS! (task, agenda, date, time)
        const incomingActions = ext.follow_up_actions || ext.followUpActions || ext.updated_follow_up_actions || ext.updatedFollowUpActions || ext.task || ext.follow_up_task || ext.notes;
        
        // CATCHES ALL SAMPLE / MATERIAL VARIATIONS!
        const incomingMaterials = ext.materials_shared || ext.materialsShared || ext.updated_materials_shared || ext.updatedMaterialsShared || ext.brochures || ext.collateral;
        const incomingSamples = ext.samples_distributed || ext.samplesDistributed || ext.samples || ext.updated_samples_distributed || ext.updatedSamplesDistributed || ext.drug_samples;

        // =================================================================
        // 2. SWAP / REPLACE MODE
        // =================================================================
        const swapMatch = userText.match(/(?:change|replace|switch)\s+([a-zA-Z0-9\s]+?)\s+(?:to|with|for)\s+([a-zA-Z0-9\s]+)/i);
        if (swapMatch) {
          const oldItem = swapMatch[1].trim().toLowerCase();
          const newItem = swapMatch[2].trim();
          
          state.formData.samplesDistributed = state.formData.samplesDistributed.filter(
            (item) => !item.toLowerCase().includes(oldItem)
          );
          if (!isJunk(newItem) && !state.formData.samplesDistributed.includes(newItem)) {
            state.formData.samplesDistributed.push(newItem);
          }
          if (state.formData.topicsDiscussed) {
            const regex = new RegExp(oldItem, 'gi');
            state.formData.topicsDiscussed = state.formData.topicsDiscussed.replace(regex, newItem);
          }
        }

        // =================================================================
        // 3. DELETION / REMOVAL MODE
        // =================================================================
        if (isRemoval && !swapMatch) {
          if (lowerMsg.includes('sample') || lowerMsg.includes('tablet') || lowerMsg.includes('alday') || lowerMsg.includes('dolo') || incomingSamples) {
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
        }

        // =================================================================
        // 4. SMART FIELD UPDATING & MERGING
        // =================================================================
        
        // HCP Name
        if (!isJunk(incomingName) && !incomingName.toLowerCase().includes('alday') && !incomingName.toLowerCase().includes('dolo')) {
          if (isCorrection && (lowerMsg.includes('name') || lowerMsg.includes('dr') || lowerMsg.includes('doctor'))) {
            state.formData.hcpName = incomingName;
          } else if (!state.formData.hcpName) {
            state.formData.hcpName = incomingName;
          }
        }

        // Attendees
        if (!isJunk(incomingAtt)) {
          if (isCorrection && lowerMsg.includes('attendee')) {
            state.formData.attendees = incomingAtt;
          } else {
            const curAtt = state.formData.attendees || '';
            if (!curAtt.toLowerCase().includes(incomingAtt.toLowerCase())) {
              state.formData.attendees = curAtt ? `${curAtt}, ${incomingAtt}` : incomingAtt;
            }
          }
        }

        // Topics Discussed
        if (!isJunk(incomingTopics) && !swapMatch) {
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

        // Outcomes
        if (!isJunk(incomingOutcomes)) {
          if (isCorrection && lowerMsg.includes('outcome')) state.formData.outcomes = incomingOutcomes;
          else state.formData.outcomes = state.formData.outcomes ? `${state.formData.outcomes}\n• ${incomingOutcomes}` : incomingOutcomes;
        }

        // Follow-up Actions (Now catches schedule_follow_up_tool date & time!)
        if (!isJunk(incomingActions)) {
          if (isCorrection && (lowerMsg.includes('action') || lowerMsg.includes('follow') || lowerMsg.includes('task'))) {
            state.formData.followUpActions = incomingActions;
          } else {
            state.formData.followUpActions = state.formData.followUpActions ? `${state.formData.followUpActions}\n• ${incomingActions}` : `• ${incomingActions}`;
          }
        } else if (ext.date && ext.time) {
          // If scheduling tool sent date/time without a task string:
          const schedMsg = `• Scheduled follow-up meeting on ${ext.date} at ${ext.time}`;
          state.formData.followUpActions = state.formData.followUpActions ? `${state.formData.followUpActions}\n${schedMsg}` : schedMsg;
        } else if (lowerMsg.includes('schedule') || lowerMsg.includes('follow up') || lowerMsg.includes('action:')) {
          // Client-side heuristic fallback for scheduling
          if (lowerMsg.includes('tuesday') || lowerMsg.includes('next week') || lowerMsg.includes('tomorrow')) {
            const fallbackMsg = `• Follow up with doctor regarding clinical safety data`;
            if (!state.formData.followUpActions.includes(fallbackMsg)) {
              state.formData.followUpActions = state.formData.followUpActions ? `${state.formData.followUpActions}\n${fallbackMsg}` : fallbackMsg;
            }
          }
        }

        // Materials Shared
        if (!isRemoval && !swapMatch && incomingMaterials) {
          const matList = Array.isArray(incomingMaterials) ? incomingMaterials : [incomingMaterials];
          if (isCorrection && lowerMsg.includes('material')) state.formData.materialsShared = [];
          matList.forEach((item) => {
            const clean = String(item).trim();
            if (!isJunk(clean) && !state.formData.materialsShared.includes(clean)) state.formData.materialsShared.push(clean);
          });
        }

        // Samples Distributed
        if (!isRemoval && !swapMatch && incomingSamples) {
          const sampList = Array.isArray(incomingSamples) ? incomingSamples : [incomingSamples];
          if (isCorrection && lowerMsg.includes('sample')) state.formData.samplesDistributed = [];
          sampList.forEach((item) => {
            const clean = String(item).trim();
            if (!isJunk(clean) && !state.formData.samplesDistributed.includes(clean) && !clean.toLowerCase().includes('dolo')) {
              state.formData.samplesDistributed.push(clean);
            }
          });
        }

        // =================================================================
        // 5. CLIENT-SIDE DEMO PHARMACEUTICAL KEYWORD FALLBACK
        // =================================================================
        // Guarantees that if you type any demo drug name, it pops up as a sample tag even if AI is slow!
        if (!isRemoval && !swapMatch) {
          const demoDrugs = ['alday', 'cardioplus', 'oncoboost', 'glucovance', 'dermaid'];
          demoDrugs.forEach((drug) => {
            if (lowerMsg.includes(drug)) {
              // Capitalize first letter for display
              const cleanName = drug.charAt(0).toUpperCase() + drug.slice(1);
              const alreadyExists = state.formData.samplesDistributed.some((s) => s.toLowerCase().includes(drug));
              if (!alreadyExists && !state.formData.hcpName.toLowerCase().includes(drug)) {
                // Try to extract quantity if typed (e.g., "3 boxes of Alday")
                const qtyMatch = userText.match(new RegExp(`(\\d+\\s*(?:boxes|packs|samples|tablets)?\\s*(?:of\\s*)?${drug}[a-zA-Z0-9\\s]*)`, 'i'));
                const tagText = qtyMatch ? qtyMatch[0].trim() : `${cleanName} samples`;
                state.formData.samplesDistributed.push(tagText);
              }
            }
          });
        }

        // =================================================================
        // 6. PARSE HUMAN-READABLE SUGGESTIONS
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
      .addCase(submitStructuredLog.fulfilled, (state) => {
        state.status = 'succeeded';
        alert('SUCCESS: Structured HCP interaction saved to database!');
      });
  },
});

// ⚠️ NOTICE: undo and redo are now exported right here!
export const { 
  updateFormField, 
  appendFollowUpAction, 
  addMaterial, 
  removeMaterial, 
  addSample, 
  removeSample, 
  resetForm,
  undo,
  redo
} = interactionSlice.actions;

export default interactionSlice.reducer;