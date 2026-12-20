const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { createAnalyticsHourlyDownloadsRouter } = require("../routes/analytics-hourly-downloads");

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test("returns period-filtered hourly, daily, weekly and monthly download details to admins", async (context) => {
  const queries = [];
  const rows = [{
    downloadId: 31,
    assetId: 12,
    assetName: "Mountain Light",
    assetType: "Photos",
    type: "Commercial",
    filename: "mountain.jpg",
    customerId: 9,
    customerName: "A. Customer",
    customerEmail: "customer@example.com",
    orderId: 17,
    subscriptionId: 44,
    downloadedAt: "2026-12-20T10:30:00.000Z",
    saleAt: "2026-12-20T10:00:00.000Z",
    orderAmount: "19.99",
    currency: "USD",
    paymentMode: "card",
    subscriptionPlan: "Creator",
    subscribedAt: "2026-12-20T10:00:00.000Z",
    firstDownloadedAt: "2026-12-20T10:30:00.000Z",
    customerTotalOrders: 5,
    customerAssetDownloadCount: 2,
    assetTotalDownloadCount: 8,
  }];
  const pool = {
    async query(sql) {
      queries.push(sql);
      return { rows };
    },
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use("/admin/analytics/downloads", createAnalyticsHourlyDownloadsRouter({ pool, verifyAdmin }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/analytics/downloads/hourly`);
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const response = await fetch(`${baseUrl}/admin/analytics/downloads/hourly`, {
    headers: { authorization: "Bearer admin" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { downloads: rows });
  assert.match(queries[0], /GREATEST\s*\(\s*CURRENT_DATE::timestamptz,\s*CURRENT_TIMESTAMP - INTERVAL '1 hour'/);
  assert.match(queries[0], /d\.downloaded_at < CURRENT_TIMESTAMP/);
  assert.match(queries[0], /FROM actual_download_events d/);
  assert.doesNotMatch(queries[0], /FROM downloads d/);
  assert.match(queries[0], /LEFT JOIN images i ON i\.id = d\.image_id/);
  assert.match(queries[0], /i\.collection AS "assetType"/);
  assert.match(queries[0], /COALESCE\(NULLIF\(BTRIM\(i\.type\), ''\), 'Unclassified'\) AS "type"/);
  assert.match(queries[0], /LEFT JOIN users customer ON customer\.id = d\.user_id/);
  assert.match(queries[0], /sale_order\.created_at AS "saleAt"/);
  assert.match(queries[0], /first_download\.downloaded_at AS "firstDownloadedAt"/);
  assert.match(queries[0], /customer_asset_stats\.download_count, 0\)::int AS "customerAssetDownloadCount"/);
  assert.match(queries[0], /asset_stats\.download_count, 0\)::int AS "assetTotalDownloadCount"/);
  assert.match(queries[0], /ORDER BY d\.downloaded_at DESC, d\.id DESC/);

  const todayResponse = await fetch(`${baseUrl}/admin/analytics/downloads/today`, {
    headers: { authorization: "Bearer admin" },
  });
  assert.equal(todayResponse.status, 200);
  assert.deepEqual(await todayResponse.json(), { downloads: rows });
  assert.match(queries[1], /d\.downloaded_at >= CURRENT_DATE::timestamptz\s+AND d\.downloaded_at < CURRENT_TIMESTAMP/);
  assert.doesNotMatch(queries[1], /INTERVAL '1 hour'/);

  const weekResponse = await fetch(`${baseUrl}/admin/analytics/downloads/week`, {
    headers: { authorization: "Bearer admin" },
  });
  assert.equal(weekResponse.status, 200);
  assert.deepEqual(await weekResponse.json(), { downloads: rows });
  assert.match(queries[2], /d\.downloaded_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'\s+AND d\.downloaded_at < CURRENT_TIMESTAMP/);
  assert.doesNotMatch(queries[2], /CURRENT_DATE/);

  const monthResponse = await fetch(`${baseUrl}/admin/analytics/downloads/month`, {
    headers: { authorization: "Bearer admin" },
  });
  assert.equal(monthResponse.status, 200);
  assert.deepEqual(await monthResponse.json(), { downloads: rows });
  assert.match(queries[3], /d\.downloaded_at >= date_trunc\('month', CURRENT_DATE\)\s+AND d\.downloaded_at < CURRENT_TIMESTAMP/);
  assert.doesNotMatch(queries[3], /INTERVAL '1 month'/);
});
