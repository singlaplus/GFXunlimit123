"use strict";

const crypto = require("node:crypto");

const MIN_DELAY_SECONDS = 63;
const MAX_DELAY_SECONDS = 963;
const RECENT_DELAY_DRAW_COUNT = Math.ceil(
  (MAX_DELAY_SECONDS - MIN_DELAY_SECONDS + 1) * 0.63
);
const DELAY_DRAW_LOCK_ID = 710630963;
const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getIndiaDateKey(now = Date.now()) {
  const dateParts = Object.fromEntries(
    IST_DATE_FORMATTER.formatToParts(new Date(now))
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, value])
  );
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

function getAvailableDelayValues(usedValues = []) {
  const used = new Set(usedValues.map(Number));
  const candidates = [];
  for (let delay = MIN_DELAY_SECONDS; delay <= MAX_DELAY_SECONDS; delay += 1) {
    if (!used.has(delay)) candidates.push(delay);
  }
  return candidates;
}

async function runTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function ensureAdminLoginSecuritySchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_login_security_state (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      attempt_day DATE NOT NULL,
      failed_password_attempts INTEGER NOT NULL DEFAULT 0,
      cooldown_until TIMESTAMPTZ,
      cooldown_challenge_id TEXT,
      cooldown_attempt_claimed_at TIMESTAMPTZ,
      escalated BOOLEAN NOT NULL DEFAULT FALSE,
      successful_otp_logins INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (failed_password_attempts >= 0),
      CHECK (successful_otp_logins BETWEEN 0 AND 2)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_login_delay_history (
      id BIGSERIAL PRIMARY KEY,
      delay_seconds INTEGER NOT NULL
        CHECK (delay_seconds BETWEEN ${MIN_DELAY_SECONDS} AND ${MAX_DELAY_SECONDS}),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS admin_login_delay_history_id_idx
    ON admin_login_delay_history(id DESC)
  `);
  await pool.query(`
    ALTER TABLE admin_login_security_state
      ADD COLUMN IF NOT EXISTS cooldown_challenge_id TEXT,
      ADD COLUMN IF NOT EXISTS cooldown_attempt_claimed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS escalated BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS successful_otp_logins INTEGER NOT NULL DEFAULT 0
  `);
}

async function getStateForUpdate(client, userId, now = Date.now()) {
  const attemptDay = getIndiaDateKey(now);
  await client.query(
    `INSERT INTO admin_login_security_state (user_id, attempt_day)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, attemptDay]
  );
  let state = (await client.query(
    `SELECT *, attempt_day::text AS attempt_day_key
     FROM admin_login_security_state WHERE user_id = $1 FOR UPDATE`,
    [userId]
  )).rows[0];

  if (state.attempt_day_key !== attemptDay) {
    const refreshed = await client.query(
      `UPDATE admin_login_security_state
       SET attempt_day = $2,
           failed_password_attempts = 0,
           cooldown_until = CASE
             WHEN cooldown_until > to_timestamp($3 / 1000.0) THEN cooldown_until
             ELSE NULL
           END,
           cooldown_challenge_id = CASE
             WHEN cooldown_until > to_timestamp($3 / 1000.0) THEN cooldown_challenge_id
             ELSE NULL
           END,
           cooldown_attempt_claimed_at = NULL,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [userId, attemptDay, now]
    );
    state = refreshed.rows[0];
  }

  return state;
}

async function getRandomDelaySeconds(client, randomInt = crypto.randomInt) {
  await client.query("SELECT pg_advisory_xact_lock($1)", [DELAY_DRAW_LOCK_ID]);
  const recent = await client.query(
    `SELECT delay_seconds
     FROM admin_login_delay_history
     ORDER BY id DESC
     LIMIT $1`,
    [RECENT_DELAY_DRAW_COUNT]
  );
  const candidates = getAvailableDelayValues(recent.rows.map((row) => row.delay_seconds));
  if (!candidates.length) {
    throw new Error("No eligible admin login cooldown values are available.");
  }
  const delaySeconds = candidates[randomInt(0, candidates.length)];
  await client.query(
    "INSERT INTO admin_login_delay_history (delay_seconds) VALUES ($1)",
    [delaySeconds]
  );
  await client.query(
    `DELETE FROM admin_login_delay_history
     WHERE id NOT IN (
       SELECT id FROM admin_login_delay_history ORDER BY id DESC LIMIT $1
     )`,
    [RECENT_DELAY_DRAW_COUNT]
  );
  return delaySeconds;
}

async function prepareAdminLoginAttempt(pool, userId, {
  challengeId,
  now = Date.now(),
} = {}) {
  return runTransaction(pool, async (client) => {
    const state = await getStateForUpdate(client, userId, now);
    if (state.escalated) return { allowed: true, escalated: true, state };

    const cooldownUntil = state.cooldown_until
      ? new Date(state.cooldown_until).getTime()
      : 0;
    if (cooldownUntil > now) {
      return {
        allowed: false,
        code: "ADMIN_LOGIN_COOLDOWN",
        cooldownUntil: new Date(cooldownUntil).toISOString(),
        challengeId: state.cooldown_challenge_id,
        delaySeconds: Math.max(1, Math.ceil((cooldownUntil - now) / 1000)),
      };
    }

    if (Number(state.failed_password_attempts) >= 2) {
      if (!state.cooldown_challenge_id || challengeId !== state.cooldown_challenge_id) {
        return {
          allowed: false,
          code: "ADMIN_LOGIN_COOLDOWN",
          cooldownUntil: new Date(now).toISOString(),
          challengeId: state.cooldown_challenge_id,
          delaySeconds: 0,
        };
      }

      const claimedAt = state.cooldown_attempt_claimed_at
        ? new Date(state.cooldown_attempt_claimed_at).getTime()
        : 0;
      if (claimedAt > 0 && now - claimedAt < 2 * 60 * 1000) {
        return {
          allowed: false,
          code: "ADMIN_LOGIN_ATTEMPT_IN_PROGRESS",
          message: "The allowed login attempt is already being processed.",
        };
      }
      await client.query(
        `UPDATE admin_login_security_state
         SET cooldown_attempt_claimed_at = to_timestamp($2 / 1000.0),
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId, now]
      );
    }

    return {
      allowed: true,
      escalated: false,
      state,
      attemptClaimId: Number(state.failed_password_attempts) >= 2
        ? state.cooldown_challenge_id
        : null,
    };
  });
}

async function recordAdminPasswordFailure(pool, userId, {
  now = Date.now(),
  randomInt = crypto.randomInt,
} = {}) {
  return runTransaction(pool, async (client) => {
    let state = await getStateForUpdate(client, userId, now);
    const failedAttempts = Number(state.failed_password_attempts) + 1;
    if (state.escalated || failedAttempts >= 3) {
      const update = await client.query(
        `UPDATE admin_login_security_state
         SET failed_password_attempts = $2,
             escalated = TRUE,
             cooldown_until = NULL,
             cooldown_challenge_id = NULL,
             cooldown_attempt_claimed_at = NULL,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, failedAttempts]
      );
      return { escalated: true, failedAttempts, state: update.rows[0] };
    }

    if (failedAttempts === 2) {
      const delaySeconds = await getRandomDelaySeconds(client, randomInt);
      const challengeId = crypto.randomUUID();
      const update = await client.query(
        `UPDATE admin_login_security_state
         SET failed_password_attempts = $2,
             cooldown_until = to_timestamp($3 / 1000.0),
             cooldown_challenge_id = $4,
             cooldown_attempt_claimed_at = NULL,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, failedAttempts, now + delaySeconds * 1000, challengeId]
      );
      state = update.rows[0];
      return { escalated: false, failedAttempts, delaySeconds, state };
    }

    const update = await client.query(
      `UPDATE admin_login_security_state
       SET failed_password_attempts = $2,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [userId, failedAttempts]
    );
    return { escalated: false, failedAttempts, delaySeconds: 0, state: update.rows[0] };
  });
}

async function recordAdminPasswordSuccess(pool, userId, { now = Date.now() } = {}) {
  await runTransaction(pool, async (client) => {
    const state = await getStateForUpdate(client, userId, now);
    if (state.escalated) return;
    await client.query(
      `UPDATE admin_login_security_state
       SET failed_password_attempts = 0,
           cooldown_until = NULL,
           cooldown_challenge_id = NULL,
           cooldown_attempt_claimed_at = NULL,
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );
  });
}

async function recordAdminOtpLoginSuccess(pool, userId, { now = Date.now() } = {}) {
  return runTransaction(pool, async (client) => {
    const state = await getStateForUpdate(client, userId, now);
    if (!state.escalated) return { reset: false, successfulOtpLogins: 0 };
    const successfulOtpLogins = Number(state.successful_otp_logins) + 1;
    if (successfulOtpLogins >= 3) {
      await client.query(
        `UPDATE admin_login_security_state
         SET failed_password_attempts = 0,
             cooldown_until = NULL,
             cooldown_challenge_id = NULL,
             cooldown_attempt_claimed_at = NULL,
             escalated = FALSE,
             successful_otp_logins = 0,
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      return { reset: true, successfulOtpLogins: 3 };
    }
    await client.query(
      `UPDATE admin_login_security_state
       SET successful_otp_logins = $2, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, successfulOtpLogins]
    );
    return { reset: false, successfulOtpLogins };
  });
}

async function resetAdminLoginSecurity(pool, userId) {
  await pool.query(
    `DELETE FROM admin_login_security_state WHERE user_id = $1`,
    [userId]
  );
  await pool.query("DELETE FROM auth_sessions WHERE user_id = $1", [userId]);
}

async function resetAdminPasswordAndSecurity(pool, userId, passwordHash) {
  await runTransaction(pool, async (client) => {
    await client.query(
      `UPDATE users
       SET password = $1,
           otp_code = NULL,
           otp_context = NULL,
           otp_code_expires_at = NULL,
           temp_password = NULL,
           temp_password_expires_at = NULL
       WHERE id = $2`,
      [passwordHash, userId]
    );
    await client.query(
      "DELETE FROM admin_login_security_state WHERE user_id = $1",
      [userId]
    );
    await client.query(
      "DELETE FROM auth_sessions WHERE user_id = $1",
      [userId]
    );
  });
}

async function releaseAdminLoginAttempt(pool, userId, challengeId) {
  if (!challengeId) return;
  await pool.query(
    `UPDATE admin_login_security_state
     SET cooldown_attempt_claimed_at = NULL, updated_at = NOW()
     WHERE user_id = $1 AND cooldown_challenge_id = $2`,
    [userId, challengeId]
  );
}

module.exports = {
  MAX_DELAY_SECONDS,
  MIN_DELAY_SECONDS,
  RECENT_DELAY_DRAW_COUNT,
  ensureAdminLoginSecuritySchema,
  getAvailableDelayValues,
  getRandomDelaySeconds,
  getIndiaDateKey,
  prepareAdminLoginAttempt,
  recordAdminOtpLoginSuccess,
  recordAdminPasswordFailure,
  recordAdminPasswordSuccess,
  releaseAdminLoginAttempt,
  resetAdminPasswordAndSecurity,
  resetAdminLoginSecurity,
};
