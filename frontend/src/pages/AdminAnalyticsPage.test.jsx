import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminAnalyticsPage from "./AdminAnalyticsPage";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { getIndiaDateKey } from "../utils/indiaTime";

const mockReportResource = jest.fn();
let mockAnalyticsResponse;
jest.mock("axios");
jest.mock("../components/Pagination", () => function MockPagination({
  currentPage,
  totalPages,
  totalImages,
  setCurrentPage,
  totalLabel = "Total Assets",
  className,
}) {
  if (className === "gfx-analytics__visitor-logs-pagination") {
    return (
      <nav aria-label="Visitor logs pages">
        <span>Page {currentPage} of {totalPages}</span>
        <button type="button" onClick={() => setCurrentPage(currentPage + 1)}>Next</button>
      </nav>
    );
  }
  return (
    <nav aria-label="Pagination">
      <button type="button" disabled={currentPage === 1} onClick={() => setCurrentPage(1)}>First</button>
      <button type="button" disabled={currentPage === 1} onClick={() => setCurrentPage(currentPage - 1)}>Previous</button>
      {Array.from({ length: totalPages }, (_, index) => (
        <button type="button" key={index + 1} onClick={() => setCurrentPage(index + 1)}>{index + 1}</button>
      ))}
      <button type="button" disabled={currentPage === totalPages} onClick={() => setCurrentPage(currentPage + 1)}>Next</button>
      <button type="button" disabled={currentPage === totalPages} onClick={() => setCurrentPage(totalPages)}>Last</button>
      <span>Page {currentPage} of {totalPages}</span>
      <span>{totalLabel}: {totalImages}</span>
    </nav>
  );
});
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
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: jest.fn().mockReturnValue({ matches: true }),
    });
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
          purchaseFrequency: 2.5,
          uniquePurchasingCustomers: 44,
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
          totalCustomers: 100,
          oldCustomers: 93,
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
        highestValueOrders: [],
        revenueSeries: [],
        salesSeries: [],
        categoryBreakdown: [],
        categoryOrderBreakdown: [],
        categoryCurrencyBreakdown: [
          { category: "Backgrounds,Beauty", currency: "INR", revenue: 250, primaryOrders: 2, secondaryOrders: 2 },
          { category: "Backgrounds,Beauty", currency: "USD", revenue: 5, primaryOrders: 1, secondaryOrders: 1 },
          { category: "Beauty,Backgrounds", currency: "INR", revenue: 100, primaryOrders: 1, secondaryOrders: 1 }
        ],
        contributorBreakdown: [],
        approvedAssetContributorBreakdown: [],
        contributorCurrencyBreakdown: [
          { name: "Ava Stone", currency: "INR", revenue: 1000, orders: 2 },
          { name: "Ava Stone", currency: "USD", revenue: 25, orders: 1 },
          { name: "Zane Fox", currency: "INR", revenue: 500, orders: 1 }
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
        collectionOrderBreakdown: [],
        customerBreakdown: [],
        customerCurrencyBreakdown: [],
        repeatPurchaseBreakdown: [],
        repeatPurchaseBreakdownComplete: false,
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
          { name: "INR", customerLifetimeValue: 12500, lifetimeRevenue: 25000, lifetimeOrders: 5, lifetimeUniqueCustomers: 2, averageLifespanYears: 2 },
          { name: "USD", customerLifetimeValue: 250, lifetimeRevenue: 500, lifetimeOrders: 4, lifetimeUniqueCustomers: 2, averageLifespanYears: 1 },
          { name: "EUR", customerLifetimeValue: 0, lifetimeRevenue: 0, lifetimeOrders: 0, lifetimeUniqueCustomers: 0, averageLifespanYears: 0 },
          { name: "GBP", customerLifetimeValue: 50, lifetimeRevenue: 100, lifetimeOrders: 2, lifetimeUniqueCustomers: 2, averageLifespanYears: 1 }
        ],
        periodOrderMetrics: periodOrderMetricsFixture,
        periodDateRanges: periodDateRangesFixture,
        selectedDateRange: { startDate: "2026-11-08", endDate: "2026-12-08" },
        salesComparison: {
          previousTotalOrders: 100,
          previousNewCustomers: 5,
          previousAverageBasketSize: 1.12,
          previousRepeatPurchaseRate: 18,
          previousAverageOrderValueByCurrency: {
            INR: { averageOrderValue: 500, completedOrders: 1 },
            USD: { averageOrderValue: 2000, completedOrders: 1 },
            EUR: { averageOrderValue: 0, completedOrders: 0 },
            GBP: { averageOrderValue: 0, completedOrders: 0 }
          },
          previousSubscriptionOrderCount: 0,
          previousHighestValueOrder: null,
          previousLowestValueOrder: null,
          previousDateRange: { startDate: "2026-10-08", endDate: "2026-11-07" }
        },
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

  it("shows Customer Growth percentage against the immediately previous range", async () => {
    mockAnalyticsResponse.data.summary.newCustomers = 7;
    mockAnalyticsResponse.data.salesComparison.previousNewCustomers = 5;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Customer Growth")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("↑ 40.00%")).toBeInTheDocument();
    expect(within(card).getByText(/7 new customer accounts/)).toBeInTheDocument();
  });

  it("shows Customer Degrowth in red", async () => {
    mockAnalyticsResponse.data.summary.newCustomers = 3;
    mockAnalyticsResponse.data.salesComparison.previousNewCustomers = 5;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Customer Growth")).closest(".gfx-analytics__metric-card");
    const degrowth = within(card).getByText("↓ 40.00%");
    expect(degrowth).toBeInTheDocument();
    expect(degrowth).toHaveStyle({ color: "#dc2626" });
  });

  it("opens Returning Customers formula details from Customer Analytics", async () => {
    mockAnalyticsResponse.data.summary.repeatPurchaseRate = 50;
    mockAnalyticsResponse.data.repeatPurchaseBreakdown = [
      { name: "Repeat Buyer", orders: 3 },
      { name: "One-time Buyer", orders: 1 }
    ];
    mockAnalyticsResponse.data.repeatPurchaseBreakdownComplete = true;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Returning Customers. Show repeat customer details."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Repeat Purchase Rate details" });
    const table = within(dialog).getByRole("table", {
      name: "Repeat purchase formula by customer"
    });
    expect(within(table).getByRole("columnheader", { name: "Customer" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Sr No." })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Sort by Sr No. ascending" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Sort by Customer ascending" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Sort by Customer completed orders ascending" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Sort by Formula ascending" })).toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "Sort by Customer completed orders ascending" }));
    expect(within(table).getByRole("button", { name: "Sort by Customer completed orders descending" })).toBeInTheDocument();
    expect(within(table).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "cust6",
      "asxc",
      "cust1",
      "Total"
    ]);
    expect(within(table).getByRole("columnheader", { name: "Completed orders" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Repeat customer" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Formula" })).toBeInTheDocument();
    expect(within(dialog).getByText(/1 repeat customer ÷ 2 total customers × 100 = 50.00%/)).toBeInTheDocument();
  });

  it("shows Purchase Frequency using completed orders divided by unique purchasing customers", async () => {
    mockAnalyticsResponse.data.summary.completedOrders = 10;
    mockAnalyticsResponse.data.summary.uniquePurchasingCustomers = 4;
    mockAnalyticsResponse.data.summary.purchaseFrequency = 2.5;
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Purchase Frequency")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("2.50 orders/customer")).toBeInTheDocument();
    expect(within(card).getByText("Total Number of Orders / Total Unique Customers")).toBeInTheDocument();
  });

  it("opens Purchase Frequency formula details per customer", async () => {
    mockAnalyticsResponse.data.summary.completedOrders = 10;
    mockAnalyticsResponse.data.summary.uniquePurchasingCustomers = 4;
    mockAnalyticsResponse.data.summary.purchaseFrequency = 2.5;
    mockAnalyticsResponse.data.repeatPurchaseBreakdown = [
      { name: "Buyer One", orders: 6 },
      { name: "Buyer Two", orders: 4 }
    ];
    mockAnalyticsResponse.data.repeatPurchaseBreakdownComplete = true;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Purchase Frequency. Show customer frequency formula."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Purchase Frequency details" });
    const table = within(dialog).getByRole("table", {
      name: "Purchase Frequency formula by customer"
    });
    expect(within(table).getByRole("columnheader", { name: "Customer" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Customer completed orders" })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Total completed orders" })).not.toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Total unique customers" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Formula" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /^1 Buyer One/ })).toHaveTextContent("6 ÷ 4 = 1.50");
    expect(within(table).getByRole("row", { name: /^— Total 10/ })).toHaveTextContent("10");
    expect(within(dialog).getByText(/10 ÷ 4 = 2.50 orders\/customer/)).toBeInTheDocument();
  });

  it("shows total customer accounts and accounts created before the selected range", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const totalCustomers = (await screen.findByText("Total Customers")).closest(".gfx-analytics__metric-card");
    const oldCustomers = screen.getByText("Old Customers").closest(".gfx-analytics__metric-card");

    expect(within(totalCustomers).getByText("100")).toBeInTheDocument();
    expect(within(oldCustomers).getByText("93")).toBeInTheDocument();
    expect(within(oldCustomers).getByText("Customer accounts created before selected range")).toBeInTheDocument();
  });

  it("opens customer account tables for new, total, and old customer cards", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/customer-accounts")) {
        const scope = new URL(String(url), "http://localhost").searchParams.get("scope");
        return Promise.resolve({
          data: {
            customers: [
              { userName: `${scope}-customer`, email: `${scope}@example.com`, createdAt: "2026-12-10T09:30:00.000Z", daysSinceCreated: 4, lastLoginAt: "2026-12-13T10:30:00.000Z" }
            ],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    for (const title of ["New Customers", "Total Customers", "Old Customers"]) {
      const card = await screen.findByRole("button", {
        name: `${title}. Show customer account details.`
      });
      fireEvent.click(card);

      const dialog = await screen.findByRole("dialog", { name: `${title} details` });
      expect(within(dialog).getByRole("table", {
        name: `${title} account details`
      })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", {
        name: `Export ${title} table as CSV`
      })).toBeEnabled();
      expect(within(dialog).getByRole("columnheader", { name: "Sr No." })).toBeInTheDocument();
      expect(within(dialog).getByRole("cell", { name: "1" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Sort by User name ascending" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Sort by Email ascending" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Sort by Account created ascending" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Sort by Days ascending" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Sort by Last login ascending" })).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole("button", { name: "Sort by User name ascending" }));
      expect(within(dialog).getByRole("button", { name: "Sort by User name descending" })).toBeInTheDocument();
      expect(within(dialog).getByRole("navigation", { name: "Pagination" })).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole("button", {
        name: `Close ${title} details`
      }));
    }
  });

  it("shows Customer Lifetime Value in separate currency symbols on the card", async () => {
    mockAnalyticsResponse.data.customerLifetimeMetrics = [
      { name: "USD", customerLifetimeValue: 42.46 },
      { name: "INR", customerLifetimeValue: 32.5 },
      { name: "EUR", customerLifetimeValue: 7.44 }
    ];
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));
    await screen.findByText("Customer acquisition, retention, segmentation, value, and retention risk insights.");

    const card = (await screen.findByText("Customer Lifetime Value")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByLabelText("USD Customer Lifetime Value")).toHaveTextContent("$42.46");
    expect(within(card).getByLabelText("INR Customer Lifetime Value")).toHaveTextContent("₹32.5");
    expect(within(card).getByLabelText("EUR Customer Lifetime Value")).toHaveTextContent("€7.44");
  });

  it("opens Customer Lifetime Value formula details", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Executive Dashboard", exact: true }));
    const card = (await screen.findByText("Customer Lifetime Value")).closest(".gfx-analytics__kpi");
    fireEvent.click(card);

    const dialog = await screen.findByRole("dialog", { name: "Customer Lifetime Value details" });
    const table = within(dialog).getByRole("table", {
      name: "Customer Lifetime Value formula by currency"
    });
    expect(within(table).getByRole("columnheader", { name: "Lifetime Revenue" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Unique Customers" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Formula" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /^INR/ })).toHaveTextContent("₹25,000");
  });

  it("opens Customer Lifetime Value formula details from Customer Analytics", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Customer Lifetime Value")).closest(".gfx-analytics__metric-card");
    fireEvent.click(card);

    expect(await screen.findByRole("dialog", {
      name: "Customer Lifetime Value details"
    })).toBeInTheDocument();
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
    expect(within(ordersSection).getByLabelText("11 assets by 4 customers")).toBeInTheDocument();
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
    expect(within(totalRevenueByCurrency).getByLabelText("€0")).toBeInTheDocument();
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
      const positiveGrowth = within(todaysOrdersSection).getByLabelText("↑ 25.00%");
      expect(positiveGrowth).toHaveStyle({ color: "#16a34a" });
      expect(within(todaysOrdersSection).getByLabelText("0.00%")).toHaveStyle({ color: "#16a34a" });
      expect(within(todaysOrdersSection).getAllByText("↓ -100.00%")).toHaveLength(2);
      expect(within(todaysOrdersSection).getByLabelText("↑ 0.00%")).toHaveStyle({ color: "#16a34a" });
    });
    expect(within(screen.getByRole("region", { name: "Today's Revenue by Currency" })).getByText("↑ 100.00%")).toBeInTheDocument();
    const weeklyRevenueSection = screen.getByRole("region", { name: "Weekly Revenue by Currency" });
    expect(within(weeklyRevenueSection).getByLabelText("↓ -87.14%")).toHaveStyle({ color: "#dc2626" });
    expect(within(screen.getByRole("region", { name: "Weekly Orders" })).getAllByText("↑ 50.00%")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Monthly Revenue by Currency" })).getByText("↓ -28.57%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Monthly Orders" })).getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Yearly Revenue by Currency" })).getByText("↑ 460.00%")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Yearly Orders" })).getAllByText("↑ 100.00%")).toHaveLength(2);
    expect(screen.queryByRole("region", { name: "Net Orders" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Executive Dashboard").length).toBeGreaterThan(0);
  });

  it("shows sales growth against the previous comparison period", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const salesTrend = (await screen.findByText("Sales Trend")).closest(".gfx-analytics__metric-card");
    const growth = within(salesTrend).getByLabelText("Growth of 24.00% from 100 orders");
    expect(growth).toHaveStyle({ color: "#16a34a" });
    expect(growth).toHaveTextContent("↑ 24.00%");
    expect(within(salesTrend).getByText("Compared with Oct 8 to Nov 7, 2026")).toBeInTheDocument();
    const basketSizeCard = (await screen.findByText("Average Basket Size")).closest(".gfx-analytics__metric-card");
    const basketGrowth = within(basketSizeCard).getByLabelText("Growth of 25.00% from 1.12 items");
    expect(basketGrowth).toHaveTextContent("↑ 25.00%");
    expect(within(basketSizeCard).getByText(/Compared with Oct 8 to Nov 7, 2026/)).toBeInTheDocument();
  });

  it("compares Repeat Purchase Rate with the previous selected period", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const repeatPurchaseCard = (await screen.findByText("Repeat Purchase Rate")).closest(".gfx-analytics__metric-card");
    expect(within(repeatPurchaseCard).getByLabelText("Growth of 25.00% from 18.00 repeat purchase rate"))
      .toHaveTextContent("↑ 25.00%");
    expect(within(repeatPurchaseCard).getByText(/Compared with Oct 8 to Nov 7, 2026/))
      .toBeInTheDocument();
  });

  it("opens a repeat-customer breakdown from the Repeat Purchase Rate card", async () => {
    mockAnalyticsResponse.data.summary.repeatPurchaseRate = 50;
    mockAnalyticsResponse.data.repeatPurchaseBreakdown = [
      { name: "Repeat Buyer", orders: 3 },
      { name: "One-time Buyer", orders: 1 }
    ];
    mockAnalyticsResponse.data.repeatPurchaseBreakdownComplete = true;
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    fireEvent.click(await screen.findByRole("button", {
      name: "Repeat Purchase Rate. Show repeat customer details."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Repeat Purchase Rate details" });
    expect(dialog.textContent.replace(/\s+/g, " "))
      .toContain("1 repeat customer ÷ 2 total customers × 100 = 50.00%");
    const customerTable = within(dialog).getByRole("table", {
      name: "Repeat purchase formula by customer"
    });
    expect(within(customerTable).getByRole("columnheader", { name: "Repeat buyers counted (1/0)" })).toBeInTheDocument();
    expect(within(customerTable).getByRole("columnheader", { name: "All eligible customers" })).toBeInTheDocument();
    expect(within(customerTable).getByRole("columnheader", { name: "Percent conversion (×100)" })).toBeInTheDocument();
    expect(within(customerTable).getByRole("columnheader", { name: "Formula" })).toBeInTheDocument();
    expect(within(dialog).getByText(/A customer counts as 1 repeat buyer/)).toBeInTheDocument();
    const repeatBuyerRow = within(customerTable).getByRole("row", { name: /^Repeat Buyer/ });
    expect(within(repeatBuyerRow).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["3", "Yes", "1", "2", "100", "1 ÷ 2 × 100 = 50.00%", "50.00%"]);
    const oneTimeBuyerRow = within(customerTable).getByRole("row", { name: /^One-time Buyer/ });
    expect(within(oneTimeBuyerRow).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["1", "No", "0", "2", "100", "0 ÷ 2 × 100 = 0.00%", "0.00%"]);
    const totalRow = within(customerTable).getByRole("row", { name: /^Total/ });
    expect(within(totalRow).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["4", "—", "1", "2", "100", "1 ÷ 2 × 100 = 50.00%", "50.00%"]);

    fireEvent.click(within(customerTable).getByRole("button", {
      name: "Sort by Completed orders ascending"
    }));
    expect(within(customerTable).getByRole("columnheader", { name: "Completed orders" }))
      .toHaveAttribute("aria-sort", "ascending");
    expect(within(customerTable).getAllByRole("row")[1]).toHaveTextContent("One-time Buyer");
    fireEvent.click(within(customerTable).getByRole("button", {
      name: "Sort by Completed orders descending"
    }));
    expect(within(customerTable).getByRole("columnheader", { name: "Completed orders" }))
      .toHaveAttribute("aria-sort", "descending");
    expect(within(customerTable).getAllByRole("row")[1]).toHaveTextContent("Repeat Buyer");

    fireEvent.click(within(dialog).getByRole("button", {
      name: "Close Repeat Purchase Rate details"
    }));
    expect(screen.getByRole("button", {
      name: "Repeat Purchase Rate. Show repeat customer details."
    })).toHaveFocus();
  });

  it("filters Repeat Purchase Rate details by date range and exports the table as CSV", async () => {
    mockAnalyticsResponse.data.summary.repeatPurchaseRate = 50;
    mockAnalyticsResponse.data.repeatPurchaseBreakdown = [
      { name: "Repeat Buyer", orders: 3 },
      { name: "One-time Buyer", orders: 1 }
    ];
    mockAnalyticsResponse.data.repeatPurchaseBreakdownComplete = true;
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:repeat-purchase-rate");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", {
        name: "Repeat Purchase Rate. Show repeat customer details."
      }));

      const dialog = await screen.findByRole("dialog", { name: "Repeat Purchase Rate details" });
      fireEvent.change(within(dialog).getByRole("combobox", { name: "Repeat Purchase Rate date range" }), {
        target: { value: "7d" }
      });

      await waitFor(() => {
        expect(axios.get).toHaveBeenCalledWith(
          expect.stringContaining("range=7d"),
          expect.objectContaining({ headers: expect.any(Object) })
        );
        expect(within(dialog).getByRole("table", { name: "Repeat purchase formula by customer" }))
          .toBeInTheDocument();
      });

      fireEvent.click(within(dialog).getByRole("button", {
        name: "Export Repeat Purchase Rate details as CSV"
      }));
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Date range","Last 7 days"');
      expect(csv).toContain('"Repeat Buyer","3","Yes","1","2","100","1 ÷ 2 × 100 = 50.00%","50.00%"');
      expect(csv).toContain('"Total","4","—","1","2","100","1 ÷ 2 × 100 = 50.00%","50.00%"');
      expect(within(dialog).getByRole("status")).toHaveTextContent("CSV download started.");
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:repeat-purchase-rate"));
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

  it("shows Average Order Value separately for every currency", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const averageOrderValues = await screen.findByRole("list", { name: "Average Order Value currency totals" });
    expect(averageOrderValues.closest(".gfx-analytics__metric-card")).toHaveStyle({ height: "125px" });
    const currencyValues = within(averageOrderValues).getAllByRole("listitem");
    expect(currencyValues).toHaveLength(4);
    expect(currencyValues[0]).toHaveTextContent("INR");
    expect(currencyValues[0]).toHaveTextContent("₹1,000");
    expect(currencyValues[1]).toHaveTextContent("USD");
    expect(currencyValues[1]).toHaveTextContent("$1,000");
    expect(currencyValues[2]).toHaveTextContent("EUR");
    expect(currencyValues[2]).toHaveTextContent("€0");
    expect(within(currencyValues[0]).getByLabelText("Growth of 100.00% from INR 500.00")).toHaveTextContent("↑ 100.00%");
    expect(within(currencyValues[1]).getByLabelText("Decline of 50.00% from USD 2000.00")).toHaveTextContent("↓ 50.00%");
    expect(within(currencyValues[2]).getByLabelText("No current average order value is available to compare")).toHaveTextContent("N/A");
    expect(currencyValues[3]).toHaveTextContent("GBP");
    expect(currencyValues[3]).toHaveTextContent("£25");
    expect(within(currencyValues[3]).getByLabelText(
      "Growth from zero to GBP 25.00; percentage change is not defined"
    )).toHaveTextContent("↑ New");
  });

  it("compares subscription and order-value cards with the immediately preceding period", async () => {
    const makeOrder = (orderNumber, amount, currency = "INR") => ({
      orderNumber,
      customerName: "Test Customer",
      country: "India",
      province: "Punjab",
      currency,
      amount,
      subtotal: amount,
      discount: 0,
      tax: 0,
      paymentMethod: "Card",
      paymentGateway: "Card",
      orderStatus: "completed",
      paymentStatus: "paid",
      items: []
    });
    mockAnalyticsResponse.data.highestValueOrders = [
      makeOrder("ORD-1200", 1200),
      makeOrder("ORD-1000", 1000)
    ];
    mockAnalyticsResponse.data.subscriptionSoldOrders = Array.from({ length: 4 }, (_, index) => ({
      ...makeOrder(`SUB-${index + 1}`, 100),
      planName: "Starter",
      subscriptionStatus: "completed"
    }));
    mockAnalyticsResponse.data.salesComparison.previousSubscriptionOrderCount = 2;
    mockAnalyticsResponse.data.salesComparison.previousHighestValueOrder = { amount: 600, currency: "INR" };
    mockAnalyticsResponse.data.salesComparison.previousLowestValueOrder = { amount: 500, currency: "INR" };
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const subscriptionCard = (await screen.findByText("Subscription orders")).closest(".gfx-analytics__metric-card");
    expect(within(subscriptionCard).getByLabelText("Growth of 100.00% from 2 subscription orders"))
      .toHaveTextContent("↑ 100.00%");
    expect(within(subscriptionCard).getByText(/Compared with Oct 8 to Nov 7, 2026/))
      .toBeInTheDocument();

    const highestCard = (await screen.findByText("Highest Value Orders")).closest(".gfx-analytics__metric-card");
    expect(within(highestCard).getByLabelText("Growth of 100.00% from INR 600.00"))
      .toHaveTextContent("↑ 100.00%");
    const lowestCard = (await screen.findByText("Lowest Value Orders")).closest(".gfx-analytics__metric-card");
    expect(within(lowestCard).getByLabelText("Growth of 100.00% from INR 500.00"))
      .toHaveTextContent("↑ 100.00%");
  });

  it("does not compare order values across different currencies", async () => {
    mockAnalyticsResponse.data.highestValueOrders = [{
      orderNumber: "ORD-INR",
      customerName: "Test Customer",
      country: "India",
      province: "Punjab",
      currency: "INR",
      amount: 1200,
      subtotal: 1200,
      discount: 0,
      tax: 0,
      paymentMethod: "Card",
      paymentGateway: "Card",
      orderStatus: "completed",
      paymentStatus: "paid",
      items: []
    }];
    mockAnalyticsResponse.data.salesComparison.previousHighestValueOrder = { amount: 800, currency: "USD" };
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const highestCard = (await screen.findByText("Highest Value Orders")).closest(".gfx-analytics__metric-card");
    expect(within(highestCard).getByLabelText(
      "Cannot compare highest order value across different currencies (INR and USD)"
    )).toHaveTextContent("N/A");
  });

  it("shows declines and zero-baseline new values for the three cards", async () => {
    const makeOrder = (orderNumber, amount) => ({
      orderNumber,
      customerName: "Test Customer",
      country: "India",
      province: "Punjab",
      currency: "INR",
      amount,
      subtotal: amount,
      discount: 0,
      tax: 0,
      paymentMethod: "Card",
      paymentGateway: "Card",
      orderStatus: "completed",
      paymentStatus: "paid",
      items: []
    });
    mockAnalyticsResponse.data.highestValueOrders = [
      makeOrder("ORD-800", 800),
      makeOrder("ORD-300", 300)
    ];
    mockAnalyticsResponse.data.subscriptionSoldOrders = [{
      ...makeOrder("SUB-1", 100),
      planName: "Starter",
      subscriptionStatus: "completed"
    }];
    mockAnalyticsResponse.data.salesComparison.previousSubscriptionOrderCount = 2;
    mockAnalyticsResponse.data.salesComparison.previousHighestValueOrder = { amount: 1600, currency: "INR" };
    mockAnalyticsResponse.data.salesComparison.previousLowestValueOrder = { amount: 600, currency: "INR" };
    const { unmount } = render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const subscriptionCard = (await screen.findByText("Subscription orders")).closest(".gfx-analytics__metric-card");
    expect(within(subscriptionCard).getByText("↓ 50.00%")).toBeInTheDocument();
    const highestCard = (await screen.findByText("Highest Value Orders")).closest(".gfx-analytics__metric-card");
    expect(within(highestCard).getByText("↓ 50.00%")).toBeInTheDocument();
    const lowestCard = (await screen.findByText("Lowest Value Orders")).closest(".gfx-analytics__metric-card");
    expect(within(lowestCard).getByText("↓ 50.00%")).toBeInTheDocument();

    unmount();
    mockAnalyticsResponse.data.salesComparison.previousSubscriptionOrderCount = 0;
    mockAnalyticsResponse.data.salesComparison.previousHighestValueOrder = { amount: 0, currency: "INR" };
    mockAnalyticsResponse.data.salesComparison.previousLowestValueOrder = { amount: 0, currency: "INR" };
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
    expect(within((await screen.findByText("Subscription orders")).closest(".gfx-analytics__metric-card"))
      .getByText("↑ New")).toBeInTheDocument();
    expect(within((await screen.findByText("Highest Value Orders")).closest(".gfx-analytics__metric-card"))
      .getByText("↑ New")).toBeInTheDocument();
    expect(within((await screen.findByText("Lowest Value Orders")).closest(".gfx-analytics__metric-card"))
      .getByText("↑ New")).toBeInTheDocument();
  });

  it("opens and closes top selling asset details from its clickable card", async () => {
    mockAnalyticsResponse.data.assetBreakdown = [
      {
        name: "test2",
        collection: "Photos",
        contributor: "Zeta",
        uploaded_date: "2026-08-30T00:00:00.000Z",
        value: 50,
        downloads: 12,
        currency_values: [
          { currency: "INR", revenue: 7 },
          { currency: "EUR", revenue: 6.88 },
          { currency: "USD", revenue: 5.11 }
        ]
      },
      { name: "alpha", collection: "Vectors", contributor: "Ada", uploaded_date: "2026-10-24T00:00:00.000Z", value: 100, downloads: 3 },
      { name: "middle", collection: "Backgrounds", contributor: "Mary", uploaded_date: "2026-09-11T00:00:00.000Z", value: 75, downloads: 7 }
    ];
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const assetCard = await screen.findByRole("button", {
      name: "Top Selling Assets. Show asset details."
    });
    fireEvent.click(assetCard);

    const dialog = await screen.findByRole("dialog", { name: "test2" });
    expect(screen.getByText("Most-downloaded asset")).toBeInTheDocument();
    expect(await within(dialog).findByRole("table")).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Asset" })).toBeInTheDocument();
    expect(within(dialog).getAllByRole("columnheader").length).toBeGreaterThan(5);
    expect(within(dialog).getByText(/Date range:/)).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Top selling assets limit" })).toHaveValue("5");
    expect(within(dialog).getAllByText("test2").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Photos")).toBeInTheDocument();
    expect(within(dialog).getByText("Zeta")).toBeInTheDocument();
    expect(within(dialog).getByText("30-Aug-2026")).toBeInTheDocument();
    const table = within(dialog).getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "INR" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "EUR" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "USD" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Downloads" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "12" })).toBeInTheDocument();
    const tableScroller = within(dialog).getByRole("region", { name: "Scrollable top-selling assets table" });
    expect(tableScroller).toHaveClass("gfx-analytics__top-selling-assets-table-scroll");
    const initialScrollLeft = tableScroller.scrollLeft;
    expect(within(dialog).queryByRole("button", { name: "Scroll currency columns right" })).not.toBeInTheDocument();
    Object.defineProperty(tableScroller, "clientWidth", { configurable: true, value: 100 });
    Object.defineProperty(tableScroller, "scrollWidth", { configurable: true, value: 500 });
    fireEvent.resize(window);
    const scrollRightButton = await within(dialog).findByRole("button", { name: "Scroll currency columns right" });
    expect(tableScroller).not.toContainElement(scrollRightButton);
    fireEvent.click(scrollRightButton);
    expect(tableScroller.scrollLeft).toBe(initialScrollLeft + 360);
    const getAssetOrder = () => within(table).getAllByRole("row").slice(1)
      .map((row) => within(row).getAllByRole("cell")[1].textContent);
    const getRankHeader = () => within(table).getByRole("columnheader", { name: /Rank/ });
    expect(getRankHeader()).toHaveAttribute("aria-sort", "ascending");
    expect(getAssetOrder()).toEqual(["test2", "middle", "alpha"]);
    fireEvent.click(within(table).getByRole("button", { name: "Sort by Rank descending" }));
    expect(getRankHeader()).toHaveAttribute("aria-sort", "descending");
    expect(getAssetOrder()).toEqual(["alpha", "middle", "test2"]);

    const sortCases = [
      { label: "Asset", firstAsset: "alpha" },
      { label: "Collection", firstAsset: "middle" },
      { label: "Contributor", firstAsset: "alpha" },
      { label: "Uploaded", firstAsset: "test2" },
      { label: "Downloads", firstAsset: "alpha" },
      { label: "Revenue in EUR", headerLabel: "EUR", firstAsset: "middle" }
    ];
    for (const { label, headerLabel = label, firstAsset } of sortCases) {
      fireEvent.click(within(table).getByRole("button", { name: `Sort by ${label} ascending` }));
      expect(within(table).getByRole("columnheader", { name: headerLabel })).toHaveAttribute("aria-sort", "ascending");
      expect(getAssetOrder()[0]).toBe(firstAsset);
    }

    const dashboardRange = screen.getByRole("combobox", { name: "Date range" });
    const popupRange = within(dialog).getByRole("combobox", { name: "Top selling assets date range" });
    expect(popupRange).toHaveValue("30d");
    fireEvent.change(popupRange, { target: { value: "today" } });
    await waitFor(() => {
      expect(axios.get.mock.calls.some(([url]) => url.includes("range=today"))).toBe(true);
    });
    expect(tableScroller.scrollLeft).toBe(0);
    expect(dashboardRange).toHaveValue("30d");

    fireEvent.change(popupRange, { target: { value: "custom" } });
    for (const [label, day] of [["From", "October 1, 2026"], ["To", "October 31, 2026"]]) {
      fireEvent.click(within(dialog).getByRole("button", { name: `${label} date` }));
      const calendar = await screen.findByRole("dialog", { name: `${label} calendar` });
      fireEvent.click(within(calendar).getByRole("button", { name: "Previous month" }));
      fireEvent.click(within(calendar).getByRole("button", { name: "Previous month" }));
      fireEvent.click(within(calendar).getByRole("button", { name: day }));
    }
    await waitFor(() => {
      const request = axios.get.mock.calls.find(([url]) => url.includes("range=custom&from=2026-10-01&to=2026-10-31"));
      expect(request).toBeDefined();
    });
    expect(dashboardRange).toHaveValue("30d");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "test2" })).not.toBeInTheDocument());
    expect(assetCard).toHaveFocus();
  });

  it("exports only the visible top-selling asset rows to CSV", async () => {
    mockAnalyticsResponse.data.assetBreakdown = [
      { name: "high", collection: "Photos", contributor: "Ava", uploaded_date: "2026-08-30T00:00:00.000Z", value: 100, downloads: 12, currency_values: [{ currency: "INR", revenue: 100 }, { currency: "USD", revenue: 2 }] },
      { name: "second", collection: "Vectors", contributor: "Bea", uploaded_date: "2026-09-11T00:00:00.000Z", value: 90, downloads: 10 },
      { name: "third", collection: "Backgrounds", contributor: "Cal", uploaded_date: "2026-10-24T00:00:00.000Z", value: 80, downloads: 8 },
      { name: "fourth", collection: "Photos", contributor: "Dee", uploaded_date: "2026-11-02T00:00:00.000Z", value: 70, downloads: 6 },
      { name: "fifth", collection: "Vectors", contributor: "Eli", uploaded_date: "2026-11-12T00:00:00.000Z", value: 60, downloads: 4 },
      { name: "outside", collection: "Backgrounds", contributor: "Fox", uploaded_date: "2026-11-20T00:00:00.000Z", value: 10, downloads: 1 }
    ];
    mockAnalyticsResponse.data.assetCurrencyBreakdown = [
      { name: "outside", collection: "Backgrounds", currency: "JPY", revenue: 10 }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:top-selling-assets");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", { name: "Top Selling Assets. Show asset details." }));
      const dialog = await screen.findByRole("dialog", { name: "high" });
      const table = await within(dialog).findByRole("table");

      expect(within(table).getByRole("columnheader", { name: "JPY" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "INR" })).toBeInTheDocument();
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Revenue in INR ascending" }));
      expect(within(table).getAllByRole("row")).toHaveLength(6);

      fireEvent.click(within(dialog).getByRole("button", { name: "Export visible top-selling assets as CSV" }));
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Rank","Asset","Collection","Contributor","Uploaded","Downloads","INR","JPY","USD"');
      expect(csv).toContain('"fifth"');
      expect(csv).toContain('"high"');
      expect(csv).toContain("₹100");
      expect(csv).toContain("$2");
      expect(csv).toContain('"12"');
      expect(csv).toContain("INR");
      expect(csv).toContain("JPY");
      expect(csv).toContain("USD");
      expect(csv).not.toContain('"outside"');
      expect(csv.split("\r\n")).toHaveLength(6);
      expect(within(dialog).getByRole("status")).toHaveTextContent("5 visible assets");
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:top-selling-assets"));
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

  it("shows a decline arrow and handles a zero-order comparison baseline", async () => {
    mockAnalyticsResponse.data.summary.totalOrders = 75;
    mockAnalyticsResponse.data.summary.averageBasketSize = 1.05;
    mockAnalyticsResponse.data.salesComparison.previousTotalOrders = 100;
    mockAnalyticsResponse.data.salesComparison.previousAverageBasketSize = 1.4;
    const { unmount } = render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
    const salesTrend = (await screen.findByText("Sales Trend")).closest(".gfx-analytics__metric-card");
    expect(within(salesTrend).getByText("↓ 25.00%")).toBeInTheDocument();
    const basketSizeCard = (await screen.findByText("Average Basket Size")).closest(".gfx-analytics__metric-card");
    expect(within(basketSizeCard).getByLabelText("Decline of 25.00% from 1.40 items")).toHaveTextContent("↓ 25.00%");

    unmount();
    mockAnalyticsResponse.data.summary.totalOrders = 5;
    mockAnalyticsResponse.data.summary.averageBasketSize = 1.4;
    mockAnalyticsResponse.data.salesComparison.previousTotalOrders = 0;
    mockAnalyticsResponse.data.salesComparison.previousAverageBasketSize = 0;
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
    const newSalesTrend = (await screen.findByText("Sales Trend")).closest(".gfx-analytics__metric-card");
    expect(within(newSalesTrend).getByLabelText("Growth from zero to 5 orders; percentage change is not defined"))
      .toHaveTextContent("↑ New");
    const newBasketSizeCard = (await screen.findByText("Average Basket Size")).closest(".gfx-analytics__metric-card");
    expect(within(newBasketSizeCard).getByLabelText("Growth from zero to 1.40 items; percentage change is not defined"))
      .toHaveTextContent("↑ New");
  });

  it("loads the previous range when the analytics API omits comparison data", async () => {
    delete mockAnalyticsResponse.data.salesComparison;
    mockAnalyticsResponse.data.summary.totalOrders = 10;
    axios.get.mockImplementation((url) => (
      url.includes("range=custom")
        ? Promise.resolve({
          data: {
            summary: { totalOrders: 5, averageBasketSize: 1.1, repeatPurchaseRate: 10 },
            currencyRevenueMetrics: mockAnalyticsResponse.data.currencyRevenueMetrics
          }
        })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const salesTrend = (await screen.findByText("Sales Trend")).closest(".gfx-analytics__metric-card");
    expect(within(salesTrend).getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within(salesTrend).getByText("Compared with Oct 8 to Nov 7, 2026")).toBeInTheDocument();
    const basketSizeCard = (await screen.findByText("Average Basket Size")).closest(".gfx-analytics__metric-card");
    expect(within(basketSizeCard).getByLabelText("Growth of 27.27% from 1.10 items")).toHaveTextContent("↑ 27.27%");
    const comparisonRequest = axios.get.mock.calls.find(([url]) => url.includes("range=custom"));
    const comparisonParams = new URLSearchParams(comparisonRequest[0].split("?")[1]);
    expect(comparisonParams.get("from")).toBe("2026-10-08");
    expect(comparisonParams.get("to")).toBe("2026-11-07");
  });

  it("compares this quarter with the previous full quarter", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "this_quarter" }));
    mockAnalyticsResponse.data.selectedDateRange = { startDate: "2026-10-01", endDate: "2026-12-13" };
    delete mockAnalyticsResponse.data.salesComparison;
    axios.get.mockImplementation((url) => (
      url.includes("range=custom")
        ? Promise.resolve({
          data: {
            summary: { totalOrders: 5, averageBasketSize: 1.1, repeatPurchaseRate: 10 },
            currencyRevenueMetrics: mockAnalyticsResponse.data.currencyRevenueMetrics
          }
        })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const salesTrend = (await screen.findByText("Sales Trend")).closest(".gfx-analytics__metric-card");
    expect(within(salesTrend).getByText("Compared with Jul'26 to Sep'26")).toBeInTheDocument();
    const comparisonRequest = axios.get.mock.calls.find(([url]) => url.includes("range=custom"));
    const comparisonParams = new URLSearchParams(comparisonRequest[0].split("?")[1]);
    expect(comparisonParams.get("from")).toBe("2026-07-01");
    expect(comparisonParams.get("to")).toBe("2026-09-30");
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
    const categoryTable = within(categoryDetails).getByRole("table", { name: "Category orders and revenue by currency" });
    expect(within(categoryTable).getByRole("combobox", { name: "Category type" })).toHaveStyle({ border: "0px" });
    expect(within(categoryTable).getByRole("columnheader", { name: /Category Primary/ })).toBeInTheDocument();
    expect(within(categoryTable).getByRole("button", { name: "Sort by GBP revenue ascending" })).toBeInTheDocument();
    expect(within(categoryTable).getByRole("button", { name: "Sort by CAD revenue ascending" })).toBeInTheDocument();
    const categoryTableScroll = categoryDetails.querySelector(".gfx-analytics__category-revenue-table-scroll");
    expect(categoryTableScroll).toHaveStyle({ overflowX: "auto" });
    expect(categoryTable).toHaveStyle({ minWidth: "900px" });
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Beauty",
      "Total"
    ]);
    const backgroundsRow = within(categoryTable).getByRole("row", { name: /^Backgrounds/ });
    expect(within(backgroundsRow).getByRole("rowheader", { name: "Backgrounds" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "3" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "₹250" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "$5" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "€0" })).toBeInTheDocument();
    expect(within(backgroundsRow).getByRole("cell", { name: "£0" })).toBeInTheDocument();
    expect(within(backgroundsRow).getAllByRole("cell")).toHaveLength(6);
    const beautyRow = within(categoryTable).getByRole("row", { name: /^Beauty/ });
    expect(within(beautyRow).getByRole("rowheader", { name: "Beauty" })).toBeInTheDocument();
    const primaryTotalRow = within(categoryTable).getByRole("row", { name: /^Total/ });
    expect(within(primaryTotalRow).getByRole("rowheader", { name: "Total" })).toBeInTheDocument();
    expect(within(primaryTotalRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "109",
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

  it("ranks the Top Categories sales card by orders and opens sortable details", async () => {
    mockAnalyticsResponse.data.categoryBreakdown = [
      { name: "Beauty", value: 500 },
      { name: "Backgrounds", value: 255 }
    ];
    mockAnalyticsResponse.data.downloadCategoryBreakdown = [
      { name: "Beauty", value: 20 },
      { name: "Backgrounds", value: 5 }
    ];
    mockAnalyticsResponse.data.categoryOrderBreakdown = [
      { name: "Backgrounds", value: 3 },
      { name: "Abstract", value: 2 },
      { name: "Beauty", value: 1 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const topCategoriesCard = await screen.findByRole("button", {
      name: "Top Categories. Show category details."
    });
    expect(topCategoriesCard).toHaveTextContent("Backgrounds");
    expect(topCategoriesCard).toHaveTextContent("Most-ordered category");
    fireEvent.click(topCategoriesCard);

    const categoryDetails = screen.getByRole("dialog", { name: "Top Categories" });
    expect(categoryDetails).toHaveAttribute("aria-modal", "true");
    const categoryModalHeader = categoryDetails.querySelector(".gfx-analytics__category-revenue-header");
    expect(within(categoryModalHeader).getByRole("combobox", { name: "Category revenue date range" })).toHaveValue("30d");
    const exportButton = within(categoryModalHeader).getByRole("button", { name: "Export category revenue table as CSV" });
    expect(exportButton.querySelector("svg")).not.toBeNull();
    expect(exportButton).not.toHaveTextContent("Export CSV");
    const categoryTable = within(categoryDetails).getByRole("table", { name: "Category orders and revenue by currency" });
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Abstract",
      "Beauty",
      "Total"
    ]);
    expect(within(categoryTable).getByRole("row", { name: /^Backgrounds/ })).toHaveTextContent("3");
    expect(within(categoryTable).getByRole("row", { name: /^Abstract/ })).toHaveTextContent("2");
    expect(within(categoryTable).getByRole("row", { name: /^Total/ })).toHaveTextContent("109");
    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by Orders ascending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Beauty",
      "Abstract",
      "Backgrounds",
      "Total"
    ]);
    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by Orders descending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Backgrounds",
      "Abstract",
      "Beauty",
      "Total"
    ]);

    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by Category ascending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Abstract",
      "Backgrounds",
      "Beauty",
      "Total"
    ]);
    fireEvent.click(within(categoryTable).getByRole("button", { name: "Sort by Category descending" }));
    expect(within(categoryTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Beauty",
      "Backgrounds",
      "Abstract",
      "Total"
    ]);
    expect(within(categoryTable).getByRole("columnheader", { name: /Category Primary/ })).toHaveAttribute("aria-sort", "descending");

    fireEvent.click(within(categoryDetails).getByRole("button", { name: "Close category revenue details" }));
    expect(screen.queryByRole("dialog", { name: "Top Categories" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(topCategoriesCard);
  });

  it("ranks Top Collections by orders and supports date-filtered sorting and CSV export", async () => {
    mockAnalyticsResponse.data.currencyCollectionBreakdown = [
      { collection: "Photos", currency: "INR", revenue: 2000, orders: 3 },
      { collection: "Vectors", currency: "INR", revenue: 100, orders: 1 }
    ];
    mockAnalyticsResponse.data.collectionOrderBreakdown = [
      { name: "Templates", value: 5 },
      { name: "Photos", value: 3 },
      { name: "Vectors", value: 1 }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:top-collections");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

      const topCollectionsCard = await screen.findByRole("button", {
        name: "Top Collections. Show collection details."
      });
      expect(topCollectionsCard).toHaveTextContent("Templates");
      expect(topCollectionsCard).toHaveTextContent("Most-ordered collection");
      fireEvent.click(topCollectionsCard);

      const collectionDetails = screen.getByRole("dialog", { name: "Top Collections" });
      expect(within(collectionDetails).getByRole("combobox", { name: "Top Collections date range" })).toHaveValue("30d");
      const collectionTable = within(collectionDetails).getByRole("table", {
        name: "Collection orders and revenue by currency"
      });
      expect(within(collectionTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
        "Templates",
        "Photos",
        "Vectors",
        "Total"
      ]);
      expect(within(collectionTable).getByRole("row", { name: /^Templates/ })).toHaveTextContent("5");
      expect(within(collectionTable).getByRole("row", { name: /^Total/ })).toHaveTextContent("109");

      fireEvent.click(within(collectionTable).getByRole("button", { name: "Sort by Orders ascending" }));
      expect(within(collectionTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
        "Vectors",
        "Photos",
        "Templates",
        "Total"
      ]);

      fireEvent.click(within(collectionDetails).getByRole("button", {
        name: "Export Top Collections table as CSV"
      }));
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Collection","Orders","INR"');
      expect(csv).toContain('"Templates","5"');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:top-collections"));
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

  it("uses collection currency order totals when the API lacks the collection ranking", async () => {
    mockAnalyticsResponse.data.currencyCollectionBreakdown = [
      { collection: "Photos", currency: "INR", revenue: 2000, orders: 2 },
      { collection: "Photos", currency: "USD", revenue: 20, orders: 1 },
      { collection: "Vectors", currency: "INR", revenue: 100, orders: 1 }
    ];
    delete mockAnalyticsResponse.data.collectionOrderBreakdown;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const topCollectionsCard = await screen.findByRole("button", {
      name: "Top Collections. Show collection details."
    });
    expect(topCollectionsCard).toHaveTextContent("Photos");
    fireEvent.click(topCollectionsCard);

    const collectionDetails = screen.getByRole("dialog", { name: "Top Collections" });
    const collectionTable = within(collectionDetails).getByRole("table", {
      name: "Collection orders and revenue by currency"
    });
    expect(within(collectionTable).getByRole("row", { name: /^Photos/ })).toHaveTextContent("3");
  });

  it("opens all completed and paid orders in a currency-aware details table", async () => {
    mockAnalyticsResponse.data.highestValueOrders = [
      {
        orderId: 31,
        orderNumber: "ORD-31",
        customerName: "Ada Lovelace",
        country: "India",
        province: "Karnataka",
        createdAt: "2026-03-16T14:30:00.000Z",
        orderType: "Asset",
        currency: "EUR",
        subtotal: 120,
        discount: 10,
        tax: 5,
        amount: 115,
        paymentMethod: "Card",
        paymentGateway: "Stripe",
        couponCode: "SPRING",
        orderStatus: "completed",
        paymentStatus: "paid",
        items: [
          { title: "Aurora", quantity: 2, license: "Standard", unitPrice: 60, lineTotal: 120, currency: "EUR", collection: "PSD" }
        ]
      },
      {
        orderId: 32,
        orderNumber: "ORD-32",
        customerName: "Grace Hopper",
        country: "United States",
        province: "California",
        createdAt: "2026-03-15T10:00:00.000Z",
        orderType: "Credits",
        currency: "USD",
        subtotal: 95,
        discount: 0,
        tax: 0,
        amount: 95,
        paymentMethod: "Wallet",
        paymentGateway: "Stripe",
        couponCode: "—",
        orderStatus: "paid",
        paymentStatus: "paid",
        items: [
          { title: "100 Credits", quantity: 1, license: "Credit package", unitPrice: 95, lineTotal: 95, currency: "USD" }
        ]
      },
      {
        orderId: 33,
        orderNumber: "ORD-33",
        customerName: "Free Customer",
        country: "Free Country",
        province: "Free Province",
        createdAt: "2026-03-17T10:00:00.000Z",
        orderType: "Asset",
        currency: "INR",
        subtotal: 0,
        discount: 0,
        tax: 0,
        amount: 0,
        paymentMethod: "Free",
        paymentGateway: "Unknown",
        couponCode: "—",
        orderStatus: "completed",
        paymentStatus: "paid",
        items: []
      }
    ];

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:highest-value-orders");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
      const card = await screen.findByRole("button", {
        name: "Highest Value Orders. Show order details."
      });
      expect(card).toHaveTextContent("€");
      expect(card).toHaveTextContent("115");
      expect(card).toHaveTextContent("India");
      expect(card).toHaveTextContent("Karnataka");
      fireEvent.click(card);

      const dialog = screen.getByRole("dialog", { name: "Highest Value Orders" });
      expect(within(dialog).getByRole("combobox", {
        name: "Highest Value Orders date range"
      })).toBeInTheDocument();
      const exportButton = within(dialog).getByRole("button", {
        name: "Export Highest Value Orders table as CSV"
      });
      expect(exportButton).toHaveStyle({ marginLeft: "0" });
      const table = within(dialog).getByRole("table", {
        name: "Completed and paid order details"
      });
      expect(within(table).getAllByRole("row")).toHaveLength(4);
      expect(within(table).getAllByRole("button", { name: /^Sort by / })).toHaveLength(17);
      expect(within(table).getByRole("columnheader", { name: /Country/ })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: /Province/ })).toBeInTheDocument();
      const firstOrder = within(table).getByRole("row", { name: /ORD-31/ });
      expect(firstOrder).toHaveTextContent("Ada Lovelace");
      expect(firstOrder).toHaveTextContent("India");
      expect(firstOrder).toHaveTextContent("Karnataka");
      expect(firstOrder).toHaveTextContent(/16-Mar-2026, 08:00:00\s+PM/i);
      expect(firstOrder).toHaveTextContent("Aurora");
      expect(firstOrder).toHaveTextContent("PSD");
      expect(firstOrder).toHaveTextContent("Standard");
      expect(firstOrder).toHaveTextContent("Stripe");
      expect(firstOrder).toHaveTextContent("completed");
      expect(firstOrder).toHaveTextContent("paid");
      expect(within(table).getByRole("row", { name: /ORD-32/ })).toHaveTextContent("100 Credits");

      fireEvent.click(within(table).getByRole("button", { name: "Sort by Subtotal ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("ORD-33");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Date ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("ORD-32");

      fireEvent.click(exportButton);
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Order #","Date","Customer","Country","Province","Order type","Items","Subtotal","Discount","Tax","Total","Currency"');
      expect(csv).toContain('"ORD-31"');
      expect(csv).toContain('"EUR"');
      expect(csv).toContain('"Stripe"');
      expect(anchorClick).toHaveBeenCalled();

      fireEvent.click(within(dialog).getByRole("button", {
        name: "Close Highest Value Orders details"
      }));
      const lowestValueCard = screen.getByRole("button", {
        name: "Lowest Value Orders. Show order details."
      });
      expect(lowestValueCard).toHaveTextContent("95");
      expect(lowestValueCard).toHaveTextContent("United States");
      expect(lowestValueCard).toHaveTextContent("California");
      expect(lowestValueCard).not.toHaveTextContent("Free Country");
      fireEvent.click(lowestValueCard);

      const lowestValueDialog = screen.getByRole("dialog", { name: "Lowest Value Orders" });
      const lowestValueTable = within(lowestValueDialog).getByRole("table", {
        name: "Non-zero completed and paid order details"
      });
      expect(within(lowestValueTable).getAllByRole("row")).toHaveLength(3);
      expect(within(lowestValueTable).getByRole("row", { name: /ORD-32/ })).toBeInTheDocument();
      expect(within(lowestValueTable).getByRole("row", { name: /ORD-31/ })).toBeInTheDocument();
      expect(within(lowestValueTable).queryByRole("row", { name: /ORD-33/ })).not.toBeInTheDocument();

      fireEvent.click(within(lowestValueDialog).getByRole("button", {
        name: "Export Lowest Value Orders table as CSV"
      }));
      const lowestCsvReader = new FileReader();
      const lowestCsv = await new Promise((resolve, reject) => {
        lowestCsvReader.onload = () => resolve(lowestCsvReader.result);
        lowestCsvReader.onerror = reject;
        lowestCsvReader.readAsText(createObjectURL.mock.calls[1][0]);
      });
      expect(lowestCsv).toContain('"Order filter","Completed/paid orders with amount above zero; free orders excluded"');
      expect(lowestCsv).toContain('"ORD-32"');
      expect(lowestCsv).not.toContain('"ORD-33"');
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

  it("opens, sorts, and exports Subscription orders details", async () => {
    mockAnalyticsResponse.data.subscriptionSoldOrders = [
      {
        orderId: 202,
        orderNumber: "GFX-SUB-202",
        customerName: "Ravi Singh",
        country: "India",
        province: "Punjab",
        createdAt: "2026-03-17T10:00:00.000Z",
        subscriptionId: 52,
        planName: "Creator",
        duration: "1_year",
        startDate: "2026-03-17",
        endDate: "2027-03-17",
        subscriptionStatus: "completed",
        currency: "INR",
        subtotal: 2400,
        discount: 0,
        tax: 0,
        amount: 2400,
        paymentMethod: "UPI",
        paymentGateway: "Razorpay",
        couponCode: "—",
        orderStatus: "completed",
        paymentStatus: "paid"
      },
      {
        orderId: 201,
        orderNumber: "GFX-SUB-201",
        customerName: "Asha Kaur",
        country: "India",
        province: "Punjab",
        createdAt: "2026-03-16T10:00:00.000Z",
        subscriptionId: 51,
        planName: "Starter",
        duration: "monthly",
        startDate: "2026-03-16",
        endDate: "2026-04-15",
        subscriptionStatus: "completed",
        currency: "INR",
        subtotal: 1200,
        discount: 0,
        tax: 0,
        amount: 1200,
        paymentMethod: "Card",
        paymentGateway: "Stripe",
        couponCode: "—",
        orderStatus: "completed",
        paymentStatus: "paid"
      },
    ];
    mockAnalyticsResponse.data.subscriptionOrders = [
      ...mockAnalyticsResponse.data.subscriptionSoldOrders,
      {
        orderId: 203,
        orderNumber: "GFX-SUB-PENDING",
        customerName: "Pending Customer",
        createdAt: "2026-03-16T10:00:00.000Z",
        subscriptionId: 53,
        planName: "Personal",
        currency: "INR",
        subtotal: 1,
        discount: 0,
        tax: 0,
        amount: 1,
        subscriptionStatus: "pending",
        orderStatus: "completed",
        paymentStatus: "paid"
      },
      {
        orderId: 204,
        orderNumber: "GFX-SUB-REJECTED",
        customerName: "Rejected Customer",
        createdAt: "2026-03-16T10:00:00.000Z",
        subscriptionId: 54,
        planName: "Personal",
        duration: "monthly",
        subscriptionStatus: "rejected",
        currency: "INR",
        subtotal: 3,
        discount: 0,
        tax: 0,
        amount: 3,
        paymentMethod: "Unknown",
        paymentGateway: "Unknown",
        couponCode: "—",
        orderStatus: "cancelled",
        paymentStatus: "failed"
      },
      {
        orderId: 205,
        orderNumber: "GFX-SUB-REVOKED",
        customerName: "Revoked Customer",
        createdAt: "2026-03-16T10:00:00.000Z",
        subscriptionId: 55,
        planName: "Creator",
        duration: "monthly",
        subscriptionStatus: "revoked",
        currency: "INR",
        subtotal: 4,
        discount: 0,
        tax: 0,
        amount: 4,
        paymentMethod: "Card",
        paymentGateway: "Stripe",
        couponCode: "—",
        orderStatus: "completed",
        paymentStatus: "paid"
      },
      {
        orderId: 206,
        orderNumber: "GFX-SUB-ACTIVE",
        customerName: "Active Customer",
        createdAt: "2026-03-16T10:00:00.000Z",
        subscriptionId: 56,
        planName: "Creator",
        duration: "monthly",
        subscriptionStatus: "active",
        currency: "INR",
        subtotal: 5,
        discount: 0,
        tax: 0,
        amount: 5,
        paymentMethod: "Card",
        paymentGateway: "Stripe",
        couponCode: "—",
        orderStatus: "completed",
        paymentStatus: "paid"
      }
    ];

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:subscription-orders");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
      const card = await screen.findByRole("button", {
        name: "Subscription orders. Show subscription order details."
      });
      await waitFor(() => expect(card).toHaveTextContent("2"));
      fireEvent.click(card);

      const dialog = screen.getByRole("dialog", { name: "Subscription orders" });
      expect(within(dialog).getByRole("combobox", { name: "Subscription orders date range" })).toHaveValue("30d");
      const table = within(dialog).getByRole("table", { name: "Subscription order details" });
      expect(table).toHaveStyle({ width: "max-content", minWidth: "100%", tableLayout: "auto" });
      expect(table.querySelectorAll("col")).toHaveLength(0);
      expect(within(table).getByRole("columnheader", { name: "Total" })).toHaveStyle({ textAlign: "right", padding: "12px 14px" });
      expect(within(table).getAllByRole("row")).toHaveLength(7);
      expect(within(table).getByRole("row", { name: /GFX-SUB-PENDING/ })).toHaveTextContent("pending");
      expect(within(table).getByRole("row", { name: /GFX-SUB-REJECTED/ })).toHaveTextContent("rejected");
      expect(within(table).getByRole("row", { name: /GFX-SUB-REVOKED/ })).toHaveTextContent("revoked");
      expect(within(table).getByRole("row", { name: /GFX-SUB-ACTIVE/ })).toHaveTextContent("active");
      expect(within(table).getAllByRole("button", { name: /^Sort by / })).toHaveLength(22);
      expect(within(table).getByRole("row", { name: /GFX-SUB-202/ })).toHaveTextContent("Creator");
      expect(within(table).getByRole("row", { name: /GFX-SUB-201/ })).toHaveTextContent("Asha Kaur");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Total ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("GFX-SUB-PENDING");

      fireEvent.click(within(dialog).getByRole("button", { name: "Export Subscription orders table as CSV" }));
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Order #","Date","Time","Customer","Country","Province","Subscription ID","Plan","Duration"');
      expect(csv).toContain('"GFX-SUB-202"');
      expect(csv).toContain('"GFX-SUB-202","17-Mar-2026","03:30:00 pm","Ravi Singh"');
      expect(csv).toContain('"17-Mar-2026"');
      expect(csv).toContain('"17-Mar-2027"');
      expect(csv).toContain('"GFX-SUB-PENDING"');
      expect(csv).toContain('"GFX-SUB-REJECTED"');
      expect(csv).toContain('"GFX-SUB-REVOKED"');
      expect(csv).toContain('"GFX-SUB-ACTIVE"');
      expect(csv).toContain('"Razorpay"');
      expect(anchorClick).toHaveBeenCalled();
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

  it("opens sortable, date-filtered revenue details for Top Contributors and Top Customers", async () => {
    mockAnalyticsResponse.data.summary.publishedAssets = 155;
    mockAnalyticsResponse.data.summary.totalAssets = 177;
    mockAnalyticsResponse.data.contributorBreakdown = [
      { name: "Ava Stone", value: 1025 },
      { name: "Zane Fox", value: 500 }
    ];
    mockAnalyticsResponse.data.approvedAssetContributorBreakdown = [
      { name: "Zane Fox", value: 8 },
      { name: "Ava Stone", value: 5 }
    ];
    mockAnalyticsResponse.data.contributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 1000, orders: 2, approvedAssets: 5, uploads: 8 },
      { name: "Ava Stone", currency: "USD", revenue: 25, orders: 1, approvedAssets: 5, uploads: 8 },
      { name: "Zane Fox", currency: "INR", revenue: 500, orders: 1, approvedAssets: 2, uploads: 4 }
    ];
    mockAnalyticsResponse.data.customerBreakdown = [
      { name: "buyer1", value: 3 },
      { name: "buyer2", value: 2 }
    ];
    mockAnalyticsResponse.data.customerCurrencyBreakdown = [
      { name: "buyer1", currency: "INR", revenue: 2000, orders: 2 },
      { name: "buyer1", currency: "USD", revenue: 20, orders: 1 },
      { name: "buyer2", currency: "EUR", revenue: 9, orders: 2 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));

    const contributorCard = await screen.findByRole("button", {
      name: "Top Contributors. Show contributor details."
    });
    expect(contributorCard).toHaveTextContent("Zane Fox");
    expect(contributorCard).toHaveTextContent("8 approved assets");
    fireEvent.click(contributorCard);
    const contributorDialog = screen.getByRole("dialog", { name: "Top Contributors" });
    expect(within(contributorDialog).getByRole("combobox", {
      name: "Top Contributors date range"
    })).toHaveValue("30d");
    const contributorTable = within(contributorDialog).getByRole("table", {
      name: "Contributor assets, uploads, orders and revenue by currency"
    });
    const avaRow = within(contributorTable).getByRole("row", { name: /^Ava Stone/ });
    expect(avaRow).toHaveTextContent("5");
    expect(avaRow).toHaveTextContent("8");
    expect(avaRow).toHaveTextContent("3");
    expect(within(contributorTable).getByRole("columnheader", { name: /Assets \(Approved\)/ })).toBeInTheDocument();
    expect(within(contributorTable).getByRole("columnheader", { name: /Uploads/ })).toBeInTheDocument();
    const contributorTotalRow = within(contributorTable).getByRole("row", { name: /^Total/ });
    const contributorTotalCells = within(contributorTotalRow).getAllByRole("cell");
    expect(contributorTotalCells[0]).toHaveTextContent("155");
    expect(contributorTotalCells[1]).toHaveTextContent("177");
    expect(contributorTotalCells[2]).toHaveTextContent("4");
    expect(within(contributorDialog).getByRole("button", {
      name: "Export Top Contributors table as CSV"
    })).toBeEnabled();
    fireEvent.click(within(contributorTable).getByRole("button", {
      name: "Sort by Assets (Approved) ascending"
    }));
    expect(within(contributorTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Zane Fox",
      "Ava Stone",
      "Total"
    ]);
    fireEvent.click(within(contributorTable).getByRole("button", {
      name: "Sort by Uploads ascending"
    }));
    expect(within(contributorTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "Zane Fox",
      "Ava Stone",
      "Total"
    ]);

    fireEvent.change(within(contributorDialog).getByRole("combobox", {
      name: "Top Contributors date range"
    }), { target: { value: "90d" } });
    await waitFor(() => {
      expect(within(contributorDialog).getByRole("combobox", {
        name: "Top Contributors date range"
      })).toHaveValue("90d");
    });
    fireEvent.click(within(contributorDialog).getByRole("button", {
      name: "Close Top Contributors details"
    }));

    const customerCard = await screen.findByRole("button", {
      name: "Top Customers. Show customer details."
    });
    expect(customerCard).toHaveTextContent("buyer1");
    fireEvent.click(customerCard);
    const customerDialog = screen.getByRole("dialog", { name: "Top Customers" });
    const customerTable = within(customerDialog).getByRole("table", {
      name: "Customer orders and revenue by currency"
    });
    expect(within(customerTable).getByRole("row", { name: /^buyer1/ })).toHaveTextContent("3");
    expect(within(customerDialog).getByRole("button", {
      name: "Export Top Customers table as CSV"
    })).toBeEnabled();
    fireEvent.click(within(customerTable).getByRole("button", {
      name: "Sort by Orders ascending"
    }));
    expect(within(customerTable).getAllByRole("rowheader").map((row) => row.textContent)).toEqual([
      "buyer2",
      "buyer1",
      "Total"
    ]);
  });

  it("includes approved asset and upload counts in the Top Contributors CSV", async () => {
    mockAnalyticsResponse.data.contributorBreakdown = [
      { name: "Ava Stone", value: 120 }
    ];
    mockAnalyticsResponse.data.approvedAssetContributorBreakdown = [
      { name: "Ava Stone", value: 4 }
    ];
    mockAnalyticsResponse.data.contributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 120, orders: 2, approvedAssets: 4, uploads: 7 }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:top-contributors");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Sales Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", {
        name: "Top Contributors. Show contributor details."
      }));
      const dialog = screen.getByRole("dialog", { name: "Top Contributors" });
      fireEvent.click(within(dialog).getByRole("button", {
        name: "Export Top Contributors table as CSV"
      }));

      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Contributor","Assets (Approved)","Uploads","Orders","INR"');
      expect(csv).toContain('"Ava Stone","4","7","2","₹120"');
      expect(anchorClick).toHaveBeenCalled();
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
      expect(csv).toContain('"Category","Orders","INR","USD","EUR","GBP"');
      expect(csv).toContain('"Backgrounds","3","₹250","$5","€0","£0"');
      expect(csv).toContain('"Total","109","₹350","$5","€0","£0"');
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

  it("keeps the dashboard available when the API omits the category order breakdown", async () => {
    const legacyResponse = {
      ...mockAnalyticsResponse,
      data: { ...mockAnalyticsResponse.data }
    };
    delete legacyResponse.data.categoryOrderBreakdown;
    axios.get.mockResolvedValueOnce(legacyResponse);

    render(<AdminAnalyticsPage />);

    expect(await screen.findByText("Enterprise Analytics & BI Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Unable to load analytics data right now.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sales Analytics", exact: true }));
    const topCategoriesHeading = await screen.findByText("Top Categories", { exact: true });
    const topCategoriesCard = topCategoriesHeading.closest(".gfx-analytics__metric-card");
    expect(topCategoriesCard).not.toBeNull();
    expect(topCategoriesCard).toHaveTextContent("No orders yet");
  });

  it("keeps the dashboard available when the API omits customer currency details", async () => {
    const legacyResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        customerBreakdown: [{ name: "buyer1", value: 2 }]
      }
    };
    delete legacyResponse.data.customerCurrencyBreakdown;
    axios.get.mockResolvedValueOnce(legacyResponse);

    render(<AdminAnalyticsPage />);
    expect(await screen.findByText("Enterprise Analytics & BI Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Unable to load analytics data right now.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sales Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Top Customers. Show customer details."
    }));
    expect(screen.getByRole("dialog", { name: "Top Customers" })).toHaveTextContent(
      "Customer-level currency details are unavailable from the current analytics API."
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
    window.matchMedia.mockReturnValue({ matches: false });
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
    const assetsInCartsTitle = await screen.findByText("Assets in Carts");
    const assetsInCartsValue = within(assetsInCartsTitle.closest(".gfx-analytics__kpi")).getByLabelText("11 assets by 4 customers");
    const monthlyRunRate = await screen.findByRole("list", { name: "Monthly Recurring Revenue by currency" });
    const inrRunRate = within(monthlyRunRate).getByRole("listitem", { name: "INR monthly recurring revenue" });
    expect(activeCustomers).toHaveTextContent("0");
    expect(assetsInCartsValue).toHaveTextContent("0 assets by 0 customers");
    expect(inrRunRate).toHaveTextContent("₹0");

    const runAnimationFrames = (timestamp) => {
      queuedFrames.splice(0).forEach((callback) => callback(timestamp));
    };
    act(() => runAnimationFrames(0));
    act(() => runAnimationFrames(600));
    expect(activeCustomers).not.toHaveTextContent("0");
    expect(activeCustomers).not.toHaveTextContent("84");
    expect(assetsInCartsValue).not.toHaveTextContent("11 assets by 4 customers");

    act(() => runAnimationFrames(1200));
    expect(activeCustomers).toHaveTextContent("84");
    expect(assetsInCartsValue).toHaveTextContent("11 assets by 4 customers");
    expect(inrRunRate).toHaveTextContent("₹299");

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
    await waitFor(() => expect(within(averageOrderValuesList).getByRole("listitem", { name: "INR average order value" })).toHaveTextContent(/^₹1,000$/));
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
    await waitFor(() => expect(within(monthlyValues).getByRole("listitem", { name: "USD monthly recurring revenue" })).toHaveTextContent("$9,180"));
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
