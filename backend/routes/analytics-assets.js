const express = require("express");
const {
  normalizeStoredTrendingSettings,
  normalizeTrendingSettings
} = require("../services/trendingAssets");

const ALLOWED_RANGES = new Set([
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "previous_month",
  "this_quarter",
  "previous_quarter",
  "this_year",
  "previous_year",
  "lifetime",
  "24h",
  "7d",
  "30d",
  "90d",
  "custom"
]);

const SORT_COLUMNS = {
  assetName: "LOWER(COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled'))",
  collection: "LOWER(COALESCE(NULLIF(BTRIM(i.collection), ''), 'Unassigned'))",
  contributor: "LOWER(COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown'))",
  uploadedAt: "i.created_at",
  status: "LOWER(COALESCE(NULLIF(BTRIM(i.status), ''), 'unknown'))",
  likes: "COALESCE(i.likes, 0)",
  favorites: "0",
  shares: "0",
  downloads: "COALESCE(i.downloads, 0)",
  views: "COALESCE(i.views, 0)"
};
const ALLOWED_DIRECTIONS = new Set(["ascending", "descending"]);

const isValidDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const createAnalyticsAssetsRouter = ({
  pool,
  verifyAdmin,
  getAnalyticsDateClause,
  runTrendingAssetsNow
}) => {
  const router = express.Router();

  router.get("/trending-settings", verifyAdmin, async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT download_window, minimum_downloads, expiry_days, auto_enabled, last_auto_run_at, updated_at
         FROM trending_asset_settings
         WHERE id = 1`
      );
      return res.json({ settings: normalizeStoredTrendingSettings(result.rows[0]) });
    } catch (error) {
      console.error("Failed to load trending asset settings", error.message || error);
      return res.status(500).json({ error: "Failed to load trending asset settings" });
    }
  });

  router.put("/trending-settings", verifyAdmin, async (req, res) => {
    let settings;
    try {
      settings = normalizeTrendingSettings(req.body);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    try {
      const result = await pool.query(
        `UPDATE trending_asset_settings
         SET download_window = $1,
             minimum_downloads = $2,
             expiry_days = $3,
             auto_enabled = TRUE,
             updated_at = NOW()
         WHERE id = 1
         RETURNING download_window, minimum_downloads, expiry_days, auto_enabled, last_auto_run_at, updated_at`,
        [settings.downloadWindow, settings.minimumDownloads, settings.expiryDays]
      );
      if (!result.rows.length) throw new Error("Trending asset settings row is missing.");
      let evaluation;
      try {
        evaluation = await runTrendingAssetsNow();
        if (evaluation?.skipped || !Number.isInteger(evaluation?.updatedCount) || evaluation.updatedCount < 0) {
          throw new Error("Immediate trending evaluation did not complete.");
        }
      } catch (error) {
        console.error("Trending settings were saved, but the immediate evaluation failed.", error.message || error);
        return res.status(503).json({
          error: "Settings were saved, but the immediate trending update failed. Please retry Save."
        });
      }
      return res.json({
        settings: normalizeStoredTrendingSettings(result.rows[0]),
        evaluation: { updatedCount: evaluation.updatedCount }
      });
    } catch (error) {
      console.error("Failed to save trending asset settings", error.message || error);
      return res.status(500).json({ error: "Failed to save trending asset settings" });
    }
  });

  router.delete("/trending-settings", verifyAdmin, async (_req, res) => {
    let client;
    let transactionStarted = false;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;
      const settingsResult = await client.query(
        `UPDATE trending_asset_settings
         SET auto_enabled = FALSE, updated_at = NOW()
         WHERE id = 1
         RETURNING download_window, minimum_downloads, expiry_days, auto_enabled, last_auto_run_at, updated_at`
      );
      if (!settingsResult.rows.length) throw new Error("Trending asset settings row is missing.");

      await client.query(
        `UPDATE images i
         SET auto_trending_expires_at = NULL,
             auto_trending_downloads = NULL,
             is_trending = COALESCE(i.manual_trending_expires_at > NOW(), FALSE),
             trending_updated_at = CASE
               WHEN i.is_trending IS DISTINCT FROM COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
               THEN NOW()
               ELSE i.trending_updated_at
             END
         WHERE i.auto_trending_expires_at IS NOT NULL
            OR i.auto_trending_downloads IS NOT NULL
            OR i.is_trending IS DISTINCT FROM COALESCE(i.manual_trending_expires_at > NOW(), FALSE)`
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({
        settings: normalizeStoredTrendingSettings(settingsResult.rows[0])
      });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      console.error("Failed to clear trending settings.", error.message || error);
      return res.status(500).json({ error: "Could not clear trending settings. Please try again." });
    } finally {
      client?.release();
    }
  });

  router.get("/", verifyAdmin, async (req, res) => {
    try {
      const range = String(req.query.range || "30d").trim();
      const fromDate = String(req.query.from || "").trim();
      const toDate = String(req.query.to || "").trim();
      const search = String(req.query.search || "").trim().slice(0, 100);
      const page = Number(req.query.page || 1);
      const sort = String(req.query.sort || "uploadedAt").trim();
      const direction = String(req.query.direction || "descending").trim().toLowerCase();
      const scope = String(req.query.scope || "all").trim().toLowerCase();
      const feature = String(req.query.feature || "all").trim().toLowerCase();
      const isTrendingScope = scope === "trending";
      const isLiveAssetsScope = scope === "live";
      const isMostViewedScope = scope === "most-viewed";
      const isMostLikedScope = scope === "most-liked";
      const isLeastLikedScope = scope === "least-liked";
      const isMostFavoritedScope = scope === "most-favorited";
      const isMostSharedScope = scope === "most-shared";
      const isLikeRankingScope = isMostLikedScope || isLeastLikedScope;
      const isFavoriteRankingScope = isMostFavoritedScope;
      const pageSize = 20;

      if (
        !ALLOWED_RANGES.has(range) ||
        !Number.isInteger(page) ||
        page < 1 ||
        !Object.hasOwn(SORT_COLUMNS, sort) ||
        !ALLOWED_DIRECTIONS.has(direction) ||
        !["all", "published", "pending", "rejected", "trending", "live", "most-viewed", "most-liked", "least-liked", "most-favorited", "most-shared"].includes(scope) ||
        !["all", "featured"].includes(feature)
      ) {
        return res.status(400).json({ error: "Invalid asset inventory date range, scope, page, or sort order" });
      }
      if (range === "custom" && !isTrendingScope && (
        !isValidDate(fromDate) ||
        !isValidDate(toDate) ||
        fromDate > toDate
      )) {
        return res.status(400).json({ error: "A valid custom asset date range is required" });
      }

      const values = [];
      const conditions = [];
      if (range === "custom" && !isTrendingScope) {
        if (!isMostViewedScope && !isLikeRankingScope && !isFavoriteRankingScope && !isMostSharedScope) values.push(fromDate, toDate);
        if (!isLiveAssetsScope && !isMostViewedScope && !isLikeRankingScope && !isFavoriteRankingScope && !isMostSharedScope) {
          conditions.push("i.created_at >= $1::date");
          conditions.push("i.created_at < ($2::date + INTERVAL '1 day')");
        }
      } else if (range !== "custom" && !isTrendingScope && !isLiveAssetsScope && !isMostViewedScope && !isLikeRankingScope && !isFavoriteRankingScope && !isMostSharedScope) {
        const dateClause = getAnalyticsDateClause(
          "i.created_at",
          range
        );
        if (dateClause) conditions.push(dateClause);
      }
      if (isTrendingScope) {
        conditions.push("LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live')");
        conditions.push(`(
          COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
          OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
        )`);
      } else if (isLiveAssetsScope || isMostViewedScope || isLikeRankingScope || isFavoriteRankingScope || isMostSharedScope) {
        conditions.push("LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live')");
      } else if (scope === "published") {
        conditions.push("LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live')");
      } else if (scope === "pending") {
        conditions.push("LOWER(COALESCE(i.status, '')) = 'pending'");
      } else if (scope === "rejected") {
        conditions.push("LOWER(COALESCE(i.status, '')) = 'rejected'");
      }
      if (feature === "featured") conditions.push("COALESCE(i.is_featured, FALSE) = TRUE");
      if (search) {
        values.push(`%${search}%`);
        const searchParameter = `$${values.length}`;
        conditions.push(`(
          i.id::text ILIKE ${searchParameter} OR
          COALESCE(i.title, '') ILIKE ${searchParameter} OR
          COALESCE(i.filename, '') ILIKE ${searchParameter} OR
          COALESCE(i.collection, '') ILIKE ${searchParameter} OR
          COALESCE(u.full_name, '') ILIKE ${searchParameter} OR
          COALESCE(u.username, '') ILIKE ${searchParameter} OR
          COALESCE(i.status, '') ILIKE ${searchParameter}
        )`);
      }

      const orderDirection = direction === "ascending" ? "ASC" : "DESC";
      const viewCountValues = [];
      let mostViewedViewsSql = "COALESCE(i.views, 0)";
      if (isMostViewedScope && range !== "lifetime") {
        const viewDateConditions = [];
        if (range === "custom") {
          viewCountValues.push(fromDate, toDate);
          viewDateConditions.push(`view_event.created_at >= $${values.length + 1}::date`);
          viewDateConditions.push(`view_event.created_at < ($${values.length + 2}::date + INTERVAL '1 day')`);
        } else {
          const dateClause = getAnalyticsDateClause("view_event.created_at", range);
          if (dateClause) viewDateConditions.push(dateClause);
        }
        mostViewedViewsSql = `(SELECT COUNT(*)::int
          FROM activity_events view_event
          WHERE view_event.event_type = 'ASSET_VIEWED'
            AND view_event.asset_id = i.id
            ${viewDateConditions.map((condition) => `AND ${condition}`).join("\n            ")})`;
      }
      const likeCountValues = [];
      let mostLikedLikesSql = "COALESCE(i.likes, 0)";
      if (isLikeRankingScope) {
        const likeDateConditions = [];
        if (range === "custom") {
          likeCountValues.push(fromDate, toDate);
          likeDateConditions.push(`like_event.created_at >= $${values.length + likeCountValues.length - 1}::date`);
          likeDateConditions.push(`like_event.created_at < ($${values.length + likeCountValues.length}::date + INTERVAL '1 day')`);
        } else {
          const dateClause = getAnalyticsDateClause("like_event.created_at", range);
          if (dateClause) likeDateConditions.push(dateClause);
        }
        mostLikedLikesSql = `(SELECT COUNT(*)::int
          FROM activity_events like_event
          WHERE like_event.event_type = 'ASSET_LIKED'
            AND like_event.asset_id = i.id
            ${likeDateConditions.map((condition) => `AND ${condition}`).join("\n            ")})`;
      }
      const favoriteCountValues = [];
      let mostFavoritedFavoritesSql = "COALESCE(i.likes, 0)";
      if (isFavoriteRankingScope) {
        const favoriteDateConditions = [];
        if (range === "custom") {
          favoriteCountValues.push(fromDate, toDate);
          favoriteDateConditions.push(`favorite_event.created_at >= $${values.length + favoriteCountValues.length - 1}::date`);
          favoriteDateConditions.push(`favorite_event.created_at < ($${values.length + favoriteCountValues.length}::date + INTERVAL '1 day')`);
        } else {
          const dateClause = getAnalyticsDateClause("favorite_event.created_at", range);
          if (dateClause) favoriteDateConditions.push(dateClause);
        }
        mostFavoritedFavoritesSql = `(SELECT COUNT(*)::int
          FROM activity_events favorite_event
          WHERE favorite_event.event_type = 'ASSET_FAVORITED'
            AND favorite_event.asset_id = i.id
            ${favoriteDateConditions.map((condition) => `AND ${condition}`).join("\n            ")})`;
      }
      const shareCountValues = [];
      let mostSharedSharesSql = "0";
      if (isMostSharedScope) {
        const shareDateConditions = [];
        if (range === "custom") {
          shareCountValues.push(fromDate, toDate);
          shareDateConditions.push(`share_event.created_at >= $${values.length + shareCountValues.length - 1}::date`);
          shareDateConditions.push(`share_event.created_at < ($${values.length + shareCountValues.length}::date + INTERVAL '1 day')`);
        } else {
          const dateClause = getAnalyticsDateClause("share_event.created_at", range);
          if (dateClause) shareDateConditions.push(dateClause);
        }
        mostSharedSharesSql = `(SELECT COUNT(*)::int
          FROM activity_events share_event
          WHERE share_event.event_type = 'ASSET_SHARED'
            AND share_event.asset_id = i.id
            ${shareDateConditions.map((condition) => `AND ${condition}`).join("\n            ")})`;
      }
      const viewsSelect = isMostViewedScope ? mostViewedViewsSql : "COALESCE(i.views, 0)";
      const likesSelect = isLikeRankingScope ? mostLikedLikesSql : "COALESCE(i.likes, 0)";
      const favoritesSelect = isFavoriteRankingScope ? mostFavoritedFavoritesSql : "0";
      const sharesSelect = isMostSharedScope ? mostSharedSharesSql : "0";
      let assetQueryValues = [...values, ...viewCountValues, ...likeCountValues, ...favoriteCountValues, ...shareCountValues];
      if ((isLikeRankingScope || isFavoriteRankingScope || isMostSharedScope) && range === "custom") {
        assetQueryValues = [...assetQueryValues, fromDate, toDate];
      }
      const inventoryConditions = isLeastLikedScope
        ? [...conditions, `${mostLikedLikesSql} > 0`]
        : isFavoriteRankingScope
          ? [...conditions, `${mostFavoritedFavoritesSql} > 0`]
          : isMostSharedScope
            ? [...conditions, `${mostSharedSharesSql} > 0`]
          : conditions;
      const where = inventoryConditions.length ? `WHERE ${inventoryConditions.join(" AND ")}` : "";
      const countQueryValues = isLeastLikedScope
        ? [...values, ...likeCountValues]
        : isFavoriteRankingScope
          ? [...values, ...favoriteCountValues]
          : isMostSharedScope
            ? [...values, ...shareCountValues]
          : values;
      const rankingDateValueCount = viewCountValues.length + likeCountValues.length + favoriteCountValues.length + shareCountValues.length;
      const rangeDownloadStartParameter = isLikeRankingScope || isFavoriteRankingScope || isMostSharedScope ? values.length + rankingDateValueCount + 1 : 1;
      const rangeDownloadEndParameter = rangeDownloadStartParameter + 1;
      const rangeDownloadDateClause = range === "custom"
        ? `range_download.downloaded_at >= $${rangeDownloadStartParameter}::date AND range_download.downloaded_at < ($${rangeDownloadEndParameter}::date + INTERVAL '1 day')`
        : (getAnalyticsDateClause("d.downloaded_at", range) || "TRUE").replace(/\bd\./g, "range_download.");
      const rangeDownloadsSql = `(SELECT COUNT(*)::int
        FROM downloads range_download
        WHERE range_download.image_id = i.id
          AND ${rangeDownloadDateClause})`;
      const downloadsSelect = isLiveAssetsScope || isLikeRankingScope || isFavoriteRankingScope || isMostSharedScope ? rangeDownloadsSql : "COALESCE(i.downloads, 0)";
      const orderBy = (isLiveAssetsScope || isLikeRankingScope || isFavoriteRankingScope || isMostSharedScope) && sort === "downloads"
        ? rangeDownloadsSql
        : isMostViewedScope && sort === "views"
          ? mostViewedViewsSql
          : isLikeRankingScope && sort === "likes"
            ? mostLikedLikesSql
          : isFavoriteRankingScope && sort === "favorites"
            ? mostFavoritedFavoritesSql
          : isMostSharedScope && sort === "shares"
            ? mostSharedSharesSql
        : SORT_COLUMNS[sort];
      const orderByClause = isTrendingScope && sort === "downloads" && direction === "descending"
        ? `${SORT_COLUMNS.downloads} DESC NULLS LAST, i.id DESC`
        : `${orderBy} ${orderDirection} NULLS LAST, i.created_at DESC NULLS LAST, i.id DESC`;
      const [countResult, assetsResult] = await Promise.all([
        pool.query(`
          SELECT COUNT(*)::int AS total
          FROM images i
          LEFT JOIN users u ON u.id = i.uploaded_by
          ${where}
        `, countQueryValues),
        pool.query(`
          SELECT
            i.id,
            COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS "assetName",
            COALESCE(NULLIF(BTRIM(i.collection), ''), 'Unassigned') AS collection,
            COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS contributor,
            i.created_at AS "uploadedAt",
            COALESCE(NULLIF(BTRIM(i.status), ''), 'unknown') AS status,
            COALESCE(i.is_featured, FALSE) AS "isFeatured",
            (
              COALESCE(i.manual_trending_expires_at > NOW(), FALSE)
              OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
            ) AS "isTrending",
            COALESCE(i.manual_trending_expires_at > NOW(), FALSE) AS "isManualTrending",
            COALESCE(i.auto_trending_expires_at > NOW(), FALSE) AS "isAutoTrending",
            i.manual_trending_expires_at AS "manualTrendingExpiresAt",
            i.auto_trending_expires_at AS "autoTrendingExpiresAt",
            ${likesSelect} AS likes,
            ${favoritesSelect} AS favorites,
            ${sharesSelect} AS shares,
            ${downloadsSelect} AS downloads,
            ${viewsSelect} AS views,
            i.thumbnail_generated_at,
            i.trending_updated_at AS "trendingUpdatedAt",
            COALESCE(i.featured_at, CASE
              WHEN COALESCE(i.is_featured, FALSE) THEN i.updated_at
              ELSE NULL
            END) AS "featuredAt",
            (
              i.featured_at IS NULL AND
              COALESCE(i.is_featured, FALSE) AND
              i.updated_at IS NOT NULL
            ) AS "featuredAtIsLastUpdated"
          FROM images i
          LEFT JOIN users u ON u.id = i.uploaded_by
          ${where}
          ORDER BY ${orderByClause}
          LIMIT $${assetQueryValues.length + 1} OFFSET $${assetQueryValues.length + 2}
        `, [...assetQueryValues, pageSize, (page - 1) * pageSize])
      ]);
      const total = Number(countResult.rows[0]?.total || 0);

      return res.json({
        assets: assetsResult.rows,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize))
      });
    } catch (error) {
      console.error("Failed to load asset inventory details", error.message || error);
      return res.status(500).json({ error: "Failed to load asset inventory details" });
    }
  });

  router.patch("/:assetId/featured", verifyAdmin, async (req, res) => {
    const assetId = Number(req.params.assetId);
    const { featured } = req.body || {};
    if (!Number.isSafeInteger(assetId) || assetId < 1 || typeof featured !== "boolean") {
      return res.status(400).json({ error: "A valid asset ID and featured boolean are required" });
    }

    try {
      const result = await pool.query(
        `UPDATE images
         SET is_featured = $1,
             featured_at = CASE
               WHEN $1 THEN COALESCE(featured_at, NOW())
               ELSE NULL
             END
         WHERE id = $2
         RETURNING id, is_featured AS "isFeatured", featured_at AS "featuredAt"`,
        [featured, assetId]
      );
      if (!result.rows.length) return res.status(404).json({ error: "Asset not found" });
      return res.json({ asset: result.rows[0] });
    } catch (error) {
      console.error("Failed to update featured asset status", error.message || error);
      return res.status(500).json({ error: "Failed to update featured asset status" });
    }
  });

  router.patch("/:assetId/trending", verifyAdmin, async (req, res) => {
    const assetId = Number(req.params.assetId);
    const { trending } = req.body || {};
    if (!Number.isSafeInteger(assetId) || assetId < 1 || typeof trending !== "boolean") {
      return res.status(400).json({ error: "A valid asset ID and trending boolean are required" });
    }

    try {
      const result = await pool.query(
        `WITH settings AS (
           SELECT expiry_days
           FROM trending_asset_settings
           WHERE id = 1
         )
         UPDATE images i
         SET manual_trending_expires_at = CASE
               WHEN $1 THEN NOW() + (settings.expiry_days * INTERVAL '1 day')
               ELSE NULL
             END,
             is_trending = (
               $1 OR COALESCE(i.auto_trending_expires_at > NOW(), FALSE)
             ),
             trending_updated_at = NOW()
         FROM settings
         WHERE i.id = $2
         RETURNING
           i.id,
           i.is_trending AS "isTrending",
           COALESCE(i.manual_trending_expires_at > NOW(), FALSE) AS "isManualTrending",
           COALESCE(i.auto_trending_expires_at > NOW(), FALSE) AS "isAutoTrending",
           i.manual_trending_expires_at AS "manualTrendingExpiresAt",
           i.auto_trending_expires_at AS "autoTrendingExpiresAt",
           i.trending_updated_at AS "trendingUpdatedAt"`,
        [trending, assetId]
      );
      if (!result.rows.length) return res.status(404).json({ error: "Asset not found" });
      return res.json({ asset: result.rows[0] });
    } catch (error) {
      console.error("Failed to update trending asset status", error.message || error);
      return res.status(500).json({ error: "Failed to update trending asset status" });
    }
  });

  router.patch("/:assetId/upcoming", verifyAdmin, async (req, res) => {
    const assetId = Number(req.params.assetId);
    const { upcoming, startsAt } = req.body || {};
    if (!Number.isSafeInteger(assetId) || assetId < 1 || typeof upcoming !== "boolean") {
      return res.status(400).json({ error: "A valid asset ID and upcoming boolean are required" });
    }

    let normalizedStartsAt = null;
    if (upcoming) {
      const parsedStartsAt = new Date(startsAt);
      if (
        typeof startsAt !== "string" ||
        !startsAt.trim() ||
        Number.isNaN(parsedStartsAt.getTime())
      ) {
        return res.status(400).json({ error: "A valid upcoming start date and time is required" });
      }
      if (parsedStartsAt.getTime() <= Date.now()) {
        return res.status(400).json({ error: "The upcoming start date and time must be in the future" });
      }
      normalizedStartsAt = parsedStartsAt.toISOString();
    }

    try {
      await pool.query(
        `ALTER TABLE images
         ADD COLUMN IF NOT EXISTS is_upcoming BOOLEAN NOT NULL DEFAULT FALSE,
         ADD COLUMN IF NOT EXISTS upcoming_starts_at TIMESTAMPTZ`
      );
      const result = await pool.query(
        `UPDATE images
         SET is_upcoming = $1,
             upcoming_starts_at = CASE WHEN $1 THEN $3::timestamptz ELSE NULL END
         WHERE id = $2
         RETURNING id, is_upcoming AS "isUpcoming", upcoming_starts_at AS "upcomingStartsAt"`,
        [upcoming, assetId, normalizedStartsAt]
      );
      if (!result.rows.length) return res.status(404).json({ error: "Asset not found" });
      return res.json({ asset: result.rows[0] });
    } catch (error) {
      console.error("Failed to update upcoming asset status", error.message || error);
      return res.status(500).json({ error: "Failed to update upcoming asset status" });
    }
  });

  return router;
};

module.exports = { createAnalyticsAssetsRouter };
