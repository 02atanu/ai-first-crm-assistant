import React, { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { updateFormField, appendFollowUpAction, sendChatMessage, submitStructuredLog } from '../store/interactionSlice';

export default function LogInteractionScreen() {
  const dispatch = useDispatch();
  const { formData, aiSuggestions, chatMessages, status } = useSelector((state) => state.interaction);
  const [chatInput, setChatInput] = useState('');

  const handleInputChange = (field, value) => {
    dispatch(updateFormField({ field, value }));
  };

  const handleChatSubmit = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || status === 'loading') return;
    dispatch(sendChatMessage(chatInput));
    setChatInput('');
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    dispatch(submitStructuredLog(formData));
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
      <h1 className="screen-header">Log HCP Interaction</h1>

      <div className="crm-grid-container">
        
        {/* ================= LEFT PANEL: STRUCTURED FORM ================= */}
        <form onSubmit={handleFormSubmit} className="panel-card">
          <h2 className="section-title">Interaction Details</h2>

          <div className="form-grid-2">
            <div>
              <label className="form-label">HCP Name</label>
              <input 
                required
                type="text" 
                className="form-input" 
                placeholder="Search or select HCP..."
                value={formData.hcpName}
                onChange={(e) => handleInputChange('hcpName', e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Interaction Type</label>
              <select 
                className="form-select"
                value={formData.interactionType}
                onChange={(e) => handleInputChange('interactionType', e.target.value)}
              >
                <option value="Meeting">Meeting</option>
                <option value="Virtual Call">Virtual Call</option>
                <option value="Sample Drop">Sample Drop</option>
                <option value="Email / Phone">Email / Phone</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label className="form-label">Date</label>
              <input 
                type="date" 
                className="form-input"
                value={formData.date}
                onChange={(e) => handleInputChange('date', e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Time</label>
              <input 
                type="time" 
                className="form-input"
                value={formData.time}
                onChange={(e) => handleInputChange('time', e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Attendees</label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="Enter names or search..."
              value={formData.attendees}
              onChange={(e) => handleInputChange('attendees', e.target.value)}
            />
          </div>

          <div className="form-group" style={{ position: 'relative' }}>
            <label className="form-label">Topics Discussed</label>
            <textarea 
              className="form-textarea" 
              rows="3"
              placeholder="Enter key discussion points..."
              value={formData.topicsDiscussed}
              onChange={(e) => handleInputChange('topicsDiscussed', e.target.value)}
            />
            <span style={{ position: 'absolute', bottom: '10px', right: '10px', cursor: 'pointer', color: '#64748b' }}>
              🎙️
            </span>
          </div>

          <button type="button" className="btn-voice">
            ✨ Summarize from Voice Note (Requires Consent)
          </button>

          <div className="form-group">
            <label className="form-label" style={{ marginBottom: '0.5rem' }}>
              Materials Shared / Samples Distributed
            </label>
            
            {/* Materials Shared Box */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Materials Shared</div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                  {formData.materialsShared.length > 0 ? formData.materialsShared.join(', ') : 'No materials added.'}
                </div>
              </div>
              <button type="button" className="btn-action">🔍 Search/Add</button>
            </div>

            {/* Samples Distributed Box */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Samples Distributed</div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                  {formData.samplesDistributed.length > 0 ? formData.samplesDistributed.join(', ') : 'No samples added.'}
                </div>
              </div>
              <button type="button" className="btn-action">📦 Add Sample</button>
            </div>
          </div>

          {/* Sentiment Radio Group */}
          <div className="form-group">
            <label className="form-label">Observed/Inferred HCP Sentiment</label>
            <div className="sentiment-group">
              <label className="sentiment-option">
                <input 
                  type="radio" 
                  name="sentiment" 
                  value="Positive"
                  checked={formData.sentiment === 'Positive'}
                  onChange={(e) => handleInputChange('sentiment', e.target.value)}
                /> 
                😊 Positive
              </label>
              <label className="sentiment-option">
                <input 
                  type="radio" 
                  name="sentiment" 
                  value="Neutral"
                  checked={formData.sentiment === 'Neutral'}
                  onChange={(e) => handleInputChange('sentiment', e.target.value)}
                /> 
                😐 Neutral
              </label>
              <label className="sentiment-option">
                <input 
                  type="radio" 
                  name="sentiment" 
                  value="Negative"
                  checked={formData.sentiment === 'Negative'}
                  onChange={(e) => handleInputChange('sentiment', e.target.value)}
                /> 
                ☹️ Negative
              </label>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Outcomes</label>
            <textarea 
              className="form-textarea" 
              rows="2"
              placeholder="Key outcomes or agreements..."
              value={formData.outcomes}
              onChange={(e) => handleInputChange('outcomes', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Follow-up Actions</label>
            <textarea 
              className="form-textarea" 
              rows="2"
              placeholder="Enter next steps or tasks..."
              value={formData.followUpActions}
              onChange={(e) => handleInputChange('followUpActions', e.target.value)}
            />
          </div>

          {/* AI Suggested Follow-ups */}
          <div style={{ marginBottom: '1.5rem' }}>
            <label className="form-label" style={{ color: '#334155' }}>AI Suggested Follow-ups:</label>
            <ul className="ai-suggestions-list">
              {aiSuggestions.map((suggestion, index) => (
                <li key={index}>
                  <span 
                    className="ai-suggestion-link"
                    onClick={() => dispatch(appendFollowUpAction(suggestion))}
                    title="Click to append to Follow-up Actions"
                  >
                    {suggestion}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <button 
            type="submit" 
            style={{ background: '#0f172a', color: '#fff', padding: '0.75rem 1.5rem', borderRadius: '0.375rem', fontWeight: 600, border: 'none', cursor: 'pointer' }}
          >
            Save Interaction Log
          </button>
        </form>

        {/* ================= RIGHT PANEL: AI ASSISTANT ================= */}
        <div className="panel-card ai-sidebar">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: '#2563eb', fontSize: '0.95rem' }}>
              <span>🤖 AI Assistant</span>
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '1rem' }}>
              Log interaction via chat
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {chatMessages.map((msg, idx) => (
              <div 
                key={idx} 
                className="chat-bubble-ai"
                style={{
                  background: msg.sender === 'user' ? '#f1f5f9' : '#ffffff',
                  borderColor: msg.sender === 'user' ? '#cbd5e1' : '#e2e8f0',
                  color: msg.sender === 'user' ? '#1e293b' : '#475569'
                }}
              >
                {msg.text}
              </div>
            ))}
            {status === 'loading' && (
              <div className="chat-bubble-ai" style={{ fontStyle: 'italic', color: '#64748b', background: '#f8fafc' }}>
                ⏳ LangGraph Agent is processing tools and database records...
              </div>
            )}
          </div>

          <form onSubmit={handleChatSubmit} className="chat-input-container">
            <input 
              type="text" 
              className="form-input" 
              placeholder="Describe interaction..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={status === 'loading'}
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-log-chat" disabled={status === 'loading'}>
              ▲ Log
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}