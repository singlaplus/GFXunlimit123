import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { getEffectiveAuthToken } from "../utils/authSession";
import { formatIndiaTime, getIndiaDateKey } from "../utils/indiaTime";
import Pagination from "../components/Pagination";

const PAGE_SIZE = 100;

const escapeCsvValue = (value) => {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadVisitorLogsCsv = (filename, headers, rows) => {
  const csv = [
    headers.map(escapeCsvValue).join(","),
    ...rows.map((row) => row.map(escapeCsvValue).join(","))
  ].join("\r\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
};

const CsvExportIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 3v10m0 0 4-4m-4 4L8 9M5 14v4a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function AnimatedVisitCount({ value, label = "visits" }) {
  const target = Number(value || 0);
  const [animatedValue, setAnimatedValue] = useState(() => target);

  useEffect(() => {
    const prefersReducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReducedMotion || target === 0) {
      setAnimatedValue(target);
      return undefined;
    }

    let frameId;
    let startTime;
    setAnimatedValue(0);

    const animate = (timestamp) => {
      if (startTime === undefined) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / 1000, 1);
      const easedProgress = 1 - (1 - progress) ** 3;
      setAnimatedValue(Math.round(target * easedProgress));
      if (progress < 1) {
        frameId = window.requestAnimationFrame(animate);
      } else {
        setAnimatedValue(target);
      }
    };

    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, [target]);

  return (
    <span aria-label={`${target.toLocaleString()} ${label}`} aria-live="off">
      {animatedValue.toLocaleString()}
    </span>
  );
}

export default function VisitorLogsPanel({ filters, darkMode = false }) {
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [rows, setRows] = useState([]);
  const [totalVisits, setTotalVisits] = useState(0);
  const [totalUniqueUrls, setTotalUniqueUrls] = useState(0);
  const [totalUniqueVisitors, setTotalUniqueVisitors] = useState(0);
  const [totalMonths, setTotalMonths] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(null);
  const [detailPage, setDetailPage] = useState(1);
  const [detailRows, setDetailRows] = useState([]);
  const [detailTotal, setDetailTotal] = useState(0);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailExporting, setDetailExporting] = useState(false);
  const [detailExportError, setDetailExportError] = useState("");
  const [detailSearchTerm, setDetailSearchTerm] = useState("");
  const [detailSort, setDetailSort] = useState({ key: "time", direction: "desc" });
  const [isUrlSummaryOpen, setIsUrlSummaryOpen] = useState(false);
  const [urlSummaryRows, setUrlSummaryRows] = useState([]);
  const [urlSummaryLoading, setUrlSummaryLoading] = useState(false);
  const [urlSummaryError, setUrlSummaryError] = useState("");
  const [urlSummarySort, setUrlSummarySort] = useState({ key: "visits", direction: "desc" });
  const detailTableWrapRef = useRef(null);
  const range = filters?.range || "30d";
  const from = filters?.range === "custom" ? filters?.startDate || "" : "";
  const to = filters?.range === "custom" ? filters?.endDate || "" : "";

  useEffect(() => {
    let active = true;
    const loadVisitorLogs = async (showLoading = false) => {
      if (showLoading) setLoading(true);
      setError("");
      try {
        const token = getEffectiveAuthToken();
        const params = new URLSearchParams({ page: String(page), range });
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        const response = await axios.get(`${API_BASE_URL}/admin/visitor-logs?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response?.data;
        if (
          !Array.isArray(data?.rows) ||
          !Number.isSafeInteger(Number(data.totalVisits)) ||
          Number(data.totalVisits) < 0 ||
          !Number.isSafeInteger(Number(data.totalUniqueUrls)) ||
          Number(data.totalUniqueUrls) < 0 ||
          !Number.isSafeInteger(Number(data.totalUniqueVisitors)) ||
          Number(data.totalUniqueVisitors) < 0 ||
          !Number.isSafeInteger(Number(data.totalMonths)) ||
          Number(data.totalMonths) < 0 ||
          data.rows.some((row) => (
            !row ||
            !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
            !Number.isSafeInteger(Number(row.visits)) ||
            Number(row.visits) < 0 ||
            (row.previousVisits !== null &&
              (!Number.isSafeInteger(Number(row.previousVisits)) ||
                Number(row.previousVisits) < 0))
          ))
        ) {
          throw new Error("Visitor logs response was invalid.");
        }
        if (active) {
          setRows(data.rows);
          setTotalVisits(Number(data.totalVisits));
          setTotalUniqueUrls(Number(data.totalUniqueUrls));
          setTotalUniqueVisitors(Number(data.totalUniqueVisitors));
          setTotalMonths(Number(data.totalMonths));
        }
      } catch {
        if (active) setError("Unable to load visitor logs. Please retry.");
      } finally {
        if (active) setLoading(false);
      }
    };

    loadVisitorLogs(true);
    const refreshTimer = window.setInterval(() => loadVisitorLogs(false), 30000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [page, reloadKey, range, from, to]);

  useEffect(() => {
    setPage(1);
  }, [range, from, to]);

  useEffect(() => {
    if (!selectedDate) return undefined;
    let active = true;
    const loadDetails = async () => {
      setDetailLoading(true);
      setDetailError("");
      try {
        const token = getEffectiveAuthToken();
        const params = new URLSearchParams({ page: String(detailPage) });
        if (detailSearchTerm.trim()) params.set("search", detailSearchTerm.trim());
        const response = await axios.get(
          `${API_BASE_URL}/admin/visitor-logs/${selectedDate}?${params.toString()}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const data = response?.data;
        if (
          !Array.isArray(data?.logs) ||
          !Number.isSafeInteger(Number(data.totalVisits)) ||
          Number(data.totalVisits) < 0 ||
          data.logs.some((log) => (
            !log ||
            !Number.isFinite(Date.parse(log.visitedAt)) ||
            typeof log.visitedUrl !== "string" ||
            !Number.isSafeInteger(Number(log.visitCount)) ||
            Number(log.visitCount) < 1
          ))
        ) {
          throw new Error("Visitor log details response was invalid.");
        }
        if (active) {
          setDetailRows(data.logs);
          setDetailTotal(Number(data.totalVisits));
        }
      } catch {
        if (active) setDetailError("Unable to load visit details. Please retry.");
      } finally {
        if (active) setDetailLoading(false);
      }
    };
    loadDetails();
    return () => {
      active = false;
    };
  }, [selectedDate, detailPage, detailSearchTerm]);

  useEffect(() => {
    if (!isUrlSummaryOpen) return undefined;
    let active = true;
    const loadUrlSummary = async () => {
      setUrlSummaryLoading(true);
      setUrlSummaryError("");
      try {
        const params = new URLSearchParams({ range });
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        const token = getEffectiveAuthToken();
        const response = await axios.get(
          `${API_BASE_URL}/admin/visitor-logs/summary/urls?${params.toString()}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const data = response?.data;
        if (
          !Array.isArray(data?.urls) ||
          data.urls.some((row) => (
            !row ||
            typeof row.url !== "string" ||
            !Number.isSafeInteger(Number(row.visits)) ||
            Number(row.visits) < 0 ||
            !Number.isFinite(Date.parse(row.firstVisitedAt)) ||
            !Number.isFinite(Date.parse(row.lastVisitedAt))
          ))
        ) {
          throw new Error("Unique URL summary response was invalid.");
        }
        if (active) setUrlSummaryRows(data.urls);
      } catch {
        if (active) setUrlSummaryError("Unable to load unique URLs. Please retry.");
      } finally {
        if (active) setUrlSummaryLoading(false);
      }
    };
    loadUrlSummary();
    return () => {
      active = false;
    };
  }, [isUrlSummaryOpen, range, from, to]);

  const toggleUrlSummarySort = (key) => {
    setUrlSummarySort((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc"
    }));
  };

  const sortedUrlSummaryRows = [...urlSummaryRows].sort((left, right) => {
    let comparison = 0;
    if (urlSummarySort.key === "rank") {
      comparison = urlSummaryRows.indexOf(left) - urlSummaryRows.indexOf(right);
    } else if (urlSummarySort.key === "url") {
      comparison = (left.url || "").localeCompare(right.url || "", undefined, { sensitivity: "base" });
    } else if (urlSummarySort.key === "visits") {
      comparison = Number(left.visits) - Number(right.visits);
    } else if (urlSummarySort.key === "firstVisitedAt") {
      comparison = Date.parse(left.firstVisitedAt) - Date.parse(right.firstVisitedAt);
    } else if (urlSummarySort.key === "lastVisitedAt") {
      comparison = Date.parse(left.lastVisitedAt) - Date.parse(right.lastVisitedAt);
    }
    return urlSummarySort.direction === "asc" ? comparison : -comparison;
  });

  const exportDateDetailsCsv = async () => {
    setDetailExporting(true);
    setDetailExportError("");
    try {
      const token = getEffectiveAuthToken();
      const search = detailSearchTerm.trim();
      const logs = [];
      let totalVisits = 0;
      let totalPages = null;

      for (let pageNumber = 1; totalPages === null || pageNumber <= totalPages; pageNumber += 1) {
        const params = new URLSearchParams({ page: String(pageNumber) });
        if (search) params.set("search", search);
        const response = await axios.get(
          `${API_BASE_URL}/admin/visitor-logs/${selectedDate}?${params.toString()}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const data = response?.data;
        if (
          !Array.isArray(data?.logs) ||
          !Number.isSafeInteger(Number(data.totalVisits)) ||
          Number(data.totalVisits) < 0 ||
          data.logs.some((log) => (
            !log ||
            !Number.isFinite(Date.parse(log.visitedAt)) ||
            typeof log.visitedUrl !== "string" ||
            !Number.isSafeInteger(Number(log.visitCount)) ||
            Number(log.visitCount) < 1
          ))
        ) {
          throw new Error("Visitor log export response was invalid.");
        }
        if (pageNumber === 1) {
          totalVisits = Number(data.totalVisits);
          totalPages = Math.ceil(totalVisits / PAGE_SIZE);
        }
        if (Number(data.totalVisits) !== totalVisits) {
          throw new Error("Visitor log count changed during export.");
        }
        logs.push(...data.logs);
      }

      if (logs.length !== totalVisits) {
        throw new Error("Visitor log export was incomplete.");
      }

      const sortedLogs = logs
        .map((log, index) => ({ log, index }))
        .sort((left, right) => {
          let comparison = 0;
          if (detailSort.key === "srNo") {
            comparison = left.index - right.index;
          } else if (detailSort.key === "date") {
            comparison = selectedDate.localeCompare(selectedDate);
          } else if (detailSort.key === "time") {
            comparison = Date.parse(left.log.visitedAt) - Date.parse(right.log.visitedAt);
          } else if (["country", "state", "city"].includes(detailSort.key)) {
            comparison = (left.log[detailSort.key] || "").localeCompare(
              right.log[detailSort.key] || "",
              undefined,
              { sensitivity: "base" }
            );
          } else if (detailSort.key === "url") {
            comparison = (left.log.visitedUrl || "").localeCompare(right.log.visitedUrl || "", undefined, {
              sensitivity: "base"
            });
          } else if (detailSort.key === "visitCount") {
            comparison = Number(left.log.visitCount) - Number(right.log.visitCount);
          }
          return (detailSort.direction === "asc" ? comparison : -comparison) || left.index - right.index;
        })
        .map(({ log }) => log);
      const rows = sortedLogs.map((log, index) => [
        index + 1,
        formatCardDate(selectedDate),
        formatIndiaTime(log.visitedAt, {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
          hour12: true
        }),
        log.country || "Not available",
        log.state || "Not available",
        log.city || "Not available",
        log.visitedUrl || "Not recorded",
        Number(log.visitCount)
      ]);
      downloadVisitorLogsCsv(
        `visitor-logs-${selectedDate}.csv`,
        ["Sr No", "Date", "Time (IST)", "Country", "State/Province", "City", "Visited URL", "Visit Count"],
        rows
      );
    } catch {
      setDetailExportError("Unable to export all visit details. Please retry.");
    } finally {
      setDetailExporting(false);
    }
  };

  const exportUrlSummaryCsv = () => {
    const rows = sortedUrlSummaryRows.map((row, index) => [
      index + 1,
      row.url,
      Number(row.visits),
      formatIndiaTime(row.firstVisitedAt, {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      }),
      formatIndiaTime(row.lastVisitedAt, {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      })
    ]);
    downloadVisitorLogsCsv(
      "unique-visited-urls.csv",
      ["Sr No", "Visited URL", "Visits", "First visit (IST)", "Last visit (IST)"],
      rows
    );
  };

  useEffect(() => {
    let frameId;
    const resetTableScroll = () => {
      if (detailTableWrapRef.current) {
        detailTableWrapRef.current.scrollTop = 0;
        detailTableWrapRef.current.scrollLeft = 0;
      }
    };
    resetTableScroll();
    frameId = window.requestAnimationFrame(resetTableScroll);
    return () => window.cancelAnimationFrame(frameId);
  }, [detailPage, detailSearchTerm, detailRows, detailSort]);

  const totalPages = Math.max(1, totalMonths);
  const detailTotalPages = Math.max(1, Math.ceil(detailTotal / PAGE_SIZE));
  const today = getIndiaDateKey();
  const yesterday = (() => {
    const [year, month, day] = today.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day - 1));
    return date.toISOString().slice(0, 10);
  })();
  const getGrowthIndicator = (currentVisits, previousVisits) => {
    if (previousVisits === null || previousVisits === undefined) return null;
    const current = Number(currentVisits || 0);
    const previous = Number(previousVisits || 0);
    if (previous === 0) return current === 0 ? null : { direction: "up", percent: 100 };
    const percent = ((current - previous) / previous) * 100;
    return {
      direction: percent > 0 ? "up" : percent < 0 ? "down" : "flat",
      percent: Math.abs(percent)
    };
  };
  const formatCardDate = (date) => {
    const [year, month, day] = date.split("-").map(Number);
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${String(day).padStart(2, "0")}-${monthNames[month - 1]}-${year}`;
  };
  const openDetails = (date) => {
    setSelectedDate(date);
    setDetailPage(1);
    setDetailRows([]);
    setDetailTotal(0);
    setDetailError("");
    setDetailSearchTerm("");
    setDetailSort({ key: "time", direction: "desc" });
  };

  const toggleDetailSort = (key) => {
    setDetailSort((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc"
    }));
  };

  const sortedDetailRows = [...detailRows].sort((left, right) => {
    let comparison = 0;
    if (detailSort.key === "srNo") {
      comparison = detailRows.indexOf(left) - detailRows.indexOf(right);
    } else if (detailSort.key === "date") {
      comparison = selectedDate.localeCompare(selectedDate);
    } else if (detailSort.key === "time") {
      comparison = Date.parse(left.visitedAt) - Date.parse(right.visitedAt);
    } else if (["country", "state", "city"].includes(detailSort.key)) {
      comparison = (left[detailSort.key] || "").localeCompare(
        right[detailSort.key] || "",
        undefined,
        { sensitivity: "base" }
      );
    } else if (detailSort.key === "url") {
      comparison = (left.visitedUrl || "").localeCompare(right.visitedUrl || "", undefined, {
        sensitivity: "base"
      });
    } else if (detailSort.key === "visitCount") {
      comparison = Number(left.visitCount) - Number(right.visitCount);
    }
    return detailSort.direction === "asc" ? comparison : -comparison;
  });

  return (
    <section className="gfx-analytics__section-panel gfx-analytics__visitor-logs" aria-label="Visitor logs">
      <div className="gfx-analytics__visitor-logs-summary" aria-label="Visitor log summary">
        <article>
          <span>Total visits</span>
          <strong><AnimatedVisitCount value={totalVisits} /></strong>
        </article>
        <button type="button" className="gfx-analytics__visitor-logs-summary-card" onClick={() => setIsUrlSummaryOpen(true)}>
          <span>Total unique URL</span>
          <strong><AnimatedVisitCount value={totalUniqueUrls} label="unique URLs" /></strong>
        </button>
        <article>
          <span>Total unique visitors</span>
          <strong><AnimatedVisitCount value={totalUniqueVisitors} label="unique visitors" /></strong>
        </article>
      </div>

      <header className="gfx-analytics__visitor-logs-header">
        <div>
          <h3>Visitor logs</h3>
          <p>Page 1 shows the current month; next pages show older months. Today updates every 30 seconds.</p>
        </div>
      </header>

      {loading ? <p role="status">Loading visitor logs…</p> : null}
      {error ? (
        <div className="gfx-analytics__visitor-logs-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)}>Retry</button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? <p>No visitor logs have been recorded yet.</p> : null}
      {!loading && !error && rows.length > 0 ? (
        <>
          <div className="gfx-analytics__visitor-logs-cards">
            {rows.map((row) => (
              <button
                type="button"
                key={row.date}
                className={`gfx-analytics__visitor-logs-card${row.date === today ? " is-today" : ""}`}
                aria-label={`Show visits for ${row.date === today ? "today" : row.date === yesterday ? "yesterday" : formatCardDate(row.date)}, ${row.visits} visits`}
                onClick={() => openDetails(row.date)}
              >
                <span>{row.date === today ? "Today" : row.date === yesterday ? "Yesterday" : formatCardDate(row.date)}</span>
                {row.date === today ? <small>Live</small> : null}
                {getGrowthIndicator(row.visits, row.previousVisits) ? (
                  <b
                    className={`gfx-analytics__visitor-logs-growth is-${getGrowthIndicator(row.visits, row.previousVisits).direction}`}
                    aria-label={`${getGrowthIndicator(row.visits, row.previousVisits).direction === "up" ? "Grew" : getGrowthIndicator(row.visits, row.previousVisits).direction === "down" ? "Decreased" : "No change"} ${getGrowthIndicator(row.visits, row.previousVisits).percent.toFixed(2)} percent compared with previous date`}
                  >
                    {getGrowthIndicator(row.visits, row.previousVisits).direction === "up" ? "↑" : getGrowthIndicator(row.visits, row.previousVisits).direction === "down" ? "↓" : "→"} {getGrowthIndicator(row.visits, row.previousVisits).percent.toFixed(2)}%
                  </b>
                ) : null}
                <strong><AnimatedVisitCount value={row.visits} /></strong>
                <em>Visits</em>
              </button>
            ))}
          </div>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalImages={totalMonths}
            setCurrentPage={setPage}
            darkMode={darkMode}
            totalLabel="Total Months"
            className="gfx-analytics__visitor-logs-pagination"
          />
        </>
      ) : null}

      {selectedDate ? (
        <div
          className="gfx-analytics__visitor-logs-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedDate(null);
          }}
        >
          <section
            className="gfx-analytics__visitor-logs-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Visitor logs for ${formatCardDate(selectedDate)}`}
          >
            <header>
              <div className="gfx-analytics__visitor-logs-modal-title">
                <span>Visitor logs</span>
                <h3>{formatCardDate(selectedDate)}</h3>
              </div>
              <div className="gfx-analytics__visitor-logs-modal-center">
                <label>
                  <span className="gfx-analytics__visitor-logs-search-label">Search visited URLs</span>
                  <input
                    type="search"
                    value={detailSearchTerm}
                    placeholder="Search visited URLs..."
                    onChange={(event) => {
                      setDetailSearchTerm(event.target.value);
                      setDetailPage(1);
                    }}
                  />
                </label>
              </div>
              <div className="gfx-analytics__visitor-logs-modal-actions">
                <p>
                  <strong>{detailTotal.toLocaleString()}</strong>
                  <span>Visits</span>
                </p>
                <button
                  type="button"
                  className="gfx-analytics__visitor-logs-export"
                  aria-label="Export visitor logs CSV"
                  title={detailExporting ? "Preparing CSV" : "Export all pages as CSV"}
                  onClick={exportDateDetailsCsv}
                  disabled={detailRows.length === 0 || detailLoading || detailExporting}
                >
                  <CsvExportIcon />
                </button>
                <button type="button" aria-label="Close visitor logs" onClick={() => setSelectedDate(null)}>×</button>
              </div>
            </header>
            {detailExporting ? <p role="status">Preparing CSV for all pages…</p> : null}
            {detailExportError ? <p role="alert">{detailExportError}</p> : null}
            {detailLoading ? <p role="status">Loading visit details…</p> : null}
            {detailError ? <p role="alert">{detailError}</p> : null}
            {!detailLoading && !detailError && detailRows.length === 0 ? <p>No visits found for this date.</p> : null}
            {!detailLoading && !detailError && detailRows.length > 0 ? (
              <>
                <div ref={detailTableWrapRef} className="gfx-analytics__visitor-logs-modal-table-wrap">
                  <table className="gfx-analytics__visitor-logs-modal-table gfx-analytics__visitor-logs-detail-table">
                    <thead>
                      <tr>
                        {[
                          ["srNo", "Sr No"],
                          ["date", "Date"],
                          ["time", "Time (IST)"],
                          ["country", "Country"],
                          ["state", "State/Province"],
                          ["city", "City"],
                          ["url", "Visited URL"],
                          ["visitCount", "Visit Count"]
                        ].map(([key, label]) => (
                          <th
                            key={key}
                            scope="col"
                            aria-sort={detailSort.key === key
                              ? detailSort.direction === "asc" ? "ascending" : "descending"
                              : "none"}
                          >
                            <button type="button" onClick={() => toggleDetailSort(key)}>
                              <span>{label}</span>
                              <span aria-hidden="true">
                                {detailSort.key === key
                                  ? detailSort.direction === "asc" ? "↑" : "↓"
                                  : "↕"}
                              </span>
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDetailRows.map((log, index) => (
                        <tr key={`${log.visitedAt}-${index}`}>
                          <td>{(detailPage - 1) * PAGE_SIZE + index + 1}</td>
                          <td>{formatCardDate(selectedDate)}</td>
                          <td>{formatIndiaTime(log.visitedAt, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })}</td>
                          <td>{log.country || "Not available"}</td>
                          <td>{log.state || "Not available"}</td>
                          <td>{log.city || "Not available"}</td>
                          <td>
                            {log.visitedUrl ? (
                              <a
                                className="gfx-analytics__visitor-log-url"
                                href={log.visitedUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={log.visitedUrl}
                              >
                                {log.visitedUrl}
                              </a>
                            ) : "Not recorded"}
                          </td>
                          <td>{Number(log.visitCount).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={detailPage}
                  totalPages={detailTotalPages}
                  totalImages={detailTotal}
                  setCurrentPage={setDetailPage}
                  darkMode={darkMode}
                  totalLabel="Total Visits"
                  className="gfx-analytics__visitor-logs-pagination"
                />
              </>
            ) : null}

          </section>
        </div>
      ) : null}

      {isUrlSummaryOpen ? (
        <div
          className="gfx-analytics__visitor-logs-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsUrlSummaryOpen(false);
          }}
        >
          <section
            className="gfx-analytics__visitor-logs-modal gfx-analytics__visitor-logs-url-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Unique visited URLs"
          >
            <header>
              <div className="gfx-analytics__visitor-logs-modal-title">
                <span>Visitor logs</span>
                <h3>Unique visited URLs</h3>
              </div>
              <div className="gfx-analytics__visitor-logs-modal-actions">
                <button
                  type="button"
                  className="gfx-analytics__visitor-logs-export"
                  aria-label="Export unique visited URLs CSV"
                  title="Export CSV"
                  onClick={exportUrlSummaryCsv}
                  disabled={urlSummaryRows.length === 0}
                >
                  <CsvExportIcon />
                </button>
                <button type="button" aria-label="Close unique URLs" onClick={() => setIsUrlSummaryOpen(false)}>×</button>
              </div>
            </header>
            {urlSummaryLoading ? <p role="status">Loading unique URLs…</p> : null}
            {urlSummaryError ? <p role="alert">{urlSummaryError}</p> : null}
            {!urlSummaryLoading && !urlSummaryError && urlSummaryRows.length === 0 ? <p>No visited URLs found.</p> : null}
            {!urlSummaryLoading && !urlSummaryError && urlSummaryRows.length > 0 ? (
              <div className="gfx-analytics__visitor-logs-modal-table-wrap">
                <table className="gfx-analytics__visitor-logs-modal-table">
                  <thead>
                    <tr>
                      {[
                        ["rank", "Sr No"],
                        ["url", "Visited URL"],
                        ["visits", "Visits"],
                        ["firstVisitedAt", "First visit (IST)"],
                        ["lastVisitedAt", "Last visit (IST)"]
                      ].map(([key, label]) => (
                        <th
                          key={key}
                          scope="col"
                          aria-sort={urlSummarySort.key === key
                            ? urlSummarySort.direction === "asc" ? "ascending" : "descending"
                            : "none"}
                        >
                          <button type="button" onClick={() => toggleUrlSummarySort(key)}>
                            <span>{label}</span>
                            <span aria-hidden="true">
                              {urlSummarySort.key === key
                                ? urlSummarySort.direction === "asc" ? "↑" : "↓"
                                : "↕"}
                            </span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedUrlSummaryRows.map((row, index) => (
                      <tr key={`${row.url}-${index}`}>
                          <td><span className="gfx-analytics__visitor-logs-url-rank">{index + 1}</span></td>
                          <td className="gfx-analytics__visitor-logs-url-cell">
                          {row.url === "Not recorded" ? row.url : (
                            <a href={row.url} target="_blank" rel="noreferrer">{row.url}</a>
                          )}
                        </td>
                          <td><span className="gfx-analytics__visitor-logs-url-visits">{Number(row.visits).toLocaleString()}</span></td>
                          <td><time>{formatIndiaTime(row.firstVisitedAt, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })}</time></td>
                          <td><time>{formatIndiaTime(row.lastVisitedAt, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })}</time></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}
