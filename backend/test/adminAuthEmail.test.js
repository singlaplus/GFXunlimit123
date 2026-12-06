"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildRecoveryEmailRecipients,
  buildRecoveryEmailRecipientList,
  sendRecoveryEmailToRecipients,
  hasRecoveryDeliveryToRecipient,
} = require("../services/adminAuthEmail");

test("admin recovery includes the registered and configured admin email in the recipient set", () => {
  const recipients = buildRecoveryEmailRecipients({
    registeredEmail: "account@example.org",
    configuredAdminEmail: "security@example.org",
    configuredBccRecipients: "",
  });

  assert.deepEqual(recipients, {
    to: "account@example.org",
    bcc: ["security@example.org"],
  });
});

test("recovery recipient lists deduplicate addresses and preserve configured BCC recipients", () => {
  const recipients = buildRecoveryEmailRecipients({
    registeredEmail: "account@example.org",
    configuredAdminEmail: "SECURITY@example.org",
    configuredBccRecipients: "audit@example.org; account@example.org, audit@example.org",
  });

  assert.deepEqual(recipients, {
    to: "account@example.org",
    bcc: ["audit@example.org", "SECURITY@example.org"],
  });
});

test("recovery sends each recipient independently and records partial delivery", async () => {
  const recipients = buildRecoveryEmailRecipientList({
    registeredEmail: "account@example.org",
    configuredAdminEmail: "security@example.org",
    configuredBccRecipients: "",
  });
  const attemptedRecipients = [];

  const results = await sendRecoveryEmailToRecipients(recipients, async (recipient) => {
    attemptedRecipients.push(recipient);
    if (recipient === "account@example.org") {
      throw new Error("Recipient rejected");
    }
  });

  assert.deepEqual(attemptedRecipients, ["account@example.org", "security@example.org"]);
  assert.deepEqual(results.map(({ recipient, sent }) => ({ recipient, sent })), [
    { recipient: "account@example.org", sent: false },
    { recipient: "security@example.org", sent: true },
  ]);
  assert.equal(hasRecoveryDeliveryToRecipient(results, "SECURITY@example.org"), true);
  assert.equal(hasRecoveryDeliveryToRecipient(results, "account@example.org"), false);
});
