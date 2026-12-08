import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./AdminPanel.css";

const formatLoginSecurityTimestamp = (value) => {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  return `${values.day}-${values.month}-${values.year} ${values.hour}:${values.minute}:${values.second} ${values.dayPeriod.toUpperCase()} IST`;
};

const formatLoginSecurityMonitoringRemaining = (monitoringUntil, now) => {
  const remainingMs = new Date(monitoringUntil || "").getTime() - now;
  if (!Number.isFinite(remainingMs)) return null;
  if (remainingMs <= 0) return "Monitoring period complete";

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(remainingSeconds / 86400);
  const hours = Math.floor((remainingSeconds % 86400) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;
  return `Monitoring time left: ${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
};

const getLoginSecurityStateBadgeLabel = (stage, monitoringActive, monitoringUntil) => {
  if (stage === "permanent") return "ADMIN ACTION REQUIRED";
  if (["locked_30m", "locked_7d"].includes(stage)) return "LOCK ACTIVE";
  if (stage?.startsWith("challenge")) return "VERIFICATION REQUIRED";
  if (monitoringActive) return "MONITORING";
  return monitoringUntil ? "MONITORING COMPLETE" : "NO ACTIVE MONITORING";
};

const getLoginSecurityStageLabel = (stage) => ({
  normal: "No active lock",
  challenge_initial: "Location verification required",
  cycle_active: "Security cycle active",
  locked_30m: "30-minute lock",
  after_30m: "30-minute lock ended",
  locked_7d: "7-day lock",
  post_7d: "7-day lock ended",
  challenge_escalated: "Location verification required",
  permanent: "Permanent block",
}[stage] || String(stage || "No login security history").replaceAll("_", " "));

const formatLoginSecurityIp = (value) => {
  const address = String(value || "").trim();
  if (!address) return "Not recorded";
  if (address.includes(":")) return `IPv6 ${address}`;
  const ipv4Octets = address.split(".");
  const isIpv4 = ipv4Octets.length === 4
    && ipv4Octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255);
  return isIpv4 ? `IP4 ${address}` : address;
};

export default function LoginSecurityDetailsModal({
  user,
  details,
  loading,
  unlocking,
  resetting,
  onClose,
  onUnblock,
  onResetCycle,
  darkMode = false,
  accountType = "Customer",
}) {
  const contentRef = useRef(null);
  const [now, setNow] = useState(Date.now());
  const isOpen = Boolean(user);
  const userId = user?.id;
  const monitoringUntil = details?.monitoring?.monitoringUntil;
  const monitoringActive = Boolean(
    details?.monitoring?.active && new Date(monitoringUntil || "").getTime() > now
  );
  const attempts = details?.attempts || [];
  const messages = details?.messages || [];

  useEffect(() => {
    if (isOpen && contentRef.current) contentRef.current.scrollTop = 0;
  }, [isOpen, userId]);

  useEffect(() => {
    if (!isOpen || !monitoringActive) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, monitoringActive]);

  if (!user) return null;

  const modal = (
    <div
      className={`login-security-modal-backdrop${darkMode ? " is-dark" : ""}`}
      role="presentation"
      onClick={onClose}
    >
      <section
        className="login-security-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Login security details for ${user.username}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="login-security-modal__header">
          <div className="login-security-modal__heading">
            <span className="login-security-modal__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M12 3 19 6v5c0 4.5-2.9 7.8-7 10-4.1-2.2-7-5.5-7-10V6l7-3Z" />
                <path d="M12 8v4m0 3h.01" />
              </svg>
            </span>
            <div>
              <span className="login-security-modal__eyebrow">{accountType.toUpperCase()} SECURITY AUDIT</span>
              <h2>Login security details</h2>
              <p>{user.full_name || user.username} <span>·</span> @{user.username}</p>
            </div>
          </div>
          <div className="login-security-modal__header-actions">
            {details?.state && (details.state.cycle_started_at || details.state.stage !== "normal") && (
              <button
                type="button"
                className="login-security-modal__reset"
                onClick={onResetCycle}
                disabled={loading || unlocking || resetting}
                aria-label="Reset security cycle"
                title="Reset security cycle"
              >
                {resetting ? (
                  <span className="login-security-modal__spinner" aria-hidden="true" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M20 7v5h-5M4.6 9a7.5 7.5 0 0 1 12.7-2L20 12M4 17v-5h5m10.4 3a7.5 7.5 0 0 1-12.7 2L4 12" />
                  </svg>
                )}
              </button>
            )}
            <button type="button" className="login-security-modal__close" onClick={onClose} aria-label="Close login security details">×</button>
          </div>
        </header>

        <div className="login-security-modal__content" ref={contentRef}>
          {loading ? (
            <div className="login-security-modal__loading" role="status">
              <span className="login-security-modal__spinner" aria-hidden="true" />
              <strong>Loading security history</strong>
              <span>Retrieving recorded login attempts…</span>
            </div>
          ) : details && (
            <>
              <section className="login-security-modal__state" aria-label="Current security status">
                <div className="login-security-modal__state-main">
                  <span className="login-security-modal__state-label">CURRENT SECURITY STATUS</span>
                  <strong>{getLoginSecurityStageLabel(details.state?.stage)}</strong>
                  {details.state?.cycle_started_at && (
                    <span>Cycle started {formatLoginSecurityTimestamp(details.state.cycle_started_at)}</span>
                  )}
                  {details.state?.lock_until && (
                    <span>Lock expires {formatLoginSecurityTimestamp(details.state.lock_until)}</span>
                  )}
                </div>
                <div className="login-security-modal__state-indicator">
                  <span className={`login-security-modal__state-badge login-security-modal__state-badge--${details.state?.stage === "permanent" || details.state?.stage === "locked_7d" || details.state?.stage === "locked_30m" ? "danger" : details.state?.stage?.startsWith("challenge") ? "warning" : "neutral"}`}>
                    {getLoginSecurityStateBadgeLabel(details.state?.stage, monitoringActive, monitoringUntil)}
                  </span>
                  {monitoringUntil && (
                    <span className="login-security-modal__monitoring-remaining" aria-label="Monitoring time remaining">
                      {formatLoginSecurityMonitoringRemaining(monitoringUntil, now)}
                    </span>
                  )}
                </div>
              </section>

              <div className="login-security-modal__metrics" aria-label="Security history summary">
                <div><span>Failed attempts</span><strong>{attempts.length}</strong></div>
                <div><span>Support messages</span><strong>{messages.length}</strong></div>
                <div><span>Security cycle</span><strong>{details.state?.cycle_started_at ? "Active" : "—"}</strong></div>
              </div>

              {["locked_30m", "locked_7d", "permanent"].includes(details.state?.stage) && (
                <div className="login-security-modal__admin-action">
                  <div>
                    <strong>{details.state?.stage === "permanent" ? "This account is permanently blocked" : "This account is currently locked"}</strong>
                    <span>You can manually clear the login security lock without changing the account status.</span>
                  </div>
                  <button type="button" onClick={onUnblock} disabled={unlocking}>
                    {unlocking ? "Unblocking…" : "Unblock login"}
                  </button>
                </div>
              )}

              <section className="login-security-modal__section" aria-labelledby="login-security-attempts-heading">
                <div className="login-security-modal__section-heading">
                  <div>
                    <span className="login-security-modal__eyebrow">AUDIT TIMELINE</span>
                    <h3 id="login-security-attempts-heading">Failed password attempts</h3>
                  </div>
                  <span className="login-security-modal__count">{attempts.length} events</span>
                </div>
                {attempts.length === 0 ? (
                  <div className="login-security-modal__empty">No failed password attempts have been recorded.</div>
                ) : (
                  <ol className="login-security-modal__attempts">
                    {attempts.map((attempt, index) => {
                      const browserCoordinates = attempt.browser_latitude != null && attempt.browser_longitude != null
                        ? `${attempt.browser_latitude}, ${attempt.browser_longitude}`
                        : null;
                      const browserMapUrl = browserCoordinates
                        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(browserCoordinates)}`
                        : null;
                      return (
                        <li key={attempt.id} className="login-security-modal__attempt">
                          <div className="login-security-modal__attempt-heading">
                            <div className="login-security-modal__attempt-label">
                              <span>{String(index + 1).padStart(2, "0")}</span>
                              <strong>Failed login</strong>
                            </div>
                            <time>{formatLoginSecurityTimestamp(attempt.attempted_at)}</time>
                          </div>
                          <dl className="login-security-modal__attempt-details">
                            <div>
                              <dt>IP address</dt>
                              <dd>{formatLoginSecurityIp(attempt.ip_address)}</dd>
                            </div>
                            <div>
                              <dt>IP geolocation</dt>
                              <dd>{attempt.ip_geo_location || "Unknown location"}</dd>
                              {attempt.ip_geo_map_url && <a href={attempt.ip_geo_map_url} target="_blank" rel="noopener noreferrer">Open IP map <span aria-hidden="true">↗</span></a>}
                            </div>
                            <div>
                              <dt>Browser location</dt>
                              <dd>{browserCoordinates
                                ? `${browserCoordinates}${attempt.browser_accuracy == null ? "" : ` (±${attempt.browser_accuracy} m)`}`
                                : "Not granted / unavailable"}</dd>
                              {browserMapUrl && <a href={browserMapUrl} target="_blank" rel="noopener noreferrer">Open browser map <span aria-hidden="true">↗</span></a>}
                            </div>
                          </dl>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              <section className="login-security-modal__section" aria-labelledby="login-security-messages-heading">
                <div className="login-security-modal__section-heading">
                  <div>
                    <span className="login-security-modal__eyebrow">SUPPORT HISTORY</span>
                    <h3 id="login-security-messages-heading">Messages sent while blocked</h3>
                  </div>
                  <span className="login-security-modal__count">{messages.length} messages</span>
                </div>
                {messages.length === 0 ? (
                  <div className="login-security-modal__empty">No support messages were sent during a lock.</div>
                ) : (
                  <div className="login-security-modal__messages">
                    {messages.map((message) => (
                      <article key={message.id}>
                        <div>
                          <strong>{message.message_type === "permanent" ? "Permanent block" : "7-day block"}</strong>
                          <time>{formatLoginSecurityTimestamp(message.created_at)}</time>
                        </div>
                        <p>{message.body}</p>
                        {(message.reply_email || details?.user?.email) && (
                          <p>Reply email: {message.reply_email || details.user.email}</p>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
