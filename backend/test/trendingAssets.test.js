const test = require("node:test");
const assert = require("node:assert/strict");
const {
  TRENDING_TIME_ZONE,
  createTrendingAssetsScheduler,
  getIndiaDateKey,
  isAfterTrendingRunTime,
  normalizeTrendingSettings
} = require("../services/trendingAssets");

function createSchedulerPool({ lastAutoRunAt = null, autoEnabled = true } = {}) {
  const queries = [];
  const client = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("pg_try_advisory_lock") || sql.includes("pg_advisory_lock")) {
        return { rows: [{ locked: true }] };
      }
      if (sql.includes("FROM trending_asset_settings")) {
        return {
          rows: [{
            download_window: "7d",
            minimum_downloads: 2,
            expiry_days: 10,
            auto_enabled: autoEnabled,
            last_auto_run_at: lastAutoRunAt
          }]
        };
      }
      if (sql.includes("WITH eligible AS")) return { rowCount: 2, rows: [{ id: 1 }, { id: 2 }] };
      return { rows: [] };
    },
    release() {
      client.released = true;
    },
    released: false
  };
  return {
    client,
    queries,
    pool: {
      async connect() {
        return client;
      }
    }
  };
}

test("validates the supported trending settings", () => {
  assert.deepEqual(normalizeTrendingSettings({
    downloadWindow: "365d",
    minimumDownloads: 100,
    expiryDays: 30
  }), {
    downloadWindow: "365d",
    minimumDownloads: 100,
    expiryDays: 30
  });
  assert.throws(() => normalizeTrendingSettings({
    downloadWindow: "5d",
    minimumDownloads: 1,
    expiryDays: 30
  }), /supported trending download window/);
  assert.throws(() => normalizeTrendingSettings({
    downloadWindow: "30d",
    minimumDownloads: 0,
    expiryDays: 30
  }), /Minimum downloads/);
  assert.throws(() => normalizeTrendingSettings({
    downloadWindow: "30d",
    minimumDownloads: 1,
    expiryDays: 0
  }), /Expiry days/);
});

test("runs the daily trending evaluation once the 5 PM India time is reached", async () => {
  const { pool, queries, client } = createSchedulerPool();
  const scheduler = createTrendingAssetsScheduler({
    pool,
    clock: () => new Date("2026-12-19T12:00:00.000Z"),
    logger: { info() {}, error() {} }
  });

  const result = await scheduler.runIfDue();

  assert.deepEqual(result, { updatedCount: 2 });
  const candidateQuery = queries.find(({ sql }) => sql.includes("WITH eligible AS"));
  assert.deepEqual(candidateQuery.values, ["7 days", 2, 10]);
  assert.match(candidateQuery.sql, /d\.downloaded_at >= NOW\(\) - \$1::interval/);
  assert.match(candidateQuery.sql, /HAVING COUNT\(\*\) >= \$2/);
  assert.match(candidateQuery.sql, /auto_trending_downloads = eligible\.download_count/);
  assert.ok(queries.some(({ sql }) => sql.includes("last_auto_run_at = NOW()")));
  assert.ok(queries.some(({ sql }) => sql === "COMMIT"));
  assert.ok(queries.some(({ sql }) => sql.includes("pg_advisory_unlock")));
  assert.equal(client.released, true);
});

test("does not run before 5 PM or more than once on the same India date", async () => {
  const early = createSchedulerPool();
  const earlyScheduler = createTrendingAssetsScheduler({
    pool: early.pool,
    clock: () => new Date("2026-12-19T11:29:00.000Z"),
    logger: { info() {}, error() {} }
  });
  assert.deepEqual(await earlyScheduler.runIfDue(), { skipped: "not due" });
  assert.equal(early.queries.some(({ sql }) => sql.includes("WITH eligible AS")), false);

  const alreadyRan = createSchedulerPool({ lastAutoRunAt: "2026-12-19T11:30:00.000Z" });
  const alreadyRanScheduler = createTrendingAssetsScheduler({
    pool: alreadyRan.pool,
    clock: () => new Date("2026-12-19T12:00:00.000Z"),
    logger: { info() {}, error() {} }
  });
  assert.deepEqual(await alreadyRanScheduler.runIfDue(), { skipped: "not due" });
  assert.equal(alreadyRan.queries.some(({ sql }) => sql.includes("WITH eligible AS")), false);
});

test("runs immediately when requested and leaves a later 5 PM check due", async () => {
  const { pool, queries } = createSchedulerPool({
    lastAutoRunAt: "2026-12-18T12:00:00.000Z"
  });
  let now = new Date("2026-12-19T11:29:00.000Z");
  const scheduler = createTrendingAssetsScheduler({
    pool,
    clock: () => now,
    logger: { info() {}, error() {} }
  });

  assert.deepEqual(await scheduler.runNow(), { updatedCount: 2 });
  assert.equal(queries.filter(({ sql }) => sql.includes("WITH eligible AS")).length, 1);
  assert.equal(queries.some(({ sql }) => sql.includes("last_auto_run_at = NOW()")), false);

  now = new Date("2026-12-19T11:30:00.000Z");
  assert.deepEqual(await scheduler.runIfDue(), { updatedCount: 2 });
  assert.equal(queries.filter(({ sql }) => sql.includes("WITH eligible AS")).length, 2);
});

test("immediate updates after 5 PM count as today's scheduled evaluation", async () => {
  const { pool, queries } = createSchedulerPool({
    lastAutoRunAt: "2026-12-19T17:28:24.342Z"
  });
  const scheduler = createTrendingAssetsScheduler({
    pool,
    clock: () => new Date("2026-12-19T17:31:32.745Z"),
    logger: { info() {}, error() {} }
  });

  assert.deepEqual(await scheduler.runNow(), { updatedCount: 2 });
  assert.equal(queries.filter(({ sql }) => sql.includes("WITH eligible AS")).length, 1);
  assert.ok(queries.some(({ sql }) => sql.includes("last_auto_run_at = NOW()")));
});

test("skips automatic evaluation while settings are cleared", async () => {
  const { pool, queries } = createSchedulerPool({ autoEnabled: false });
  const scheduler = createTrendingAssetsScheduler({
    pool,
    clock: () => new Date("2026-12-19T17:31:32.745Z"),
    logger: { info() {}, error() {} }
  });

  assert.deepEqual(await scheduler.runIfDue(), {
    skipped: "automatic trending is paused",
    updatedCount: 0
  });
  assert.equal(queries.some(({ sql }) => sql.includes("WITH eligible AS")), false);
  assert.equal(queries.some(({ sql }) => sql.includes("last_auto_run_at = NOW()")), false);
});

test("uses India-local dates and scheduling timezone", () => {
  assert.equal(getIndiaDateKey(new Date("2026-12-19T18:45:00.000Z")), "2026-12-20");
  assert.equal(isAfterTrendingRunTime(new Date("2026-12-19T11:29:00.000Z")), false);
  assert.equal(isAfterTrendingRunTime(new Date("2026-12-19T11:30:00.000Z")), true);
  assert.equal(TRENDING_TIME_ZONE, "Asia/Kolkata");
});
