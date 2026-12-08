export const LOGIN_SECURITY_RESUME_STORAGE_KEY = "login-security-resume";
export const LOGIN_REFRESH_TOAST_STORAGE_KEY = "login-refresh-toast";

export function saveLoginRefreshToast(message) {
  window.sessionStorage.setItem(LOGIN_REFRESH_TOAST_STORAGE_KEY, message);
}

export function consumeLoginRefreshToast() {
  const message = window.sessionStorage.getItem(LOGIN_REFRESH_TOAST_STORAGE_KEY);
  if (!message) return null;
  window.sessionStorage.removeItem(LOGIN_REFRESH_TOAST_STORAGE_KEY);
  return message;
}

export function hasLoginSecurityResume() {
  return typeof window !== "undefined"
    && Boolean(window.sessionStorage.getItem(LOGIN_SECURITY_RESUME_STORAGE_KEY));
}

export function saveLoginSecurityResume({ identifier, loginSecurity, verifiedBrowserLocation }) {
  window.sessionStorage.setItem(
    LOGIN_SECURITY_RESUME_STORAGE_KEY,
    JSON.stringify({
      identifier,
      loginSecurity: {
        code: loginSecurity.code,
        message: loginSecurity.message,
        challengeId: loginSecurity.challengeId,
        cooldownUntil: loginSecurity.cooldownUntil,
      },
      verifiedBrowserLocation,
    })
  );
}

export function readLoginSecurityResume() {
  const savedState = window.sessionStorage.getItem(LOGIN_SECURITY_RESUME_STORAGE_KEY);
  if (!savedState) return null;

  let restoredState;
  try {
    restoredState = JSON.parse(savedState);
  } catch (error) {
    console.error("Could not restore login security state after page refresh", error);
    return null;
  }

  const security = restoredState?.loginSecurity;
  if (
    security?.code !== "LOGIN_LOCATION_CHALLENGE"
    || typeof security.challengeId !== "string"
    || !Number.isFinite(Date.parse(security.cooldownUntil))
  ) {
    return null;
  }

  const location = restoredState.verifiedBrowserLocation;
  if (location && (
    !Number.isFinite(location.latitude)
    || !Number.isFinite(location.longitude)
    || !Number.isFinite(location.accuracy)
  )) {
    return null;
  }

  return {
    identifier: typeof restoredState.identifier === "string" ? restoredState.identifier : "",
    loginSecurity: security,
    verifiedBrowserLocation: location || null,
  };
}

export function clearLoginSecurityResume() {
  window.sessionStorage.removeItem(LOGIN_SECURITY_RESUME_STORAGE_KEY);
}
