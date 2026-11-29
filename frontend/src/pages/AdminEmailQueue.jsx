import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { getEffectiveAuthToken } from '../utils/authSession';
import { formatIndiaDateTime } from '../utils/indiaTime';


const getIsDarkMode = () => typeof document !== 'undefined' && document.body.classList.contains('dark-mode');

export default function AdminEmailQueue() {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [isDark, setIsDark] = useState(getIsDarkMode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [pendingItems, setPendingItems] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editDraft, setEditDraft] = useState({ to: '', subject: '', body: '' });
  const [queueAction, setQueueAction] = useState(null);
  const [queueActionFeedback, setQueueActionFeedback] = useState('');

  useEffect(() => {
    const syncTheme = () => setIsDark(getIsDarkMode());
    syncTheme();

    if (typeof document !== 'undefined') {
      const observer = new MutationObserver(syncTheme);
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return () => observer.disconnect();
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, []);

  const loadQueue = async () => {
    try {
      setLoadingQueue(true);
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      const response = await axios.get(`${API_BASE_URL}/admin/email/queue`, { headers: { Authorization: `Bearer ${token}` } });
      setPendingItems(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      console.error(err);
      setPendingItems([]);
    } finally {
      setLoadingQueue(false);
    }
  };

  const send = async () => {
    if (!to.trim() || !subject.trim() || !body.trim()) {
      setFeedback('Please complete all fields before enqueueing.');
      return;
    }

    setIsSubmitting(true);
    setFeedback('');

    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.post(`${API_BASE_URL}/admin/email/enqueue`, { to, subject, body }, { headers: { Authorization: `Bearer ${token}` } });
      setFeedback('Email queued successfully.');
      setTo('');
      setSubject('');
      setBody('');
      await loadQueue();
    } catch (err) {
      console.error(err);
      setFeedback('Unable to enqueue the email right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditingItem = (item) => {
    setEditingItemId(item.id);
    setEditDraft({
      to: item.recipient || '',
      subject: item.subject === '(No subject)' ? '' : item.subject || '',
      body: item.body || ''
    });
    setQueueActionFeedback('');
  };

  const cancelEditingItem = () => {
    setEditingItemId(null);
    setEditDraft({ to: '', subject: '', body: '' });
    setQueueActionFeedback('');
  };

  const saveEditedItem = async () => {
    if (!editingItemId) return;
    if (!editDraft.to.trim() || !editDraft.subject.trim() || !editDraft.body.trim()) {
      setQueueActionFeedback('Recipient, subject, and body are required.');
      return;
    }

    setQueueAction({ id: editingItemId, type: 'edit' });
    setQueueActionFeedback('');
    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.put(
        `${API_BASE_URL}/admin/email/queue/${encodeURIComponent(editingItemId)}`,
        { to: editDraft.to.trim(), subject: editDraft.subject.trim(), body: editDraft.body },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      cancelEditingItem();
      setQueueActionFeedback('Queued email updated.');
      await loadQueue();
    } catch (err) {
      console.error(err);
      setQueueActionFeedback(err?.response?.data?.error || 'Unable to update the queued email.');
    } finally {
      setQueueAction(null);
    }
  };

  const retryItem = async (item) => {
    setQueueAction({ id: item.id, type: 'retry' });
    setQueueActionFeedback('');
    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.post(
        `${API_BASE_URL}/admin/email/queue/${encodeURIComponent(item.id)}/retry`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setQueueActionFeedback('Email retry queued.');
      await loadQueue();
    } catch (err) {
      console.error(err);
      setQueueActionFeedback(err?.response?.data?.error || 'Unable to retry the queued email.');
    } finally {
      setQueueAction(null);
    }
  };

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete the queued email to ${item.recipient}?`)) return;

    setQueueAction({ id: item.id, type: 'delete' });
    setQueueActionFeedback('');
    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.delete(`${API_BASE_URL}/admin/email/queue/${encodeURIComponent(item.id)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (editingItemId === item.id) cancelEditingItem();
      setQueueActionFeedback('Queued email deleted.');
      await loadQueue();
    } catch (err) {
      console.error(err);
      setQueueActionFeedback(err?.response?.data?.error || 'Unable to delete the queued email.');
    } finally {
      setQueueAction(null);
    }
  };

  const theme = isDark
    ? {
        surface: 'rgba(15, 23, 42, 0.92)',
        surfaceAlt: 'rgba(30, 41, 59, 0.84)',
        border: 'rgba(148, 163, 184, 0.24)',
        text: '#f8fafc',
        muted: '#94a3b8',
        input: 'rgba(15, 23, 42, 0.82)',
        shadow: '0 20px 45px rgba(2, 6, 23, 0.34)',
      }
    : {
        surface: '#ffffff',
        surfaceAlt: '#f8fafc',
        border: '#e2e8f0',
        text: '#0f172a',
        muted: '#64748b',
        input: '#ffffff',
        shadow: '0 18px 40px rgba(15, 23, 42, 0.08)',
      };

  return (
    <div className="admin-email-queue" style={{ padding: 'clamp(10px, 2vw, 24px)', color: theme.text, display: 'grid', gap: 18 }}>
      <div className="admin-email-queue__header" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div className="admin-email-queue__icon" style={{ width: 48, height: 48, borderRadius: '999px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(25, 118, 210, 0.12)', fontSize: '1.25rem' }}>
          📬
        </div>
        <div className="admin-email-queue__heading">
          <h2 style={{ margin: 0, fontSize: '1.16rem' }}>Email Queue</h2>
          <p style={{ margin: '4px 0 0', color: theme.muted, fontSize: '0.94rem' }}>Review pending and failed emails, retry delivery failures, or manage queued messages.</p>
        </div>
      </div>

      <div className="admin-email-queue__panel" style={{ display: 'grid', gap: 14, padding: 18, borderRadius: 18, background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
        <div className="admin-email-queue__section-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Email queue</h3>
          <span className="admin-email-queue__count" style={{ padding: '6px 10px', borderRadius: 999, background: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(25, 118, 210, 0.1)', color: isDark ? '#7dd3fc' : '#2563eb', fontSize: '0.84rem', fontWeight: 700 }}>
            {loadingQueue ? 'Loading…' : `${pendingItems.length} item${pendingItems.length === 1 ? '' : 's'}`}
          </span>
        </div>

        {queueActionFeedback && <div role="status" className="admin-email-queue__action-feedback">{queueActionFeedback}</div>}

        {loadingQueue ? (
          <div style={{ padding: 12, color: theme.muted }}>Loading pending emails…</div>
        ) : pendingItems.length === 0 ? (
          <div style={{ padding: 12, borderRadius: 12, background: isDark ? 'rgba(148, 163, 184, 0.12)' : '#f8fafc', color: theme.muted }}>
            No emails are currently queued.
          </div>
        ) : (
          <div className="admin-email-queue__items" style={{ display: 'grid', gap: 10 }}>
            {pendingItems.map((item) => {
              const status = String(item.status || '').toLowerCase();
              const editable = ['queued', 'scheduled', 'pending'].includes(status);
              const retryable = ['failed', 'cancelled'].includes(status);
              const deletable = ['queued', 'scheduled', 'pending', 'failed', 'cancelled'].includes(status);
              const editing = editingItemId === item.id;

              return (
                <div key={item.id} className="admin-email-queue__item" style={{ padding: 12, borderRadius: 12, border: `1px solid ${theme.border}`, background: theme.surfaceAlt }}>
                  {editing ? (
                    <div className="admin-email-queue__edit-form">
                      <label>
                        Recipient
                        <input
                          type="email"
                          value={editDraft.to}
                          onChange={(event) => setEditDraft((current) => ({ ...current, to: event.target.value }))}
                          autoComplete="email"
                          style={{ background: theme.input, color: theme.text, borderColor: theme.border }}
                        />
                      </label>
                      <label>
                        Subject
                        <input
                          type="text"
                          value={editDraft.subject}
                          onChange={(event) => setEditDraft((current) => ({ ...current, subject: event.target.value }))}
                          style={{ background: theme.input, color: theme.text, borderColor: theme.border }}
                        />
                      </label>
                      <label>
                        Email body
                        <textarea
                          rows={6}
                          value={editDraft.body}
                          onChange={(event) => setEditDraft((current) => ({ ...current, body: event.target.value }))}
                          style={{ background: theme.input, color: theme.text, borderColor: theme.border }}
                        />
                      </label>
                      <div className="admin-email-queue__item-actions">
                        <button type="button" className="admin-email-queue__action-button admin-email-queue__action-button--save" onClick={saveEditedItem} disabled={Boolean(queueAction)}>
                          <span aria-hidden="true">✓</span>
                          {queueAction?.id === item.id && queueAction.type === 'edit' ? 'Saving…' : 'Save changes'}
                        </button>
                        <button type="button" className="admin-email-queue__action-button admin-email-queue__action-button--cancel" onClick={cancelEditingItem} disabled={Boolean(queueAction)}>
                          <span aria-hidden="true">×</span>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="admin-email-queue__item-header" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                        <div className="admin-email-queue__item-copy">
                          <div style={{ fontWeight: 700 }}>{item.recipient}</div>
                          <div style={{ marginTop: 4, color: theme.muted, fontSize: '0.92rem' }}>{item.subject}</div>
                        </div>
                        <div className="admin-email-queue__item-status" style={{ textAlign: 'right', minWidth: 110 }}>
                          <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: isDark ? '#7dd3fc' : '#2563eb', fontWeight: 700 }}>{item.event}</div>
                          <div style={{ marginTop: 4, color: theme.muted, fontSize: '0.8rem' }}>{item.status} · {item.retryCount} retries</div>
                        </div>
                      </div>
                      <div className="admin-email-queue__item-meta" style={{ marginTop: 9, color: theme.muted, fontSize: '0.78rem' }}>Queued {item.queuedAt ? formatIndiaDateTime(item.queuedAt) : '—'}{item.sentAt ? ` · Sent ${formatIndiaDateTime(item.sentAt)}` : ''}{item.failedAt ? ` · Failed ${formatIndiaDateTime(item.failedAt)}` : ''} IST</div>
                      {(item.error || item.relatedUserId || item.relatedOrderId || item.relatedAssetId) && <div style={{ marginTop: 6, color: item.error ? '#ef4444' : theme.muted, fontSize: '0.78rem' }}>{item.error || `Related user ${item.relatedUserId || '—'} · order ${item.relatedOrderId || '—'} · asset ${item.relatedAssetId || '—'}`}</div>}
                      <div className="admin-email-queue__item-actions">
                        <button
                          type="button"
                          className="admin-email-queue__action-button admin-email-queue__action-button--retry"
                          onClick={() => retryItem(item)}
                          disabled={Boolean(queueAction) || !retryable}
                          title={retryable ? 'Retry this failed email' : 'Retry is available only for failed or cancelled emails'}
                        >
                          <span aria-hidden="true">↻</span>
                          {queueAction?.id === item.id && queueAction.type === 'retry' ? 'Retrying…' : 'Retry'}
                        </button>
                        <button
                          type="button"
                          className="admin-email-queue__action-button admin-email-queue__action-button--edit"
                          onClick={() => startEditingItem(item)}
                          disabled={Boolean(queueAction) || !editable}
                          title={editable ? 'Edit this queued email' : 'Only queued emails can be edited'}
                        >
                          <span aria-hidden="true">✎</span>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="admin-email-queue__action-button admin-email-queue__action-button--delete"
                          onClick={() => deleteItem(item)}
                          disabled={Boolean(queueAction) || !deletable}
                          title={deletable ? 'Delete this email' : 'This email cannot be deleted while processing'}
                        >
                          <span aria-hidden="true">⌫</span>
                          {queueAction?.id === item.id && queueAction.type === 'delete' ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                      {['processing', 'retrying'].includes(status) && (
                        <div className="admin-email-queue__action-hint">Actions are disabled while this email is {status}.</div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="admin-email-queue__panel" style={{ display: 'grid', gap: 14, padding: 18, borderRadius: 18, background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
        <div className="admin-email-queue__section-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Queue a new email</h3>
          <span style={{ color: theme.muted, fontSize: '0.9rem' }}>Manual enqueue</span>
        </div>

        <label className="admin-email-queue__field" style={{ display: 'grid', gap: 7, fontWeight: 600 }} htmlFor="queue-to">
          <span>Recipient</span>
          <input
            id="queue-to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="name@example.com"
            className="admin-email-queue__field-control"
            style={{ padding: '10px 12px', borderRadius: 10, border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }}
          />
        </label>

        <label className="admin-email-queue__field" style={{ display: 'grid', gap: 7, fontWeight: 600 }} htmlFor="queue-subject">
          <span>Subject</span>
          <input
            id="queue-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Enter a subject"
            className="admin-email-queue__field-control"
            style={{ padding: '10px 12px', borderRadius: 10, border: `1px solid ${theme.border}`, background: theme.input, color: theme.text }}
          />
        </label>

        <label className="admin-email-queue__field" style={{ display: 'grid', gap: 7, fontWeight: 600 }} htmlFor="queue-body">
          <span>Body</span>
          <textarea
            id="queue-body"
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Compose your email content"
            className="admin-email-queue__field-control"
            style={{ padding: '10px 12px', borderRadius: 10, border: `1px solid ${theme.border}`, background: theme.input, color: theme.text, resize: 'vertical' }}
          />
        </label>

        <div className="admin-email-queue__footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 4 }}>
          <button
            type="button"
            onClick={send}
            disabled={isSubmitting}
            style={{
              padding: '10px 16px',
              borderRadius: 999,
              border: 'none',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
              color: 'white',
              fontWeight: 700,
              boxShadow: '0 12px 24px rgba(37, 99, 235, 0.22)',
              opacity: isSubmitting ? 0.8 : 1,
            }}
          >
            {isSubmitting ? 'Enqueuing...' : 'Enqueue Email'}
          </button>
          <span className="admin-email-queue__helper" style={{ color: theme.muted, fontSize: '0.92rem' }}>Queued messages are processed in the background.</span>
        </div>

        {feedback ? (
          <div style={{ padding: '10px 12px', borderRadius: 10, background: feedback.includes('successfully') ? (isDark ? 'rgba(34, 197, 94, 0.16)' : 'rgba(34, 197, 94, 0.1)') : (isDark ? 'rgba(248, 113, 113, 0.16)' : 'rgba(248, 113, 113, 0.1)'), color: feedback.includes('successfully') ? '#22c55e' : '#ef4444', fontSize: '0.93rem' }}>
            {feedback}
          </div>
        ) : null}
      </div>
    </div>
  );
}
