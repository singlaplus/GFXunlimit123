import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { getEffectiveAuthToken } from '../utils/authSession';
import { formatIndiaDateTime, formatIndiaDateTimeLocal, indiaDateTimeLocalToISOString } from '../utils/indiaTime';
import './AdminEmailScheduled.css';

const getIsDarkMode = () => typeof document !== 'undefined' && document.body.classList.contains('dark-mode');

export default function AdminEmailScheduled() {
  const [scheduled, setScheduled] = useState([]);
  const [scheduledLoading, setScheduledLoading] = useState(true);
  const [scheduledLoadError, setScheduledLoadError] = useState("");
  const [name, setName] = useState('');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [cron, setCron] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [isDark, setIsDark] = useState(getIsDarkMode);
  const [isCreating, setIsCreating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());

  const parseLocalSchedule = (value) => {
    if (!value) return null;
    const [datePart, timePart = ''] = value.split('T');
    const [year, month, day] = datePart.split('-').map(Number);
    if (!year || !month || !day) return null;
    const [hour = 9, minute = 0] = timePart.split(':').map(Number);
    return new Date(year, month - 1, day, hour || 0, minute || 0);
  };

  const formatCalendarInput = (date) => {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const formatCalendarLabel = (value) => {
    const date = parseLocalSchedule(value);
    if (!date) return 'Select date & time';
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h12',
    }).format(date);
  };

  const shiftCalendarMonth = (amount) => {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const selectCalendarDate = (day) => {
    const selected = parseLocalSchedule(scheduledAt) || new Date(new Date().setHours(9, 0, 0, 0));
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), selected.getHours(), selected.getMinutes());
    setScheduledAt(formatCalendarInput(next));
  };

  const setCalendarTimePart = (part, value) => {
    const selected = parseLocalSchedule(scheduledAt) || new Date(new Date().setHours(9, 0, 0, 0));
    const next = new Date(selected);
    const currentHour = selected.getHours();
    const currentHour12 = currentHour % 12 || 12;
    const currentMeridiem = currentHour >= 12 ? 'PM' : 'AM';
    const hour12 = part === 'hour' ? Number(value) : currentHour12;
    const minute = part === 'minute' ? Number(value) : selected.getMinutes();
    const meridiem = part === 'meridiem' ? value : currentMeridiem;
    const hour24 = (hour12 % 12) + (meridiem === 'PM' ? 12 : 0);
    next.setHours(hour24, minute);
    setScheduledAt(formatCalendarInput(next));
  };

  useEffect(() => {
    const syncTheme = () => setIsDark(getIsDarkMode());
    syncTheme();

    if (typeof document !== 'undefined') {
      const observer = new MutationObserver(syncTheme);
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return () => observer.disconnect();
    }
  }, []);

  useEffect(() => { load(); }, []);

  const load = async () => {
    try {
      setScheduledLoading(true);
      setScheduledLoadError("");
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      const res = await axios.get(`${API_BASE_URL}/admin/email/scheduled`, { headers: { Authorization: `Bearer ${token}` } });
      if (!Array.isArray(res.data)) {
        throw new Error("Scheduled emails response was invalid.");
      }
      setScheduled(res.data);
    } catch (err) {
      console.error(err);
      setScheduledLoadError(err.response?.data?.error || err.message || "Unable to load scheduled emails.");
    } finally {
      setScheduledLoading(false);
    }
  };

  const resetForm = () => {
    setName('');
    setRecipient('');
    setSubject('');
    setBody('');
    setImageUrl('');
    setCron('');
    setScheduledAt('');
    setEditingId(null);
  };

  const create = async () => {
    if (!name.trim()) {
      setFeedback('Please provide a schedule name.');
      return;
    }

    setIsCreating(true);
    setFeedback('');

    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      const scheduledInstant = scheduledAt ? indiaDateTimeLocalToISOString(scheduledAt) : null;
      if (scheduledAt && !scheduledInstant) {
        setFeedback('Please enter a valid schedule date and time in IST.');
        return;
      }
      const payloadToSend = {
        to: recipient,
        subject,
        body,
        imageUrl,
        scheduledAt: scheduledInstant || undefined,
      };

      if (editingId) {
        await axios.put(`${API_BASE_URL}/admin/email/scheduled/${editingId}`, { name, payload: payloadToSend, cron_expression: cron, next_run: scheduledInstant, active: true }, { headers: { Authorization: `Bearer ${token}` } });
        setFeedback('Schedule updated successfully.');
      } else {
        await axios.post(`${API_BASE_URL}/admin/email/scheduled`, { name, payload: payloadToSend, cron_expression: cron, next_run: scheduledInstant, active: true }, { headers: { Authorization: `Bearer ${token}` } });
        setFeedback('Schedule created successfully.');
      }

      resetForm();
      load();
    } catch (err) {
      console.error(err);
      setFeedback(editingId ? 'Failed to update the scheduled email.' : 'Failed to create the scheduled email.');
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setName(item.name || '');
    setRecipient(item.payload?.to || '');
    setSubject(item.payload?.subject || '');
    setBody(item.payload?.body || '');
    setImageUrl(item.payload?.imageUrl || '');
    setCron(item.cron_expression || '');
    setScheduledAt(item.next_run ? formatIndiaDateTimeLocal(item.next_run) : '');
    setFeedback('Editing existing schedule.');
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this scheduled email?')) return;
    setIsDeleting(true);
    setFeedback('');

    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.delete(`${API_BASE_URL}/admin/email/scheduled/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      setFeedback('Schedule deleted successfully.');
      if (editingId === id) resetForm();
      load();
    } catch (err) {
      console.error(err);
      setFeedback('Failed to delete the scheduled email.');
    } finally {
      setIsDeleting(false);
    }
  };

  const uploadImage = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setFeedback('');

    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      formData.append('image', file);
      const res = await axios.post(`${API_BASE_URL}/admin/email/scheduled/upload-image`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      setImageUrl(res.data?.url || '');
      setFeedback('Image uploaded successfully.');
    } catch (err) {
      console.error(err);
      setFeedback('Failed to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const theme = isDark
    ? {
        surface: 'rgba(15, 23, 42, 0.92)',
        panel: 'rgba(30, 41, 59, 0.82)',
        border: 'rgba(148, 163, 184, 0.24)',
        text: '#f8fafc',
        muted: '#94a3b8',
        input: 'rgba(15, 23, 42, 0.82)',
        shadow: '0 20px 45px rgba(2, 6, 23, 0.34)',
      }
    : {
        surface: '#ffffff',
        panel: '#f8fafc',
        border: '#e2e8f0',
        text: '#0f172a',
        muted: '#64748b',
        input: '#ffffff',
        shadow: '0 18px 40px rgba(15, 23, 42, 0.08)',
      };

  return (
    <div className="scheduled-email-page" style={{ color: theme.text }}>
      <div className="scheduled-email-hero">
        <div className="scheduled-email-hero__icon" style={{ background: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(25, 118, 210, 0.12)' }}>
          ⏰
        </div>
        <div className="scheduled-email-hero__copy">
          <h3 style={{ margin: 0, fontSize: '1.12rem' }}>Scheduled Emails</h3>
          <p style={{ margin: '4px 0 0', color: theme.muted, fontSize: '0.94rem' }}>Create recurring delivery jobs with a friendly cron schedule.</p>
        </div>
      </div>

      <div className="scheduled-email-form" style={{ background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
        <div className="scheduled-email-form__grid">
          <label className="scheduled-email-field" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Name</span>
            <input className="scheduled-email-control" value={name} onChange={(e) => setName(e.target.value)} placeholder="Daily newsletter digest" style={{ border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }} />
          </label>

          <label className="scheduled-email-field" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Recipient email</span>
            <input className="scheduled-email-control" type="email" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="recipient@example.com" style={{ border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }} />
          </label>

          <label className="scheduled-email-field scheduled-email-field--subject" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Subject</span>
            <input className="scheduled-email-control" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Email subject" style={{ border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }} />
          </label>

          <label className="scheduled-email-field scheduled-email-field--body" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Body</span>
            <textarea className="scheduled-email-control scheduled-email-control--body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Compose the email body" style={{ border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }} />
          </label>

          <label className="scheduled-email-field scheduled-email-field--image" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Upload image</span>
            <label className="scheduled-email-file-picker">
              <input type="file" accept="image/*" onChange={uploadImage} />
              <span className="scheduled-email-file-picker__icon" aria-hidden="true">↥</span>
              <span className="scheduled-email-file-picker__copy">
                <strong>{uploadingImage ? 'Uploading image…' : 'Choose premium image'}</strong>
                <small>PNG, JPG or WEBP</small>
              </span>
              <span className="scheduled-email-file-picker__button">Choose file</span>
            </label>
            {uploadingImage ? <span style={{ color: theme.muted, fontSize: '0.9rem' }}>Uploading image…</span> : null}
            {imageUrl ? <span style={{ color: theme.muted, fontSize: '0.9rem' }}>Stored at: {imageUrl}</span> : null}
          </label>

          <label className="scheduled-email-field scheduled-email-field--date" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Send date and time</span>
            <div className="scheduled-email-date-row">
              <div className="scheduled-email-calendar-wrap">
                <button
                  type="button"
                  className="scheduled-email-calendar-trigger"
                  aria-label="Open schedule calendar"
                  onClick={() => {
                    const selected = parseLocalSchedule(scheduledAt);
                    setCalendarMonth(selected || new Date());
                    setCalendarOpen((open) => !open);
                  }}
                  aria-expanded={calendarOpen}
                >
                  <span className="scheduled-email-calendar-trigger__icon" aria-hidden="true">
                    <span />
                  </span>
                  <span>
                    <small>Schedule for</small>
                    <strong>{formatCalendarLabel(scheduledAt)}</strong>
                  </span>
                  <span className="scheduled-email-calendar-trigger__chevron" aria-hidden="true">⌄</span>
                </button>

                {calendarOpen ? (() => {
                  const year = calendarMonth.getFullYear();
                  const month = calendarMonth.getMonth();
                  const firstDay = new Date(year, month, 1);
                  const gridStart = new Date(year, month, 1 - firstDay.getDay());
                  const days = Array.from({ length: 42 }, (_, index) => {
                    const day = new Date(gridStart);
                    day.setDate(gridStart.getDate() + index);
                    return day;
                  });
                  const selected = parseLocalSchedule(scheduledAt);
                  const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(calendarMonth);
                  const hour24 = selected ? selected.getHours() : 9;
                  const hourValue = hour24 % 12 || 12;
                  const minuteValue = selected ? selected.getMinutes() : 0;
                  const meridiem = hour24 >= 12 ? 'PM' : 'AM';

                  return (
                    <div className="scheduled-email-calendar" role="dialog" aria-label="Choose send date and time">
                      <div className="scheduled-email-calendar__header">
                        <button type="button" onClick={() => shiftCalendarMonth(-1)} aria-label="Previous month">‹</button>
                        <strong>{monthLabel}</strong>
                        <button type="button" onClick={() => shiftCalendarMonth(1)} aria-label="Next month">›</button>
                      </div>
                      <div className="scheduled-email-calendar__weekdays">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
                      </div>
                      <div className="scheduled-email-calendar__grid">
                        {days.map((day) => {
                          const isCurrentMonth = day.getMonth() === month;
                          const isSelected = selected && day.getFullYear() === selected.getFullYear() && day.getMonth() === selected.getMonth() && day.getDate() === selected.getDate();
                          const isToday = day.toDateString() === new Date().toDateString();
                          return (
                            <button
                              type="button"
                              key={day.toISOString()}
                              className={`${isCurrentMonth ? '' : 'is-muted'}${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                              onClick={() => selectCalendarDate(day)}
                            >
                              {day.getDate()}
                            </button>
                          );
                        })}
                      </div>
                      <div className="scheduled-email-calendar__footer">
                        <div className="scheduled-email-calendar__time">
                          <span className="scheduled-email-calendar__time-label">Time</span>
                          <div className="scheduled-email-calendar__time-picker" aria-label="Set send time">
                            <select className="scheduled-email-calendar__time-select" aria-label="Hour" value={hourValue} onChange={(event) => setCalendarTimePart('hour', event.target.value)}>
                              {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
                                <option key={hour} value={hour}>{String(hour).padStart(2, '0')}</option>
                              ))}
                            </select>
                            <span className="scheduled-email-calendar__time-separator">:</span>
                            <select className="scheduled-email-calendar__time-select" aria-label="Minute" value={minuteValue} onChange={(event) => setCalendarTimePart('minute', event.target.value)}>
                              {Array.from({ length: 60 }, (_, minute) => (
                                <option key={minute} value={minute}>{String(minute).padStart(2, '0')}</option>
                              ))}
                            </select>
                            <select className="scheduled-email-calendar__time-select scheduled-email-calendar__time-select--period" aria-label="AM or PM" value={meridiem} onChange={(event) => setCalendarTimePart('meridiem', event.target.value)}>
                              <option value="AM">AM</option>
                              <option value="PM">PM</option>
                            </select>
                          </div>
                        </div>
                        <button type="button" className="scheduled-email-calendar__done" onClick={() => setCalendarOpen(false)}>Done</button>
                      </div>
                    </div>
                  );
                })() : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!scheduledAt) {
                    const now = new Date();
                    now.setMinutes(now.getMinutes() + 5);
                    setScheduledAt(formatIndiaDateTimeLocal(now));
                  }
                }}
                style={{ padding: '10px 14px', borderRadius: 10, border: `1px solid ${theme.border}`, background: theme.panel, color: theme.text, cursor: 'pointer', fontWeight: 700 }}
              >
                Set time
              </button>
            </div>
          </label>

          <label className="scheduled-email-field scheduled-email-field--cron" style={{ display: 'grid', gap: 7, fontWeight: 600 }}>
            <span>Cron expression (optional)</span>
            <input className="scheduled-email-control" value={cron} onChange={(e) => setCron(e.target.value)} placeholder="* * * * *" style={{ border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }} />
          </label>

          <div className="scheduled-email-actions">
            <div className="scheduled-email-actions__buttons">
              <button className="scheduled-email-primary-button" onClick={create} disabled={isCreating} style={{ background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)', color: 'white', cursor: isCreating ? 'not-allowed' : 'pointer', opacity: isCreating ? 0.8 : 1 }}>
                {isCreating ? 'Saving…' : editingId ? 'Update schedule' : 'Create schedule'}
              </button>
              {editingId ? (
                <button onClick={resetForm} style={{ padding: '10px 16px', borderRadius: 999, border: `1px solid ${theme.border}`, background: theme.panel, color: theme.text, cursor: 'pointer', fontWeight: 700 }}>
                  Cancel
                </button>
              ) : null}
            </div>
            <span style={{ color: theme.muted, fontSize: '0.92rem' }}>Runs automatically in the background.</span>
          </div>

          {feedback ? <div style={{ padding: '10px 12px', borderRadius: 10, background: feedback.includes('successfully') ? (isDark ? 'rgba(34, 197, 94, 0.16)' : 'rgba(34, 197, 94, 0.1)') : (isDark ? 'rgba(248, 113, 113, 0.16)' : 'rgba(248, 113, 113, 0.1)'), color: feedback.includes('successfully') ? '#22c55e' : '#ef4444', fontSize: '0.93rem' }}>{feedback}</div> : null}
        </div>
      </div>

      <div className="scheduled-email-list" style={{ background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
        <h4 style={{ margin: 0 }}>Existing schedules</h4>
        {scheduledLoading ? (
          <div role="status" style={{ color: theme.muted }}>Loading scheduled emails...</div>
        ) : scheduledLoadError ? (
          <div role="alert" style={{ color: isDark ? '#fecaca' : '#991b1b' }}>
            <p>{scheduledLoadError}</p>
            <button type="button" onClick={load} disabled={scheduledLoading}>Retry</button>
          </div>
        ) : scheduled.length === 0 ? (
          <div style={{ padding: 12, borderRadius: 12, background: isDark ? 'rgba(148, 163, 184, 0.12)' : '#f8fafc', color: theme.muted }}>No scheduled emails yet.</div>
        ) : (
          <div className="scheduled-email-list__items">
            {scheduled.map((item) => (
              <div className="scheduled-email-list__item" key={item.id} style={{ border: `1px solid ${theme.border}`, background: theme.panel }}>
                <div className="scheduled-email-list__item-row">
                  <div className="scheduled-email-list__item-copy">
                    <div style={{ fontWeight: 700 }}>{item.name}</div>
                    <div style={{ marginTop: 4, color: theme.muted, fontSize: '0.9rem' }}>Next run (IST): {item.next_run ? formatIndiaDateTime(item.next_run) : 'n/a'}</div>
                  </div>
                  <div className="scheduled-email-list__item-actions">
                    <div style={{ padding: '6px 10px', borderRadius: 999, background: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(25, 118, 210, 0.1)', color: isDark ? '#7dd3fc' : '#2563eb', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      {item.cron_expression || 'manual'}
                    </div>
                    <button onClick={() => startEdit(item)} style={{ padding: '6px 10px', borderRadius: 999, border: 'none', background: '#f59e0b', color: 'white', cursor: 'pointer', fontWeight: 700 }}>Edit</button>
                    <button onClick={() => remove(item.id)} disabled={isDeleting} style={{ padding: '6px 10px', borderRadius: 999, border: 'none', background: '#ef4444', color: 'white', cursor: isDeleting ? 'not-allowed' : 'pointer', fontWeight: 700 }}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
