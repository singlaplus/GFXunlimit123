import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminAnalyticsPage from "./AdminAnalyticsPage";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { getIndiaDateKey } from "../utils/indiaTime";

const mockReportResource = jest.fn();
jest.mock("axios");
jest.mock("../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: jest.fn(),
}));
jest.mock("./GeoReachMap", () => ({
  __esModule: true,
  default: ({ countryFeatures, provinceGeoJson, onCountryClick }) => {
    const india = countryFeatures.find((feature) => feature.properties?.name === "India");
    return (
      <div data-testid="geo-reach-map">
        <button type="button" aria-label="India" onClick={() => onCountryClick(india)}>India</button>
        {provinceGeoJson?.features.map((feature) => (
          <button
            type="button"
            key={feature.properties?.shapeName}
            aria-label={feature.properties?.shapeName || "Subdivision"}
            data-coordinates={JSON.stringify(feature.geometry?.coordinates)}
          />
        ))}
      </div>
    );
  }
}));

const periodOrderMetricsFixture = {
  todaysRevenue: { totalOrders: 7, completedOrders: 5, pendingOrders: 1, cancelledOrders: 0, refundedOrders: 1, downloads: 0 },
  yesterdaysRevenue: { totalOrders: 8, completedOrders: 4, pendingOrders: 1, cancelledOrders: 1, refundedOrders: 0, downloads: 1 },
  weeklyRevenue: { totalOrders: 9, completedOrders: 7, pendingOrders: 1, cancelledOrders: 1, refundedOrders: 0, downloads: 3 },
  lastWeekRevenue: { totalOrders: 6, completedOrders: 6, pendingOrders: 0, cancelledOrders: 0, refundedOrders: 0, downloads: 2 },
  monthlyRevenue: { totalOrders: 10, completedOrders: 8, pendingOrders: 1, cancelledOrders: 0, refundedOrders: 1, downloads: 8 },
  lastMonthRevenue: { totalOrders: 5, completedOrders: 5, pendingOrders: 0, cancelledOrders: 0, refundedOrders: 0, downloads: 10 },
  yearlyRevenue: { totalOrders: 20, completedOrders: 17, pendingOrders: 2, cancelledOrders: 0, refundedOrders: 1, downloads: 50 },
  lastYearRevenue: { totalOrders: 10, completedOrders: 8, pendingOrders: 1, cancelledOrders: 0, refundedOrders: 1, downloads: 40 }
};

const periodDateRangesFixture = {
  todaysRevenue: { startDate: "2026-12-08", endDate: "2026-12-08" },
  yesterdaysRevenue: { startDate: "2026-12-07", endDate: "2026-12-07" },
  weeklyRevenue: { startDate: "2026-12-02", endDate: "2026-12-08" },
  lastWeekRevenue: { startDate: "2026-11-25", endDate: "2026-12-01" },
  monthlyRevenue: { startDate: "2026-12-01", endDate: "2026-12-08" },
  lastMonthRevenue: { startDate: "2026-11-01", endDate: "2026-11-30" },
  yearlyRevenue: { startDate: "2026-04-01", endDate: "2026-12-08" },
  lastYearRevenue: { startDate: "2025-04-01", endDate: "2026-03-31" }
};

describe("AdminAnalyticsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useStartupReadiness.mockReturnValue({
      reportResource: mockReportResource,
      retryKey: 0,
      routeId: "admin-analytics-test",
    });
    localStorage.setItem("token", "demo-admin-token");
    localStorage.removeItem("admin-analytics-date-range");
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ overview: {}, timeline: [], topBlogs: [] }) });
    axios.get.mockResolvedValue({
      data: {
        summary: {
          totalRevenue: 125000,
          netRevenue: 118500,
          todaysRevenue: 4250,
          revenueThisHour: 350,
          weeklyRevenue: 21800,
          monthlyRevenue: 95400,
          yearlyRevenue: 125000,
          totalOrders: 124,
          completedOrders: 109,
          pendingOrders: 11,
          cancelledOrders: 4,
          refundedOrders: 3,
          assetsInCarts: 11,
          customersWithAssetsInCart: 4,
          averageOrderValue: 1008.06,
          conversionRate: 4.8,
          customerLifetimeValue: 624,
          largestOrderValue: 1600,
          averageBasketSize: 1.4,
          repeatPurchaseRate: 22.5,
          monthlyRecurringRevenue: 9180,
          annualRecurringRevenue: 110160,
          activeSubscriptions: 6,
          expiredSubscriptions: 2,
          subscriptionCancellations: 1,
          activeCustomers: 84,
          activeContributors: 16,
          newCustomers: 7,
          newContributors: 2,
          pendingAssets: 6,
          publishedAssets: 142,
          rejectedAssets: 3,
          totalAssets: 151,
          downloadsToday: 184,
          downloadsThisHour: 12,
          downloadsThisWeek: 1032,
          downloadsThisMonth: 3412,
          supportTickets: 9,
          liveChats: 4,
          closedChats: 12,
          newsletterSubscribers: 512,
          newsletterOpenRate: 36.2,
          newsletterClickRate: 8.4
        },
        revenueSeries: [],
        salesSeries: [],
        categoryBreakdown: [],
        contributorBreakdown: [],
        assetBreakdown: [],
        customerBreakdown: [],
        geographyBreakdown: [],
        geographyDetails: [
          { country: "India", state: "Karnataka", city: "Bengaluru", orders: 20 },
          { country: "India", state: "Maharashtra", city: "Mumbai", orders: 10 },
          ...Array.from({ length: 20 }, (_, index) => ({
            country: `Country ${String(index + 1).padStart(2, "0")}`,
            state: `Province ${index + 1}`,
            city: `City ${index + 1}`,
            orders: 20 - index
          }))
        ],
        downloadBreakdown: [],
        currencyBreakdown: [
          { name: "INR", value: 56000, completedOrders: 56 },
          { name: "USD", value: 34000, completedOrders: 34 },
          { name: "EUR", value: 0, completedOrders: 0 },
          { name: "GBP", value: 50000, completedOrders: 2000 }
        ],
        currencyRevenueMetrics: [
          { name: "INR", totalRevenue: 56000, completedOrders: 56, netRevenue: 54000, todaysRevenue: 1000, yesterdaysRevenue: 500, weeklyRevenue: 2100, lastWeekRevenue: 6000, monthlyRevenue: 3000, lastMonthRevenue: 4200, yearlyRevenue: 56000, lastYearRevenue: 10000 },
          { name: "USD", totalRevenue: 34000, completedOrders: 34, netRevenue: 33000, todaysRevenue: 120, yesterdaysRevenue: 50, weeklyRevenue: 900, lastWeekRevenue: 7000, monthlyRevenue: 1400, lastMonthRevenue: 1800, yearlyRevenue: 34000, lastYearRevenue: 12000 },
          { name: "EUR", totalRevenue: 0, completedOrders: 0, netRevenue: 0, todaysRevenue: 0, yesterdaysRevenue: 0, weeklyRevenue: 0, lastWeekRevenue: 0, monthlyRevenue: 0, lastMonthRevenue: 0, yearlyRevenue: 0, lastYearRevenue: 0 },
          { name: "GBP", totalRevenue: 50000, completedOrders: 2000, netRevenue: 50000, todaysRevenue: 0, yesterdaysRevenue: 0, weeklyRevenue: 0, lastWeekRevenue: 0, monthlyRevenue: 0, lastMonthRevenue: 0, yearlyRevenue: 50000, lastYearRevenue: 0 }
        ],
        customerLifetimeMetrics: [
          { name: "INR", customerLifetimeValue: 12500 },
          { name: "USD", customerLifetimeValue: 250 },
          { name: "EUR", customerLifetimeValue: 0 },
          { name: "GBP", customerLifetimeValue: 50 }
        ],
        periodOrderMetrics: periodOrderMetricsFixture,
        periodDateRanges: periodDateRangesFixture,
        selectedDateRange: { startDate: "2026-11-08", endDate: "2026-12-08" },
        licenseBreakdown: [],
        gatewayBreakdown: [],
        couponBreakdown: [],
        downloadSeries: [
          { label: "2026-12-01", value: 3 },
          { label: "2026-12-02", value: 2 }
        ],
        downloadCategoryBreakdown: [],
        downloadContributorBreakdown: [],
        downloadCustomerBreakdown: [],
        downloadGeographyBreakdown: [],
        downloadLicenseBreakdown: [],
        assetViews: [],
        alerts: []
      }
    });
  });

  it("renders the enterprise analytics dashboard shell and KPI cards", async () => {
    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Enterprise Analytics & BI Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Executive Dashboard Drill-down")).not.toBeInTheDocument();
    expect(screen.queryByText("Executive Summary")).not.toBeInTheDocument();
    expect(screen.queryByText(/This analytics workspace centralizes revenue/)).not.toBeInTheDocument();
    expect(screen.queryByText("No data available for this view yet.")).not.toBeInTheDocument();
    const misSection = await screen.findByRole("region", { name: "MIS" });
    expect(within(misSection).getByText("Average Order Value")).toBeInTheDocument();
    expect(within(misSection).getByText("Newsletter Subscribers")).toBeInTheDocument();
    expect(misSection.querySelectorAll(".gfx-analytics__kpi")).toHaveLength(13);
    const clearFiltersButton = screen.getByRole("button", { name: "Clear filters" });
    const filterSection = screen.getByRole("combobox", { name: "Date range" }).closest(".gfx-analytics__filters");
    expect(clearFiltersButton.closest(".gfx-analytics__filters")).toBe(filterSection);
    expect(screen.getByRole("combobox", { name: "Date range" }).closest(".gfx-analytics__hero")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Date range" }).closest(".gfx-analytics__date-range-controls")).toHaveStyle({ marginLeft: "auto" });
    expect(screen.queryByText("Total Revenue", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Net Revenue", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Today's Revenue", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Weekly Revenue", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Monthly Revenue", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Yearly Revenue", { exact: true })).not.toBeInTheDocument();
    expect(await screen.findByText("Active Customers")).toBeInTheDocument();
    const ordersSection = screen.getByRole("region", { name: "Orders" });
    expect(within(ordersSection).getByText("Total Orders")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Completed Orders")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Pending Orders")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Cancelled Orders")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Refunded Orders")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("124")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("109")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("11")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("4")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("3")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Downloads")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("5")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Conversion Rate")).toBeInTheDocument();
    expect(within(ordersSection).getByLabelText("4.8%")).toBeInTheDocument();
    expect(within(ordersSection).getByText("Assets in Carts")).toBeInTheDocument();
    expect(within(ordersSection).getByText("11 assets by 4 customers")).toBeInTheDocument();
    const totalRevenueByCurrency = screen.getByRole("region", { name: "Total Revenue by Currency" });
    expect(within(totalRevenueByCurrency).getAllByText(/^Total Revenue \(/).map((card) => card.textContent)).toEqual([
      "Total Revenue (INR)",
      "Total Revenue (USD)",
      "Total Revenue (EUR)",
      "Total Revenue (GBP)"
    ]);
    expect(screen.getByText("Total Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Total Revenue (INR)")).toBeInTheDocument();
    expect(screen.getByText("Total Revenue (EUR)")).toBeInTheDocument();
    expect(screen.getAllByLabelText("$34,000")).toHaveLength(2);
    expect(screen.getAllByLabelText("₹56,000")).toHaveLength(2);
    expect(screen.getAllByLabelText("€0")).toHaveLength(10);
    expect(screen.getByText("Net Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Net Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByLabelText("$33,000")).toBeInTheDocument();
    expect(screen.getByText("Today's Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Today's Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Yesterday's Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Yesterday's Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Weekly Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Weekly Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Last Week Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Last Week Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Monthly Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Monthly Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Yearly Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Yearly Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Completed and paid orders in the current financial year to date, for the selected range and dashboard filters.")).toBeInTheDocument();
    expect(screen.getByText("Last Year Revenue by Currency")).toBeInTheDocument();
    expect(screen.getByText("Last Year Revenue (USD)")).toBeInTheDocument();
    expect(screen.getByText("Completed and paid orders in the previous financial year, for the selected range and dashboard filters.")).toBeInTheDocument();
    expect(screen.getByText("Last Month Revenue (USD)")).toBeInTheDocument();
    ["Total Revenue by Currency", "Net Revenue by Currency", "Orders"].forEach((sectionName) => {
      const section = screen.getByRole("region", { name: sectionName });
      expect(section).toHaveTextContent("[08-11-2026 to 08-12-2026]");
      expect(within(section).getByText("08-12-2026")).toHaveClass("gfx-analytics__current-date-pulse");
    });

    const currencyRevenueSectionsInOrder = [
      "Today's Revenue by Currency",
      "Yesterday's Revenue by Currency",
      "Weekly Revenue by Currency",
      "Last Week Revenue by Currency",
      "Monthly Revenue by Currency",
      "Last Month Revenue by Currency",
      "Yearly Revenue by Currency",
      "Last Year Revenue by Currency"
    ].map((name) => screen.getByRole("region", { name }));
    currencyRevenueSectionsInOrder.slice(1).forEach((section, index) => {
      expect(currencyRevenueSectionsInOrder[index].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    [
      { key: "todaysRevenue", revenue: "Today's Revenue by Currency", orders: "Today's Orders", dates: "08-12-2026" },
      { key: "yesterdaysRevenue", revenue: "Yesterday's Revenue by Currency", orders: "Yesterday's Orders", dates: "07-12-2026" },
      { key: "weeklyRevenue", revenue: "Weekly Revenue by Currency", orders: "Weekly Orders", dates: "02-12-2026 to 08-12-2026" },
      { key: "lastWeekRevenue", revenue: "Last Week Revenue by Currency", orders: "Last Week Orders", dates: "25-11-2026 to 01-12-2026" },
      { key: "monthlyRevenue", revenue: "Monthly Revenue by Currency", orders: "Monthly Orders", dates: "01-12-2026 to 08-12-2026" },
      { key: "lastMonthRevenue", revenue: "Last Month Revenue by Currency", orders: "Last Month Orders", dates: "01-11-2026 to 30-11-2026" },
      { key: "yearlyRevenue", revenue: "Yearly Revenue by Currency", orders: "Yearly Orders", dates: "01-04-2026 to 08-12-2026" },
      { key: "lastYearRevenue", revenue: "Last Year Revenue by Currency", orders: "Last Year Orders", dates: "01-04-2025 to 31-03-2026" }
    ].forEach(({ revenue, orders, dates }) => {
      const revenueSection = screen.getByRole("region", { name: revenue });
      const revenueDate = within(revenueSection);
      const ordersSection = screen.getByRole("region", { name: orders });
      if (dates.includes("08-12-2026")) {
        expect(revenueSection).toHaveTextContent(`[${dates}]`);
        expect(revenueDate.getByText("08-12-2026")).toHaveClass("gfx-analytics__current-date-pulse");
        expect(ordersSection).toHaveTextContent(`[${dates}]`);
        expect(within(ordersSection).getByText("08-12-2026")).toHaveClass("gfx-analytics__current-date-pulse");
      } else {
        expect(revenueDate.getByText(`[${dates}]`)).toBeInTheDocument();
        expect(within(ordersSection).getByText(`[${dates}]`)).toBeInTheDocument();
      }
    });
    const fiscalYearCurrentDate = within(screen.getByRole("region", { name: "Yearly Revenue by Currency" })).getByText("08-12-2026");
    expect(fiscalYearCurrentDate).toHaveClass("gfx-analytics__current-date-pulse");
    expect(fiscalYearCurrentDate).toHaveStyle({ width: "82px", textAlign: "center" });
    expect(fiscalYearCurrentDate.parentElement).toHaveStyle({ color: "#000000", whiteSpace: "nowrap" });
    expect(fiscalYearCurrentDate.parentElement.parentElement).toHaveStyle({ display: "flex", justifyContent: "space-between" });
    expect(within(screen.getByRole("region", { name: "Last Week Revenue by Currency" })).getByText("[25-11-2026 to 01-12-2026]")).toHaveStyle({ color: "#000000" });
    currencyRevenueSectionsInOrder.forEach((revenueSection) => {
      const ordersSectionName = revenueSection.getAttribute("aria-label").replace(/Revenue by Currency$/, "Orders");
      const ordersSection = screen.getByRole("region", { name: ordersSectionName });
      expect(revenueSection.nextElementSibling).toBe(ordersSection);
      expect(within(ordersSection).getByText("Total Orders")).toBeInTheDocument();
      expect(within(ordersSection).getByText("Completed Orders")).toBeInTheDocument();
      expect(within(ordersSection).getByText("Pending Orders")).toBeInTheDocument();
      expect(within(ordersSection).getByText("Cancelled Orders")).toBeInTheDocument();
      expect(within(ordersSection).getByText("Refunded Orders")).toBeInTheDocument();
      expect(within(ordersSection).getByText("Downloads")).toBeInTheDocument();
    });
    const todaysOrdersSection = screen.getByRole("region", { name: "Today's Orders" });
    await waitFor(() => {
      expect(within(todaysOrdersSection).getByLabelText("7")).toBeInTheDocument();
      const positiveGrowth = within(todaysOrdersSection).getByText("↑ 25.00%");
      expect(positiveGrowth).toHaveStyle({ color: "#16a34a" });
      expect(positiveGrowth.parentElement).toHaveStyle({ display: "flex", justifyContent: "space-between" });
      expect(within(todaysOrdersSection).getByText("0.00%", { exact: true })).toHaveStyle({ color: "#16a34a" });
      expect(within(todaysOrdersSection).getAllByText("↓ -100.00%")).toHaveLength(2);
      expect(within(todaysOrdersSection).getByText("↑ 0.00%")).toHaveStyle({ color: "#16a34a" });
    });
    expect(within(screen.getByRole("region", { name: "Today's Revenue by Currency" })).getByText("↑ 100.00%")).toBeInTheDocument();
    const weeklyRevenueSection = screen.getByRole("region", { name: "Weekly Revenue by Currency" });
    expect(within(weeklyRevenueSection).getByText("↓ -87.14%")).toHaveStyle({ color: "#dc2626" });
    expect(within(screen.getByRole("region", { name: "Weekly Orders" })).getAllByText("↑ 50.00%")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Monthly Revenue by Currency" })).getByText("↓ -28.57%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Monthly Orders" })).getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Yearly Revenue by Currency" })).getByText("↑ 460.00%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Yearly Orders" })).getAllByText("↑ 100.00%")).toHaveLength(2);
    expect(screen.queryByRole("region", { name: "Net Orders" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Executive Dashboard").length).toBeGreaterThan(0);
  });

  it("groups geography by country and paginates after 20 countries", async () => {
    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(within(geoPanel).getByText("India", { selector: "strong" })).toBeInTheDocument();
    expect(within(geoPanel).getByText("30")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Karnataka (20), Maharashtra (10)")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Bengaluru (20), Mumbai (10)")).toBeInTheDocument();
    expect(within(geoPanel).queryByText("Country 20")).not.toBeInTheDocument();

    fireEvent.click(within(geoPanel).getByRole("button", { name: "Next" }));
    expect(within(geoPanel).getByText("Country 20")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("loads province boundaries from GeoBoundaries when a country is focused", async () => {
    const provinceGeoJson = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: { shapeName: "Gujarat" },
        geometry: {
          type: "Polygon",
          coordinates: [[[68, 20], [75, 20], [75, 25], [68, 25], [68, 20]]]
        }
      }]
    };
    global.fetch.mockImplementation((url) => Promise.resolve({
      ok: true,
      json: async () => (String(url).includes("/api/current/")
        ? { boundaryName: "India", boundaryLicense: "CC BY 4.0", licenseSource: "https://example.test/license", simplifiedGeometryGeoJSON: "https://example.test/india.geojson" }
        : provinceGeoJson)
    }));

    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    fireEvent.click(within(geoPanel).getByRole("button", { name: "India" }));

    expect(await within(geoPanel).findByRole("button", { name: "Gujarat" })).toBeInTheDocument();
    expect(within(geoPanel).queryByText(/Showing 1 subdivisions for India/)).not.toBeInTheDocument();
    expect(within(geoPanel).getByRole("button", { name: "Gujarat" })).toHaveAttribute(
      "data-coordinates",
      JSON.stringify([[[68, 20], [75, 20], [75, 25], [68, 25], [68, 20]]])
    );
    expect(within(geoPanel).queryByText("geoBoundaries (CC BY 4.0)")).not.toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      "https://www.geoboundaries.org/api/current/gbOpen/IND/ADM1/",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(global.fetch).toHaveBeenCalledWith(
      "https://example.test/india.geojson",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    fireEvent.click(within(geoPanel).getByRole("button", { name: "Reset map zoom" }));
    expect(within(geoPanel).queryByText(/Zoom in over a country/)).not.toBeInTheDocument();
    expect(within(geoPanel).queryByText(/Showing 1 subdivisions for India/)).not.toBeInTheDocument();
    expect(within(geoPanel).queryByText("geoBoundaries (CC BY 4.0)")).not.toBeInTheDocument();
  });

  it("reports malformed analytics data and retries the existing GET", async () => {
    axios.get.mockResolvedValueOnce({ data: { summary: {} } });
    const view = render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(mockReportResource).toHaveBeenCalledWith(
        "adminAnalytics",
        "error",
        "Unable to load analytics data right now. Please retry.",
        "admin-analytics-test"
      );
    });

    useStartupReadiness.mockReturnValue({
      reportResource: mockReportResource,
      retryKey: 1,
      routeId: "admin-analytics-test",
    });
    view.rerender(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(mockReportResource).toHaveBeenCalledWith("adminAnalytics", "ready", "", "admin-analytics-test");
    });
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.put).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
  });

  it("opens the integrated Blog Analytics section", async () => {
    render(<AdminAnalyticsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Blog Analytics" }));

    expect(await screen.findByText("Real visitor, engagement, link, and conversion activity for the selected range.")).toBeInTheDocument();
    expect(screen.getByText("Total Blog Views")).toBeInTheDocument();
  });

  it("renders executive KPI cards and revenue analytics metric groups when the sidebar is clicked", async () => {
    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /revenue analytics/i }));

    expect(await screen.findByText("Revenue by Hour")).toBeInTheDocument();
    expect(screen.getByText("Revenue by Category")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /executive dashboard/i }));

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();
    expect(screen.getByText("Active Customers")).toBeInTheDocument();
  });

  it("counts analytics KPI values up to their formatted totals", async () => {
    const queuedFrames = [];
    const requestFrameSpy = jest.spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => {
        queuedFrames.push(callback);
        return queuedFrames.length;
      });
    const cancelFrameSpy = jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    render(<AdminAnalyticsPage />);

    await waitFor(() => expect(screen.getAllByLabelText("$9,180")).toHaveLength(1));
    const monthlyRecurringRevenue = screen.getByLabelText("$9,180");
    expect(monthlyRecurringRevenue).toHaveTextContent("$0");

    const runAnimationFrames = (timestamp) => {
      queuedFrames.splice(0).forEach((callback) => callback(timestamp));
    };
    act(() => runAnimationFrames(0));
    act(() => runAnimationFrames(600));
    expect(monthlyRecurringRevenue).toHaveTextContent("$8,033");

    act(() => runAnimationFrames(1200));
    expect(monthlyRecurringRevenue).toHaveTextContent("$9,180");

    requestFrameSpy.mockRestore();
    cancelFrameSpy.mockRestore();
  });

  it("loads analytics for the selected date preset", async () => {
    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "yesterday" } });

    await waitFor(() => {
      expect(axios.get.mock.calls.some(([url]) => url.includes("range=yesterday"))).toBe(true);
    });
  });

  it("calculates MIS average order value for every configured currency", async () => {
    render(<AdminAnalyticsPage />);

    const misSection = await screen.findByRole("region", { name: "MIS" });
    const averageOrderValuesList = within(misSection).getByRole("list", { name: "Average order value by currency" });
    const averageOrderValues = within(averageOrderValuesList).getAllByRole("listitem");

    expect(averageOrderValues).toHaveLength(4);
    expect(within(averageOrderValuesList).getByRole("listitem", { name: "INR average order value" })).toHaveTextContent(/^₹1,000$/);
    expect(within(averageOrderValuesList).getByRole("listitem", { name: "USD average order value" })).toHaveTextContent(/^\$1,000$/);
    expect(within(averageOrderValuesList).getByRole("listitem", { name: "EUR average order value" })).toHaveTextContent(/^€0$/);
    expect(within(averageOrderValuesList).getByRole("listitem", { name: "GBP average order value" })).toHaveTextContent(/^£25$/);
    const averageOrderValueCard = averageOrderValuesList.closest(".gfx-analytics__kpi");
    expect(averageOrderValueCard).toHaveAttribute("aria-describedby", "aov-formula-tooltip");
    expect(within(averageOrderValueCard).getByRole("tooltip")).toHaveTextContent("AOV = total completed/paid revenue ÷ completed/paid orders");

    const customerLifetimeValuesList = within(misSection).getByRole("list", { name: "Customer lifetime value by currency" });
    const customerLifetimeValues = within(customerLifetimeValuesList).getAllByRole("listitem");
    expect(customerLifetimeValues).toHaveLength(4);
    expect(within(customerLifetimeValuesList).getByRole("listitem", { name: "INR customer lifetime value" })).toHaveTextContent(/^₹12,500$/);
    expect(within(customerLifetimeValuesList).getByRole("listitem", { name: "USD customer lifetime value" })).toHaveTextContent(/^\$250$/);
    expect(within(customerLifetimeValuesList).getByRole("listitem", { name: "EUR customer lifetime value" })).toHaveTextContent(/^€0$/);
    expect(within(customerLifetimeValuesList).getByRole("listitem", { name: "GBP customer lifetime value" })).toHaveTextContent(/^£50$/);
    const customerLifetimeValueCard = customerLifetimeValuesList.closest(".gfx-analytics__kpi");
    expect(customerLifetimeValueCard).toHaveAttribute("aria-describedby", "clv-formula-tooltip");
    expect(within(customerLifetimeValueCard).getByRole("tooltip")).toHaveTextContent("CLV = AOV × F × T");
    expect(within(customerLifetimeValueCard).getByRole("tooltip")).toHaveTextContent("AOV = lifetime completed/paid revenue ÷ lifetime completed/paid orders");
    expect(within(customerLifetimeValueCard).getByRole("tooltip")).toHaveTextContent("F = lifetime completed/paid orders ÷ unique lifetime buyers ÷ average lifespan in years");
    expect(within(customerLifetimeValueCard).getByRole("tooltip")).toHaveTextContent("T = average lifespan in years; 12 months without purchase marks churn. Revenue and orders use lifetime history.");
  });

  it("refreshes live analytics every 30 seconds and clears the refresh timer on unmount", async () => {
    const refreshCallbacks = [];
    const nativeSetInterval = window.setInterval.bind(window);
    const nativeClearInterval = window.clearInterval.bind(window);
    const setIntervalSpy = jest.spyOn(window, "setInterval").mockImplementation((callback, delay) => {
      if (delay === 30000) {
        refreshCallbacks.push(callback);
        return 42;
      }
      return nativeSetInterval(callback, delay);
    });
    const clearIntervalSpy = jest.spyOn(window, "clearInterval").mockImplementation((timerId) => {
      if (timerId !== 42) nativeClearInterval(timerId);
    });
    const view = render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledTimes(1);

    await act(async () => {
      await refreshCallbacks[0]();
    });
    expect(axios.get).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(42);
    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it("uses database-backed metrics for customer and asset drill-downs", async () => {
    render(<AdminAnalyticsPage />);

    fireEvent.click(await screen.findByRole("button", { name: /sales analytics/i }));
    expect(await screen.findByText("1.4 items")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: /customer analytics/i }));
    expect(await screen.findByLabelText("22.5%")).toBeInTheDocument();
    expect(screen.getByText("7 new")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /asset analytics/i }));
    expect(await screen.findByLabelText("3")).toBeInTheDocument();
    expect(screen.getByLabelText("151")).toBeInTheDocument();
  });

  it("shows recurring revenue as the active subscription run rate", async () => {
    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Monthly run rate of active subscriptions")).toBeInTheDocument();
    expect(await screen.findByLabelText("$9,180")).toBeInTheDocument();
  });

  it("shows custom date range fields and exports CSV with selected dates", async () => {
    const originalFetch = global.fetch;
    const originalWindowFetch = window.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ blob: jest.fn().mockResolvedValue(new Blob(["a,b\n1,2"], { type: "text/csv" })) });
    global.fetch = fetchMock;
    window.fetch = fetchMock;

    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();
    const rangeSelect = screen.getByRole("combobox", { name: "Date range" });
    fireEvent.change(rangeSelect, { target: { value: "custom" } });

    const today = getIndiaDateKey();
    for (const label of ["From", "To"]) {
      fireEvent.click(await screen.findByRole("button", { name: `${label} date` }));
      fireEvent.click(within(await screen.findByRole("dialog", { name: `${label} calendar` })).getByRole("button", { name: "Today" }));
    }

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("admin-analytics-date-range"))).toEqual({
        range: "custom",
        startDate: today,
        endDate: today
      });
    });

    const exportButton = await screen.findByRole("button", { name: /export csv/i });
    expect(exportButton).toBeEnabled();
    fireEvent.click(exportButton);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const exportUrl = fetchMock.mock.calls[0][0];
    expect(exportUrl).toContain("format=csv");
    expect(exportUrl).toContain("range=custom");
    expect(exportUrl).toContain(`from=${today}`);
    expect(exportUrl).toContain(`to=${today}`);

    global.fetch = originalFetch;
    window.fetch = originalWindowFetch;
  });

  it("restores the selected custom date range and dates after remounting", async () => {
    const firstRender = render(<AdminAnalyticsPage />);
    const rangeSelect = await screen.findByRole("combobox", { name: "Date range" });
    fireEvent.change(rangeSelect, { target: { value: "custom" } });

    const today = getIndiaDateKey();
    for (const label of ["From", "To"]) {
      fireEvent.click(await screen.findByRole("button", { name: `${label} date` }));
      fireEvent.click(within(await screen.findByRole("dialog", { name: `${label} calendar` })).getByRole("button", { name: "Today" }));
    }

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("admin-analytics-date-range"))).toEqual({
        range: "custom",
        startDate: today,
        endDate: today
      });
    });

    firstRender.unmount();
    render(<AdminAnalyticsPage />);

    expect(await screen.findByRole("combobox", { name: "Date range" })).toHaveValue("custom");
    expect(screen.getByRole("button", { name: "From date" })).not.toHaveTextContent("Choose a date");
    expect(screen.getByRole("button", { name: "To date" })).not.toHaveTextContent("Choose a date");
    fireEvent.click(screen.getByRole("button", { name: "From date" }));
    const fromCalendar = within(screen.getByRole("dialog", { name: "From calendar" }));
    const [year, month, day] = today.split("-").map(Number);
    const todayLabel = new Intl.DateTimeFormat(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Kolkata"
    }).format(new Date(Date.UTC(year, month - 1, day, 12)));
    expect(fromCalendar.getByRole("button", { name: todayLabel })).toHaveAttribute("aria-pressed", "true");
  });
});
