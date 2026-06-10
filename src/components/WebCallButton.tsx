'use client';

import { useState, useEffect, useRef } from 'react';

interface SpeechBubble {
  sender: 'ai' | 'patient' | 'system';
  textUrdu: string;
  textRoman: string;
}

export default function WebCallButton() {
  const [isCalling, setIsCalling] = useState(false);
  const [callStatus, setCallStatus] = useState<'idle' | 'fetching' | 'connecting' | 'active' | 'ended' | 'error'>('idle');
  const [apiError, setApiError] = useState<string | null>(null);
  
  // Real-time dialogue bubbles for display
  const [chatLog, setChatLog] = useState<SpeechBubble[]>([]);

  const retellClientRef = useRef<any>(null);
  
  // Pre-fetching tokens to ensure synchronous mobile audio gesture activation
  const prefetchedTokenRef = useRef<string | null>(null);

  const prefetchToken = async () => {
    try {
      const response = await fetch('/api/create-web-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const data = await response.json();
      if (response.ok && data.access_token) {
        prefetchedTokenRef.current = data.access_token;
        console.log('Retell WebRTC token pre-fetched successfully.');
      } else {
        prefetchedTokenRef.current = null;
        console.warn('Retell pre-fetch failed:', data);
      }
    } catch (e) {
      prefetchedTokenRef.current = null;
      console.error('Failed to pre-fetch Retell WebRTC token:', e);
    }
  };

  // Load Retell WebClient SDK & setup event listeners
  useEffect(() => {
    if (typeof window !== 'undefined') {
      import('retell-client-js-sdk')
        .then((module) => {
          const client = new module.RetellWebClient();
          retellClientRef.current = client;

          // Event Listeners for real Retell WebRTC sessions
          client.on('call_started', () => {
            setCallStatus('active');
            setIsCalling(true);
            setChatLog([{ sender: 'system', textUrdu: 'لائیو کال کنیکٹ ہو گئی ہے۔', textRoman: 'Live WebRTC Call Connected.' }]);
          });

          client.on('call_ended', () => {
            setCallStatus('ended');
            setIsCalling(false);
            // Fetch next token
            prefetchToken();
          });

          client.on('error', (err: any) => {
            console.error('Retell WebRTC client error:', err);
            setApiError(err.message || 'Connection lost.');
            setCallStatus('error');
            setIsCalling(false);
            // Fetch next token
            prefetchToken();
          });

          client.on('update', (update: any) => {
            console.log('Retell WebRTC update event:', update);
            let transcriptArray = null;
            if (update && Array.isArray(update.transcript)) {
              transcriptArray = update.transcript;
            } else if (update && update.update && Array.isArray(update.update.transcript)) {
              transcriptArray = update.update.transcript;
            }

            if (transcriptArray) {
              const newBubbles: SpeechBubble[] = transcriptArray.map((msg: any) => {
                const isAgent = msg.role === 'agent' || msg.role === 'assistant';
                return {
                  sender: isAgent ? 'ai' : 'patient',
                  textUrdu: msg.content || '',
                  textRoman: ''
                };
              });
              setChatLog(newBubbles);
            }
          });
        })
        .catch((err) => {
          console.error('Failed to load Retell Web Client SDK:', err);
        });

      // Prefetch on load
      prefetchToken();
    }
  }, []);

  const handleStartCall = async () => {
    try {
      setApiError(null);
      setChatLog([]);

      // Check if we have a pre-fetched real Retell token ready
      if (prefetchedTokenRef.current) {
        console.log('Starting live Retell WebRTC call with pre-fetched token...');
        setIsCalling(true);
        setCallStatus('connecting');
        
        if (retellClientRef.current) {
          await retellClientRef.current.startCall({
            accessToken: prefetchedTokenRef.current,
          });
          // Clear token ref since it is used
          prefetchedTokenRef.current = null;
        }
        return;
      }

      setCallStatus('fetching');
      setIsCalling(true);
      
      const response = await fetch('/api/create-web-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to start WebRTC session');
      }

      if (data.access_token) {
        console.log('Starting live Retell WebRTC call (on-the-fly token)...');
        setCallStatus('connecting');
        if (retellClientRef.current) {
          await retellClientRef.current.startCall({
            accessToken: data.access_token,
          });
        }
      } else {
        throw new Error('No access token returned from Retell API proxy');
      }

    } catch (err: any) {
      console.error('Start call error:', err);
      setApiError(err.message || 'Failed to initialize calling session.');
      setCallStatus('error');
      setIsCalling(false);
    }
  };

  const handleEndCall = () => {
    if (retellClientRef.current) {
      retellClientRef.current.stopCall();
    }
    
    setCallStatus('ended');
    setIsCalling(false);
    // Prefetch fresh token for next call
    prefetchToken();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
        {/* Dynamic microphone button */}
        {!isCalling ? (
          <button 
            onClick={handleStartCall}
            className="btn"
            disabled={callStatus === 'fetching' || callStatus === 'connecting'}
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.75rem',
              width: 'auto',
              minWidth: '260px',
              padding: '0.9rem 1.75rem',
              boxShadow: '0 4px 20px rgba(16, 185, 129, 0.4)',
              transition: 'all 0.3s ease',
              borderRadius: '9999px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: '600'
            }}
          >
            {callStatus === 'fetching' || callStatus === 'connecting' ? (
              <>
                <svg className="animate-spin" style={{ width: '18px', height: '18px', animation: 'spin 1s linear infinite' }} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" style={{ opacity: 0.25 }}></circle>
                  <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                <span>Connecting Agent...</span>
              </>
            ) : (
              <>
                {/* Microphone Icon */}
                <svg style={{ width: '20px', height: '20px' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path>
                </svg>
                <span>Call Voice AI Receptionist</span>
              </>
            )}
          </button>
        ) : (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button 
              onClick={handleEndCall}
              className="btn"
              style={{
                background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.75rem',
                width: 'auto',
                minWidth: '180px',
                padding: '0.9rem 1.5rem',
                boxShadow: '0 4px 20px rgba(239, 68, 68, 0.4)',
                transition: 'all 0.3s ease',
                borderRadius: '9999px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              {/* Hangup Icon */}
              <svg style={{ width: '20px', height: '20px', transform: 'rotate(135deg)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"></path>
              </svg>
              <span>Disconnect</span>
            </button>

            {/* Indication that mic is active in WebRTC */}
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#10b981',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                minWidth: '180px',
                padding: '0.9rem 1.5rem',
                borderRadius: '9999px',
                fontWeight: '600',
                fontSize: '0.9rem'
              }}
            >
              🎙️ Mic Active (بولیں)
            </div>
          </div>
        )}

        {/* Dynamic status indicators */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            backgroundColor: isCalling ? '#10b981' : callStatus === 'fetching' || callStatus === 'connecting' ? '#e31c3b' : 'rgba(0,0,0,0.15)',
            boxShadow: isCalling ? '0 0 10px #10b981' : 'none',
            animation: isCalling ? 'pulse-glow 1.5s infinite' : 'none'
          }}></div>
          <span style={{ fontSize: '0.9rem', fontWeight: '500', color: '#4B5563' }}>
            {callStatus === 'idle' && 'Microphone Ready (Urdu)'}
            {callStatus === 'fetching' && 'Initializing Call Session...'}
            {callStatus === 'connecting' && 'Connecting Voice Agent Session...'}
            {callStatus === 'active' && 'Call Connected (Live WebRTC)'}
            {callStatus === 'ended' && 'Call Disconnected'}
            {callStatus === 'error' && `Error: ${apiError}`}
          </span>
        </div>
      </div>

      <style jsx global>{`
        @keyframes pulse-glow {
          0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4); }
          70% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
          100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }
        @keyframes pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.02); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Interactive Chat Display */}
      {isCalling && (
        <div style={{
          background: '#090D16',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '1.25rem',
          color: '#e0f2fe',
          fontFamily: 'var(--font-sans)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxShadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.5)',
          maxHeight: '400px',
          overflowY: 'auto'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#E31C3B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>Voice Agent Dialogue Log (Urdu/Sindhi)</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#10b981' }}>
              <span style={{ width: '6px', height: '6px', backgroundColor: '#10b981', borderRadius: '50%', display: 'inline-block' }}></span>
              Mic Active
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {chatLog.map((bubble, i) => (
              <div 
                key={i} 
                style={{ 
                  display: 'flex', 
                  flexDirection: 'column',
                  alignItems: bubble.sender === 'ai' ? 'flex-start' : bubble.sender === 'patient' ? 'flex-end' : 'center',
                  width: '100%'
                }}
              >
                {bubble.sender !== 'system' ? (
                  <div style={{
                    maxWidth: '85%',
                    background: bubble.sender === 'ai' ? '#1E293B' : '#002D62',
                    padding: '0.65rem 1rem',
                    borderRadius: '8px',
                    borderLeft: bubble.sender === 'ai' ? '3px solid #E31C3B' : '3px solid #10b981',
                    textAlign: bubble.sender === 'ai' ? 'left' : 'right'
                  }}>
                    <div style={{ fontSize: '0.65rem', color: '#9CA3AF', marginBottom: '0.15rem' }}>
                      {bubble.sender === 'ai' ? 'Receptionist (AI)' : 'Patient (You)'}
                    </div>
                    {bubble.textUrdu && (
                      <div dir="rtl" style={{ fontSize: '1.1rem', fontWeight: '500', color: '#FFFFFF', fontFamily: 'Noto Naskh Arabic, system-ui', lineHeight: '1.6' }}>
                        {bubble.textUrdu}
                      </div>
                    )}
                    {bubble.textRoman && (
                      <div style={{ fontSize: '0.85rem', color: '#93C5FD', marginTop: '0.25rem', fontStyle: 'italic' }}>
                        {bubble.textRoman}
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.75rem', color: '#9CA3AF', background: '#374151', padding: '0.25rem 0.75rem', borderRadius: '4px' }}>
                    {bubble.textRoman || bubble.textUrdu}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
