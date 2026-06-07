'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { checkAvailabilityAction, bookAppointmentAction } from '@/app/actions';
import WebCallButton from '@/components/WebCallButton';

// Hardcoded doctor data matching the SQL seed for display in UI
const SEEDED_DOCTORS = [
  { id: '1', name: 'Dr. Ali Khan', specialty: 'cardiology', available_days: ['Monday', 'Wednesday', 'Friday'], shift_start_time: '09:00', shift_end_time: '13:00' },
  { id: '2', name: 'Dr. Sara Ahmed', specialty: 'cardiology', available_days: ['Tuesday', 'Thursday'], shift_start_time: '14:00', shift_end_time: '18:00' },
  { id: '3', name: 'Dr. Bilal Raza', specialty: 'gastric', available_days: ['Monday', 'Tuesday', 'Wednesday'], shift_start_time: '10:00', shift_end_time: '15:00' },
  { id: '4', name: 'Dr. Maryam Malik', specialty: 'gastric', available_days: ['Thursday', 'Friday'], shift_start_time: '09:00', shift_end_time: '12:00' },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<'check' | 'book'>('check');

  // Check Availability Form State
  const [availSpecialty, setAvailSpecialty] = useState('cardiology');
  const [availDate, setAvailDate] = useState('2026-06-01'); // A Monday
  const [availTime, setAvailTime] = useState('10:00');
  const [availResult, setAvailResult] = useState<any>(null);
  const [availLoading, setAvailLoading] = useState(false);

  // Booking Form State
  const [bookDocId, setBookDocId] = useState('');
  const [bookDate, setBookDate] = useState('2026-06-01');
  const [bookTime, setBookTime] = useState('10:00');
  const [bookPhone, setBookPhone] = useState('0300-1234567');
  const [bookCNIC, setBookCNIC] = useState('42101-1234567-1');
  const [bookResult, setBookResult] = useState<any>(null);
  const [bookLoading, setBookLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const handleDemoReset = async () => {
    setResetLoading(true);
    addLog('API_CALL', '/api/demo-reset', 0, 'info', 'Triggering database reset...');
    try {
      const response = await fetch('/api/demo-reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'DUHS_PROTOTYPE_SECRET_KEY'
        }
      });
      const data = await response.json();
      if (response.ok && data.success) {
        addLog('API_CALL', '/api/demo-reset', 200, 'success', data.message || 'Database reset successfully.', data);
        setAvailResult(null);
        setBookResult(null);
      } else {
        addLog('API_CALL', '/api/demo-reset', response.status, 'error', data.error || 'Reset failed.', data);
      }
    } catch (err: any) {
      addLog('API_CALL', '/api/demo-reset', 500, 'error', `Network error during reset: ${err.message}`);
    } finally {
      setResetLoading(false);
    }
  };

  // Simulation Logs
  const [logs, setLogs] = useState<Array<{ timestamp: string; method: string; route: string; status: number; type: 'info' | 'success' | 'warning' | 'error'; message: string; details?: any }>>([]);

  useEffect(() => {
    setLogs([
      {
        timestamp: new Date().toLocaleTimeString(),
        method: 'SYSTEM',
        route: 'INITIALIZATION',
        status: 200,
        type: 'info',
        message: 'OPD Booking Prototype dashboard initialized. Supabase schema ready.'
      }
    ]);
  }, []);

  const addLog = (method: string, route: string, status: number, type: 'info' | 'success' | 'warning' | 'error', message: string, details?: any) => {
    setLogs((prev) => [
      {
        timestamp: new Date().toLocaleTimeString(),
        method,
        route,
        status,
        type,
        message,
        details
      },
      ...prev
    ]);
  };

  const handleCheckAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    setAvailLoading(true);
    setAvailResult(null);

    const payload = {
      specialty: availSpecialty,
      desired_date: availDate,
      desired_time: availTime,
    };

    addLog('SERVER_ACTION', 'checkAvailabilityAction', 0, 'info', `Invoking Server Action for ${availSpecialty}...`, payload);

    try {
      const data = await checkAvailabilityAction(payload);
      setAvailResult(data);

      if (!data.error) {
        if (data.available) {
          addLog('SERVER_ACTION', 'checkAvailabilityAction', 200, 'success', `Available! Doctor found: ${data.doctor_name} (ID: ${data.doctor_id})`, data);
          // Auto-fill booking form helper
          setBookDocId(data.doctor_id || '');
          setBookDate(data.date || '');
          setBookTime(data.time || '');
        } else {
          addLog('SERVER_ACTION', 'checkAvailabilityAction', 200, 'warning', `No direct match. Returned next 3 available slots.`, data);
        }
      } else {
        addLog('SERVER_ACTION', 'checkAvailabilityAction', 400, 'error', `Check failed: ${data.error}`, data);
      }
    } catch (err: any) {
      addLog('SERVER_ACTION', 'checkAvailabilityAction', 500, 'error', `Execution error: ${err.message}`);
    } finally {
      setAvailLoading(false);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookLoading(true);
    setBookResult(null);

    const payload = {
      doctor_id: bookDocId,
      date: bookDate,
      time: bookTime,
      phone_number: bookPhone,
      cnic: bookCNIC
    };

    addLog('SERVER_ACTION', 'bookAppointmentAction', 0, 'info', 'Invoking secure appointment booking Server Action...', { 
      ...payload, 
      phone_number: '[REDACTED FOR SECURITY LOGGING]',
      cnic: '[REDACTED FOR SECURITY LOGGING]',
      _note: 'Haq Standard logs strip plain-text PII before writing. Real payload sent contains plain text.'
    });

    try {
      const data = await bookAppointmentAction(payload);
      setBookResult(data);

      if (!data.error && data.success) {
        addLog('SERVER_ACTION', 'bookAppointmentAction', 201, 'success', `Successfully booked! Token ID: ${data.booking_details?.token_id}`, data);
      } else {
        addLog('SERVER_ACTION', 'bookAppointmentAction', 400, 'error', `Booking failed: ${data.error || 'Server error'}`, data);
      }
    } catch (err: any) {
      addLog('SERVER_ACTION', 'bookAppointmentAction', 500, 'error', `Execution error: ${err.message}`);
    } finally {
      setBookLoading(false);
    }
  };

  return (
    <div className="container">
      {/* Header */}
      <header style={{ marginBottom: '2rem', background: '#002D62', borderRadius: '12px', padding: '1.5rem 2rem', color: '#FFFFFF', boxShadow: '0 4px 6px -1px rgba(0, 45, 98, 0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            <Image 
              src="/duhs-logo.png" 
              alt="Dow University of Health Sciences Logo" 
              width={60} 
              height={60} 
              priority 
              style={{ display: 'block', height: '60px', width: 'auto' }} 
            />
            <div>
              <span className="badge" style={{ background: '#E31C3B', color: '#FFFFFF', border: 'none', marginBottom: '0.25rem', fontSize: '0.7rem', padding: '0.15rem 0.5rem', borderRadius: '4px' }}>DUHS Official OPD Portal</span>
              <h1 style={{ fontSize: '1.75rem', fontWeight: '700', letterSpacing: '-0.02em', margin: 0, color: '#FFFFFF' }}>
                Automated OPD <span style={{ color: '#E31C3B' }}>Booking Portal</span>
              </h1>
              <p style={{ color: '#E0F2FE', fontSize: '0.875rem', marginTop: '0.15rem', opacity: 0.95 }}>
                Secure Voice AI Middleman (Haq Standard Security Sandbox)
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <div className="grid">
        {/* Left Side: Forms and Controllers */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="card p-6 border border-gray-200 rounded-xl" style={{ background: '#FFFFFF', padding: '1.5rem', border: '1px solid #E5E7EB', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            <div className="flex flex-row gap-8 mb-6 border-b border-gray-200 pb-2" style={{ display: 'flex', flexDirection: 'row', gap: '2rem', marginBottom: '1.5rem', borderBottom: '1px solid #E5E7EB', paddingBottom: '0.5rem' }}>
              <button 
                className={`tab ${activeTab === 'check' ? 'active' : ''}`} 
                onClick={() => setActiveTab('check')}
                style={{
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  paddingBottom: '0.5rem',
                  color: activeTab === 'check' ? '#E31C3B' : '#4B5563',
                  borderBottom: activeTab === 'check' ? '2px solid #E31C3B' : '2px solid transparent',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                1. Check Doctor Availability
              </button>
              <button 
                className={`tab ${activeTab === 'book' ? 'active' : ''}`} 
                onClick={() => setActiveTab('book')}
                style={{
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  paddingBottom: '0.5rem',
                  color: activeTab === 'book' ? '#E31C3B' : '#4B5563',
                  borderBottom: activeTab === 'book' ? '2px solid #E31C3B' : '2px solid transparent',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                2. Book Appointment
              </button>
            </div>

            {activeTab === 'check' && (
              <form onSubmit={handleCheckAvailability}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label>Specialty</label>
                    <select 
                      className="form-select" 
                      value={availSpecialty} 
                      onChange={(e) => setAvailSpecialty(e.target.value)}
                    >
                      <option value="cardiology">Cardiology</option>
                      <option value="gastric">Gastric</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Desired Date</label>
                    <input 
                      type="date" 
                      className="form-input" 
                      value={availDate} 
                      onChange={(e) => setAvailDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Desired Time (24h Format)</label>
                  <input 
                    type="time" 
                    className="form-input" 
                    value={availTime} 
                    onChange={(e) => setAvailTime(e.target.value)}
                  />
                  <p style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
                    Tip: Try selecting dates matching Dr. Ali Khan (Mon/Wed/Fri 09:00-13:00) to find available slots.
                  </p>
                </div>

                <button type="submit" className="btn" disabled={availLoading}>
                  {availLoading ? 'Querying API...' : 'Check Availability'}
                </button>
              </form>
            )}

            {activeTab === 'book' && (
              <form onSubmit={handleBookAppointment}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label>Doctor UUID / ID</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      value={bookDocId} 
                      onChange={(e) => setBookDocId(e.target.value)}
                      placeholder="e.g. UUID from Step 1"
                    />
                  </div>
                  <div className="form-group">
                    <label>Date</label>
                    <input 
                      type="date" 
                      className="form-input" 
                      value={bookDate} 
                      onChange={(e) => setBookDate(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label>Time</label>
                    <input 
                      type="time" 
                      className="form-input" 
                      value={bookTime} 
                      onChange={(e) => setBookTime(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label>Patient Phone Number</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      value={bookPhone} 
                      onChange={(e) => setBookPhone(e.target.value)}
                      placeholder="e.g. 0300-1234567"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Patient CNIC (National ID)</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={bookCNIC} 
                    onChange={(e) => setBookCNIC(e.target.value)}
                    placeholder="e.g. 42101-1234567-1"
                  />
                  <p style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
                    * Phone and CNIC will be normalized, hashed, and stored symmetrically encrypted using pgcrypto AES-256.
                  </p>
                </div>

                <button type="submit" className="btn" disabled={bookLoading}>
                  {bookLoading ? 'Booking Appointment...' : 'Book Appointment Slot'}
                </button>
              </form>
            )}
          </div>

          {/* Response Terminal */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.1rem' }}>Webhook Response Payload (JSON)</h3>
              <span className={`badge ${
                (activeTab === 'check' ? availResult : bookResult)?.error 
                  ? 'badge-accent' 
                  : (activeTab === 'check' ? availResult : bookResult) 
                    ? 'badge-primary' 
                    : 'badge-secondary'
              }`}>
                {(activeTab === 'check' ? availResult : bookResult) ? 'Response Received' : 'Idle'}
              </span>
            </div>

            <div className="terminal">
              {activeTab === 'check' ? (
                availResult ? (
                  <pre>{JSON.stringify(availResult, null, 2)}</pre>
                ) : (
                  <span style={{ color: '#6b7280' }}>// Run Step 1 to query availability response...</span>
                )
              ) : (
                bookResult ? (
                  <pre>{JSON.stringify(bookResult, null, 2)}</pre>
                ) : (
                  <span style={{ color: '#6b7280' }}>// Run Step 2 to query booking response...</span>
                )
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Doctor Schedules and API Logging */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Active Doctor Roster */}
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>Doctor Roster (Seeded Records)</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Doctor / Specialty</th>
                    <th>Available Days</th>
                    <th>Shift</th>
                  </tr>
                </thead>
                <tbody>
                  {SEEDED_DOCTORS.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <div style={{ fontWeight: '600' }}>{doc.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{doc.specialty}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {doc.available_days.map((day) => (
                            <span key={day} className="badge badge-secondary" style={{ fontSize: '0.65rem' }}>
                              {day.substring(0, 3)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                        {doc.shift_start_time} - {doc.shift_end_time}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
        </div>
      </div>

      {/* Live Demo / Voice Assistant Calling */}
      <div className="card">
        <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>🎙️ Live Demo: Voice Receptionist Call</h3>
        <p style={{ color: 'var(--muted)', fontSize: '0.875rem', marginBottom: '1.25rem', lineHeight: '1.5' }}>
          Test the AI Voice Receptionist directly using WebRTC from your browser. Click the button below, allow microphone access, and speak with the automated DUHS assistant in Urdu or Sindhi.
        </p>
        <WebCallButton />
      </div>

      {/* Webhook Execution Logs */}
          <div className="card" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', background: '#F9FAFB', border: '1px solid #E5E7EB' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.1rem', margin: 0, color: '#002D62' }}>Live Webhook Interceptor Logs</h3>
              <button 
                onClick={handleDemoReset}
                disabled={resetLoading}
                style={{
                  background: '#E31C3B',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  opacity: resetLoading ? 0.7 : 1,
                  transition: 'background 0.2s ease',
                  boxShadow: '0 1px 2px rgba(227, 28, 59, 0.15)'
                }}
                onMouseOver={(e) => (e.currentTarget.style.background = '#C1122D')}
                onMouseOut={(e) => (e.currentTarget.style.background = '#E31C3B')}
              >
                {resetLoading ? 'Resetting...' : '🔄 Reset Demo'}
              </button>
            </div>
            <div style={{ flexGrow: 1, overflowY: 'auto', maxHeight: '400px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {logs.map((log, idx) => {
                const isErr = log.type === 'error' || log.status >= 400;
                const isSucc = log.type === 'success' || (log.status >= 200 && log.status < 300);
                const borderCol = isSucc ? '#002D62' : isErr ? '#E31C3B' : '#9CA3AF';
                const tagCol = isSucc ? '#002D62' : isErr ? '#E31C3B' : '#374151';
                
                return (
                  <div key={idx} style={{ padding: '0.75rem', background: '#FFFFFF', borderRadius: '6px', border: '1px solid #E5E7EB', borderLeft: `4px solid ${borderCol}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#6B7280', marginBottom: '0.25rem' }}>
                      <span>
                        <strong style={{ color: tagCol }}>{log.method}</strong> {log.route}
                        {log.status > 0 && <span style={{ marginLeft: '0.5rem', fontWeight: 'bold', color: tagCol }}>({log.status})</span>}
                      </span>
                      <span>{log.timestamp}</span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#374151' }}>{log.message}</div>
                    {log.details && (
                      <details style={{ marginTop: '0.5rem' }}>
                        <summary style={{ cursor: 'pointer', fontSize: '0.7rem', color: '#6B7280' }}>Payload/Metadata Details</summary>
                        <pre style={{ 
                          fontSize: '0.75rem', 
                          fontFamily: 'var(--font-mono)', 
                          background: '#111827', 
                          padding: '0.65rem', 
                          borderRadius: '4px', 
                          marginTop: '0.25rem', 
                          overflowX: 'auto', 
                          color: isErr ? '#E31C3B' : '#38BDF8' 
                        }}>
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Security Architecture Section */}
      <section className="card" style={{ marginTop: '2rem', background: '#F9FAFB', border: '1px solid #E5E7EB' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '1rem', color: '#002D62', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          🔒 Haq Standard Security & Data Hygiene Protocol
        </h2>
        
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.5rem' }}>
          <p style={{ color: '#374151', lineHeight: 1.6 }}>
            This OPD Booking System operates as a secure intermediary API protecting Patient PII. 
            Direct database access from external voice integrations (Make/n8n) is prohibited. 
            All patient records are strictly sanitized, deterministically hashed, and symmetrically encrypted.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            <div style={{ background: '#FFFFFF', padding: '1.25rem', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
              <h4 style={{ color: '#002D62', marginBottom: '0.5rem', fontWeight: '600' }}>1. Strict Input Hygiene</h4>
              <p style={{ fontSize: '0.875rem', color: '#4B5563', lineHeight: 1.5 }}>
                Phone numbers and CNICs are normalized immediately upon ingestion. Spaces, dashes, and extra chars are removed.
                Invalid formats are rejected with descriptive error responses before database queries execute.
              </p>
            </div>

            <div style={{ background: '#FFFFFF', padding: '1.25rem', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
              <h4 style={{ color: '#002D62', marginBottom: '0.5rem', fontWeight: '600' }}>2. Deterministic Blind Indexes</h4>
              <p style={{ fontSize: '0.875rem', color: '#4B5563', lineHeight: 1.5 }}>
                We generate hash representations of Phone/CNIC using HMAC-SHA256 with a secure pepper key. 
                Queries lookup matches by hash (O(1) indexing) without decrypting rows, preventing data leak exposure.
              </p>
            </div>

            <div style={{ background: '#FFFFFF', padding: '1.25rem', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
              <h4 style={{ color: '#002D62', marginBottom: '0.5rem', fontWeight: '600' }}>3. pgcrypto AES-256 at Rest</h4>
              <p style={{ fontSize: '0.875rem', color: '#4B5563', lineHeight: 1.5 }}>
                Patient columns store raw encrypted bytes (`bytea`). Symmetric encryption occurs in-database via `pgp_sym_encrypt`. 
                Keys are provided only in-session from Next.js server context, securing backups from offline compromise.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
