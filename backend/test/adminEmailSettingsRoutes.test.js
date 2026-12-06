'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { createAdminEmailSettingsRouter } = require('../routes/admin-email-settings-routes');

async function createHarness(t) {
  const state = { challenge: null, savedEmail: '', sentMail: null };
  const pool = {
    async query(sql, params = []) {
      if (sql.includes('FROM email_settings')) {
        return { rows: [{ smtp_host: 'smtp.example.org', smtp_user: 'mailer', sender_email: 'mailer@example.org' }] };
      }
      if (sql.includes('INSERT INTO admin_email_otp_verifications')) {
        const [email, otpSalt, otpHash, validMinutes, resendDelay] = params;
        if (state.challenge && Date.now() - state.challenge.createdAt < resendDelay * 1000) {
          return { rows: [] };
        }
        state.challenge = {
          email,
          otpSalt,
          otpHash,
          expiresAt: Date.now() + validMinutes * 60_000,
          attempts: 0,
          verificationTokenHash: null,
          verifiedAt: null,
          createdAt: Date.now(),
        };
        return { rows: [{ id: 1 }] };
      }
      if (sql.includes('SELECT GREATEST(')) {
        return { rows: [{ resend_after_seconds: 60 }] };
      }
      if (sql.includes('SELECT email, otp_salt, otp_hash, expires_at, attempts')) {
        const [email] = params;
        const challenge = state.challenge;
        if (!challenge || challenge.email !== email || challenge.expiresAt <= Date.now() || challenge.verifiedAt) {
          return { rows: [] };
        }
        return {
          rows: [{
            email: challenge.email,
            otp_salt: challenge.otpSalt,
            otp_hash: challenge.otpHash,
            expires_at: new Date(challenge.expiresAt),
            attempts: challenge.attempts,
          }],
        };
      }
      if (sql.includes('SET attempts = attempts + 1')) {
        const challenge = state.challenge;
        if (!challenge || challenge.attempts >= params[1] || challenge.expiresAt <= Date.now() || challenge.verifiedAt) {
          return { rows: [] };
        }
        challenge.attempts += 1;
        return { rows: [{ attempts: challenge.attempts }] };
      }
      if (sql.includes('SET verified_at = NOW(), verification_token_hash = $1')) {
        const [tokenHash, email, otpHash, maxAttempts] = params;
        const challenge = state.challenge;
        if (!challenge || challenge.email !== email || challenge.otpHash !== otpHash ||
            challenge.expiresAt <= Date.now() || challenge.verifiedAt || challenge.attempts >= maxAttempts) {
          return { rows: [] };
        }
        challenge.verifiedAt = Date.now();
        challenge.verificationTokenHash = tokenHash;
        return { rows: [{ id: 1 }] };
      }
      if (sql.includes('WITH verified_challenge AS')) {
        const [email, tokenHash] = params;
        const challenge = state.challenge;
        if (!challenge || challenge.email !== email || challenge.verificationTokenHash !== tokenHash ||
            !challenge.verifiedAt || challenge.expiresAt <= Date.now()) {
          return { rows: [] };
        }
        state.challenge = null;
        state.savedEmail = email;
        return { rows: [{ email }] };
      }
      if (sql.includes('DELETE FROM admin_email_otp_verifications')) {
        state.challenge = null;
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
  const router = createAdminEmailSettingsRouter({
    pool,
    verifyAdmin: (_req, _res, next) => next(),
    sendMail: async (_settings, message) => {
      state.sentMail = message;
    },
    getOtpSettings: () => ({ valid_minutes: 5 }),
  });
  const app = express();
  app.use(express.json());
  app.use('/admin/admin-email', router);
  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const request = (path, method, body) => fetch(
    `http://127.0.0.1:${server.address().port}/admin/admin-email${path}`,
    {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }
  );
  return { request, state };
}

test('requires a sent and verified code before saving the admin email', async (t) => {
  const { request, state } = await createHarness(t);
  const email = 'admin@example.org';

  const unverifiedSave = await request('', 'PUT', { email });
  assert.equal(unverifiedSave.status, 403);
  assert.equal(state.savedEmail, '');

  const sent = await request('/otp/send', 'POST', { email });
  assert.equal(sent.status, 200);
  const sentBody = await sent.json();
  assert.equal(sentBody.resend_after_seconds, 60);
  assert.equal(JSON.stringify(sentBody).includes(state.sentMail.text.match(/\b\d{6}\b/)[0]), false);
  assert.equal(state.sentMail.to, email);
  const rateLimited = await request('/otp/send', 'POST', { email });
  assert.equal(rateLimited.status, 429);
  assert.equal((await rateLimited.json()).resend_after_seconds, 60);
  const code = state.sentMail.text.match(/\b\d{6}\b/)[0];

  const verified = await request('/otp/verify', 'POST', { email, code });
  assert.equal(verified.status, 200);
  const { verification_token: verificationToken } = await verified.json();
  assert.match(verificationToken, /^[a-f0-9]{64}$/);

  const saved = await request('', 'PUT', { email, verification_token: verificationToken });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { email });
  assert.equal(state.savedEmail, email);

  const tokenReuse = await request('', 'PUT', { email, verification_token: verificationToken });
  assert.equal(tokenReuse.status, 403);
});

test('limits incorrect verification attempts and rejects expired codes', async (t) => {
  const { request, state } = await createHarness(t);
  const email = 'admin@example.org';
  await request('/otp/send', 'POST', { email });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invalid = await request('/otp/verify', 'POST', { email, code: '000000' });
    assert.equal(invalid.status, 400);
  }
  const locked = await request('/otp/verify', 'POST', { email, code: '000000' });
  assert.equal(locked.status, 429);

  state.challenge.expiresAt = Date.now() - 1;
  const expired = await request('/otp/verify', 'POST', { email, code: '000000' });
  assert.equal(expired.status, 400);
  assert.match((await expired.json()).error, /missing or expired/i);
});
