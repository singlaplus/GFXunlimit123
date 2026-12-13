import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminAnalyticsPage from "./AdminAnalyticsPage";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { getIndiaDateKey } from "../utils/indiaTime";

const mockReportResource = jest.fn();
let mockAnalyticsResponse;
jest.mock("axios");
jest.mock("../components/Pagination", () => ({ currentPage, totalPages, setCurrentPage }) => (
  <nav aria-label="Visitor logs pages">
    <span>Page {currentPage} of {totalPages}</span>
    <button type="button" onClick={() => setCurrentPage(currentPage + 1)}>Next</button>
  </nav>
));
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
  weeklyRevenue: { startDate: "2026-12-07", endDate: "2026-12-08" },
  lastWeekRevenue: { startDate: "2026-12-01", endDate: "2026-12-06" },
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
    sessionStorage.removeItem("admin-analytics-active-section");
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ overview: {}, timeline: [], topBlogs: [] }) });
    mockAnalyticsResponse = {
      data: {
        summary: {
          totalRevenue: 125000,
          netRevenue: 118500,
          todaysRevenue: 4250,
          revenueLast24Hours: 7250,
          revenueThisHour: 350,
          revenueLast60Minutes: 275,
          weeklyRevenue: 21800,
          lastWeekRevenue: 14500,
          monthlyRevenue: 95400,
          lastMonthRevenue: 81200,
          currentQuarterRevenue: 37800,
          lastQuarterRevenue: 28600,
          yearlyRevenue: 125000,
          lastYearRevenue: 98000,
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
          completedSubscriptions: 4,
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
        subscriptionMetrics: {
          monthlyRecurringRevenue: 9180,
          annualRecurringRevenue: 110160,
          activeSubscriptions: 6,
          completedSubscriptions: 4,
          expiredSubscriptions: 2,
          subscriptionCancellations: 1
        },
        subscriptionRunRateByCurrency: [
          { name: "INR", monthlyRecurringRevenue: 299, annualRecurringRevenue: 3588, selectedRangeMonthlyRecurringRevenue: 299, selectedRangeAnnualRecurringRevenue: 3588 },
          { name: "USD", monthlyRecurringRevenue: 9180, annualRecurringRevenue: 110160, selectedRangeMonthlyRecurringRevenue: 50, selectedRangeAnnualRecurringRevenue: 600 },
          { name: "EUR", monthlyRecurringRevenue: 0, annualRecurringRevenue: 0, selectedRangeMonthlyRecurringRevenue: 0, selectedRangeAnnualRecurringRevenue: 0 },
          { name: "GBP", monthlyRecurringRevenue: 0, annualRecurringRevenue: 0, selectedRangeMonthlyRecurringRevenue: 0, selectedRangeAnnualRecurringRevenue: 0 }
        ],
        subscriptionPlanBreakdown: [
          { name: "Starter", currency: "INR", orders: 2, revenue: 2000, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "starter", currency: "USD", orders: 1, revenue: 15, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "Creator", currency: "EUR", orders: 1, revenue: 9, purchaseActivityCount: 0, recordedPurchaseAmount: 0 }
        ],
        subscriptionPlanCollectionDownloads: [
          { name: "Starter", collection: "Photos", downloads: 2, estimatedValues: [{ currency: "INR", amount: 4 }, { currency: "USD", amount: 6 }, { currency: "EUR", amount: 8 }] },
          { name: "starter", collection: "Photos", downloads: 1, estimatedValues: [{ currency: "INR", amount: 2 }, { currency: "USD", amount: 3 }, { currency: "EUR", amount: 4 }] },
          { name: "Starter", collection: "Vectors", downloads: 3, estimatedValues: [{ currency: "INR", amount: 6 }, { currency: "USD", amount: 9 }, { currency: "EUR", amount: 12 }] }
        ],
        revenueSeries: [],
        salesSeries: [],
        categoryBreakdown: [],
        categoryCurrencyBreakdown: [
          { category: "Backgrounds,Beauty", currency: "INR", revenue: 250 },
          { category: "Backgrounds,Beauty", currency: "USD", revenue: 5 },
          { category: "Beauty,Backgrounds", currency: "INR", revenue: 100 }
        ],
        contributorBreakdown: [],
        contributorCurrencyBreakdown: [
          { name: "Ava Stone", currency: "INR", revenue: 1000 },
          { name: "Ava Stone", currency: "USD", revenue: 25 },
          { name: "Zane Fox", currency: "INR", revenue: 500 }
        ],
        assetBreakdown: [],
        assetCurrencyBreakdown: [
          { name: "Aurora", collection: "Photos", currency: "INR", revenue: 2000 },
          { name: "Aurora", collection: "Photos", currency: "USD", revenue: 50 },
          { name: "Zebra", collection: "Vectors", currency: "INR", revenue: 100 }
        ],
        currencyCollectionBreakdown: [
          { collection: "Photos", currency: "INR", revenue: 2000, orders: 1 },
          { collection: "Vectors", currency: "INR", revenue: 100, orders: 1 }
        ],
        customerBreakdown: [],
        geographyBreakdown: [],
        geographyCurrencyBreakdown: [
          { name: "India", currency: "INR", revenue: 2500, orders: 3 },
          { name: "United States", currency: "USD", revenue: 75, orders: 8 }
        ],
        geographyStateCurrencyBreakdown: [
          { country: "India", state: "Punjab", currency: "INR", revenue: 1000, orders: 1 },
          { country: "India", state: "Gujarat", currency: "INR", revenue: 1500, orders: 2 },
          { country: "United States", state: "California", currency: "USD", revenue: 75, orders: 8 }
        ],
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
          { name: "INR", totalRevenue: 56000, completedOrders: 56, netRevenue: 54000, revenueThisHour: 300, revenueLast60Minutes: 225, todaysRevenue: 1000, revenueLast24Hours: 7000, yesterdaysRevenue: 500, weeklyRevenue: 2100, lastWeekRevenue: 6000, monthlyRevenue: 3000, lastMonthRevenue: 4200, currentQuarterRevenue: 7800, lastQuarterRevenue: 6800, yearlyRevenue: 56000, lastYearRevenue: 10000 },
          { name: "USD", totalRevenue: 34000, completedOrders: 34, netRevenue: 33000, revenueThisHour: 50, revenueLast60Minutes: 50, todaysRevenue: 120, revenueLast24Hours: 250, yesterdaysRevenue: 50, weeklyRevenue: 900, lastWeekRevenue: 7000, monthlyRevenue: 1400, lastMonthRevenue: 1800, currentQuarterRevenue: 10800, lastQuarterRevenue: 8600, yearlyRevenue: 34000, lastYearRevenue: 12000 },
          { name: "EUR", totalRevenue: 0, completedOrders: 0, netRevenue: 0, revenueThisHour: 0, revenueLast60Minutes: 0, todaysRevenue: 0, revenueLast24Hours: 0, yesterdaysRevenue: 0, weeklyRevenue: 0, lastWeekRevenue: 0, monthlyRevenue: 0, lastMonthRevenue: 0, currentQuarterRevenue: 0, lastQuarterRevenue: 0, yearlyRevenue: 0, lastYearRevenue: 0 },
          { name: "GBP", totalRevenue: 50000, completedOrders: 2000, netRevenue: 50000, revenueThisHour: 0, revenueLast60Minutes: 0, todaysRevenue: 0, revenueLast24Hours: 0, yesterdaysRevenue: 0, weeklyRevenue: 0, lastWeekRevenue: 0, monthlyRevenue: 0, lastMonthRevenue: 0, currentQuarterRevenue: 5000, lastQuarterRevenue: 0, yearlyRevenue: 50000, lastYearRevenue: 0 }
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
        licenseBreakdown: [
          { name: "Commercial", value: 1200, orders: 1 },
          { name: "Personal", value: 20, orders: 2 }
        ],
        licenseCurrencyBreakdown: [
          { name: "Commercial", currency: "INR", revenue: 1200, orders: 1 },
          { name: "Personal", currency: "USD", revenue: 20, orders: 2 }
        ],
        licenseCollectionBreakdown: [
          { name: "Commercial", collection: "Photos", currency: "INR", revenue: 1200, orders: 1 },
          { name: "Personal", collection: "Vectors", currency: "USD", revenue: 20, orders: 2 }
        ],
        gatewayBreakdown: [
          { name: "Card", value: 900, orders: 3 },
          { name: "PayPal", value: 40, orders: 1 }
        ],
        gatewayCurrencyBreakdown: [
          { name: "Card", currency: "INR", revenue: 900, orders: 3 },
          { name: "PayPal", currency: "USD", revenue: 40, orders: 1 }
        ],
        couponBreakdown: [],
        couponCurrencyBreakdown: [
          { name: "SAVE10", currency: "INR", revenue: 250 },
          { name: "WELCOME", currency: "USD", revenue: 15 }
        ],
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
    };
    axios.get.mockResolvedValue(mockAnalyticsResponse);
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
      { key: "weeklyRevenue", revenue: "Weekly Revenue by Currency", orders: "Weekly Orders", dates: "07-12-2026 to 08-12-2026" },
      { key: "lastWeekRevenue", revenue: "Last Week Revenue by Currency", orders: "Last Week Orders", dates: "01-12-2026 to 06-12-2026" },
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
    expect(within(screen.getByRole("region", { name: "Last Week Revenue by Currency" })).getByText("[01-12-2026 to 06-12-2026]")).toHaveStyle({ color: "#000000" });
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

  it("shows all currency totals on the category card and opens a category revenue table", async () => {
    const activeCurrency = mockAnalyticsResponse.data.currencyRevenueMetrics.find(({ name }) => name === "EUR");
    mockAnalyticsResponse.data.currencyRevenueMetrics.push({ ...activeCurrency, name: "CAD" });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));

    const categoryCard = await screen.findByRole("button", {
      name: "Revenue by Category. Show revenue for all categories."
    });
    expect(categoryCard).toHaveTextContent("INR");
    expect(categoryCard).toHaveTextContent("₹350");
    expect(categoryCard).toHaveTextContent("USD");
    expect(categoryCard).toHaveTextContent("$5");
    expect(categoryCard).not.toHaveTextContent("Backgrounds");

    fireEvent.click(categoryCard);

    const categoryDetails = screen.getByRole("dialog", { name: "Revenue by Category and Currency" });
    expect(categoryCard).toHaveAttribute("aria-expanded", "true");
    expect(categoryDetails).toHaveAttribute("aria-modal", "true");
    expect(within(categoryDetails).getByRole("combobox", { name: "Category revenue date range" })).toHaveValue("30d");
    const categoryTable = within(categoryDetails).getByRole("table", { name: "Category revenue by currency" });
    expect(within(categoryTable).getByRole("combobox", { name: "Category type" })).toHaveStyle({ border: "0px" });
    expect(within(categoryTable).getByRole("columnheader", { name: /Category Primary/ })).toBeInTheDocument();
    expect(within(categoryTable).getByRole("button", { name: "Sort by GBP revenue ascending" })).toBeInTheDocument();
    expect(within(categoryTable).getByRole("button", { name: "Sort by CAD revenue ascending" })).toBeInTheDocument();
    const categoryTableScroll = categoryDetails.querySelector(".gfx-analytics__category-revenue-table-scroll");
    expect(categoryTableScroll).toHaveStyle({ overflowX: "auto" });
    expect(categoryTable).toHaveStyle({ minWidth: "820px" });
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Beauty",
      "Total"
    ]);
    const backgroundsRow = within(categoryTable).getByRole("row", { name: /^Backgrounds/ });
    expect(within(backgroundsRow).getByRole("rowheader", { name: "Backgrounds" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "₹250" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "$5" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "€0" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "£0" })).toBeInTheDocument();
    expect(within(backgroundsRow).getAllByRole("cell")).toHaveLength(5);
    const beautyRow = within(categoryTable).getByRole("row", { name: /^Beauty/ });
    expect(within(beautyRow).getByRole("rowheader", { name: "Beauty" })).toBeInTheDocument();
    const primaryTotalRow = within(categoryTable).getByRole("row", { name: /^Total/ });
    expect(within(primaryTotalRow).getByRole("rowheader", { name: "Total" })).toBeInTheDocument();
    expect(within(primaryTotalRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "₹350",
      "$5",
      "€0",
      "£0",
      "$0"
    ]);

    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by USD revenue ascending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Beauty",
      "Backgrounds",
      "Total"
    ]);
    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by USD revenue descending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Beauty",
      "Total"
    ]);
    expect(within(categoryTable).getByRole("columnheader", { name: "USD" })).toHaveAttribute("aria-sort", "descending");

    fireEvent.change(within(categoryTable).getByRole("combobox", { name: "Category type" }), {
      target: { value: "secondary" }
    });
    expect(within(categoryTable).getByRole("columnheader", { name: /Category Secondary/ })).toBeInTheDocument();
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Beauty",
      "Total"
    ]);
    const secondaryBeautyRow = within(categoryTable).getByRole("row", { name: /^Beauty/ });
    expect(within(secondaryBeautyRow).getByRole("rowheader", { name: "Beauty" })).toBeInTheDocument();
    const secondaryBackgroundsRow = within(categoryTable).getByRole("row", { name: /^Backgrounds/ });
    expect(within(secondaryBackgroundsRow).getByRole("rowheader", { name: "Backgrounds" })).toBeInTheDocument();
    expect(within(categoryTable).getByRole("row", { name: /^Total/ })).toHaveTextContent("₹350");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Revenue by Category and Currency" })).not.toBeInTheDocument();
    expect(categoryCard).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(categoryCard);

    fireEvent.click(categoryCard);
    fireEvent.click(await screen.findByRole("button", { name: "Close category revenue details" }));
    expect(screen.queryByRole("dialog", { name: "Revenue by Category and Currency" })).not.toBeInTheDocument();
  });

  it("opens currency-aware detail tables with independent date filtering for revenue breakdown cards", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));

    const details = [
      ["Revenue by Contributor", "Revenue by Contributor by currency", "Ava Stone"],
      ["Revenue by Asset", "Revenue by Asset by currency", "Aurora"],
      ["Revenue by Country", "Revenue by Country by currency", "India"],
      ["Revenue by Currency", "Revenue by currency details", "EUR"],
      ["Revenue by License Type", "Revenue by License Type by currency", "Commercial"],
      ["Revenue by Gateway", "Revenue by Gateway by currency", "Card"],
      ["Revenue by Coupon", "Revenue by Coupon by currency", "SAVE10"]
    ];
    for (const [title, tableName, firstRowName] of details) {
      const card = screen.getByRole("button", { name: `${title}. Show revenue details.` });
      expect(within(card).getByRole("combobox", { name: `${title} date range` })).toHaveValue("30d");
      fireEvent.click(card);

      const dialog = screen.getByRole("dialog", { name: title });
      const table = within(dialog).getByRole("table", { name: tableName });
      expect(within(table).getByRole("rowheader", { name: firstRowName })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: `Export ${title} table as CSV` })).toBeEnabled();

      if (title === "Revenue by Contributor") {
        expect(within(table).getByRole("button", { name: "Sort by INR revenue ascending" })).toBeInTheDocument();
        expect(within(table).getByRole("button", { name: "Sort by INR revenue ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getByRole("rowheader", { name: "Total" })).toBeInTheDocument();
        const contributorSearch = within(dialog).getByRole("searchbox", { name: "Search contributors by username" });
        fireEvent.change(contributorSearch, { target: { value: "ava" } });
        expect(within(table).getByRole("rowheader", { name: "Ava Stone" })).toBeInTheDocument();
        expect(within(table).queryByRole("rowheader", { name: "Zane Fox" })).not.toBeInTheDocument();
        expect(within(table).getByRole("rowheader", { name: "Total" })).toBeInTheDocument();
        fireEvent.change(contributorSearch, { target: { value: "no match" } });
        expect(within(dialog).getByText("No contributors match your search.")).toBeInTheDocument();
        fireEvent.change(contributorSearch, { target: { value: "" } });
        const restoredTable = within(dialog).getByRole("table", { name: tableName });
        const sortByUsername = within(restoredTable).getByRole("button", { name: "Sort by contributor username ascending" });
        fireEvent.click(sortByUsername);
        expect(within(restoredTable).getByRole("button", { name: "Sort by contributor username descending" })).toBeInTheDocument();
        fireEvent.click(within(restoredTable).getByRole("button", { name: "Sort by contributor username descending" }));
        expect(within(restoredTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Zane Fox", "Ava Stone", "Total"]);
        fireEvent.change(within(dialog).getByRole("combobox", { name: `${title} date range` }), {
          target: { value: "7d" }
        });
        await waitFor(() => {
          expect(axios.get).toHaveBeenCalledWith(
            expect.stringContaining("range=7d"),
            expect.any(Object)
          );
        });
        expect(within(dialog).getByRole("combobox", { name: `${title} date range` })).toHaveValue("7d");
        expect(screen.getByRole("combobox", { name: "Date range" })).toHaveValue("30d");
        expect(screen.getByRole("combobox", { name: "Revenue by Asset date range" })).toHaveValue("30d");
        expect(screen.getByRole("combobox", { name: "Revenue by Category date range" })).toHaveValue("30d");
      } else if (title === "Revenue by Country") {
        const indiaRowHeader = within(table).getByRole("rowheader", { name: "India" });
        const totalRowHeader = within(table).getByRole("rowheader", { name: "Total" });
        const indiaToggle = within(table).getByRole("button", { name: "Show state/province revenue for India" });
        const countrySort = within(table).getByRole("button", { name: "Sort by country ascending" });
        expect(countrySort).toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getByRole("button", { name: "Sort by orders ascending" })).toBeInTheDocument();
        expect(within(table).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↕↑↓]/g, "").trim().split(/\s+/)[0]).slice(0, 5))
          .toEqual(["Country", "Orders", "INR", "USD", "EUR"]);
        expect(within(table).getByRole("button", { name: "Sort by INR revenue ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(indiaRowHeader).toHaveStyle({ fontWeight: "750" });
        expect(indiaRowHeader.style.color).toBe(totalRowHeader.style.color);
        expect(indiaToggle).toHaveClass("gfx-analytics__country-revenue-toggle");
        expect(getComputedStyle(indiaToggle).color).toBe(getComputedStyle(totalRowHeader).color);
        const expandIndia = within(table).getByRole("button", { name: "Show state/province revenue for India" });
        fireEvent.click(expandIndia);
        expect(expandIndia).toHaveAttribute("aria-expanded", "true");
        const punjabRow = within(table).getByRole("row", { name: /Punjab/ });
        const gujaratRow = within(table).getByRole("row", { name: /Gujarat/ });
        expect(within(punjabRow).getByRole("rowheader")).toHaveStyle({ color: "#666666", fontWeight: "400" });
        expect(within(gujaratRow).getByRole("rowheader")).toHaveStyle({ color: "#666666", fontWeight: "400" });
        expect(within(punjabRow).getByRole("cell", { name: "₹1,000" })).toBeInTheDocument();
        expect(within(gujaratRow).getByRole("cell", { name: "₹1,500" })).toBeInTheDocument();
        expect(within(punjabRow).getByRole("cell", { name: "1" })).toBeInTheDocument();
        expect(within(gujaratRow).getByRole("cell", { name: "2" })).toBeInTheDocument();
        fireEvent.click(expandIndia);
        fireEvent.click(within(table).getByRole("button", { name: "Sort by country ascending" }));
        fireEvent.click(within(table).getByRole("button", { name: "Sort by country descending" }));
        expect(within(table).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["United States+", "India+", "Total"]);
        fireEvent.click(within(table).getByRole("button", { name: "Sort by country ascending" }));
        expect(within(table).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["India+", "United States+", "Total"]);
        fireEvent.click(within(table).getByRole("button", { name: "Sort by orders ascending" }));
        expect(within(table).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["India+", "United States+", "Total"]);
        fireEvent.click(within(table).getByRole("button", { name: "Sort by orders descending" }));
        expect(within(table).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["United States+", "India+", "Total"]);
        const countrySearch = within(dialog).getByRole("searchbox", { name: "Search countries by name" });
        fireEvent.change(countrySearch, { target: { value: "united" } });
        expect(within(table).getByRole("rowheader", { name: "United States" })).toBeInTheDocument();
        expect(within(table).queryByRole("rowheader", { name: "India" })).not.toBeInTheDocument();
        expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("$75");
        expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("8");
        fireEvent.change(countrySearch, { target: { value: "no match" } });
        expect(within(dialog).getByText("No countries match your search.")).toBeInTheDocument();
        fireEvent.change(countrySearch, { target: { value: "" } });
      } else if (title === "Revenue by Currency") {
        const currencySearch = within(dialog).getByRole("searchbox", { name: "Search currencies by code" });
        expect(currencySearch).toHaveStyle({ width: "250px", height: "40px" });
        for (const label of ["currency", "revenue", "completed orders"]) {
          expect(within(table).getByRole("button", { name: `Sort by ${label} ascending` }))
            .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        }
        fireEvent.change(currencySearch, { target: { value: "inr" } });
        expect(within(table).getByRole("rowheader", { name: "INR" })).toBeInTheDocument();
        expect(within(table).queryByRole("rowheader", { name: "EUR" })).not.toBeInTheDocument();
        fireEvent.change(currencySearch, { target: { value: "" } });
        fireEvent.click(within(table).getByRole("button", { name: "Sort by completed orders ascending" }));
        expect(within(table).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["EUR+", "USD+", "INR+", "GBP+"]);
        fireEvent.click(within(table).getByRole("button", { name: "Show collection revenue for INR" }));
        const photosRow = within(table).getByRole("row", { name: "Photos ₹2,000 1" });
        const vectorsRow = within(table).getByRole("row", { name: "Vectors ₹100 1" });
        expect(within(photosRow).getByRole("cell", { name: "₹2,000" })).toBeInTheDocument();
        expect(within(vectorsRow).getByRole("cell", { name: "₹100" })).toBeInTheDocument();
        expect(within(photosRow).getByRole("cell", { name: "1" })).toBeInTheDocument();
        expect(within(vectorsRow).getByRole("cell", { name: "1" })).toBeInTheDocument();
      } else if (title === "Revenue by License Type") {
        const licenseSearch = within(dialog).getByRole("searchbox", { name: "Search license types by name" });
        expect(licenseSearch).toHaveStyle({ width: "250px", height: "40px" });
        expect(within(table).getByRole("button", { name: "Sort by license type ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getByRole("button", { name: "Sort by INR revenue ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getByRole("button", { name: "Sort by orders ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        const commercialLicenseRow = within(table).getByRole("row", { name: /^Commercial/ });
        const personalLicenseRow = within(table).getByRole("row", { name: /^Personal/ });
        expect(within(commercialLicenseRow).getByRole("cell", { name: "1" })).toBeInTheDocument();
        expect(within(personalLicenseRow).getByRole("cell", { name: "2" })).toBeInTheDocument();
        fireEvent.change(licenseSearch, { target: { value: "commercial" } });
        expect(within(table).getByRole("rowheader", { name: "Commercial" })).toBeInTheDocument();
        expect(within(table).queryByRole("rowheader", { name: "Personal" })).not.toBeInTheDocument();
        expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("₹1,200");
        fireEvent.change(licenseSearch, { target: { value: "no match" } });
        expect(within(dialog).getByText("No license types match your search.")).toBeInTheDocument();
        fireEvent.change(licenseSearch, { target: { value: "" } });
        const restoredLicenseTable = within(dialog).getByRole("table");
        fireEvent.click(within(restoredLicenseTable).getByRole("button", { name: "Sort by orders ascending" }));
        fireEvent.click(within(restoredLicenseTable).getByRole("button", { name: "Sort by orders descending" }));
        expect(within(restoredLicenseTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Personal+", "Commercial+", "Total"]);
        fireEvent.click(within(restoredLicenseTable).getByRole("button", { name: "Sort by license type ascending" }));
        fireEvent.click(within(restoredLicenseTable).getByRole("button", { name: "Sort by license type descending" }));
        expect(within(restoredLicenseTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Personal+", "Commercial+", "Total"]);
        fireEvent.click(within(restoredLicenseTable).getByRole("button", { name: "Show collection revenue for Commercial" }));
        const photosLicenseRow = within(restoredLicenseTable).getByRole("row", { name: /^Photos / });
        expect(within(photosLicenseRow).getByRole("cell", { name: "1" })).toBeInTheDocument();
        expect(within(photosLicenseRow).getByRole("cell", { name: "₹1,200" })).toBeInTheDocument();
      } else if (title === "Revenue by Gateway") {
        const gatewaySearch = within(dialog).getByRole("searchbox", { name: "Search gateways by name" });
        expect(gatewaySearch).toHaveStyle({ width: "250px", height: "40px" });
        expect(within(table).getByRole("button", { name: "Sort by gateway ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getByRole("button", { name: "Sort by orders ascending" }))
          .toHaveClass("gfx-analytics__category-revenue-currency-sort");
        expect(within(table).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↕↑↓]/g, "").trim().split(/\s+/)[0]).slice(0, 5))
          .toEqual(["Gateway", "Orders", "INR", "USD", "EUR"]);
        fireEvent.change(gatewaySearch, { target: { value: "pay" } });
        expect(within(table).getByRole("rowheader", { name: "PayPal" })).toBeInTheDocument();
        expect(within(table).queryByRole("rowheader", { name: "Card" })).not.toBeInTheDocument();
        expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("$40");
        expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("1");
        fireEvent.change(gatewaySearch, { target: { value: "no match" } });
        expect(within(dialog).getByText("No gateways match your search.")).toBeInTheDocument();
        fireEvent.change(gatewaySearch, { target: { value: "" } });
        const restoredGatewayTable = within(dialog).getByRole("table", { name: tableName });
        fireEvent.click(within(restoredGatewayTable).getByRole("button", { name: "Sort by orders ascending" }));
        expect(within(restoredGatewayTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["PayPal", "Card", "Total"]);
        fireEvent.click(within(restoredGatewayTable).getByRole("button", { name: "Sort by orders descending" }));
        expect(within(restoredGatewayTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Card", "PayPal", "Total"]);
      } else if (title === "Revenue by Asset") {
        expect(within(dialog).getByRole("button", { name: "Sort by asset name ascending" })).toBeInTheDocument();
        expect(within(table).getByRole("button", { name: "Sort by collection ascending" })).toBeInTheDocument();
        const assetTotalRow = within(table).getByRole("row", { name: /Total/ });
        expect(within(assetTotalRow).getAllByRole("cell")[0]).toBeEmptyDOMElement();
        const assetSearch = within(dialog).getByRole("searchbox", { name: "Search assets by name" });
        fireEvent.change(assetSearch, { target: { value: "aurora" } });
        const auroraRow = within(table).getByRole("row", { name: /Aurora/ });
        const auroraHeader = within(auroraRow).getByRole("rowheader", { name: "Aurora" });
        const collectionCell = within(auroraRow).getByRole("cell", { name: "Photos" });
        expect(auroraHeader).toHaveStyle({ fontWeight: "750" });
        expect(auroraHeader.style.color).toBe(within(assetTotalRow).getByRole("rowheader", { name: "Total" }).style.color);
        expect(collectionCell).toHaveStyle({ color: "#666666", fontWeight: "400" });
        expect(within(table).queryByRole("rowheader", { name: "Zebra" })).not.toBeInTheDocument();
        fireEvent.change(assetSearch, { target: { value: "not found" } });
        expect(within(dialog).getByText("No assets match your search.")).toBeInTheDocument();
        fireEvent.change(assetSearch, { target: { value: "" } });
        const restoredAssetTable = within(dialog).getByRole("table", { name: tableName });
        fireEvent.click(within(restoredAssetTable).getByRole("button", { name: "Sort by asset name ascending" }));
        fireEvent.click(within(restoredAssetTable).getByRole("button", { name: "Sort by asset name descending" }));
        expect(within(restoredAssetTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Zebra", "Aurora", "Total"]);
        fireEvent.click(within(restoredAssetTable).getByRole("button", { name: "Sort by collection ascending" }));
        fireEvent.click(within(restoredAssetTable).getByRole("button", { name: "Sort by collection descending" }));
        expect(within(restoredAssetTable).getAllByRole("rowheader").map((row) => row.textContent))
          .toEqual(["Zebra", "Aurora", "Total"]);
      }

      fireEvent.click(within(dialog).getByRole("button", { name: `Close ${title} details` }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    }
  });

  it("uses the top date range for all revenue cards and keeps individual ranges independent", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));

    const datedCards = [
      "Revenue by Category",
      "Revenue by Contributor",
      "Revenue by Asset",
      "Revenue by Country",
      "Revenue by Currency",
      "Revenue by License Type",
      "Revenue by Gateway",
      "Revenue by Coupon"
    ];
    const getCardRange = (title) => screen.getByRole("combobox", { name: `${title} date range` });
    datedCards.forEach((title) => expect(getCardRange(title)).toHaveValue("30d"));

    fireEvent.change(getCardRange("Revenue by Contributor"), { target: { value: "7d" } });
    await waitFor(() => {
      expect(getCardRange("Revenue by Contributor")).toHaveValue("7d");
    });
    expect(getCardRange("Revenue by Asset")).toHaveValue("30d");
    expect(getCardRange("Revenue by Category")).toHaveValue("30d");

    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), {
      target: { value: "today" }
    });
    await waitFor(() => {
      datedCards.forEach((title) => expect(getCardRange(title)).toHaveValue("today"));
    });
  });

  it("applies the selected date range to subscription activity and recurring revenue", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
    const subscriptionCard = screen.getByRole("button", { name: "Revenue by Subscription. Show revenue details." });
    expect(subscriptionCard).toHaveStyle({ height: "125px" });
    expect(subscriptionCard).not.toHaveStyle({ gridColumn: "1 / -1" });
    expect(within(subscriptionCard).getByRole("combobox", { name: "Revenue by Subscription date range" })).toHaveValue("30d");
    const subscriptionCardTotals = within(subscriptionCard).getByRole("list", { name: "Revenue by Subscription currency totals" });
    expect(subscriptionCardTotals).toHaveTextContent("₹2,000");
    expect(subscriptionCardTotals).toHaveTextContent("$15");
    expect(subscriptionCardTotals).toHaveTextContent("€9");
    expect(within(subscriptionCard).getByText(/Paid revenue by currency/)).toBeInTheDocument();
    fireEvent.click(subscriptionCard);

    const dialog = screen.getByRole("dialog", { name: "Revenue by Subscription" });
    expect(within(dialog).getByText("Subscription activity for last 30 days. The active count includes currently active subscriptions only. MRR/ARR include active subscriptions with remaining quota plus subscriptions whose quota was fully completed within validity, even if their term has ended; values use stored amounts and durations, not verified paid revenue. Completions use the date the download quota was reached, while expirations and cancellations use their event dates. Pending, rejected, and revoked subscriptions are excluded from completed and expired counts.")).toBeInTheDocument();
    const table = within(dialog).getByRole("table", { name: "Subscription recurring revenue by currency" });
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Metric", "INR", "USD", "EUR", "GBP"
    ]);
    const monthlyRunRateRow = within(table).getByRole("row", { name: /^Monthly recurring revenue/ });
    expect(within(monthlyRunRateRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "₹299", "$50", "€0", "£0"
    ]);
    const annualRunRateRow = within(table).getByRole("row", { name: /^Annual recurring revenue/ });
    expect(within(annualRunRateRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "₹3,588", "$600", "€0", "£0"
    ]);
    const countTable = within(dialog).getByRole("table", { name: "Subscription counts for selected range" });
    expect(within(countTable).getByRole("rowheader", { name: "Active subscriptions" })).toBeInTheDocument();
    expect(within(countTable).getByRole("rowheader", { name: "Completed subscriptions" })).toBeInTheDocument();
    const planSearch = within(dialog).getByRole("searchbox", { name: "Search subscription plans by name" });
    const planTable = within(dialog).getByRole("table", { name: "Revenue by Subscription Plan by currency" });
    expect(within(planTable).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↕↑↓]/g, "").trim()))
      .toEqual(["Subscription plan", "Paid orders", "Downloads", "INR", "USD", "EUR", "GBP"]);
    expect(within(planTable).getByRole("row", { name: /Starter 3/ })).toHaveTextContent("₹2,000");
    expect(within(planTable).getByRole("row", { name: /Starter 3 6/ })).toBeInTheDocument();
    expect(within(planTable).getByRole("row", { name: /Creator 1/ })).toHaveTextContent("€9");
    expect(within(planTable).getByRole("row", { name: /^Total 4/ })).toHaveTextContent("₹2,000");
    expect(within(planTable).getByRole("row", { name: /^Total 4/ })).toHaveTextContent("$15");
    expect(within(planTable).getByRole("row", { name: /^Total 4/ })).toHaveTextContent("€9");
    fireEvent.click(within(planTable).getByRole("button", { name: "Sort by paid orders ascending" }));
    expect(within(planTable).getAllByRole("rowheader").map((row) => row.textContent?.replace(/[+−]/g, "")))
      .toEqual(["Creator", "Starter", "Total"]);
    fireEvent.click(within(planTable).getByRole("button", { name: "Sort by paid orders descending" }));
    expect(within(planTable).getAllByRole("rowheader").map((row) => row.textContent?.replace(/[+−]/g, "")))
      .toEqual(["Starter", "Creator", "Total"]);
    fireEvent.click(within(planTable).getByRole("button", { name: "Starter" }));
    const starterCollections = within(planTable).getByRole("table", { name: "Subscription downloads and estimated value by collection for Starter" });
    expect(within(starterCollections).getByRole("columnheader", { name: "Downloads" })).toBeInTheDocument();
    const photosRow = within(starterCollections).getByRole("row", { name: /^Photos/ });
    expect(within(photosRow).getByRole("cell", { name: "3" })).toBeInTheDocument();
    expect(within(photosRow).getByRole("cell", { name: "₹6" })).toBeInTheDocument();
    expect(within(photosRow).getByRole("cell", { name: "$9" })).toBeInTheDocument();
    expect(within(photosRow).getByRole("cell", { name: "€12" })).toBeInTheDocument();
    expect(within(photosRow).getByRole("cell", { name: "—" })).toBeInTheDocument();
    const starterTotalDownloads = within(starterCollections).getByRole("row", { name: /^Total downloads/ });
    expect(within(starterTotalDownloads).getByRole("cell", { name: "6" })).toBeInTheDocument();
    expect(within(starterTotalDownloads).getByRole("cell", { name: "₹12" })).toBeInTheDocument();
    expect(within(starterTotalDownloads).getByRole("cell", { name: "$18" })).toBeInTheDocument();
    expect(within(starterTotalDownloads).getByRole("cell", { name: "€24" })).toBeInTheDocument();
    expect(within(planTable).getByRole("row", { name: /Starter 3/ })).toHaveTextContent("₹2,000");
    fireEvent.click(within(planTable).getByRole("button", { name: "Creator" }));
    const creatorCollections = within(planTable).getByRole("table", { name: "Subscription downloads and estimated value by collection for Creator" });
    expect(within(creatorCollections).getByText("No subscription downloads in the selected range.")).toBeInTheDocument();
    fireEvent.click(within(planTable).getByRole("button", { name: "Creator" }));
    fireEvent.change(planSearch, { target: { value: "creator" } });
    expect(within(planTable).getByRole("rowheader", { name: /Creator/ })).toBeInTheDocument();
    expect(within(planTable).queryByRole("rowheader", { name: /Starter/ })).not.toBeInTheDocument();
    fireEvent.change(planSearch, { target: { value: "no match" } });
    expect(within(dialog).getByText("No subscription plans match your search.")).toBeInTheDocument();
    fireEvent.change(planSearch, { target: { value: "creator" } });
    const dateRange = within(dialog).getByRole("combobox", { name: "Revenue by Subscription date range" });
    expect(dateRange).toHaveValue("30d");
    expect(within(dialog).getByRole("button", { name: "Export Revenue by Subscription table as CSV" })).toBeEnabled();

    axios.get.mockResolvedValueOnce({
      data: {
        ...mockAnalyticsResponse.data,
        subscriptionMetrics: {
          monthlyRecurringRevenue: 5000,
          annualRecurringRevenue: 60000,
          activeSubscriptions: 3,
          completedSubscriptions: 2,
          expiredSubscriptions: 1,
          subscriptionCancellations: 2
        },
        subscriptionRunRateByCurrency: [
          { name: "INR", monthlyRecurringRevenue: 5000, annualRecurringRevenue: 60000, selectedRangeMonthlyRecurringRevenue: 5000, selectedRangeAnnualRecurringRevenue: 60000 },
          { name: "USD", monthlyRecurringRevenue: 0, annualRecurringRevenue: 0, selectedRangeMonthlyRecurringRevenue: 0, selectedRangeAnnualRecurringRevenue: 0 },
          { name: "EUR", monthlyRecurringRevenue: 0, annualRecurringRevenue: 0, selectedRangeMonthlyRecurringRevenue: 0, selectedRangeAnnualRecurringRevenue: 0 },
          { name: "GBP", monthlyRecurringRevenue: 0, annualRecurringRevenue: 0, selectedRangeMonthlyRecurringRevenue: 0, selectedRangeAnnualRecurringRevenue: 0 }
        ],
        subscriptionPlanBreakdown: [
          { name: "Starter", currency: "INR", orders: 3, revenue: 5000, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "Creator", currency: "EUR", orders: 2, revenue: 25, purchaseActivityCount: 0, recordedPurchaseAmount: 0 }
        ],
        subscriptionPlanCollectionDownloads: [
          { name: "Starter", collection: "Photos", downloads: 1, estimatedValues: [{ currency: "INR", amount: 2 }, { currency: "USD", amount: 3 }, { currency: "EUR", amount: 4 }] },
          { name: "Creator", collection: "Vectors", downloads: 5, estimatedValues: [{ currency: "INR", amount: 10 }, { currency: "USD", amount: 15 }, { currency: "EUR", amount: 20 }] }
        ]
      }
    });
    fireEvent.change(dateRange, { target: { value: "7d" } });
    await waitFor(() => {
      const updatedTable = within(dialog).getByRole("table", { name: "Subscription recurring revenue by currency" });
      expect(within(updatedTable).getByRole("row", { name: /^Monthly recurring revenue/ })).toHaveTextContent("₹5,000");
      expect(within(updatedTable).getByRole("row", { name: /^Annual recurring revenue/ })).toHaveTextContent("₹60,000");
      const updatedCountTable = within(dialog).getByRole("table", { name: "Subscription counts for selected range" });
      expect(within(updatedCountTable).getByRole("rowheader", { name: "Active subscriptions" }).closest("tr")).toHaveTextContent("3");
      expect(within(updatedCountTable).getByRole("rowheader", { name: "Completed subscriptions" }).closest("tr")).toHaveTextContent("2");
      expect(within(updatedCountTable).getByRole("rowheader", { name: "Expired subscriptions" }).closest("tr")).toHaveTextContent("1");
      expect(within(updatedCountTable).getByRole("rowheader", { name: "Subscription cancellations" }).closest("tr")).toHaveTextContent("2");
      const updatedPlanTable = within(dialog).getByRole("table", { name: "Revenue by Subscription Plan by currency" });
      expect(within(updatedPlanTable).getByRole("row", { name: /Creator 2/ })).toHaveTextContent("€25");
      const updatedCard = screen.getByRole("button", { name: "Revenue by Subscription. Hide revenue details." });
      expect(within(updatedCard).getByRole("list", { name: "Revenue by Subscription currency totals" })).toHaveTextContent("₹5,000");
      expect(within(updatedCard).getByRole("list", { name: "Revenue by Subscription currency totals" })).toHaveTextContent("€25");
      expect(within(updatedCard).getByRole("combobox", { name: "Revenue by Subscription date range" })).toHaveValue("7d");
    });
    expect(within(dialog).getByRole("combobox", { name: "Revenue by Subscription date range" })).toHaveValue("7d");
  });

  it("shows MRR and ARR separately in every configured currency in the MIS", async () => {
    render(<AdminAnalyticsPage />);

    const monthlyValues = await screen.findByRole("list", { name: "Monthly Recurring Revenue by currency" });
    const annualValues = screen.getByRole("list", { name: "Annual Recurring Revenue by currency" });
    expect(within(monthlyValues).getAllByRole("listitem")).toHaveLength(4);
    expect(within(annualValues).getAllByRole("listitem")).toHaveLength(4);
    expect(within(monthlyValues).getByRole("listitem", { name: "EUR monthly recurring revenue" })).toHaveTextContent("€0");
    expect(within(annualValues).getByRole("listitem", { name: "GBP annual recurring revenue" })).toHaveTextContent("£0");
  });

  it("shows a completed plan with subscription downloads but no paid purchase order", async () => {
    mockAnalyticsResponse.data.subscriptionPlanBreakdown = [
      { name: "Starter", currency: "USD", orders: 0, revenue: 0, purchaseActivityCount: 4, recordedPurchaseAmount: 1196 },
      { name: "Starter", currency: "INR", orders: 0, revenue: 0, purchaseActivityCount: 1, recordedPurchaseAmount: 299 },
      { name: "Personal", currency: "INR", orders: 0, revenue: 0, purchaseActivityCount: 5, recordedPurchaseAmount: 4 },
      { name: "Personal", currency: "USD", orders: 0, revenue: 0, purchaseActivityCount: 2, recordedPurchaseAmount: 2 },
      { name: "Personal", currency: "EUR", orders: 0, revenue: 0, purchaseActivityCount: 1, recordedPurchaseAmount: 1 }
    ];
    mockAnalyticsResponse.data.subscriptionPlanCollectionDownloads = [
      {
        name: "Starter",
        collection: "Photos",
        downloads: 5,
        estimatedValues: [
          { currency: "INR", amount: 10 },
          { currency: "USD", amount: 15 },
          { currency: "EUR", amount: 20 }
        ]
      }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Revenue by Subscription. Show revenue details." }));

    const dialog = screen.getByRole("dialog", { name: "Revenue by Subscription" });
    const purchaseActivity = within(dialog).getByRole("table", {
      name: "Unverified subscription purchase activity by plan and currency"
    });
    expect(within(purchaseActivity).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Subscription plan",
      "Orders",
      "INR",
      "USD",
      "EUR",
      "GBP"
    ]);
    const personalActivityRow = within(purchaseActivity).getByRole("row", { name: /^Personal/ });
    expect(within(personalActivityRow).getByRole("cell", { name: "8" })).toBeInTheDocument();
    expect(within(personalActivityRow).getByRole("cell", { name: "₹4" })).toBeInTheDocument();
    expect(within(personalActivityRow).getByRole("cell", { name: "$2" })).toBeInTheDocument();
    expect(within(personalActivityRow).getByRole("cell", { name: "€1" })).toBeInTheDocument();
    const starterActivityRow = within(purchaseActivity).getByRole("row", { name: /^Starter/ });
    expect(within(starterActivityRow).getByRole("cell", { name: "5" })).toBeInTheDocument();
    expect(within(starterActivityRow).getByRole("cell", { name: "₹299" })).toBeInTheDocument();
    expect(within(starterActivityRow).getByRole("cell", { name: "$1,196" })).toBeInTheDocument();
    expect(within(purchaseActivity).getByRole("rowheader", { name: "Total orders" })).toBeInTheDocument();
    expect(purchaseActivity.closest(".gfx-analytics__category-revenue-table-scroll")).toHaveStyle({ overflowX: "auto" });
    const planTable = within(dialog).getByRole("table", { name: "Revenue by Subscription Plan by currency" });
    const starterRow = within(planTable).getByRole("row", { name: /Starter 0/ });
    expect(starterRow).toHaveTextContent("$0");
    expect(within(starterRow).getByRole("cell", { name: "5" })).toBeInTheDocument();
    fireEvent.click(within(starterRow).getByRole("button", { name: "Starter" }));

    const starterDownloads = within(planTable).getByRole("table", {
      name: "Subscription downloads and estimated value by collection for Starter"
    });
    expect(within(starterDownloads).getByRole("row", { name: /^Photos/ })).toHaveTextContent("5");
    expect(within(starterDownloads).getByRole("row", { name: /^Photos/ })).toHaveTextContent("$15");
  });

  it("exports the visible revenue breakdown table with its currency totals", async () => {
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:contributor-revenue");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
      fireEvent.click(screen.getByRole("button", { name: "Revenue by Contributor. Show revenue details." }));
      fireEvent.click(screen.getByRole("button", { name: "Export Revenue by Contributor table as CSV" }));

      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Date range","Last 30 days"');
      expect(csv).toContain('"Contributor","INR","USD","EUR","GBP"');
      expect(csv).toContain('"Ava Stone","₹1,000","$25","€0","£0"');
      expect(csv).toContain('"Total","₹1,500","$25","€0","£0"');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:contributor-revenue"));
    } finally {
      anchorClick.mockRestore();
      if (originalCreateObjectURL) {
        Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
      } else {
        delete window.URL.createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
      } else {
        delete window.URL.revokeObjectURL;
      }
    }
  });

  it("includes state/province revenue in the country CSV export", async () => {
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:country-revenue");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
      fireEvent.click(screen.getByRole("button", { name: "Revenue by Country. Show revenue details." }));
      fireEvent.click(screen.getByRole("button", { name: "Export Revenue by Country table as CSV" }));

      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Country","State/Province","Orders","INR","USD","EUR","GBP"');
      expect(csv).toContain('"India","","3","₹2,500","$0","€0","£0"');
      expect(csv).toContain('"India","Punjab","1","₹1,000","$0","€0","£0"');
      expect(csv).toContain('"India","Gujarat","2","₹1,500","$0","€0","£0"');
      expect(csv).toContain('"Total","","11","₹2,500","$75","€0","£0"');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:country-revenue"));
    } finally {
      anchorClick.mockRestore();
      if (originalCreateObjectURL) {
        Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
      } else {
        delete window.URL.createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
      } else {
        delete window.URL.revokeObjectURL;
      }
    }
  });

  it("filters only the category popup by a custom date range", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Revenue by Category. Show revenue for all categories."
    }));

    const dashboardRange = screen.getByRole("combobox", { name: "Date range" });
    expect(dashboardRange).toHaveValue("30d");
    fireEvent.change(screen.getByRole("combobox", { name: "Category revenue date range" }), {
      target: { value: "custom" }
    });

    fireEvent.click(screen.getByRole("button", { name: "From date" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "From calendar" })).getByRole("button", { name: "Today" }));
    fireEvent.click(screen.getByRole("button", { name: "To date" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "To calendar" })).getByRole("button", { name: "Today" }));

    const today = getIndiaDateKey();
    await waitFor(() => {
      expect(axios.get.mock.calls.some(([url]) => (
        url.includes(`range=custom&from=${today}&to=${today}`)
      ))).toBe(true);
    });
    expect(dashboardRange).toHaveValue("30d");
    expect(screen.getByRole("dialog", { name: "Revenue by Category and Currency" })).toBeInTheDocument();
  });

  it("shares the category date range between its card and popup without changing dashboard filters", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));

    const categoryCard = await screen.findByRole("button", {
      name: "Revenue by Category. Show revenue for all categories."
    });
    const cardDateRange = within(categoryCard).getByRole("combobox", { name: "Revenue by Category date range" });
    const dashboardDateRange = screen.getByRole("combobox", { name: "Date range" });
    expect(cardDateRange).toHaveValue("30d");
    expect(dashboardDateRange).toHaveValue("30d");

    fireEvent.change(cardDateRange, { target: { value: "today" } });
    await waitFor(() => {
      expect(axios.get.mock.calls.some(([url]) => url.includes("range=today"))).toBe(true);
    });
    expect(categoryCard).toHaveAttribute("aria-expanded", "false");
    expect(dashboardDateRange).toHaveValue("30d");

    fireEvent.click(categoryCard);
    expect(screen.getByRole("dialog", { name: "Revenue by Category and Currency" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Category revenue date range" })).toHaveValue("today");
  });

  it("exports the visible category revenue table as CSV", async () => {
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:category-revenue");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Revenue Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", {
        name: "Revenue by Category. Show revenue for all categories."
      }));
      fireEvent.click(screen.getByRole("button", { name: "Export category revenue table as CSV" }));

      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Date range","Last 30 days"');
      expect(csv).toContain('"Category type","Primary"');
      expect(csv).toContain('"Category","INR","USD","EUR","GBP"');
      expect(csv).toContain('"Backgrounds","₹250","$5","€0","£0"');
      expect(csv).toContain('"Total","₹350","$5","€0","£0"');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:category-revenue"));
    } finally {
      anchorClick.mockRestore();
      if (originalCreateObjectURL) {
        Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
      } else {
        delete window.URL.createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
      } else {
        delete window.URL.revokeObjectURL;
      }
    }
  });

  it("keeps the dashboard available when the API omits category currency details", async () => {
    const legacyResponse = {
      ...mockAnalyticsResponse,
      data: { ...mockAnalyticsResponse.data }
    };
    delete legacyResponse.data.categoryCurrencyBreakdown;
    axios.get.mockResolvedValueOnce(legacyResponse);

    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Enterprise Analytics & BI Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Unable to load analytics data right now.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revenue Analytics", exact: true }));
    const categoryCard = await screen.findByRole("button", {
      name: "Revenue by Category. Show revenue for all categories."
    });
    expect(categoryCard).toHaveTextContent("Unavailable");

    fireEvent.click(categoryCard);
    expect(screen.getByRole("dialog", { name: "Revenue by Category and Currency" })).toHaveTextContent(
      "Category-level currency details are unavailable from the current analytics API."
    );
  });

  it("groups geography by country and paginates after 20 countries", async () => {
    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(within(geoPanel).getByText("India", { selector: "strong" })).toBeInTheDocument();
    expect(within(geoPanel).getByText("Orders")).toBeInTheDocument();
    expect(within(geoPanel).getByText("30")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Karnataka (20), Maharashtra (10)")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Bengaluru (20), Mumbai (10)")).toBeInTheDocument();
    expect(within(geoPanel).queryByText("Country 20")).not.toBeInTheDocument();

    fireEvent.click(within(geoPanel).getByRole("button", { name: "Next" }));
    expect(within(geoPanel).getByText("Country 20")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("keeps order counts on the executive Geo Reach card and shows revenue currencies in other sections", async () => {
    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(within(geoPanel).getByText("Orders")).toBeInTheDocument();
    expect(within(geoPanel).getByText("30")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revenue Analytics", exact: true }));

    await waitFor(() => {
      expect(within(geoPanel).getByText("Revenue (INR)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (USD)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (EUR)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (GBP)")).toBeInTheDocument();
    });
    expect(within(geoPanel).getByText("₹2,500")).toBeInTheDocument();
    expect(within(geoPanel).queryByText("Orders")).not.toBeInTheDocument();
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

  it("opens the Visitor logs section and displays date-wise visits", async () => {
    axios.get.mockImplementation((url) => (
      url.includes("/admin/visitor-logs/summary/urls")
        ? Promise.resolve({
          data: {
            urls: [{
              url: "http://localhost:3000/",
              visits: 5,
              firstVisitedAt: "2026-12-13T04:00:00.000Z",
              lastVisitedAt: "2026-12-13T05:00:00.000Z"
            }],
            total: 1
          }
        })
        : url.includes("/admin/visitor-logs/2026-12-13")
        ? Promise.resolve({
          data: {
            date: "2026-12-13",
            logs: [{
              visitedAt: "2026-12-13T04:00:00.000Z",
              visitedUrl: "http://localhost:3000/",
              visitCount: 2
            }],
            totalVisits: 1,
            page: 1,
            pageSize: 100
          }
        })
        : url.includes("/admin/visitor-logs")
        ? Promise.resolve({
          data: {
            rows: [
              { date: "2026-12-13", visits: 5, previousVisits: 4 },
              { date: "2026-12-12", visits: 4, previousVisits: 3 }
            ],
            totalVisits: 5,
            totalUniqueUrls: 3,
            totalUniqueVisitors: 4,
            totalMonths: 1,
            page: 1,
            pageSize: 100
          }
        })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Visitor logs" }));

    const visitorLogs = await screen.findByRole("region", { name: "Visitor logs" });
    expect(within(visitorLogs).getByLabelText("Visitor log summary")).toBeInTheDocument();
    expect(within(visitorLogs).getByText("Total visits")).toBeInTheDocument();
    expect(within(visitorLogs).getByText("Total unique URL")).toBeInTheDocument();
    fireEvent.click(within(visitorLogs).getByRole("button", { name: /Total unique URL/i }));
    const urlDialog = await screen.findByRole("dialog", { name: "Unique visited URLs" });
    expect(within(urlDialog).getByText("Unique visited URLs")).toBeInTheDocument();
    expect(within(urlDialog).getByRole("button", { name: "Export unique visited URLs CSV" })).toBeInTheDocument();
    fireEvent.click(within(urlDialog).getByRole("button", { name: "Close unique URLs" }));
    expect(within(visitorLogs).getByText("Total unique visitors")).toBeInTheDocument();
    expect(within(visitorLogs).getAllByText("Visits")).toHaveLength(2);
    expect(within(visitorLogs).getByText("Today")).toBeInTheDocument();
    expect(within(visitorLogs).getByText("Yesterday")).toBeInTheDocument();
    expect(within(visitorLogs).getByLabelText("Grew 25.00 percent compared with previous date")).toBeInTheDocument();
    expect(within(visitorLogs).getByLabelText("Grew 33.33 percent compared with previous date")).toBeInTheDocument();
    expect(within(visitorLogs).getAllByLabelText("5 visits")).toHaveLength(2);
    fireEvent.click(within(visitorLogs).getByRole("button", {
      name: "Show visits for today, 5 visits"
    }));
    const dialog = await screen.findByRole("dialog", { name: "Visitor logs for 13-Dec-2026" });
    expect(within(dialog).getByRole("button", { name: "Export visitor logs CSV" })).toBeInTheDocument();
    expect(within(dialog).getByText("Sr No")).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Time (IST)" })).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(within(dialog).getByRole("button", { name: "Visit Count" }));
    expect(within(dialog).getByRole("columnheader", { name: "Visit Count" })).toHaveAttribute("aria-sort", "ascending");
    expect(within(dialog).getAllByText("13-Dec-2026")).toHaveLength(2);
    expect(within(dialog).getByText(/AM|PM/)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "http://localhost:3000/" })).toBeInTheDocument();
    expect(within(dialog).getByText("2")).toBeInTheDocument();
    expect(within(dialog).getByText("Visits")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search visited URLs" }), {
      target: { value: "explore" }
    });
    await waitFor(() => {
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining("/admin/visitor-logs/2026-12-13?page=1&search=explore"),
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: expect.any(String) }) })
      );
    });
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("/admin/visitor-logs?page=1&range=30d"),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: expect.any(String) }) })
    );
  });

  it("exports visitor detail logs from every page", async () => {
    const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectURL = jest.fn(() => "blob:visitor-logs");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: jest.fn() });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const firstPageLogs = Array.from({ length: 100 }, (_, index) => ({
      visitedAt: new Date(Date.UTC(2026, 11, 13, 4, index)).toISOString(),
      visitedUrl: `https://example.com/log-${index + 1}`,
      visitCount: index + 1
    }));

    axios.get.mockImplementation((url) => {
      if (url.includes("/admin/visitor-logs/2026-12-13?")) {
        const page = new URL(url, "http://localhost").searchParams.get("page");
        return Promise.resolve({
          data: {
            date: "2026-12-13",
            logs: page === "2"
              ? [{
                visitedAt: "2026-12-13T06:00:00.000Z",
                visitedUrl: "https://example.com/final-page-log",
                visitCount: 101
              }]
              : firstPageLogs,
            totalVisits: 101,
            page: Number(page),
            pageSize: 100
          }
        });
      }
      if (url.includes("/admin/visitor-logs?")) {
        return Promise.resolve({
          data: {
            rows: [{ date: "2026-12-13", visits: 101, previousVisits: 100 }],
            totalVisits: 101,
            totalUniqueUrls: 101,
            totalUniqueVisitors: 101,
            totalMonths: 1,
            page: 1,
            pageSize: 100
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Visitor logs" }));
      fireEvent.click(await screen.findByRole("button", { name: "Show visits for today, 101 visits" }));
      const dialog = await screen.findByRole("dialog", { name: "Visitor logs for 13-Dec-2026" });
      await waitFor(() => {
        expect(within(dialog).getByRole("button", { name: "Export visitor logs CSV" })).toBeEnabled();
      });

      fireEvent.click(within(dialog).getByRole("button", { name: "Export visitor logs CSV" }));

      await waitFor(() => expect(anchorClick).toHaveBeenCalled());
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining("/admin/visitor-logs/2026-12-13?page=2"),
        expect.any(Object)
      );
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain("https://example.com/final-page-log");
      expect(csv).toContain("101,13-Dec-2026");
    } finally {
      anchorClick.mockRestore();
      if (originalCreateObjectURL) Object.defineProperty(URL, "createObjectURL", originalCreateObjectURL);
      else delete URL.createObjectURL;
      if (originalRevokeObjectURL) Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectURL);
      else delete URL.revokeObjectURL;
    }
  });

  it("restores the selected sidebar section on reload but starts at the top after navigation", async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window.performance, "getEntriesByType");
    const originalPath = window.location.pathname;
    let navigationType = "navigate";
    window.history.replaceState({}, "", "/admin/analytics");
    Object.defineProperty(window.performance, "getEntriesByType", {
      configurable: true,
      value: () => [{ type: navigationType }]
    });

    try {
      const initialPage = render(<AdminAnalyticsPage />);
      await screen.findByText("Average Order Value");
      fireEvent.click(screen.getByRole("button", { name: "Revenue Analytics" }));
      expect(screen.getByRole("button", { name: "Revenue Analytics" })).toHaveClass("is-active");
      initialPage.unmount();

      navigationType = "reload";
      const refreshedPage = render(<AdminAnalyticsPage />);
      expect(screen.getByRole("button", { name: "Revenue Analytics" })).toHaveClass("is-active");

      window.history.pushState({}, "", "/profile");
      refreshedPage.unmount();
      window.history.pushState({}, "", "/admin/analytics");
      const navigatedPage = render(<AdminAnalyticsPage />);
      expect(screen.getByRole("button", { name: "Executive Dashboard" })).toHaveClass("is-active");
      navigatedPage.unmount();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window.performance, "getEntriesByType", originalDescriptor);
      } else {
        delete window.performance.getEntriesByType;
      }
      window.history.replaceState({}, "", originalPath);
    }
  });

  it("renders executive KPI cards and revenue analytics metric groups when the sidebar is clicked", async () => {
    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Average Order Value")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /revenue analytics/i }));

    expect(await screen.findByText("Revenue")).toBeInTheDocument();
    const revenueCard = screen.getByText("Revenue").closest(".gfx-analytics__metric-card");
    const revenueTimeRange = screen.getByRole("combobox", { name: "Revenue time range" });
    expect(revenueTimeRange).toHaveValue("currentHour");
    const revenueCurrencyTotals = within(revenueCard).getByRole("list", { name: "Revenue currency totals" });
    expect(within(revenueCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹300");
    fireEvent.change(revenueTimeRange, { target: { value: "last60Minutes" } });
    expect(revenueTimeRange).toHaveValue("last60Minutes");
    expect(within(revenueCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹225");
    const revenueByDayCard = screen.getByText("Revenue by Day").closest(".gfx-analytics__metric-card");
    const dailyCurrencyTotals = within(revenueByDayCard).getByRole("list", { name: "Revenue by Day currency totals" });
    expect(within(dailyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹1,000");
    expect(within(revenueByDayCard).getByText("Revenue recorded today")).toBeInTheDocument();
    const dailyRevenueTimeRange = within(revenueByDayCard).getByRole("combobox", { name: "Daily revenue time range" });
    expect(dailyRevenueTimeRange).toHaveValue("today");
    fireEvent.change(dailyRevenueTimeRange, { target: { value: "last24Hours" } });
    expect(dailyRevenueTimeRange).toHaveValue("last24Hours");
    expect(within(dailyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹7,000");
    expect(within(revenueByDayCard).getByText("Revenue recorded in the last 24 hours")).toBeInTheDocument();
    const revenueByWeekCard = screen.getByText("Revenue by Week").closest(".gfx-analytics__metric-card");
    const weeklyRevenueTimeRange = within(revenueByWeekCard).getByRole("combobox", { name: "Weekly revenue time range" });
    expect(weeklyRevenueTimeRange).toHaveValue("thisWeek");
    const weeklyCurrencyTotals = within(revenueByWeekCard).getByRole("list", { name: "Revenue by Week currency totals" });
    expect(within(weeklyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹2,100");
    fireEvent.change(weeklyRevenueTimeRange, { target: { value: "lastWeek" } });
    expect(weeklyRevenueTimeRange).toHaveValue("lastWeek");
    expect(within(weeklyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹6,000");
    expect(within(revenueByWeekCard).getByText("Revenue from last Monday through Sunday")).toBeInTheDocument();
    const revenueByMonthCard = screen.getByText("Revenue by Month").closest(".gfx-analytics__metric-card");
    const monthlyRevenueTimeRange = within(revenueByMonthCard).getByRole("combobox", { name: "Monthly revenue time range" });
    expect(monthlyRevenueTimeRange).toHaveValue("thisMonth");
    const monthlyCurrencyTotals = within(revenueByMonthCard).getByRole("list", { name: "Revenue by Month currency totals" });
    expect(within(monthlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹3,000");
    const [currentYear, currentMonth] = getIndiaDateKey().split("-").map(Number);
    const monthSubtitle = (offset) => {
      const monthDate = new Date(Date.UTC(currentYear, currentMonth - 1 + offset, 1));
      const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(monthDate);
      return `Revenue for ${monthName}'${String(monthDate.getUTCFullYear()).slice(-2)}`;
    };
    expect(within(revenueByMonthCard).getByText(monthSubtitle(0))).toBeInTheDocument();
    fireEvent.change(monthlyRevenueTimeRange, { target: { value: "lastMonth" } });
    expect(monthlyRevenueTimeRange).toHaveValue("lastMonth");
    expect(within(monthlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR₹4,200");
    expect(within(revenueByMonthCard).getByText(monthSubtitle(-1))).toBeInTheDocument();
    const revenueByQuarterCard = screen.getByText("Revenue by Quarter").closest(".gfx-analytics__metric-card");
    const quarterlyRevenueTimeRange = within(revenueByQuarterCard).getByRole("combobox", { name: "Quarterly revenue time range" });
    expect(quarterlyRevenueTimeRange).toHaveValue("thisQuarter");
    const quarterlyCurrencyTotals = within(revenueByQuarterCard).getByRole("list", { name: "Revenue by Quarter currency totals" });
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")).toHaveLength(4);
    expect(quarterlyCurrencyTotals).toHaveStyle({ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" });
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("INR");
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("7,800");
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")[1]).toHaveTextContent("USD$10,800");
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")[1]).toHaveStyle({ justifyContent: "flex-end" });
    expect(revenueByQuarterCard).toHaveStyle({ height: "125px" });
    expect(quarterlyCurrencyTotals).toHaveStyle({ overflowY: "scroll" });
    const quarterSubtitle = (offset) => {
      const currentQuarter = Math.floor(((currentMonth + 8) % 12) / 3) + 1;
      const fiscalYearStart = currentMonth >= 4 ? currentYear : currentYear - 1;
      const quarterStart = new Date(Date.UTC(fiscalYearStart, 3 + (currentQuarter - 1) * 3 + offset * 3, 1));
      const quarterEnd = new Date(Date.UTC(quarterStart.getUTCFullYear(), quarterStart.getUTCMonth() + 2, 1));
      const quarterNumber = (Math.floor((quarterStart.getUTCMonth() + 9) / 3) % 4) + 1;
      const formatMonth = (date) => new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
      return `Revenue for Q${quarterNumber} (${formatMonth(quarterStart)}-${formatMonth(quarterEnd)} '${String(quarterEnd.getUTCFullYear()).slice(-2)})`;
    };
    expect(within(revenueByQuarterCard).getByText(quarterSubtitle(0))).toBeInTheDocument();
    fireEvent.change(quarterlyRevenueTimeRange, { target: { value: "lastQuarter" } });
    expect(quarterlyRevenueTimeRange).toHaveValue("lastQuarter");
    expect(within(quarterlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("6,800");
    expect(within(revenueByQuarterCard).getByText(quarterSubtitle(-1))).toBeInTheDocument();
    const revenueByYearCard = screen.getByText("Revenue by Year").closest(".gfx-analytics__metric-card");
    const yearlyRevenueTimeRange = within(revenueByYearCard).getByRole("combobox", { name: "Yearly revenue time range" });
    expect(yearlyRevenueTimeRange).toHaveValue("thisYear");
    const yearlyCurrencyTotals = within(revenueByYearCard).getByRole("list", { name: "Revenue by Year currency totals" });
    expect(within(yearlyCurrencyTotals).getAllByRole("listitem")).toHaveLength(4);
    expect(within(yearlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("56,000");
    expect(within(revenueByYearCard).getByText(/Revenue from 1 Apr'\d{2} through today/)).toBeInTheDocument();
    fireEvent.change(yearlyRevenueTimeRange, { target: { value: "lastYear" } });
    expect(yearlyRevenueTimeRange).toHaveValue("lastYear");
    expect(within(yearlyCurrencyTotals).getAllByRole("listitem")[0]).toHaveTextContent("10,000");
    expect(within(revenueByYearCard).getByText(/Revenue from 1 Apr'\d{2} through 31 Mar'\d{2}/)).toBeInTheDocument();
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

    const activeCustomerCard = await screen.findByText("Active Customers");
    await waitFor(() => expect(within(activeCustomerCard.closest(".gfx-analytics__kpi")).getByLabelText("84")).toBeInTheDocument());
    const activeCustomers = within(activeCustomerCard.closest(".gfx-analytics__kpi")).getByLabelText("84");
    expect(activeCustomers).toHaveTextContent("0");

    const runAnimationFrames = (timestamp) => {
      queuedFrames.splice(0).forEach((callback) => callback(timestamp));
    };
    act(() => runAnimationFrames(0));
    act(() => runAnimationFrames(600));
    expect(activeCustomers).not.toHaveTextContent("0");
    expect(activeCustomers).not.toHaveTextContent("84");

    act(() => runAnimationFrames(1200));
    expect(activeCustomers).toHaveTextContent("84");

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

  it("shows recurring revenue as the active or quota-completed subscription run rate", async () => {
    render(<AdminAnalyticsPage />);

    const monthlyValues = await screen.findByRole("list", { name: "Monthly Recurring Revenue by currency" });
    expect(within(monthlyValues).getByRole("listitem", { name: "USD monthly recurring revenue" })).toHaveTextContent("$9,180");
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
