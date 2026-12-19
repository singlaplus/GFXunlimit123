import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { startFaviconAnimation, stopFaviconAnimation } from "../utils/faviconAnimation";
import { dispatchAuthBusyStart, dispatchAuthBusyEnd } from "../utils/authBusyEvents";
import { requestBrowserLocation as captureBrowserLocation } from "../utils/browserLocation";
import { writeLastActivityAt } from "../utils/inactivitySession";
import {
  clearLoginSecurityResume,
  readLoginSecurityResume,
  saveLoginRefreshToast,
  saveLoginSecurityResume,
} from "../utils/loginSecurityResume";
import "./Login.css";

const maskUsername = (username = "") => Array.from(username)
  .map((character, index) => (index % 2 === 0 ? character : "*"))
  .join("");

const maskEmail = (email = "") => {
  const [localPart, domain] = String(email).split("@");
  if (!localPart || !domain) return "";
  const maskSegment = (segment) => segment.length < 3
    ? `${segment[0] || ""}*`
    : `${segment[0]}${"*".repeat(segment.length - 2)}${segment[segment.length - 1]}`;
  const domainParts = domain.split(".");
  if (domainParts.length < 2 || domainParts.some((part) => !part)) return "";
  return `${maskSegment(localPart)}@${domainParts.slice(0, -1).map(maskSegment).join(".")}.${domainParts[domainParts.length - 1]}`;
};

const ADMIN_LOGIN_ESCALATION_STORAGE_KEY = "adminLoginEscalatedIdentifier";
const normalizeLoginIdentifier = (value) => String(value || "").trim().toLowerCase();

const storeEscalatedIdentifier = (identifier) => {
  try {
    window.sessionStorage.setItem(
      ADMIN_LOGIN_ESCALATION_STORAGE_KEY,
      normalizeLoginIdentifier(identifier)
    );
  } catch (error) {
    console.warn("Could not save the admin login escalation state:", error.message || error);
  }
};

const clearStoredEscalation = () => {
  try {
    window.sessionStorage.removeItem(ADMIN_LOGIN_ESCALATION_STORAGE_KEY);
  } catch (error) {
    console.warn("Could not clear the admin login escalation state:", error.message || error);
  }
};

function Login({ onSuccess, onClose, onHorizontalLayoutChange }) {
  const [loginResume] = useState(readLoginSecurityResume);
  const [identifier, setIdentifier] = useState(loginResume?.identifier || "");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState("login");
  const [statusMessage, setStatusMessage] = useState(
    loginResume ? "The page refreshed for your security. Re-enter your password to continue." : ""
  );
  const [forgotMode, setForgotMode] = useState("idle");
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotStatus, setForgotStatus] = useState("");
  const [resendCountdown, setResendCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginSecurity, setLoginSecurity] = useState(loginResume?.loginSecurity || null);
  const [verifiedBrowserLocation, setVerifiedBrowserLocation] = useState(
    loginResume?.verifiedBrowserLocation || null
  );
  const verifiedBrowserLocationRef = useRef(loginResume?.verifiedBrowserLocation || null);
  const browserLocationPromiseRef = useRef(null);
  const [securityMessage, setSecurityMessage] = useState("");
  const [securityMessageBody, setSecurityMessageBody] = useState("");
  const [securityReplyEmail, setSecurityReplyEmail] = useState("");
  const [securityMessageFormOpen, setSecurityMessageFormOpen] = useState(false);
  const [securityMessageSending, setSecurityMessageSending] = useState(false);
  const [securityAccessLoading, setSecurityAccessLoading] = useState(false);
  const [securityClock, setSecurityClock] = useState(Date.now());
  const securityRefreshTriggered = useRef(false);
  const hasSecuritySupportPanel = ["locked_7d", "permanent"].includes(loginSecurity?.stage);

  const apiBase = API_BASE_URL;

  const getBrowserLocationPromise = () => {
    if (verifiedBrowserLocationRef.current) {
      return Promise.resolve(verifiedBrowserLocationRef.current);
    }
    if (!browserLocationPromiseRef.current) {
      browserLocationPromiseRef.current = captureBrowserLocation().then((location) => {
        if (location) {
          verifiedBrowserLocationRef.current = location;
        } else {
          browserLocationPromiseRef.current = null;
        }
        return location;
      });
    }
    return browserLocationPromiseRef.current;
  };

  useEffect(() => {
    clearLoginSecurityResume();
  }, []);

  const clearOtpLogin = () => {
    setOtp("");
    setStep("login");
    setStatusMessage("");
  };

  useEffect(() => {
    if (resendCountdown <= 0) return undefined;
    const timer = setTimeout(() => setResendCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    if (!loginSecurity) return undefined;
    const timer = setInterval(() => setSecurityClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [loginSecurity]);

  useEffect(() => {
    onHorizontalLayoutChange?.(hasSecuritySupportPanel);
  }, [hasSecuritySupportPanel, onHorizontalLayoutChange]);

  const getRemainingSeconds = (until) => Math.max(0, Math.ceil((new Date(until || 0).getTime() - securityClock) / 1000));
  const locationHoldRemaining = loginSecurity?.code === "LOGIN_LOCATION_CHALLENGE"
    ? verifiedBrowserLocation
      ? 0
      : getRemainingSeconds(loginSecurity.cooldownUntil)
    : 0;
  const adminCooldownRemaining = loginSecurity?.code === "ADMIN_LOGIN_COOLDOWN"
    ? getRemainingSeconds(loginSecurity.cooldownUntil)
    : 0;
  const supportNextAllowedAt = loginSecurity?.support?.nextAllowedAt
    ? new Date(loginSecurity.support.nextAllowedAt).getTime()
    : null;
  const registeredEmail = loginSecurity?.account?.maskedEmail
    || maskEmail(loginSecurity?.account?.email || "");
  const maskedUsername = loginSecurity?.account?.maskedUsername
    || maskUsername(loginSecurity?.account?.username || "");
  const canSendSecurityMessage = Boolean(
    loginSecurity?.support?.available
    || (supportNextAllowedAt != null
      && securityClock >= supportNextAllowedAt
      && Number(loginSecurity?.support?.sent || 0) < 2)
  );
  const formatRemaining = (seconds) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    return [days > 0 ? `${days}d` : null, `${hours}h`, `${minutes}m`, `${remainingSeconds}s`].filter(Boolean).join(" ");
  };

  const refreshWithSecurityState = useCallback((browserLocation = verifiedBrowserLocation) => {
    if (securityRefreshTriggered.current || !loginSecurity?.challengeId) return;
    securityRefreshTriggered.current = true;
    saveLoginSecurityResume({
      identifier,
      loginSecurity,
      verifiedBrowserLocation: browserLocation,
    });
    window.location.reload();
  }, [identifier, loginSecurity, verifiedBrowserLocation]);

  useEffect(() => {
    const cooldownDeadline = Date.parse(loginSecurity?.cooldownUntil);
    if (
      !loginResume
      && loginSecurity?.code === "LOGIN_LOCATION_CHALLENGE"
      && !verifiedBrowserLocation
      && Number.isFinite(cooldownDeadline)
      && securityClock >= cooldownDeadline
    ) {
      refreshWithSecurityState(null);
    }
  }, [loginResume, loginSecurity, refreshWithSecurityState, securityClock, verifiedBrowserLocation]);

  const resetForgotFlow = () => {
    setForgotMode("idle");
    setForgotIdentifier("");
    setNewPassword("");
    setConfirmPassword("");
    setForgotOtp("");
    setForgotStatus("");
    setResendCountdown(0);
  };

  const handleResendForgotOtp = async () => {
    if (!forgotIdentifier) {
      toast.error("Email or username is required for password recovery.");
      return;
    }

    setSubmitting(true);
    setForgotStatus("");

    try {
      const response = await axios.post(`${apiBase}/forgot-password/resend-otp`, {
        identifier: forgotIdentifier,
      });
      setForgotStatus(response.data?.message || "A new recovery OTP has been sent to your registered email.");
      setResendCountdown(60);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "Failed to resend OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e, loginOverrides = {}) => {
    if (e?.preventDefault) {
      e.preventDefault();
    }
    if (e?.stopPropagation) {
      e.stopPropagation();
    }

    if (
      loginSecurity?.code === "LOGIN_LOCATION_CHALLENGE"
      && !loginOverrides.browserLocation
      && locationHoldRemaining > 0
    ) {
      return;
    }
    if (adminCooldownRemaining > 0) return;

    if (!identifier || !password) {
      toast.error("Email/username and password are required.");
      return;
    }

    startFaviconAnimation();
    dispatchAuthBusyStart("login");
    setSubmitting(true);
    setStatusMessage("");

    let browserLocationPromise = null;
    try {
      const browserLocation = loginOverrides.browserLocation
        || verifiedBrowserLocationRef.current
        || verifiedBrowserLocation
        || null;
      browserLocationPromise = step !== "otp" && !browserLocation
        ? getBrowserLocationPromise()
        : browserLocationPromiseRef.current || Promise.resolve(browserLocation);
      const payload = {
        identifier,
        password,
        ...(loginSecurity?.challengeId ? { challengeId: loginSecurity.challengeId } : {}),
        ...(loginSecurity?.code === "ADMIN_LOGIN_COOLDOWN" && loginSecurity?.challengeId
          ? { adminChallengeId: loginSecurity.challengeId }
          : {}),
        ...(browserLocation ? { browserLocation } : {}),
        ...loginOverrides,
      };
      if (step === "otp") {
        payload.otp = otp;
      }

      let res;
      try {
        res = await axios.post(`${apiBase}/login`, payload);
      } catch (loginError) {
        const securityResponse = loginError.response?.data;
        if (securityResponse?.code !== "LOGIN_LOCATION_CHALLENGE") {
          throw loginError;
        }
        const location = payload.browserLocation || await browserLocationPromise;
        if (!location) throw loginError;

        verifiedBrowserLocationRef.current = location;
        setVerifiedBrowserLocation(location);
        setStatusMessage("Browser location is ready; retrying the security check.");
        res = await axios.post(`${apiBase}/login`, {
          ...payload,
          challengeId: securityResponse.challengeId || payload.challengeId,
          browserLocation: location,
        });
      }

      if (res.status === 202) {
        setStep("otp");
        setStatusMessage(res.data?.message || "OTP sent to registered email. Please enter it to complete login.");
        return;
      }

      localStorage.setItem("token", res.data.token);
      writeLastActivityAt();
      void browserLocationPromise.then((location) => {
        if (!location) return undefined;
        return axios.post(`${apiBase}/login/location`, { browserLocation: location }, {
          headers: { Authorization: `Bearer ${res.data.token}` },
        }).catch((error) => {
          console.error(
            "Could not save browser location after login:",
            error.response?.data?.error || error.message
          );
        });
      }).catch((error) => {
        console.error("Could not capture browser location after login:", error.message || error);
      });
      localStorage.setItem("username", res.data.username);
      localStorage.setItem("userId", res.data.userId);
      if (res.data.email) {
        localStorage.setItem("email", res.data.email);
      }
      if (res.data.fullName) {
        localStorage.setItem("fullName", res.data.fullName);
      }
      if (res.data.role) {
        localStorage.setItem("userRole", res.data.role);
      }
      localStorage.setItem("userPermissions", JSON.stringify(res.data.custom_permissions || {}));
      setLoginSecurity(null);
      clearStoredEscalation();
      verifiedBrowserLocationRef.current = null;
      browserLocationPromiseRef.current = null;
      setVerifiedBrowserLocation(null);
      setSecurityMessage("");

      window.dispatchEvent(new Event("auth-changed"));
      toast.success("Login successful");
      clearOtpLogin();
      resetForgotFlow();

      if (onSuccess) {
        onSuccess();
      } else if (onClose) {
        onClose();
      }
    } catch (err) {
      console.error(err);
      const securityResponse = err.response?.data;
      if (securityResponse?.code === "ADMIN_LOGIN_ESCALATED") {
        setLoginSecurity((current) => (
          current?.code === "ADMIN_LOGIN_COOLDOWN" ? null : current
        ));
        storeEscalatedIdentifier(identifier);
        setStatusMessage(securityResponse.message || "Additional admin email verification is now required.");
        return;
      }
      if (securityResponse?.code === "ADMIN_LOGIN_ATTEMPT_IN_PROGRESS") {
        setStatusMessage(securityResponse.message || "A login attempt is already being processed. Try again shortly.");
        return;
      }
      if (securityResponse && typeof securityResponse === "object" && securityResponse.code) {
        const supportToken = securityResponse.supportToken || null;
        if (securityResponse.code !== "LOGIN_LOCATION_CHALLENGE") {
          verifiedBrowserLocationRef.current = null;
          setVerifiedBrowserLocation(null);
        }
        setLoginSecurity({ ...securityResponse, supportToken });
        setSecurityClock(Date.now());
        setStatusMessage(securityResponse.message || "Additional login security checks are active.");
        return;
      }
      const responseMessage = typeof err.response?.data === "string"
        ? err.response.data
        : err.response?.data?.message;
      if (err.response?.status === 401 && responseMessage === "Invalid email or username") {
        saveLoginRefreshToast("User not available");
        window.location.reload();
        return;
      }
      if (err.response?.status === 401 && responseMessage === "Invalid password") {
        saveLoginRefreshToast(responseMessage);
        window.location.reload();
        return;
      }
      toast.error(responseMessage || err.message || "Login failed");
    } finally {
      stopFaviconAnimation();
      dispatchAuthBusyEnd();
      setSubmitting(false);
    }
  };

  const requestBrowserLocation = () => {
    if (!loginSecurity?.challengeId || verifiedBrowserLocation) return;
    if (!navigator.geolocation) {
      setStatusMessage("Browser location is unavailable here. Wait for the one-minute hold, then use the single allowed attempt.");
      return;
    }

    setSubmitting(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const browserLocation = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
        verifiedBrowserLocationRef.current = browserLocation;
        browserLocationPromiseRef.current = Promise.resolve(browserLocation);
        refreshWithSecurityState(browserLocation);
      },
      (error) => {
        console.warn("Browser location permission was not granted:", error.message);
        browserLocationPromiseRef.current = null;
        setSubmitting(false);
        setStatusMessage("Location was not shared. Wait for the one-minute hold to end, then use the single allowed attempt.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const sendSecurityMessage = async (event) => {
    event.preventDefault();
    const supportToken = loginSecurity?.supportToken;
    if (!supportToken || !canSendSecurityMessage || !securityMessageBody.trim()) return;
    setSecurityMessageSending(true);
    setSecurityMessage("");
    try {
      const response = await axios.post(`${apiBase}/login/security-message`, {
        supportToken,
        message: securityMessageBody.trim(),
        replyEmail: securityReplyEmail.trim() || null,
      });
      setSecurityMessageBody("");
      setSecurityReplyEmail("");
      setLoginSecurity((current) => current ? { ...current, support: response.data.support } : current);
      setSecurityMessage("Your message was sent to the administrator.");
    } catch (error) {
      console.error("Could not send security support message", error);
      setSecurityMessage(error.response?.data?.error || "Could not send the message.");
    } finally {
      setSecurityMessageSending(false);
    }
  };

  const openSecurityMessageForm = async () => {
    setSecurityMessageFormOpen(true);
    setSecurityMessage("");
    if (securityAccessLoading) return;

    setSecurityAccessLoading(true);
    try {
      const response = await axios.post(`${apiBase}/login/security-support/access`, { identifier });
      setLoginSecurity((current) => current
        ? { ...current, ...response.data }
        : response.data);
    } catch (error) {
      console.error("Could not load login security support access", error);
      setSecurityMessage(error.response?.data?.error || "Could not open the support form.");
    } finally {
      setSecurityAccessLoading(false);
    }
  };

  const handleSendForgotOtp = async () => {
    if (!forgotIdentifier) {
      toast.error("Email or username is required for password recovery.");
      return;
    }

    setSubmitting(true);
    setForgotStatus("");

    try {
      const response = await axios.post(`${apiBase}/forgot-password`, { identifier: forgotIdentifier });
      setForgotMode("otpVerify");
      setForgotStatus(response.data?.message || "Recovery OTP sent to your registered email. Enter it below to continue.");
      setResendCountdown(60);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "Failed to send recovery OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyForgotOtp = async () => {
    if (!forgotIdentifier || !forgotOtp) {
      toast.error("Identifier and recovery OTP are required.");
      return;
    }

    setSubmitting(true);
    setForgotStatus("");

    try {
      await axios.post(`${apiBase}/forgot-password/verify-otp`, {
        identifier: forgotIdentifier,
        otp: forgotOtp,
      });
      setForgotMode("passwordSet");
      setForgotStatus("OTP verified. Please set your new password.");
      setResendCountdown(0);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "OTP verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForgotPassword = async () => {
    if (!forgotIdentifier || !forgotOtp) {
      toast.error("Identifier and recovery OTP are required.");
      return;
    }

    if (!newPassword || !confirmPassword) {
      toast.error("Please enter and confirm your new password.");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }

    setSubmitting(true);
    setForgotStatus("");

    try {
      const response = await axios.post(`${apiBase}/forgot-password/reset-password`, {
        identifier: forgotIdentifier,
        otp: forgotOtp,
        newPassword,
        confirmPassword,
      });
      setForgotMode("done");
      setForgotStatus("Password reset successful. Please log in with your new password.");
      if (response.data?.adminSecurityReset) {
        setLoginSecurity(null);
        clearStoredEscalation();
      }
      setPassword("");
      setOtp("");
      setStep("login");
      setForgotIdentifier("");
      setForgotOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setResendCountdown(0);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "Password reset failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`login-form-shell${hasSecuritySupportPanel ? " is-horizontal" : ""}${securityMessageFormOpen ? " is-support-form-open" : ""}`}
      style={{
        border: "1px solid #4b5563",
        background: "#111827",
        padding: "22px",
        borderRadius: "16px",
        marginBottom: "20px",
        color: "#f9fafb",
      }}
    >
      <h2 hidden={securityMessageFormOpen} style={{ marginBottom: "18px" }}>Login</h2>

      {statusMessage && loginSecurity?.code !== "ADMIN_LOGIN_COOLDOWN" ? (
        <div
          className="login-status-message"
          hidden={securityMessageFormOpen}
          style={{
            marginBottom: "12px",
            padding: "12px",
            borderRadius: "8px",
            background: "#f3f4f6",
            color: "#111",
          }}
        >
          {statusMessage}
        </div>
      ) : null}

      <form
        className="login-main-form"
        hidden={securityMessageFormOpen}
        onSubmit={handleLogin}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target.tagName !== "BUTTON") {
            e.preventDefault();
            e.stopPropagation();
            handleLogin(e);
          }
        }}
      >
        <input
          type="text"
          placeholder="Email or Username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          style={{
            width: "100%",
            padding: "10px",
            marginBottom: "10px",
          }}
        />

        <div style={{ position: "relative", marginBottom: "10px" }}>
          <input
            type={showPassword ? "text" : "password"}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 44px 10px 10px",
              boxSizing: "border-box",
            }}
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((visible) => !visible)}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              height: "100%",
              width: "40px",
              padding: 0,
              border: "none",
              background: "transparent",
              color: "#4b5563",
              cursor: "pointer",
            }}
            title={showPassword ? "Hide password" : "Show password"}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {showPassword ? (
                <>
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              ) : (
                <>
                  <path d="M3 3l18 18" />
                  <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                  <path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c6.5 0 10 8 10 8a18.3 18.3 0 0 1-3.1 4.4" />
                  <path d="M6.1 6.1C3.6 8 2 12 2 12s3.5 8 10 8a10.8 10.8 0 0 0 2.1-.2" />
                </>
              )}
            </svg>
          </button>
        </div>

        {step === "otp" && (
          <input
            type="text"
            placeholder="Enter OTP"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            style={{
              width: "100%",
              padding: "10px",
              marginBottom: "10px",
            }}
          />
        )}

        {loginSecurity?.code === "LOGIN_LOCATION_CHALLENGE" && (
          <section className="login-security-challenge" aria-labelledby="login-security-title">
            <div className="login-security-heading">
              <span className="login-security-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
              </span>
              <div>
                <span className="login-security-eyebrow">ACCOUNT PROTECTION</span>
                <h3 id="login-security-title">Extra login verification</h3>
              </div>
            </div>
            <p className="login-security-description">
              Share your browser location to skip the one-minute hold. Once it is verified, press Login to use your one attempt. If location is unavailable or denied, wait for the timer instead.
            </p>
            <button
              type="button"
              className={`login-security-location-button${verifiedBrowserLocation ? " is-verified" : ""}`}
              onClick={requestBrowserLocation}
              disabled={submitting || Boolean(verifiedBrowserLocation)}
            >
              {verifiedBrowserLocation ? (
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
              )}
              <span>{verifiedBrowserLocation ? "Location verified" : "Share location"}</span>
              {!verifiedBrowserLocation && <span className="login-security-button-arrow" aria-hidden="true">→</span>}
            </button>
            <div className="login-security-timer" role="timer" aria-live="polite">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2.5 1.5M9 2h6" />
              </svg>
              <span className="login-security-timer-copy">
                <span>
                  {verifiedBrowserLocation
                    ? "Browser location verified"
                    : locationHoldRemaining > 0
                      ? "One attempt available in"
                      : "Hold complete"}
                </span>
                <strong>
                  {locationHoldRemaining > 0
                    ? `${String(Math.floor(locationHoldRemaining / 60)).padStart(2, "0")}:${String(locationHoldRemaining % 60).padStart(2, "0")}`
                    : verifiedBrowserLocation
                      ? "Press Login to continue"
                      : "You can try now"}
                </strong>
              </span>
              <span className="login-security-attempt-badge">ONE TRY</span>
            </div>
          </section>
        )}

        {["LOGIN_TEMPORARILY_BLOCKED", "LOGIN_PERMANENTLY_BLOCKED"].includes(loginSecurity?.code) && (
          <div role="status" style={{ margin: "8px 0 14px", padding: "12px", borderRadius: "8px", background: "#fff1f2", color: "#881337" }}>
            {loginSecurity.stage === "permanent"
              ? "This account is permanently blocked. Only an administrator can unblock it."
              : <>Login lock remaining: {formatRemaining(getRemainingSeconds(loginSecurity.lockUntil))}</>}
          </div>
        )}

        {loginSecurity?.code === "ADMIN_LOGIN_COOLDOWN" && (
          <div role="timer" aria-live="polite" style={{ margin: "8px 0 14px", padding: "12px", borderRadius: "8px", background: "#fff1f2", color: "#881337" }}>
            {adminCooldownRemaining > 0
              ? <>Admin login is locked. Please re-login after <strong>{formatRemaining(adminCooldownRemaining)}</strong>.</>
              : "Cooldown complete. Admin re-login is now available."}
          </div>
        )}

        {loginSecurity?.code === "ADMIN_LOGIN_ATTEMPT_IN_PROGRESS" && (
          <div role="status" style={{ margin: "8px 0 14px", padding: "12px", borderRadius: "8px", background: "#fff7ed", color: "#9a3412" }}>
            {loginSecurity.message || "An admin login attempt is already being processed. Try again shortly."}
          </div>
        )}

        <button
          type="submit"
          disabled={
            submitting
            || locationHoldRemaining > 0
            || adminCooldownRemaining > 0
            || loginSecurity?.code === "ADMIN_LOGIN_ATTEMPT_IN_PROGRESS"
          }
          className="login-submit-button"
        >
          {step === "otp" ? "Verify OTP & Login" : "Login"}
        </button>

        {step === "otp" && (
          <button
            type="button"
            onClick={clearOtpLogin}
            disabled={submitting}
            style={{
              marginLeft: "10px",
              padding: "10px 20px",
              background: "#555",
              color: "white",
              border: "none",
              borderRadius: "5px",
              cursor: "pointer",
              opacity: submitting ? 0.7 : 1,
            }}
          >
            Back to login
          </button>
        )}
      </form>

      {hasSecuritySupportPanel && (
        <section className="login-support-panel" style={{ marginTop: "16px", padding: "14px", border: "1px solid #64748b", borderRadius: "10px" }}>
          <h3 style={{ margin: "0 0 8px" }}>Message to our support team</h3>
          {(maskedUsername || registeredEmail) && (
            <dl className="login-support-account">
              {maskedUsername && (
                <div>
                  <dt>Username</dt>
                  <dd>{maskedUsername}</dd>
                </div>
              )}
              {registeredEmail && (
                <div>
                  <dt>Registered email</dt>
                  <dd>{registeredEmail}</dd>
                </div>
              )}
            </dl>
          )}
          <button
            type="button"
            className="login-support-open-button"
            aria-expanded={securityMessageFormOpen}
            onClick={() => {
              if (securityMessageFormOpen) {
                setSecurityMessageFormOpen(false);
                setSecurityMessage("");
              } else {
                openSecurityMessageForm();
              }
            }}
          >
            {securityMessageFormOpen ? "Back to login" : "Message to our support team"}
          </button>
          {securityMessageFormOpen && (
            <div className="login-support-form-wrap">
              {securityAccessLoading && (
                <p className="login-support-verification-note" role="status">Loading your account details…</p>
              )}
              <form onSubmit={sendSecurityMessage}>
                <label htmlFor="login-support-reply-email">Communication email (optional)</label>
                <input
                  id="login-support-reply-email"
                  type="email"
                  maxLength={254}
                  value={securityReplyEmail}
                  onChange={(event) => setSecurityReplyEmail(event.target.value)}
                  placeholder={registeredEmail || "Email address for our reply"}
                  autoComplete="email"
                />
                <p className="login-support-email-hint">
                  Leave blank to use your registered email{registeredEmail ? ` (${registeredEmail})` : ""}.
                </p>
                <label htmlFor="login-support-message">Message</label>
                <textarea
                  id="login-support-message"
                  rows="4"
                  maxLength={1000}
                  value={securityMessageBody}
                  onChange={(event) => setSecurityMessageBody(event.target.value)}
                  placeholder="Write your message to our support team"
                  required
                />
                <div className="login-support-form-footer">
                  <span>{securityMessageBody.length}/1000</span>
                  <button
                    type="submit"
                    disabled={securityMessageSending || securityAccessLoading || !loginSecurity.supportToken || !canSendSecurityMessage || !securityMessageBody.trim()}
                  >
                    {securityMessageSending ? "Sending…" : "Submit message"}
                  </button>
                </div>
              </form>
              {canSendSecurityMessage ? (
                <p className="login-support-next-message">You can send this message now.</p>
              ) : loginSecurity.support?.nextAllowedAt ? (
                <p className="login-support-next-message" role="timer" aria-live="polite">
                  Next message available in: <strong>{formatRemaining(getRemainingSeconds(loginSecurity.support.nextAllowedAt))}</strong>
                </p>
              ) : (
                <p className="login-support-next-message" role="status">
                  No further messages are available. An administrator can still unblock your account.
                </p>
              )}
            </div>
          )}
          {securityMessage && <p role="status">{securityMessage}</p>}
        </section>
      )}

      <div className="login-forgot-section" hidden={securityMessageFormOpen} style={{ marginTop: "20px" }}>
        {forgotMode === "idle" ? (
          <button
            type="button"
            onClick={() => setForgotMode("request")}
            style={{
              background: "transparent",
              border: "none",
              color: "#fff",
              textDecoration: "underline",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Forgot password?
          </button>
        ) : (
          <div
            style={{
              marginTop: "16px",
              padding: "16px",
              background: "#f9fafb",
              borderRadius: "10px",
            }}
          >
            {forgotStatus ? (
              <div
                style={{
                  marginBottom: "12px",
                  color: "#111",
                }}
              >
                {forgotStatus}
              </div>
            ) : null}

            <input
              type="text"
              placeholder="Email or Username"
              value={forgotIdentifier}
              onChange={(e) => setForgotIdentifier(e.target.value)}
              disabled={forgotMode === "otpVerify" || forgotMode === "passwordSet" || forgotMode === "done"}
              style={{
                width: "100%",
                padding: "10px",
                marginBottom: "10px",
                opacity: forgotMode === "otpVerify" || forgotMode === "passwordSet" || forgotMode === "done" ? 0.7 : 1,
              }}
            />

            {forgotMode === "request" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSendForgotOtp}
                style={{
                  width: "100%",
                  padding: "10px 20px",
                  background: "#111",
                  color: "white",
                  border: "none",
                  borderRadius: "5px",
                  cursor: "pointer",
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                Send recovery OTP
              </button>
            )}

            {forgotMode === "otpVerify" && (
              <>
                <input
                  type="text"
                  placeholder="Recovery OTP"
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px",
                    marginBottom: "10px",
                  }}
                />

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleVerifyForgotOtp}
                  style={{
                    width: "100%",
                    padding: "10px 20px",
                    background: "#111",
                    color: "white",
                    border: "none",
                    borderRadius: "5px",
                    cursor: "pointer",
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  Verify OTP
                </button>

                <button
                  type="button"
                  disabled={submitting || resendCountdown > 0}
                  onClick={handleResendForgotOtp}
                  style={{
                    marginTop: "10px",
                    width: "100%",
                    padding: "10px 20px",
                    background: resendCountdown > 0 ? "#d1d5db" : "#374151",
                    color: "white",
                    border: "none",
                    borderRadius: "5px",
                    cursor: resendCountdown > 0 ? "not-allowed" : "pointer",
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {resendCountdown > 0 ? `Resend OTP in ${resendCountdown}s` : "Resend OTP"}
                </button>
              </>
            )}

            {forgotMode === "passwordSet" && (
              <>
                <input
                  type="password"
                  placeholder="New password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px",
                    marginBottom: "10px",
                  }}
                />

                <input
                  type="password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px",
                    marginBottom: "10px",
                  }}
                />

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResetForgotPassword}
                  style={{
                    width: "100%",
                    padding: "10px 20px",
                    background: "#111",
                    color: "white",
                    border: "none",
                    borderRadius: "5px",
                    cursor: "pointer",
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  Set New Password
                </button>
              </>
            )}

            {forgotMode === "done" && (
              <button
                type="button"
                onClick={() => {
                  resetForgotFlow();
                  setStatusMessage("Password recovery complete. Please log in with your new password.");
                }}
                style={{
                  marginTop: "10px",
                  width: "100%",
                  padding: "10px 20px",
                  background: "#111",
                  color: "white",
                  border: "none",
                  borderRadius: "5px",
                  cursor: "pointer",
                }}
              >
                Back to login
              </button>
            )}

            <button
              type="button"
              onClick={resetForgotFlow}
              style={{
                marginTop: "10px",
                width: "100%",
                padding: "10px 20px",
                background: "transparent",
                color: "#111",
                border: "1px solid #ccc",
                borderRadius: "5px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default Login;
