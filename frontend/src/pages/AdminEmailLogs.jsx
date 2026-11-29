import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Pagination from '../components/Pagination';
import { getEffectiveAuthToken } from '../utils/authSession';
import { formatIndiaDateTime } from '../utils/indiaTime';

const PAGE_SIZE = 20;
const EXPORT_PAGE_SIZE = 100;
const getIsDarkMode = () => typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
const formatLocalDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const formatCalendarDate = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day));
};
const csvCell = (value) => {
  const text = String(value ?? '').replace(/^[\t\r ]*(?=[=+\-@])/, "'");
  return `"${text.replace(/"/g, '""')}"`;
};

const getRelatedText = (log) => (
  [log.related_user_id && `User #${log.related_user_id}`, log.related_order_id && `Order #${log.related_order_id}`, log.related_asset_id && `Asset #${log.related_asset_id}`]
    .filter(Boolean)
    .join(' · ') || '—'
);

export default function AdminEmailLogs() {
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchText, setSearchText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('queued_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [refreshKey, setRefreshKey] = useState(0);
  const [isDark, setIsDark] = useState(getIsDarkMode);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportPickerRef = useRef(null);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isCustomRangeOpen, setIsCustomRangeOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = new Date();
    return { year: today.getFullYear(), month: today.getMonth() };
  });
  const [clearJob, setClearJob] = useState(null);
  const [clearEmail, setClearEmail] = useState('');
  const [clearError, setClearError] = useState('');
  const [isPreparingClear, setIsPreparingClear] = useState(false);
  const [isClearActionPending, setIsClearActionPending] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth > 1100
  );
  const [isCheckingClearStatus, setIsCheckingClearStatus] = useState(
    () => typeof window !== 'undefined' && window.innerWidth > 1100
  );
  const [clearClock, setClearClock] = useState(Date.now());
  const clearJobRef = useRef(null);
  const lastClearStatusCheckRef = useRef(0);
  clearJobRef.current = clearJob;
  const monthStart = new Date(visibleMonth.year, visibleMonth.month, 1);
  const firstDayOffset = (monthStart.getDay() + 6) % 7;
  const firstCalendarDate = new Date(visibleMonth.year, visibleMonth.month, 1 - firstDayOffset);
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(firstCalendarDate);
    date.setDate(firstCalendarDate.getDate() + index);
    return date;
  });
  const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(monthStart);
  const todayKey = formatLocalDate(new Date());

  const loadClearJob = useCallback(async (silent = false) => {
    const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
    if (!token) {
      if (!silent) setClearError('Please sign in as an admin to manage the cleanup timer.');
      return;
    }

    try {
      const response = await axios.get(`${API_BASE_URL}/admin/email/logs/clear-schedule`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nextJob = response.data?.schedule || response.data?.snapshot || null;
      if (clearJobRef.current?.status === 'scheduled' && !nextJob) {
        setRefreshKey((current) => current + 1);
      }
      setClearJob(nextJob);
      if (!silent) setClearError('');
    } catch (error) {
      if (!silent) {
        console.error('Failed to load email log cleanup status', error);
        setClearError(error?.response?.data?.error || 'Unable to load the email log cleanup status.');
      }
    }
  }, []);

  useEffect(() => {
    const updateViewport = () => {
      const isDesktop = window.innerWidth > 1100;
      setIsDesktopViewport(isDesktop);
      setIsCheckingClearStatus(isDesktop);
    };
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  useEffect(() => {
    if (!isDesktopViewport) return undefined;
    let active = true;
    loadClearJob().finally(() => {
      if (active) setIsCheckingClearStatus(false);
    });
    return () => { active = false; };
  }, [isDesktopViewport, loadClearJob]);

  useEffect(() => {
    if (!clearJob) return undefined;
    const timer = setInterval(() => {
      const now = Date.now();
      setClearClock(now);
      const runAt = clearJob.runAt ? new Date(clearJob.runAt).getTime() : Infinity;
      if (clearJob.status === 'sending' || (clearJob.status === 'scheduled' && now >= runAt)) {
        if (now - lastClearStatusCheckRef.current >= 5000) {
          lastClearStatusCheckRef.current = now;
          loadClearJob(true);
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [clearJob, loadClearJob]);

  const clearAuthConfig = () => {
    const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
    if (!token) throw new Error('Please sign in as an admin to manage email logs.');
    return { headers: { Authorization: `Bearer ${token}` } };
  };

  const prepareClearSnapshot = async () => {
    setIsPreparingClear(true);
    setClearError('');
    try {
      const response = await axios.post(
        `${API_BASE_URL}/admin/email/logs/clear-snapshot`,
        {},
        clearAuthConfig()
      );
      const snapshot = response.data;
      if (!snapshot?.snapshotId) throw new Error('The cleanup snapshot response was invalid.');
      setClearEmail('');
      setClearJob({
        id: snapshot.snapshotId,
        snapshotId: snapshot.snapshotId,
        snapshotCount: snapshot.snapshotCount,
        expiresAt: snapshot.expiresAt,
        status: 'draft'
      });
    } catch (error) {
      console.error('Failed to prepare email log cleanup', error);
      setClearError(error?.response?.data?.error || error.message || 'Unable to prepare email log cleanup.');
    } finally {
      setIsPreparingClear(false);
    }
  };

  const sendClearSnapshot = async (event) => {
    event.preventDefault();
    if (clearJob?.status !== 'draft') return;
    setIsClearActionPending(true);
    setClearError('');
    try {
      const response = await axios.post(
        `${API_BASE_URL}/admin/email/logs/clear-snapshot/${encodeURIComponent(clearJob.snapshotId)}/send`,
        { email: clearEmail.trim() },
        clearAuthConfig()
      );
      const schedule = response.data?.schedule;
      if (!schedule?.runAt) throw new Error('The cleanup timer response was invalid.');
      lastClearStatusCheckRef.current = 0;
      setClearJob({
        ...schedule,
        snapshotId: schedule.snapshotId || schedule.id,
        status: 'scheduled'
      });
      setClearClock(Date.now());
    } catch (error) {
      console.error('Failed to send email log CSV', error);
      setClearError(error?.response?.data?.error || error.message || 'Unable to send the email log CSV.');
    } finally {
      setIsClearActionPending(false);
    }
  };

  const cancelClearJob = async () => {
    if (!clearJob?.snapshotId) return;
    setIsClearActionPending(true);
    setClearError('');
    try {
      await axios.post(
        `${API_BASE_URL}/admin/email/logs/clear-snapshot/${encodeURIComponent(clearJob.snapshotId)}/cancel`,
        {},
        clearAuthConfig()
      );
      setClearJob(null);
    } catch (error) {
      console.error('Failed to cancel email log cleanup', error);
      setClearError(error?.response?.data?.error || error.message || 'Unable to cancel email log cleanup.');
      loadClearJob(true);
    } finally {
      setIsClearActionPending(false);
    }
  };

  const retry = async (id) => {
    try {
      const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
      await axios.post(`${API_BASE_URL}/admin/email/queue/${encodeURIComponent(id)}/retry`, {}, { headers: { Authorization: `Bearer ${token}` } });
      setRefreshKey((current) => current + 1);
    } catch (err) {
      console.error(err);
    }
  };

  const changeSort = (key) => {
    setPage(1);
    setSortOrder(sortBy === key ? (sortOrder === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(key);
  };

  const toggleSortOrder = () => {
    setPage(1);
    setSortOrder((current) => current === 'asc' ? 'desc' : 'asc');
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      setSearchQuery(searchText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchText]);

  useEffect(() => {
    const syncTheme = () => setIsDark(getIsDarkMode());
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isExportMenuOpen) return undefined;
    const closeExportMenu = () => {
      setIsExportMenuOpen(false);
      setIsCustomRangeOpen(false);
    };
    const handlePointerDown = (event) => {
      if (!exportPickerRef.current?.contains(event.target)) closeExportMenu();
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeExportMenu();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExportMenuOpen]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
        const params = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, sortBy, sortOrder };
        if (searchQuery) params.q = searchQuery;
        const response = await axios.get(`${API_BASE_URL}/admin/email/logs`, {
          headers: { Authorization: `Bearer ${token}` },
          params
        });
        if (!active) return;
        const nextLogs = Array.isArray(response.data?.logs) ? response.data.logs : [];
        const nextTotal = Number(response.data?.total) || 0;
        setLogs(nextLogs);
        setTotal(nextTotal);
        const totalPages = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
        if (page > totalPages) setPage(totalPages);
      } catch (err) {
        if (!active) return;
        console.error(err);
        setLogs([]);
        setTotal(0);
      }
    };
    load();
    return () => { active = false; };
  }, [page, refreshKey, searchQuery, sortBy, sortOrder]);

  const renderRetryButton = (log) => log.status === 'FAILED'
    ? (
      <button
        type="button"
        className="admin-email-logs__retry-button"
        onClick={() => retry(log.id)}
      >
        <span aria-hidden="true">↻</span>
        Retry
      </button>
    )
    : '—';

  const renderStatus = (status) => {
    const value = status || 'UNKNOWN';
    const statusClass = String(value).toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return <span className={`admin-email-logs__status admin-email-logs__status--${statusClass}`}>{value}</span>;
  };

  const renderRelated = (log) => (
    getRelatedText(log)
  );

  const exportCsv = async ({ from, to, filename } = {}) => {
    const token = typeof window !== 'undefined' ? getEffectiveAuthToken() : null;
    if (!token) {
      setExportError('Please sign in as an admin to export email logs.');
      return;
    }

    setIsExporting(true);
    setExportError('');
    try {
      const allLogs = [];
      let expectedTotal = 0;
      let offset = 0;
      do {
        const params = { limit: EXPORT_PAGE_SIZE, offset, sortBy, sortOrder };
        if (searchQuery) params.q = searchQuery;
        if (from) params.from = from;
        if (to) params.to = to;
        const response = await axios.get(`${API_BASE_URL}/admin/email/logs`, {
          headers: { Authorization: `Bearer ${token}` },
          params
        });
        if (!Array.isArray(response.data?.logs)) {
          throw new Error('The email logs response was invalid.');
        }
        const batch = response.data.logs;
        if (offset === 0) {
          expectedTotal = Number(response.data.total);
          if (!Number.isFinite(expectedTotal) || expectedTotal < 0) {
            throw new Error('The email logs total was invalid.');
          }
        }
        allLogs.push(...batch);
        offset += batch.length;
        if (batch.length === 0) break;
      } while (allLogs.length < expectedTotal);

      const headers = [
        'Sr. No.', 'From Email', 'Recipient Email', 'Event', 'Template', 'Subject',
        'Status', 'Queued', 'Sent', 'Failed', 'Retries', 'Error', 'Related'
      ];
      const rows = allLogs.map((log, index) => [
        index + 1,
        log.from_email || '—',
        log.recipient || '—',
        log.event || '—',
        log.template_id || '—',
        log.subject || '—',
        log.status || 'UNKNOWN',
        log.queued_at ? formatIndiaDateTime(log.queued_at) : '—',
        log.sent_at ? formatIndiaDateTime(log.sent_at) : '—',
        log.failed_at ? formatIndiaDateTime(log.failed_at) : '—',
        log.retry_count ?? 0,
        log.error || '—',
        getRelatedText(log)
      ]);
      const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `email-logs-${filename || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
      try {
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      console.error('Failed to export email logs CSV', err);
      setExportError(err?.response?.status === 401
        ? 'Your admin session expired. Please sign in again to export CSV.'
        : 'Unable to export email logs CSV right now.');
    } finally {
      setIsExporting(false);
    }
  };

  const exportPreset = (range) => {
    const today = new Date();
    const startOfYear = new Date(today.getFullYear(), 0, 1);
    const fromDaysAgo = (days) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      date.setDate(date.getDate() - days);
      return formatLocalDate(date);
    };
    const ranges = {
      last30days: { from: fromDaysAgo(29), to: formatLocalDate(today) },
      last90days: { from: fromDaysAgo(89), to: formatLocalDate(today) },
      thisyear: { from: formatLocalDate(startOfYear), to: formatLocalDate(today) },
      lastyear: {
        from: `${today.getFullYear() - 1}-01-01`,
        to: `${today.getFullYear() - 1}-12-31`
      },
      all: {}
    };
    const selectedRange = ranges[range];
    setIsExportMenuOpen(false);
    setIsCustomRangeOpen(false);
    exportCsv({ ...selectedRange, filename: range });
  };

  const customRangeInvalid = !customFrom || !customTo || customFrom > customTo;
  const changeCalendarMonth = (amount) => {
    const nextMonth = new Date(visibleMonth.year, visibleMonth.month + amount, 1);
    setVisibleMonth({ year: nextMonth.getFullYear(), month: nextMonth.getMonth() });
  };
  const selectCustomDate = (date) => {
    const dateKey = formatLocalDate(date);
    if (!customFrom || customTo) {
      setCustomFrom(dateKey);
      setCustomTo('');
    } else if (dateKey < customFrom) {
      setCustomFrom(dateKey);
      setCustomTo(customFrom);
    } else {
      setCustomTo(dateKey);
    }
    if (date.getMonth() !== visibleMonth.month || date.getFullYear() !== visibleMonth.year) {
      setVisibleMonth({ year: date.getFullYear(), month: date.getMonth() });
    }
  };
  const exportCustomRange = () => {
    if (customRangeInvalid) return;
    setIsExportMenuOpen(false);
    setIsCustomRangeOpen(false);
    exportCsv({ from: customFrom, to: customTo, filename: `${customFrom}-to-${customTo}` });
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const clearSecondsRemaining = clearJob?.status === 'scheduled'
    ? Math.max(0, Math.ceil((new Date(clearJob.runAt).getTime() - clearClock) / 1000))
    : null;
  const clearCountdown = clearSecondsRemaining === null
    ? ''
    : [Math.floor(clearSecondsRemaining / 3600), Math.floor((clearSecondsRemaining % 3600) / 60), clearSecondsRemaining % 60]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
  const renderSortableHeader = (label, key) => {
    const active = sortBy === key;
    const direction = active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : null;
    return (
      <th aria-sort={direction || 'none'}>
        <button
          type="button"
          className="admin-email-logs__sort-button"
          onClick={() => changeSort(key)}
          aria-label={active ? `${label}, sorted ${direction}; click to sort ${sortOrder === 'asc' ? 'descending' : 'ascending'}` : `Sort by ${label} ascending`}
        >
          <span>{label}</span>
          <span className="admin-email-logs__sort-indicator" aria-hidden="true">
            {active ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}
          </span>
        </button>
      </th>
    );
  };

  return (
    <section className="admin-email-logs" aria-label="Email delivery logs">
      <header className="admin-email-logs__header">
        <div className="admin-email-logs__heading">
          <span className="admin-email-logs__icon" aria-hidden="true">✉</span>
          <div>
            <h2>Email delivery history</h2>
            <p>Review delivery status, timing, retries, and related records.</p>
          </div>
        </div>
        <div className="admin-email-logs__actions">
          <div className="admin-email-logs__export" ref={exportPickerRef}>
            <button
              type="button"
              className="admin-email-logs__export-button"
              onClick={() => {
                setExportError('');
                setIsExportMenuOpen((open) => !open);
                setIsCustomRangeOpen(false);
              }}
              disabled={isExporting || total === 0}
              aria-haspopup="dialog"
              aria-expanded={isExportMenuOpen}
            >
              <span aria-hidden="true">↓</span>
              {isExporting ? 'Exporting…' : 'Export CSV'}
            </button>
            {isExportMenuOpen && (
              <div className="admin-email-logs__export-menu" role="dialog" aria-label="Choose CSV date range">
                {!isCustomRangeOpen && (
                  <>
                    <button type="button" onClick={() => exportPreset('last30days')}>Last 30 days</button>
                    <button type="button" onClick={() => exportPreset('last90days')}>Last 90 days</button>
                    <button type="button" onClick={() => exportPreset('thisyear')}>This year</button>
                    <button type="button" onClick={() => exportPreset('lastyear')}>Last year</button>
                    <button
                      type="button"
                      onClick={() => setIsCustomRangeOpen(true)}
                      aria-expanded={isCustomRangeOpen}
                    >
                      Custom date
                    </button>
                    <button type="button" onClick={() => exportPreset('all')}>All</button>
                  </>
                )}
                {isCustomRangeOpen && (
                  <>
                    <button type="button" className="admin-email-logs__range-back" onClick={() => setIsCustomRangeOpen(false)}>
                      <span aria-hidden="true">←</span> Date ranges
                    </button>
                    <div className="admin-email-logs__custom-range" role="group" aria-label="Custom date range">
                    <div className="admin-email-logs__range-summary" aria-live="polite">
                      <div>
                        <span>FROM</span>
                        <strong>{customFrom ? formatCalendarDate(customFrom) : 'Choose a date'}</strong>
                      </div>
                      <span className="admin-email-logs__range-arrow" aria-hidden="true">→</span>
                      <div>
                        <span>TO</span>
                        <strong>{customTo ? formatCalendarDate(customTo) : customFrom ? 'Choose end date' : 'Choose a date'}</strong>
                      </div>
                    </div>
                    <div className="admin-email-logs__calendar">
                      <div className="admin-email-logs__calendar-header">
                        <button type="button" aria-label="Previous month" onClick={() => changeCalendarMonth(-1)}>‹</button>
                        <strong>{monthLabel}</strong>
                        <button type="button" aria-label="Next month" onClick={() => changeCalendarMonth(1)}>›</button>
                      </div>
                      <div className="admin-email-logs__calendar-weekdays" aria-hidden="true">
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((weekday) => <span key={weekday}>{weekday}</span>)}
                      </div>
                      <div className="admin-email-logs__calendar-days" aria-label={`Dates in ${monthLabel}`}>
                        {calendarDays.map((date) => {
                          const dateKey = formatLocalDate(date);
                          const outsideMonth = date.getMonth() !== visibleMonth.month;
                          const isRangeStart = dateKey === customFrom;
                          const isRangeEnd = dateKey === customTo;
                          const isInRange = customFrom && customTo && dateKey > customFrom && dateKey < customTo;
                          const classes = [
                            'admin-email-logs__calendar-day',
                            outsideMonth && 'is-outside-month',
                            dateKey === todayKey && 'is-today',
                            isInRange && 'is-in-range',
                            isRangeStart && 'is-range-start',
                            isRangeEnd && 'is-range-end'
                          ].filter(Boolean).join(' ');
                          return (
                            <button
                              key={dateKey}
                              type="button"
                              className={classes}
                              aria-label={`Select date ${dateKey}`}
                              aria-pressed={isRangeStart || isRangeEnd}
                              aria-current={dateKey === todayKey ? 'date' : undefined}
                              onClick={() => selectCustomDate(date)}
                            >
                              {date.getDate()}
                            </button>
                          );
                        })}
                      </div>
                      <div className="admin-email-logs__calendar-footer">
                        <button
                          type="button"
                          onClick={() => {
                            const today = new Date();
                            const dateKey = formatLocalDate(today);
                            setCustomFrom(dateKey);
                            setCustomTo(dateKey);
                            setVisibleMonth({ year: today.getFullYear(), month: today.getMonth() });
                          }}
                        >
                          Today
                        </button>
                        <button type="button" onClick={() => { setCustomFrom(''); setCustomTo(''); }}>Clear range</button>
                      </div>
                    </div>
                    <button type="button" onClick={exportCustomRange} disabled={customRangeInvalid || isExporting}>
                      Export custom range
                    </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <span className="admin-email-logs__count">{total} {total === 1 ? 'log' : 'logs'}</span>
        </div>
      </header>
      {exportError && <p className="admin-email-logs__export-error" role="alert">{exportError}</p>}
      <div className="admin-email-logs__clear-tools">
        {!clearJob && (
          <button
            type="button"
            className="admin-email-logs__clear-button"
            onClick={prepareClearSnapshot}
            disabled={isPreparingClear || isCheckingClearStatus}
          >
            {isPreparingClear ? 'Preparing…' : isCheckingClearStatus ? 'Checking…' : 'Clear logs'}
          </button>
        )}
        {clearJob?.status === 'scheduled' && (
          <div className="admin-email-logs__clear-status" role="status" aria-live="polite">
            {clearSecondsRemaining > 0
              ? <span>{clearJob.snapshotCount} captured logs will be cleared in <strong>{clearCountdown}</strong>.</span>
              : <span>Cleanup is in progress for {clearJob.snapshotCount} captured logs.</span>}
            {clearSecondsRemaining > 0 && (
              <button
                type="button"
                className="admin-email-logs__clear-cancel"
                onClick={cancelClearJob}
                disabled={isClearActionPending}
              >
                {isClearActionPending ? 'Cancelling…' : 'Cancel timer'}
              </button>
            )}
          </div>
        )}
        {clearJob?.status === 'sending' && (
          <span className="admin-email-logs__clear-status" role="status" aria-live="polite">
            Sending CSV and starting the cleanup timer…
          </span>
        )}
        {clearError && clearJob?.status !== 'draft' && (
          <p className="admin-email-logs__clear-error" role="alert">{clearError}</p>
        )}
      </div>

      <div className="admin-email-logs__search">
        <span className="admin-email-logs__search-icon" aria-hidden="true">⌕</span>
        <input
          type="search"
          aria-label="Search email logs"
          placeholder="Search sender, recipient, event, template, or subject"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        {searchText && (
          <button type="button" onClick={() => setSearchText('')} aria-label="Clear search">
            ×
          </button>
        )}
      </div>

      <div className="admin-email-logs__mobile-sort">
        <label htmlFor="admin-email-logs-sort">Sort by</label>
        <select
          id="admin-email-logs-sort"
          value={sortBy}
          onChange={(event) => changeSort(event.target.value)}
        >
          <option value="from_email">From Email</option>
          <option value="recipient">Recipient Email</option>
          <option value="event">Event</option>
          <option value="template_id">Template</option>
          <option value="subject">Subject</option>
          <option value="status">Status</option>
          <option value="queued_at">Queued</option>
          <option value="sent_at">Sent</option>
          <option value="failed_at">Failed</option>
          <option value="retry_count">Retries</option>
          <option value="error">Error</option>
          <option value="related">Related</option>
        </select>
        <button type="button" onClick={toggleSortOrder} aria-label={`Switch to ${sortOrder === 'asc' ? 'descending' : 'ascending'} order`}>
          {sortOrder === 'asc' ? 'Ascending ▲' : 'Descending ▼'}
        </button>
      </div>

      <div className="admin-email-logs__table-scroll">
        <table className="admin-email-logs__table">
          <colgroup>
            <col className="admin-email-logs__column--serial" />
            <col className="admin-email-logs__column--from" />
            <col className="admin-email-logs__column--recipient" />
            <col className="admin-email-logs__column--event" />
            <col className="admin-email-logs__column--template" />
            <col className="admin-email-logs__column--subject" />
            <col className="admin-email-logs__column--status" />
            <col className="admin-email-logs__column--date" />
            <col className="admin-email-logs__column--date" />
            <col className="admin-email-logs__column--date" />
            <col className="admin-email-logs__column--retries" />
            <col className="admin-email-logs__column--error" />
            <col className="admin-email-logs__column--related" />
            <col className="admin-email-logs__column--action" />
          </colgroup>
          <thead>
            <tr>
              <th>Sr. No.</th>
              {renderSortableHeader('From Email', 'from_email')}
              {renderSortableHeader('Recipient Email', 'recipient')}
              {renderSortableHeader('Event', 'event')}
              {renderSortableHeader('Template', 'template_id')}
              {renderSortableHeader('Subject', 'subject')}
              {renderSortableHeader('Status', 'status')}
              {renderSortableHeader('Queued', 'queued_at')}
              {renderSortableHeader('Sent', 'sent_at')}
              {renderSortableHeader('Failed', 'failed_at')}
              {renderSortableHeader('Retries', 'retry_count')}
              {renderSortableHeader('Error', 'error')}
              {renderSortableHeader('Related', 'related')}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {logs.length ? logs.map((log, index) => (
              <tr key={log.id}>
                <td>{(page - 1) * PAGE_SIZE + index + 1}</td>
                <td>{log.from_email || '—'}</td>
                <td>{log.recipient || '—'}</td>
                <td>{log.event || '—'}</td>
                <td>{log.template_id || '—'}</td>
                <td>{log.subject || '—'}</td>
                <td>{renderStatus(log.status)}</td>
                <td>{log.queued_at ? formatIndiaDateTime(log.queued_at) : '—'}</td>
                <td>{log.sent_at ? formatIndiaDateTime(log.sent_at) : '—'}</td>
                <td>{log.failed_at ? formatIndiaDateTime(log.failed_at) : '—'}</td>
                <td>{log.retry_count ?? 0}</td>
                <td>{log.error || '—'}</td>
                <td>{renderRelated(log)}</td>
                <td>{renderRetryButton(log)}</td>
              </tr>
            )) : (
              <tr>
                <td className="admin-email-logs__empty" colSpan="14">{searchQuery ? `No email logs match "${searchQuery}".` : 'No email logs are available yet.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="admin-email-logs__cards">
        {logs.length ? logs.map((log, index) => (
          <article className="admin-email-logs__card" key={log.id}>
            <div className="admin-email-logs__card-header">
              <div className="admin-email-logs__identity">
                <span className="admin-email-logs__serial">Sr. No. {(page - 1) * PAGE_SIZE + index + 1}</span>
              </div>
              {renderStatus(log.status)}
            </div>
            <dl className="admin-email-logs__details">
              <dt>From Email</dt><dd>{log.from_email || '—'}</dd>
              <dt>Recipient Email</dt><dd>{log.recipient || '—'}</dd>
              <dt>Event</dt><dd>{log.event || '—'}</dd>
              <dt>Template</dt><dd>{log.template_id || '—'}</dd>
              <dt>Subject</dt><dd>{log.subject || '—'}</dd>
              <dt>Queued</dt><dd>{log.queued_at ? formatIndiaDateTime(log.queued_at) : '—'}</dd>
              <dt>Sent</dt><dd>{log.sent_at ? formatIndiaDateTime(log.sent_at) : '—'}</dd>
              <dt>Failed</dt><dd>{log.failed_at ? formatIndiaDateTime(log.failed_at) : '—'}</dd>
              <dt>Retries</dt><dd>{log.retry_count ?? 0}</dd>
              <dt>Error</dt><dd>{log.error || '—'}</dd>
              <dt>Related</dt><dd>{renderRelated(log)}</dd>
              <dt>Action</dt><dd>{renderRetryButton(log)}</dd>
            </dl>
          </article>
        )) : (
          <div className="admin-email-logs__empty-card">{searchQuery ? `No email logs match "${searchQuery}".` : 'No email logs are available yet.'}</div>
        )}
      </div>
      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalImages={total}
          setCurrentPage={setPage}
          darkMode={isDark}
          totalLabel="Total Logs"
          scrollToTop={false}
        />
      )}
      {clearJob?.status === 'draft' && (
        <div className="admin-email-logs__clear-overlay">
          <form
            className="admin-email-logs__clear-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-email-logs-clear-title"
            onSubmit={sendClearSnapshot}
          >
            <div className="admin-email-logs__clear-dialog-icon" aria-hidden="true">✉</div>
            <h3 id="admin-email-logs-clear-title">Email a snapshot of all logs</h3>
            <p>
              {clearJob.snapshotCount} logs captured now will be attached as a CSV. After the email is sent,
              only these captured logs will be cleared in 60 minutes.
            </p>
            <label htmlFor="admin-email-logs-clear-email">Recipient email</label>
            <input
              id="admin-email-logs-clear-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={clearEmail}
              onChange={(event) => setClearEmail(event.target.value)}
              placeholder="name@example.com"
              autoFocus
            />
            {clearError && <p className="admin-email-logs__clear-error" role="alert">{clearError}</p>}
            <div className="admin-email-logs__clear-dialog-actions">
              <button type="button" onClick={cancelClearJob} disabled={isClearActionPending}>
                Cancel
              </button>
              <button type="submit" disabled={isClearActionPending || !clearEmail.trim()}>
                {isClearActionPending ? 'Sending…' : 'Send CSV & start timer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
