const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getUserFacingFailedLoginMessage,
  sanitizeLoginSecurityMessage,
} = require("../utils/loginSecurityPrivacy");

test("user-facing failed-login messages explain the outcome without network details", () => {
  assert.equal(getUserFacingFailedLoginMessage("invalid password"), "Login attempt failed: incorrect password.");
  assert.equal(getUserFacingFailedLoginMessage("invalid OTP"), "Login attempt failed: incorrect verification code.");
  assert.equal(getUserFacingFailedLoginMessage("unrecognized failure"), "Login attempt failed.");
});

test("legacy failed-login and escalation messages are sanitized for non-admin views", () => {
  const detailedFailure = "Failed login attempt for cust1: invalid password from 203.0.113.8, geo location: Mumbai, India. Approximate Google Maps location: https://maps.example.test/?q=1,2";
  assert.equal(sanitizeLoginSecurityMessage(detailedFailure), "Login attempt failed.");

  const detailedEscalation = "Login security escalation for cust1: locked_7d.\nFailed attempts:\n203.0.113.8 | Mumbai | 1,2";
  assert.equal(sanitizeLoginSecurityMessage(detailedEscalation), "Login security update: your account has a 7-day lock.");
});

test("unrelated messages remain unchanged", () => {
  assert.equal(sanitizeLoginSecurityMessage("Your order has shipped."), "Your order has shipped.");
});
