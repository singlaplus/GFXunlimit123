const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { createVisitorLogsRouter } = require("../routes/visitor-logs");

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test("lists date-wise visitor counts only for admins and paginates results", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes("COUNT(DISTINCT")) {
        return {
          rows: [{
            totalVisits: "51",
            totalUniqueUrls: "8",
            totalUniqueVisitors: "49",
            totalDates: "3",
            totalMonths: "3"
          }]
        };
      }
      return { rows: [{ date: "2026-12-13", visits: 5, previousVisits: 4 }] };
    }
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use("/admin/visitor-logs", createVisitorLogsRouter({ pool, verifyAdmin }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const unauthorized = await fetch(`${baseUrl}/admin/visitor-logs`);
  assert.equal(unauthorized.status, 401);
  assert.equal(queries.length, 0);

  const invalidPage = await fetch(`${baseUrl}/admin/visitor-logs?page=0`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(invalidPage.status, 400);
  assert.equal(queries.length, 0);

  const response = await fetch(`${baseUrl}/admin/visitor-logs?page=2`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    rows: [{ date: "2026-12-13", visits: 5, previousVisits: 4 }],
    totalVisits: 51,
    totalUniqueUrls: 8,
    totalUniqueVisitors: 49,
    totalDates: 3,
    totalMonths: 3,
    page: 2,
    pageSize: 100
  });
  assert.match(queries[1].sql, /LAG\(visits\) OVER \(ORDER BY visit_date ASC\)/);
  assert.match(queries[1].sql, /FROM all_date_counts/);
  assert.match(queries[1].sql, /FROM selected_date_counts selected/);
  assert.match(queries[1].sql, /ORDER BY selected.visit_date DESC/);
  assert.deepEqual(queries[1].values, ["2026-11-01", "2026-12-01"]);
  assert.match(queries[0].sql, /COUNT\(DISTINCT visitor_id\) AS "totalUniqueVisitors"/);
});

test("lists visit details for a selected IST date", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes('SELECT COUNT(*) AS "totalVisits"')) {
        return { rows: [{ totalVisits: "2" }] };
      }
      return {
        rows: [{
          visitedAt: "2026-12-13T04:00:00.000Z",
          visitedUrl: "http://localhost:3000/",
          country: "India",
          state: "Karnataka",
          city: "Bengaluru",
          visitCount: 2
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
  app.use("/admin/visitor-logs", createVisitorLogsRouter({ pool, verifyAdmin }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(`${baseUrl}/admin/visitor-logs/2026-12-13?page=1`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    date: "2026-12-13",
    logs: [{
      visitedAt: "2026-12-13T04:00:00.000Z",
      visitedUrl: "http://localhost:3000/",
      country: "India",
      state: "Karnataka",
      city: "Bengaluru",
      visitCount: 2
    }],
    totalVisits: 2,
    page: 1,
    pageSize: 100
  });
  assert.match(queries[1].sql, /COALESCE\(visited_url/);
  assert.match(queries[1].sql, /location_country AS country/);
  assert.match(queries[1].sql, /location_state AS state/);
  assert.match(queries[1].sql, /location_city AS city/);
  assert.match(queries[1].sql, /ROW_NUMBER\(\) OVER \(\s*ORDER BY visited_at ASC, ctid ASC/);
  assert.deepEqual(queries[1].values, ["2026-12-13", 100, 0]);
});

test("filters visit details by searched visited URL", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      if (sql.includes('SELECT COUNT(*) AS "totalVisits"')) {
        return { rows: [{ totalVisits: "1" }] };
      }
      return {
        rows: [{
          visitedAt: "2026-12-13T04:00:00.000Z",
          visitedUrl: "http://localhost:3000/explore",
          visitCount: 1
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
  app.use("/admin/visitor-logs", createVisitorLogsRouter({ pool, verifyAdmin }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(`${baseUrl}/admin/visitor-logs/2026-12-13?page=1&search=explore`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(queries[0].values, ["2026-12-13", "%explore%"]);
  assert.deepEqual(queries[1].values, ["2026-12-13", "%explore%", 100, 0]);
});

test("lists distinct visited URLs for the selected range", async (context) => {
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      return {
        rows: [{
          url: "http://localhost:3000/",
          visits: 5,
          firstVisitedAt: "2026-12-13T04:00:00.000Z",
          lastVisitedAt: "2026-12-13T05:00:00.000Z"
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
  app.use("/admin/visitor-logs", createVisitorLogsRouter({ pool, verifyAdmin }));
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const response = await fetch(`${baseUrl}/admin/visitor-logs/summary/urls?range=this_month`, {
    headers: { authorization: "Bearer admin" }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    urls: [{
      url: "http://localhost:3000/",
      visits: 5,
      firstVisitedAt: "2026-12-13T04:00:00.000Z",
      lastVisitedAt: "2026-12-13T05:00:00.000Z"
    }],
    total: 1
  });
  assert.match(queries[0].sql, /GROUP BY COALESCE\(NULLIF\(BTRIM\(visited_url\), ''\), 'Not recorded'\)/);
  assert.match(queries[0].sql, /MIN\(visited_at\).*firstVisitedAt/);
  assert.match(queries[0].sql, /MAX\(visited_at\).*lastVisitedAt/);
});
