const crypto = require("node:crypto");

const INITIAL_WINDOW_MS = 30 * 60 * 1000;
const LOCATION_COOLDOWN_MS = 60 * 1000;
const THIRTY_MINUTE_LOCK_MS = 30 * 60 * 1000;
const SEVEN_DAY_LOCK_MS = 7 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const THIRTY_DAY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const SECOND_SEVEN_DAY_MESSAGE_DELAY_MS = 72 * 60 * 60 * 1000;
const FIRST_PERMANENT_MESSAGE_DELAY_MS = 30 * 24 * 60 * 60 * 1000;
const SECOND_PERMANENT_MESSAGE_DELAY_MS = 90 * 24 * 60 * 60 * 1000;

const normalizeRole = (role) => String(role || "").trim().toLowerCase();
const isEligibleRole = (role) => ["customer", "contributor"].includes(normalizeRole(role));
const hashSupportToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const isValidBrowserLocation = (location) => {
  if (!location || typeof location !== "object") return false;
  if (["latitude", "longitude", "accuracy"].some((key) => (
    location[key] == null || (typeof location[key] === "string" && !location[key].trim())
  ))) return false;
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  const accuracy = Number(location.accuracy);
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
    && Number.isFinite(accuracy) && accuracy >= 0;
};

const maskUsername = (username = "") => Array.from(String(username))
  .map((character, index) => (index % 2 === 0 ? character : "*"))
  .join("");

const maskEmail = (email = "") => {
  const normalizedEmail = String(email);
  const atIndex = normalizedEmail.lastIndexOf("@");
  if (atIndex <= 0) return "";

  const maskSegment = (segment) => segment.length < 3
    ? `${segment[0] || ""}*`
    : `${segment[0]}${"*".repeat(segment.length - 2)}${segment[segment.length - 1]}`;
  const localPart = normalizedEmail.slice(0, atIndex);
  const domainParts = normalizedEmail.slice(atIndex + 1).split(".");
  if (domainParts.length < 2 || domainParts.some((part) => !part)) return "";

  return `${maskSegment(localPart)}@${domainParts.slice(0, -1).map(maskSegment).join(".")}.${domainParts[domainParts.length - 1]}`;
};

const getLockRemainingMs = (state, now = Date.now()) => {
  if (!state?.lock_until) return 0;
  return Math.max(0, new Date(state.lock_until).getTime() - now);
};

function getMonitoringStatus(state, now = Date.now()) {
  const cycleStartedAt = state?.cycle_started_at
    ? new Date(state.cycle_started_at).getTime()
    : Number.NaN;
  if (!Number.isFinite(cycleStartedAt)) {
    return { active: false, monitoringUntil: null };
  }

  const monitoringUntil = cycleStartedAt + THIRTY_DAY_WINDOW_MS;
  return {
    active: monitoringUntil > now,
    monitoringUntil: new Date(monitoringUntil).toISOString(),
  };
}

function getNextSupportMessageTimestamp({
  stage,
  lockStartedAt,
  lockUntil,
  permanentBlockedAt,
  sent,
  firstSevenDayMessageAt,
  firstPermanentMessageAt,
  now = Date.now(),
}) {
  if (stage === "locked_7d" && lockStartedAt && lockUntil && new Date(lockUntil).getTime() > now) {
    if (sent === 1 && firstSevenDayMessageAt) {
      return new Date(firstSevenDayMessageAt).getTime()
        + SECOND_SEVEN_DAY_MESSAGE_DELAY_MS;
    }
  }
  if (stage === "permanent") {
    if (sent === 0 && permanentBlockedAt) {
      return new Date(permanentBlockedAt).getTime() + FIRST_PERMANENT_MESSAGE_DELAY_MS;
    }
    if (sent === 1 && firstPermanentMessageAt) {
      return new Date(firstPermanentMessageAt).getTime() + SECOND_PERMANENT_MESSAGE_DELAY_MS;
    }
  }
  return null;
}

async function ensureLoginSecuritySchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_security_state (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      stage TEXT NOT NULL DEFAULT 'normal',
      cycle_started_at TIMESTAMPTZ,
      cycle_id TEXT,
      policy_reset_at TIMESTAMPTZ,
      challenge_id TEXT,
      challenge_started_at TIMESTAMPTZ,
      challenge_attempt_claimed_at TIMESTAMPTZ,
      cooldown_until TIMESTAMPTZ,
      lock_started_at TIMESTAMPTZ,
      lock_until TIMESTAMPTZ,
      post_lock_window_started_at TIMESTAMPTZ,
      post_lock_failures INTEGER NOT NULL DEFAULT 0,
      post_7d_failures INTEGER NOT NULL DEFAULT 0,
      permanent_blocked_at TIMESTAMPTZ,
      last_success_at TIMESTAMPTZ,
      support_token_hash TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_security_attempts (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ip_address TEXT,
      ip_geo_location TEXT,
      ip_geo_map_url TEXT,
      browser_latitude DOUBLE PRECISION,
      browser_longitude DOUBLE PRECISION,
      browser_accuracy DOUBLE PRECISION
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS login_security_attempts_user_time_idx
    ON login_security_attempts(user_id, attempted_at DESC)
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_security_messages (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message_type TEXT NOT NULL DEFAULT 'seven_day',
      cycle_id TEXT,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    ALTER TABLE login_security_messages
      ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'seven_day',
      ADD COLUMN IF NOT EXISTS cycle_id TEXT,
      ADD COLUMN IF NOT EXISTS reply_email TEXT
  `);
  await pool.query(`
    ALTER TABLE login_security_state
      ADD COLUMN IF NOT EXISTS post_lock_window_started_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS post_lock_failures INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS post_7d_failures INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS permanent_blocked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS last_success_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS support_token_hash TEXT,
      ADD COLUMN IF NOT EXISTS cycle_id TEXT,
      ADD COLUMN IF NOT EXISTS challenge_attempt_claimed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS policy_reset_at TIMESTAMPTZ
  `);
}

async function getStateForUpdate(client, userId) {
  await client.query(
    "INSERT INTO login_security_state (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
    [userId]
  );
  const result = await client.query(
    "SELECT * FROM login_security_state WHERE user_id = $1 FOR UPDATE",
    [userId]
  );
  return result.rows[0];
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

const responseForLock = (state) => ({
  code: state.stage === "permanent" ? "LOGIN_PERMANENTLY_BLOCKED" : "LOGIN_TEMPORARILY_BLOCKED",
  stage: state.stage,
  lockUntil: state.lock_until || null,
});

async function prepareLoginAttempt(pool, { userId, role, challengeId, browserLocation, now = Date.now() }) {
  if (!isEligibleRole(role)) return { allowed: true, challengeStage: null };
  const locationProvided = isValidBrowserLocation(browserLocation);

  return runTransaction(pool, async (client) => {
    let state = await getStateForUpdate(client, userId);

    if (state.stage === "permanent") {
      return { allowed: false, ...responseForLock(state) };
    }

    if (["locked_30m", "locked_7d"].includes(state.stage)) {
      const lockRemaining = getLockRemainingMs(state, now);
      if (lockRemaining > 0) return { allowed: false, ...responseForLock(state) };

      const nextStage = state.stage === "locked_30m" ? "after_30m" : "post_7d";
      const lockEndedAt = state.lock_until || new Date(now).toISOString();
      const update = await client.query(
        `UPDATE login_security_state
         SET stage = $2,
             post_lock_window_started_at = CASE WHEN $2 = 'after_30m' THEN $3 ELSE post_lock_window_started_at END,
             post_lock_failures = CASE WHEN $2 = 'after_30m' THEN 0 ELSE post_lock_failures END,
             post_7d_failures = CASE WHEN $2 = 'post_7d' THEN 0 ELSE post_7d_failures END,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, nextStage, lockEndedAt]
      );
      state = update.rows[0];
    }

    const cycleStart = state.cycle_started_at ? new Date(state.cycle_started_at).getTime() : null;
    if (cycleStart && now - cycleStart >= THIRTY_DAY_WINDOW_MS) {
      await client.query(
        `UPDATE login_security_state
         SET stage = 'normal', cycle_started_at = NULL, cycle_id = NULL, challenge_id = NULL,
             challenge_started_at = NULL, challenge_attempt_claimed_at = NULL, cooldown_until = NULL,
             lock_started_at = NULL, lock_until = NULL,
             post_lock_window_started_at = NULL, post_lock_failures = 0,
             post_7d_failures = 0, permanent_blocked_at = NULL,
             support_token_hash = NULL, policy_reset_at = NOW(), updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      state = { ...state, stage: "normal", cycle_started_at: null, challenge_id: null };
    }

    if (["challenge_initial", "challenge_escalated"].includes(state.stage)) {
      const matchesChallenge = challengeId && challengeId === state.challenge_id;
      if (!matchesChallenge) {
        return {
          allowed: false,
          code: "LOGIN_LOCATION_CHALLENGE",
          stage: state.stage,
          challengeId: state.challenge_id,
          cooldownUntil: state.cooldown_until,
        };
      }

      const cooldownRemaining = Math.max(0, new Date(state.cooldown_until).getTime() - now);
      if (!locationProvided && cooldownRemaining > 0) {
        return {
          allowed: false,
          code: "LOGIN_LOCATION_CHALLENGE",
          stage: state.stage,
          challengeId: state.challenge_id,
          cooldownUntil: state.cooldown_until,
        };
      }
      if (state.challenge_attempt_claimed_at
        && now - new Date(state.challenge_attempt_claimed_at).getTime() < 2 * 60 * 1000) {
        return {
          allowed: false,
          code: "LOGIN_CHALLENGE_ATTEMPT_USED",
          message: "The allowed login attempt is already being processed.",
        };
      }
      await client.query(
        `UPDATE login_security_state SET challenge_attempt_claimed_at = to_timestamp($2 / 1000.0),
           updated_at = NOW() WHERE user_id = $1`,
        [userId, now]
      );
      return { allowed: true, challengeStage: state.stage, browserLocation: locationProvided ? browserLocation : null };
    }

    if (state.stage === "after_30m" && state.cycle_started_at
      && now - new Date(state.cycle_started_at).getTime() >= TWENTY_FOUR_HOURS_MS) {
      await client.query(
        `UPDATE login_security_state
         SET stage = 'normal', post_lock_failures = 0,
             post_lock_window_started_at = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      state = { ...state, stage: "normal", post_lock_failures: 0 };
    }

    return { allowed: true, challengeStage: null };
  });
}

async function recordFailedPassword(pool, {
  userId,
  role,
  ipAddress,
  ipGeoLocation,
  ipGeoMapUrl,
  browserLocation,
  now = Date.now(),
}) {
  if (!isEligibleRole(role)) return { stage: null, escalation: null };
  const safeLocation = isValidBrowserLocation(browserLocation) ? browserLocation : null;

  return runTransaction(pool, async (client) => {
    let state = await getStateForUpdate(client, userId);
    await client.query(
      `INSERT INTO login_security_attempts
       (user_id, attempted_at, ip_address, ip_geo_location, ip_geo_map_url,
        browser_latitude, browser_longitude, browser_accuracy)
       VALUES ($1, to_timestamp($2 / 1000.0), $3, $4, $5, $6, $7, $8)`,
      [
        userId,
        now,
        ipAddress || null,
        ipGeoLocation || null,
        ipGeoMapUrl || null,
        safeLocation?.latitude ?? null,
        safeLocation?.longitude ?? null,
        safeLocation?.accuracy ?? null,
      ]
    );

    let stage = state.stage;
    let escalation = null;
    const cycleStartedAt = state.cycle_started_at ? new Date(state.cycle_started_at).getTime() : null;

    if (stage === "challenge_initial") {
      escalation = "locked_30m";
      stage = "locked_30m";
      await client.query(
        `UPDATE login_security_state
         SET stage = $2, challenge_id = NULL, cooldown_until = NULL,
             challenge_attempt_claimed_at = NULL,
             lock_started_at = to_timestamp($3 / 1000.0),
             lock_until = to_timestamp($4 / 1000.0), updated_at = NOW()
         WHERE user_id = $1`,
        [userId, stage, now, now + THIRTY_MINUTE_LOCK_MS]
      );
    } else if (stage === "challenge_escalated") {
      escalation = "permanent";
      stage = "permanent";
      await client.query(
        `UPDATE login_security_state
         SET stage = 'permanent', challenge_id = NULL, cooldown_until = NULL,
             challenge_attempt_claimed_at = NULL,
             permanent_blocked_at = to_timestamp($2 / 1000.0),
             lock_started_at = to_timestamp($2 / 1000.0), lock_until = NULL,
             support_token_hash = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [userId, now]
      );
    } else if (stage === "after_30m" && cycleStartedAt
      && now - cycleStartedAt < TWENTY_FOUR_HOURS_MS) {
      const failures = Number(state.post_lock_failures || 0) + 1;
      if (failures >= 2) {
        escalation = "locked_7d";
        stage = "locked_7d";
        await client.query(
          `UPDATE login_security_state
           SET stage = $2, post_lock_failures = $3,
               lock_started_at = to_timestamp($4 / 1000.0),
               lock_until = to_timestamp($5 / 1000.0),
               support_token_hash = NULL, updated_at = NOW()
           WHERE user_id = $1`,
          [userId, stage, failures, now, now + SEVEN_DAY_LOCK_MS]
        );
      } else {
        await client.query(
          `UPDATE login_security_state
           SET post_lock_failures = $2, updated_at = NOW()
           WHERE user_id = $1`,
          [userId, failures]
        );
      }
    } else if (stage === "post_7d" && cycleStartedAt
      && now - cycleStartedAt < THIRTY_DAY_WINDOW_MS) {
      const failures = Number(state.post_7d_failures || 0) + 1;
      if (failures >= 2) {
        const challengeId = crypto.randomUUID();
        escalation = "challenge_escalated";
        stage = "challenge_escalated";
        await client.query(
          `UPDATE login_security_state
           SET stage = $2, post_7d_failures = $3, challenge_id = $4,
               challenge_started_at = to_timestamp($5 / 1000.0),
               cooldown_until = to_timestamp($6 / 1000.0),
               updated_at = NOW()
           WHERE user_id = $1`,
          [userId, stage, failures, challengeId, now, now + LOCATION_COOLDOWN_MS]
        );
      } else {
        await client.query(
          `UPDATE login_security_state
           SET post_7d_failures = $2, updated_at = NOW()
           WHERE user_id = $1`,
          [userId, failures]
        );
      }
    } else {
      const activeCycle = cycleStartedAt && now - cycleStartedAt < THIRTY_DAY_WINDOW_MS;
      const lastSuccess = state.last_success_at ? new Date(state.last_success_at).getTime() : 0;
      const policyReset = state.policy_reset_at ? new Date(state.policy_reset_at).getTime() : 0;
      const recentResult = await client.query(
        `SELECT COUNT(*)::int AS attempts
         FROM login_security_attempts
         WHERE user_id = $1
           AND attempted_at >= to_timestamp($2 / 1000.0)
           AND attempted_at >= NOW() - INTERVAL '30 minutes'`,
        [userId, Math.max(lastSuccess, policyReset)]
      );
      if (Number(recentResult.rows[0]?.attempts || 0) >= 2) {
        const challengeId = crypto.randomUUID();
        const cycleId = activeCycle && state.cycle_id ? state.cycle_id : crypto.randomUUID();
        stage = "challenge_initial";
        escalation = stage;
        await client.query(
          `UPDATE login_security_state
           SET stage = $2, cycle_started_at = CASE WHEN $3 THEN cycle_started_at ELSE to_timestamp($4 / 1000.0) END,
               cycle_id = $7, challenge_id = $5, challenge_started_at = to_timestamp($4 / 1000.0),
               cooldown_until = to_timestamp($6 / 1000.0),
               post_lock_failures = 0, post_7d_failures = 0,
               updated_at = NOW()
           WHERE user_id = $1`,
          [userId, stage, Boolean(activeCycle), now, challengeId, now + LOCATION_COOLDOWN_MS, cycleId]
        );
      } else if (!activeCycle) {
        await client.query(
          `UPDATE login_security_state
           SET stage = 'normal', cycle_started_at = NULL,
               post_lock_failures = 0, post_7d_failures = 0, updated_at = NOW()
           WHERE user_id = $1`,
          [userId]
        );
      }
    }

    const current = (await client.query(
      "SELECT * FROM login_security_state WHERE user_id = $1",
      [userId]
    )).rows[0];
    const attempts = (await client.query(
      `SELECT attempted_at, ip_address, ip_geo_location, ip_geo_map_url,
              browser_latitude, browser_longitude, browser_accuracy
       FROM login_security_attempts
       WHERE user_id = $1
         AND ($2::timestamptz IS NULL OR attempted_at >= $2 - INTERVAL '30 minutes')
       ORDER BY attempted_at DESC`,
      [userId, current.cycle_started_at]
    )).rows;

    return { stage: current.stage, escalation, state: current, attempts };
  });
}

async function markPasswordAccepted(pool, { userId, role }) {
  if (!isEligibleRole(role)) return;
  await pool.query(
    `UPDATE login_security_state
     SET stage = CASE
           WHEN stage = 'challenge_initial' THEN 'cycle_active'
           WHEN stage = 'challenge_escalated' THEN 'post_7d'
           ELSE stage
         END,
         challenge_id = NULL, challenge_started_at = NULL, challenge_attempt_claimed_at = NULL, cooldown_until = NULL,
         last_success_at = NOW(),
         post_lock_failures = CASE WHEN stage = 'after_30m' THEN post_lock_failures ELSE 0 END,
         post_7d_failures = CASE WHEN stage = 'challenge_escalated' THEN 0 ELSE post_7d_failures END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId]
  );
}

async function issueSupportToken(pool, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query(
    `UPDATE login_security_state
     SET support_token_hash = $2, updated_at = NOW()
     WHERE user_id = $1`,
    [userId, hashSupportToken(token)]
  );
  return token;
}

async function getSupportMessageAvailability(pool, userId, now = Date.now()) {
  const result = await pool.query(
    `SELECT state.stage, state.lock_started_at, state.lock_until, state.permanent_blocked_at,
            state.support_token_hash,
            (SELECT COUNT(*)::int FROM login_security_messages m WHERE m.user_id = state.user_id AND m.message_type = 'seven_day' AND m.cycle_id IS NOT DISTINCT FROM state.cycle_id) AS seven_day_count,
            (SELECT COUNT(*)::int FROM login_security_messages m WHERE m.user_id = state.user_id AND m.message_type = 'permanent' AND m.cycle_id IS NOT DISTINCT FROM state.cycle_id) AS permanent_count,
            (SELECT MIN(created_at) FROM login_security_messages m WHERE m.user_id = state.user_id AND m.message_type = 'seven_day' AND m.cycle_id IS NOT DISTINCT FROM state.cycle_id) AS first_seven_day_message_at,
            (SELECT MIN(created_at) FROM login_security_messages m WHERE m.user_id = state.user_id AND m.message_type = 'permanent' AND m.cycle_id IS NOT DISTINCT FROM state.cycle_id) AS first_permanent_message_at
     FROM login_security_state state WHERE state.user_id = $1`,
    [userId]
  );
  const state = result.rows[0];
  if (!state) return { available: false, nextAllowedAt: null, sent: 0 };
  const isPermanent = state.stage === "permanent";
  const sent = Number(isPermanent ? state.permanent_count : state.seven_day_count);
  const nextAllowedAt = getNextSupportMessageTimestamp({
    stage: state.stage,
    lockStartedAt: state.lock_started_at,
    lockUntil: state.lock_until,
    permanentBlockedAt: state.permanent_blocked_at,
    sent,
    firstSevenDayMessageAt: state.first_seven_day_message_at,
    firstPermanentMessageAt: state.first_permanent_message_at,
    now,
  });
  const firstSevenDayMessageAvailable = state.stage === "locked_7d"
    && sent === 0
    && state.lock_started_at
    && state.lock_until
    && new Date(state.lock_until).getTime() > now;
  return {
    available: firstSevenDayMessageAvailable
      || (nextAllowedAt != null && now >= nextAllowedAt && sent < 2),
    nextAllowedAt: nextAllowedAt == null ? null : new Date(nextAllowedAt).toISOString(),
    sent,
    phase: isPermanent ? "permanent" : "seven_day",
  };
}

async function sendLoginSecurityMessage(pool, { token, body, replyEmail, now = Date.now() }) {
  const normalizedBody = typeof body === "string" ? body.trim() : "";
  const normalizedReplyEmail = typeof replyEmail === "string" ? replyEmail.trim() : "";
  if (typeof token !== "string" || !token || !normalizedBody) {
    return { error: "A support token and message are required.", status: 400 };
  }
  if (normalizedBody.length > 1000) {
    return { error: "Support messages must be 1000 characters or fewer.", status: 400 };
  }
  if (replyEmail != null && typeof replyEmail !== "string") {
    return { error: "Enter a valid communication email address.", status: 400 };
  }
  if (normalizedReplyEmail && (
    normalizedReplyEmail.length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedReplyEmail)
  )) {
    return { error: "Enter a valid communication email address.", status: 400 };
  }

  const tokenHash = hashSupportToken(token);
  return runTransaction(pool, async (client) => {
    const result = await client.query(
      `SELECT user_id FROM login_security_state
       WHERE support_token_hash = $1 FOR UPDATE`,
      [tokenHash]
    );
    const userId = result.rows[0]?.user_id;
    if (!userId) return { error: "Support access is invalid or expired.", status: 403 };
    const stateResult = await client.query(
      "SELECT stage FROM login_security_state WHERE user_id = $1",
      [userId]
    );
    const stage = stateResult.rows[0]?.stage;
    const availability = await getSupportMessageAvailability(client, userId, now);
    if (!availability.available) {
      return {
        error: "Messaging is not available yet or the allowed messages have been used.",
        status: 403,
        ...availability,
      };
    }
    await client.query(
      "INSERT INTO login_security_messages (user_id, message_type, cycle_id, body, reply_email) VALUES ($1, $2, $3, $4, $5)",
      [
        userId,
        stage === "permanent" ? "permanent" : "seven_day",
        (await client.query("SELECT cycle_id FROM login_security_state WHERE user_id = $1", [userId])).rows[0]?.cycle_id || null,
        normalizedBody,
        normalizedReplyEmail || null,
      ]
    );
    return { sent: true };
  });
}

async function getAdminLoginSecurityDetails(pool, userId) {
  const [userResult, stateResult, attemptsResult, messagesResult] = await Promise.all([
    pool.query("SELECT id, username, full_name, email, role FROM users WHERE id = $1", [userId]),
    pool.query("SELECT * FROM login_security_state WHERE user_id = $1", [userId]),
    pool.query(
      `SELECT id, attempted_at, ip_address, ip_geo_location, ip_geo_map_url,
              browser_latitude, browser_longitude, browser_accuracy
       FROM login_security_attempts WHERE user_id = $1 ORDER BY attempted_at DESC`,
      [userId]
    ),
    pool.query(
      "SELECT id, message_type, body, reply_email, created_at FROM login_security_messages WHERE user_id = $1 ORDER BY created_at DESC",
      [userId]
    ),
  ]);
  const state = stateResult.rows[0] || null;
  return {
    user: userResult.rows[0] || null,
    state,
    monitoring: getMonitoringStatus(state),
    attempts: attemptsResult.rows,
    messages: messagesResult.rows,
  };
}

async function unlockLoginSecurity(pool, userId) {
  return runTransaction(pool, async (client) => {
    const state = await getStateForUpdate(client, userId);
    if (state.stage === "locked_30m") {
      await client.query(
        `UPDATE login_security_state SET stage = 'after_30m',
           post_lock_window_started_at = NOW(), post_lock_failures = 0,
           lock_until = NULL, support_token_hash = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
    } else if (["locked_7d", "permanent"].includes(state.stage)) {
      await client.query(
        `UPDATE login_security_state SET stage = 'post_7d',
           post_7d_failures = 0, lock_until = NULL, permanent_blocked_at = NULL,
           support_token_hash = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
    } else {
      await client.query(
        `UPDATE login_security_state SET stage = 'normal',
          challenge_id = NULL, challenge_started_at = NULL, challenge_attempt_claimed_at = NULL, cooldown_until = NULL,
           lock_until = NULL, support_token_hash = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
    }
    await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [userId]);
  });
}

async function resetLoginSecurityCycle(pool, userId) {
  return runTransaction(pool, async (client) => {
    await getStateForUpdate(client, userId);
    await client.query(
      `UPDATE login_security_state
       SET stage = 'normal', cycle_started_at = NULL, cycle_id = NULL, policy_reset_at = NOW(),
           challenge_id = NULL, challenge_started_at = NULL, challenge_attempt_claimed_at = NULL,
           cooldown_until = NULL, lock_started_at = NULL, lock_until = NULL,
           post_lock_window_started_at = NULL, post_lock_failures = 0, post_7d_failures = 0,
           permanent_blocked_at = NULL, support_token_hash = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );
    await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [userId]);
  });
}

module.exports = {
  INITIAL_WINDOW_MS,
  LOCATION_COOLDOWN_MS,
  THIRTY_MINUTE_LOCK_MS,
  SEVEN_DAY_LOCK_MS,
  TWENTY_FOUR_HOURS_MS,
  THIRTY_DAY_WINDOW_MS,
  isEligibleRole,
  isValidBrowserLocation,
  maskUsername,
  maskEmail,
  getLockRemainingMs,
  getMonitoringStatus,
  getNextSupportMessageTimestamp,
  ensureLoginSecuritySchema,
  prepareLoginAttempt,
  recordFailedPassword,
  markPasswordAccepted,
  issueSupportToken,
  getSupportMessageAvailability,
  sendLoginSecurityMessage,
  getAdminLoginSecurityDetails,
  unlockLoginSecurity,
  resetLoginSecurityCycle,
};
