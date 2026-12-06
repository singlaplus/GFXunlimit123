const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getLockRemainingMs,
  getMonitoringStatus,
  getNextSupportMessageTimestamp,
  getSupportMessageAvailability,
  isEligibleRole,
  isValidBrowserLocation,
  maskEmail,
  maskUsername,
  resetLoginSecurityCycle,
  sendLoginSecurityMessage,
} = require("../services/loginSecurity");

test("login security applies only to customer and contributor accounts", () => {
  assert.equal(isEligibleRole("customer"), true);
  assert.equal(isEligibleRole("CONTRIBUTOR"), true);
  assert.equal(isEligibleRole("admin"), false);
  assert.equal(isEligibleRole("buyer"), false);
});

test("support account details are masked before returning to unauthenticated clients", () => {
  assert.equal(maskUsername("cust1"), "c*s*1");
  assert.equal(maskEmail("cust1@example.com"), "c***1@e*****e.com");
});

test("browser coordinates require valid latitude, longitude, and accuracy", () => {
  assert.equal(isValidBrowserLocation({ latitude: 37.4, longitude: -122.1, accuracy: 10 }), true);
  assert.equal(isValidBrowserLocation({ latitude: 91, longitude: 0, accuracy: 10 }), false);
  assert.equal(isValidBrowserLocation({ latitude: 0, longitude: -181, accuracy: 10 }), false);
  assert.equal(isValidBrowserLocation({ latitude: 0, longitude: 0, accuracy: -1 }), false);
  assert.equal(isValidBrowserLocation({ latitude: null, longitude: null, accuracy: null }), false);
});

test("lock countdown reaches zero at and after the unlock timestamp", () => {
  const state = { lock_until: new Date(120_000).toISOString() };
  assert.equal(getLockRemainingMs(state, 90_000), 30_000);
  assert.equal(getLockRemainingMs(state, 120_000), 0);
  assert.equal(getLockRemainingMs(state, 150_000), 0);
});

test("monitoring expires 30 days after the security cycle starts", () => {
  const startedAt = Date.UTC(2026, 0, 1);
  const monitoringUntil = new Date(startedAt + 30 * 86400_000).toISOString();
  assert.deepEqual(
    getMonitoringStatus({ cycle_started_at: new Date(startedAt) }, startedAt + 29 * 86400_000),
    { active: true, monitoringUntil }
  );
  assert.deepEqual(
    getMonitoringStatus({ cycle_started_at: new Date(startedAt) }, startedAt + 30 * 86400_000),
    { active: false, monitoringUntil }
  );
  assert.deepEqual(getMonitoringStatus(null, startedAt), { active: false, monitoringUntil: null });
});

test("7-day first message is immediate and the second timer starts after the first send", () => {
  const started = Date.UTC(2026, 0, 1);
  const lockUntil = new Date(started + 7 * 86400_000);
  assert.equal(
    getNextSupportMessageTimestamp({
      stage: "locked_7d",
      lockStartedAt: new Date(started),
      lockUntil,
      sent: 0,
      now: started,
    }),
    null
  );
  const firstMessageSentAt = started + 4 * 86400_000;
  assert.equal(
    getNextSupportMessageTimestamp({
      stage: "locked_7d",
      lockStartedAt: new Date(started),
      lockUntil,
      sent: 1,
      firstSevenDayMessageAt: new Date(firstMessageSentAt),
      now: firstMessageSentAt,
    }),
    firstMessageSentAt + 72 * 3600_000
  );
});

test("7-day support availability allows the first message and times the second from its send", async () => {
  const started = Date.UTC(2026, 0, 1);
  const firstMessageSentAt = started + 1000;
  const secondAvailableAt = firstMessageSentAt + 72 * 3600_000;
  let sevenDayCount = 0;
  let firstSevenDayMessageAt = null;
  const pool = {
    async query() {
      return {
        rows: [{
          stage: "locked_7d",
          lock_started_at: new Date(started),
          lock_until: new Date(started + 7 * 86400_000),
          permanent_blocked_at: null,
          seven_day_count: sevenDayCount,
          permanent_count: 0,
          first_seven_day_message_at: firstSevenDayMessageAt,
          first_permanent_message_at: null,
        }],
      };
    },
  };

  const firstMessageAvailable = await getSupportMessageAvailability(pool, 17, started);
  assert.equal(firstMessageAvailable.available, true);
  assert.equal(firstMessageAvailable.nextAllowedAt, null);
  const expiredLock = await getSupportMessageAvailability(pool, 17, started + 8 * 86400_000);
  assert.equal(expiredLock.available, false);

  sevenDayCount = 1;
  firstSevenDayMessageAt = new Date(firstMessageSentAt);
  const beforeAvailable = await getSupportMessageAvailability(pool, 17, secondAvailableAt - 1000);
  assert.equal(beforeAvailable.available, false);
  assert.equal(beforeAvailable.nextAllowedAt, new Date(secondAvailableAt).toISOString());

  const available = await getSupportMessageAvailability(pool, 17, secondAvailableAt);
  assert.equal(available.available, true);
});

test("permanent block messages unlock after 30 days and then 90 more days", () => {
  const blockedAt = Date.UTC(2026, 0, 1);
  const firstMessageAt = blockedAt + 30 * 86400_000;
  assert.equal(
    getNextSupportMessageTimestamp({
      stage: "permanent",
      permanentBlockedAt: new Date(blockedAt),
      sent: 0,
    }),
    firstMessageAt
  );
  assert.equal(
    getNextSupportMessageTimestamp({
      stage: "permanent",
      permanentBlockedAt: new Date(blockedAt),
      firstPermanentMessageAt: new Date(firstMessageAt),
      sent: 1,
    }),
    firstMessageAt + 90 * 86400_000
  );
});

test("security support messages enforce a 1000-character limit and validate optional reply email", async () => {
  const tooLong = await sendLoginSecurityMessage(null, {
    token: "support-token",
    body: "x".repeat(1001),
  });
  assert.deepEqual(tooLong, {
    error: "Support messages must be 1000 characters or fewer.",
    status: 400,
  });

  const invalidEmail = await sendLoginSecurityMessage(null, {
    token: "support-token",
    body: "Please help.",
    replyEmail: "not-an-email",
  });
  assert.deepEqual(invalidEmail, {
    error: "Enter a valid communication email address.",
    status: 400,
  });
});

test("security support messages store the optional reply email and enforce the message cap", async () => {
  const now = Date.UTC(2026, 0, 4);
  const inserted = [];
  const client = {
    async query(sql, params = []) {
      if (sql === "BEGIN" || sql === "COMMIT") return { rows: [] };
      if (sql.includes("SELECT user_id FROM login_security_state")) return { rows: [{ user_id: 17 }] };
      if (sql === "SELECT stage FROM login_security_state WHERE user_id = $1") {
        return { rows: [{ stage: "locked_7d" }] };
      }
      if (sql.startsWith("SELECT state.stage")) {
        return {
          rows: [{
            stage: "locked_7d",
            lock_started_at: new Date(now - 3 * 86400_000),
            lock_until: new Date(now + 4 * 86400_000),
            permanent_blocked_at: null,
            seven_day_count: 0,
            permanent_count: 0,
            first_seven_day_message_at: null,
            first_permanent_message_at: null,
          }],
        };
      }
      if (sql === "SELECT cycle_id FROM login_security_state WHERE user_id = $1") {
        return { rows: [{ cycle_id: "cycle-1" }] };
      }
      if (sql.startsWith("INSERT INTO login_security_messages")) {
        inserted.push(params);
        return { rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    release() {},
  };
  const pool = { connect: async () => client };
  const message = "x".repeat(1000);

  const result = await sendLoginSecurityMessage(pool, {
    token: "support-token",
    body: message,
    replyEmail: "reply@example.org",
    now,
  });

  assert.deepEqual(result, { sent: true });
  assert.equal(inserted.length, 1);
  assert.deepEqual(inserted[0], [17, "seven_day", "cycle-1", message, "reply@example.org"]);
});

test("resetting a login security cycle clears active state and sessions but keeps audit records", async () => {
  const queries = [];
  const client = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT") return { rows: [] };
      if (sql.startsWith("INSERT INTO login_security_state")) return { rows: [] };
      if (sql === "SELECT * FROM login_security_state WHERE user_id = $1 FOR UPDATE") {
        return { rows: [{ user_id: 17, stage: "locked_7d" }] };
      }
      if (sql.startsWith("UPDATE login_security_state")) return { rows: [] };
      if (sql === "DELETE FROM auth_sessions WHERE user_id = $1") return { rows: [] };
      throw new Error(`Unexpected query: ${sql}`);
    },
    release() {},
  };

  await resetLoginSecurityCycle({ connect: async () => client }, 17);

  const stateReset = queries.find(({ sql }) => sql.startsWith("UPDATE login_security_state"));
  assert.match(stateReset.sql, /stage = 'normal'/);
  assert.match(stateReset.sql, /cycle_started_at = NULL, cycle_id = NULL, policy_reset_at = NOW\(\)/);
  assert.match(stateReset.sql, /post_lock_failures = 0, post_7d_failures = 0/);
  assert.equal(queries.some(({ sql }) => sql.startsWith("DELETE FROM login_security_attempts")), false);
  assert.equal(queries.some(({ sql }) => sql.startsWith("DELETE FROM login_security_messages")), false);
  assert.equal(queries.some(({ sql }) => sql === "DELETE FROM auth_sessions WHERE user_id = $1"), true);
});
