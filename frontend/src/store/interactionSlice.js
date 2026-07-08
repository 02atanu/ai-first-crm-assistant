import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

// Retrieve backend URL from Docker environment variables or fallback to localhost
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

// Async Thunk: Send chat notes to FastAPI + LangGraph Agent
export const sendChatMessage = createAsyncThunk(
  'interaction/sendChatMessage',
  async (messageText, { rejectWithValue }) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/chat-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: messageText, thread_id: 'field-rep-1' }),
      });
      if (!response.ok) throw new Error('Network response was not ok');
      const data = await response.json();
      return { userMsg: messageText, aiMsg: data.agent_response };
    } catch (error) {
      return rejectWithValue(error.message || 'Failed to connect to LangGraph AI Agent');
    }
  }
);

// Async Thunk: Submit structured form directly to database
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
      const cleanSuggestion = action.payload.replace('- ', '').trim();
      state.formData.followUpActions = current
        ? `${current}\n• ${cleanSuggestion}`
        : `• ${cleanSuggestion}`;
    },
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
        state.chatMessages.push({ sender: 'ai', text: action.payload.aiMsg });
        
        // Simple heuristic to auto-update UI sentiment if AI detects it
        const lowerMsg = action.payload.userMsg.toLowerCase();
        if (lowerMsg.includes('positive') || lowerMsg.includes('great') || lowerMsg.includes('happy')) {
          state.formData.sentiment = 'Positive';
        } else if (lowerMsg.includes('negative') || lowerMsg.includes('skeptical') || lowerMsg.includes('concerned')) {
          state.formData.sentiment = 'Negative';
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

export const { updateFormField, appendFollowUpAction, resetForm } = interactionSlice.actions;
export default interactionSlice.reducer;