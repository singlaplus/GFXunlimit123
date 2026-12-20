const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { createAnalyticsAssetsRouter } = require("../routes/analytics-assets");

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test("lists searched assets for a validated custom range and paginates results", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: "21" }] };
      return {
        rows: [{
          id: 21,
          assetName: "Mountain Light",
          collection: "Photos",
          contributor: "A. Creator",
          uploadedAt: "2026-12-07T08:30:00.000Z",
          status: "published",
          isFeatured: true,
          isTrending: false,
          likes: 12,
          downloads: 34,
          thumbnail_generated_at: "2026-12-07T08:30:00.000Z",
          trendingUpdatedAt: null,
          featuredAt: "2026-08-11T17:48:32.642Z",
          featuredAtIsLastUpdated: true
        }]
      };
    }
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin,
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets?range=30d`);
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const invalidRange = await fetch(`${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-08&to=2026-12-07`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(invalidRange.status, 400);
  assert.equal(queries.length, 0);

  const invalidSort = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&sort=assetName%3BDROP%20TABLE%20users`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(invalidSort.status, 400);
  assert.equal(queries.length, 0);

  const invalidScope = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&scope=anything`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(invalidScope.status, 400);
  assert.equal(queries.length, 0);

  const invalidFeature = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&feature=anything`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(invalidFeature.status, 400);
  assert.equal(queries.length, 0);

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&search=mountain&page=2&sort=assetName&direction=ascending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    assets: [{
      id: 21,
      assetName: "Mountain Light",
      collection: "Photos",
      contributor: "A. Creator",
      uploadedAt: "2026-12-07T08:30:00.000Z",
      status: "published",
      isFeatured: true,
      isTrending: false,
      likes: 12,
      downloads: 34,
      thumbnail_generated_at: "2026-12-07T08:30:00.000Z",
      trendingUpdatedAt: null,
      featuredAt: "2026-08-11T17:48:32.642Z",
      featuredAtIsLastUpdated: true
    }],
    total: 21,
    page: 2,
    pageSize: 20,
    totalPages: 2
  });
  assert.deepEqual(queries[0].values, ["2026-12-01", "2026-12-07", "%mountain%"]);
  assert.deepEqual(queries[1].values, ["2026-12-01", "2026-12-07", "%mountain%", 20, 20]);
  assert.match(queries[0].sql, /LEFT JOIN users u ON u\.id = i\.uploaded_by/);
  assert.match(queries[1].sql, /AS "assetName"/);
  assert.match(queries[1].sql, /AS "uploadedAt"/);
  assert.match(queries[1].sql, /AS "isFeatured"/);
  assert.match(queries[1].sql, /i\.manual_trending_expires_at > NOW\(\)/);
  assert.match(queries[1].sql, /i\.auto_trending_expires_at > NOW\(\)/);
  assert.match(queries[1].sql, /i\.trending_updated_at AS "trendingUpdatedAt"/);
  assert.match(queries[1].sql, /COALESCE\(i\.likes, 0\) AS likes/);
  assert.match(queries[1].sql, /COALESCE\(i\.downloads, 0\) AS downloads/);
  assert.match(queries[1].sql, /i\.thumbnail_generated_at/);
  assert.match(queries[1].sql, /COALESCE\(i\.featured_at, CASE\s+WHEN COALESCE\(i\.is_featured, FALSE\) THEN i\.updated_at/);
  assert.match(queries[1].sql, /AS "featuredAtIsLastUpdated"/);
  assert.match(queries[1].sql, /ORDER BY LOWER\(COALESCE\(NULLIF\(BTRIM\(i\.title\)/);
  assert.match(queries[1].sql, /ASC NULLS LAST, i\.created_at DESC NULLS LAST, i\.id DESC/);

  const likesSortResponse = await fetch(
    `${baseUrl}/admin/analytics/assets?range=30d&sort=likes&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(likesSortResponse.status, 200);
  await likesSortResponse.json();
  assert.match(queries[queries.length - 1].sql, /ORDER BY COALESCE\(i\.likes, 0\) DESC/);

  const downloadsSortResponse = await fetch(
    `${baseUrl}/admin/analytics/assets?range=30d&sort=downloads&direction=ascending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(downloadsSortResponse.status, 200);
  await downloadsSortResponse.json();
  assert.match(queries[queries.length - 1].sql, /ORDER BY COALESCE\(i\.downloads, 0\) ASC/);
});

test("uses the shared analytics date filter for preset ranges", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return { rows: sql.includes("COUNT(*)::int AS total") ? [{ total: 0 }] : [] };
    }
  };
  const verifyAdmin = (req, res, next) => next();
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin,
    getAnalyticsDateClause: (column, range) => `${column} >= ${range}`
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&page=1`);
  assert.equal(response.status, 200);
  assert.match(queries[0].sql, /i\.created_at >= 30d/);
  assert.match(queries[1].sql, /ORDER BY i\.created_at DESC NULLS LAST/);
  assert.deepEqual(queries[0].values, []);

  const publishedResponse = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&scope=published&page=1`);
  assert.equal(publishedResponse.status, 200);
  assert.match(queries[2].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.match(queries[3].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);

  const pendingResponse = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&scope=pending&page=1`);
  assert.equal(pendingResponse.status, 200);
  assert.match(queries[4].sql, /LOWER\(COALESCE\(i\.status, ''\)\) = 'pending'/);
  assert.match(queries[5].sql, /LOWER\(COALESCE\(i\.status, ''\)\) = 'pending'/);

  const rejectedResponse = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&scope=rejected&page=1`);
  assert.equal(rejectedResponse.status, 200);
  assert.match(queries[6].sql, /LOWER\(COALESCE\(i\.status, ''\)\) = 'rejected'/);
  assert.match(queries[7].sql, /LOWER\(COALESCE\(i\.status, ''\)\) = 'rejected'/);

  const featuredResponse = await fetch(`${baseUrl}/admin/analytics/assets?range=30d&feature=featured&page=1`);
  assert.equal(featuredResponse.status, 200);
  assert.match(queries[8].sql, /COALESCE\(i\.is_featured, FALSE\) = TRUE/);
  assert.match(queries[9].sql, /COALESCE\(i\.is_featured, FALSE\) = TRUE/);
});

test("lists currently active live trending assets shown in the homepage carousel", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 8,
          assetName: "Trending Mountain",
          collection: "Photos",
          contributor: "A. Creator",
          uploadedAt: "2026-10-28T16:45:11.000Z",
          status: "approved",
          isFeatured: true,
          isTrending: true,
          isManualTrending: true,
          isAutoTrending: false,
          manualTrendingExpiresAt: "2027-01-18T14:00:00.000Z",
          autoTrendingExpiresAt: null,
          likes: 3,
          downloads: 5,
          thumbnail_generated_at: null,
          trendingUpdatedAt: "2026-12-19T14:00:00.000Z",
          featuredAt: null,
          featuredAtIsLastUpdated: false
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: (column, range) => `${column} >= ${range}`
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=30d&scope=trending&sort=downloads&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].downloads, 5);
  assert.equal(result.assets[0].isTrending, true);
  assert.equal(result.assets[0].trendingUpdatedAt, "2026-12-19T14:00:00.000Z");
  assert.match(queries[0].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.match(queries[0].sql, /COALESCE\(i\.manual_trending_expires_at > NOW\(\), FALSE\)/);
  assert.match(queries[0].sql, /COALESCE\(i\.auto_trending_expires_at > NOW\(\), FALSE\)/);
  assert.doesNotMatch(queries[0].sql, /LIMIT 5/);
  assert.match(queries[1].sql, /COALESCE\(i\.downloads, 0\) AS downloads/);
  assert.match(queries[1].sql, /ORDER BY COALESCE\(i\.downloads, 0\) DESC NULLS LAST, i\.id DESC\s+LIMIT/);
  assert.doesNotMatch(queries[0].sql, /range_download|downloaded_at/);
  assert.deepEqual(queries[0].values, []);
  assert.deepEqual(queries[1].values, [20, 0]);

  const presetResponse = await fetch(
    `${baseUrl}/admin/analytics/assets?range=30d&scope=trending&sort=downloads`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(presetResponse.status, 200);
  assert.match(queries[2].sql, /COALESCE\(i\.manual_trending_expires_at > NOW\(\), FALSE\)/);
  assert.match(queries[2].sql, /COALESCE\(i\.auto_trending_expires_at > NOW\(\), FALSE\)/);
  assert.match(queries[3].sql, /COALESCE\(i\.downloads, 0\) AS downloads/);
});

test("lists all currently live assets without restricting upload dates", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return { rows: sql.includes("COUNT(*)::int AS total") ? [{ total: 1 }] : [] };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: (column, range) => `${column} >= ${range}`
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-19&scope=live&sort=downloads&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).total, 1);
  assert.match(queries[0].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.doesNotMatch(queries[0].sql, /i\.created_at >=/);
  assert.match(queries[1].sql, /range_download\.downloaded_at >= \$1::date/);
  assert.deepEqual(queries[0].values, ["2026-12-01", "2026-12-19"]);
  assert.deepEqual(queries[1].values, ["2026-12-01", "2026-12-19", 20, 0]);
});

test("updates featured state only for an authenticated admin and valid asset input", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return {
        rows: [{
          id: values[1],
          isFeatured: values[0],
          featuredAt: values[0] ? "2026-12-19T14:00:00.000Z" : null
        }]
      };
    }
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use(express.json());
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin,
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets/21/featured`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ featured: true })
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const invalidFeature = await fetch(`${baseUrl}/admin/analytics/assets/21/featured`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ featured: "true" })
  });
  assert.equal(invalidFeature.status, 400);
  assert.equal(queries.length, 0);

  const response = await fetch(`${baseUrl}/admin/analytics/assets/21/featured`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ featured: true })
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    asset: { id: 21, isFeatured: true, featuredAt: "2026-12-19T14:00:00.000Z" }
  });
  assert.match(queries[0].sql, /UPDATE images\s+SET is_featured = \$1,\s+featured_at = CASE/);
  assert.deepEqual(queries[0].values, [true, 21]);

  const unfeaturedResponse = await fetch(`${baseUrl}/admin/analytics/assets/21/featured`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ featured: false })
  });
  assert.equal(unfeaturedResponse.status, 200);
  assert.deepEqual(await unfeaturedResponse.json(), {
    asset: { id: 21, isFeatured: false, featuredAt: null }
  });
});

test("updates upcoming state and ensures the upcoming columns exist", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return sql.includes("ALTER TABLE images")
        ? { rows: [] }
        : {
          rows: [{
            id: 8,
            isUpcoming: values[0],
            upcomingStartsAt: values[0] ? "2026-12-21T01:30:00.000Z" : null
          }]
        };
    }
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use(express.json());
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin,
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets/8/upcoming`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ upcoming: true, startsAt: "2026-12-21T07:00:00.000Z" })
  });
  assert.equal(unauthorized.status, 401);

  const missingTime = await fetch(`${baseUrl}/admin/analytics/assets/8/upcoming`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ upcoming: true })
  });
  assert.equal(missingTime.status, 400);

  const response = await fetch(`${baseUrl}/admin/analytics/assets/8/upcoming`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ upcoming: true, startsAt: "2026-12-21T07:00:00.000Z" })
  });
  assert.equal(response.status, 200);
  assert.equal(queries[0].sql.includes("ALTER TABLE images"), true);
  assert.deepEqual(await response.json(), {
    asset: {
      id: 8,
      isUpcoming: true,
      upcomingStartsAt: "2026-12-21T01:30:00.000Z"
    }
  });
});

test("updates trending state and records the last checkbox change", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return {
        rows: [{
          id: values[1],
          isTrending: values[0],
          isManualTrending: values[0],
          isAutoTrending: false,
          manualTrendingExpiresAt: values[0] ? "2027-01-18T14:00:00.000Z" : null,
          autoTrendingExpiresAt: null,
          trendingUpdatedAt: "2026-12-19T14:00:00.000Z"
        }]
      };
    }
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use(express.json());
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin,
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets/8/trending`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ trending: true })
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const invalidState = await fetch(`${baseUrl}/admin/analytics/assets/8/trending`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ trending: "true" })
  });
  assert.equal(invalidState.status, 400);
  assert.equal(queries.length, 0);

  const checkedResponse = await fetch(`${baseUrl}/admin/analytics/assets/8/trending`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ trending: true })
  });
  assert.equal(checkedResponse.status, 200);
  assert.deepEqual(await checkedResponse.json(), {
    asset: {
      id: 8,
      isTrending: true,
      isManualTrending: true,
      isAutoTrending: false,
      manualTrendingExpiresAt: "2027-01-18T14:00:00.000Z",
      autoTrendingExpiresAt: null,
      trendingUpdatedAt: "2026-12-19T14:00:00.000Z"
    }
  });
  assert.match(queries[0].sql, /manual_trending_expires_at = CASE\s+WHEN \$1 THEN NOW\(\) \+ \(settings\.expiry_days/);
  assert.match(queries[0].sql, /is_trending = \(\s+\$1 OR COALESCE\(i\.auto_trending_expires_at > NOW\(\), FALSE\)/);
  assert.deepEqual(queries[0].values, [true, 8]);

  const uncheckedResponse = await fetch(`${baseUrl}/admin/analytics/assets/8/trending`, {
    method: "PATCH",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ trending: false })
  });
  assert.equal(uncheckedResponse.status, 200);
  assert.deepEqual(await uncheckedResponse.json(), {
    asset: {
      id: 8,
      isTrending: false,
      isManualTrending: false,
      isAutoTrending: false,
      manualTrendingExpiresAt: null,
      autoTrendingExpiresAt: null,
      trendingUpdatedAt: "2026-12-19T14:00:00.000Z"
    }
  });
  assert.deepEqual(queries[1].values, [false, 8]);
});

test("loads and saves validated automatic trending settings", async (context) => {
  const queries = [];
  const settingsRow = {
    download_window: "7d",
    minimum_downloads: 4,
    expiry_days: 14,
    auto_enabled: true,
    last_auto_run_at: null,
    updated_at: "2026-12-19T14:00:00.000Z"
  };
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("UPDATE trending_asset_settings")) {
        return {
          rows: [{
            ...settingsRow,
            download_window: values[0],
            minimum_downloads: values[1],
            expiry_days: values[2],
            auto_enabled: true
          }]
        };
      }
      return { rows: [settingsRow] };
    }
  };
  const app = express();
  app.use(express.json());
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => (
      req.get("authorization") === "Bearer admin"
        ? next()
        : res.status(401).json({ error: "Unauthorized" })
    ),
    getAnalyticsDateClause: () => "",
    runTrendingAssetsNow: async () => ({ updatedCount: 3 })
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`);
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const loaded = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(loaded.status, 200);
  assert.deepEqual((await loaded.json()).settings, {
    downloadWindow: "7d",
    minimumDownloads: 4,
    expiryDays: 14,
    autoEnabled: true,
    lastAutoRunAt: null,
    updatedAt: "2026-12-19T14:00:00.000Z"
  });

  const invalid = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`, {
    method: "PUT",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ downloadWindow: "5d", minimumDownloads: 4, expiryDays: 14 })
  });
  assert.equal(invalid.status, 400);
  assert.equal(queries.length, 1);

  const saved = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`, {
    method: "PUT",
    headers: { authorization: "Bearer admin", "content-type": "application/json" },
    body: JSON.stringify({ downloadWindow: "90d", minimumDownloads: 12, expiryDays: 30 })
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), {
    settings: {
      downloadWindow: "90d",
      minimumDownloads: 12,
      expiryDays: 30,
      autoEnabled: true,
      lastAutoRunAt: null,
      updatedAt: "2026-12-19T14:00:00.000Z"
    },
    evaluation: { updatedCount: 3 }
  });
  assert.deepEqual(queries[1].values, ["90d", 12, 30]);
});

test("persists cleared settings, pauses auto trending, and preserves active manual selections", async (context) => {
  const queries = [];
  let released = false;
  const settingsRow = {
    download_window: "365d",
    minimum_downloads: 5,
    expiry_days: 30,
    auto_enabled: false,
    last_auto_run_at: "2026-12-19T17:28:24.000Z",
    updated_at: "2026-12-19T17:31:32.000Z"
  };
  const client = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("UPDATE trending_asset_settings")) return { rows: [settingsRow] };
      if (sql.includes("UPDATE images i")) return { rowCount: 6, rows: [] };
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool: {
      async connect() {
        return client;
      }
    },
    verifyAdmin: (req, res, next) => (
      req.get("authorization") === "Bearer admin"
        ? next()
        : res.status(401).json({ error: "Unauthorized" })
    ),
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`, {
    method: "DELETE"
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const cleared = await fetch(`${baseUrl}/admin/analytics/assets/trending-settings`, {
    method: "DELETE",
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), {
    settings: {
      downloadWindow: "365d",
      minimumDownloads: 5,
      expiryDays: 30,
      autoEnabled: false,
      lastAutoRunAt: "2026-12-19T17:28:24.000Z",
      updatedAt: "2026-12-19T17:31:32.000Z"
    }
  });
  assert.ok(queries.some((sql) => sql === "BEGIN"));
  assert.ok(queries.some((sql) => sql.includes("SET auto_enabled = FALSE")));
  const clearAutoAssetsQuery = queries.find((sql) => sql.includes("UPDATE images i"));
  assert.match(clearAutoAssetsQuery, /auto_trending_expires_at = NULL/);
  assert.match(clearAutoAssetsQuery, /auto_trending_downloads = NULL/);
  assert.match(clearAutoAssetsQuery, /i\.manual_trending_expires_at > NOW\(\)/);
  assert.ok(queries.some((sql) => sql === "COMMIT"));
  assert.equal(released, true);
});

test("ranks most-viewed assets by dated view events", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 8,
          assetName: "Most Viewed Mountain",
          status: "approved",
          views: 145,
          likes: 3,
          downloads: 5
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: (column, range) => (
      column === "view_event.created_at" && range === "7d"
        ? "view_event.created_at >= CURRENT_DATE - INTERVAL '7 days'"
        : ""
    )
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=7d&scope=most-viewed&sort=views&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].views, 145);
  assert.match(queries[0].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.match(queries[1].sql, /view_event\.event_type = 'ASSET_VIEWED'/);
  assert.match(queries[1].sql, /view_event\.created_at >= CURRENT_DATE - INTERVAL '7 days'/);
  assert.match(queries[1].sql, /ORDER BY \(SELECT COUNT\(\*\)::int/);
  assert.deepEqual(queries[0].values, []);
  assert.deepEqual(queries[1].values, [20, 0]);

  const customResponse = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&search=Mountain&scope=most-viewed&sort=views&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(customResponse.status, 200);
  const customAssetQuery = queries[3];
  assert.match(customAssetQuery.sql, /i\.title, ''\) ILIKE \$1/);
  assert.match(customAssetQuery.sql, /view_event\.created_at >= \$2::date/);
  assert.match(customAssetQuery.sql, /view_event\.created_at < \(\$3::date \+ INTERVAL '1 day'\)/);
  assert.deepEqual(customAssetQuery.values, ["%Mountain%", "2026-12-01", "2026-12-07", 20, 0]);

  const lifetimeResponse = await fetch(
    `${baseUrl}/admin/analytics/assets?range=lifetime&scope=most-viewed&sort=views&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(lifetimeResponse.status, 200);
  assert.match(queries[5].sql, /COALESCE\(i\.views, 0\) AS views/);
  assert.match(queries[5].sql, /ORDER BY COALESCE\(i\.views, 0\) DESC NULLS LAST/);
  assert.deepEqual(queries[5].values, [20, 0]);
});

test("ranks most-liked live assets by like events in the selected date range", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 8,
          assetName: "Most Liked Mountain",
          status: "approved",
          views: 145,
          likes: 12,
          downloads: 5
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: (column, range) => (
      column === "like_event.created_at" && range === "7d"
        ? "like_event.created_at >= CURRENT_DATE - INTERVAL '7 days'"
        : ""
    )
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&search=Mountain&scope=most-liked&sort=likes&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].likes, 12);
  assert.match(queries[0].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.doesNotMatch(queries[0].sql, /i\.created_at/);
  assert.match(queries[1].sql, /like_event\.event_type = 'ASSET_LIKED'/);
  assert.match(queries[1].sql, /like_event\.created_at >= \$2::date/);
  assert.match(queries[1].sql, /like_event\.created_at < \(\$3::date \+ INTERVAL '1 day'\)/);
  assert.match(queries[1].sql, /range_download\.downloaded_at >= \$4::date/);
  assert.match(queries[1].sql, /ORDER BY \(SELECT COUNT\(\*\)::int/);
  assert.deepEqual(queries[0].values, ["%Mountain%"]);
  assert.deepEqual(queries[1].values, ["%Mountain%", "2026-12-01", "2026-12-07", "2026-12-01", "2026-12-07", 20, 0]);
});

test("ranks most-shared live assets by date-range ASSET_SHARED events", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 10,
          assetName: "Shared Mountain",
          status: "approved",
          views: 30,
          shares: 5,
          likes: 4,
          downloads: 2
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&scope=most-shared&sort=shares&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].shares, 5);
  assert.match(queries[1].sql, /share_event\.event_type = 'ASSET_SHARED'/);
  assert.match(queries[1].sql, /share_event\.created_at >= \$1::date/);
  assert.match(queries[1].sql, /\) > 0/);
  assert.match(queries[1].sql, /AS shares/);
  assert.match(queries[1].sql, /ORDER BY \(SELECT COUNT\(\*\)::int[\s\S]*?\) DESC/);
});

test("ranks most-favorited live assets by date-range add-to-favorites events", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 9,
          assetName: "Favorite Mountain",
          status: "approved",
          views: 20,
          favorites: 3,
          likes: 4,
          downloads: 2
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&scope=most-favorited&sort=favorites&direction=descending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].favorites, 3);
  assert.match(queries[1].sql, /favorite_event\.event_type = 'ASSET_FAVORITED'/);
  assert.match(queries[1].sql, /favorite_event\.created_at >= \$1::date/);
  assert.match(queries[1].sql, /favorite_event\.created_at < \(\$2::date \+ INTERVAL '1 day'\)/);
  assert.match(queries[1].sql, /\(SELECT COUNT\(\*\)::int[\s\S]*?\) > 0/);
  assert.match(queries[1].sql, /AS favorites/);
  assert.match(queries[1].sql, /ORDER BY \(SELECT COUNT\(\*\)::int[\s\S]*?\) DESC/);
});

test("ranks least-liked live assets by positive date-range likes only", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 1 }] };
      return {
        rows: [{
          id: 8,
          assetName: "Least Liked Mountain",
          status: "approved",
          views: 145,
          likes: 1,
          downloads: 5
        }]
      };
    }
  };
  const app = express();
  app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
    pool,
    verifyAdmin: (req, res, next) => next(),
    getAnalyticsDateClause: () => ""
  }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(
    `${baseUrl}/admin/analytics/assets?range=custom&from=2026-12-01&to=2026-12-07&search=Mountain&scope=least-liked&sort=likes&direction=ascending`,
    { headers: { authorization: "Bearer admin" } }
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.total, 1);
  assert.equal(result.assets[0].likes, 1);
  assert.match(queries[0].sql, /LOWER\(COALESCE\(i\.status, ''\)\) IN \('approved', 'published', 'live'\)/);
  assert.match(queries[0].sql, /like_event\.event_type = 'ASSET_LIKED'/);
  assert.match(queries[0].sql, /like_event\.created_at >= \$2::date/);
  assert.match(queries[0].sql, /like_event\.created_at < \(\$3::date \+ INTERVAL '1 day'\)/);
  assert.match(queries[0].sql, /\(SELECT COUNT\(\*\)::int[\s\S]*?\) > 0/);
  assert.doesNotMatch(queries[0].sql, /i\.created_at/);
  assert.match(queries[1].sql, /ORDER BY \(SELECT COUNT\(\*\)::int[\s\S]*?\) ASC/);
  assert.match(queries[1].sql, /range_download\.downloaded_at >= \$4::date/);
  assert.deepEqual(queries[0].values, ["%Mountain%", "2026-12-01", "2026-12-07"]);
  assert.deepEqual(queries[1].values, ["%Mountain%", "2026-12-01", "2026-12-07", "2026-12-01", "2026-12-07", 20, 0]);
});
