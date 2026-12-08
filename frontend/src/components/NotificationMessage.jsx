import React from "react";
import "./NotificationMessage.css";

const GOOGLE_MAPS_URL_PATTERN = /https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=[^\s)]+/gi;

function getGoogleMapsUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:"
      || url.hostname !== "www.google.com"
      || url.pathname !== "/maps/search/"
      || url.searchParams.get("api") !== "1") {
      return null;
    }

    const coordinates = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(url.searchParams.get("query") || "");
    if (!coordinates) return null;

    const latitude = Number(coordinates[1]);
    const longitude = Number(coordinates[2]);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return null;
    }

    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
  } catch {
    return null;
  }
}

function renderLinkedText(text, keyPrefix) {
  const matches = [...text.matchAll(new RegExp(GOOGLE_MAPS_URL_PATTERN))];
  if (!matches.length) return text;

  const content = [];
  let cursor = 0;

  matches.forEach((match, index) => {
    const mapUrl = getGoogleMapsUrl(match[0]);
    if (!mapUrl) return;

    const matchEnd = match.index + match[0].length;
    let prefix = text.slice(cursor, match.index);
    const isParenthesized = prefix.endsWith("(") && text[matchEnd] === ")";
    if (isParenthesized) {
      prefix = prefix.slice(0, -1);
    }
    content.push(prefix);
    content.push(
      <a
        key={`${keyPrefix}-${match.index}-${index}`}
        className="notification-map-link"
        href={mapUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open approximate login location in Google Maps"
      >
        Open in Google Maps
      </a>
    );
    cursor = matchEnd + (isParenthesized ? 1 : 0);
  });

  content.push(text.slice(cursor));
  return content;
}

function formatAttemptTime(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;

  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return `${values.day}-${values.month}-${values.year} ${values.hour}:${values.minute}:${values.second} ${values.dayPeriod.toUpperCase()} IST`;
}

function labelIpAddress(ip) {
  const address = ip.trim();
  const ipv4Octets = address.split(".");
  const isIpv4 = ipv4Octets.length === 4
    && ipv4Octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255);

  if (address.includes(":")) return `IPv6 ${address}`;
  if (isIpv4) return `IP4 ${address}`;
  return address || "Unavailable";
}

function parseLoginSecurityAlert(text) {
  const lines = text.split(/\r?\n/);
  const header = /^Login security escalation for (.+): (locked_30m|locked_7d|permanent)\.$/.exec(lines[0] || "");
  if (!header || lines[1] !== "Failed attempts:") return null;

  const attempts = lines.slice(2)
    .map((line) => {
      const fields = line.split(" | ");
      const ipField = fields.find((field) => field.startsWith("IP ") && !field.startsWith("IP location "));
      const ipLocationField = fields.find((field) => field.startsWith("IP location "));
      const browserLocationField = fields.find((field) => field.startsWith("Browser location "));

      return {
        timestamp: fields[0]?.trim() || "",
        ip: ipField?.slice("IP ".length) || "Unavailable",
        ipLocation: ipLocationField?.slice("IP location ".length) || "Unavailable",
        browserLocation: browserLocationField?.slice("Browser location ".length) || "Unavailable / not granted",
      };
    })
    .filter((attempt) => attempt.timestamp && attempt.timestamp !== "No attempt details recorded.");

  return {
    username: header[1],
    stage: header[2],
    attempts,
  };
}

function sanitizeLoginSecurityMessage(text) {
  const escalation = /^Login security escalation for .+?: (locked_30m|locked_7d|permanent)\./i.exec(text);
  if (escalation) {
    const lockLabel = {
      locked_30m: "30-minute",
      locked_7d: "7-day",
      permanent: "permanent",
    }[escalation[1].toLowerCase()];
    return `Login security update: your account has a ${lockLabel} lock.`;
  }
  if (/^Suspicious login activity detected for\b/i.test(text) || /Failed attempts:/i.test(text)) {
    return "Multiple failed login attempts were recorded.";
  }
  if (/^Failed login attempt for\b/i.test(text)
    || /(?:geo location:|IP location\b|Browser location\b|Approximate Google Maps location:)/i.test(text)) {
    return "Login attempt failed.";
  }
  return text;
}

export default function NotificationMessage({ message, isAdmin = false }) {
  const rawText = typeof message === "string" ? message : "";
  const text = isAdmin ? rawText : sanitizeLoginSecurityMessage(rawText);
  const alert = isAdmin ? parseLoginSecurityAlert(text) : null;

  if (!alert) return renderLinkedText(text, "notification-map");

  const stageLabels = {
    locked_30m: "30-minute lock",
    locked_7d: "7-day lock",
    permanent: "Permanent block",
  };

  return (
    <section className="login-security-alert" aria-label={`Login security alert for ${alert.username}`}>
      <header className="login-security-alert-heading">
        <span className="login-security-alert-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M12 3 19 6v5c0 4.5-2.9 7.8-7 10-4.1-2.2-7-5.5-7-10V6l7-3Z" />
            <path d="M12 8v4m0 3h.01" />
          </svg>
        </span>
        <span className="login-security-alert-title">
          <span className="login-security-alert-eyebrow">ACCOUNT SECURITY</span>
          <strong>Login security escalation</strong>
          <span className="login-security-alert-account">
            Account <strong>{alert.username}</strong> · {alert.attempts.length} failed attempt{alert.attempts.length === 1 ? "" : "s"}
          </span>
        </span>
        <span className="login-security-alert-stage">{stageLabels[alert.stage]}</span>
      </header>
      {alert.attempts.length > 0 ? (
        <>
          <div className="login-security-attempts-heading">
            <strong>Attempt history</strong>
            <span>{alert.attempts.length} event{alert.attempts.length === 1 ? "" : "s"}</span>
          </div>
          <ol className="login-security-attempt-list">
            {alert.attempts.map((attempt, index) => (
              <li key={`${attempt.timestamp}-${index}`}>
                <article className="login-security-attempt">
                  <div className="login-security-attempt-heading">
                    <span className="login-security-attempt-number">{String(index + 1).padStart(2, "0")}</span>
                    <time dateTime={attempt.timestamp}>{formatAttemptTime(attempt.timestamp)}</time>
                    <span className="login-security-attempt-status">FAILED LOGIN</span>
                  </div>
                  <dl className="login-security-attempt-details">
                    <div>
                      <dt>IP address</dt>
                      <dd>{labelIpAddress(attempt.ip)}</dd>
                    </div>
                    <div>
                      <dt>IP location</dt>
                      <dd>{renderLinkedText(attempt.ipLocation, `ip-location-${index}`)}</dd>
                    </div>
                    <div>
                      <dt>Browser location</dt>
                      <dd>{renderLinkedText(attempt.browserLocation, `browser-location-${index}`)}</dd>
                    </div>
                  </dl>
                </article>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="login-security-alert-empty">No failed-attempt details recorded.</p>
      )}
    </section>
  );
}
