const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

function isInactivityExpired(lastActivityAt, now = Date.now()) {
  const lastActivityTime = new Date(lastActivityAt).getTime();
  return !Number.isFinite(lastActivityTime) || now - lastActivityTime >= INACTIVITY_TIMEOUT_MS;
}

async function revokeAllAuthSessions(pool) {
  const result = await pool.query("DELETE FROM auth_sessions");
  return result.rowCount || 0;
}

module.exports = {
  INACTIVITY_TIMEOUT_MS,
  isInactivityExpired,
  revokeAllAuthSessions,
};
