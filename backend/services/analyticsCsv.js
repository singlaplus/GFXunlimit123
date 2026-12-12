const csvValue = (value) => {
  const raw = value === null || value === undefined ? "" : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
};

const buildSection = (heading, rows, headers) => {
  const lines = [csvValue(heading), headers.map(csvValue).join(",")];
  for (const row of rows || []) {
    lines.push(headers.map((field) => csvValue(row[field] ?? "")).join(","));
  }
  return lines;
};

const buildAnalyticsCsv = ({
  range,
  region,
  segment,
  gateway,
  fromDate,
  toDate,
  summary,
  revenueSeries,
  salesSeries,
  categoryBreakdown,
  contributorBreakdown,
  assetBreakdown,
  customerBreakdown,
  geographyBreakdown,
  geographyDetails,
  customerLifetimeMetrics,
  periodOrderMetrics,
  periodDateRanges,
  downloadSeries,
  downloadBreakdown,
  downloadCategoryBreakdown,
  downloadContributorBreakdown,
  downloadCustomerBreakdown,
  downloadGeographyBreakdown,
  downloadLicenseBreakdown,
  currencyBreakdown,
  currencyRevenueMetrics,
  licenseBreakdown,
  gatewayBreakdown,
  couponBreakdown,
  assetViews,
  alerts,
}) => {
  const summaryLines = [
    ["Section", "Metric", "Value"].map(csvValue).join(","),
    ...Object.keys(summary || {}).map((key) => [
      csvValue("Summary"),
      csvValue(key),
      csvValue(summary[key]),
    ].join(",")),
  ];

  const periodRows = Object.entries(periodOrderMetrics || {}).map(([key, values]) => ({
    period: key,
    startDate: periodDateRanges?.[key]?.startDate || "",
    endDate: periodDateRanges?.[key]?.endDate || "",
    ...values,
  }));
  const currencyRows = (currencyRevenueMetrics || []).map((row) => ({
    ...row,
    averageOrderValue: Number(row.completedOrders || 0) > 0
      ? Number((Number(row.totalRevenue || 0) / Number(row.completedOrders)).toFixed(2))
      : 0,
  }));

  const sections = [
    ["Filters", "Range", csvValue(range)],
    ["Filters", "Region", csvValue(region || "All")],
    ["Filters", "Segment", csvValue(segment || "All")],
    ["Filters", "Gateway", csvValue(gateway || "All")],
    ["Filters", "From", csvValue(fromDate)],
    ["Filters", "To", csvValue(toDate)],
    "",
    ...summaryLines,
    "",
    ...buildSection("Period Order Metrics", periodRows, [
      "period", "startDate", "endDate", "totalOrders", "completedOrders",
      "pendingOrders", "cancelledOrders", "refundedOrders", "downloads",
    ]),
    "",
    ...buildSection("Revenue Series", revenueSeries, ["label", "value"]),
    "",
    ...buildSection("Sales Series", salesSeries, ["label", "value"]),
    "",
    ...buildSection("Category Breakdown", categoryBreakdown, ["name", "value"]),
    "",
    ...buildSection("Contributor Breakdown", contributorBreakdown, ["name", "value"]),
    "",
    ...buildSection("Asset Breakdown", assetBreakdown, ["name", "value"]),
    "",
    ...buildSection("Customer Breakdown", customerBreakdown, ["name", "value"]),
    "",
    ...buildSection("Geography Breakdown", geographyBreakdown, ["name", "value"]),
    "",
    ...buildSection("Geography Details", geographyDetails, ["country", "state", "city", "orders"]),
    "",
    ...buildSection("Customer Lifetime Metrics", customerLifetimeMetrics, ["name", "customerLifetimeValue"]),
    "",
    ...buildSection("Download Series", downloadSeries, ["label", "value"]),
    "",
    ...buildSection("Download Breakdown", downloadBreakdown, ["name", "value"]),
    "",
    ...buildSection("Download Categories", downloadCategoryBreakdown, ["name", "value"]),
    "",
    ...buildSection("Download Contributors", downloadContributorBreakdown, ["name", "value"]),
    "",
    ...buildSection("Download Customers", downloadCustomerBreakdown, ["name", "value"]),
    "",
    ...buildSection("Download Countries", downloadGeographyBreakdown, ["name", "value"]),
    "",
    ...buildSection("Download Licenses", downloadLicenseBreakdown, ["name", "value"]),
    "",
    ...buildSection("Revenue by Currency", currencyBreakdown, ["name", "value"]),
    "",
    ...buildSection("Currency Revenue Metrics", currencyRows, [
      "name", "averageOrderValue", "totalRevenue", "completedOrders", "netRevenue",
      "todaysRevenue", "yesterdaysRevenue", "weeklyRevenue", "lastWeekRevenue",
      "monthlyRevenue", "lastMonthRevenue", "yearlyRevenue", "lastYearRevenue",
    ]),
    "",
    ...buildSection("Revenue by License", licenseBreakdown, ["name", "value"]),
    "",
    ...buildSection("Revenue by Gateway", gatewayBreakdown, ["name", "value"]),
    "",
    ...buildSection("Revenue by Coupon", couponBreakdown, ["name", "value"]),
    "",
    ...buildSection("Asset Views", assetViews, ["name", "value"]),
    "",
    ...buildSection("Alerts", alerts, ["name", "value"]),
  ];

  return `\ufeff${sections.join("\r\n")}`;
};

module.exports = { buildAnalyticsCsv };
