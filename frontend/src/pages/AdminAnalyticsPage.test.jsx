import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminAnalyticsPage from "./AdminAnalyticsPage";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { getIndiaDateKey } from "../utils/indiaTime";
import { ADMIN_ROUTE_BASE_PATH } from "../utils/routeState";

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
  default: ({
    countryFeatures,
    countryRows,
    provinceGeoJson,
    onCountryClick,
    onMoveEnd,
    highlightedCities = [],
    uploadCityFeatures = [],
    showCityHighlights,
    showProvinceHighlights
  }) => {
    const india = countryFeatures.find((feature) => feature.properties?.name === "India");
    return (
      <div
        data-testid="geo-reach-map"
        data-india-orders={countryRows.find((row) => row.country === "India")?.orders || 0}
        data-city-highlights={JSON.stringify(highlightedCities)}
        data-city-level={String(showCityHighlights)}
        data-province-level={String(showProvinceHighlights)}
        data-upload-city-counts={JSON.stringify(uploadCityFeatures.map((feature) => feature.properties?.uploadCount))}
      >
        <button type="button" aria-label="India" onClick={() => onCountryClick(india)}>India</button>
        <button type="button" aria-label="Zoom into current province" onClick={() => onMoveEnd({ coordinates: [72, 22], zoom: 6.5 })}>
          Zoom into province
        </button>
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
          inactiveCustomers: 7,
          lostCustomers: 7,
          startingCustomers: 93,
          totalCustomers: 100,
          oldCustomers: 93,
          activeContributors: 16,
          inactiveContributors: 3,
          newCustomers: 7,
          newContributors: 2,
          pendingAssets: 6,
          approvalRateTotalUploads: 30,
          approvalRateApprovedUploads: 24,
          rejectionRateRejectedUploads: 3,
          publishedAssets: 142,
          rejectedAssets: 3,
          totalAssets: 151,
          downloadsToday: 184,
          downloadsPreviousDay: 92,
          downloadsThisHour: 12,
          downloadsPreviousHour: 8,
          downloadsThisWeek: 1032,
          downloadsPreviousWeek: 770,
          downloadsThisMonth: 3412,
          downloadsPreviousMonth: 1706,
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
          { name: "Starter", currency: "INR", orders: 2, payingSubscribers: 1, recurringSubscribers: 2, monthlyRecurringRevenue: 2000, revenue: 2000, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "starter", currency: "USD", orders: 1, payingSubscribers: 1, recurringSubscribers: 1, monthlyRecurringRevenue: 15, revenue: 15, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "Creator", currency: "EUR", orders: 1, payingSubscribers: 1, recurringSubscribers: 1, monthlyRecurringRevenue: 9, revenue: 9, purchaseActivityCount: 0, recordedPurchaseAmount: 0 }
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
        uploadContributorBreakdown: [
          { name: "Ava Stone", value: 12 }
        ],
        uploadHourBreakdown: [],
        approvedSoldAssetBreakdown: [],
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
          previousNewContributors: 2,
          previousTopUploadContributorUploads: 8,
          previousPendingAssets: 1,
          previousApprovalRate: 60,
          previousRejectionRate: 10,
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
        downloadCollectionBreakdown: [],
        downloadContributorBreakdown: [],
        previousDownloadContributorBreakdown: [],
        previousDownloadCustomerBreakdown: [],
        assetOrderDownloadBreakdown: [],
        previousAssetOrderDownloadBreakdown: [],
        downloadCustomerBreakdown: [],
        downloadGeographyBreakdown: [],
        downloadGeographyHierarchyBreakdown: [],
        downloadLicenseBreakdown: [],
        downloadTypeBreakdown: [],
        assetViews: [],
        assetLikes: [],
        assetLikesLowest: [],
        assetFavorites: [],
        assetShares: [],
        alerts: []
      }
    };
    axios.get.mockResolvedValue(mockAnalyticsResponse);
  });

  it("opens searchable last-hour download details and exports the filtered table", async () => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    const downloads = [
      {
        downloadId: 31,
        assetId: 12,
        assetName: "Mountain Light",
        assetType: "Photos",
        type: "Commercial",
        filename: "mountain.jpg",
        customerId: 9,
        customerName: "A. Customer",
        customerEmail: "customer@example.com",
        orderId: null,
        subscriptionId: 44,
        downloadedAt: "2026-12-20T10:30:00.000Z",
        saleAt: "2026-12-20T10:00:00.000Z",
        firstDownloadedAt: "2026-12-20T10:30:00.000Z",
        orderAmount: "29.99",
        currency: "USD",
        paymentMode: "Card",
        subscriptionPlan: "Creator Plus",
        subscribedAt: "2026-12-20T10:00:00.000Z",
        customerTotalOrders: 5,
        customerAssetDownloadCount: 2,
        assetTotalDownloadCount: 8
      },
      {
        downloadId: 32,
        assetId: 13,
        assetName: "Hidden Valley",
        filename: "valley.jpg",
        customerId: 10,
        customerName: "B. Customer",
        customerEmail: "other@example.com",
        orderId: 18,
        assetType: "Illustrations",
        type: "Editorial",
        downloadedAt: "2026-12-20T10:45:00.000Z"
      }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:hourly-downloads");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/downloads/hourly")
        ? Promise.resolve({ data: { downloads } })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", {
        name: "Downloads by Hour. Show last-hour download details."
      }));

      const dialog = await screen.findByRole("dialog", { name: "Downloads in the Last Hour" });
      expect(dialog).toHaveClass("gfx-analytics__hourly-downloads-modal");
      expect(dialog).toHaveStyle({ width: "100%", height: "100%" });
      expect(dialog.parentElement).toHaveClass("gfx-analytics__hourly-downloads-overlay");
      expect(document.body.style.overflow).toBe("hidden");
      expect(document.documentElement.style.overflow).toBe("hidden");
      expect(within(screen.getByRole("button", {
        name: "Downloads by Hour. Hide last-hour download details."
      })).getByText("↑ 50.00%")).toBeInTheDocument();
      const table = within(dialog).getByRole("table", { name: "Downloads in the last hour" });
      expect(await within(table).findByText("Mountain Light")).toBeInTheDocument();
      expect(within(dialog).queryByText("Page 1 of 1")).not.toBeInTheDocument();
      expect(within(table).getByText("Mountain Light")).toHaveClass("gfx-analytics__hourly-downloads-asset-name");
      expect(within(table).getByText("Mountain Light")).toHaveAttribute("title", "Mountain Light");
      expect(within(table).getByText("Hidden Valley")).toBeInTheDocument();
      expect(within(table).getByText("Photos")).toBeInTheDocument();
      expect(within(table).getByText("Commercial")).toBeInTheDocument();
      expect(within(table).getByText("Editorial")).toBeInTheDocument();
      expect(within(table).getByText("Subscription #44")).toBeInTheDocument();
      expect(within(table).getByText("Creator Plus")).toBeInTheDocument();
      expect(within(table).getByText("Card")).toBeInTheDocument();
      expect(within(table).getByText("$29.99")).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "Sale / Order Date" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "First Download Date" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "Subscribed At" })).toBeInTheDocument();
      const tableHeaders = within(table).getAllByRole("columnheader");
      expect(tableHeaders[0]).toHaveTextContent("Sr No.");
      expect(tableHeaders[2]).toHaveTextContent("Thumbnail");
      expect(tableHeaders[4]).toHaveTextContent("Asset Type");
      expect(tableHeaders[5]).toHaveTextContent("Type");
      expect(within(table).getAllByRole("button", { name: /^Sort by / })).toHaveLength(19);
      expect(tableHeaders.every((header) => header.querySelector("button > span[title]")?.title.endsWith("Click to sort."))).toBe(true);
      expect(within(table).getByText("Customer Downloads of Asset (Tracked)"))
        .toHaveAttribute("title", expect.stringContaining("tracking enable hone ke baad"));
      const mountainRow = within(table).getAllByRole("row")
        .find((row) => row.textContent.includes("Mountain Light"));
      expect(mountainRow).toHaveStyle({ height: "64px" });
      expect(within(mountainRow).getByRole("img", { name: "Mountain Light thumbnail" }))
        .toHaveAttribute("src", expect.stringContaining("/api/assets/12/thumbnail"));
      const mountainRowCells = mountainRow.querySelectorAll("td, th");
      expect(mountainRowCells[0]).toHaveTextContent("2");
      expect(mountainRowCells[16]).toHaveTextContent("5");
      expect(mountainRowCells[17]).toHaveTextContent("2");
      expect(mountainRowCells[18]).toHaveTextContent("8");
      const wrappedDateCells = within(table).getAllByText((_, element) => (
        element?.tagName === "TD"
        && element.classList.contains("gfx-analytics__hourly-downloads-datetime")
      ));
      expect(wrappedDateCells).toHaveLength(8);
      expect(wrappedDateCells[0].textContent).toContain("\n");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Asset Type ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Hidden Valley");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Asset Type descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Mountain Light");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Type ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Mountain Light");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Type descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Hidden Valley");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Asset ID ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Mountain Light");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Asset ID descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Hidden Valley");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Downloaded At ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Mountain Light");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by Downloaded At descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Hidden Valley");
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining("/admin/analytics/downloads/hourly"),
        expect.objectContaining({ headers: expect.any(Object) })
      );

      fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search last-hour downloads" }), {
        target: { value: "mountain" }
      });
      expect(within(table).getByText("Mountain Light")).toBeInTheDocument();
      expect(within(table).queryByText("Hidden Valley")).not.toBeInTheDocument();

      const exportButton = within(dialog).getByRole("button", { name: "Export last-hour downloads as CSV" });
      expect(exportButton).toHaveStyle({ background: "#dc2626" });
      expect(exportButton.querySelector("svg")).toHaveAttribute("stroke", "#fff");
      fireEvent.click(exportButton);
      await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Mountain Light"');
      expect(csv).toContain('"Asset Type"');
      expect(csv).toContain('"Photos"');
      expect(csv).toContain('"Type"');
      expect(csv).toContain('"Commercial"');
      expect(csv).toContain('"Creator Plus"');
      expect(csv).toContain('"Customer Downloads of Asset (Tracked)"');
      expect(csv).not.toContain('"Hidden Valley"');
      expect(within(dialog).getByRole("status")).toHaveTextContent("CSV download started.");
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:hourly-downloads"));
      fireEvent.click(within(dialog).getByRole("button", { name: "Close last-hour downloads" }));
      expect(document.body.style.overflow).toBe(previousBodyOverflow);
      expect(document.documentElement.style.overflow).toBe(previousRootOverflow);
    } finally {
      anchorClick.mockRestore();
      if (originalCreateObjectURL) Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: originalCreateObjectURL });
      else delete window.URL.createObjectURL;
      if (originalRevokeObjectURL) Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: originalRevokeObjectURL });
      else delete window.URL.revokeObjectURL;
    }
  });

  it("paginates last-hour downloads and resets to the first page when searching", async () => {
    const downloads = Array.from({ length: 12 }, (_, index) => ({
      downloadId: index + 1,
      assetId: index + 100,
      assetName: `Asset ${index + 1}`,
      filename: `asset-${index + 1}.jpg`,
      downloadedAt: new Date(Date.UTC(2026, 11, 20, 12, 0, index)).toISOString()
    }));
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/downloads/hourly")
        ? Promise.resolve({ data: { downloads } })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Downloads by Hour. Show last-hour download details."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Downloads in the Last Hour" });
    const table = within(dialog).getByRole("table", { name: "Downloads in the last hour" });
    expect(within(table).getAllByRole("row")).toHaveLength(11);
    expect(within(table).getByText("Asset 12")).toBeInTheDocument();
    expect(within(dialog).getByText("Page 1 of 2")).toBeInTheDocument();
    expect(within(dialog).getByText("Total Downloads: 12")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByText("Asset 2")).toBeInTheDocument();
    expect(within(table).getByText("Asset 1")).toBeInTheDocument();
    expect(within(table).queryByText("Asset 3")).not.toBeInTheDocument();
    expect(within(table).getAllByRole("row")[1].querySelector("td")).toHaveTextContent("11");
    expect(within(dialog).getByText("Page 2 of 2")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search last-hour downloads" }), {
      target: { value: "Asset 12" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(within(table).getByText("Asset 12")).toBeInTheDocument();
    expect(within(dialog).queryByText("Page 2 of 2")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Page 1 of 1")).not.toBeInTheDocument();
  });

  it("opens today's download details and compares today's downloads with yesterday", async () => {
    mockAnalyticsResponse.data.summary.downloadsToday = 3;
    mockAnalyticsResponse.data.summary.downloadsPreviousDay = 1;
    const downloads = [{
      downloadId: 91,
      assetId: 77,
      assetName: "Today's Asset",
      filename: "todays-asset.jpg",
      downloadedAt: "2026-12-20T10:30:00.000Z"
    }];
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/downloads/today")
        ? Promise.resolve({ data: { downloads } })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const dailyDownloadsCard = await screen.findByRole("button", {
      name: "Downloads by Day. Show today's download details."
    });
    expect(within(dailyDownloadsCard).getByText("↑ 200.00%")).toBeInTheDocument();
    expect(within(dailyDownloadsCard).getByLabelText(
      "Growth of 200.00% from yesterday (1 download)"
    )).toBeInTheDocument();

    fireEvent.click(dailyDownloadsCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads Today" });
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("/admin/analytics/downloads/today"),
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(within(dialog).getByRole("searchbox", { name: "Search today's downloads" })).toBeInTheDocument();
    const table = within(dialog).getByRole("table", { name: "Downloads today" });
    expect(within(table).getByText("Today's Asset")).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Today's Asset thumbnail" }))
      .toHaveAttribute("src", expect.stringContaining("/api/assets/77/thumbnail"));
    expect(within(dialog).getByRole("button", { name: "Export today's downloads as CSV" })).toBeInTheDocument();
  });

  it("opens last-7-days download details and compares them with the previous 7 days", async () => {
    mockAnalyticsResponse.data.summary.downloadsThisWeek = 2;
    mockAnalyticsResponse.data.summary.downloadsPreviousWeek = 4;
    const downloads = [{
      downloadId: 92,
      assetId: 78,
      assetName: "Weekly Asset",
      filename: "weekly-asset.jpg",
      downloadedAt: "2026-12-20T10:30:00.000Z"
    }];
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/downloads/week")
        ? Promise.resolve({ data: { downloads } })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const weeklyDownloadsCard = await screen.findByRole("button", {
      name: "Downloads by Week. Show last-7-days download details."
    });
    expect(within(weeklyDownloadsCard).getByText("↓ 50.00%")).toBeInTheDocument();
    expect(within(weeklyDownloadsCard).getByLabelText(
      "Decline of 50.00% from the previous 7 days (4 downloads)"
    )).toBeInTheDocument();

    fireEvent.click(weeklyDownloadsCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads in the Last 7 Days" });
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("/admin/analytics/downloads/week"),
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(within(dialog).getByRole("searchbox", { name: "Search downloads from the last 7 days" })).toBeInTheDocument();
    const table = within(dialog).getByRole("table", { name: "Downloads in the last 7 days" });
    expect(within(table).getByText("Weekly Asset")).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Weekly Asset thumbnail" }))
      .toHaveAttribute("src", expect.stringContaining("/api/assets/78/thumbnail"));
    expect(within(dialog).getByRole("button", { name: "Export last 7 days' downloads as CSV" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close downloads from the last 7 days" })).toBeInTheDocument();
  });

  it("shows hover descriptions for all download period cards", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));

    const cards = [
      {
        name: "Downloads by Hour. Show last-hour download details.",
        id: "downloads-by-hour-tooltip",
        description: "Pichhle hour ke mukable last 60 minutes ke successful downloads dikhata hai."
      },
      {
        name: "Downloads by Day. Show today's download details.",
        id: "downloads-by-day-tooltip",
        description: "Kal ke mukable aaj ke successful downloads dikhata hai."
      },
      {
        name: "Downloads by Week. Show last-7-days download details.",
        id: "downloads-by-week-tooltip",
        description: "Usse pichhle 7 din ke mukable last 7 din ke successful downloads dikhata hai."
      },
      {
        name: "Downloads by Month. Show this-month download details.",
        id: "downloads-by-month-tooltip",
        description: "Pichhle calendar month ke mukable is calendar month ke successful downloads dikhata hai."
      },
      {
        name: "Downloads by Collection. Show selected-range collection download details.",
        id: "downloads-by-collection-tooltip",
        description: "Chuni hui date range mein sabse zyada actual downloads wali collection aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
      }
    ];

    for (const { name, id, description } of cards) {
      const card = await screen.findByRole("button", { name });
      expect(card).toHaveAttribute("aria-describedby", id);
      const tooltip = within(card).getByRole("tooltip");
      expect(tooltip).toHaveTextContent(description);
      expect(tooltip).not.toHaveTextContent(/details mein|click to open/i);
    }
  });

  it("opens month-to-date download details and compares them with the previous month", async () => {
    mockAnalyticsResponse.data.summary.downloadsThisMonth = 2;
    mockAnalyticsResponse.data.summary.downloadsPreviousMonth = 4;
    const downloads = [{
      downloadId: 93,
      assetId: 79,
      assetName: "Monthly Asset",
      filename: "monthly-asset.jpg",
      downloadedAt: "2026-12-20T10:30:00.000Z"
    }];
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/downloads/month")
        ? Promise.resolve({ data: { downloads } })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const monthlyDownloadsCard = await screen.findByRole("button", {
      name: "Downloads by Month. Show this-month download details."
    });
    expect(monthlyDownloadsCard).toHaveAttribute("aria-describedby", "downloads-by-month-tooltip");
    expect(within(monthlyDownloadsCard).getByRole("tooltip")).toHaveTextContent(
      "Pichhle calendar month ke mukable is calendar month ke successful downloads dikhata hai."
    );
    expect(within(monthlyDownloadsCard).getByText("↓ 50.00%")).toBeInTheDocument();
    expect(within(monthlyDownloadsCard).getByLabelText(
      "Decline of 50.00% from the previous month (4 downloads)"
    )).toBeInTheDocument();

    fireEvent.click(monthlyDownloadsCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads This Month" });
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("/admin/analytics/downloads/month"),
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(within(dialog).getByRole("searchbox", { name: "Search this month's downloads" })).toBeInTheDocument();
    const table = within(dialog).getByRole("table", { name: "Downloads this month" });
    expect(within(table).getByText("Monthly Asset")).toBeInTheDocument();
    expect(within(table).getByRole("img", { name: "Monthly Asset thumbnail" }))
      .toHaveAttribute("src", expect.stringContaining("/api/assets/79/thumbnail"));
    expect(within(dialog).getByRole("button", { name: "Export this month's downloads as CSV" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close this month's downloads" })).toBeInTheDocument();
  });

  it("opens selected-range asset download details with thumbnails, search, and pagination", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadBreakdown = [{ name: "Asset 1", value: 12, previousValue: 8 }];
    mockAnalyticsResponse.data.assetOrderDownloadBreakdown = Array.from({ length: 12 }, (_, index) => ({
      asset_id: String(100 + index),
      name: `Asset ${index + 1}`,
      type: index % 2 === 0 ? "Commercial" : "Editorial",
      orders: 0,
      downloads: 12 - index
    }));
    mockAnalyticsResponse.data.previousAssetOrderDownloadBreakdown = [];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const downloadsByAssetCard = await screen.findByRole("button", {
      name: "Downloads by Asset. Show selected-range asset download details."
    });
    expect(downloadsByAssetCard).toHaveTextContent("Asset 1");
    expect(downloadsByAssetCard).toHaveTextContent("Top actual downloaded asset in selected range");
    expect(downloadsByAssetCard).toHaveAttribute("aria-describedby", "downloads-by-asset-tooltip");
    expect(within(downloadsByAssetCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads wala asset aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );
    expect(downloadsByAssetCard).toHaveTextContent("↑ 50.00%");
    expect(within(downloadsByAssetCard).getByLabelText(
      "Growth of 50.00% from 8 most downloaded asset downloads"
    )).toBeInTheDocument();

    fireEvent.click(downloadsByAssetCard);
    const dialog = await screen.findByRole("dialog", { name: "Orders & Downloads by Asset" });
    const table = within(dialog).getByRole("table", { name: "Asset order and download details" });
    expect(dialog).toHaveClass("gfx-analytics__hourly-downloads-modal");
    expect(table).toHaveClass("gfx-analytics__hourly-downloads-table");
    expect(within(dialog).getByText(/12 assets with order\/download activity · last 7 days/)).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(within(table).getAllByRole("row")).toHaveLength(12);
    expect(within(table).getByRole("img", { name: "Asset 1 thumbnail" }))
      .toHaveAttribute("src", expect.stringContaining("/api/assets/100/thumbnail"));
    expect(within(table).getByRole("rowheader", { name: "Asset 1" })).toBeInTheDocument();
    expect(within(dialog).getByText("Total Assets: 12")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(table).getByRole("row", { name: /Asset 12/ })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search assets by name or ID" }), {
      target: { value: "Asset 12" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Asset 12/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  it("adds selected-range collection download details with growth, search, sorting, and pagination", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadCollectionBreakdown = Array.from({ length: 12 }, (_, index) => ({
      name: `Collection ${12 - index}`,
      value: 12 - index,
      previousValue: index === 1 ? 22 : Math.floor((12 - index) / 2)
    }));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const collectionCard = await screen.findByRole("button", {
      name: "Downloads by Collection. Show selected-range collection download details."
    });
    const categoryCard = await screen.findByText("Downloads by Category");

    expect(collectionCard.compareDocumentPosition(categoryCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(collectionCard).toHaveTextContent("Collection 12");
    expect(collectionCard).toHaveTextContent("↑ 100.00%");
    expect(collectionCard).toHaveAttribute("aria-describedby", "downloads-by-collection-tooltip");
    expect(within(collectionCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads wali collection aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(collectionCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Collection" });
    const table = within(dialog).getByRole("table", { name: "Collection download details" });
    expect(within(dialog).getByText(/12 collections with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search collections" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export collection downloads as CSV" })).toBeEnabled();
    expect(within(table).getByRole("rowheader", { name: "Collection 12" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Collection 12/ })).toHaveTextContent("100.00%");
    expect(within(dialog).getByText("Total Collections: 12")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by collection ascending" }));
    expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Collection 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    const decliningCollectionRow = within(table).getByRole("row", { name: /Collection 11/ });
    expect(decliningCollectionRow).toHaveTextContent("↓ 50.00%");
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search collections" }), {
      target: { value: "Collection 12" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Collection 12/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Collection" })).not.toBeInTheDocument();
    expect(collectionCard).toHaveFocus();
  });

  it("adds selected-range category download details with growth, search, sorting, and pagination", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadCategoryBreakdown = Array.from({ length: 12 }, (_, index) => ({
      name: `Category ${12 - index}`,
      value: 12 - index,
      previousValue: index === 1 ? 22 : Math.floor((12 - index) / 2)
    }));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const categoryCard = await screen.findByRole("button", {
      name: "Downloads by Category. Show selected-range category download details."
    });

    expect(categoryCard).toHaveTextContent("Category 12");
    expect(categoryCard).toHaveTextContent("↑ 100.00%");
    expect(categoryCard).toHaveAttribute("aria-describedby", "downloads-by-category-tooltip");
    expect(within(categoryCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads wali category aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(categoryCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Category" });
    const table = within(dialog).getByRole("table", { name: "Category download details" });
    expect(within(dialog).getByText(/12 categories with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search categories" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export category downloads as CSV" })).toBeEnabled();
    expect(within(table).getByRole("rowheader", { name: "Category 12" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Category 12/ })).toHaveTextContent("100.00%");
    expect(within(dialog).getByText("Total Categories: 12")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by category ascending" }));
    expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Category 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    const decliningCategoryRow = within(table).getByRole("row", { name: /Category 11/ });
    expect(decliningCategoryRow).toHaveTextContent("↓ 50.00%");
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search categories" }), {
      target: { value: "Category 12" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Category 12/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Category" })).not.toBeInTheDocument();
    expect(categoryCard).toHaveFocus();
  });

  it("adds selected-range license type download details with growth, search, sorting, and pagination", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadLicenseBreakdown = Array.from({ length: 12 }, (_, index) => {
      const license = 12 - index;
      return {
        name: `License Type ${license}`,
        value: license,
        previousValue: index === 1 ? 22 : Math.floor(license / 2)
      };
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const licenseCard = await screen.findByRole("button", {
      name: "Downloads by License Type. Show selected-range license type download details."
    });

    expect(licenseCard).toHaveTextContent("License Type 12");
    expect(licenseCard).toHaveTextContent("↑ 100.00%");
    expect(licenseCard).toHaveAttribute("aria-describedby", "downloads-by-license-type-tooltip");
    expect(within(licenseCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads wala license type aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(licenseCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by License Type" });
    const table = within(dialog).getByRole("table", { name: "License Type download details" });
    expect(within(dialog).getByText(/12 license types with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search license types" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export license type downloads as CSV" })).toBeEnabled();
    expect(within(table).getByRole("rowheader", { name: "License Type 12" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /License Type 12/ })).toHaveTextContent("100.00%");
    expect(within(dialog).getByText("Total License Types: 12")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by license type ascending" }));
    expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("License Type 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(table).getByRole("row", { name: /License Type 11/ })).toHaveTextContent("↓ 50.00%");
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search license types" }), {
      target: { value: "License Type 12" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /License Type 12/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by License Type" })).not.toBeInTheDocument();
    expect(licenseCard).toHaveFocus();
  });

  it("adds selected-range Commercial and Editorial download details with growth, search, and sorting", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadTypeBreakdown = [
      { name: "Commercial", value: 9, previousValue: 6 },
      { name: "Editorial", value: 2, previousValue: 4 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const typeCard = await screen.findByRole("button", {
      name: "Downloads by Type. Show selected-range type download details."
    });

    expect(typeCard).toHaveTextContent("Commercial");
    expect(typeCard).toHaveTextContent("9 downloads by top type in selected range");
    expect(typeCard).toHaveTextContent("↑ 50.00%");
    expect(typeCard).toHaveAttribute("aria-describedby", "downloads-by-type-tooltip");
    expect(within(typeCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads wala asset type aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(typeCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Type" });
    const table = within(dialog).getByRole("table", { name: "Type download details" });
    expect(within(dialog).getByText(/2 types with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search types" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export type downloads as CSV" })).toBeEnabled();
    expect(within(table).getByRole("row", { name: /Commercial 9 6/ })).toHaveTextContent("↑ 50.00%");
    expect(within(table).getByRole("row", { name: /Editorial 2 4/ })).toHaveTextContent("↓ 50.00%");
    expect(within(table).getByRole("row", { name: /Total 11 10/ })).toHaveTextContent("↑ 10.00%");
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by type ascending" }));
    expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Commercial");
    fireEvent.click(within(table).getByRole("button", { name: "Sort by type descending" }));
    expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Editorial");
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search types" }), {
      target: { value: "Commercial" }
    });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Commercial 9 6/ })).toBeInTheDocument();
    expect(within(table).queryByRole("row", { name: /Editorial/ })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Type" })).not.toBeInTheDocument();
    expect(typeCard).toHaveFocus();
  });

  it("adds selected-range contributor download details with growth, search, sorting, pagination, and focus return", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadContributorBreakdown = Array.from({ length: 12 }, (_, index) => {
      const contributor = 12 - index;
      return {
        name: `Contributor ${contributor}`,
        value: contributor,
        orders: Math.floor(contributor / 2)
      };
    });
    mockAnalyticsResponse.data.previousDownloadContributorBreakdown = [
      { name: "Contributor 12", value: 6 },
      { name: "Contributor 11", value: 22 },
      { name: "Previous Only", value: 4 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const contributorCard = await screen.findByRole("button", {
      name: "Downloads by Contributor. Show selected-range contributor download details."
    });

    expect(contributorCard).toHaveTextContent("Contributor 12");
    expect(contributorCard).toHaveTextContent("↑ 100.00%");
    expect(contributorCard).toHaveAttribute("aria-describedby", "downloads-by-contributor-tooltip");
    expect(within(contributorCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads karne wale contributor aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(contributorCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Contributor" });
    const table = within(dialog).getByRole("table", { name: "Contributor downloads and order details" });
    expect(within(dialog).getByText(/13 contributors with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search contributors by username" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Contributor Downloads table as CSV" })).toBeEnabled();
    expect(within(table).getByRole("row", { name: /Contributor 12/ })).toHaveTextContent("100.00%");
    expect(within(dialog).getByText("Total Contributors: 13")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by contributor ascending" }));
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Contributor 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(table).getByRole("row", { name: /Contributor 11/ })).toHaveTextContent("↓ 50.00%");
    expect(within(table).getByRole("row", { name: /Contributor 12/ })).toHaveTextContent("↑ 100.00%");

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search contributors by username" }), {
      target: { value: "Previous Only" }
    });
    expect(within(table).getByRole("row", { name: /Previous Only/ })).toHaveTextContent("↓ 100.00%");
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Contributor" })).not.toBeInTheDocument();
    expect(contributorCard).toHaveFocus();
  });

  it("adds selected-range customer download details with growth, search, sorting, pagination, and focus return", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadCustomerBreakdown = Array.from({ length: 12 }, (_, index) => {
      const customer = 12 - index;
      return { name: `Customer ${customer}`, value: customer, orders: Math.floor(customer / 2) };
    });
    mockAnalyticsResponse.data.previousDownloadCustomerBreakdown = [
      { name: "Customer 12", value: 6 },
      { name: "Customer 11", value: 22 },
      { name: "Previous Only", value: 4 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const customerCard = await screen.findByRole("button", {
      name: "Downloads by Customer. Show selected-range customer download details."
    });

    expect(customerCard).toHaveTextContent("Customer 12");
    expect(customerCard).toHaveTextContent("↑ 100.00%");
    expect(customerCard).toHaveAttribute("aria-describedby", "downloads-by-customer-tooltip");
    expect(within(customerCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada actual downloads karne wale customer aur pichhli range ke mukable uski growth ya de-growth dikhata hai."
    );

    fireEvent.click(customerCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Customer" });
    const table = within(dialog).getByRole("table", { name: "Customer downloads and growth details" });
    expect(within(dialog).getByText(/13 customers with download activity · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search customers by username" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Customer Downloads table as CSV" })).toBeEnabled();
    expect(within(table).getByRole("row", { name: /Customer 12/ })).toHaveTextContent("100.00%");
    expect(within(table).getByRole("row", { name: /Customer 12/ })).toHaveTextContent("6");
    expect(within(dialog).getByText("Total Customers: 13")).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining("range=7d"),
      expect.objectContaining({ headers: expect.any(Object) })
    );

    fireEvent.click(within(table).getByRole("button", { name: "Sort by customer ascending" }));
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Customer 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(table).getByRole("row", { name: /Customer 11/ })).toHaveTextContent("↓ 50.00%");
    expect(within(table).getByRole("row", { name: /Customer 12/ })).toHaveTextContent("↑ 100.00%");

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search customers by username" }), {
      target: { value: "Previous Only" }
    });
    expect(within(table).getByRole("row", { name: /Previous Only/ })).toHaveTextContent("↓ 100.00%");
    expect(within(dialog).queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Customer" })).not.toBeInTheDocument();
    expect(customerCard).toHaveFocus();
  });

  it("shows the top country, province, and city using selected-range download totals", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({ range: "7d" }));
    mockAnalyticsResponse.data.downloadGeographyHierarchyBreakdown = [
      { country: "India", state: "Punjab", city: "Patiala", value: 55, previousValue: 30 },
      { country: "India", state: "Punjab", city: "Ludhiana", value: 15, previousValue: 10 },
      { country: "India", state: "Gujarat", city: "Ahmedabad", value: 30, previousValue: 20 },
      { country: "United States", state: "California", city: "San Francisco", value: 10, previousValue: 10 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const countryCard = await screen.findByRole("button", {
      name: "Downloads by Country. Show selected-range country, province, and city download details."
    });

    expect(countryCard).toHaveTextContent("India | Punjab | Patiala");
    expect(countryCard).toHaveTextContent("100 in India · 70 in Punjab · 55 in Patiala");
    expect(countryCard).toHaveTextContent("↑ 66.67%");
    expect(countryCard).toHaveAttribute("aria-describedby", "downloads-by-country-tooltip");
    expect(within(countryCard).getByRole("tooltip")).toHaveTextContent(
      "Chuni hui date range mein sabse zyada downloads wale country, phir us country ki top province aur us province ke top city ko dikhata hai."
    );

    fireEvent.click(countryCard);
    const dialog = await screen.findByRole("dialog", { name: "Downloads by Country" });
    const table = within(dialog).getByRole("table", { name: "Expandable country, province, and city downloads" });
    expect(within(dialog).getByText(/2 countries · expand a country to view its states and cities · last 7 days/)).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search country, province, and city" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Country Downloads table as CSV" })).toBeEnabled();

    expect(within(table).queryByRole("row", { name: /India Punjab Patiala/ })).not.toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "Expand India states" }));
    expect(within(table).getByRole("row", { name: /India Punjab 70 40/ })).toBeInTheDocument();
    expect(within(table).queryByRole("row", { name: /India Punjab Patiala/ })).not.toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "Expand Punjab cities" }));
    expect(within(table).getByRole("row", { name: /India Punjab Patiala 55 30/ })).toHaveTextContent("↑ 83.33%");
    expect(within(table).getByRole("row", { name: /India Punjab Ludhiana 15 10/ })).toHaveTextContent("↑ 50.00%");

    fireEvent.click(within(table).getByRole("button", { name: "Expand United States states" }));
    expect(within(table).getByRole("row", { name: /United States California 10 10/ })).toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "Expand California cities" }));
    expect(within(table).getByRole("row", { name: /United States California San Francisco 10 10/ })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Downloads by Country" })).not.toBeInTheDocument();
    expect(countryCard).toHaveFocus();
  });

  it("shows a red decline for Downloads by Hour compared with the previous hour", async () => {
    mockAnalyticsResponse.data.summary.downloadsThisHour = 6;
    mockAnalyticsResponse.data.summary.downloadsPreviousHour = 10;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const downloadsCard = await screen.findByRole("button", {
      name: "Downloads by Hour. Show last-hour download details."
    });

    expect(within(downloadsCard).getByText("↓ 40.00%")).toBeInTheDocument();
    expect(within(downloadsCard).getByLabelText(
      "Decline of 40.00% from the previous hour (10 downloads)"
    )).toHaveStyle({ color: "#dc2626" });
  });

  it("shows a red decline for Downloads by Day compared with yesterday", async () => {
    mockAnalyticsResponse.data.summary.downloadsToday = 2;
    mockAnalyticsResponse.data.summary.downloadsPreviousDay = 4;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const downloadsCard = await screen.findByRole("button", {
      name: "Downloads by Day. Show today's download details."
    });

    expect(within(downloadsCard).getByText("↓ 50.00%")).toBeInTheDocument();
    expect(within(downloadsCard).getByLabelText(
      "Decline of 50.00% from yesterday (4 downloads)"
    )).toHaveStyle({ color: "#dc2626" });
  });

  it("keeps analytics available when previous-hour download data is not provided", async () => {
    delete mockAnalyticsResponse.data.summary.downloadsPreviousHour;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download Analytics", exact: true }));
    const downloadsCard = await screen.findByRole("button", {
      name: "Downloads by Hour. Show last-hour download details."
    });

    expect(within(downloadsCard).getByText("N/A")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens a date-filtered searchable asset inventory from the first asset card", async () => {
    const createObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "createObjectURL");
    const revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "revokeObjectURL");
    const createObjectURL = jest.fn(() => "blob:asset-inventory");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/assets")
        ? Promise.resolve({
          data: {
            assets: [{
              id: 21,
              assetName: "Mountain Light",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "published"
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
      const assetUploadsCard = await screen.findByRole("button", { name: /Assets Uploaded/ });
      expect(await within(assetUploadsCard).findByText("→ 0.00%")).toBeInTheDocument();
      fireEvent.click(assetUploadsCard);

      expect(await screen.findByRole("dialog", { name: "Asset Inventory" })).toBeInTheDocument();
      expect(await screen.findByText("Mountain Light")).toBeInTheDocument();
      expect(screen.getByText("Photos")).toBeInTheDocument();
      expect(screen.getByText("A. Creator")).toBeInTheDocument();
      expect(screen.getByText("07-Dec-2026 02:00:00 PM IST")).toBeInTheDocument();
      expect(screen.getByText("published")).toBeInTheDocument();
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringMatching(/\/admin\/analytics\/assets\?.*range=30d/),
        expect.objectContaining({ headers: expect.any(Object) })
      );
      const inventoryRequest = axios.get.mock.calls.find(([url]) => (
        String(url).includes("/admin/analytics/assets")
      ));
      expect(new URL(inventoryRequest[0]).searchParams.get("scope")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Sort by Asset Name ascending" }));
      await waitFor(() => {
        expect(axios.get).toHaveBeenCalledWith(
          expect.stringMatching(/\/admin\/analytics\/assets\?.*sort=assetName.*direction=ascending/),
          expect.objectContaining({ headers: expect.any(Object) })
        );
      });
      fireEvent.click(screen.getByRole("button", { name: "Sort by Asset Name descending" }));
      await waitFor(() => {
        expect(axios.get).toHaveBeenCalledWith(
          expect.stringMatching(/\/admin\/analytics\/assets\?.*sort=assetName.*direction=descending/),
          expect.objectContaining({ headers: expect.any(Object) })
        );
      });

      fireEvent.click(screen.getByRole("button", { name: "Export Asset Inventory as CSV" }));
      await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(await screen.findByText("CSV download started.")).toBeInTheDocument();
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:asset-inventory"));

      fireEvent.change(screen.getByRole("searchbox", { name: "Search asset inventory" }), {
        target: { value: "landscape" }
      });
      await waitFor(() => {
        expect(axios.get).toHaveBeenCalledWith(
          expect.stringMatching(/\/admin\/analytics\/assets\?.*search=landscape/),
          expect.objectContaining({ headers: expect.any(Object) })
        );
      });
    } finally {
      anchorClick.mockRestore();
      if (createObjectURLDescriptor) Object.defineProperty(window.URL, "createObjectURL", createObjectURLDescriptor);
      else delete window.URL.createObjectURL;
      if (revokeObjectURLDescriptor) Object.defineProperty(window.URL, "revokeObjectURL", revokeObjectURLDescriptor);
      else delete window.URL.revokeObjectURL;
    }
  });

  it("shows all assets in Featured Asset Management and persists checkbox changes", async () => {
    const requests = [];
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        summary: {
          ...mockAnalyticsResponse.data.summary,
          featuredAssets: 1
        },
        salesComparison: {
          ...mockAnalyticsResponse.data.salesComparison,
          previousFeaturedAssets: 1
        }
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: [{
              id: 21,
              assetName: "Mountain Light",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "approved",
              isFeatured: false,
              likes: 1234,
              downloads: 56,
              featuredAt: null,
              featuredAtIsLastUpdated: false
            }, {
              id: 22,
              assetName: "Existing Featured",
              collection: "Templates",
              contributor: "B. Creator",
              uploadedAt: "2026-06-06T09:02:05.759Z",
              status: "approved",
              isFeatured: true,
              likes: 7,
              downloads: 2,
              featuredAt: "2026-08-11T17:48:32.642Z",
              featuredAtIsLastUpdated: true
            }],
            total: 2,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });
    axios.patch.mockResolvedValue({
      data: { asset: { id: 21, isFeatured: true, featuredAt: "2026-12-19T14:00:00.000Z" } }
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    const featuredAssetsCard = await screen.findByRole("button", { name: /Featured Assets/ });
    fireEvent.click(featuredAssetsCard);

    const dialog = await screen.findByRole("dialog", { name: "Featured Asset Management" });
    expect(await within(dialog).findByText("Mountain Light")).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Feature" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Thumbnail" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Likes ascending" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Downloads ascending" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Featured / Last Updated Date & Time (IST)" })).toBeInTheDocument();
    const mountainRow = within(dialog).getByRole("row", { name: /Mountain Light/ });
    const existingFeaturedRow = within(dialog).getByRole("row", { name: /Existing Featured/ });
    expect(existingFeaturedRow).toHaveTextContent("11-Aug-2026");
    expect(existingFeaturedRow).toHaveTextContent("(last updated)");
    expect(
      within(mountainRow).getByRole("img", { name: "Mountain Light thumbnail" }).getAttribute("src")
    ).toContain("/api/assets/21/thumbnail");
    expect(within(mountainRow).getByRole("cell", { name: "1,234" })).toBeInTheDocument();
    expect(within(mountainRow).getByRole("cell", { name: "56" })).toBeInTheDocument();
    expect(within(mountainRow).getByRole("cell", { name: "—" })).toBeInTheDocument();
    expect(requests.some((url) => (
      url.pathname.endsWith("/admin/analytics/assets") &&
      url.searchParams.get("range") === "30d" &&
      !url.searchParams.has("scope")
    ))).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Likes ascending" }));
    await waitFor(() => expect(requests.some((url) => (
      url.pathname.endsWith("/admin/analytics/assets") &&
      url.searchParams.get("sort") === "likes" &&
      url.searchParams.get("direction") === "ascending"
    ))).toBe(true));
    fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Downloads ascending" }));
    await waitFor(() => expect(requests.some((url) => (
      url.pathname.endsWith("/admin/analytics/assets") &&
      url.searchParams.get("sort") === "downloads" &&
      url.searchParams.get("direction") === "ascending"
    ))).toBe(true));

    const featureCheckbox = within(dialog).getByRole("checkbox", { name: "Feature Mountain Light" });
    expect(featureCheckbox).not.toBeChecked();
    fireEvent.click(featureCheckbox);
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/analytics\/assets\/21\/featured$/),
      { featured: true },
      expect.objectContaining({ headers: expect.any(Object) })
    ));
    await waitFor(() => expect(featureCheckbox).toBeChecked());
    await waitFor(() => {
      expect(within(dialog).getByRole("row", { name: /Mountain Light/ })).toHaveTextContent("19-Dec-2026");
    });
    expect(featuredAssetsCard).toHaveTextContent("2");
    expect(await within(dialog).findByText("Featured status updated.")).toBeInTheDocument();
  });

  it("opens Trending Assets ranked by downloads for the selected date range", async () => {
    const requests = [];
    let trendingState = false;
    let autoTrendingState = false;
    let settingsEnabled = true;
    const trendingUpdatedAt = "2026-12-19T14:00:00.000Z";
    const manualTrendingExpiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const autoTrendingExpiresAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        summary: {
          ...mockAnalyticsResponse.data.summary,
          trendingAssets: 1
        },
        salesComparison: {
          ...mockAnalyticsResponse.data.salesComparison,
          previousTrendingAssets: 0
        }
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets/trending-settings")) {
        return Promise.resolve({
          data: {
            settings: {
              downloadWindow: "30d",
              minimumDownloads: 1,
              expiryDays: 30,
              autoEnabled: settingsEnabled,
              lastAutoRunAt: null
            }
          }
        });
      }
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: requestUrl.searchParams.get("scope") === "trending" && !trendingState && !autoTrendingState
              ? []
              : [{
              id: 8,
              assetName: "Trending Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-10-28T16:45:11.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: trendingState || autoTrendingState,
              isManualTrending: trendingState,
              isAutoTrending: autoTrendingState,
              manualTrendingExpiresAt: trendingState ? manualTrendingExpiresAt : null,
              autoTrendingExpiresAt: autoTrendingState ? autoTrendingExpiresAt : null,
              autoTrendingDownloads: autoTrendingState ? 5 : null,
              trendingUpdatedAt: trendingState ? trendingUpdatedAt : null,
              likes: 3,
              downloads: 5,
              thumbnail_generated_at: null
              }],
            total: requestUrl.searchParams.get("scope") === "trending" && !trendingState && !autoTrendingState ? 0 : 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });
    axios.patch.mockImplementation((_url, body) => {
      trendingState = body.trending;
      return Promise.resolve({
        data: {
          asset: {
            id: 8,
            isTrending: trendingState,
            isManualTrending: trendingState,
            isAutoTrending: false,
            manualTrendingExpiresAt: trendingState ? manualTrendingExpiresAt : null,
            autoTrendingExpiresAt: null,
            trendingUpdatedAt
          }
        }
      });
    });
    axios.put.mockImplementation((_url, body) => {
      autoTrendingState = true;
      settingsEnabled = true;
      return Promise.resolve({
        data: {
          settings: {
            ...body,
            autoEnabled: true,
            lastAutoRunAt: null
          },
          evaluation: { updatedCount: 2 }
        }
      });
    });
    axios.delete.mockImplementation(() => {
      autoTrendingState = false;
      settingsEnabled = false;
      return Promise.resolve({ data: { settings: { autoEnabled: false } } });
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    const trendingAssetsCard = await screen.findByRole("button", { name: /Trending Assets/ });
    expect(trendingAssetsCard).toHaveTextContent("1");
    expect(trendingAssetsCard).toHaveTextContent("Downloaded in");
    fireEvent.click(trendingAssetsCard);

    const dialog = await screen.findByRole("dialog", { name: "Trending Assets" });
    expect(within(dialog).getByText("All currently live assets · all-time downloads")).toBeInTheDocument();
    const trendingFilter = within(dialog).getByRole("combobox", { name: "Filter trending assets" });
    expect(trendingFilter).toHaveValue("all");
    expect(within(dialog).getByRole("option", { name: "All Assets" })).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: "Trending" })).toBeInTheDocument();
    expect(await within(dialog).findByText(/Showing .* of 1 assets/)).toBeInTheDocument();
    const downloadWindow = within(dialog).getByRole("combobox", { name: "Automatic trending download window" });
    const minimumDownloads = within(dialog).getByRole("spinbutton", { name: "Minimum downloads" });
    const expiryDays = within(dialog).getByRole("spinbutton", { name: "Trending expiry days" });
    expect(downloadWindow).toHaveValue("30d");
    expect(minimumDownloads).toHaveValue(1);
    expect(expiryDays).toHaveValue(30);
    await waitFor(() => expect(downloadWindow).toBeEnabled());
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear trending settings fields" }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/analytics\/assets\/trending-settings$/),
      expect.objectContaining({ headers: expect.any(Object) })
    ));
    expect(downloadWindow).toHaveValue("");
    expect(minimumDownloads).toHaveValue(null);
    expect(expiryDays).toHaveValue(null);
    expect(axios.put).not.toHaveBeenCalled();
    expect(await within(dialog).findByText("Cleared · automatic trending paused.")).toBeInTheDocument();
    const trendingRow = await within(dialog).findByRole("row", { name: /Trending Mountain/ });
    expect(within(dialog).getByRole("columnheader", { name: "Thumbnail" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Downloads ascending" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Likes" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Manual / Auto" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Expires In (Days)" })).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Trending Updated Date & Time (IST)" })).toBeInTheDocument();
    const tableHeaders = within(dialog).getAllByRole("columnheader");
    expect(tableHeaders[tableHeaders.length - 1]).toHaveTextContent("Expires In (Days)");
    expect(within(dialog).queryByRole("columnheader", { name: "Feature" })).not.toBeInTheDocument();
    expect(trendingRow).toHaveTextContent("5");
    expect(
      within(trendingRow).getByRole("img", { name: "Trending Mountain thumbnail" }).getAttribute("src")
    ).toContain("/api/assets/8/thumbnail");
    expect(requests.some((url) => (
      url.pathname.endsWith("/admin/analytics/assets") &&
      url.searchParams.get("scope") === "live" &&
      url.searchParams.get("range") === "lifetime" &&
      url.searchParams.get("sort") === "downloads" &&
      url.searchParams.get("direction") === "descending"
    ))).toBe(true);

    const trendingCheckbox = within(trendingRow).getByRole("checkbox", { name: "Manually trend Trending Mountain" });
    expect(trendingCheckbox).not.toBeChecked();
    fireEvent.click(trendingCheckbox);
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/analytics\/assets\/8\/trending$/),
      { trending: true },
      expect.objectContaining({ headers: expect.any(Object) })
    ));
    await waitFor(() => expect(trendingCheckbox).toBeChecked());
    expect(within(trendingRow).getByRole("cell", { name: "2 days" })).toBeInTheDocument();
    expect(trendingRow).toHaveTextContent("19-Dec-2026");

    fireEvent.change(downloadWindow, { target: { value: "7d" } });
    fireEvent.change(minimumDownloads, { target: { value: "4" } });
    fireEvent.change(expiryDays, { target: { value: "14" } });
    const liveRequestsBeforeSave = requests.filter((url) => (
      url.pathname.endsWith("/admin/analytics/assets") && url.searchParams.get("scope") === "live"
    )).length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/analytics\/assets\/trending-settings$/),
      { downloadWindow: "7d", minimumDownloads: 4, expiryDays: 14 },
      expect.objectContaining({ headers: expect.any(Object) })
    ));
    expect(await within(dialog).findByText("Saved · 2 assets match now; next check 5 PM IST.")).toBeInTheDocument();
    expect(await within(trendingRow).findByRole("cell", { name: "5 days" })).toBeInTheDocument();
    await waitFor(() => {
      expect(requests.filter((url) => (
        url.pathname.endsWith("/admin/analytics/assets") && url.searchParams.get("scope") === "live"
      )).length).toBeGreaterThan(liveRequestsBeforeSave);
    });

    fireEvent.change(trendingFilter, { target: { value: "trending" } });
    await waitFor(() => {
      expect(requests.some((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("scope") === "trending" &&
        url.searchParams.get("range") === "lifetime"
      ))).toBe(true);
      expect(within(dialog).getByText("Manually selected Trending assets · all-time downloads")).toBeInTheDocument();
    });
  });

  it("opens Most Viewed Assets ranked by views in the selected date range", async () => {
    const requests = [];
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        assetViews: [{ name: "Most Viewed Mountain", value: 145, previousValue: 100 }]
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        requests.push(requestUrl);
        return Promise.resolve({
          data: {
            assets: [{
              id: 8,
              assetName: "Most Viewed Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-01T12:00:00.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: false,
              likes: 3,
              downloads: 5,
              views: 145,
              thumbnail_generated_at: null
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "7d" } });
    const mostViewedCard = await screen.findByRole("button", { name: /Most Viewed Assets/ });
    expect(mostViewedCard).toHaveTextContent("Most Viewed Mountain");
    expect(within(mostViewedCard).getByLabelText("Growth of 45.00% from 100 most viewed asset views")).toHaveStyle({ color: "#16a34a" });
    fireEvent.click(mostViewedCard);

    const dialog = await screen.findByRole("dialog", { name: "Most Viewed Assets" });
    expect(within(dialog).getByText("Currently live assets · ranked by views in Last 7 days")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Views ascending" })).toBeInTheDocument();
    expect(await within(dialog).findByRole("row", { name: /Most Viewed Mountain/ })).toHaveTextContent("145");
    expect(requests.some((url) => (
      url.searchParams.get("scope") === "most-viewed" &&
      url.searchParams.get("range") === "7d" &&
      url.searchParams.get("sort") === "views" &&
      url.searchParams.get("direction") === "descending"
    ))).toBe(true);
  });

  it("shows a red decline for Most Viewed Assets when views drop from the previous period", async () => {
    mockAnalyticsResponse.data.assetViews = [{
      name: "Most Viewed Mountain",
      value: 100,
      previousValue: 145
    }];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

    const mostViewedCard = await screen.findByRole("button", { name: /Most Viewed Assets/ });
    expect(within(mostViewedCard).getByLabelText("Decline of 31.03% from 145 most viewed asset views")).toHaveStyle({ color: "#dc2626" });
  });

  it("opens Most Downloaded Assets ranked by downloads in the selected date range", async () => {
    const requests = [];
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        downloadBreakdown: [{ name: "Most Downloaded Mountain", value: 12, previousValue: 8 }]
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        requests.push(requestUrl);
        return Promise.resolve({
          data: {
            assets: [{
              id: 8,
              assetName: "Most Downloaded Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-01T12:00:00.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: false,
              likes: 3,
              downloads: 12,
              views: 145,
              thumbnail_generated_at: null
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "7d" } });

    const mostDownloadedCard = await screen.findByRole("button", { name: /Most Downloaded Assets/ });
    expect(mostDownloadedCard).toHaveTextContent("Most Downloaded Mountain");
    expect(within(mostDownloadedCard).getByLabelText("Growth of 50.00% from 8 most downloaded asset downloads")).toHaveStyle({ color: "#16a34a" });
    fireEvent.click(mostDownloadedCard);

    const dialog = await screen.findByRole("dialog", { name: "Most Downloaded Assets" });
    expect(within(dialog).getByText("Currently live assets · ranked by downloads in Last 7 days")).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search asset inventory" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Most Downloaded Assets as CSV" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Downloads ascending" })).toBeInTheDocument();
    expect(await within(dialog).findByRole("row", { name: /Most Downloaded Mountain/ })).toHaveTextContent("12");
    expect(requests.some((url) => (
      url.searchParams.get("scope") === "live" &&
      url.searchParams.get("range") === "7d" &&
      url.searchParams.get("sort") === "downloads" &&
      url.searchParams.get("direction") === "descending"
    ))).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Downloads ascending" }));
    await waitFor(() => {
      expect(requests.some((url) => (
        url.searchParams.get("scope") === "live" &&
        url.searchParams.get("sort") === "downloads" &&
        url.searchParams.get("direction") === "ascending"
      ))).toBe(true);
    });

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search asset inventory" }), { target: { value: "Mountain" } });
    await waitFor(() => {
      expect(requests.some((url) => (
        url.searchParams.get("scope") === "live" &&
        url.searchParams.get("search") === "Mountain"
      ))).toBe(true);
    });
  });

  it("shows a red decline for Most Downloaded Assets when downloads fall from the previous period", async () => {
    mockAnalyticsResponse.data.downloadBreakdown = [{
      name: "Most Downloaded Mountain",
      value: 10,
      previousValue: 20
    }];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

    const mostDownloadedCard = await screen.findByRole("button", { name: /Most Downloaded Assets/ });
    expect(within(mostDownloadedCard).getByLabelText("Decline of 50.00% from 20 most downloaded asset downloads")).toHaveStyle({ color: "#dc2626" });
  });

  it("opens Most Liked Assets ranked by likes in the selected date range", async () => {
    const requests = [];
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        assetLikes: [{ name: "Most Liked Mountain", value: 12, previousValue: 8 }]
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        requests.push(requestUrl);
        return Promise.resolve({
          data: {
            assets: [{
              id: 8,
              assetName: "Most Liked Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-01T12:00:00.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: false,
              likes: 12,
              downloads: 5,
              views: 145,
              thumbnail_generated_at: null
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "7d" } });

    const mostLikedCard = await screen.findByRole("button", { name: /Most Liked Assets/ });
    expect(mostLikedCard).toHaveTextContent("Most Liked Mountain");
    expect(within(mostLikedCard).getByLabelText("Growth of 50.00% from 8 most liked asset likes")).toHaveStyle({ color: "#16a34a" });
    fireEvent.click(mostLikedCard);

    const dialog = await screen.findByRole("dialog", { name: "Most Liked Assets" });
    expect(within(dialog).getByText("Currently live assets · ranked by likes in Last 7 days")).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search asset inventory" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Most Liked Assets as CSV" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Likes in Range ascending" })).toBeInTheDocument();
    expect(await within(dialog).findByRole("row", { name: /Most Liked Mountain/ })).toHaveTextContent("12");
    expect(requests.some((url) => (
      url.searchParams.get("scope") === "most-liked" &&
      url.searchParams.get("range") === "7d" &&
      url.searchParams.get("sort") === "likes" &&
      url.searchParams.get("direction") === "descending"
    ))).toBe(true);

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search asset inventory" }), { target: { value: "Mountain" } });
    await waitFor(() => {
      expect(requests.some((url) => (
        url.searchParams.get("scope") === "most-liked" &&
        url.searchParams.get("search") === "Mountain"
      ))).toBe(true);
    });
  });

  it("shows a red decline for Most Liked Assets when likes fall from the previous period", async () => {
    mockAnalyticsResponse.data.assetLikes = [{
      name: "Most Liked Mountain",
      value: 1,
      previousValue: 2
    }];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

    const mostLikedCard = await screen.findByRole("button", { name: /Most Liked Assets/ });
    expect(mostLikedCard).toHaveTextContent("1 like ·");
    expect(within(mostLikedCard).getByLabelText("Decline of 50.00% from 2 most liked asset likes")).toHaveStyle({ color: "#dc2626" });
  });

  it("opens Lowest Liked Assets with only assets liked during the selected range", async () => {
    const requests = [];
    const analyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        assetLikesLowest: [{ name: "Least Liked Mountain", value: 1, previousValue: 2 }]
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        requests.push(requestUrl);
        return Promise.resolve({
          data: {
            assets: [{
              id: 8,
              assetName: "Least Liked Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-01T12:00:00.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: false,
              likes: 1,
              downloads: 5,
              views: 145,
              thumbnail_generated_at: null
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(analyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "7d" } });

    const lowestLikedCard = await screen.findByRole("button", { name: /Lowest Liked Assets/ });
    expect(lowestLikedCard).toHaveTextContent("Least Liked Mountain");
    expect(lowestLikedCard).toHaveTextContent("1 like ·");
    expect(within(lowestLikedCard).getByLabelText("Decline of 50.00% from 2 lowest liked asset likes")).toHaveStyle({ color: "#dc2626" });
    fireEvent.click(lowestLikedCard);

    const dialog = await screen.findByRole("dialog", { name: "Lowest Liked Assets" });
    expect(within(dialog).getByText("Currently live assets · ranked by lowest likes in Last 7 days (minimum 1)")).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search asset inventory" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Lowest Liked Assets as CSV" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sort by Likes in Range descending" })).toBeInTheDocument();
    expect(await within(dialog).findByRole("row", { name: /Least Liked Mountain/ })).toHaveTextContent("1");
    expect(requests.some((url) => (
      url.searchParams.get("scope") === "least-liked" &&
      url.searchParams.get("range") === "7d" &&
      url.searchParams.get("sort") === "likes" &&
      url.searchParams.get("direction") === "ascending"
    ))).toBe(true);

    fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search asset inventory" }), { target: { value: "Mountain" } });
    await waitFor(() => {
      expect(requests.some((url) => (
        url.searchParams.get("scope") === "least-liked" &&
        url.searchParams.get("search") === "Mountain"
      ))).toBe(true);
    });
  });

  it("opens Most Favorited Assets ranked by add-to-favorites activity", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: [{
              id: 9,
              assetName: "Favorite Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-01T12:00:00.000Z",
              status: "approved",
              isFeatured: false,
              isTrending: false,
              views: 20,
              favorites: 3,
              downloads: 2,
              thumbnail_generated_at: null
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve({
        ...mockAnalyticsResponse,
        data: {
          ...mockAnalyticsResponse.data,
          assetFavorites: [{ name: "Favorite Mountain", value: 3, previousValue: 1 }]
        }
      });
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Date range" }), { target: { value: "7d" } });

    const card = await screen.findByRole("button", { name: /Most Favorited Assets/ });
    expect(card).toHaveTextContent("Favorite Mountain");
    expect(card).toHaveTextContent("3 favorites");
    fireEvent.click(card);

    const dialog = await screen.findByRole("dialog", { name: "Most Favorited Assets" });
    expect(within(dialog).getByText("Currently live assets · ranked by favorites in Last 7 days")).toBeInTheDocument();
    expect(within(dialog).getByRole("columnheader", { name: "Favorites in Range" })).toBeInTheDocument();
    expect(await within(dialog).findByRole("row", { name: /Favorite Mountain/ })).toHaveTextContent("3");
  });

  it("refreshes Featured Asset Management metrics every 30 seconds", async () => {
    let assetInventoryLoads = 0;
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        assetInventoryLoads += 1;
        return Promise.resolve({
          data: {
            assets: [{
              id: 21,
              assetName: "Mountain Light",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "approved",
              isFeatured: false,
              likes: assetInventoryLoads,
              downloads: 56
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    const setIntervalSpy = jest.spyOn(window, "setInterval");

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", { name: /Featured Assets/ }));

      const dialog = await screen.findByRole("dialog", { name: "Featured Asset Management" });
      const mountainRow = await within(dialog).findByRole("row", { name: /Mountain Light/ });
      const likesCell = mountainRow.querySelector(".gfx-analytics__asset-inventory-metric-cell");
      expect(likesCell).toHaveTextContent("1");

      const refreshCallbacks = setIntervalSpy.mock.calls
        .filter(([, delay]) => delay === 30000)
        .map(([callback]) => callback);
      expect(refreshCallbacks.length).toBeGreaterThan(0);
      const previousLoads = assetInventoryLoads;
      await act(async () => {
        refreshCallbacks.forEach((callback) => callback());
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(assetInventoryLoads).toBe(previousLoads + 1);
        expect(likesCell).toHaveTextContent("2");
      });
    } finally {
      setIntervalSpy.mockRestore();
    }
  });

  it("filters Featured Asset Management to only featured assets", async () => {
    const requests = [];
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        const assets = requestUrl.searchParams.get("feature") === "featured"
          ? [{
            id: 21,
            assetName: "Featured Mountain",
            collection: "Photos",
            contributor: "A. Creator",
            uploadedAt: "2026-12-07T08:30:00.000Z",
            status: "approved",
            isFeatured: true
          }]
          : [
            {
              id: 21,
              assetName: "Featured Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "approved",
              isFeatured: true
            },
            {
              id: 22,
              assetName: "Unfeatured Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-06T08:30:00.000Z",
              status: "approved",
              isFeatured: false
            }
          ];
        return Promise.resolve({
          data: { assets, total: assets.length, page: 1, pageSize: 20, totalPages: 1 }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: /Featured Assets/ }));

    const dialog = await screen.findByRole("dialog", { name: "Featured Asset Management" });
    expect(await within(dialog).findByText("Unfeatured Mountain")).toBeInTheDocument();
    const featureFilter = within(dialog).getByRole("combobox", { name: "Filter assets" });
    const searchInput = within(dialog).getByRole("searchbox", { name: "Search asset inventory" });
    expect(featureFilter).toHaveValue("all");
    expect(
      featureFilter.closest("label").compareDocumentPosition(searchInput.closest("label")) &
      Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.change(featureFilter, { target: { value: "featured" } });
    expect(await within(dialog).findByText("Featured Mountain")).toBeInTheDocument();
    await waitFor(() => expect(requests.some((url) => (
      url.pathname.endsWith("/admin/analytics/assets") &&
      url.searchParams.get("feature") === "featured"
    ))).toBe(true));
    await waitFor(() => expect(within(dialog).queryByText("Unfeatured Mountain")).not.toBeInTheDocument());
    expect(within(dialog).getByText(/Featured assets during/)).toBeInTheDocument();
  });

  it("opens a published-only inventory and compares its selected-range count", async () => {
    const createObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "createObjectURL");
    const revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "revokeObjectURL");
    const createObjectURL = jest.fn(() => "blob:published-inventory");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const requests = [];
    const previousAnalyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        summary: {
          ...mockAnalyticsResponse.data.summary,
          approvalRateApprovedUploads: 12
        }
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: [{
              id: 21,
              assetName: "Published Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "published"
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      if (requestUrl.pathname.endsWith("/admin/analytics/dashboard") && requestUrl.searchParams.get("range") === "custom") {
        return Promise.resolve(previousAnalyticsResponse);
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

      const publishedAssetsCard = await screen.findByRole("button", { name: /Published Assets/ });
      expect(publishedAssetsCard).toHaveTextContent("24");
      expect(publishedAssetsCard).toHaveTextContent("100.00%");
      fireEvent.click(publishedAssetsCard);

      const dialog = await screen.findByRole("dialog", { name: "Published Asset Inventory" });
      expect(await within(dialog).findByText("Published Mountain")).toBeInTheDocument();
      expect(within(dialog).getByRole("searchbox", { name: "Search published asset inventory" })).toBeInTheDocument();
      expect(requests.some((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("range") === "30d" &&
        url.searchParams.get("scope") === "published"
      ))).toBe(true);

      fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Asset Name ascending" }));
      await waitFor(() => {
        expect(requests.some((url) => (
          url.pathname.endsWith("/admin/analytics/assets") &&
          url.searchParams.get("scope") === "published" &&
          url.searchParams.get("sort") === "assetName" &&
          url.searchParams.get("direction") === "ascending"
        ))).toBe(true);
      });
      fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search published asset inventory" }), {
        target: { value: "published mountain" }
      });
      await waitFor(() => {
        expect(requests.some((url) => (
          url.pathname.endsWith("/admin/analytics/assets") &&
          url.searchParams.get("scope") === "published" &&
          url.searchParams.get("search") === "published mountain"
        ))).toBe(true);
      });

      fireEvent.click(within(dialog).getByRole("button", { name: "Export Published Asset Inventory as CSV" }));
      await waitFor(() => {
        expect(anchorClick).toHaveBeenCalledTimes(1);
        expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      });
      expect(requests.filter((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("scope") === "published"
      )).length).toBeGreaterThanOrEqual(3);
    } finally {
      anchorClick.mockRestore();
      if (createObjectURLDescriptor) Object.defineProperty(window.URL, "createObjectURL", createObjectURLDescriptor);
      else delete window.URL.createObjectURL;
      if (revokeObjectURLDescriptor) Object.defineProperty(window.URL, "revokeObjectURL", revokeObjectURLDescriptor);
      else delete window.URL.revokeObjectURL;
    }
  });

  it("opens a pending-only inventory and compares its selected-range count", async () => {
    const createObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "createObjectURL");
    const revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "revokeObjectURL");
    const createObjectURL = jest.fn(() => "blob:pending-inventory");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const requests = [];
    const previousAnalyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        summary: { ...mockAnalyticsResponse.data.summary, pendingAssets: 2 }
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: [{
              id: 22,
              assetName: "Pending Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "pending"
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      if (requestUrl.pathname.endsWith("/admin/analytics/dashboard") && requestUrl.searchParams.get("range") === "custom") {
        return Promise.resolve(previousAnalyticsResponse);
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

      const pendingAssetsCard = await screen.findByRole("button", { name: /Pending Assets/ });
      expect(pendingAssetsCard).toHaveTextContent("6");
      expect(pendingAssetsCard).toHaveTextContent("200.00%");
      fireEvent.click(pendingAssetsCard);

      const dialog = await screen.findByRole("dialog", { name: "Pending Asset Inventory" });
      expect(await within(dialog).findByText("Pending Mountain")).toBeInTheDocument();
      expect(within(dialog).getByRole("searchbox", { name: "Search pending asset inventory" })).toBeInTheDocument();
      expect(requests.some((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("range") === "30d" &&
        url.searchParams.get("scope") === "pending"
      ))).toBe(true);

      fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Asset Name ascending" }));
      await waitFor(() => {
        expect(requests.some((url) => (
          url.pathname.endsWith("/admin/analytics/assets") &&
          url.searchParams.get("scope") === "pending" &&
          url.searchParams.get("sort") === "assetName" &&
          url.searchParams.get("direction") === "ascending"
        ))).toBe(true);
      });

      fireEvent.click(within(dialog).getByRole("button", { name: "Export Pending Asset Inventory as CSV" }));
      await waitFor(() => {
        expect(anchorClick).toHaveBeenCalledTimes(1);
        expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      });
      expect(requests.filter((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("scope") === "pending"
      )).length).toBeGreaterThanOrEqual(2);
    } finally {
      anchorClick.mockRestore();
      if (createObjectURLDescriptor) Object.defineProperty(window.URL, "createObjectURL", createObjectURLDescriptor);
      else delete window.URL.createObjectURL;
      if (revokeObjectURLDescriptor) Object.defineProperty(window.URL, "revokeObjectURL", revokeObjectURLDescriptor);
      else delete window.URL.revokeObjectURL;
    }
  });

  it("opens a rejected-only inventory and compares its selected-range count", async () => {
    const createObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "createObjectURL");
    const revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(window.URL, "revokeObjectURL");
    const createObjectURL = jest.fn(() => "blob:rejected-inventory");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const requests = [];
    const previousAnalyticsResponse = {
      ...mockAnalyticsResponse,
      data: {
        ...mockAnalyticsResponse.data,
        summary: { ...mockAnalyticsResponse.data.summary, rejectionRateRejectedUploads: 1 }
      }
    };
    axios.get.mockImplementation((url) => {
      const requestUrl = new URL(String(url), "http://localhost");
      requests.push(requestUrl);
      if (requestUrl.pathname.endsWith("/admin/analytics/assets")) {
        return Promise.resolve({
          data: {
            assets: [{
              id: 23,
              assetName: "Rejected Mountain",
              collection: "Photos",
              contributor: "A. Creator",
              uploadedAt: "2026-12-07T08:30:00.000Z",
              status: "rejected"
            }],
            total: 1,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      if (requestUrl.pathname.endsWith("/admin/analytics/dashboard") && requestUrl.searchParams.get("range") === "custom") {
        return Promise.resolve(previousAnalyticsResponse);
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Asset Analytics", exact: true }));

      const rejectedAssetsCard = await screen.findByRole("button", { name: /Rejected Assets/ });
      expect(rejectedAssetsCard).toHaveTextContent("3");
      expect(rejectedAssetsCard).toHaveTextContent("200.00%");
      fireEvent.click(rejectedAssetsCard);

      const dialog = await screen.findByRole("dialog", { name: "Rejected Asset Inventory" });
      expect(await within(dialog).findByText("Rejected Mountain")).toBeInTheDocument();
      expect(within(dialog).getByRole("searchbox", { name: "Search rejected asset inventory" })).toBeInTheDocument();
      expect(requests.some((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("range") === "30d" &&
        url.searchParams.get("scope") === "rejected"
      ))).toBe(true);

      fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Asset Name ascending" }));
      await waitFor(() => {
        expect(requests.some((url) => (
          url.pathname.endsWith("/admin/analytics/assets") &&
          url.searchParams.get("scope") === "rejected" &&
          url.searchParams.get("sort") === "assetName" &&
          url.searchParams.get("direction") === "ascending"
        ))).toBe(true);
      });

      fireEvent.click(within(dialog).getByRole("button", { name: "Export Rejected Asset Inventory as CSV" }));
      await waitFor(() => {
        expect(anchorClick).toHaveBeenCalledTimes(1);
        expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      });
      expect(requests.filter((url) => (
        url.pathname.endsWith("/admin/analytics/assets") &&
        url.searchParams.get("scope") === "rejected"
      )).length).toBeGreaterThanOrEqual(2);
    } finally {
      anchorClick.mockRestore();
      if (createObjectURLDescriptor) Object.defineProperty(window.URL, "createObjectURL", createObjectURLDescriptor);
      else delete window.URL.createObjectURL;
      if (revokeObjectURLDescriptor) Object.defineProperty(window.URL, "revokeObjectURL", revokeObjectURLDescriptor);
      else delete window.URL.revokeObjectURL;
    }
  });

  it("hides Insight Recommendations in Contributor and Subscription Analytics only", async () => {
    render(<AdminAnalyticsPage />);
    expect(await screen.findByText("Insight Recommendations")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    expect(screen.queryByText("Insight Recommendations")).not.toBeInTheDocument();
    expect(screen.getByText("Geo Reach").closest(".gfx-analytics__support-grid")).toHaveClass("gfx-analytics__support-grid--single");

    fireEvent.click(screen.getByRole("button", { name: "Executive Dashboard", exact: true }));
    expect(await screen.findByText("Insight Recommendations")).toBeInTheDocument();
    expect(screen.getByText("Geo Reach").closest(".gfx-analytics__support-grid")).not.toHaveClass("gfx-analytics__support-grid--single");

    fireEvent.click(screen.getByRole("button", { name: "Contributor Analytics", exact: true }));
    expect(screen.queryByText("Insight Recommendations")).not.toBeInTheDocument();
    expect(screen.getByText("Geo Reach").closest(".gfx-analytics__support-grid")).toHaveClass("gfx-analytics__support-grid--single");

    fireEvent.click(screen.getByRole("button", { name: "Customer Analytics", exact: true }));
    expect(await screen.findByText("Insight Recommendations")).toBeInTheDocument();
    expect(screen.getByText("Geo Reach").closest(".gfx-analytics__support-grid")).not.toHaveClass("gfx-analytics__support-grid--single");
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

  it("compares New Contributors growth and degrowth with the exact previous date range", async () => {
    mockAnalyticsResponse.data.summary.newContributors = 8;
    mockAnalyticsResponse.data.salesComparison.previousNewContributors = 4;

    const firstRender = render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

    let card = (await screen.findByText("New Contributors")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within(card).getByText(/Compared with Oct 8 to Nov 7, 2026/)).toBeInTheDocument();
    expect(within(card).getByLabelText("Growth of 100.00% from 4 new contributors")).toHaveStyle({ color: "#16a34a" });

    firstRender.unmount();
    mockAnalyticsResponse.data.summary.newContributors = 2;
    mockAnalyticsResponse.data.salesComparison.previousNewContributors = 5;

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

    card = (await screen.findByText("New Contributors")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("↓ 60.00%")).toBeInTheDocument();
    expect(within(card).getByLabelText("Decline of 60.00% from 5 new contributors")).toHaveStyle({ color: "#dc2626" });
  });

  it("opens searchable, sortable Pending Reviews details", async () => {
    mockAnalyticsResponse.data.salesComparison = {
      ...mockAnalyticsResponse.data.salesComparison,
      previousPendingAssets: 6
    };
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/pending-assets")) {
        return Promise.resolve({
          data: {
            assets: [
              { id: 101, title: "Aurora", filename: "aurora.jpg", collection: "Photos", category: "Nature", username: "varsha", status: "pending", uploadedAt: "2026-12-10T10:00:00.000Z" }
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
    axios.put.mockResolvedValue({ data: { id: 101, status: "approved" } });
    axios.delete.mockResolvedValue({ data: { success: true } });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

    const pendingCard = (await screen.findByText("Pending Reviews")).closest(".gfx-analytics__metric-card");
    expect(within(pendingCard).getByLabelText("→ 0.00%")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Pending Reviews. Show pending asset details." }));
    const dialog = await screen.findByRole("dialog", { name: "Pending Reviews details" });
    expect(within(dialog).getByRole("searchbox", { name: "Search pending assets" })).toBeInTheDocument();
    expect(within(dialog).getByRole("table", { name: "Pending Reviews asset details" })).toBeInTheDocument();
    expect(within(dialog).getByText("Aurora")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "View asset 101" })).toHaveAttribute("href", "/asset/aurora-101");
    expect(within(dialog).getByRole("button", { name: "Approve asset 101" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Reject asset 101" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Delete asset 101" })).toBeEnabled();
    expect(within(dialog).getByRole("link", { name: "View asset 101" })).toHaveClass("gfx-analytics__pending-review-action--view");
    expect(within(dialog).getByRole("button", { name: "Approve asset 101" })).toHaveClass("gfx-analytics__pending-review-action--approve");
    expect(within(dialog).getByRole("button", { name: "Reject asset 101" })).toHaveClass("gfx-analytics__pending-review-action--reject");
    expect(within(dialog).getByRole("button", { name: "Delete asset 101" })).toHaveClass("gfx-analytics__pending-review-action--delete");
    expect(within(dialog).getByRole("button", { name: "Export Pending Reviews table as CSV" })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve asset 101" }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith(
      expect.stringContaining("/admin/approve/101"),
      {},
      expect.objectContaining({ headers: expect.any(Object) })
    ));
  });

  it("ranks the Top Contributor by uploads in the selected date range", async () => {
    mockAnalyticsResponse.data.uploadContributorBreakdown = [
      { name: "Ava Stone", value: 12 },
      { name: "Zane Fox", value: 7 }
    ];
    mockAnalyticsResponse.data.salesComparison = {
      ...mockAnalyticsResponse.data.salesComparison,
      previousTopUploadContributorUploads: 8
    };
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/top-upload-contributors")) {
        return Promise.resolve({
          data: {
            contributors: [
              { id: 12, fullName: "Ava Stone", username: "ava", email: "ava@test.com", status: "active", uploads: 12, approved: 8, pending: 2, rejected: 2 },
              { id: 13, fullName: "Zane Fox", username: "zane", email: "zane@test.com", status: "active", uploads: 7, approved: 5, pending: 1, rejected: 1 }
            ],
            total: 2,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });

      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

    const card = (await screen.findByText("Top Contributors")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("Ava Stone")).toBeInTheDocument();
    expect(within(card).getByText("12 total uploads in selected range")).toBeInTheDocument();
    expect(within(card).getByText("↑ 50.00%")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Top Contributors. Show contributor details." }));
    const dialog = await screen.findByRole("dialog", { name: "Top Contributors details" });
    expect(within(dialog).getByRole("searchbox", { name: "Search top contributors" })).toBeInTheDocument();
    expect(within(dialog).getByRole("table", { name: "Top Contributors upload details" })).toBeInTheDocument();
    expect(within(dialog).getByText("Ava Stone")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Top Contributors table as CSV" })).toBeEnabled();
  });

  it("shows the best contributor upload hour in the selected date range", async () => {
    mockAnalyticsResponse.data.uploadHourBreakdown = [
      { hour: 10, value: 8 },
      { hour: 11, value: 3 }
    ];
    mockAnalyticsResponse.data.previousUploadHourBreakdown = [
      { hour: 10, value: 4 },
      { hour: 12, value: 2 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    const card = await screen.findByRole("button", {
      name: "Best Contributor Upload Time. Show upload hour details."
    });
    expect(card).toHaveTextContent("10:00 AM–11:00 AM");
    expect(card).toHaveTextContent("8 uploads by contributors");
    expect(card).toHaveTextContent("↑ 100.00%");

    fireEvent.click(card);
    const dialog = screen.getByRole("dialog", { name: "Contributor Upload Hours" });
    const table = within(dialog).getByRole("table", { name: "Contributor upload hour details" });
    expect(within(table).getByRole("row", { name: /10:00 AM–11:00 AM/ })).toHaveTextContent("8");
    expect(within(table).getByRole("row", { name: /10:00 AM–11:00 AM/ })).toHaveTextContent("4");
    expect(within(table).getByRole("row", { name: /10:00 AM–11:00 AM/ })).toHaveTextContent("100.00%");
    expect(within(table).getByRole("row", { name: /12:00 PM–1:00 PM/ })).toHaveTextContent("2");
  });

  it("shows contributors who have not logged in during the past 90 days", async () => {
    mockAnalyticsResponse.data.summary.inactiveContributors = 3;
    axios.get.mockImplementation((url) => (
      String(url).includes("/admin/analytics/inactive-contributors")
        ? Promise.resolve({
          data: {
            contributors: [
              {
                id: 12,
                fullName: "Ava Stone",
                username: "ava",
                email: "ava@test.com",
                status: "active",
                createdAt: "2026-10-01T00:00:00Z",
                lastLoginAt: "2026-06-01T00:00:00Z",
                totalUploads: 8,
                approvedUploads: 5,
                pendingUploads: 2,
                rejectedUploads: 1
              }
            ],
            total: 1
          }
        })
        : Promise.resolve(mockAnalyticsResponse)
    ));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    const card = await screen.findByRole("button", {
      name: "Inactive Contributors. Show inactive contributor details."
    });
    expect(card).toHaveTextContent("3");
    expect(card).toHaveTextContent("No login in the past 90 days");

    fireEvent.click(card);
    const dialog = screen.getByRole("dialog", { name: "Inactive Contributors" });
    expect(dialog).toHaveTextContent("Contributors who have not logged in during the past 90 days");
    expect(dialog).toHaveTextContent("including those who have never logged in");
    const table = await within(dialog).findByRole("table", { name: "Inactive contributor details" });
    expect(within(table).getByRole("columnheader", { name: "Status" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Ava Stone/ })).toHaveTextContent("ava@test.com");
    expect(within(table).getByRole("row", { name: /Ava Stone/ })).toHaveTextContent("active");
    expect(within(table).getByRole("row", { name: /Ava Stone/ })).toHaveTextContent("01-Oct-2026");
    expect(within(table).getByRole("row", { name: /Ava Stone/ })).toHaveTextContent("01-Jun-2026");
    expect(within(table).getByRole("row", { name: /Ava Stone/ })).toHaveTextContent("8");
    expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("8");
  });

  it("compares Approval Rate by date range and opens searchable contributor totals", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({
      range: "custom",
      startDate: "2026-11-08",
      endDate: "2026-12-08"
    }));
    const contributors = [
      { id: 12, fullName: "Ava Stone", username: "ava", email: "ava@test.com", status: "active", uploads: 20, approved: 16, pending: 2, rejected: 2 },
      { id: 13, fullName: "Zane Fox", username: "zane", email: "zane@test.com", status: "active", uploads: 10, approved: 8, pending: 1, rejected: 1 },
      { id: 99, fullName: "Maya Kapoor (Deleted account)", username: "Deleted account", email: "Unknown", status: "deleted", uploads: 3, approved: 3, pending: 0, rejected: 0 }
    ];
    mockAnalyticsResponse.data.summary.approvalRateTotalUploads = 33;
    mockAnalyticsResponse.data.summary.approvalRateApprovedUploads = 27;
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/top-upload-contributors")) {
        const requestUrl = new URL(String(url), "http://localhost");
        const search = requestUrl.searchParams.get("search");
        const rows = search ? contributors.filter((contributor) => contributor.fullName.includes(search)) : contributors;
        const uploads = rows.reduce((total, contributor) => total + contributor.uploads, 0);
        const approved = rows.reduce((total, contributor) => total + contributor.approved, 0);
        const rejected = rows.reduce((total, contributor) => total + contributor.rejected, 0);
        return Promise.resolve({
          data: {
            contributors: rows,
            totals: { totalUploads: uploads, approvedUploads: approved, rejectedUploads: rejected },
            total: rows.length,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:approval-rate");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

      const card = (await screen.findByText("Approval Rate")).closest(".gfx-analytics__metric-card");
      expect(within(card).getByText("81.82%")).toBeInTheDocument();
      expect(within(card).getByLabelText("Growth of 36.36% from 60.00 asset approval rate")).toHaveTextContent("↑ 36.36%");
      expect(within(card).getByText(/27 of 33 uploaded assets approved in selected range/)).toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", {
        name: "Approval Rate. Show contributor approval details."
      }));
      const dialog = await screen.findByRole("dialog", { name: "Approval Rate details" });
      expect(within(dialog).getByRole("searchbox", { name: "Search approval rate contributors" })).toBeInTheDocument();
      expect(Number(within(dialog).getByRole("progressbar", { name: "Overall approval rate" }).getAttribute("aria-valuenow"))).toBeCloseTo(81.82, 2);
      expect(within(dialog).getByText("27 approved from 33 uploaded assets")).toBeInTheDocument();
      expect(within(dialog).getByText("Overall approval rate = approved assets ÷ all uploaded assets · 27 ÷ 33 = 81.82%")).toBeInTheDocument();
      const table = await within(dialog).findByRole("table", { name: "Approval Rate contributor details" });
      expect(within(table).getByRole("columnheader", { name: /Total uploads/ })).toBeInTheDocument();
      expect(within(table).getByText("Ava Stone")).toBeInTheDocument();
      expect(within(table).getByText("Zane Fox")).toBeInTheDocument();
      expect(within(table).getByText("Maya Kapoor (Deleted account)")).toBeInTheDocument();
      expect(within(table).getAllByText("80.00%")).toHaveLength(2);
      const contributorSubtotalRow = within(table).getByRole("row", { name: /^— Contributor subtotal —/ });
      expect(contributorSubtotalRow).toHaveTextContent("33");
      expect(contributorSubtotalRow).toHaveTextContent("27");
      const overallTotalRow = within(table).getByRole("row", { name: /^— All assets total —/ });
      expect(overallTotalRow).toHaveTextContent("33");
      expect(overallTotalRow).toHaveTextContent("27");
      expect(overallTotalRow).toHaveTextContent("81.82%");

      const search = within(dialog).getByRole("searchbox", { name: "Search approval rate contributors" });
      fireEvent.change(search, { target: { value: "Ava" } });
      await waitFor(() => {
        expect(axios.get.mock.calls.some(([url]) => (
          String(url).includes("/admin/analytics/top-upload-contributors") &&
          String(url).includes("range=custom") &&
          String(url).includes("from=2026-11-08") &&
          String(url).includes("to=2026-12-08") &&
          String(url).includes("search=Ava")
        ))).toBe(true);
      });
      const filteredTable = await within(dialog).findByRole("table", { name: "Approval Rate contributor details" });
      expect(within(filteredTable).getByText("Ava Stone")).toBeInTheDocument();
      expect(within(filteredTable).queryByText("Zane Fox")).not.toBeInTheDocument();
      const exportButton = within(dialog).getByRole("button", { name: "Export Approval Rate table as CSV" });
      expect(exportButton).toBeEnabled();
      expect(exportButton.querySelector("svg")).not.toBeNull();
      expect(exportButton).not.toHaveTextContent("Export CSV");
      fireEvent.click(exportButton);
      await waitFor(() => expect(createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8;" })
      ));
      expect(anchorClick).toHaveBeenCalled();
      await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("CSV download started."));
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

  it("compares Rejection Rate by date range and opens searchable contributor totals", async () => {
    localStorage.setItem("admin-analytics-date-range", JSON.stringify({
      range: "custom",
      startDate: "2026-11-08",
      endDate: "2026-12-08"
    }));
    const contributors = [
      { id: 12, fullName: "Ava Stone", username: "ava", email: "ava@test.com", status: "active", uploads: 20, approved: 16, pending: 2, rejected: 2 },
      { id: 13, fullName: "Zane Fox", username: "zane", email: "zane@test.com", status: "active", uploads: 10, approved: 8, pending: 1, rejected: 1 },
      { id: 99, fullName: "Maya Kapoor (Deleted account)", username: "Deleted account", email: "Unknown", status: "deleted", uploads: 3, approved: 3, pending: 0, rejected: 0 }
    ];
    mockAnalyticsResponse.data.summary.approvalRateTotalUploads = 40;
    mockAnalyticsResponse.data.summary.rejectionRateRejectedUploads = 6;
    mockAnalyticsResponse.data.salesComparison.previousRejectionRate = 20;
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/top-upload-contributors")) {
        const requestUrl = new URL(String(url), "http://localhost");
        const search = requestUrl.searchParams.get("search");
        const rows = search ? contributors.filter((contributor) => contributor.fullName.includes(search)) : contributors;
        const totals = rows.reduce((result, contributor) => ({
          totalUploads: result.totalUploads + contributor.uploads,
          approvedUploads: result.approvedUploads + contributor.approved,
          rejectedUploads: result.rejectedUploads + contributor.rejected
        }), { totalUploads: 0, approvedUploads: 0, rejectedUploads: 0 });
        return Promise.resolve({
          data: {
            contributors: rows,
            totals,
            total: rows.length,
            page: 1,
            pageSize: 20,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:rejection-rate");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

      const card = (await screen.findByText("Rejection Rate")).closest(".gfx-analytics__metric-card");
      expect(within(card).getByText("15.00%")).toBeInTheDocument();
      const rejectionTrend = within(card).getByLabelText("Decline of 25.00% from 20.00 asset rejection rate");
      expect(rejectionTrend).toHaveTextContent("↓ 25.00%");
      expect(rejectionTrend).toHaveStyle({ color: "rgb(22, 163, 74)" });
      expect(within(card).getByText(/6 of 40 uploaded assets rejected in selected range/)).toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", {
        name: "Rejection Rate. Show contributor rejection details."
      }));
      const dialog = await screen.findByRole("dialog", { name: "Rejection Rate details" });
      expect(within(dialog).getByRole("searchbox", { name: "Search rejection rate contributors" })).toBeInTheDocument();
      expect(Number(within(dialog).getByRole("progressbar", { name: "Overall rejection rate" }).getAttribute("aria-valuenow"))).toBeCloseTo(15, 2);
      expect(within(dialog).getByText("6 rejected from 40 uploaded assets")).toBeInTheDocument();
      expect(within(dialog).getByText("Overall rejection rate = rejected assets ÷ all uploaded assets · 6 ÷ 40 = 15.00%")).toBeInTheDocument();
      const table = await within(dialog).findByRole("table", { name: "Rejection Rate contributor details" });
      expect(within(table).getByRole("columnheader", { name: /Rejected uploads/ })).toBeInTheDocument();
      expect(within(table).getByText("Ava Stone")).toBeInTheDocument();
      expect(within(table).getByText("Maya Kapoor (Deleted account)")).toBeInTheDocument();
      const contributorSubtotalRow = within(table).getByRole("row", { name: /^— Contributor subtotal —/ });
      expect(contributorSubtotalRow).toHaveTextContent("33");
      expect(contributorSubtotalRow).toHaveTextContent("3");
      expect(contributorSubtotalRow).toHaveTextContent("9.09%");
      const overallTotalRow = within(table).getByRole("row", { name: /^— All assets total —/ });
      expect(overallTotalRow).toHaveTextContent("40");
      expect(overallTotalRow).toHaveTextContent("6");
      expect(overallTotalRow).toHaveTextContent("15.00%");

      const search = within(dialog).getByRole("searchbox", { name: "Search rejection rate contributors" });
      fireEvent.change(search, { target: { value: "Maya" } });
      await waitFor(() => {
        expect(axios.get.mock.calls.some(([url]) => (
          String(url).includes("/admin/analytics/top-upload-contributors") &&
          String(url).includes("range=custom") &&
          String(url).includes("from=2026-11-08") &&
          String(url).includes("to=2026-12-08") &&
          String(url).includes("search=Maya")
        ))).toBe(true);
      });
      const filteredTable = await within(dialog).findByRole("table", { name: "Rejection Rate contributor details" });
      expect(within(filteredTable).getByText("Maya Kapoor (Deleted account)")).toBeInTheDocument();
      expect(within(filteredTable).queryByText("Ava Stone")).not.toBeInTheDocument();

      const exportButton = within(dialog).getByRole("button", { name: "Export Rejection Rate table as CSV" });
      expect(exportButton).toBeEnabled();
      expect(exportButton.querySelector("svg")).not.toBeNull();
      expect(exportButton).not.toHaveTextContent("Export CSV");
      fireEvent.click(exportButton);
      await waitFor(() => expect(createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8;" })
      ));
      expect(anchorClick).toHaveBeenCalled();
      await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("CSV download started."));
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

  it("shows Customer Churn using lost customers divided by starting customers", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const churnCard = (await screen.findByText("Customer Churn")).closest(".gfx-analytics__metric-card");
    expect(within(churnCard).getByText("7.53%")).toBeInTheDocument();
    expect(within(churnCard).getByText("Lost Customers / Starting Customers × 100")).toBeInTheDocument();
  });

  it("opens Customer Churn details and shows the actual calculation", async () => {
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Customer Churn. Show churn calculation."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Customer Churn details" });
    expect(within(dialog).getAllByText("7").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText("93").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("7 / 93 × 100 = 7.53%")).toBeInTheDocument();
  });

  it("opens Active Subscribers with date-linked rows and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/active-subscriptions")) {
        return Promise.resolve({
          data: {
            subscribers: [
              {
                id: 11,
                subscriberName: "Active User",
                email: "active@example.com",
                planName: "Starter",
                planDuration: "monthly",
                startDate: "2026-12-01T00:00:00.000Z",
                endDate: "2027-01-01T00:00:00.000Z",
                purchaseDate: "2026-12-01T09:30:00.000Z",
                usedDownloads: 4,
                downloadLimit: 20,
                amount: 299,
                currency: "INR",
                createdAt: "2026-12-01T09:30:00.000Z"
              }
            ],
            total: 1,
            previousTotal: 2
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const activeCard = await screen.findByText("Active Subscribers");
    expect(within(activeCard.closest(".gfx-analytics__metric-card")).getByText("↑ 200.00%")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", {
      name: "Active Subscribers. Show active subscriber details."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Active Subscribers details" });
    expect(within(dialog).getByRole("columnheader", { name: "Sr No." })).toBeInTheDocument();
    const search = within(dialog).getByRole("searchbox", { name: "Search Active Subscribers" });
    fireEvent.change(search, { target: { value: "missing" } });
    expect(within(dialog).getByText(/No active subscribers found/i)).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "Active" } });
    expect(within(dialog).getByText("Active User")).toBeInTheDocument();
    expect(within(dialog).getByText("active@example.com")).toBeInTheDocument();
    expect(within(dialog).getAllByText("01-Dec-2026").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Starter")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Active Subscribers table as CSV" })).toBeEnabled();
  });

  it("opens Cancellations with date-linked rows and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/cancellations")) {
        return Promise.resolve({
          data: {
            cancellations: [{
              id: 562,
              subscriberName: "cust1",
              email: "cust1@test.com",
              planName: "Personal",
              planDuration: "monthly",
              cancellationDate: "2026-08-28T18:05:07.790Z",
              purchaseDate: "2026-08-27T18:30:00.000Z",
              downloadLimit: 5,
              usedDownloads: 2,
              revokedBy: "Administrator",
              adminUsername: "admin_user",
              revokedByRole: "Super Admin",
              previousStatus: "active",
              currentStatus: "revoked",
              startDate: "2026-08-27T18:30:00.000Z",
              endDate: "2026-09-26T18:30:00.000Z",
              paymentMethod: "Free"
            }],
            total: 1,
            previousTotal: 0
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancellations. Show cancellation details." }));
    const dialog = await screen.findByRole("dialog", { name: "Cancellations details" });
    expect(within(dialog).getByText("cust1")).toBeInTheDocument();
    expect(within(dialog).getAllByText("28-Aug-2026").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Revoked")).toBeInTheDocument();
    expect(within(dialog).getByText("Administrator")).toBeInTheDocument();
    expect(within(dialog).getByText("admin_user")).toBeInTheDocument();
    expect(within(dialog).getByText("Super Admin")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Cancellations table as CSV" })).toBeEnabled();
  });

  it("opens Renewals with summary, search, and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/renewals")) {
        return Promise.resolve({
          data: {
            renewals: Array.from({ length: 16 }, (_, index) => ({
              id: index + 1,
              subscriberName: `Renewed User ${index + 1}`,
              email: `renewed${index + 1}@example.com`,
              planName: "Personal",
              planDuration: "monthly",
              renewalDate: new Date(Date.UTC(2026, 9, 3, 6, 4, index)).toISOString(),
              purchaseDate: "2026-10-03T06:04:38.679Z",
              previousRenewalAt: "2026-10-03T06:04:15.453Z",
              startDate: "2026-10-02T18:30:00.000Z",
              endDate: "2026-11-01T18:30:00.000Z",
              paymentMethod: "GFX's Credits",
              amount: 1,
              currency: "INR"
            })),
            total: 16,
            dueTotal: 18,
            dueSubscriptions: [{
              id: 99,
              subscriberName: "Due User",
              email: "due@example.com",
              planName: "Personal",
              planDuration: "monthly",
              purchaseDate: "2026-08-01T09:30:00.000Z",
              paymentMethod: "Free",
              startDate: "2026-08-01T00:00:00.000Z",
              endDate: "2026-09-01T00:00:00.000Z",
              amount: 0,
              currency: "INR"
            }],
            previousTotal: 15
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Renewals. Show renewal details." }));
    const dialog = await screen.findByRole("dialog", { name: "Renewals details" });
    expect(within(dialog).getByText("88.89%")).toBeInTheDocument();
    expect(within(dialog).getByRole("searchbox", { name: "Search Renewals" })).toBeInTheDocument();
    expect(within(dialog).getByText("Page 1 of 2")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("row")).toHaveLength(11);
    fireEvent.click(within(dialog).getByRole("button", { name: "2" }));
    expect(within(dialog).getByText("Page 2 of 2")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("row")).toHaveLength(7);
    expect(within(dialog).getAllByRole("row")[1]).toHaveTextContent(/^11/);
    fireEvent.click(within(dialog).getByText("18"));
    expect(within(dialog).getByText("Due User")).toBeInTheDocument();
    expect(within(dialog).queryByText("Renewed User 1")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByText("16"));
    expect(within(dialog).getByText("Renewed User 16")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Renewals table as CSV" })).toBeEnabled();
  });

  it("opens Expired Subscribers with date-linked rows and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/expired-subscriptions")) {
        return Promise.resolve({
          data: {
            subscribers: [{
              id: 13,
              subscriberName: "Expired User",
              email: "expired@example.com",
              planName: "Personal",
              planDuration: "5_year",
              purchaseDate: "2026-08-01T09:30:00.000Z",
              paymentMethod: "Free",
              startDate: "2026-08-01T00:00:00.000Z",
              endDate: "2026-08-28T00:00:00.000Z",
              usedDownloads: 2,
              downloadLimit: 100,
              amount: 0,
              currency: "INR"
            }],
            total: 1,
            previousTotal: 2
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Expired Subscribers. Show expired subscriber details."
    }));
    const dialog = await screen.findByRole("dialog", { name: "Expired Subscribers details" });
    expect(within(dialog).getByText("Expired User")).toBeInTheDocument();
    expect(within(dialog).getByText("expired@example.com")).toBeInTheDocument();
    expect(within(dialog).getByText("5 Year")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Expired Subscribers table as CSV" })).toBeEnabled();
  });

  it("opens Completed Subscribers with date-linked rows and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/completed-subscriptions")) {
        return Promise.resolve({
          data: {
            subscribers: [{
              id: 12,
              subscriberName: "Completed User",
              email: "completed@example.com",
              planName: "Creator",
              planDuration: "monthly",
              startDate: "2026-12-01T00:00:00.000Z",
              endDate: "2027-01-01T00:00:00.000Z",
              usedDownloads: 20,
              downloadLimit: 20,
              last_download_at: "2026-12-10T09:30:00.000Z",
              amount: 299,
              currency: "INR"
            }],
            total: 1,
            previousTotal: 2
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Completed Subscribers. Show completed subscriber details."
    }));
    const dialog = await screen.findByRole("dialog", { name: "Completed Subscribers details" });
    expect(within(dialog).getByRole("columnheader", { name: "Sr No." })).toBeInTheDocument();
    const search = within(dialog).getByRole("searchbox", { name: "Search Completed Subscribers" });
    fireEvent.change(search, { target: { value: "missing" } });
    expect(within(dialog).getByText(/No completed subscribers found/i)).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "Completed" } });
    expect(within(dialog).getByText("Completed User")).toBeInTheDocument();
    expect(within(dialog).getByText("completed@example.com")).toBeInTheDocument();
    expect(within(dialog).getByText("Creator")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Completed Subscribers table as CSV" })).toBeEnabled();
  });

  it("shows and opens the Subscription Churn premium calculation", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/completed-subscriptions")) {
        return Promise.resolve({ data: { previousTotal: 5 } });
      }
      if (String(url).includes("/admin/analytics/expired-subscriptions")) {
        return Promise.resolve({ data: { previousTotal: 1 } });
      }
      if (String(url).includes("/admin/analytics/cancellations")) {
        return Promise.resolve({ data: { previousTotal: 1 } });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));

    const churnCard = (await screen.findByText("Subscription Churn")).closest(".gfx-analytics__metric-card");
    expect(within(churnCard).getByText("42.86%")).toBeInTheDocument();
    expect(within(churnCard).getByText("↑ 50.00%")).toBeInTheDocument();
    expect(within(churnCard).getByText("Subscriptions Not Renewed / Subscriptions Due for Renewal × 100")).toBeInTheDocument();

    fireEvent.click(churnCard);

    const dialog = await screen.findByRole("dialog", { name: "Subscription Churn details" });
    expect(within(dialog).getAllByText("3").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText("7").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Subscriptions Not Renewed / Subscriptions Due for Renewal × 100")).toBeInTheDocument();
    expect(within(dialog).getAllByText("42.86%").length).toBeGreaterThan(0);
  });

  it("opens date-linked Monthly Recurring Revenue details with search and CSV export", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/monthly-recurring-revenue")) {
        return Promise.resolve({
          data: {
            subscriptions: [{
              id: 31,
              subscriberName: "cust1",
              email: "cust1@test.com",
              planName: "Personal",
              planDuration: "monthly",
              purchaseDate: "2026-08-28T00:00:00.000Z",
              paymentMethod: "card",
              startDate: "2026-08-28T00:00:00.000Z",
              endDate: "2026-09-27T00:00:00.000Z",
              usedDownloads: 2,
              downloadLimit: 5,
              amount: 300,
              currency: "INR",
              monthlyRecurringRevenue: 300,
              status: "active"
            }],
            total: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const mrrCard = await screen.findByRole("button", {
      name: "Monthly Recurring Revenue. Show monthly recurring revenue details."
    });
    expect(within(mrrCard).getByText("$50")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", {
      name: "Monthly Recurring Revenue. Show monthly recurring revenue details."
    }));

    const dialog = await screen.findByRole("dialog", { name: "Monthly Recurring Revenue details" });
    expect(within(dialog).getByText("cust1")).toBeInTheDocument();
    expect(within(dialog).getAllByText("₹300").length).toBeGreaterThan(0);
    expect(within(dialog).getByRole("searchbox", { name: "Search Monthly Recurring Revenue" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Export Monthly Recurring Revenue table as CSV" })).toBeEnabled();
  });

  it("compares subscription plan revenue by selected date range with search and export", async () => {
    mockAnalyticsResponse.data.subscriptionPlanBreakdown = [
      { name: "Starter", currency: "INR", orders: 2, payingSubscribers: 1, recurringSubscribers: 2, monthlyRecurringRevenue: 2000, revenue: 2000, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
      { name: "Creator", currency: "EUR", orders: 1, payingSubscribers: 1, recurringSubscribers: 1, monthlyRecurringRevenue: 9, revenue: 9, purchaseActivityCount: 0, recordedPurchaseAmount: 0 }
    ];
    let previousPeriodRequest;
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/dashboard?")) {
        const requestUrl = new URL(String(url), "http://localhost");
        if (requestUrl.searchParams.get("from") === "2026-10-08") {
          previousPeriodRequest = requestUrl;
          return Promise.resolve({
            data: {
              subscriptionPlanBreakdown: [
                { name: "Starter", currency: "INR", payingSubscribers: 1, recurringSubscribers: 1, monthlyRecurringRevenue: 1000, revenue: 1000 },
                { name: "Legacy", currency: "USD", payingSubscribers: 1, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 900 }
              ]
            }
          });
        }
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:plan-comparison");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
      fireEvent.click(await screen.findByRole("button", {
        name: "Plan Comparison. Show plan revenue and subscriber comparison."
      }));

      const dialog = await screen.findByRole("dialog", { name: "Plan Comparison" });
      const collectedTable = within(dialog).getByRole("table", { name: "Collected subscription revenue by plan" });
      const recurringTable = within(dialog).getByRole("table", { name: "Recurring MRR by plan" });
      const collectedStarterRow = await within(collectedTable).findByRole("row", { name: /Starter INR/ });
      const recurringStarterRow = await within(recurringTable).findByRole("row", { name: /Starter INR/ });
      expect(collectedStarterRow).toHaveTextContent("1");
      expect(collectedStarterRow).toHaveTextContent("₹2,000");
      expect(collectedStarterRow).toHaveTextContent("↑ 100.00%");
      expect(recurringStarterRow).toHaveTextContent("2");
      expect(recurringStarterRow).toHaveTextContent("₹2,000");
      expect(within(recurringStarterRow).getAllByText("₹1,000")).toHaveLength(2);
      expect(recurringStarterRow).toHaveTextContent("↑ 100.00%");
      expect(previousPeriodRequest.searchParams.get("range")).toBe("custom");
      expect(previousPeriodRequest.searchParams.get("to")).toBe("2026-11-07");

      const search = within(dialog).getByRole("searchbox", { name: "Search Plan Comparison" });
      fireEvent.change(search, { target: { value: "legacy" } });
      expect(within(collectedTable).getByRole("row", { name: /Legacy USD/ })).toHaveTextContent("↓ 100.00%");
      expect(within(recurringTable).getByRole("row", { name: /Legacy USD/ })).toHaveTextContent("0.00%");
      expect(within(collectedTable).queryByRole("row", { name: /Starter INR/ })).not.toBeInTheDocument();
      expect(within(recurringTable).queryByRole("row", { name: /Starter INR/ })).not.toBeInTheDocument();
      fireEvent.change(search, { target: { value: "" } });
      fireEvent.click(within(collectedTable).getByRole("button", { name: "Sort by Paying subscribers ascending" }));
      expect(within(collectedTable).getAllByRole("row")[1]).toHaveTextContent("Legacy");

      fireEvent.change(search, { target: { value: "legacy" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Export Plan Comparison table as CSV" }));
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Plan","Currency","Paying subscribers","Collected revenue","Avg. collected / payer","Previous collected revenue","Collected growth / degrowth","Recurring subscribers","Monthly recurring revenue"');
      expect(csv).toContain('"Legacy","USD","0","0","","900","↓ 100.00%"');
      expect(csv).not.toContain('"Starter","INR"');
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:plan-comparison"));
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

  it("shows Annual Recurring Revenue growth against last year subscription revenue", async () => {
    mockAnalyticsResponse.data.subscriptionRunRateByCurrency.find((currency) => currency.name === "GBP").annualRecurringRevenue = 100;
    axios.get.mockImplementation((url) => {
      if (String(url).includes("range=previous_year")) {
        return Promise.resolve({
          data: {
            subscriptionMetrics: {
              annualRecurringRevenue: 100000
            },
            subscriptionRunRateByCurrency: [
              { name: "INR", annualRecurringRevenue: 3000 },
              { name: "USD", annualRecurringRevenue: 100000 },
              { name: "EUR", annualRecurringRevenue: 0 },
              { name: "GBP", annualRecurringRevenue: 50 }
            ]
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));

    const card = (await screen.findByText("Annual Recurring Revenue")).closest(".gfx-analytics__metric-card");
    expect(within(card).getAllByText("↑ 10.16%").length).toBeGreaterThanOrEqual(2);
    expect(within(card).getByText("$110,160")).toBeInTheDocument();
    expect(within(card).getByText("↑ 19.60%")).toBeInTheDocument();
    expect(within(card).getByText("↑ 100.00%")).toBeInTheDocument();
    const currencyItems = within(card).getAllByRole("listitem");
    expect(currencyItems).toHaveLength(4);
    currencyItems.forEach((item) => {
      expect(item).toHaveTextContent(/(→ 0\.00%|↑|↓)/);
    });
  });

  it("shows Annual Recurring Revenue decline against last year subscription revenue", async () => {
    axios.get.mockImplementation((url) => {
      if (String(url).includes("range=previous_year")) {
        return Promise.resolve({
          data: {
            subscriptionMetrics: {
              annualRecurringRevenue: 120000
            },
            subscriptionRunRateByCurrency: [
              { name: "INR", annualRecurringRevenue: 3000 },
              { name: "USD", annualRecurringRevenue: 120000 },
              { name: "EUR", annualRecurringRevenue: 0 },
              { name: "GBP", annualRecurringRevenue: 0 }
            ]
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));

    const card = (await screen.findByText("Annual Recurring Revenue")).closest(".gfx-analytics__metric-card");
    expect(within(card).getAllByText("↓ 8.20%").length).toBeGreaterThanOrEqual(2);
  });

  it("opens customer account tables for new, total, old, and inactive customer cards", async () => {
    const requestedScopes = [];
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/customer-accounts")) {
        const scope = new URL(String(url), "http://localhost").searchParams.get("scope");
        requestedScopes.push(scope);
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

    const accountScopeByTitle = {
      "New Customers": "new",
      "Total Customers": "total",
      "Old Customers": "old",
      "Inactive Customers": "inactive"
    };
    for (const title of Object.keys(accountScopeByTitle)) {
      const card = await screen.findByRole("button", {
        name: `${title}. Show customer account details.`
      });
      fireEvent.click(card);

      const dialog = await screen.findByRole("dialog", { name: `${title} details` });
      expect(requestedScopes).toContain(accountScopeByTitle[title]);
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

  it("opens, searches, paginates, and exports all matching new contributor details", async () => {
    const contributorRequests = [];
    const contributors = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      fullName: index === 0 ? "Ada Searchmatch" : `Contributor ${index + 1}`,
      username: `contributor${index + 1}`,
      email: `contributor${index + 1}@example.com`,
      status: "active",
      createdAt: "2026-12-10T09:30:00.000Z",
      lastLoginAt: "2026-12-13T10:30:00.000Z",
      totalUploads: index + 1,
      approvedUploads: index,
      pendingUploads: 1,
      rejectedUploads: 0
    }));
    const pageTwoContributor = {
      id: 21,
      fullName: "Searchmatch Page Two",
      username: "searchmatch21",
      email: "searchmatch21@example.com",
      status: "active",
      createdAt: "2026-12-11T09:30:00.000Z",
      lastLoginAt: null,
      totalUploads: 4,
      approvedUploads: 3,
      pendingUploads: 1,
      rejectedUploads: 0
    };
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/new-contributors")) {
        const requestUrl = new URL(String(url), "http://localhost");
        contributorRequests.push(requestUrl);
        const page = Number(requestUrl.searchParams.get("page") || 1);
        const hasSearch = requestUrl.searchParams.get("search") === "searchmatch";
        const searchedContributors = [
          { ...contributors[0], fullName: "Searchmatch Page One" },
          ...contributors.slice(1)
        ];
        return Promise.resolve({
          data: {
            contributors: page === 1 ? (hasSearch ? searchedContributors : contributors) : [pageTwoContributor],
            total: 21,
            page,
            pageSize: 20,
            totalPages: 2
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:new-contributors");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
      const card = await screen.findByRole("button", {
        name: "New Contributors. Show contributor account details."
      });
      fireEvent.click(card);

      const dialog = await screen.findByRole("dialog", { name: "New Contributors details" });
      const table = await within(dialog).findByRole("table", { name: "New Contributors account details" });
      expect(within(table).getByText("Ada Searchmatch")).toBeInTheDocument();
      expect(within(table).getAllByText("10-Dec-2026").length).toBeGreaterThan(0);
      expect(within(table).getAllByText("13-Dec-2026 04:00:00 PM").length).toBeGreaterThan(0);
      expect(within(table).getByRole("columnheader", { name: "Sr No." })).toBeInTheDocument();
      fireEvent.click(within(table).getByRole("button", { name: "Sort by ID ascending" }));
      fireEvent.click(within(table).getByRole("button", { name: "Sort by ID descending" }));
      const firstSortedRow = within(table).getAllByRole("row")[1];
      expect(within(firstSortedRow).getAllByRole("cell")[0]).toHaveTextContent("1");
      expect(within(firstSortedRow).getAllByRole("cell")[1]).toHaveTextContent("20");
      expect(within(firstSortedRow).getAllByRole("cell")[2]).toHaveTextContent("Contributor 20");
      expect(within(table).getAllByRole("columnheader").find((header) => header.textContent.includes("ID"))).toHaveAttribute("aria-sort", "descending");
      expect(within(dialog).getByRole("button", {
        name: "Export New Contributors table as CSV"
      })).toBeEnabled();

      const search = within(dialog).getByRole("searchbox", { name: "Search new contributors" });
      fireEvent.change(search, { target: { value: "searchmatch" } });
      await within(dialog).findByText("Searchmatch Page One");
      expect(contributorRequests.some((requestUrl) => requestUrl.searchParams.get("search") === "searchmatch")).toBe(true);

      const pagination = within(dialog).getByRole("navigation", { name: "Pagination" });
      fireEvent.click(within(pagination).getByRole("button", { name: "Next" }));
      expect(await within(dialog).findByText("Searchmatch Page Two")).toBeInTheDocument();
      expect(within(dialog).getByText("Never")).toBeInTheDocument();
      expect(within(dialog).getByText(/Showing 21–21 of 21 contributors/)).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole("button", { name: "Export New Contributors table as CSV" }));
      await waitFor(() => expect(createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8;" })
      ));
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Sr No.","ID","Full name"');
      expect(csv).toContain('"1","21","Searchmatch Page Two"');
      expect(csv).toContain('"21","1","Searchmatch Page One"');
      expect(csv).toContain('"10-Dec-2026"');
      expect(csv).toContain('"11-Dec-2026"');
      expect(csv).toContain('"13-Dec-2026 04:00:00 PM"');
      expect(contributorRequests.filter((requestUrl) => requestUrl.searchParams.get("page") === "2").length).toBeGreaterThanOrEqual(2);
      expect(within(dialog).getByRole("status")).toHaveTextContent("CSV download started.");
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:new-contributors"));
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

  it("shows Average Spending in separate currency symbols using revenue per completed order", async () => {
    mockAnalyticsResponse.data.currencyRevenueMetrics = [
      { name: "INR", totalRevenue: 32.5, completedOrders: 1 },
      { name: "USD", totalRevenue: 15, completedOrders: 1 },
      { name: "EUR", totalRevenue: 7.44, completedOrders: 1 }
    ];
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));
    await screen.findByText("Customer acquisition, retention, segmentation, value, and retention risk insights.");

    const card = (await screen.findByText("Average Spending")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByLabelText("INR Average Spending")).toHaveTextContent("₹32.5");
    expect(within(card).getByLabelText("USD Average Spending")).toHaveTextContent("$15");
    expect(within(card).getByLabelText("EUR Average Spending")).toHaveTextContent("€7.44");
  });

  it("opens Average Spending details and switches between currency, collection, country, and city views", async () => {
    mockAnalyticsResponse.data.currencyRevenueMetrics = [
      { name: "INR", totalRevenue: 32.5, completedOrders: 1 },
      { name: "USD", totalRevenue: 15, completedOrders: 1 },
      { name: "EUR", totalRevenue: 7.44, completedOrders: 1 }
    ];
    mockAnalyticsResponse.data.currencyCollectionBreakdown = [
      { collection: "Photos", currency: "INR", revenue: 32.5, orders: 1 }
    ];
    mockAnalyticsResponse.data.geographyCurrencyBreakdown = [
      { name: "India", currency: "INR", revenue: 32.5, orders: 1 }
    ];
    mockAnalyticsResponse.data.geographyDetails = [
      { country: "India", state: "Karnataka", city: "Bengaluru", currency: "INR", revenue: 32.5, orders: 1 }
    ];
    mockAnalyticsResponse.data.categoryCurrencyBreakdown = [
      { category: "Backgrounds", currency: "INR", revenue: 10, primaryOrders: 2 },
      { category: "Backgrounds", currency: "INR", revenue: 20, primaryOrders: 3 },
      { category: "Backgrounds", currency: "USD", revenue: 5, primaryOrders: 1 }
    ];
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Average Spending")).closest(".gfx-analytics__metric-card");
    fireEvent.click(card);

    const dialog = await screen.findByRole("dialog", { name: "Average Spending details" });
    const currencyTable = within(dialog).getByRole("table", { name: "Average Spending by currency" });
    expect(currencyTable).toBeInTheDocument();
    expect(currencyTable.querySelectorAll("thead th")).toHaveLength(4);
    expect(within(dialog).getByRole("button", {
      name: "Export Average Spending currency table as CSV"
    })).toBeEnabled();
    expect(within(dialog).getByRole("row", { name: /^Total INR/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Currency wise" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Sort by Revenue ascending" }));
    expect(within(dialog).getByRole("button", { name: "Sort by Revenue descending" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Collection wise" }));
    expect(within(dialog).getByRole("table", { name: "Average Spending by collection" })).toHaveTextContent("Photos");
    expect(within(dialog).getByRole("row", { name: /^Total INR/ })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Country wise" }));
    expect(within(dialog).getByRole("table", { name: "Average Spending by country" })).toHaveTextContent("India");
    expect(within(dialog).getByRole("row", { name: /^Total INR/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "City wise" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "City wise" }));
    expect(within(dialog).getByRole("table", { name: "Average Spending by city" })).toHaveTextContent("Bengaluru");
    expect(within(dialog).getByRole("table", { name: "Average Spending by city" })).toHaveTextContent("India");
    expect(within(dialog).getByRole("row", { name: /^Total — INR/ })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole("combobox", { name: "Category wise" }), {
      target: { value: "Backgrounds" }
    });
    expect(within(dialog).getByRole("table", { name: "Average Spending by category" })).toHaveTextContent("Backgrounds");
    expect(within(dialog).getByRole("row", { name: /^Backgrounds INR/ })).toHaveTextContent("₹30");
    expect(within(dialog).getByRole("row", { name: /^Backgrounds INR/ })).toHaveTextContent("5");
    expect(within(dialog).getByRole("row", { name: /^Backgrounds INR/ })).toHaveTextContent("₹6");
    expect(within(dialog).getByRole("row", { name: /^Total INR/ })).toBeInTheDocument();
  });

  it("shows customer segmentation stats and opens sortable customer detail toggles", async () => {
    mockAnalyticsResponse.data.customerSegmentation = {
      vipCustomers: [
        { name: "Ava Stone", orders: 1000, firstOrderAt: "2026-01-01T00:00:00.000Z", lastOrderAt: "2026-12-10T00:00:00.000Z" }
      ],
      loyalCustomers: [
        { name: "cust1", weeksChecked: 12, weeksWithTwoOrMoreOrders: 12, minimumOrdersPerWeek: 2, maximumOrdersPerWeek: 4, averageOrdersPerWeek: 2.5 }
      ],
      repeatCustomers: [
        { name: "repeat-customer", currentMonthOrders: 1, previousMonthOrders: 1, currentMonthStart: "2026-12-01T00:00:00.000Z", previousMonthStart: "2026-11-01T00:00:00.000Z" }
      ]
    };
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/customer-accounts")) {
        return Promise.resolve({
          data: {
            customers: [
              { userName: "new-customer", email: "new@example.com", createdAt: "2026-12-10T09:30:00.000Z", daysSinceCreated: 4, lastLoginAt: "2026-12-13T10:30:00.000Z" }
            ],
            total: 1,
            totalPages: 1
          }
        });
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = await screen.findByRole("button", {
      name: "Customer Segmentation. Show customer segment details."
    });
    expect(within(card).getByText("VIP Customers")).toBeInTheDocument();
    expect(within(card).getByText("Loyal Customers")).toBeInTheDocument();
    expect(within(card).getByText("Repeat Customers")).toBeInTheDocument();
    expect(within(card).getAllByText("1")).toHaveLength(3);
    fireEvent.click(card);

    const dialog = await screen.findByRole("dialog", { name: "Customer Segmentation details" });
    expect(within(dialog).getByRole("table", { name: "VIP Customers details" })).toHaveTextContent("Ava Stone");

    fireEvent.click(within(dialog).getByRole("button", { name: "Loyal Customers" }));
    expect(within(dialog).getByRole("table", { name: "Loyal Customers details" })).toHaveTextContent("cust1");

    fireEvent.click(within(dialog).getByRole("button", { name: "Repeat Customers" }));
    expect(within(dialog).getByRole("table", { name: "Repeat Customers details" })).toHaveTextContent("repeat-customer");
    const customerSort = within(dialog).getByRole("button", {
      name: "Sort by Customer ascending"
    });
    expect(customerSort).not.toHaveClass("gfx-analytics__sortable-header");
    fireEvent.click(customerSort);
    expect(within(dialog).getByRole("button", {
      name: "Sort by Customer descending"
    })).toBeInTheDocument();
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

    fireEvent.click(within(table).getByRole("button", { name: "Sort by Lifetime Revenue ascending" }));
    expect(within(table).getByRole("button", { name: "Sort by Lifetime Revenue descending" })).toBeInTheDocument();
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("EUR");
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
      "Growth of 100.00% from GBP 0.00"
    )).toHaveTextContent("↑ 100.00%");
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
      .getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within((await screen.findByText("Highest Value Orders")).closest(".gfx-analytics__metric-card"))
      .getByText("↑ 100.00%")).toBeInTheDocument();
    expect(within((await screen.findByText("Lowest Value Orders")).closest(".gfx-analytics__metric-card"))
      .getByText("↑ 100.00%")).toBeInTheDocument();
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
    expect(within(newSalesTrend).getByLabelText("Growth of 100.00% from 0 orders"))
      .toHaveTextContent("↑ 100.00%");
    const newBasketSizeCard = (await screen.findByText("Average Basket Size")).closest(".gfx-analytics__metric-card");
    expect(within(newBasketSizeCard).getByLabelText("Growth of 100.00% from 0.00 items"))
      .toHaveTextContent("↑ 100.00%");
  });

  it("shows N/A when a comparable card has no previous-period value", async () => {
    mockAnalyticsResponse.data.salesComparison.previousNewCustomers = null;
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Customer Analytics", exact: true }));

    const card = (await screen.findByText("Customer Growth")).closest(".gfx-analytics__metric-card");
    expect(within(card).getByText("N/A")).toBeInTheDocument();
  });

  it("loads the previous range when the analytics API omits comparison data", async () => {
    delete mockAnalyticsResponse.data.salesComparison;
    mockAnalyticsResponse.data.summary.totalOrders = 10;
    axios.get.mockImplementation((url) => (
      url.includes("range=custom")
        ? Promise.resolve({
          data: {
            summary: {
              totalOrders: 5,
              newCustomers: 2,
              newContributors: 1,
              pendingAssets: 1,
              averageBasketSize: 1.1,
              repeatPurchaseRate: 10,
              approvalRateTotalUploads: 10,
              approvalRateApprovedUploads: 6,
              rejectionRateRejectedUploads: 1
            },
            uploadContributorBreakdown: [{ value: 3 }],
            subscriptionSoldOrders: [],
            highestValueOrders: [],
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
            summary: {
              totalOrders: 5,
              newCustomers: 2,
              newContributors: 1,
              pendingAssets: 1,
              averageBasketSize: 1.1,
              repeatPurchaseRate: 10,
              approvalRateTotalUploads: 10,
              approvalRateApprovedUploads: 6,
              rejectionRateRejectedUploads: 1
            },
            uploadContributorBreakdown: [{ value: 3 }],
            subscriptionSoldOrders: [],
            highestValueOrders: [],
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

  it("shows the top ordered asset and sortable asset order/download comparisons", async () => {
    mockAnalyticsResponse.data.summary.completedOrders = 124;
    mockAnalyticsResponse.data.assetOrderDownloadBreakdown = [
      { asset_id: "101", name: "Test 1", type: "Commercial", orders: 121, downloads: 75 },
      { asset_id: "102", name: "Test 2", type: "Editorial", orders: 2, downloads: 3 },
      { asset_id: "103", name: "Test 3", type: "Commercial", orders: 1, downloads: 2 },
      { asset_id: "104", name: "Test 4", type: "Commercial", orders: 0, downloads: 0 },
      { asset_id: "105", name: "Test 5", type: "Editorial", orders: 0, downloads: 0 }
    ];
    mockAnalyticsResponse.data.previousAssetOrderDownloadBreakdown = [
      { asset_id: "101", name: "Test 1", type: "Commercial", orders: 100, downloads: 50 },
      { asset_id: "102", name: "Test 2", type: "Editorial", orders: 4, downloads: 6 },
      { asset_id: "105", name: "Test 5", type: "Editorial", orders: 3, downloads: 2 }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:asset-order-downloads");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
      const topAssetCard = await screen.findByRole("button", {
        name: "Top Ordered Asset. Show asset order and download details."
      });
      expect(topAssetCard).toHaveTextContent("Test 1");
      expect(topAssetCard).toHaveTextContent("121 times ordered");
      expect(topAssetCard).toHaveTextContent("↑ 21.00%");

      fireEvent.click(topAssetCard);
      const dialog = screen.getByRole("dialog", { name: "Orders & Downloads by Asset" });
      const table = within(dialog).getByRole("table", { name: "Asset order and download details" });
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("121");
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("100");
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("21.00%");
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("75");
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("50.00%");
      expect(within(table).getByRole("row", { name: /Test 1/ })).toHaveTextContent("Commercial");
      expect(within(table).getByRole("row", { name: /Test 2/ })).toHaveTextContent("Editorial");
      expect(within(table).getByRole("row", { name: /Test 3/ })).toHaveTextContent("100.00%");
      expect(within(table).queryByRole("row", { name: /Test 4/ })).not.toBeInTheDocument();
      expect(within(table).getByRole("row", { name: /Test 5/ })).toHaveTextContent("↓ 100.00%");
      expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("124");
      expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("80");

      [
        "serial number",
        "asset",
        "type",
        "asset ID",
        "orders",
        "previous orders",
        "order growth or de-growth",
        "downloads",
        "previous downloads",
        "download growth or de-growth"
      ].forEach((column) => {
        const sortButton = within(table).getByRole("button", { name: `Sort by ${column} ascending` });
        fireEvent.click(sortButton);
        expect(sortButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
      });
      fireEvent.click(within(table).getByRole("button", { name: "Sort by type ascending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Test 1");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by type descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Test 2");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by orders ascending" }));
      fireEvent.click(within(table).getByRole("button", { name: "Sort by orders descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Test 1");

      fireEvent.click(within(dialog).getByRole("button", {
        name: "Export asset orders and downloads table as CSV"
      }));
      expect(createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8;" })
      );
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Sr No.","Asset","Type","Asset ID","Orders","Previous orders","Order growth / de-growth","Downloads","Previous downloads","Download growth / de-growth"');
      expect(csv).toContain('"1","Test 1","Commercial","101","121","100","21.00%","75","50","50.00%"');
      expect(csv).toContain('"","Total","","","124","107","15.89%","80","58","37.93%"');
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

  it("shows N/A for previous asset activity when the selected range has no comparison", async () => {
    mockAnalyticsResponse.data.assetOrderDownloadBreakdown = [
      { asset_id: "101", name: "Test 1", orders: 12, downloads: 7 }
    ];
    mockAnalyticsResponse.data.previousAssetOrderDownloadBreakdown = [
      { asset_id: "101", name: "Test 1", orders: 12, downloads: 7 }
    ];
    mockAnalyticsResponse.data.salesComparison = null;
    mockAnalyticsResponse.data.selectedDateRange = { startDate: null, endDate: null };

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    fireEvent.click(await screen.findByRole("button", {
      name: "Top Ordered Asset. Show asset order and download details."
    }));
    const table = within(screen.getByRole("dialog", { name: "Orders & Downloads by Asset" }))
      .getByRole("table", { name: "Asset order and download details" });
    const row = within(table).getByRole("row", { name: /Test 1/ });
    expect(row).toHaveTextContent("N/A");
    expect(row).not.toHaveTextContent("12.00%");
    expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("N/A");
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

  it("opens sortable Best Performing Contributors details with prior-period growth", async () => {
    mockAnalyticsResponse.data.contributorCommissionPercentage = 10;
    mockAnalyticsResponse.data.contributorBreakdown = [
      { name: "Ava Stone", value: 120 },
      { name: "Zane Fox", value: 80 }
    ];
    mockAnalyticsResponse.data.contributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 120, orders: 3 },
      { name: "Zane Fox", currency: "INR", revenue: 80, orders: 1 }
    ];
    mockAnalyticsResponse.data.contributorPerformanceCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 120 },
      { name: "Zane Fox", currency: "INR", revenue: 80 }
    ];
    mockAnalyticsResponse.data.contributorPerformanceBreakdown = [
      { name: "Ava Stone", uploads: 10, orders: 3 },
      { name: "Zane Fox", uploads: 2, orders: 1 }
    ];
    mockAnalyticsResponse.data.downloadContributorBreakdown = [
      { name: "Ava Stone", value: 10 },
      { name: "Zane Fox", value: 2 }
    ];
    mockAnalyticsResponse.data.previousDownloadContributorBreakdown = [
      { name: "Ava Stone", value: 8 },
      { name: "Zane Fox", value: 4 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorBreakdown = [
      { name: "Ava Stone", value: 100 },
      { name: "Zane Fox", value: 160 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 100, orders: 2 },
      { name: "Zane Fox", currency: "INR", revenue: 160, orders: 4 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorPerformanceCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 100 },
      { name: "Zane Fox", currency: "INR", revenue: 160 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorPerformanceBreakdown = [
      { name: "Ava Stone", uploads: 10, orders: 2 },
      { name: "Zane Fox", uploads: 4, orders: 4 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorRevenueByCurrency = { INR: 260 };

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    const card = await screen.findByRole("button", {
      name: "Best Performing Contributors. Show contributor performance details."
    });
    expect(card).toHaveTextContent("Ava Stone");
    expect(card).toHaveTextContent("INR");
    expect(card).toHaveTextContent("₹120");
    expect(card).toHaveTextContent("↑ 20.00%");

    fireEvent.click(card);
    const dialog = screen.getByRole("dialog", { name: "Best Performing Contributors" });
    const table = within(dialog).getByRole("table", { name: "Best Performing Contributors details" });
    const avaRow = within(table).getByRole("row", { name: /Ava Stone/ });
    expect(avaRow).toHaveTextContent("120");
    expect(avaRow).toHaveTextContent("₹12");
    expect(avaRow).toHaveTextContent("100");
    expect(avaRow).toHaveTextContent("20.00%");
    expect(avaRow).toHaveTextContent("3");
    expect(avaRow).toHaveTextContent("10");
    expect(within(table).getByRole("row", { name: /Zane Fox/ })).toHaveTextContent("↓ 50.00%");

    fireEvent.click(within(table).getByRole("button", { name: "Sort by contributor ascending" }));
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Ava Stone");
    fireEvent.click(within(table).getByRole("button", { name: "Sort by contributor descending" }));
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Zane Fox");
  });

  it("opens Lowest Performing Contributors details with minimum-order ranking", async () => {
    mockAnalyticsResponse.data.contributorBreakdown = [
      { name: "Ava Stone", value: 120 },
      { name: "Zane Fox", value: 80 },
      { name: "Lina Park", value: 20 }
    ];
    mockAnalyticsResponse.data.contributorPerformanceCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 120 },
      { name: "Zane Fox", currency: "INR", revenue: 80 },
      { name: "Lina Park", currency: "INR", revenue: 20 }
    ];
    mockAnalyticsResponse.data.contributorPerformanceBreakdown = [
      { name: "Lina Park", uploads: 1, orders: 1 },
      { name: "Zane Fox", uploads: 2, orders: 2 },
      { name: "Ava Stone", uploads: 10, orders: 3 }
    ];
    mockAnalyticsResponse.data.contributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 120, orders: 3 },
      { name: "Zane Fox", currency: "INR", revenue: 80, orders: 1 },
      { name: "Lina Park", currency: "INR", revenue: 20, orders: 1 }
    ];
    mockAnalyticsResponse.data.downloadContributorBreakdown = [
      { name: "Ava Stone", value: 10 },
      { name: "Zane Fox", value: 2 },
      { name: "Lina Park", value: 1 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorBreakdown = [
      { name: "Ava Stone", value: 100 },
      { name: "Zane Fox", value: 160 },
      { name: "Lina Park", value: 40 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorPerformanceCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 100 },
      { name: "Zane Fox", currency: "INR", revenue: 160 },
      { name: "Lina Park", currency: "INR", revenue: 40 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorPerformanceBreakdown = [
      { name: "Zane Fox", uploads: 4, orders: 4 },
      { name: "Lina Park", uploads: 2, orders: 2 },
      { name: "Ava Stone", uploads: 10, orders: 2 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 100, orders: 2 },
      { name: "Zane Fox", currency: "INR", revenue: 160, orders: 4 },
      { name: "Lina Park", currency: "INR", revenue: 40, orders: 1 }
    ];
    mockAnalyticsResponse.data.salesComparison.previousContributorRevenueByCurrency = { INR: 300 };

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    const card = await screen.findByRole("button", {
      name: "Lowest Performing Contributors. Show contributor performance details."
    });
    expect(card).toHaveTextContent("Lina Park");
    expect(card).toHaveTextContent("1 minimum orders");
    expect(card).toHaveTextContent("1 uploads");

    fireEvent.click(card);
    const dialog = screen.getByRole("dialog", { name: "Lowest Performing Contributors" });
    const table = within(dialog).getByRole("table", {
      name: "Lowest Performing Contributors details"
    });
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Lina Park");
    expect(within(table).getByRole("row", { name: /Lina Park/ })).toHaveTextContent("↓ 50.00%");
  });

  it("opens contributor download details with prior-period growth and order counts", async () => {
    mockAnalyticsResponse.data.downloadContributorBreakdown = [
      { name: "Ava Stone", value: 12, orders: 7 },
      { name: "Zane Fox", value: 4, orders: 2 }
    ];
    mockAnalyticsResponse.data.previousDownloadContributorBreakdown = [
      { name: "Ava Stone", value: 8, orders: 5 }
    ];
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:contributor-downloads");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
      const downloadsTitle = await screen.findByText("Contributor Downloads");
      const downloadsCard = downloadsTitle.closest('[role="button"]');
      expect(downloadsCard).toHaveAttribute("aria-label", "Contributor Downloads. Show contributor download details.");
      expect(downloadsCard).toHaveTextContent("Ava Stone");
      expect(downloadsCard).toHaveTextContent("12");
      expect(downloadsCard).toHaveTextContent("↑ 50.00%");

      fireEvent.click(downloadsCard);
      const dialog = screen.getByRole("dialog", { name: "Downloads by Contributor" });
      expect(dialog.parentElement).toHaveClass("gfx-analytics__category-revenue-overlay");
      expect(dialog.parentElement).toHaveStyle({ position: "fixed", zIndex: "10000" });
      const table = within(dialog).getByRole("table", { name: "Contributor downloads and order details" });
      expect(table).toHaveTextContent("Ava Stone");
      expect(table).toHaveTextContent("Previous downloads");
      expect(table).toHaveTextContent("12");
      expect(table).toHaveTextContent("8");
      expect(table).toHaveTextContent("50.00%");
      expect(table).toHaveTextContent("7");
      expect(table).toHaveTextContent("Zane Fox");
      expect(table).toHaveTextContent("Sr No.");
      const totalRow = within(table).getByRole("row", { name: /Total/ });
      expect(within(totalRow).getAllByRole("cell").map((cell) => cell.textContent))
        .toEqual(["—", "16", "8", "↑ 100.00%", "9"]);

      const sortableColumns = [
        "serial number",
        "contributor",
        "downloads",
        "previous downloads",
        "growth or de-growth",
        "ordered assets"
      ];
      sortableColumns.forEach((column) => {
        const sortButton = within(table).getByRole("button", { name: `Sort by ${column} ascending` });
        fireEvent.click(sortButton);
        expect(sortButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
      });
      fireEvent.click(within(table).getByRole("button", { name: "Sort by downloads ascending" }));
      const firstDataRow = within(table).getAllByRole("row")[1];
      expect(within(firstDataRow).getAllByRole("cell")[0]).toHaveTextContent("1");
      expect(firstDataRow).toHaveTextContent("Zane Fox");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by downloads descending" }));
      expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Ava Stone");
      fireEvent.click(within(table).getByRole("button", { name: "Sort by downloads ascending" }));

      const exportButton = within(dialog).getByRole("button", {
        name: "Export Contributor Downloads table as CSV"
      });
      expect(exportButton.querySelector("svg")).not.toBeNull();
      fireEvent.click(exportButton);
      expect(createObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text/csv;charset=utf-8;" })
      );
      expect(anchorClick).toHaveBeenCalled();
      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Sr No.","Contributor","Downloads","Previous downloads","Growth / De-growth","Ordered assets"');
      expect(csv).toContain('"1","Zane Fox","4","0","100.00%","2"');
      expect(csv).toContain('"2","Ava Stone","12","8","50.00%","7"');
      expect(csv).toContain('"","Total","16","8","100.00%","9"');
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

  it("counts unique approved-asset orders separately from per-asset order entries", async () => {
    mockAnalyticsResponse.data.contributorCurrencyBreakdown = [
      { name: "Ava Stone", currency: "INR", revenue: 100 },
      { name: "Zane Fox", currency: "INR", revenue: 10 },
      { name: "Ava Stone", currency: "USD", revenue: 20 },
      { name: "Ava Stone", currency: "EUR", revenue: 5 }
    ];
    delete mockAnalyticsResponse.data.salesComparison.previousContributorRevenueByCurrency;
    const previousAnalyticsData = {
      ...mockAnalyticsResponse.data,
      contributorCurrencyBreakdown: [
        { name: "Ava Stone", currency: "INR", revenue: 100 },
        { name: "Ava Stone", currency: "USD", revenue: 25 },
        { name: "Zane Fox", currency: "GBP", revenue: 10 }
      ],
      uploadContributorBreakdown: []
    };
    axios.get.mockImplementation((url) => (
      String(url).includes("range=custom&from=2026-10-08&to=2026-11-07")
        ? Promise.resolve({ data: previousAnalyticsData })
        : Promise.resolve(mockAnalyticsResponse)
    ));
    mockAnalyticsResponse.data.approvedSoldAssetBreakdown = [
      {
        asset_id: "asset-1",
        name: "Asset One",
        contributor: "Ava Stone",
        status: "approved",
        orders: 2,
        order_ids: [101, 102],
        downloads: 2,
        currency_values: [
          { currency: "INR", revenue: 5 },
          { currency: "USD", revenue: 2 }
        ]
      },
      {
        asset_id: "asset-2",
        name: "Asset Two",
        contributor: "Ava Stone",
        status: "approved",
        orders: 2,
        order_ids: [102, 103],
        downloads: 2,
        currency_values: [
          { currency: "INR", revenue: 4 },
          { currency: "USD", revenue: 3 },
          { currency: "EUR", revenue: 6.88 }
        ]
      }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));
    const contributorRevenueCard = await screen.findByRole("button", { name: /Contributor Revenue.*Show revenue details/ });
    const contributorRevenueCurrencyTotals = within(contributorRevenueCard)
      .getByRole("list", { name: "Contributor Revenue currency totals" });
    expect(contributorRevenueCard).toHaveStyle({ height: "125px" });
    expect(contributorRevenueCard).toHaveClass("gfx-analytics__metric-card--contributor-revenue");
    expect(contributorRevenueCard).toHaveStyle({ padding: "10px", gap: "4px" });
    expect(contributorRevenueCurrencyTotals).toHaveAttribute("tabindex", "0");
    const contributorRevenueCurrencyItem = within(contributorRevenueCurrencyTotals).getAllByRole("listitem")[0];
    expect(contributorRevenueCurrencyItem).toHaveStyle({ gridTemplateColumns: "max-content max-content", padding: "0" });
    expect(contributorRevenueCurrencyItem.style.border).toBe("");
    expect(contributorRevenueCurrencyItem.style.background).toBe("");
    expect(contributorRevenueCurrencyItem.style.borderRadius).toBe("");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("₹110");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("↑ 10.00%");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("$20");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("↓ 20.00%");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("€5");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("↑ 100.00%");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("£0");
    expect(contributorRevenueCurrencyTotals).toHaveTextContent("↓ 100.00%");
    expect(contributorRevenueCard).toHaveTextContent("All contributors · vs Oct 8 to Nov 7, 2026");
    expect(axios.get.mock.calls.some(([url]) => (
      String(url).includes("range=custom&from=2026-10-08&to=2026-11-07")
    ))).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: /Contributor Revenue/ }));

    const dialog = screen.getByRole("dialog", { name: "Revenue by Contributor" });
    const approvedTotals = within(dialog).getByRole("region", { name: "Approved contributor asset totals" });
    expect(approvedTotals).toHaveTextContent("3");
    expect(approvedTotals).toHaveTextContent("4");
    const currencyComparison = within(dialog).getByRole("region", { name: "Contributor revenue currency comparison" });
    expect(currencyComparison).toHaveTextContent("₹9");
    expect(currencyComparison).toHaveTextContent("$5");
    expect(currencyComparison).toHaveTextContent("€6.88");
    const table = within(dialog).getByRole("table", { name: "Contributor approved sold asset details" });
    const dateRange = within(dialog).getByRole("combobox", { name: "Revenue by Contributor date range" });
    const searchInput = within(dialog).getByRole("searchbox");
    const exportButton = within(dialog).getByRole("button", { name: "Export Revenue by Contributor table as CSV" });
    const closeButton = within(dialog).getByRole("button", { name: "Close Revenue by Contributor details" });
    const actions = searchInput.parentElement;
    expect(dateRange.closest("label").parentElement.parentElement).toBe(actions);
    expect(exportButton.parentElement).toBe(actions);
    expect(closeButton.parentElement).toBe(actions);
    const actionItems = Array.from(actions.children);
    expect(actionItems.indexOf(dateRange.closest("label").parentElement)).toBeLessThan(actionItems.indexOf(searchInput));
    expect(actionItems.indexOf(searchInput)).toBeLessThan(actionItems.indexOf(exportButton));
    expect(actionItems.indexOf(exportButton)).toBeLessThan(actionItems.indexOf(closeButton));
    const soldAssetSortColumns = [
      "asset name",
      "asset ID",
      "filename",
      "contributor",
      "type",
      "category",
      "collection",
      "status",
      "uploaded date",
      "orders",
      "downloads",
      "INR revenue",
      "USD revenue",
      "EUR revenue"
    ];
    fireEvent.click(within(table).getByRole("button", { name: "Sort by asset name ascending" }));
    expect(within(table).getAllByRole("rowheader").slice(0, 2).map((row) => row.textContent))
      .toEqual(["Asset One", "Asset Two"]);
    fireEvent.click(within(table).getByRole("button", { name: "Sort by asset name descending" }));
    expect(within(table).getAllByRole("rowheader").slice(0, 2).map((row) => row.textContent))
      .toEqual(["Asset Two", "Asset One"]);
    soldAssetSortColumns.forEach((column) => {
      const sortButton = within(table).getByRole("button", { name: `Sort by ${column} ascending` });
      expect(sortButton).toHaveClass("gfx-analytics__category-revenue-currency-sort");
      fireEvent.click(sortButton);
      expect(sortButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
    });
    const totalRow = within(table).getByRole("row", { name: /Total \(2 assets; 3 unique orders\)/ });
    const totalCells = within(totalRow).getAllByRole("cell");
    expect(totalCells[1]).toHaveTextContent("3");
    expect(totalCells[2]).toHaveTextContent("4");
    expect(totalCells[3]).toHaveTextContent("₹9");
    expect(totalCells[4]).toHaveTextContent("$5");
    expect(totalCells[5]).toHaveTextContent("€6.88");
    expect(within(dialog).getByText(/3 unique orders across these assets \(4 asset-order entries\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/109 completed orders overall in this range/)).toBeInTheDocument();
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
          { name: "Starter", currency: "INR", orders: 3, payingSubscribers: 3, recurringSubscribers: 3, monthlyRecurringRevenue: 5000, revenue: 5000, purchaseActivityCount: 0, recordedPurchaseAmount: 0 },
          { name: "Creator", currency: "EUR", orders: 2, payingSubscribers: 2, recurringSubscribers: 2, monthlyRecurringRevenue: 25, revenue: 25, purchaseActivityCount: 0, recordedPurchaseAmount: 0 }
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
      { name: "Starter", currency: "USD", orders: 0, payingSubscribers: 0, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 0, purchaseActivityCount: 4, recordedPurchaseAmount: 1196 },
      { name: "Starter", currency: "INR", orders: 0, payingSubscribers: 0, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 0, purchaseActivityCount: 1, recordedPurchaseAmount: 299 },
      { name: "Personal", currency: "INR", orders: 0, payingSubscribers: 0, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 0, purchaseActivityCount: 5, recordedPurchaseAmount: 4 },
      { name: "Personal", currency: "USD", orders: 0, payingSubscribers: 0, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 0, purchaseActivityCount: 2, recordedPurchaseAmount: 2 },
      { name: "Personal", currency: "EUR", orders: 0, payingSubscribers: 0, recurringSubscribers: 0, monthlyRecurringRevenue: 0, revenue: 0, purchaseActivityCount: 1, recordedPurchaseAmount: 1 }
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
      const dialog = screen.getByRole("dialog", { name: "Revenue by Contributor" });
      const exportButton = within(dialog).getByRole("button", { name: "Export Revenue by Contributor table as CSV" });
      fireEvent.click(exportButton);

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

  it("shows the status, plan, and currency summary below the Subscription Analytics Geo Reach map", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyDetails = [
      { country: "Canada", state: "Ontario", city: "Toronto", planName: "Pro", currency: "USD", subscriptions: 2, orders: 2, revenue: 1200 },
      { country: "Canada", state: "Ontario", city: "Toronto", planName: "pro", currency: "EUR", subscriptions: 1, orders: 1, revenue: 40 }
    ];
    mockAnalyticsResponse.data.subscriptionPlanBreakdown = [];
    mockAnalyticsResponse.data.subscriptionGeographyOrders = [
      {
        orderId: "1001",
        orderNumber: "ORD-1001",
        orderDate: "2026-12-01T10:00:00.000Z",
        country: "Canada",
        state: "Ontario",
        city: "Toronto",
        planName: "pro",
        currency: "USD",
        amount: 1200,
        subscriptionStatus: "completed",
        orderStatus: "completed",
        paymentStatus: "paid"
      },
      {
        orderId: "1002",
        orderNumber: "ORD-1002",
        orderDate: "2026-12-02T10:00:00.000Z",
        country: "Canada",
        state: "Ontario",
        city: "Toronto",
        planName: "Pro",
        currency: "EUR",
        amount: 40,
        subscriptionStatus: "pending",
        orderStatus: "pending",
        paymentStatus: "pending"
      }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));

    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    const subscriptionSummary = within(geoPanel).getByRole("region", { name: "Summary cards by plan" });
    const proCard = within(subscriptionSummary).getByRole("article", { name: "Pro plan summary" });
    const completedSummary = within(proCard).getByRole("group", { name: "completed subscription USD" });
    const pendingSummary = within(proCard).getByRole("group", { name: "pending subscription EUR" });
    expect(within(subscriptionSummary).getAllByRole("article")).toHaveLength(1);
    expect(completedSummary).toHaveTextContent("$1,200");
    expect(completedSummary).toHaveTextContent("1 order");
    expect(pendingSummary).toHaveTextContent("€40");
    expect(pendingSummary).toHaveTextContent("1 order");

    const subscriptionSalesTable = within(geoPanel).getByRole("table", { name: "All orders breakdown" });
    expect(within(subscriptionSalesTable).getByRole("columnheader", { name: "Status" })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).getByRole("columnheader", { name: "Order type" })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).getByRole("columnheader", { name: "Amount" })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).getByRole("columnheader", { name: "Orders" })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).queryByRole("columnheader", { name: "Order #" })).not.toBeInTheDocument();
    expect(within(subscriptionSalesTable).queryByRole("columnheader", { name: "Order date" })).not.toBeInTheDocument();
    expect(within(subscriptionSalesTable).getByRole("row", { name: /completed subscription Pro Canada Ontario Toronto USD \$1,200 1/ })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).getByRole("row", { name: /pending subscription Pro Canada Ontario Toronto EUR €40 1/ })).toBeInTheDocument();
    expect(within(subscriptionSalesTable).queryByText("pro")).not.toBeInTheDocument();
    expect(within(geoPanel).getByRole("searchbox", { name: "Search all orders breakdown" })).toBeInTheDocument();
  });

  it("includes every subscription status in the orders breakdown", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyOrders = [
      { orderId: "1", orderNumber: "ORD-1", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "Personal", currency: "USD", amount: 10, subscriptionStatus: "pending", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "2", orderNumber: "ORD-2", orderDate: null, country: "United States", state: "California", city: "Los Angeles", planName: "Personal", currency: "USD", amount: 10, subscriptionStatus: "pending", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "3", orderNumber: "ORD-3", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "Personal", currency: "EUR", amount: 10, subscriptionStatus: "rejected", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "4", orderNumber: "ORD-4", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "Personal", currency: "GBP", amount: 10, subscriptionStatus: "revoked", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "5", orderNumber: "ORD-5", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "Personal", currency: "INR", amount: 10, subscriptionStatus: "completed", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "6", orderNumber: "ORD-6", orderDate: null, country: "United States", state: "California", city: "Los Angeles", planName: "Personal", currency: "CAD", amount: 10, subscriptionStatus: "active", orderStatus: "pending", paymentStatus: "pending" },
      { orderId: "7", orderNumber: "ORD-7", orderDate: null, country: "United States", state: "California", city: "Los Angeles", planName: "Personal", currency: "AUD", amount: 10, subscriptionStatus: "expired", orderStatus: "completed", paymentStatus: "paid" }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    const table = within(geoPanel).getByRole("table", { name: "All orders breakdown" });

    expect(within(geoPanel).getByText(/7\s*of\s*7\s*orders/)).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(within(table).getByRole("row", { name: /pending subscription Personal India Karnataka Bengaluru USD \$10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /pending subscription Personal United States California Los Angeles USD \$10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /rejected subscription Personal India Karnataka Bengaluru EUR €10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /revoked subscription Personal India Karnataka Bengaluru GBP £10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /completed subscription Personal India Karnataka Bengaluru INR ₹10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /active subscription Personal United States California Los Angeles CAD CA\$10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /expired subscription Personal United States California Los Angeles AUD A\$10 1/ })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Order #" })).not.toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Order date" })).not.toBeInTheDocument();
    const personalCard = within(geoPanel).getByRole("article", { name: "Personal plan summary" });
    const pendingSummary = within(personalCard).getByRole("group", { name: "pending subscription USD" });
    const revokedSummary = within(personalCard).getByRole("group", { name: "revoked subscription GBP" });
    expect(pendingSummary).toHaveTextContent("$20");
    expect(pendingSummary).toHaveTextContent("2 orders");
    expect(revokedSummary).toHaveTextContent("£10");
    expect(revokedSummary).toHaveTextContent("1 order");
  });

  it("shows a compact summary card for each plan in plan analytics", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyOrders = [];
    mockAnalyticsResponse.data.subscriptionGeographyDetails = [];
    mockAnalyticsResponse.data.subscriptionPlanBreakdown = [
      { name: "Starter", currency: "USD", orders: 2, payingSubscribers: 2, recurringSubscribers: 1, monthlyRecurringRevenue: 10, revenue: 120, purchaseActivityCount: 2, recordedPurchaseAmount: 130 },
      { name: "Creator", currency: "EUR", orders: 1, payingSubscribers: 1, recurringSubscribers: 1, monthlyRecurringRevenue: 5, revenue: 60, purchaseActivityCount: 1, recordedPurchaseAmount: 60 }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    const summaryCards = within(geoPanel).getByRole("region", { name: "Summary cards by plan" });
    expect(summaryCards.style.flexWrap).toBe("nowrap");
    const starterCard = within(summaryCards).getByRole("article", { name: "Starter plan summary" });
    const creatorCard = within(summaryCards).getByRole("article", { name: "Creator plan summary" });
    const scrollLeftButton = within(geoPanel).getByRole("button", { name: "Scroll plan cards left" });
    const scrollRightButton = within(geoPanel).getByRole("button", { name: "Scroll plan cards right" });

    expect(within(summaryCards).getAllByRole("article")).toHaveLength(2);
    expect(starterCard).toHaveTextContent("No status-wise orders in this range.");
    expect(within(starterCard).getByRole("group", { name: "USD plan metrics" })).toHaveTextContent("2 paid orders");
    expect(within(starterCard).getByRole("group", { name: "USD plan metrics" })).toHaveTextContent("$120");
    expect(within(creatorCard).getByRole("group", { name: "EUR plan metrics" })).toHaveTextContent("€60");

    Object.defineProperties(summaryCards, {
      scrollWidth: { configurable: true, value: 900 },
      clientWidth: { configurable: true, value: 500 },
      scrollLeft: { configurable: true, writable: true, value: 0 }
    });
    const scrollBy = jest.fn();
    summaryCards.scrollBy = scrollBy;
    fireEvent.scroll(summaryCards);
    await waitFor(() => expect(scrollRightButton).toBeEnabled());
    fireEvent.click(scrollRightButton);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 262, behavior: "smooth" });

    summaryCards.scrollLeft = 200;
    fireEvent.scroll(summaryCards);
    await waitFor(() => expect(scrollLeftButton).toBeEnabled());
    fireEvent.click(scrollLeftButton);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -262, behavior: "smooth" });
  });

  it("includes every marketplace order type in the Geo Reach orders breakdown", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyOrders = [
      { orderId: "1", orderNumber: "ORD-1", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "—", orderType: "asset", currency: "INR", amount: 25, subscriptionStatus: "completed", orderStatus: "completed", paymentStatus: "paid" },
      { orderId: "2", orderNumber: "ORD-2", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "—", orderType: "single_purchase", currency: "USD", amount: 10, subscriptionStatus: "pending", orderStatus: "pending", paymentStatus: "pending" },
      { orderId: "3", orderNumber: "ORD-3", orderDate: null, country: "India", state: "Karnataka", city: "Bengaluru", planName: "Personal", orderType: "subscription_download", currency: "USD", amount: 0, subscriptionStatus: "completed", orderStatus: "completed", paymentStatus: "paid" }
    ];

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    const table = within(geoPanel).getByRole("table", { name: "All orders breakdown" });
    const personalCard = within(geoPanel).getByRole("article", { name: "Personal plan summary" });

    expect(within(geoPanel).getByText(/3\s*of\s*3\s*orders/)).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(within(table).getByRole("row", { name: /completed asset — India Karnataka Bengaluru INR ₹25 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /pending single purchase — India Karnataka Bengaluru USD \$10 1/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /completed subscription download Personal India Karnataka Bengaluru USD \$0 1/ })).toBeInTheDocument();
    const downloadSummary = within(personalCard).getByRole("group", { name: "completed subscription download USD" });
    expect(downloadSummary).toHaveTextContent("$0");
    expect(downloadSummary).toHaveTextContent("1 record");
  });

  it("exports grouped orders as CSV", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyOrders = Array.from({ length: 21 }, (_, index) => ({
      orderId: String(index + 1),
      orderNumber: `GEO-ORDER-${index + 1}`,
      orderDate: "2026-12-01T10:00:00.000Z",
      country: "Canada",
      state: "Ontario",
      city: "Toronto",
      planName: "Pro",
      currency: "USD",
      amount: 125,
      subscriptionStatus: index === 20 ? "pending" : "completed",
      orderStatus: index === 20 ? "pending" : "completed",
      paymentStatus: index === 20 ? "pending" : "paid"
    }));

    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    const createObjectURL = jest.fn(() => "blob:subscription-geo-orders");
    const revokeObjectURL = jest.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(<AdminAnalyticsPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
      const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
      fireEvent.click(within(geoPanel).getByRole("button", { name: "Export all orders breakdown as CSV" }));

      const reader = new FileReader();
      const csv = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(createObjectURL.mock.calls[0][0]);
      });
      expect(csv).toContain('"Status","Order type","Plan","Country","State / Province","City","Currency","Amount","Orders"');
      expect(csv).toContain('"completed","subscription","Pro","Canada","Ontario","Toronto","USD","2500","20"');
      expect(csv).toContain('"pending","subscription","Pro","Canada","Ontario","Toronto","USD","125","1"');
      expect(csv).not.toContain("GEO-ORDER-21");
      expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/csv;charset=utf-8;" }));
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

  it("groups geography by country and paginates after 20 countries", async () => {
    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(within(geoPanel).getByText("India", { selector: "strong" })).toBeInTheDocument();
    expect(within(geoPanel).getByText("Orders")).toBeInTheDocument();
    expect(within(geoPanel).queryByRole("table", { name: "All orders breakdown" })).not.toBeInTheDocument();
    expect(within(geoPanel).getByText("30")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Karnataka (20), Maharashtra (10)")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Bengaluru (20), Mumbai (10)")).toBeInTheDocument();
    expect(within(geoPanel).queryByText("Country 20")).not.toBeInTheDocument();

    fireEvent.click(within(geoPanel).getByRole("button", { name: "Next" }));
    expect(within(geoPanel).getByText("Country 20")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("shows contributor upload totals by country, state, and city with map counts", async () => {
    mockAnalyticsResponse.data.contributorUploadGeography = [
      { country: "India", state: "Karnataka", city: "Bengaluru", uploads: 5, latitude: 12.9716, longitude: 77.5946 },
      { country: "India", state: "Karnataka", city: "Mysuru", uploads: 2, latitude: 12.2958, longitude: 76.6394 },
      { country: "India", state: "Maharashtra", city: "Mumbai", uploads: 4, latitude: 19.076, longitude: 72.8777 },
      { country: "India", state: "—", city: "—", uploads: 3, latitude: null, longitude: null }
    ];
    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Contributor Analytics", exact: true }));

    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));
    expect(within(geoPanel).getByRole("note")).toHaveTextContent(
      "Geo Reach counts finalized contributor uploads by upload date, even if they are later rejected or deleted."
    );
    const table = within(geoPanel).getByRole("table", { name: "Contributor upload geography breakdown" });
    expect(within(table).queryByText("Level")).not.toBeInTheDocument();
    expect(within(table).getByText("Country")).toBeInTheDocument();
    expect(within(table).getByText("State / Province")).toBeInTheDocument();
    expect(within(table).getByText("City")).toBeInTheDocument();
    expect(within(table).getByText("Uploads")).toBeInTheDocument();
    expect(within(table).getByText("India", { selector: "span" })).toBeInTheDocument();
    expect(within(table).getByText("Karnataka", { selector: "span" })).toBeInTheDocument();
    expect(within(table).getByText("Bengaluru", { selector: "span" })).toBeInTheDocument();
    expect(within(table).getByText("14")).toBeInTheDocument();
    expect(within(table).getByText("7")).toBeInTheDocument();
    expect(within(geoPanel).getByTestId("geo-reach-map")).toHaveAttribute(
      "data-upload-city-counts",
      JSON.stringify([5, 2, 4])
    );
    fireEvent.click(within(table).getByRole("button", { name: "Collapse India" }));
    expect(within(table).queryByText("Karnataka", { selector: "span" })).not.toBeInTheDocument();
    fireEvent.click(within(table).getByRole("button", { name: "Expand India" }));
    fireEvent.click(within(table).getByRole("button", { name: "Collapse Karnataka in India" }));
    expect(within(table).queryByText("Bengaluru", { selector: "span" })).not.toBeInTheDocument();
  });

  it("keeps order counts on the executive Geo Reach card and shows revenue currencies in other sections", async () => {
    render(<AdminAnalyticsPage />);
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(within(geoPanel).getByText("Orders")).toBeInTheDocument();
    expect(within(geoPanel).getByText("Country").style.borderRight).toBe("");
    expect(within(geoPanel).getByText("30")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revenue Analytics", exact: true }));

    await waitFor(() => {
      expect(within(geoPanel).getByText("Revenue (INR)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (USD)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (EUR)")).toBeInTheDocument();
      expect(within(geoPanel).getByText("Revenue (GBP)")).toBeInTheDocument();
    });
    expect(within(geoPanel).getByText("Country").style.borderRight).toBe("");
    expect(within(geoPanel).getByText("₹2,500")).toBeInTheDocument();
    expect(within(geoPanel).queryByText("Orders")).not.toBeInTheDocument();
  });

  it("highlights subscription countries, provinces, then cities as the map zooms in", async () => {
    mockAnalyticsResponse.data.subscriptionGeographyDetails = [
      { country: "India", state: "Gujarat", city: "Ahmedabad", planName: "Personal", currency: "INR", subscriptions: 2, orders: 2, revenue: 100 }
    ];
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
        ? { boundaryName: "India", simplifiedGeometryGeoJSON: "https://example.test/india.geojson" }
        : provinceGeoJson)
    }));

    render(<AdminAnalyticsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Subscription Analytics", exact: true }));
    const map = await screen.findByTestId("geo-reach-map");
    const geoPanel = await screen.findByText("Geo Reach").then((heading) => heading.closest(".gfx-analytics__geo"));

    expect(map).toHaveAttribute("data-india-orders", "2");
    fireEvent.click(within(geoPanel).getByRole("button", { name: "India" }));
    expect(await within(geoPanel).findByRole("button", { name: "Gujarat" })).toBeInTheDocument();
    await waitFor(() => expect(map).toHaveAttribute("data-province-level", "true"));

    fireEvent.click(within(geoPanel).getByRole("button", { name: "Zoom into current province" }));
    await waitFor(() => {
      expect(map).toHaveAttribute("data-city-level", "true");
      expect(map).toHaveAttribute("data-city-highlights", JSON.stringify(["Ahmedabad"]));
      expect(map).toHaveAttribute("data-province-level", "false");
    });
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
    let dashboardRequestCount = 0;
    axios.get.mockImplementation((url) => {
      if (String(url).includes("/admin/analytics/dashboard") && String(url).includes("range=30d")) {
        dashboardRequestCount += 1;
        return Promise.resolve(dashboardRequestCount === 1 ? { data: { summary: {} } } : mockAnalyticsResponse);
      }
      return Promise.resolve(mockAnalyticsResponse);
    });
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
    expect(axios.get.mock.calls.filter(([url]) => (
      String(url).includes("/admin/analytics/dashboard") && String(url).includes("range=30d")
    ))).toHaveLength(2);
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
    window.history.replaceState({}, "", `${ADMIN_ROUTE_BASE_PATH}/analytics`);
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
      window.history.pushState({}, "", `${ADMIN_ROUTE_BASE_PATH}/analytics`);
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
