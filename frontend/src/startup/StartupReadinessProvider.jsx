import axios from "axios";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../utils/apiBaseUrl";
import { clearAuthSessionStorage, getEffectiveAuthToken, hasActiveSession, normalizeAuthToken } from "../utils/authSession";
import { readLastActivityAt, writeLastActivityAt } from "../utils/inactivitySession";
import { THEME_STORAGE_KEY } from "../utils/theme";
import { ADMIN_ROUTE_BASE_PATH } from "../utils/routeState";

const StartupReadinessContext = createContext(null);
const noop = () => {};
const UpcomingAssetStatusContext = createContext({
  statuses: {},
  registerAsset: () => noop,
  pollSequence: 0,
});
const DEFAULT_STARTUP_LOGO = "/api/files/branding/logo.png";
const DEFAULT_READINESS = {
  auth: { status: "ready", role: "" },
  branding: {},
  getServerNow: () => null,
  reportResource: noop,
  reportAvailability: noop,
  retryKey: 0,
  availabilityRetryKey: 0,
  routeId: "",
  routeReady: true,
};

function requirementsForRoute(pathname, search, role) {
  if (pathname === "/" || pathname === "/home") return ["catalog", "hero"];
  if (pathname === "/explore" || /^\/explore\/\d+$/.test(pathname) ||
      ["/search", "/photos", "/vectors", "/psd", "/psds", "/videos", "/templates"].includes(pathname)) {
    return ["catalog"];
  }
  if (pathname.startsWith("/asset/")) return ["asset"];
  if (pathname === "/pricing") return ["subscriptionPlans"];
  if (pathname === "/blog") return ["publicBlog"];
  if (pathname.startsWith("/blog/")) return ["publicBlogDetail"];
  if (pathname.startsWith("/c/c/c/c/")) return ["publicContributor"];
  if (pathname === "/account-settings") return ["accountSettings"];
  if (pathname === "/profile") return ["profile"];
  if (pathname === "/messages") return ["messages"];
  if (pathname === "/cart" || pathname === "/checkout") return ["cartCheckout"];
  if (pathname === "/checkout/subscription") return ["subscriptionCheckout"];
  if (pathname === "/orders" || pathname.startsWith("/orders/")) return ["orders"];
  if (pathname === "/payments") return ["payments"];
  if (pathname === "/favorites") return ["favorites"];
  if (pathname === "/downloads") return ["downloads"];
  if (pathname === "/myuploads") return ["myUploads"];
  const isDashboardPath = pathname === "/dashboard" || pathname === "/customer";
  const dashboardTab = new URLSearchParams(search).get("tab");
  if (isDashboardPath && [
    "starttaxform",
    "filltaxform",
    "filltaxform1",
    "filltaxform_review",
    "taxcenter",
  ].includes(dashboardTab)) return [];
  if (isDashboardPath && ["customer", "buyer"].includes(role)) {
    return ["customerDashboard"];
  }
  if (isDashboardPath && role === "admin") {
    return ["adminDashboard", "adminDashboardUsers", "adminDashboardCollections"];
  }
  if ((isDashboardPath || pathname === "/contributor") && role === "contributor") {
    return ["dashboard", "earnings", "contributorDashboard"];
  }
  const adminCommercePaths = [`${ADMIN_ROUTE_BASE_PATH}/commerce`];
  if (role === "admin" && adminCommercePaths.includes(pathname)) return ["adminCommerce"];
  const adminOrdersPaths = [`${ADMIN_ROUTE_BASE_PATH}/orders`];
  if (role === "admin" && adminOrdersPaths.includes(pathname)) return ["adminOrders"];
  const adminAnalyticsPaths = [`${ADMIN_ROUTE_BASE_PATH}/analytics`];
  if (role === "admin" && adminAnalyticsPaths.includes(pathname)) return ["adminAnalytics"];
  const adminPanelPaths = [ADMIN_ROUTE_BASE_PATH];
  const adminTab = new URLSearchParams(search).get("tab") || "";
  if (role === "admin" && adminPanelPaths.includes(pathname) && adminTab === "admin_dashboard") {
    return ["adminDashboard", "adminDashboardUsers", "adminDashboardCollections"];
  }
  if (role === "admin" && adminPanelPaths.includes(pathname) && adminTab === "users") {
    return ["adminUsers"];
  }
  if (role === "admin" && adminPanelPaths.includes(pathname) && adminTab === "myaccount") {
    return ["adminMyAccount"];
  }
  if (role === "admin" && adminPanelPaths.includes(pathname) && adminTab === "viewcontributor") {
    return ["adminContributors"];
  }
  if (role === "admin" && adminPanelPaths.includes(pathname) &&
      !["controls", "controls_blog", "admin_dashboard", "backup", "restore", "live-assets", "users", "myaccount", "viewcontributor"].includes(adminTab)) {
    return ["adminRoute"];
  }
  return [];
}

export function calculateReadinessProgress({
  healthReady,
  sessionReady,
  availabilityRequired,
  availabilityReady,
  requiredResources,
  resourceStates,
  pageReady,
}) {
  const completedTasks = [healthReady, sessionReady];
  if (availabilityRequired) completedTasks.push(availabilityReady);
  requiredResources.forEach((resource) => {
    completedTasks.push(resourceStates[resource]?.status === "ready");
  });

  const completedCount = completedTasks.filter(Boolean).length;
  const progress = Math.floor((completedCount / completedTasks.length) * 100);
  return pageReady && completedCount === completedTasks.length ? 100 : Math.min(progress, 99);
}

function validateHealthResponse(response) {
  if (response?.status !== 200 || !Array.isArray(response.data) || response.data.length === 0) {
    throw new Error("The backend health check returned an invalid response.");
  }
  const timestamp = response.data[0]?.now;
  if (typeof timestamp !== "string" && !(timestamp instanceof Date)) {
    throw new Error("The backend health check did not confirm PostgreSQL connectivity.");
  }
  if (!Number.isFinite(Date.parse(timestamp))) {
    throw new Error("The backend health check returned an invalid PostgreSQL timestamp.");
  }
  return Date.parse(timestamp);
}

function getStartupErrorMessage(error) {
  if (error?.message === "Network Error" || error?.code === "ERR_NETWORK" ||
      error?.message === "Request failed with status code 0") {
    return "We couldn’t reach the server. Please try again.";
  }

  if (error?.response) {
    return `The server returned HTTP ${error.response.status}.`;
  }

  return error?.message || "The backend or database could not be reached.";
}

function writeRestoredUser(user) {
  const token = normalizeAuthToken(getEffectiveAuthToken());
  if (token) localStorage.setItem("token", token);
  const serverActivityAt = Date.parse(user.lastActivityAt);
  const savedActivityAt = readLastActivityAt();
  if (Number.isFinite(serverActivityAt) && serverActivityAt > savedActivityAt) {
    writeLastActivityAt(serverActivityAt);
  }
  localStorage.setItem("username", user.username || "");
  localStorage.setItem("userId", String(user.id));
  localStorage.setItem("userRole", user.role || "");
  localStorage.setItem("email", user.email || "");
  localStorage.setItem("fullName", user.fullName || "");
  localStorage.setItem("userPermissions", JSON.stringify(user.customPermissions || {}));
}

function getStartupTheme() {
  const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (storedTheme === "dark" || storedTheme === "light") return storedTheme;

  const documentTheme = document.documentElement.getAttribute("data-theme");
  if (documentTheme === "dark" || documentTheme === "light") return documentTheme;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function LoadingScreen({ logo, logoKey, progress }) {
  const theme = getStartupTheme();
  return (
    <main className="startup-readiness-screen" data-theme={theme} role="status" aria-live="polite">
      <img
        key={`${logo}:${logoKey}`}
        className="startup-readiness-logo"
        src={`${API_BASE_URL}${logo}`}
        alt="GFXunlimit logo"
        style={{ visibility: "hidden" }}
        onLoad={(event) => { event.currentTarget.style.visibility = "visible"; }}
        onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
      />
      <div
        className="startup-readiness-progress"
        role="progressbar"
        aria-label="Page readiness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
    </main>
  );
}

function ErrorScreen({ message, onGoHome, onAutoRefresh, logo }) {
  const theme = getStartupTheme();
  const [refreshCountdown, setRefreshCountdown] = useState(5);

  useEffect(() => {
    let remainingSeconds = 5;
    const timer = window.setInterval(() => {
      remainingSeconds -= 1;
      if (remainingSeconds <= 0) {
        remainingSeconds = 5;
        setRefreshCountdown(remainingSeconds);
        onAutoRefresh();
        return;
      }
      setRefreshCountdown(remainingSeconds);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onAutoRefresh]);

  return (
    <main className="startup-readiness-screen" data-theme={theme} role="alert">
      <div className="startup-readiness-grid" aria-hidden="true" />
      <div className="startup-readiness-glow startup-readiness-glow-one" aria-hidden="true" />
      <div className="startup-readiness-glow startup-readiness-glow-two" aria-hidden="true" />
      <div className="startup-readiness-glow startup-readiness-glow-three" aria-hidden="true" />
      <div className="startup-readiness-error-card">
        {logo && (
          <img
            className="startup-readiness-logo"
            src={`${API_BASE_URL}${logo}`}
            alt="GFXunlimit logo"
            style={{ visibility: "hidden" }}
            onLoad={(event) => { event.currentTarget.style.visibility = "visible"; }}
            onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
          />
        )}
        <div className="startup-readiness-visual" aria-hidden="true">
          <div className="startup-readiness-orbit startup-readiness-orbit-one" />
          <div className="startup-readiness-orbit startup-readiness-orbit-two" />
          <div className="startup-readiness-status-icon">
            <span>!</span>
          </div>
        </div>
        <div className="startup-readiness-eyebrow">
          <span className="startup-readiness-eyebrow-dot" />
          CONNECTION INTERRUPTED
        </div>
        <h1>Let&apos;s get you back in.</h1>
        <p className="startup-readiness-message">{message}</p>
        <button className="startup-readiness-retry" type="button" onClick={onGoHome}>
          <span>Go to homepage</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
            <path d="M4.5 10h10m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="startup-readiness-footnote">Your work is safe. We&apos;ll reconnect as soon as we can.</div>
      </div>
      <div className="startup-readiness-autorefresh" role="status" aria-live="off">
        Auto-refresh in {refreshCountdown}s
      </div>
    </main>
  );
}

export function StartupReadinessProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const routeId = `${location.key || "initial"}:${location.pathname}${location.search}`;
  const [bootstrap, setBootstrap] = useState({ status: "checking", message: "" });
  const [auth, setAuth] = useState({ status: "pending", role: "" });
  const [resourceStates, setResourceStates] = useState({});
  const [availabilityStates, setAvailabilityStates] = useState({});
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [availabilityRetryKey, setAvailabilityRetryKey] = useState(0);
  const [startupMilestones, setStartupMilestones] = useState({ health: false, session: false });
  const serverClockAnchorRef = useRef(null);
  const upcomingRegistrationsRef = useRef(new Map());
  const upcomingStatusesRef = useRef({});
  const [upcomingStatuses, setUpcomingStatuses] = useState({});
  const [upcomingPollingRevision, setUpcomingPollingRevision] = useState(0);
  const [upcomingPollSequence, setUpcomingPollSequence] = useState(0);
  const [branding, setBranding] = useState({ logo: DEFAULT_STARTUP_LOGO });
  const [brandingLoaded, setBrandingLoaded] = useState(false);
  const reportResource = useCallback((resource, status, error = "", reportedRouteId) => {
    if (!reportedRouteId) return;
    setResourceStates((current) => {
      return {
        ...current,
        [reportedRouteId]: {
          ...current[reportedRouteId],
          [resource]: { status, error },
        },
      };
    });
  }, []);
  const reportAvailability = useCallback((status, error = "", reportedRouteId) => {
    if (!reportedRouteId) return;
    setAvailabilityStates((current) => ({
      ...current,
      [reportedRouteId]: { status, error },
    }));
  }, []);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      setBootstrap({ status: "checking", message: "" });
      setAuth({ status: "pending", role: "" });
      setStartupMilestones({ health: false, session: false });
      try {
        const requestStartedAt = performance.now();
        const healthResponse = await axios.get(`${API_BASE_URL}/health`, { timeout: 15000 });
        const responseReceivedAt = performance.now();
        const databaseTimeMs = validateHealthResponse(healthResponse);
        if (!active) return;
        serverClockAnchorRef.current = {
          databaseTimeMs: databaseTimeMs + (responseReceivedAt - requestStartedAt) / 2,
          performanceTimeMs: responseReceivedAt,
        };
        setStartupMilestones((current) => ({ ...current, health: true }));

        const token = getEffectiveAuthToken();
        let restoredUser = null;
        try {
          const response = await axios.get(`${API_BASE_URL}/me`, {
            withCredentials: true,
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            timeout: 15000,
          });
          if (response?.status !== 200 || !response.data || response.data.id == null ||
              typeof response.data.role !== "string") {
            throw new Error("The session restoration response was invalid.");
          }
          restoredUser = response.data;
        } catch (error) {
          const status = error?.response?.status;
          const isUnauthenticated = [401, 403].includes(status);
          const isDeletedUserSession = status === 404 &&
            error?.response?.data?.error === "User not found";
          if (!isUnauthenticated && !isDeletedUserSession) {
            throw error;
          }
          clearAuthSessionStorage();
        }

        if (!active) return;
        setStartupMilestones((current) => ({ ...current, session: true }));
        if (restoredUser) {
          writeRestoredUser(restoredUser);
          setAuth({ status: "authenticated", role: restoredUser.role.trim().toLowerCase() });
        } else {
          localStorage.removeItem("userRole");
          localStorage.removeItem("userPermissions");
          setAuth({ status: "anonymous", role: "" });
        }
        window.dispatchEvent(new Event("auth-changed"));
        setBootstrap({ status: "ready", message: "" });
      } catch (error) {
        if (!active) return;
        console.error("Startup readiness check failed", error);
        setBootstrap({
          status: "error",
          message: getStartupErrorMessage(error),
        });
      }
    };

    initialize();
    return () => { active = false; };
  }, [startupAttempt]);

  useEffect(() => {
    const handleAuthChanged = () => {
      if (!hasActiveSession()) {
        setAuth((current) => (
          current.status === "anonymous" && !current.role
            ? current
            : { status: "anonymous", role: "" }
        ));
        return;
      }

      const role = String(localStorage.getItem("userRole") || "").trim().toLowerCase();
      if (role) {
        setAuth((current) => (
          current.status === "authenticated" && current.role === role
            ? current
            : { status: "authenticated", role }
        ));
        return;
      }

      setStartupAttempt((attempt) => attempt + 1);
    };

    window.addEventListener("auth-changed", handleAuthChanged);
    return () => window.removeEventListener("auth-changed", handleAuthChanged);
  }, []);

  const requirements = requirementsForRoute(location.pathname, location.search, auth.role);
  const currentResources = resourceStates[routeId] || {};
  const currentAvailability = availabilityStates[routeId];
  const failedResource = requirements
    .map((resource) => currentResources[resource])
    .find((resource) => resource?.status === "error");
  const availabilityRequired = auth.role !== "admin";
  const availabilityReady = !availabilityRequired || currentAvailability?.status === "ready";
  const routeReady = availabilityReady &&
    requirements.every((resource) => currentResources[resource]?.status === "ready");
  const pageReady = bootstrap.status === "ready" && routeReady;
  const progress = calculateReadinessProgress({
    healthReady: startupMilestones.health,
    sessionReady: startupMilestones.session,
    availabilityRequired,
    availabilityReady: currentAvailability?.status === "ready",
    requiredResources: requirements,
    resourceStates: currentResources,
    pageReady,
  });
  const routeError = (
    availabilityRequired && currentAvailability?.status === "error"
      ? currentAvailability.error
      : failedResource?.error
  ) || "";

  const retryCurrentRoute = useCallback(() => {
    setResourceStates((current) => ({ ...current, [routeId]: {} }));
    setAvailabilityStates((current) => {
      const next = { ...current };
      delete next[routeId];
      return next;
    });
    setRetryKey((key) => key + 1);
    setAvailabilityRetryKey((key) => key + 1);
  }, [routeId]);
  const retryStartupCheck = useCallback(() => {
    retryCurrentRoute();
    setStartupAttempt((attempt) => attempt + 1);
  }, [retryCurrentRoute]);
  const retryStartup = useCallback(() => {
    retryStartupCheck();
    navigate("/");
  }, [navigate, retryStartupCheck]);
  const goHome = useCallback(() => navigate("/"), [navigate]);
  useEffect(() => {
    let active = true;
    const loadBranding = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/branding`, { skipGlobalLoading: true });
        if (active && response.data && typeof response.data === "object" && !Array.isArray(response.data)) {
          setBrandingLoaded(true);
          setBranding((current) => ({
            ...current,
            ...response.data,
            logo: response.data.logo || current.logo || DEFAULT_STARTUP_LOGO,
          }));
        }
      } catch (error) {
        console.error("Failed to load startup branding", error);
      }
    };
    const handleBrandingUpdated = (event) => {
      const payload = event?.detail;
      if (payload && typeof payload === "object") {
        setBrandingLoaded(true);
        setBranding((current) => ({
          ...current,
          ...payload,
          logo: payload.logo || current.logo || DEFAULT_STARTUP_LOGO,
        }));
      } else {
        loadBranding();
      }
    };

    loadBranding();
    window.addEventListener("branding-updated", handleBrandingUpdated);
    return () => {
      active = false;
      window.removeEventListener("branding-updated", handleBrandingUpdated);
    };
  }, []);

  const getServerNow = useCallback(() => {
    const anchor = serverClockAnchorRef.current;
    if (!anchor) return null;
    return anchor.databaseTimeMs + performance.now() - anchor.performanceTimeMs;
  }, []);

  const registerUpcomingAsset = useCallback((assetId, startsAt) => {
    const id = String(assetId || "").trim();
    if (!/^\d+$/.test(id)) return noop;

    const registration = upcomingRegistrationsRef.current.get(id) || { count: 0, startsAt };
    registration.count += 1;
    registration.startsAt = startsAt;
    upcomingRegistrationsRef.current.set(id, registration);
    setUpcomingPollingRevision((current) => current + 1);

    return () => {
      const current = upcomingRegistrationsRef.current.get(id);
      if (!current) return;
      if (current.count <= 1) upcomingRegistrationsRef.current.delete(id);
      else current.count -= 1;
      setUpcomingPollingRevision((revision) => revision + 1);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    let hasLoggedError = false;

    const pollUpcomingAssets = async () => {
      const registrations = [...upcomingRegistrationsRef.current.entries()];
      if (registrations.length === 0) return;

      const requestStartedAt = performance.now();
      try {
        const response = await axios.get(`${API_BASE_URL}/images/upcoming-status`, {
          params: { ids: registrations.map(([id]) => id).join(",") },
          timeout: 15000,
        });
        const responseReceivedAt = performance.now();
        const serverTimeMs = Date.parse(response.data?.server_now || "");
        if (
          response.status !== 200 ||
          !Number.isFinite(serverTimeMs) ||
          !Array.isArray(response.data?.assets) ||
          response.data.assets.length !== registrations.length
        ) {
          throw new Error("The upcoming asset status response was invalid.");
        }
        if (!active) return;

        serverClockAnchorRef.current = {
          databaseTimeMs: serverTimeMs + (responseReceivedAt - requestStartedAt) / 2,
          performanceTimeMs: responseReceivedAt,
        };
        const confirmedStatuses = Object.fromEntries(
          Object.entries(upcomingStatusesRef.current).filter(([, status]) => {
            if (!status.is_upcoming) return true;
            const startsAt = Date.parse(status.upcoming_starts_at || "");
            const checkedServerTime = Date.parse(status.server_now || "");
            return Number.isFinite(startsAt) &&
              Number.isFinite(checkedServerTime) &&
              startsAt <= checkedServerTime;
          })
        );
        const nextStatuses = {
          ...confirmedStatuses,
          ...Object.fromEntries(
            response.data.assets.map((asset) => [
              String(asset.id),
              { ...asset, server_now: response.data.server_now },
            ])
          ),
        };
        upcomingStatusesRef.current = nextStatuses;
        setUpcomingStatuses(nextStatuses);
        setUpcomingPollSequence((sequence) => sequence + 1);
        hasLoggedError = false;
      } catch (error) {
        if (!active) return;
        if (!hasLoggedError) {
          console.error("Failed to refresh upcoming asset schedules", error.message || error);
          hasLoggedError = true;
        }
      }

      if (!active) return;
      const currentRegistrations = [...upcomingRegistrationsRef.current.entries()];
      if (currentRegistrations.length === 0) return;
      const currentTime = getServerNow();
      const remainingTimes = currentRegistrations.reduce((remaining, [id, registration]) => {
        const status = upcomingStatusesRef.current[id];
        if (status && !status.is_upcoming) return remaining;
        const startTime = Date.parse(status?.upcoming_starts_at || registration.startsAt || "");
        if (Number.isFinite(currentTime) && Number.isFinite(startTime)) {
          remaining.push(startTime - currentTime);
        }
        return remaining;
      }, []);
      const needsSecondPolling = remainingTimes.some((remaining) => remaining <= 60000);
      const untilSecondPolling = remainingTimes.length > 0
        ? Math.min(...remainingTimes.map((remaining) => Math.max(1, remaining - 60000)))
        : 30000;
      const nextPollDelay = needsSecondPolling
        ? 1000
        : Math.min(30000, untilSecondPolling);

      timer = window.setTimeout(pollUpcomingAssets, nextPollDelay);
    };

    if (upcomingRegistrationsRef.current.size > 0) pollUpcomingAssets();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [getServerNow, upcomingPollingRevision]);

  const value = useMemo(() => ({
    auth,
    branding,
    getServerNow,
    reportResource,
    reportAvailability,
    retryKey,
    availabilityRetryKey,
    routeId,
    routeReady: pageReady,
  }), [
    auth,
    branding,
    getServerNow,
    reportResource,
    reportAvailability,
    retryKey,
    availabilityRetryKey,
    routeId,
    pageReady,
  ]);
  const upcomingStatusValue = useMemo(() => ({
    statuses: upcomingStatuses,
    registerAsset: registerUpcomingAsset,
    pollSequence: upcomingPollSequence,
  }), [registerUpcomingAsset, upcomingPollSequence, upcomingStatuses]);

  if (bootstrap.status === "checking") {
    return <LoadingScreen
      key={startupAttempt}
      logo={branding.logo}
      logoKey={`${startupAttempt}:${brandingLoaded}`}
      progress={progress}
    />;
  }
  if (bootstrap.status === "error") {
    return <ErrorScreen
      message={bootstrap.message}
      onGoHome={retryStartup}
      onAutoRefresh={retryStartupCheck}
      logo={brandingLoaded ? branding.logo : ""}
    />;
  }

  return (
    <StartupReadinessContext.Provider value={value}>
      <UpcomingAssetStatusContext.Provider value={upcomingStatusValue}>
        <div
          className="startup-readiness-content"
          aria-hidden={!routeReady}
          inert={!routeReady}
        >
          {children}
        </div>
      </UpcomingAssetStatusContext.Provider>
      {!routeReady && (
        <div className="startup-readiness-cover">
          {routeError
            ? <ErrorScreen
                message={routeError}
                onGoHome={goHome}
              onAutoRefresh={retryCurrentRoute}
                logo={brandingLoaded ? branding.logo : ""}
              />
            : <LoadingScreen
                key={`${routeId}:${retryKey}:${availabilityRetryKey}`}
                logo={branding.logo}
                logoKey={`${routeId}:${retryKey}:${availabilityRetryKey}:${brandingLoaded}`}
                progress={progress}
              />}
        </div>
      )}
    </StartupReadinessContext.Provider>
  );
}

export function useStartupReadiness() {
  return useContext(StartupReadinessContext) || DEFAULT_READINESS;
}

export function useUpcomingAssetStatus() {
  return useContext(UpcomingAssetStatusContext);
}
