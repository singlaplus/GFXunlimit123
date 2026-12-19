import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { buildAuthHeaders, clearAuthSessionStorage, hasActiveSession } from "../utils/authSession";
import {
  ACTIVITY_THROTTLE_MS,
  INACTIVITY_TIMEOUT_MS,
  INACTIVITY_CHANNEL_NAME,
  INACTIVITY_STORAGE_KEY,
  clearLastActivityAt,
  getRemainingInactivityMs,
  readLastActivityAt,
  writeLastActivityAt,
} from "../utils/inactivitySession";

const SERVER_ACTIVITY_SYNC_INTERVAL_MS = 30 * 1000;

const InactivitySessionContext = createContext(null);

export function InactivitySessionProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [authenticated, setAuthenticated] = useState(hasActiveSession);
  const [lastActivityAt, setLastActivityAt] = useState(readLastActivityAt);
  const [remainingMs, setRemainingMs] = useState(INACTIVITY_TIMEOUT_MS);
  const lastRecordedActivity = useRef(readLastActivityAt());
  const lastSyncedActivity = useRef(0);
  const lastActivitySyncAttempt = useRef(0);
  const activitySyncInFlight = useRef(false);
  const loggingOut = useRef(false);
  const channelRef = useRef(null);
  const currentLocation = `${location.pathname}${location.search}`;
  const previousLocation = useRef(currentLocation);

  const broadcastActivity = useCallback((timestamp) => {
    if (channelRef.current) channelRef.current.postMessage({ type: "activity", timestamp });
  }, []);

  const expireSession = useCallback(async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    try {
      await axios.post(`${API_BASE_URL}/logout`, {}, { withCredentials: true });
    } catch (error) {
      // Clearing local state and redirecting must still happen when the server is unavailable.
    } finally {
      clearAuthSessionStorage();
      clearLastActivityAt();
      setAuthenticated(false);
      setLastActivityAt(0);
      setRemainingMs(0);
      lastRecordedActivity.current = 0;
      lastSyncedActivity.current = 0;
      window.dispatchEvent(new Event("auth-changed"));
      toast.error("Your session expired due to inactivity. Please log in again.");
      navigate("/", { replace: true });
      loggingOut.current = false;
    }
  }, [navigate]);

  const syncActivityToServer = useCallback((timestamp, { force = false, keepalive = false } = {}) => {
    if (!authenticated || timestamp <= lastSyncedActivity.current) return;
    if (!force && timestamp - lastActivitySyncAttempt.current < SERVER_ACTIVITY_SYNC_INTERVAL_MS) return;
    if (!keepalive && activitySyncInFlight.current) return;

    lastActivitySyncAttempt.current = timestamp;
    const applyServerActivity = () => {
      lastSyncedActivity.current = Math.max(lastSyncedActivity.current, timestamp);
    };

    if (keepalive) {
      fetch(`${API_BASE_URL}/session/activity`, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeaders(),
        },
        body: "{}",
      }).then((response) => {
        if (!response.ok) return;
        applyServerActivity();
      }).catch((error) => {
        console.warn("Could not sync session activity while closing the page:", error.message || error);
      });
      return;
    }

    activitySyncInFlight.current = true;
    axios.post(`${API_BASE_URL}/session/activity`, {}, {
      withCredentials: true,
      headers: buildAuthHeaders(),
    }).then((response) => {
      applyServerActivity();
    }).catch((error) => {
      lastActivitySyncAttempt.current = 0;
      if (error.response?.status !== 401) {
        console.error("Could not sync session activity:", error.message || error);
      }
    }).finally(() => {
      activitySyncInFlight.current = false;
    });
  }, [authenticated]);

  const recordActivity = useCallback((timestamp = Date.now(), { broadcast = true } = {}) => {
    if (!authenticated) return;
    const previousActivity = lastRecordedActivity.current || lastActivityAt;
    if (previousActivity && timestamp - previousActivity >= INACTIVITY_TIMEOUT_MS) {
      setRemainingMs(0);
      expireSession();
      return;
    }
    if (timestamp - lastRecordedActivity.current < ACTIVITY_THROTTLE_MS) return;

    lastRecordedActivity.current = timestamp;
    writeLastActivityAt(timestamp);
    setLastActivityAt(timestamp);
    setRemainingMs(INACTIVITY_TIMEOUT_MS);
    if (broadcast) broadcastActivity(timestamp);
    syncActivityToServer(timestamp);
  }, [authenticated, broadcastActivity, expireSession, lastActivityAt, syncActivityToServer]);

  useEffect(() => {
    const syncAuth = () => {
      const active = hasActiveSession();
      const savedActivityAt = readLastActivityAt();
      setAuthenticated(active);
      if (!active) {
        clearLastActivityAt();
        setLastActivityAt(0);
        setRemainingMs(0);
        lastRecordedActivity.current = 0;
        lastSyncedActivity.current = 0;
      } else {
        lastRecordedActivity.current = savedActivityAt;
        setLastActivityAt(savedActivityAt);
        setRemainingMs(savedActivityAt
          ? getRemainingInactivityMs(savedActivityAt)
          : INACTIVITY_TIMEOUT_MS);
      }
    };
    window.addEventListener("auth-changed", syncAuth);
    const handleSessionExpired = () => expireSession();
    window.addEventListener("auth-session-expired", handleSessionExpired);
    return () => {
      window.removeEventListener("auth-changed", syncAuth);
      window.removeEventListener("auth-session-expired", handleSessionExpired);
    };
  }, [expireSession]);

  useEffect(() => {
    if (!authenticated) return undefined;
    // Scroll events also fire during carousel autoplay; only user input resets inactivity.
    const events = ["click", "keydown", "touchstart", "input", "change", "wheel", "pointerdown"];
    const handleActivity = () => recordActivity();
    events.forEach((eventName) => window.addEventListener(eventName, handleActivity, { passive: true, capture: true }));
    return () => {
      events.forEach((eventName) => window.removeEventListener(eventName, handleActivity, true));
    };
  }, [authenticated, recordActivity]);

  useEffect(() => {
    if (!authenticated) return undefined;
    if (previousLocation.current !== currentLocation) {
      previousLocation.current = currentLocation;
      recordActivity();
    }
  }, [currentLocation, authenticated, recordActivity]);

  useEffect(() => {
    if (!authenticated) return undefined;
    const handlePageHide = () => {
      if (lastRecordedActivity.current > lastSyncedActivity.current) {
        syncActivityToServer(lastRecordedActivity.current, { force: true, keepalive: true });
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [authenticated, syncActivityToServer]);

  useEffect(() => {
    if (!authenticated) return undefined;
    const handleStorage = (event) => {
      if (event.key !== INACTIVITY_STORAGE_KEY || !event.newValue) return;
      const timestamp = Number(event.newValue);
      if (Number.isFinite(timestamp) && timestamp > lastActivityAt) {
        lastRecordedActivity.current = timestamp;
        setLastActivityAt(timestamp);
        syncActivityToServer(timestamp);
      }
    };
    const handleChannel = (event) => {
      const timestamp = Number(event.data?.timestamp);
      if (event.data?.type === "activity" && Number.isFinite(timestamp) && timestamp > lastActivityAt) {
        lastRecordedActivity.current = timestamp;
        writeLastActivityAt(timestamp);
        setLastActivityAt(timestamp);
        syncActivityToServer(timestamp);
      }
    };
    window.addEventListener("storage", handleStorage);
    if (typeof BroadcastChannel !== "undefined") {
      channelRef.current = new BroadcastChannel(INACTIVITY_CHANNEL_NAME);
      channelRef.current.addEventListener("message", handleChannel);
    }
    return () => {
      window.removeEventListener("storage", handleStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [authenticated, lastActivityAt, syncActivityToServer]);

  useEffect(() => {
    if (!authenticated) return undefined;
    const update = () => {
      const currentLastActivity = readLastActivityAt() || lastActivityAt;
      if (!currentLastActivity) {
        setRemainingMs(INACTIVITY_TIMEOUT_MS);
        return;
      }

      const nextRemaining = getRemainingInactivityMs(currentLastActivity);
      setRemainingMs(nextRemaining);
      if (nextRemaining <= 0) expireSession();
    };
    update();
    const interval = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [authenticated, expireSession, lastActivityAt]);

  const value = {
    authenticated,
    lastActivityAt,
    remainingMs,
    recordActivity: () => recordActivity(),
    continueSession: () => recordActivity(),
  };

  return <InactivitySessionContext.Provider value={value}>{children}</InactivitySessionContext.Provider>;
}

export const useInactivitySession = () => useContext(InactivitySessionContext) || {
  authenticated: false,
  remainingMs: 0,
  recordActivity: () => {},
  continueSession: () => {},
};