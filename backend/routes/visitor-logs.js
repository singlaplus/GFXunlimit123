const express = require("express");

const VISITOR_LOGS_PAGE_SIZE = 100;
const VISITOR_LOG_TIME_ZONE = "Asia/Kolkata";
const VALID_RANGES = new Set([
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

const normalizeDate = (value) => (
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null
);

const getIstDateParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: VISITOR_LOG_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day)
  };
};

const makeDate = (year, month, day) => new Date(Date.UTC(year, month - 1, day));
const toDateKey = (date) => date.toISOString().slice(0, 10);
const addDays = (date, days) => makeDate(
  date.getUTCFullYear(),
  date.getUTCMonth() + 1,
  date.getUTCDate() + days
);
const addMonths = (date, months) => makeDate(
  date.getUTCFullYear(),
  date.getUTCMonth() + 1 + months,
  1
);
const getMonthStart = (date) => makeDate(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);

const getRangeBounds = (range, from, to, now) => {
  const parts = getIstDateParts(now);
  const today = makeDate(parts.year, parts.month, parts.day);
  const monthStart = getMonthStart(today);
  const yearStart = makeDate(parts.year, 1, 1);
  const quarterStart = makeDate(parts.year, Math.floor((parts.month - 1) / 3) * 3 + 1, 1);
  const currentWeekday = today.getUTCDay() || 7;

  switch (range) {
    case "today":
      return { start: today, end: today, baseMonth: monthStart };
    case "yesterday":
      return { start: addDays(today, -1), end: addDays(today, -1), baseMonth: getMonthStart(addDays(today, -1)) };
    case "this_week":
      return { start: addDays(today, -(currentWeekday - 1)), end: today, baseMonth: monthStart };
    case "this_month":
      return { start: monthStart, end: today, baseMonth: monthStart };
    case "previous_month":
      return {
        start: addMonths(monthStart, -1),
        end: addDays(monthStart, -1),
        baseMonth: addMonths(monthStart, -1)
      };
    case "this_quarter":
      return { start: quarterStart, end: today, baseMonth: monthStart };
    case "previous_quarter":
      return {
        start: addMonths(quarterStart, -3),
        end: addDays(quarterStart, -1),
        baseMonth: addMonths(quarterStart, -1)
      };
    case "this_year":
      return { start: yearStart, end: today, baseMonth: monthStart };
    case "previous_year":
      return {
        start: makeDate(parts.year - 1, 1, 1),
        end: makeDate(parts.year - 1, 12, 31),
        baseMonth: makeDate(parts.year - 1, 12, 1)
      };
    case "24h":
      return { start: addDays(today, -1), end: today, baseMonth: monthStart, exact24Hours: true };
    case "7d":
      return { start: addDays(today, -7), end: today, baseMonth: monthStart };
    case "90d":
      return { start: addDays(today, -90), end: today, baseMonth: monthStart };
    case "30d":
    default:
      return { start: addDays(today, -30), end: today, baseMonth: monthStart };
    case "custom": {
      const customStart = normalizeDate(from);
      const customEnd = normalizeDate(to);
      const start = customStart ? new Date(`${customStart}T00:00:00Z`) : null;
      const end = customEnd ? new Date(`${customEnd}T00:00:00Z`) : today;
      return {
        start,
        end,
        baseMonth: getMonthStart(end)
      };
    }
  }
};

const buildRangeFilter = (range, bounds) => {
  if (range === "24h") {
    return {
      clause: "visited_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'",
      values: []
    };
  }
  if (range === "lifetime") {
    return { clause: "TRUE", values: [] };
  }
  const values = [];
  const clauses = [];
  if (bounds.start) {
    values.push(toDateKey(bounds.start));
    clauses.push(`(visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date >= $${values.length}::date`);
  }
  if (bounds.end) {
    values.push(toDateKey(bounds.end));
    clauses.push(`(visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date <= $${values.length}::date`);
  }
  return { clause: clauses.join(" AND ") || "TRUE", values };
};

function createVisitorLogsRouter({ pool, verifyAdmin }) {
  const router = express.Router();

  router.get("/", verifyAdmin, async (req, res) => {
    const rawPage = req.query.page ?? "1";
    if (typeof rawPage !== "string" || !/^[1-9]\d*$/.test(rawPage)) {
      return res.status(400).json({ error: "Visitor logs page must be a positive integer." });
    }

    const page = Number(rawPage);
    if (!Number.isSafeInteger(page)) {
      return res.status(400).json({ error: "Visitor logs page is out of range." });
    }
    const range = String(req.query.range || "lifetime").trim();
    const from = typeof req.query.from === "string" ? req.query.from : "";
    const to = typeof req.query.to === "string" ? req.query.to : "";
    if (!VALID_RANGES.has(range)) {
      return res.status(400).json({ error: "Visitor logs range is invalid." });
    }
    if (range === "custom" && (!normalizeDate(from) && !normalizeDate(to))) {
      return res.status(400).json({ error: "Custom visitor log range requires a date." });
    }
    if (range === "custom" && normalizeDate(from) && normalizeDate(to) && from > to) {
      return res.status(400).json({ error: "Custom visitor log range start must be before or equal to end." });
    }

    try {
      const bounds = getRangeBounds(range, from, to);
      const rangeFilter = buildRangeFilter(range, bounds);
      const monthStart = addMonths(bounds.baseMonth, -(page - 1));
      const monthEnd = addMonths(monthStart, 1);
      const monthValues = [toDateKey(monthStart), toDateKey(monthEnd)];
      const monthStartPlaceholder = rangeFilter.values.length + 1;
      const monthEndPlaceholder = rangeFilter.values.length + 2;
      const [countResult, rowsResult] = await Promise.all([
        pool.query(
          `SELECT
             COUNT(*) AS "totalVisits",
             COUNT(DISTINCT visited_url) FILTER (
               WHERE NULLIF(BTRIM(COALESCE(visited_url, '')), '') IS NOT NULL
             ) AS "totalUniqueUrls",
             COUNT(DISTINCT visitor_id) AS "totalUniqueVisitors",
             COUNT(DISTINCT (visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date) AS "totalDates",
             COUNT(DISTINCT date_trunc('month', visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')) AS "totalMonths"
           FROM visitor_logs
           WHERE ${rangeFilter.clause}`,
          rangeFilter.values
        ),
        pool.query(
          `WITH all_date_counts AS (
             SELECT
               (visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date AS visit_date,
               COUNT(*)::int AS visits
             FROM visitor_logs
             GROUP BY (visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date
           ),
           date_comparisons AS (
             SELECT
               visit_date,
               visits,
               LAG(visits) OVER (ORDER BY visit_date ASC) AS previous_visits
             FROM all_date_counts
           ),
           selected_date_counts AS (
             SELECT
               (visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date AS visit_date,
               COUNT(*)::int AS visits
             FROM visitor_logs
             WHERE ${rangeFilter.clause}
             GROUP BY (visited_at AT TIME ZONE '${VISITOR_LOG_TIME_ZONE}')::date
           )
           SELECT
             TO_CHAR(selected.visit_date, 'YYYY-MM-DD') AS date,
             selected.visits,
             comparisons.previous_visits AS "previousVisits"
           FROM selected_date_counts selected
           JOIN date_comparisons comparisons
             ON comparisons.visit_date = selected.visit_date
           WHERE selected.visit_date >= $${monthStartPlaceholder}::date
             AND selected.visit_date < $${monthEndPlaceholder}::date
           ORDER BY selected.visit_date DESC`,
          [...rangeFilter.values, ...monthValues]
        )
      ]);
      const totalVisits = Number(countResult.rows[0]?.totalVisits || 0);
      const totalUniqueUrls = Number(countResult.rows[0]?.totalUniqueUrls || 0);
      const totalUniqueVisitors = Number(countResult.rows[0]?.totalUniqueVisitors || 0);
      const totalDates = Number(countResult.rows[0]?.totalDates || 0);
      const totalMonths = Number(countResult.rows[0]?.totalMonths || 0);
      if (
        !Number.isSafeInteger(totalVisits) ||
        totalVisits < 0 ||
        !Number.isSafeInteger(totalUniqueUrls) ||
        totalUniqueUrls < 0 ||
        !Number.isSafeInteger(totalUniqueVisitors) ||
        totalUniqueVisitors < 0 ||
        !Number.isSafeInteger(totalDates) ||
        totalDates < 0 ||
        !Number.isSafeInteger(totalMonths) ||
        totalMonths < 0
      ) {
        throw new Error("Visitor log counts were invalid.");
      }

      return res.json({
        rows: rowsResult.rows,
        totalVisits,
        totalUniqueUrls,
        totalUniqueVisitors,
        totalDates,
        totalMonths,
        page,
        pageSize: VISITOR_LOGS_PAGE_SIZE
      });
    } catch (error) {
      console.error("Failed to load visitor logs", error);
      return res.status(500).json({ error: "Failed to load visitor logs." });
    }
  });

  router.get("/summary/urls", verifyAdmin, async (req, res) => {
    const range = String(req.query.range || "lifetime").trim();
    const from = typeof req.query.from === "string" ? req.query.from : "";
    const to = typeof req.query.to === "string" ? req.query.to : "";
    if (!VALID_RANGES.has(range)) {
      return res.status(400).json({ error: "Visitor URL range is invalid." });
    }
    if (range === "custom" && (!normalizeDate(from) && !normalizeDate(to))) {
      return res.status(400).json({ error: "Custom visitor URL range requires a date." });
    }
    if (range === "custom" && normalizeDate(from) && normalizeDate(to) && from > to) {
      return res.status(400).json({ error: "Custom visitor URL range start must be before or equal to end." });
    }

    try {
      const bounds = getRangeBounds(range, from, to);
      const rangeFilter = buildRangeFilter(range, bounds);
      const result = await pool.query(
        `SELECT
           COALESCE(NULLIF(BTRIM(visited_url), ''), 'Not recorded') AS url,
           COUNT(*)::int AS visits,
           MIN(visited_at) AS "firstVisitedAt",
           MAX(visited_at) AS "lastVisitedAt"
         FROM visitor_logs
         WHERE ${rangeFilter.clause}
         GROUP BY COALESCE(NULLIF(BTRIM(visited_url), ''), 'Not recorded')
         ORDER BY visits DESC, url ASC`,
        rangeFilter.values
      );
      return res.json({
        urls: result.rows,
        total: result.rows.length
      });
    } catch (error) {
      console.error("Failed to load unique visitor URLs", error);
      return res.status(500).json({ error: "Failed to load unique visitor URLs." });
    }
  });

  router.get("/:date", verifyAdmin, async (req, res) => {
    const date = normalizeDate(req.params.date);
    const rawPage = req.query.page ?? "1";
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 200) : "";
    if (!date) {
      return res.status(400).json({ error: "Visitor log date must use YYYY-MM-DD format." });
    }
    if (typeof rawPage !== "string" || !/^[1-9]\d*$/.test(rawPage)) {
      return res.status(400).json({ error: "Visitor logs page must be a positive integer." });
    }

    const page = Number(rawPage);
    const offset = (page - 1) * VISITOR_LOGS_PAGE_SIZE;
    if (!Number.isSafeInteger(page) || !Number.isSafeInteger(offset)) {
      return res.status(400).json({ error: "Visitor logs page is out of range." });
    }

    try {
      const searchClause = search ? " AND COALESCE(visited_url, '') ILIKE $2" : "";
      const searchValue = search ? `%${search}%` : null;
      const logLimitPlaceholder = search ? 3 : 2;
      const logOffsetPlaceholder = search ? 4 : 3;
      const [countResult, logsResult] = await Promise.all([
        pool.query(
          `SELECT COUNT(*) AS "totalVisits"
           FROM visitor_logs
           WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date${searchClause}`,
          search ? [date, searchValue] : [date]
        ),
        pool.query(
          `WITH dated_visits AS (
             SELECT
               visited_at,
               COALESCE(visited_url, '') AS visited_url,
               location_country AS country,
               location_state AS state,
               location_city AS city,
               ROW_NUMBER() OVER (
                 ORDER BY visited_at ASC, ctid ASC
               )::int AS visit_number
             FROM visitor_logs
             WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
           )
           SELECT
             visited_at AS "visitedAt",
             visited_url AS "visitedUrl",
             country,
             state,
             city,
             visit_number AS "visitCount"
           FROM dated_visits
           WHERE TRUE${searchClause.replace(" AND ", " AND ")}
           ORDER BY visited_at DESC, visit_number DESC
           LIMIT $${logLimitPlaceholder} OFFSET $${logOffsetPlaceholder}`,
          search
            ? [date, searchValue, VISITOR_LOGS_PAGE_SIZE, offset]
            : [date, VISITOR_LOGS_PAGE_SIZE, offset]
        )
      ]);
      const totalVisits = Number(countResult.rows[0]?.totalVisits || 0);
      if (!Number.isSafeInteger(totalVisits) || totalVisits < 0) {
        throw new Error("Visitor log detail count was invalid.");
      }

      return res.json({
        date,
        logs: logsResult.rows,
        totalVisits,
        page,
        pageSize: VISITOR_LOGS_PAGE_SIZE
      });
    } catch (error) {
      console.error("Failed to load visitor log details", error);
      return res.status(500).json({ error: "Failed to load visitor log details." });
    }
  });

  return router;
}

module.exports = { createVisitorLogsRouter };
