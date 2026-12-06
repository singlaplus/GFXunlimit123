"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_DELAY_SECONDS,
  MIN_DELAY_SECONDS,
  RECENT_DELAY_DRAW_COUNT,
  getAvailableDelayValues,
  getIndiaDateKey,
  prepareAdminLoginAttempt,
  recordAdminOtpLoginSuccess,
  recordAdminPasswordFailure,
} = require("../services/adminLoginSecurity");

function createMemoryPool() {
  const memory = { state: null, delayHistory: [], nextHistoryId: 1 };
  const client = {
    async query(sql, params = []) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
      if (sql.includes("INSERT INTO admin_login_security_state")) {
        memory.state ||= {
          user_id: params[0],
          attempt_day: params[1],
          failed_password_attempts: 0,
          cooldown_until: null,
          cooldown_challenge_id: null,
          cooldown_attempt_claimed_at: null,
          escalated: false,
          successful_otp_logins: 0,
        };
        return { rows: [] };
      }
      if (sql.includes("FROM admin_login_security_state") && sql.includes("FOR UPDATE")) {
        return {
          rows: [{
            ...memory.state,
            attempt_day: new Date(`${memory.state.attempt_day}T00:00:00+05:30`),
            attempt_day_key: sql.includes("attempt_day::text") ? memory.state.attempt_day : undefined,
          }],
        };
      }
      if (sql.includes("SET attempt_day = $2")) {
        const [userId, attemptDay, now] = params;
        const cooldownActive = memory.state.cooldown_until
          && new Date(memory.state.cooldown_until).getTime() > now;
        Object.assign(memory.state, {
          user_id: userId,
          attempt_day: attemptDay,
          failed_password_attempts: 0,
          cooldown_until: cooldownActive ? memory.state.cooldown_until : null,
          cooldown_challenge_id: cooldownActive ? memory.state.cooldown_challenge_id : null,
          cooldown_attempt_claimed_at: null,
        });
        return { rows: [{ ...memory.state }] };
      }
      if (sql.includes("SELECT pg_advisory_xact_lock")) return { rows: [] };
      if (sql.includes("SELECT delay_seconds") && sql.includes("FROM admin_login_delay_history")) {
        return {
          rows: memory.delayHistory
            .slice()
            .sort((first, second) => second.id - first.id)
            .slice(0, params[0])
            .map(({ delay_seconds }) => ({ delay_seconds })),
        };
      }
      if (sql.includes("INSERT INTO admin_login_delay_history")) {
        memory.delayHistory.push({ id: memory.nextHistoryId++, delay_seconds: params[0] });
        return { rows: [] };
      }
      if (sql.includes("DELETE FROM admin_login_delay_history")) {
        memory.delayHistory = memory.delayHistory
          .slice()
          .sort((first, second) => second.id - first.id)
          .slice(0, params[0]);
        return { rows: [] };
      }
      if (sql.includes("SET cooldown_attempt_claimed_at = to_timestamp")) {
        memory.state.cooldown_attempt_claimed_at = new Date(params[1]).toISOString();
        return { rows: [] };
      }
      if (sql.includes("SET failed_password_attempts = $2") && sql.includes("escalated = TRUE")) {
        Object.assign(memory.state, {
          failed_password_attempts: params[1],
          escalated: true,
          cooldown_until: null,
          cooldown_challenge_id: null,
          cooldown_attempt_claimed_at: null,
        });
        return { rows: [{ ...memory.state }] };
      }
      if (sql.includes("SET failed_password_attempts = $2,") && sql.includes("cooldown_until = to_timestamp")) {
        Object.assign(memory.state, {
          failed_password_attempts: params[1],
          cooldown_until: new Date(params[2]).toISOString(),
          cooldown_challenge_id: params[3],
          cooldown_attempt_claimed_at: null,
        });
        return { rows: [{ ...memory.state }] };
      }
      if (sql.includes("SET failed_password_attempts = $2")) {
        memory.state.failed_password_attempts = params[1];
        return { rows: [{ ...memory.state }] };
      }
      if (sql.includes("SET successful_otp_logins = $2")) {
        memory.state.successful_otp_logins = params[1];
        return { rows: [] };
      }
      if (sql.includes("SET failed_password_attempts = 0,") && sql.includes("escalated = FALSE")) {
        Object.assign(memory.state, {
          failed_password_attempts: 0,
          cooldown_until: null,
          cooldown_challenge_id: null,
          cooldown_attempt_claimed_at: null,
          escalated: false,
          successful_otp_logins: 0,
        });
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL in memory pool: ${sql}`);
    },
    release() {},
  };
  return {
    memory,
    pool: {
      connect: async () => client,
    },
  };
}

test("admin attempt days follow the India calendar date", () => {
  assert.equal(getIndiaDateKey(Date.parse("2026-12-05T18:29:59.000Z")), "2026-12-05");
  assert.equal(getIndiaDateKey(Date.parse("2026-12-05T18:30:00.000Z")), "2026-12-06");
});

test("cooldown values are in range and cannot repeat within the most recent 63 percent", () => {
  assert.equal(RECENT_DELAY_DRAW_COUNT, 568);
  const used = Array.from({ length: RECENT_DELAY_DRAW_COUNT }, (_, index) => MIN_DELAY_SECONDS + index);
  const candidates = getAvailableDelayValues(used);
  assert.equal(candidates.length, 901 - RECENT_DELAY_DRAW_COUNT);
  assert.ok(candidates.every((value) => value >= MIN_DELAY_SECONDS && value <= MAX_DELAY_SECONDS));
  assert.equal(candidates.includes(MAX_DELAY_SECONDS), true);
});

test("two failed passwords start a cooldown, the next failed attempt escalates, and three OTP logins reset it", async () => {
  const { pool, memory } = createMemoryPool();
  const userId = 29;
  const now = Date.parse("2026-12-06T12:00:00+05:30");

  const firstFailure = await recordAdminPasswordFailure(pool, userId, { now });
  assert.equal(firstFailure.failedAttempts, 1);
  assert.equal(firstFailure.delaySeconds, 0);

  const secondFailure = await recordAdminPasswordFailure(pool, userId, {
    now: now + 1000,
    randomInt: (_min, max) => max - 1,
  });
  assert.equal(secondFailure.failedAttempts, 2);
  assert.equal(secondFailure.delaySeconds, MAX_DELAY_SECONDS);

  const beforeCooldown = await prepareAdminLoginAttempt(pool, userId, { now: now + 2000 });
  assert.equal(beforeCooldown.allowed, false);
  assert.equal(beforeCooldown.code, "ADMIN_LOGIN_COOLDOWN");

  const afterCooldownWithoutChallenge = await prepareAdminLoginAttempt(pool, userId, {
    now: now + (MAX_DELAY_SECONDS + 2) * 1000,
  });
  assert.equal(afterCooldownWithoutChallenge.allowed, false);
  assert.equal(afterCooldownWithoutChallenge.delaySeconds, 0);

  const allowedAttempt = await prepareAdminLoginAttempt(pool, userId, {
    challengeId: secondFailure.state.cooldown_challenge_id,
    now: now + (MAX_DELAY_SECONDS + 2) * 1000,
  });
  assert.equal(allowedAttempt.allowed, true);

  const thirdFailure = await recordAdminPasswordFailure(pool, userId, {
    now: now + (MAX_DELAY_SECONDS + 3) * 1000,
  });
  assert.equal(thirdFailure.escalated, true);
  assert.equal(thirdFailure.state.escalated, true);
  assert.equal((await prepareAdminLoginAttempt(pool, userId)).escalated, true);

  assert.deepEqual(
    await recordAdminOtpLoginSuccess(pool, userId, { now: now + 10_000 }),
    { reset: false, successfulOtpLogins: 1 }
  );
  assert.deepEqual(
    await recordAdminOtpLoginSuccess(pool, userId, { now: now + 20_000 }),
    { reset: false, successfulOtpLogins: 2 }
  );
  assert.deepEqual(
    await recordAdminOtpLoginSuccess(pool, userId, { now: now + 30_000 }),
    { reset: true, successfulOtpLogins: 3 }
  );
  assert.equal(memory.state.escalated, false);
  assert.equal(memory.state.failed_password_attempts, 0);
  assert.equal(memory.state.successful_otp_logins, 0);
});
