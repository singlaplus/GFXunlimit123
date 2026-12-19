const cron = require("node-cron");

const TRENDING_WINDOWS = Object.freeze({
  "24h": "24 hours",
  "7d": "7 days",
  "30d": "30 days",
  "60d": "60 days",
  "90d": "90 days",
  "365d": "365 days"
});
const TRENDING_TIME_ZONE = "Asia/Kolkata";
const TRENDING_ADVISORY_LOCK_ID = 76121917;
const DEFAULT_TRENDING_SETTINGS = Object.freeze({
  downloadWindow: "30d",
  minimumDownloads: 1,
  expiryDays: 30
});

function normalizeTrendingSettings(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new TypeError("Trending settings must be an object.");
  }
  const { downloadWindow, minimumDownloads, expiryDays } = settings;
  if (!Object.hasOwn(TRENDING_WINDOWS, downloadWindow)) {
    throw new TypeError("Choose a supported trending download window.");
  }
  if (!Number.isInteger(minimumDownloads) || minimumDownloads < 1 || minimumDownloads > 1000000) {
    throw new TypeError("Minimum downloads must be a whole number between 1 and 1,000,000.");
  }
  if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 3650) {
    throw new TypeError("Expiry days must be a whole number between 1 and 3,650.");
  }
  return { downloadWindow, minimumDownloads, expiryDays };
}

function normalizeStoredTrendingSettings(row) {
  if (!row) throw new Error("Trending asset settings have not been initialized.");
  return {
    ...normalizeTrendingSettings({
      downloadWindow: row.download_window,
      minimumDownloads: Number(row.minimum_downloads),
      expiryDays: Number(row.expiry_days)
    }),
    autoEnabled: row.auto_enabled !== false,
    lastAutoRunAt: row.last_auto_run_at || null,
    updatedAt: row.updated_at || null
  };
}

function getIndiaDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TRENDING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isAfterTrendingRunTime(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TRENDING_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return Number(values.hour) > 17 || (Number(values.hour) === 17 && Number(values.minute) >= 0);
}

function createTrendingAssetsScheduler({
  pool,
  cronScheduler = cron,
  clock = () => new Date(),
  logger = console
}) {
  let scheduledTask = null;
  let runningPromise = null;

  const executeRun = (force) => {
    if (runningPromise) return runningPromise;
    runningPromise = runOnce(force).finally(() => {
      runningPromise = null;
    });
    return runningPromise;
  };

  const runIfDue = () => executeRun(false);

  const runNow = async () => {
    if (runningPromise) {
      const currentResult = await runningPromise;
      if (!currentResult?.skipped) return currentResult;
    }
    return executeRun(true);
  };

  const runOnce = async (force) => {
    const client = await pool.connect();
    let lockAcquired = false;
    let transactionStarted = false;
    try {
      if (force) {
        await client.query("SELECT pg_advisory_lock($1)", [TRENDING_ADVISORY_LOCK_ID]);
      } else {
        const lockResult = await client.query(
          "SELECT pg_try_advisory_lock($1) AS locked",
          [TRENDING_ADVISORY_LOCK_ID]
        );
        if (!lockResult.rows[0]?.locked) {
          return { skipped: "another instance is running" };
        }
      }
      lockAcquired = true;

      await client.query("BEGIN");
      transactionStarted = true;
      const settingsResult = await client.query(
        `SELECT download_window, minimum_downloads, expiry_days, auto_enabled, last_auto_run_at
         FROM trending_asset_settings
         WHERE id = 1
         FOR UPDATE`
      );
      const settingsRow = settingsResult.rows[0];
      const settings = normalizeStoredTrendingSettings(settingsRow);
      if (!settings.autoEnabled) {
        await client.query("COMMIT");
        transactionStarted = false;
        return { skipped: "automatic trending is paused", updatedCount: 0 };
      }
      const now = clock();
      const todayInIndia = getIndiaDateKey(now);
      const lastRunDateInIndia = settings.lastAutoRunAt
        ? getIndiaDateKey(new Date(settings.lastAutoRunAt))
        : null;

      if (!force && (!isAfterTrendingRunTime(now) || lastRunDateInIndia === todayInIndia)) {
        await client.query("COMMIT");
        transactionStarted = false;
        return { skipped: "not due" };
      }

      const updatedAssets = await client.query(
        `        WITH eligible AS (
          SELECT i.id, COUNT(*)::integer AS download_count
           FROM images i
           JOIN downloads d ON d.image_id = i.id
           WHERE LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live')
             AND d.downloaded_at >= NOW() - $1::interval
           GROUP BY i.id
           HAVING COUNT(*) >= $2
         )
         UPDATE images i
         SET auto_trending_expires_at = NOW() + ($3::integer * INTERVAL '1 day'),
            auto_trending_downloads = eligible.download_count,
             is_trending = TRUE,
             trending_updated_at = CASE
               WHEN COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
                 OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
               THEN i.trending_updated_at
               ELSE NOW()
             END
         FROM eligible
         WHERE i.id = eligible.id
         RETURNING i.id`,
        [
          TRENDING_WINDOWS[settings.downloadWindow],
          settings.minimumDownloads,
          settings.expiryDays
        ]
      );

      await client.query(
        `UPDATE images i
         SET manual_trending_expires_at = CASE
               WHEN i.manual_trending_expires_at <= NOW() THEN NULL
               ELSE i.manual_trending_expires_at
             END,
             auto_trending_expires_at = CASE
               WHEN i.auto_trending_expires_at <= NOW() THEN NULL
               ELSE i.auto_trending_expires_at
             END,
             auto_trending_downloads = CASE
               WHEN i.auto_trending_expires_at <= NOW() THEN NULL
               ELSE i.auto_trending_downloads
             END,
             is_trending = (
               COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
               OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
             ),
             trending_updated_at = CASE
               WHEN i.is_trending IS DISTINCT FROM (
                 COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
                 OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
               )
               THEN NOW()
               ELSE i.trending_updated_at
             END
         WHERE (i.manual_trending_expires_at IS NOT NULL AND i.manual_trending_expires_at <= NOW())
            OR (i.auto_trending_expires_at IS NOT NULL AND i.auto_trending_expires_at <= NOW())`
      );
      if (!force || isAfterTrendingRunTime(now)) {
        await client.query(
          `UPDATE trending_asset_settings
           SET last_auto_run_at = NOW(), updated_at = NOW()
           WHERE id = 1`
        );
      }
      await client.query("COMMIT");
      transactionStarted = false;

      const updatedCount = updatedAssets.rowCount ?? updatedAssets.rows.length;
      logger.info(`Automatic trending evaluation finished: ${updatedCount} qualifying assets refreshed.`);
      return { updatedCount };
    } catch (error) {
      if (transactionStarted) {
        await client.query("ROLLBACK");
        transactionStarted = false;
      }
      throw error;
    } finally {
      if (lockAcquired) {
        try {
          await client.query("SELECT pg_advisory_unlock($1)", [TRENDING_ADVISORY_LOCK_ID]);
        } catch (error) {
          logger.error("Could not release the automatic trending advisory lock.", error);
        }
      }
      client.release();
    }
  };

  const start = () => {
    if (scheduledTask) return;
    scheduledTask = cronScheduler.schedule("0 17 * * *", () => {
      runIfDue().catch((error) => logger.error("Automatic trending evaluation failed.", error));
    }, { timezone: TRENDING_TIME_ZONE });
    runIfDue().catch((error) => logger.error("Automatic trending catch-up check failed.", error));
  };

  const stop = () => {
    scheduledTask?.stop();
    scheduledTask = null;
  };

  return { start, stop, runIfDue, runNow };
}

module.exports = {
  DEFAULT_TRENDING_SETTINGS,
  TRENDING_TIME_ZONE,
  TRENDING_WINDOWS,
  createTrendingAssetsScheduler,
  getIndiaDateKey,
  isAfterTrendingRunTime,
  normalizeStoredTrendingSettings,
  normalizeTrendingSettings
};
