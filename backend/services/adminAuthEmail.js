"use strict";

const parseEmailAddresses = (value) => String(value || "")
  .split(/[;,]/)
  .map((email) => email.trim())
  .filter(Boolean);

function buildRecoveryEmailRecipients({
  registeredEmail,
  configuredAdminEmail,
  configuredBccRecipients,
}) {
  const registeredAddress = String(registeredEmail || "").trim();
  const registeredAddressKey = registeredAddress.toLowerCase();
  const bcc = [
    ...parseEmailAddresses(configuredBccRecipients),
    ...(configuredAdminEmail ? [String(configuredAdminEmail).trim()] : []),
  ].filter((email, index, addresses) => (
    email
    && email.toLowerCase() !== registeredAddressKey
    && addresses.findIndex((candidate) => candidate.toLowerCase() === email.toLowerCase()) === index
  ));
  return {
    to: registeredAddress,
    ...(bcc.length ? { bcc } : {}),
  };
}

function buildRecoveryEmailRecipientList(options) {
  const { to, bcc = [] } = buildRecoveryEmailRecipients(options);
  return [to, ...bcc].filter(Boolean);
}

async function sendRecoveryEmailToRecipients(recipients, sendToRecipient) {
  return Promise.all(recipients.map(async (recipient) => {
    try {
      await sendToRecipient(recipient);
      return { recipient, sent: true };
    } catch (error) {
      return { recipient, sent: false, error };
    }
  }));
}

function hasRecoveryDeliveryToRecipient(results, requiredRecipient) {
  const requiredAddress = String(requiredRecipient || "").trim().toLowerCase();
  return Boolean(requiredAddress && results.some(({ recipient, sent }) => (
    sent && recipient.trim().toLowerCase() === requiredAddress
  )));
}

module.exports = {
  buildRecoveryEmailRecipients,
  buildRecoveryEmailRecipientList,
  sendRecoveryEmailToRecipients,
  hasRecoveryDeliveryToRecipient,
};
