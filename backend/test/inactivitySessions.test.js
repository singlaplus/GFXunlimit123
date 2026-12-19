const test = require("node:test");
const assert = require("node:assert/strict");
const {
  INACTIVITY_TIMEOUT_MS,
  isInactivityExpired,
  revokeAllAuthSessions,
} = require("../services/inactivitySessions");

test("inactivity sessions expire at the configured timeout", () => {
  const lastActivityAt = 1_000_000;

  assert.equal(isInactivityExpired(lastActivityAt, lastActivityAt + INACTIVITY_TIMEOUT_MS - 1), false);
  assert.equal(isInactivityExpired(lastActivityAt, lastActivityAt + INACTIVITY_TIMEOUT_MS), true);
});

test("invalid activity timestamps are expired", () => {
  assert.equal(isInactivityExpired("invalid", 1_000_000), true);
});

test("server startup revokes every persisted authentication session", async () => {
  const queries = [];
  const pool = {
    async query(sql) {
      queries.push(sql);
      return { rowCount: 2, rows: [] };
    }
  };

  assert.equal(await revokeAllAuthSessions(pool), 2);
  assert.deepEqual(queries, ["DELETE FROM auth_sessions"]);
});
