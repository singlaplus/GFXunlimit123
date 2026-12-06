const FAILED_LOGIN_REASONS = {
  "invalid password": "Login attempt failed: incorrect password.",
  "invalid otp": "Login attempt failed: incorrect verification code.",
  "user not found": "Login attempt failed: account was not found.",
  "username or password was not provided": "Login attempt failed: required sign-in details were missing.",
  "account is blocked": "Login unavailable: your account is blocked.",
  "account deletion cooling period is active": "Login unavailable: your account is in a temporary deletion hold.",
  "account is pending verification": "Login unavailable: your account is pending verification.",
  "contributor account is awaiting approval": "Login unavailable: your contributor account is awaiting approval.",
};

function getUserFacingFailedLoginMessage(reason) {
  return FAILED_LOGIN_REASONS[String(reason || "").trim().toLowerCase()]
    || "Login attempt failed.";
}

function sanitizeLoginSecurityMessage(message) {
  const text = String(message || "");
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

module.exports = {
  getUserFacingFailedLoginMessage,
  sanitizeLoginSecurityMessage,
};
