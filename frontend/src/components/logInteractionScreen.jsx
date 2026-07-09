import React, { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { 
  updateFormField, 
  appendFollowUpAction, 
  sendChatMessage, 
  submitStructuredLog,
  addMaterial,
  removeMaterial,
  addSample,
  removeSample,
  undo, // <--- 1. ADDED UNDO ACTION
  redo  // <--- 1. ADDED REDO ACTION
} from '../store/interactionSlice';

export default function LogInteractionScreen() {
  const dispatch = useDispatch();
  
  // 2. EXTRACTED HISTORY (PAST & FUTURE) FROM REDUX STATE
  const { formData, aiSuggestions, chatMessages, status, history } = useSelector((state) => state.interaction);
  const { past = [], future = [] } = history || {};
  
  const [chatInput, setChatInput] = useState('');
  // Local state for toggling form item inputs
  const [showMaterialInput, setShowMaterialInput] = useState(false);
  const [materialText, setMaterialText] = useState('');
  const [showSampleInput, setShowSampleInput] = useState(false);
  const [sampleText, setSampleText] = useState('');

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

  const handleAddMaterial = () => {
    if (materialText.trim()) {
      dispatch(addMaterial(materialText.trim()));
      setMaterialText('');
      setShowMaterialInput(false);
    }
  };

  const handleAddSample = () => {
    if (sampleText.trim()) {
      dispatch(addSample(sampleText.trim()));
      setSampleText('');
      setShowSampleInput(false);
    }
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

          {/* ================= INTERACTIVE MATERIALS & SAMPLES SECTION ================= */}
          <div className="form-group">
            <label className="form-label" style={{ marginBottom: '0.5rem' }}>
              Materials Shared / Samples Distributed
            </label>
            
            {/* Materials Shared Box */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Materials Shared</div>
                <button 
                  type="button" 
                  className="btn-action"
                  onClick={() => setShowMaterialInput(!showMaterialInput)}
                >
                  🔍 Search/Add
                </button>
              </div>

              {/* Render added materials as tag pills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: showMaterialInput ? '0.5rem' : '0' }}>
                {formData.materialsShared.length > 0 ? (
                  formData.materialsShared.map((item, idx) => (
                    <span key={idx} style={{ background: '#e2e8f0', color: '#1e293b', fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 500 }}>
                      {item}
                      <button type="button" onClick={() => dispatch(removeMaterial(item))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 'bold', color: '#64748b' }}>×</button>
                    </span>
                  ))
                ) : (
                  !showMaterialInput && <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>No materials added.</div>
                )}
              </div>

              {/* Toggleable input for adding new materials */}
              {showMaterialInput && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g., OncoBoost Phase III Brochure" 
                    value={materialText} 
                    onChange={(e) => setMaterialText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddMaterial())}
                    style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem' }}
                  />
                  <button type="button" onClick={handleAddMaterial} style={{ background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '0.375rem', padding: '0 0.75rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Add</button>
                </div>
              )}
            </div>

            {/* Samples Distributed Box */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Samples Distributed</div>
                <button 
                  type="button" 
                  className="btn-action"
                  onClick={() => setShowSampleInput(!showSampleInput)}
                >
                  📦 Add Sample
                </button>
              </div>

              {/* Render added samples as tag pills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: showSampleInput ? '0.5rem' : '0' }}>
                {formData.samplesDistributed.length > 0 ? (
                  formData.samplesDistributed.map((item, idx) => (
                    <span key={idx} style={{ background: '#dbeafe', color: '#1e40af', fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 500 }}>
                      {item}
                      <button type="button" onClick={() => dispatch(removeSample(item))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 'bold', color: '#3b82f6' }}>×</button>
                    </span>
                  ))
                ) : (
                  !showSampleInput && <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>No samples added.</div>
                )}
              </div>

              {/* Toggleable input for adding new samples */}
              {showSampleInput && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g., 5 Boxes CardioPlus 10mg" 
                    value={sampleText} 
                    onChange={(e) => setSampleText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddSample())}
                    style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem' }}
                  />
                  <button type="button" onClick={handleAddSample} style={{ background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '0.375rem', padding: '0 0.75rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Add</button>
                </div>
              )}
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
          
          {/* 3. UPDATED HEADER WITH UNDO & REDO CONTROLS */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: '#2563eb', fontSize: '0.95rem' }}>
                <span>🤖 AI Assistant</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Log interaction via chat
              </div>
            </div>

            {/* TIME TRAVEL CONTROLS */}
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={() => dispatch(undo())}
                disabled={past.length === 0}
                style={{
                  padding: '0.25rem 0.5rem',
                  borderRadius: '0.375rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: past.length === 0 ? '#f8fafc' : '#ffffff',
                  color: past.length === 0 ? '#94a3b8' : '#334155',
                  cursor: past.length === 0 ? 'not-allowed' : 'pointer',
                  fontWeight: '600',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  transition: 'all 0.15s ease'
                }}
                title="Undo last chat turn"
              >
                ↩️ Undo
              </button>
              <button
                type="button"
                onClick={() => dispatch(redo())}
                disabled={future.length === 0}
                style={{
                  padding: '0.25rem 0.5rem',
                  borderRadius: '0.375rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: future.length === 0 ? '#f8fafc' : '#ffffff',
                  color: future.length === 0 ? '#94a3b8' : '#334155',
                  cursor: future.length === 0 ? 'not-allowed' : 'pointer',
                  fontWeight: '600',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  transition: 'all 0.15s ease'
                }}
                title="Redo chat turn"
              >
                Redo ↪️
              </button>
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