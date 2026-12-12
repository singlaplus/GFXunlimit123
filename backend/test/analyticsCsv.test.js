const assert = require("node:assert/strict");
const test = require("node:test");
const { buildAnalyticsCsv } = require("../services/analyticsCsv");

test("builds an Excel-compatible analytics CSV with geography and period details", () => {
  const csv = buildAnalyticsCsv({
    range: "lifetime",
    region: "APAC",
    segment: "All",
    gateway: "All",
    fromDate: "",
    toDate: "",
    summary: { totalOrders: 35, averageOrderValue: "8.13" },
    geographyDetails: [
      { country: "India", state: "Karnataka", city: "Bengaluru", orders: 20 },
    ],
    currencyRevenueMetrics: [
      { name: "INR", totalRevenue: 97.5, completedOrders: 12 },
    ],
    periodOrderMetrics: {
      todaysRevenue: {
        totalOrders: 0,
        completedOrders: 0,
        pendingOrders: 0,
        cancelledOrders: 0,
        refundedOrders: 0,
        downloads: 0,
      },
    },
    periodDateRanges: {
      todaysRevenue: { startDate: "2026-12-10", endDate: "2026-12-10" },
    },
  });

  assert.ok(csv.startsWith("\ufeff"));
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.includes('"Geography Details"'));
  assert.ok(csv.includes('"India","Karnataka","Bengaluru","20"'));
  assert.ok(csv.includes('"Period Order Metrics"'));
  assert.ok(csv.includes('"todaysRevenue","2026-12-10","2026-12-10"'));
  assert.ok(csv.includes('"Currency Revenue Metrics"'));
  assert.ok(csv.includes('"INR","8.13","97.5","12"'));
});

test("escapes commas and quotes in CSV values", () => {
  const csv = buildAnalyticsCsv({
    range: "custom",
    summary: {},
    geographyDetails: [
      { country: 'India, "West"', state: "Delhi", city: "New Delhi", orders: 1 },
    ],
  });

  assert.ok(csv.includes('"India, ""West"""'));
});
