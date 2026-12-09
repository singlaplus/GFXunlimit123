import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { getEffectiveAuthToken } from "../utils/authSession";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { formatIndiaDate, formatIndiaTime, getIndiaDateKey } from "../utils/indiaTime";
import { feature as topoFeature } from "topojson-client";
import isoCountries from "i18n-iso-countries";
import englishCountryNames from "i18n-iso-countries/langs/en.json";
import worldMapTopology from "world-atlas/countries-110m.json";
import BlogAnalyticsPanel from "./BlogAnalyticsPanel";
import GeoReachMap from "./GeoReachMap";
import "./AdminAnalyticsPage.css";

const WORLD_COUNTRY_FEATURES = topoFeature(
  worldMapTopology,
  worldMapTopology.objects.countries
).features;

const sections = [
  { key: "executive", label: "Executive Dashboard" },
  { key: "revenue", label: "Revenue Analytics" },
  { key: "sales", label: "Sales Analytics" },
  { key: "customers", label: "Customer Analytics" },
  { key: "contributors", label: "Contributor Analytics" },
  { key: "assets", label: "Asset Analytics" },
  { key: "downloads", label: "Download Analytics" },
  { key: "support", label: "Support Analytics" },
  { key: "blog", label: "Blog Analytics" }
];

const ANALYTICS_DATE_RANGES = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "previous_quarter", label: "Previous quarter" },
  { value: "this_year", label: "This year" },
  { value: "previous_year", label: "Previous year" },
  { value: "lifetime", label: "Lifetime" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "custom", label: "Custom range" }
];

const CURRENCY_REVENUE_METRIC_GROUPS = [
  { key: "netRevenue", title: "Net Revenue", subtitle: "After approved refunds" },
  { key: "todaysRevenue", title: "Today's Revenue", subtitle: "Completed and paid orders today" },
  { key: "yesterdaysRevenue", title: "Yesterday's Revenue", subtitle: "Completed and paid orders yesterday" },
  { key: "weeklyRevenue", title: "Weekly Revenue", subtitle: "Completed and paid orders in the last 7 days" },
  { key: "lastWeekRevenue", title: "Last Week Revenue", subtitle: "Completed and paid orders in the 7 days before the current 7-day period" },
  { key: "monthlyRevenue", title: "Monthly Revenue", subtitle: "Completed and paid orders this month" },
  { key: "lastMonthRevenue", title: "Last Month Revenue", subtitle: "Completed and paid orders last month" },
  { key: "yearlyRevenue", title: "Yearly Revenue", subtitle: "Completed and paid orders in the current financial year to date" },
  { key: "lastYearRevenue", title: "Last Year Revenue", subtitle: "Completed and paid orders in the previous financial year" }
];

const CURRENCY_ORDER_METRICS = [
  { key: "totalOrders", title: "Total Orders" },
  { key: "completedOrders", title: "Completed Orders" },
  { key: "pendingOrders", title: "Pending Orders" },
  { key: "cancelledOrders", title: "Cancelled Orders" },
  { key: "refundedOrders", title: "Refunded Orders" },
  { key: "downloads", title: "Downloads" }
];

const GROWTH_COMPARISON_PERIODS = {
  todaysRevenue: "yesterdaysRevenue",
  weeklyRevenue: "lastWeekRevenue",
  monthlyRevenue: "lastMonthRevenue",
  yearlyRevenue: "lastYearRevenue"
};

const ANALYTICS_RANGE_STORAGE_KEY = "admin-analytics-date-range";

isoCountries.registerLocale(englishCountryNames);

const getIsDarkMode = () => typeof document !== "undefined" && document.body.classList.contains("dark-mode");

const MAP_COUNTRY_ISO3_ALIASES = {
  "W. Sahara": "ESH",
  "Dem. Rep. Congo": "COD",
  "Dominican Rep.": "DOM",
  "Falkland Is.": "FLK",
  "Fr. S. Antarctic Lands": "ATF",
  "Central African Rep.": "CAF",
  "Eq. Guinea": "GNQ",
  "Solomon Is.": "SLB",
  "Bosnia and Herz.": "BIH",
  "S. Sudan": "SSD",
  "N. Cyprus": "CYP"
};

const getCountryISO3 = (countryName) => (
  isoCountries.getAlpha3Code(countryName, "en") || MAP_COUNTRY_ISO3_ALIASES[countryName] || null
);

const geometryContainsPoint = (geometry, [longitude, latitude]) => {
  const polygons = geometry?.type === "Polygon"
    ? [geometry.coordinates]
    : geometry?.type === "MultiPolygon"
      ? geometry.coordinates
      : [];
  return polygons.some((polygon) => {
    const ring = polygon[0] || [];
    let inside = false;
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
      const [currentLongitude, currentLatitude] = ring[index];
      const [previousLongitude, previousLatitude] = ring[previous];
      const crossesLatitude = (currentLatitude > latitude) !== (previousLatitude > latitude);
      if (crossesLatitude && longitude < (
        ((previousLongitude - currentLongitude) * (latitude - currentLatitude)) /
        (previousLatitude - currentLatitude) + currentLongitude
      )) {
        inside = !inside;
      }
    }
    return inside;
  });
};

const getCountryAtCoordinates = (geographies, coordinates) => (
  geographies.find((geography) => geometryContainsPoint(geography.geometry, coordinates)) || null
);

const getGeometryCenter = (geography) => {
  const geometry = geography?.geometry;
  const polygons = geometry?.type === "Polygon"
    ? [geometry.coordinates]
    : geometry?.type === "MultiPolygon"
      ? geometry.coordinates
      : [];
  const outerRing = polygons
    .map((polygon) => polygon[0] || [])
    .sort((left, right) => right.length - left.length)[0];
  if (!outerRing?.length) return null;
  return [
    outerRing.reduce((sum, [longitude]) => sum + longitude, 0) / outerRing.length,
    outerRing.reduce((sum, [, latitude]) => sum + latitude, 0) / outerRing.length
  ];
};

const isValidDateInputValue = (value) => (
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
);

const parseAnalyticsDate = (value) => {
  if (!isValidDateInputValue(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const formatAnalyticsDate = (date, options) => {
  const stableDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
  return formatIndiaDate(stableDate, options);
};

const formatAnalyticsDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatAnalyticsDateRange = (range) => {
  const formatDate = (value) => {
    if (!isValidDateInputValue(value)) return "";
    const [year, month, day] = value.split("-");
    return `${day}-${month}-${year}`;
  };
  const startDate = formatDate(range?.startDate);
  const endDate = formatDate(range?.endDate);
  if (!startDate && !endDate) return "";
  if (!startDate) return `Until ${endDate}`;
  if (!endDate) return `From ${startDate}`;
  return startDate === endDate ? startDate : `${startDate} to ${endDate}`;
};

function AnalyticsDatePicker({ label, value, onChange, alignRight = false }) {
  const pickerRef = useRef(null);
  const selectedDate = parseAnalyticsDate(value);
  const todayValue = getIndiaDateKey();
  const today = parseAnalyticsDate(todayValue);
  const [isOpen, setIsOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initialDate = selectedDate || today;
    return new Date(initialDate.getFullYear(), initialDate.getMonth(), 1);
  });
  const monthLabel = formatAnalyticsDate(visibleMonth, { month: "long", year: "numeric" });
  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  const firstVisibleDate = new Date(monthStart);
  firstVisibleDate.setDate(1 - monthStart.getDay());
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(firstVisibleDate);
    date.setDate(firstVisibleDate.getDate() + index);
    return date;
  });

  const toggleCalendar = () => {
    if (!isOpen) {
      const dateToShow = selectedDate || today;
      setVisibleMonth(new Date(dateToShow.getFullYear(), dateToShow.getMonth(), 1));
    }
    setIsOpen(!isOpen);
  };

  return (
    <div
      ref={pickerRef}
      className={`gfx-analytics__custom-date-field${alignRight ? " is-right-aligned" : ""}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setIsOpen(false);
      }}
    >
      <span className="gfx-analytics__custom-date-label">{label}</span>
      <button
        type="button"
        className="gfx-analytics__date-picker-trigger"
        aria-label={`${label} date`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={toggleCalendar}
      >
        <span>{selectedDate ? formatAnalyticsDate(selectedDate, { month: "short", day: "numeric", year: "numeric" }) : "Choose a date"}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <rect x="2.75" y="4.25" width="14.5" height="13" rx="2.25" />
          <path d="M6.5 2.75v3M13.5 2.75v3M3 8h14" />
          <path d="M6.5 11h.01M10 11h.01M13.5 11h.01M6.5 14.25h.01M10 14.25h.01" />
        </svg>
      </button>
      {isOpen && (
        <div className="gfx-analytics__calendar-popover" role="dialog" aria-label={`${label} calendar`}>
          <div className="gfx-analytics__calendar-header">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))}
            >
              ‹
            </button>
            <strong>{monthLabel}</strong>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}
            >
              ›
            </button>
          </div>
          <div className="gfx-analytics__calendar-grid gfx-analytics__calendar-weekdays" aria-hidden="true">
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="gfx-analytics__calendar-grid gfx-analytics__calendar-days">
            {calendarDays.map((date) => {
              const dateValue = formatAnalyticsDateKey(date);
              const isSelected = dateValue === value;
              const isToday = dateValue === todayValue;
              const isCurrentMonth = date.getMonth() === visibleMonth.getMonth();
              return (
                <button
                  key={dateValue}
                  type="button"
                  aria-label={formatAnalyticsDate(date, { month: "long", day: "numeric", year: "numeric" })}
                  aria-pressed={isSelected}
                  className={[
                    isCurrentMonth ? "" : "is-outside-month",
                    isToday ? "is-today" : "",
                    isSelected ? "is-selected" : ""
                  ].filter(Boolean).join(" ")}
                  onClick={() => {
                    onChange(dateValue);
                    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
                    setIsOpen(false);
                  }}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
          <div className="gfx-analytics__calendar-footer">
            <button
              type="button"
              onClick={() => {
                onChange(todayValue);
                setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                setIsOpen(false);
              }}
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const getInitialAnalyticsFilters = () => {
  const defaults = { range: "30d", region: "All", segment: "All", gateway: "All", startDate: "", endDate: "" };
  if (typeof window === "undefined") return defaults;

  try {
    const stored = window.localStorage.getItem(ANALYTICS_RANGE_STORAGE_KEY);
    if (!stored) return defaults;
    const savedRange = JSON.parse(stored);
    if (!savedRange || typeof savedRange !== "object" || Array.isArray(savedRange)) return defaults;

    return {
      ...defaults,
      range: ANALYTICS_DATE_RANGES.some((range) => range.value === savedRange.range) ? savedRange.range : defaults.range,
      startDate: isValidDateInputValue(savedRange.startDate) ? savedRange.startDate : "",
      endDate: isValidDateInputValue(savedRange.endDate) ? savedRange.endDate : ""
    };
  } catch (error) {
    console.error("Failed to load the saved analytics date range.", error);
    return defaults;
  }
};

const LIGHT_THEME = {
  pageBg: "#f5f7fb",
  surface: "#ffffff",
  surfaceAlt: "#f8fafc",
  border: "#e5eaf2",
  text: "#0f172a",
  muted: "#64748b",
  accent: "#ED2224",
  cardBg: "linear-gradient(135deg, #fff7f7 0%, #fff 100%)",
  buttonBg: "#fff0f0",
  buttonText: "#b42318",
  buttonBorder: "#f7c8c8",
  error: "#dc2626",
  notice: "#475569",
  glow: "rgba(237, 34, 36, 0.12)",
  shadow: "0 18px 50px rgba(15, 23, 42, 0.08)"
};

const DARK_THEME = {
  pageBg: "#050816",
  surface: "#0f172a",
  surfaceAlt: "#111c33",
  border: "#243244",
  text: "#f8fafc",
  muted: "#9fb0c7",
  accent: "#ff6b6b",
  cardBg: "linear-gradient(135deg, rgba(255, 107, 107, 0.12) 0%, rgba(15, 23, 42, 0.96) 100%)",
  buttonBg: "rgba(255, 107, 107, 0.16)",
  buttonText: "#ffd2d2",
  buttonBorder: "rgba(255, 107, 107, 0.28)",
  error: "#f87171",
  notice: "#cbd5e1",
  glow: "rgba(255, 107, 107, 0.22)",
  shadow: "0 22px 60px rgba(2, 8, 23, 0.45)"
};

const formatCurrency = (value) => `$${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const formatCurrencyByCode = (value, currencyCode) => {
  const currency = String(currencyCode || "").trim().toUpperCase();
  const amount = Number(value || 0);
  if (!/^[A-Z]{3}$/.test(currency)) return `${formatNumber(amount)} ${currency || "Unknown"}`;
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(amount);
};
const formatCurrencyPartsByNarrowSymbol = (value, currencyCode) => {
  const currency = String(currencyCode || "").trim().toUpperCase();
  const amount = Number(value || 0);
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { symbol: currency || "Unknown", amount: formatNumber(amount) };
  }
  const parts = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).formatToParts(amount);
  return {
    symbol: parts.find((part) => part.type === "currency")?.value || currency,
    amount: parts.filter((part) => part.type !== "currency" && part.type !== "literal")
      .map((part) => part.value)
      .join("")
  };
};
const formatNumber = (value) => Number(value || 0).toLocaleString();

function AnimatedAnalyticsValue({ value }) {
  const displayValue = String(value ?? "");
  const match = displayValue.match(/^([₹$]?)(-?[\d,]+(?:\.\d+)?)(%?)$/);
  const target = match ? Number(match[2].replace(/,/g, "")) : null;
  const decimals = match?.[2].split(".")[1]?.length || 0;
  const prefix = match?.[1] || "";
  const suffix = match?.[3] || "";
  const formatValue = (number) => `${prefix}${number.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}${suffix}`;
  const [animatedValue, setAnimatedValue] = useState(() => (
    target === null ? displayValue : formatValue(0)
  ));

  useEffect(() => {
    if (target === null) {
      setAnimatedValue(displayValue);
      return undefined;
    }

    const prefersReducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReducedMotion || target === 0) {
      setAnimatedValue(displayValue);
      return undefined;
    }

    let frameId;
    let startTime;
    setAnimatedValue(formatValue(0));

    const animate = (timestamp) => {
      if (startTime === undefined) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / 1200, 1);
      const easedProgress = 1 - (1 - progress) ** 3;
      setAnimatedValue(formatValue(target * easedProgress));
      if (progress < 1) frameId = window.requestAnimationFrame(animate);
      else setAnimatedValue(displayValue);
    };

    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, [displayValue, target]);

  return <span aria-label={displayValue} aria-live="off">{animatedValue}</span>;
}

const buildFallbackAnalytics = () => ({
  summary: {
    totalRevenue: 0,
    netRevenue: 0,
    todaysRevenue: 0,
    revenueThisHour: 0,
    weeklyRevenue: 0,
    monthlyRevenue: 0,
    yearlyRevenue: 0,
    totalOrders: 0,
    completedOrders: 0,
    pendingOrders: 0,
    cancelledOrders: 0,
    refundedOrders: 0,
    averageOrderValue: 0,
    conversionRate: 0,
    customerLifetimeValue: 0,
    largestOrderValue: 0,
    averageBasketSize: 0,
    repeatPurchaseRate: 0,
    monthlyRecurringRevenue: 0,
    annualRecurringRevenue: 0,
    activeSubscriptions: 0,
    expiredSubscriptions: 0,
    subscriptionCancellations: 0,
    activeCustomers: 0,
    activeContributors: 0,
    newCustomers: 0,
    newContributors: 0,
    newContributors: 0,
    pendingAssets: 0,
    publishedAssets: 0,
    rejectedAssets: 0,
    totalAssets: 0,
    downloadsToday: 0,
    downloadsThisHour: 0,
    downloadsThisWeek: 0,
    downloadsThisMonth: 0,
    supportTickets: 0,
    liveChats: 0,
    closedChats: 0,
    closedChats: 0,
    newsletterSubscribers: 0,
    newsletterOpenRate: 0,
    newsletterClickRate: 0
  },
  revenueSeries: [],
  salesSeries: [],
  categoryBreakdown: [],
  contributorBreakdown: [],
  assetBreakdown: [],
  customerBreakdown: [],
  geographyBreakdown: [],
  geographyDetails: [],
  downloadBreakdown: [],
  currencyBreakdown: [],
  currencyRevenueMetrics: [],
  customerLifetimeMetrics: [],
  periodOrderMetrics: {},
  periodDateRanges: {},
  selectedDateRange: null,
  licenseBreakdown: [],
  gatewayBreakdown: [],
  couponBreakdown: [],
  downloadSeries: [],
  downloadCategoryBreakdown: [],
  downloadContributorBreakdown: [],
  downloadCustomerBreakdown: [],
  downloadGeographyBreakdown: [],
  downloadLicenseBreakdown: [],
  assetViews: [],
  currencyBreakdown: [],
  licenseBreakdown: [],
  gatewayBreakdown: [],
  couponBreakdown: [],
  downloadSeries: [],
  downloadCategoryBreakdown: [],
  downloadContributorBreakdown: [],
  downloadCustomerBreakdown: [],
  downloadGeographyBreakdown: [],
  assetViews: [],
  alerts: []
});

export default function AdminAnalyticsPage() {
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const [activeSection, setActiveSection] = useState("executive");
  const [analytics, setAnalytics] = useState(buildFallbackAnalytics);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(getIsDarkMode);
  const [filters, setFilters] = useState(getInitialAnalyticsFilters);
  const [exportStatus, setExportStatus] = useState("");
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [geoPage, setGeoPage] = useState(1);
  const [mapPosition, setMapPosition] = useState({ coordinates: [0, 0], zoom: 0 });
  const [focusedCountry, setFocusedCountry] = useState(null);
  const [provinceBoundary, setProvinceBoundary] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const readinessAttemptRef = useRef({ routeId: "", retryKey: -1 });
  const provinceBoundaryCacheRef = useRef(new Map());
  const wheelTargetCountryRef = useRef(null);

  const handleMapMoveEnd = (position) => {
    if (position.zoom < 2.4) {
      wheelTargetCountryRef.current = null;
      setMapPosition(position);
      setFocusedCountry(null);
      return;
    }

    const wheelTarget = wheelTargetCountryRef.current;
    wheelTargetCountryRef.current = null;
    const geography = wheelTarget
      ? WORLD_COUNTRY_FEATURES.find((item) => item.properties?.name === wheelTarget)
      : getCountryAtCoordinates(WORLD_COUNTRY_FEATURES, position.coordinates);
    const countryName = geography?.properties?.name;
    if (!countryName) {
      setMapPosition(position);
      setFocusedCountry(null);
      return;
    }

    const iso3 = getCountryISO3(countryName);
    const isNewWheelTarget = Boolean(wheelTarget && focusedCountry?.countryName !== countryName);
    const countryCenter = isNewWheelTarget ? getGeometryCenter(geography) : null;
    setMapPosition(isNewWheelTarget && countryCenter
      ? { ...position, coordinates: countryCenter, zoom: Math.max(4.5, position.zoom) }
      : position);
    setFocusedCountry((current) => (
      current?.iso3 === iso3 && current?.countryName === countryName
        ? current
        : { countryName, iso3: iso3 || null }
    ));
  };

  const resetMap = () => {
    wheelTargetCountryRef.current = null;
    setMapPosition({ coordinates: [0, 0], zoom: 0 });
    setFocusedCountry(null);
    setProvinceBoundary(null);
  };

  useEffect(() => {
    if (!focusedCountry) {
      setProvinceBoundary(null);
      return undefined;
    }

    if (!focusedCountry.iso3) {
      setProvinceBoundary({
        countryName: focusedCountry.countryName,
        error: "Subdivision boundaries are not available for this map area."
      });
      return undefined;
    }

    const cachedBoundary = provinceBoundaryCacheRef.current.get(focusedCountry.iso3);
    if (cachedBoundary) {
      setProvinceBoundary(cachedBoundary);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setProvinceBoundary({ countryIso: focusedCountry.iso3, countryName: focusedCountry.countryName, loading: true });

    const loadProvinceBoundaries = async () => {
      try {
        const metadataResponse = await fetch(
          `https://www.geoboundaries.org/api/current/gbOpen/${encodeURIComponent(focusedCountry.iso3)}/ADM1/`,
          { signal: controller.signal }
        );
        if (!metadataResponse.ok) {
          throw new Error(`Boundary metadata request failed (${metadataResponse.status}).`);
        }
        const metadata = await metadataResponse.json();
        const boundaryUrl = metadata.simplifiedGeometryGeoJSON || metadata.gjDownloadURL;
        if (typeof boundaryUrl !== "string" || !boundaryUrl) {
          throw new Error("Boundary metadata did not include a GeoJSON download URL.");
        }

        const boundaryResponse = await fetch(boundaryUrl, { signal: controller.signal });
        if (!boundaryResponse.ok) {
          throw new Error(`Subdivision boundary request failed (${boundaryResponse.status}).`);
        }
        const geoJson = await boundaryResponse.json();
        if (geoJson?.type !== "FeatureCollection" || !Array.isArray(geoJson.features)) {
          throw new Error("Subdivision boundary data was invalid.");
        }

        if (active) {
          const loadedBoundary = {
            countryIso: focusedCountry.iso3,
            countryName: metadata.boundaryName || focusedCountry.countryName,
            geoJson,
            license: metadata.boundaryLicense || "License not provided",
            licenseUrl: metadata.licenseSource || "https://www.geoboundaries.org/"
          };
          provinceBoundaryCacheRef.current.set(focusedCountry.iso3, loadedBoundary);
          if (provinceBoundaryCacheRef.current.size > 3) {
            provinceBoundaryCacheRef.current.delete(provinceBoundaryCacheRef.current.keys().next().value);
          }
          setProvinceBoundary(loadedBoundary);
        }
      } catch (loadError) {
        if (loadError.name === "AbortError") return;
        console.error("Failed to load map subdivision boundaries.", loadError);
        if (active) {
          setProvinceBoundary({
            countryIso: focusedCountry.iso3,
            countryName: focusedCountry.countryName,
            error: "Could not load state/province details. Zoom or pan to retry."
          });
        }
      }
    };

    loadProvinceBoundaries();
    return () => {
      active = false;
      controller.abort();
    };
  }, [focusedCountry]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ANALYTICS_RANGE_STORAGE_KEY, JSON.stringify({
        range: filters.range,
        startDate: filters.startDate,
        endDate: filters.endDate
      }));
    } catch (error) {
      console.error("Failed to save the analytics date range.", error);
    }
  }, [filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    setGeoPage(1);
  }, [filters.range, filters.region, filters.segment, filters.gateway, filters.startDate, filters.endDate]);

  const getExportStatusColor = () => {
    if (!exportStatus) return theme.muted;
    if (exportStatus.includes("failed")) return theme.error;
    if (exportStatus.includes("started")) return "#10b981";
    if (exportStatus.includes("Preparing")) return theme.accent;
    return theme.muted;
  };

  const isCustomRangeInvalid = filters.range === "custom" && (!filters.startDate || !filters.endDate);
  const isCustomRangeOutOfOrder = filters.range === "custom" && filters.startDate && filters.endDate && filters.startDate > filters.endDate;

  const validateCustomRange = () => {
    if (filters.range !== "custom") {
      return true;
    }

    if (!filters.startDate || !filters.endDate) {
      setError("Custom range requires both From and To dates.");
      return false;
    }

    if (filters.startDate > filters.endDate) {
      setError("Custom range start date must be before or equal to the end date.");
      return false;
    }

    return true;
  };

  const exportAnalyticsCsv = () => {
    if (!validateCustomRange()) {
      return;
    }

    setExportStatus("Preparing CSV export...");
    const params = new URLSearchParams();
    if (filters.range) params.append("range", filters.range);
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);
    if (filters.range === "custom") {
      params.append("from", filters.startDate);
      params.append("to", filters.endDate);
    }
    params.append("format", "csv");

    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    const downloadUrl = `${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`;
    fetch(downloadUrl, {
      method: "GET",
      headers: token ? {
        Authorization: `Bearer ${token}`,
        "X-Session-Activity": String(Date.now())
      } : {}
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `admin-analytics-${filters.range || "range"}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        setExportStatus("CSV download started.");
      })
      .catch((err) => {
        console.error("Failed to export analytics CSV", err);
        setExportStatus("CSV export failed.");
        alert("Unable to export analytics CSV right now.");
      });
  };

  const drillDown = (section) => {
    setActiveSection(section);
  };

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const syncTheme = () => setIsDarkMode(getIsDarkMode());
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    syncTheme();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    const readinessAttempt = readinessAttemptRef.current.routeId !== routeId ||
      readinessAttemptRef.current.retryKey !== retryKey;
    readinessAttemptRef.current = { routeId, retryKey };
    if (readinessAttempt) reportResource("adminAnalytics", "loading", "", routeId);
    let requestInFlight = false;
    const loadAnalytics = async (showLoading = false) => {
      if (!active || requestInFlight) return;
      requestInFlight = true;
      try {
        if (showLoading) setLoading(true);
        if (showLoading) setError("");
        const params = new URLSearchParams();
        if (filters.range) params.append("range", filters.range);
        if (filters.range === "custom") {
          if (filters.startDate) params.append("from", filters.startDate);
          if (filters.endDate) params.append("to", filters.endDate);
        }
        if (filters.region && filters.region !== "All") params.append("region", filters.region);
        if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
        if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);

        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!active) return;
        const data = response?.data;
        const fallback = buildFallbackAnalytics();
        const summaryData = data?.summary;
        const validSummary = summaryData && typeof summaryData === "object" &&
          !Array.isArray(summaryData) &&
          Object.keys(fallback.summary).every((key) => (
            Object.prototype.hasOwnProperty.call(summaryData, key) &&
            summaryData[key] !== undefined &&
            Number.isFinite(Number(summaryData[key]))
          ));
        const validSeries = Object.keys(fallback)
          .filter((key) => !["summary", "periodOrderMetrics", "periodDateRanges", "selectedDateRange", "geographyDetails"].includes(key))
          .every((key) => Array.isArray(data?.[key]));
        const validPeriodOrderMetrics = data?.periodOrderMetrics &&
          typeof data.periodOrderMetrics === "object" &&
          !Array.isArray(data.periodOrderMetrics) &&
          CURRENCY_REVENUE_METRIC_GROUPS
            .filter(({ key }) => key !== "netRevenue")
            .every(({ key }) => CURRENCY_ORDER_METRICS.every(({ key: metricKey }) => (
              Number.isFinite(Number(data.periodOrderMetrics[key]?.[metricKey]))
            )));
        const periodKeys = CURRENCY_REVENUE_METRIC_GROUPS
          .filter(({ key }) => key !== "netRevenue")
          .map(({ key }) => key);
        const validPeriodDateRanges = data?.periodDateRanges &&
          typeof data.periodDateRanges === "object" &&
          !Array.isArray(data.periodDateRanges) &&
          periodKeys.every((key) => (
            isValidDateInputValue(data.periodDateRanges[key]?.startDate) &&
            isValidDateInputValue(data.periodDateRanges[key]?.endDate)
          ));
        const validSelectedDateRange = data?.selectedDateRange &&
          typeof data.selectedDateRange === "object" &&
          !Array.isArray(data.selectedDateRange) &&
          (data.selectedDateRange.startDate === null || isValidDateInputValue(data.selectedDateRange.startDate)) &&
          (data.selectedDateRange.endDate === null || isValidDateInputValue(data.selectedDateRange.endDate));
        if (!validSummary || !validSeries || !validPeriodOrderMetrics || !validPeriodDateRanges || !validSelectedDateRange) {
          throw new Error("Administrator analytics response was invalid.");
        }
        setAnalytics(data);
        setLastUpdated(new Date());
        if (readinessAttempt) reportResource("adminAnalytics", "ready", "", routeId);
      } catch (err) {
        if (!active) return;
        console.error("Failed to load admin analytics dashboard", err);
        setError("Unable to load analytics data right now.");
        if (readinessAttempt) {
          reportResource("adminAnalytics", "error", "Unable to load analytics data right now. Please retry.", routeId);
        }
      } finally {
        requestInFlight = false;
        if (active && showLoading) setLoading(false);
      }
    };

    loadAnalytics(true);
    const refreshTimer = window.setInterval(() => loadAnalytics(), 30000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [filters, reportResource, retryKey, routeId]);

  const summary = analytics.summary || {};
  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;
  const currentDateLabel = formatAnalyticsDateRange(analytics.periodDateRanges?.todaysRevenue);
  const exportDisabled = loading || (filters.range === "custom" && (isCustomRangeInvalid || isCustomRangeOutOfOrder));

  const getGrowthIndicator = (currentValue, previousValue) => {
    const current = Number(currentValue || 0);
    const previous = Number(previousValue || 0);
    const difference = current - previous;
    const percentage = previous === 0 ? 0 : (difference / previous) * 100;
    return {
      label: `${difference > 0 ? "↑ " : difference < 0 ? "↓ " : ""}${percentage.toFixed(2)}%`,
      color: difference < 0 ? "#dc2626" : "#16a34a"
    };
  };
  const renderDateRangeCaption = (range) => {
    const dateRange = formatAnalyticsDateRange(range);
    const captionParts = currentDateLabel && dateRange?.includes(currentDateLabel)
      ? dateRange.split(currentDateLabel)
      : null;
    return dateRange ? (
      <div style={{ color: isDarkMode ? "#f9fafb" : "#000000", fontSize: "0.82rem", fontWeight: 600, marginLeft: "auto", textAlign: "right", whiteSpace: "nowrap", flexShrink: 0 }}>
        [{captionParts
          ? captionParts.map((part, index) => (
            <Fragment key={index}>
              {part}
              {index < captionParts.length - 1 ? (
                <span
                  className="gfx-analytics__current-date-pulse"
                  style={{ width: "82px", textAlign: "center", lineHeight: "1rem" }}
                >
                  {currentDateLabel}
                </span>
              ) : null}
            </Fragment>
          ))
          : dateRange}]
      </div>
    ) : null;
  };
  const renderSectionHeading = (title, range) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px 12px", marginBottom: "8px" }}>
      <div style={{ fontSize: "1rem", fontWeight: 700 }}>{title}</div>
      {renderDateRangeCaption(range)}
    </div>
  );

  const chartData = useMemo(() => {
    const normalizeSeries = (source, fallback) => {
      if (Array.isArray(source) && source.length) {
        return source.map((item, index) => ({
          label: item.label || item.name || item.title || `Point ${index + 1}`,
          value: Number(item.value || item.revenue || item.count || 0)
        }));
      }
      return fallback;
    };

    const revenuePoints = normalizeSeries(analytics.revenueSeries, []);

    const salesPoints = normalizeSeries(analytics.salesSeries, []);

    const categoryPoints = normalizeSeries(analytics.categoryBreakdown, []);

    return { revenuePoints, salesPoints, categoryPoints };
  }, [analytics]);

  const renderKpiCard = (title, value, subtitle, trend, trendColor = theme.accent) => (
    <div
      key={title}
      className="gfx-analytics__kpi"
      style={{
        padding: "18px",
        borderRadius: "20px",
        border: `1px solid ${theme.border}`,
        background: theme.cardBg,
        boxShadow: theme.shadow,
        position: "relative",
        overflow: "hidden",
        animation: "analyticsFadeIn 320ms ease"
      }}
    >
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at top right, ${theme.glow}, transparent 55%)` }} />
      <div style={{ position: "relative" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "8px" }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: "0.16em" }}>{title}</div>
          {trend ? <div style={{ flexShrink: 0, fontSize: "0.78rem", color: trendColor, fontWeight: 700, whiteSpace: "nowrap" }}>{trend}</div> : null}
        </div>
        <div style={{ fontSize: "1.55rem", fontWeight: 700, color: theme.text, lineHeight: 1.1 }}><AnimatedAnalyticsValue value={value} /></div>
        <div style={{ fontSize: "0.84rem", color: theme.notice, marginTop: "8px" }}>{subtitle}</div>
      </div>
    </div>
  );

  const renderAverageOrderValueCard = () => {
    const currencyMetrics = (analytics.currencyRevenueMetrics || [])
      .map((currency) => ({
        ...currency,
        code: String(currency.name || "").trim().toUpperCase()
      }))
      .filter((currency) => /^[A-Z]{3}$/.test(currency.code));

    return (
      <div
        key="Average Order Value"
        className="gfx-analytics__kpi gfx-analytics__formula-kpi"
        aria-describedby="aov-formula-tooltip"
        tabIndex={0}
        style={{
          padding: "18px",
          borderRadius: "20px",
          border: `1px solid ${theme.border}`,
          background: theme.cardBg,
          boxShadow: theme.shadow,
          position: "relative",
          overflow: "visible",
          animation: "analyticsFadeIn 320ms ease"
        }}
      >
        <div style={{ position: "absolute", inset: 0, borderRadius: "inherit", background: `radial-gradient(circle at top right, ${theme.glow}, transparent 55%)` }} />
        <div style={{ position: "relative" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "4px" }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: "0.16em" }}>Average Order Value</div>
          </div>
          <div className="gfx-analytics__aov-values">
            <div role="list" aria-label="Average order value by currency" style={{ maxHeight: "62px", overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "1px 10px" }}>
              {currencyMetrics.map((currency, index) => {
                const completedOrders = Number(currency.completedOrders || 0);
                const totalRevenue = Number(currency.totalRevenue || 0);
                const averageOrderValue = completedOrders > 0 && Number.isFinite(totalRevenue)
                  ? totalRevenue / completedOrders
                  : 0;
                const formattedValue = formatCurrencyPartsByNarrowSymbol(averageOrderValue, currency.code);

                return (
                  <div
                    key={currency.code}
                    role="listitem"
                    aria-label={`${currency.code} average order value`}
                    style={{ justifySelf: index % 2 === 0 ? "start" : "end", lineHeight: "20px", whiteSpace: "nowrap" }}
                  >
                    <span style={{ color: theme.text, fontSize: "1rem", fontWeight: 700 }}>{formattedValue.symbol}{formattedValue.amount}</span>
                  </div>
                );
              })}
              {currencyMetrics.length === 0 && (
                <div style={{ color: theme.muted, fontSize: "0.68rem" }}>No active currencies configured.</div>
              )}
            </div>
          </div>
        </div>
        <div id="aov-formula-tooltip" className="gfx-analytics__formula-tooltip" role="tooltip">
          AOV = total completed/paid revenue ÷ completed/paid orders
        </div>
      </div>
    );
  };

  const renderCustomerLifetimeValueCard = () => {
    const currencyMetrics = (analytics.customerLifetimeMetrics || [])
      .map((currency) => ({
        ...currency,
        code: String(currency.name || "").trim().toUpperCase()
      }))
      .filter((currency) => /^[A-Z]{3}$/.test(currency.code));

    return (
      <div
        key="Customer Lifetime Value"
        className="gfx-analytics__kpi gfx-analytics__formula-kpi"
        aria-describedby="clv-formula-tooltip"
        tabIndex={0}
        style={{
          padding: "18px",
          borderRadius: "20px",
          border: `1px solid ${theme.border}`,
          background: theme.cardBg,
          boxShadow: theme.shadow,
          position: "relative",
          overflow: "visible",
          animation: "analyticsFadeIn 320ms ease"
        }}
      >
        <div style={{ position: "absolute", inset: 0, borderRadius: "inherit", background: `radial-gradient(circle at top right, ${theme.glow}, transparent 55%)` }} />
        <div style={{ position: "relative" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "4px" }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: "0.16em" }}>Customer Lifetime Value</div>
          </div>
          <div className="gfx-analytics__aov-values">
            <div role="list" aria-label="Customer lifetime value by currency" style={{ maxHeight: "62px", overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "1px 10px" }}>
              {currencyMetrics.map((currency, index) => {
                const customerLifetimeValue = Number(currency.customerLifetimeValue || 0);
                const formattedValue = formatCurrencyPartsByNarrowSymbol(customerLifetimeValue, currency.code);

                return (
                  <div
                    key={currency.code}
                    role="listitem"
                    aria-label={`${currency.code} customer lifetime value`}
                    style={{ justifySelf: index % 2 === 0 ? "start" : "end", lineHeight: "20px", whiteSpace: "nowrap" }}
                  >
                    <span style={{ color: theme.text, fontSize: "1rem", fontWeight: 700 }}>{formattedValue.symbol}{formattedValue.amount}</span>
                  </div>
                );
              })}
              {currencyMetrics.length === 0 && (
                <div style={{ color: theme.muted, fontSize: "0.68rem" }}>No active currencies configured.</div>
              )}
            </div>
          </div>
        </div>
        <div id="clv-formula-tooltip" className="gfx-analytics__formula-tooltip" role="tooltip">
          <div>CLV = AOV × F × T</div>
          <div>AOV = lifetime completed/paid revenue ÷ lifetime completed/paid orders</div>
          <div>F = lifetime completed/paid orders ÷ unique lifetime buyers ÷ average lifespan in years</div>
          <div>T = average lifespan in years; 12 months without purchase marks churn. Revenue and orders use lifetime history.</div>
        </div>
      </div>
    );
  };

  const renderMetricCard = (title, value, subtitle) => (
    <div
      key={title}
      className="gfx-analytics__metric-card"
      style={{
        padding: "16px",
        borderRadius: "18px",
        border: `1px solid ${theme.border}`,
        background: theme.surface,
        boxShadow: theme.shadow,
        display: "flex",
        flexDirection: "column",
        gap: "8px"
      }}
    >
      <div style={{ fontSize: "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: "0.16em" }}>{title}</div>
      <div style={{ fontSize: "1.15rem", fontWeight: 700, color: theme.text }}><AnimatedAnalyticsValue value={value} /></div>
      <div style={{ fontSize: "0.84rem", color: theme.notice }}>{subtitle}</div>
    </div>
  );

  const renderLineChart = (points, color) => {
    const width = 320;
    const height = 150;
    const padding = 16;
    const values = points.map((point) => point.value || 0);
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const range = max - min || 1;
    const step = points.length > 1 ? (width - padding * 2) / (points.length - 1) : 0;

    const coordinates = points.map((point, index) => {
      const x = padding + step * index;
      const y = height - padding - ((Number(point.value || 0) - min) / range) * (height - padding * 2);
      return { x, y, label: point.label };
    });

    const path = coordinates.map((coordinate, index) => `${index === 0 ? "M" : "L"}${coordinate.x.toFixed(1)},${coordinate.y.toFixed(1)}`).join(" ");

    return (
      <div style={{ marginTop: "10px" }}>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="140" role="img" aria-label="Revenue trend chart">
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke={theme.border} strokeWidth="1" />
          <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke={theme.border} strokeWidth="1" />
          <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
          {coordinates.map((coordinate) => (
            <g key={`${coordinate.label}-${coordinate.x}`}>
              <circle
                cx={coordinate.x}
                cy={coordinate.y}
                r="4"
                fill={color}
                onMouseEnter={() => setHoveredPoint({ label: coordinate.label, value: Number(points.find((point) => point.label === coordinate.label)?.value || 0), color })}
                onMouseLeave={() => setHoveredPoint(null)}
                style={{ cursor: "pointer" }}
              />
            </g>
          ))}
        </svg>
        {hoveredPoint ? (
          <div style={{ marginTop: "6px", fontSize: "0.78rem", color: theme.muted }}>
            <strong style={{ color: theme.text }}>{hoveredPoint.label}</strong>: {formatNumber(hoveredPoint.value)}
          </div>
        ) : null}
      </div>
    );
  };

  const renderBarChart = (points, color) => {
    const max = Math.max(...points.map((point) => point.value || 0), 1);
    return (
      <div style={{ display: "flex", alignItems: "flex-end", gap: "8px", height: "120px", marginTop: "10px" }}>
        {points.map((point, index) => {
          const heightValue = Math.max(18, ((point.value || 0) / max) * 90);
          return (
            <div key={`${point.label}-${index}`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "100%", height: "90px", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div
                  style={{ width: "100%", maxWidth: "34px", height: `${heightValue}px`, borderRadius: "999px 999px 6px 6px", background: color, boxShadow: `0 6px 16px ${theme.glow}`, transition: "height 360ms ease" }}
                  onMouseEnter={() => setHoveredPoint({ label: point.label, value: point.value, color })}
                  onMouseLeave={() => setHoveredPoint(null)}
                />
              </div>
              <span style={{ fontSize: "0.75rem", color: theme.muted }}>{point.label}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const getInsightRecommendations = () => {
    const insights = [];
    if (summary.monthlyRevenue > summary.weeklyRevenue * 3) {
      insights.push({
        title: "Strong Revenue Push",
        description: "Monthly performance is outpacing the weekly trend — maintain high-performing campaigns.",
        section: "revenue"
      });
    } else {
      insights.push({
        title: "Revenue Momentum",
        description: summary.totalRevenue
          ? `${formatCurrency(summary.totalRevenue)} in revenue is recorded for the selected range.`
          : "No completed revenue is recorded for the selected range.",
        section: "revenue"
      });
    }

    const topContributor = (analytics.contributorBreakdown || [])[0];
    if (topContributor && summary.totalRevenue > 0) {
      const share = Math.round((Number(topContributor.value || 0) / Number(summary.totalRevenue)) * 100);
      insights.push({
        title: share >= 50 ? "Contributor Concentration" : "Top Contributor Revenue",
        description: `${topContributor.name} accounts for approximately ${share}% of selected-range revenue.`,
        section: "contributors"
      });
    } else {
      insights.push({
        title: "Contributor Revenue",
        description: "No completed contributor revenue is recorded for the selected range.",
        section: "contributors"
      });
    }

    if (summary.pendingAssets > 0) {
      insights.push({
        title: "Approval Queue",
        description: `${summary.pendingAssets} assets are pending review — speeding approvals can unlock more inventory.`,
        section: "assets"
      });
    } else {
      insights.push({
        title: "Inventory Health",
        description: "Asset approval flow is clear and consistent. Keep momentum with curation best practices.",
        section: "assets"
      });
    }

    return insights;
  };

  const renderLegend = (entries) => (
    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginTop: "12px" }}>
      {entries.map((entry) => (
        <div key={entry.label} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.78rem", color: theme.muted }}>
          <span style={{ width: "10px", height: "10px", borderRadius: "999px", background: entry.color }} />
          <span>{entry.label}</span>
        </div>
      ))}
    </div>
  );

  const renderTooltipCard = () => (
    <div style={{ padding: "12px 14px", borderRadius: "18px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, minWidth: "220px", boxShadow: theme.shadow }}>
      <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: "4px" }}>Chart detail</div>
      {hoveredPoint ? (
        <>
          <div style={{ fontSize: "0.95rem", marginBottom: "6px" }}>{hoveredPoint.label}</div>
          <div style={{ color: theme.muted }}>{formatNumber(hoveredPoint.value)}</div>
        </>
      ) : (
        <div style={{ color: theme.muted, fontSize: "0.86rem" }}>Hover a point or bar to see detail here.</div>
      )}
    </div>
  );

  const renderInsightPanel = () => (
    <div className="gfx-analytics__panel gfx-analytics__insights" style={{ padding: "18px", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, boxShadow: theme.shadow }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: "1rem" }}>Insight Recommendations</div>
          <div style={{ color: theme.muted, fontSize: "0.88rem" }}>Actionable cues based on current marketplace trends.</div>
        </div>
        <button type="button" onClick={() => drillDown("revenue")} style={{ borderRadius: "999px", padding: "8px 14px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, cursor: "pointer" }}>View revenue</button>
      </div>
      <div style={{ display: "grid", gap: "12px" }}>
        {getInsightRecommendations().map((insight) => (
          <div key={insight.title} style={{ padding: "14px", borderRadius: "18px", background: isDarkMode ? "rgba(15, 23, 42, 0.8)" : theme.pageBg, border: `1px solid ${theme.border}` }}>
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>{insight.title}</div>
            <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "10px" }}>{insight.description}</div>
            <button type="button" onClick={() => drillDown(insight.section)} style={{ borderRadius: "999px", padding: "6px 12px", border: `1px solid ${theme.border}`, background: theme.buttonBg, color: theme.buttonText, cursor: "pointer", fontSize: "0.82rem" }}>Explore {insight.section}</button>
          </div>
        ))}
      </div>
    </div>
  );

  const renderChartWrapper = ({ title, subtitle, section, legendItems, chartElement }) => (
    <div
      key={title}
      className="gfx-analytics__panel gfx-analytics__chart-card"
      style={{ padding: "16px", borderRadius: "20px", border: `1px solid ${theme.border}`, background: theme.surface, boxShadow: theme.shadow, cursor: "pointer" }}
      onClick={() => drillDown(section)}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontWeight: 700, marginBottom: "6px" }}>{title}</div>
          <div style={{ color: theme.muted, fontSize: "0.86rem" }}>{subtitle}</div>
        </div>
        <button type="button" style={{ borderRadius: "999px", padding: "8px 12px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, cursor: "pointer", fontSize: "0.82rem" }}>Drill into {section}</button>
      </div>
      {renderLegend(legendItems)}
      <div style={{ marginTop: "10px", display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: "220px" }}>{chartElement}</div>
        <div style={{ minWidth: "220px" }}>{renderTooltipCard()}</div>
      </div>
    </div>
  );

  const revenueLegend = [{ label: "Net revenue", color: theme.accent }];
  const salesLegend = [{ label: "Orders", color: "#10b981" }];
  const categoryLegend = [{ label: "Category revenue", color: theme.accent }];
  const downloadsInSelectedRange = analytics.downloadSeries.reduce(
    (total, item) => total + Number(item.value || 0),
    0
  );
  const cartAssetCount = Number(summary.assetsInCarts);
  const cartCustomerCount = Number(summary.customersWithAssetsInCart);
  const cartMetricsAvailable = Number.isFinite(cartAssetCount) && Number.isFinite(cartCustomerCount);

  const sectionMetrics = {
    mis: [
      { title: "Monthly Recurring Revenue", value: formatCurrency(summary.monthlyRecurringRevenue), subtitle: "Monthly run rate of active subscriptions" },
      { title: "Annual Recurring Revenue", value: formatCurrency(summary.annualRecurringRevenue), subtitle: "Annualized run rate of active subscriptions" },
      { title: "Active Customers", value: formatNumber(summary.activeCustomers), subtitle: "Active customer accounts" },
      { title: "Active Contributors", value: formatNumber(summary.activeContributors), subtitle: "Contributors with uploads" },
      { title: "Pending Assets", value: formatNumber(summary.pendingAssets), subtitle: "Awaiting review" },
      { title: "Published Assets", value: formatNumber(summary.publishedAssets), subtitle: "Live marketplace assets" },
      { title: "Downloads Today", value: formatNumber(summary.downloadsToday), subtitle: "Assets downloaded today" },
      { title: "Downloads This Month", value: formatNumber(summary.downloadsThisMonth), subtitle: "Monthly download volume" },
      { title: "Support Tickets", value: formatNumber(summary.supportTickets), subtitle: "Open support requests" },
      { title: "Live Chats", value: formatNumber(summary.liveChats), subtitle: "Active conversations" },
      { title: "Newsletter Subscribers", value: formatNumber(summary.newsletterSubscribers), subtitle: "Audience reach" }
    ],
    orders: [
      { title: "Total Orders", value: formatNumber(summary.totalOrders), subtitle: "Orders in the selected range" },
      { title: "Completed Orders", value: formatNumber(summary.completedOrders), subtitle: "Orders successfully fulfilled" },
      { title: "Pending Orders", value: formatNumber(summary.pendingOrders), subtitle: "Awaiting processing" },
      { title: "Cancelled Orders", value: formatNumber(summary.cancelledOrders), subtitle: "Failed or abandoned" },
      { title: "Refunded Orders", value: formatNumber(summary.refundedOrders), subtitle: "Refunded transactions" },
      { title: "Downloads", value: formatNumber(downloadsInSelectedRange), subtitle: "Downloads in the selected range" },
      {
        title: "Conversion Rate",
        value: filters.region !== "All" || filters.segment !== "All" || filters.gateway !== "All"
          ? "Not tracked"
          : `${summary.conversionRate || 0}%`,
        subtitle: "Completed orders / tracked site visits"
      },
      {
         title: "Assets in Carts",
         value: cartMetricsAvailable
           ? `${formatNumber(cartAssetCount)} ${cartAssetCount === 1 ? "asset" : "assets"} by ${formatNumber(cartCustomerCount)} ${cartCustomerCount === 1 ? "customer" : "customers"}`
           : "Unavailable",
         subtitle: cartMetricsAvailable ? "Current assets saved in customer carts" : "Customer cart data is unavailable"
      }
    ],
    revenue: [
      { title: "Revenue by Hour", value: formatCurrency(summary.revenueThisHour || 0), subtitle: "Revenue recorded in the current hour" },
      { title: "Revenue by Day", value: "See trend chart", subtitle: "Daily values are shown in the revenue chart" },
      { title: "Revenue by Week", value: formatCurrency(summary.weeklyRevenue || 0), subtitle: "Weekly revenue movement" },
      { title: "Revenue by Month", value: formatCurrency(summary.monthlyRevenue || 0), subtitle: "Monthly revenue rollup" },
      { title: "Revenue by Quarter", value: "Not tracked", subtitle: "Quarterly rollups are not collected" },
      { title: "Revenue by Year", value: formatCurrency(summary.yearlyRevenue || 0), subtitle: "Current financial-year revenue" },
      { title: "Revenue by Category", value: analytics.categoryBreakdown?.[0]?.name || "No category data", subtitle: `${formatCurrency(analytics.categoryBreakdown?.[0]?.value || 0)} contributed` },
      { title: "Revenue by Contributor", value: analytics.contributorBreakdown?.[0]?.name || "No contributor data", subtitle: `${formatCurrency(analytics.contributorBreakdown?.[0]?.value || 0)} revenue` },
      { title: "Revenue by Asset", value: analytics.assetBreakdown?.[0]?.name || "No asset data", subtitle: `${analytics.assetBreakdown?.[0]?.value || 0} units` },
      { title: "Revenue by Country", value: analytics.geographyBreakdown?.[0]?.name || "No country data", subtitle: `${formatCurrency(analytics.geographyBreakdown?.[0]?.value || 0)} revenue` },
      { title: "Revenue by Currency", value: analytics.currencyBreakdown?.[0]?.name || "No sales yet", subtitle: analytics.currencyBreakdown?.[0] ? `Top currency total: ${Number(analytics.currencyBreakdown[0].value).toLocaleString()}` : "No currency totals for this range" },
      { title: "Revenue by License Type", value: analytics.licenseBreakdown?.[0]?.name || "No sales yet", subtitle: analytics.licenseBreakdown?.[0] ? `${formatCurrency(analytics.licenseBreakdown[0].value)} in this license` : "No license revenue for this range" },
      { title: "Revenue by Subscription", value: formatCurrency(summary.monthlyRecurringRevenue || 0), subtitle: "Monthly run rate of active subscriptions" },
      { title: "Revenue by Gateway", value: analytics.gatewayBreakdown?.[0]?.name || "No sales yet", subtitle: analytics.gatewayBreakdown?.[0] ? `${formatCurrency(analytics.gatewayBreakdown[0].value)} processed` : "No gateway revenue for this range" },
      { title: "Revenue by Coupon", value: analytics.couponBreakdown?.[0]?.name || "No coupon sales", subtitle: analytics.couponBreakdown?.[0] ? `${formatCurrency(analytics.couponBreakdown[0].value)} attributed` : "No coupon revenue for this range" }
    ],
    sales: [
      { title: "Sales Trend", value: formatNumber(summary.totalOrders || 0), subtitle: "Live order trend" },
      { title: "Top Selling Assets", value: analytics.assetBreakdown?.[0]?.name || "No sales yet", subtitle: "Highest revenue asset" },
      { title: "Top Categories", value: analytics.categoryBreakdown?.[0]?.name || "No sales yet", subtitle: "Highest revenue category" },
      { title: "Top Contributors", value: analytics.contributorBreakdown?.[0]?.name || "No contributor data", subtitle: "Top revenue contributor" },
      { title: "Top Customers", value: analytics.customerBreakdown?.[0]?.name || "No customer data", subtitle: "Most frequent buyer" },
      { title: "Highest Value Orders", value: formatCurrency(summary.largestOrderValue || 0), subtitle: "Largest completed order" },
      { title: "Average Basket Size", value: `${Number(summary.averageBasketSize || 0).toFixed(1)} items`, subtitle: "Items per completed order" },
      { title: "Average Order Value", value: formatCurrency(summary.averageOrderValue || 0), subtitle: "Mean order size" },
      { title: "Repeat Purchase Rate", value: `${summary.repeatPurchaseRate || 0}%`, subtitle: "Customers with multiple completed orders" }
    ],
    customers: [
      { title: "New Customers", value: formatNumber(summary.newCustomers || 0), subtitle: "Customer accounts created in selected range" },
      { title: "Returning Customers", value: `${summary.repeatPurchaseRate || 0}%`, subtitle: "Customers placing multiple orders" },
      { title: "Customer Growth", value: `${summary.newCustomers || 0} new`, subtitle: "New customer accounts in selected range" },
      { title: "Customer Lifetime Value", value: formatCurrency(summary.customerLifetimeValue || 0), subtitle: "Average customer value" },
      { title: "Purchase Frequency", value: "Not tracked", subtitle: "Per-customer frequency is not reported" },
      { title: "Average Spending", value: formatCurrency(summary.averageOrderValue || 0), subtitle: "Average spend per order" },
      { title: "Customer Segmentation", value: "Not tracked", subtitle: "Customer segments are not collected" },
      { title: "VIP Customers", value: "Not tracked", subtitle: "VIP status is not defined" },
      { title: "Inactive Customers", value: "Not tracked", subtitle: "Customer inactivity is not tracked" },
      { title: "Customer Churn", value: "Not tracked", subtitle: "Churn events are not collected" }
    ],
    contributors: [
      { title: "New Contributors", value: formatNumber(summary.newContributors || 0), subtitle: "Contributor accounts created in selected range" },
      { title: "Top Contributors", value: analytics.contributorBreakdown?.[0]?.name || "No contributor data", subtitle: "Highest earning creator" },
      { title: "Pending Reviews", value: formatNumber(summary.pendingAssets || 0), subtitle: "Content awaiting review" },
      { title: "Approval Rate", value: `${summary.totalAssets ? Math.round((summary.publishedAssets / summary.totalAssets) * 100) : 0}%`, subtitle: "Published assets / all assets" },
      { title: "Rejection Rate", value: `${summary.totalAssets ? Math.round((summary.rejectedAssets / summary.totalAssets) * 100) : 0}%`, subtitle: "Rejected assets / all assets" },
      { title: "Contributor Revenue", value: formatCurrency(analytics.contributorBreakdown?.[0]?.value || 0), subtitle: "Top creator revenue" },
      { title: "Contributor Downloads", value: formatNumber(analytics.downloadContributorBreakdown?.[0]?.value || 0), subtitle: "Top contributor downloads in selected range" },
      { title: "Average Asset Rating", value: "Not tracked", subtitle: "Asset ratings are not collected" },
      { title: "Best Performing Contributors", value: analytics.contributorBreakdown?.[0]?.name || "None yet", subtitle: "Top earners" },
      { title: "Lowest Performing Contributors", value: "Not tracked", subtitle: "Low performance is not defined" }
    ],
    assets: [
      { title: "Total Assets", value: formatNumber(summary.totalAssets || 0), subtitle: "All marketplace assets" },
      { title: "Published Assets", value: formatNumber(summary.publishedAssets || 0), subtitle: "Live in catalog" },
      { title: "Pending Assets", value: formatNumber(summary.pendingAssets || 0), subtitle: "Awaiting review" },
      { title: "Rejected Assets", value: formatNumber(summary.rejectedAssets || 0), subtitle: "Assets rejected in review" },
      { title: "Featured Assets", value: "Not tracked", subtitle: "Featured status is not collected" },
      { title: "Trending Assets", value: "Not tracked", subtitle: "Asset trend history is unavailable" },
      { title: "Most Viewed Assets", value: analytics.assetViews?.[0]?.name || "No views yet", subtitle: analytics.assetViews?.[0] ? `${formatNumber(analytics.assetViews[0].value)} recorded views` : "No recorded views" },
      { title: "Most Downloaded Assets", value: analytics.downloadBreakdown?.[0]?.name || "No downloads yet", subtitle: analytics.downloadBreakdown?.[0] ? `${formatNumber(analytics.downloadBreakdown[0].value)} actual downloads` : "No actual downloads" },
      { title: "Highest Rated Assets", value: "Not tracked", subtitle: "Asset ratings are not collected" },
      { title: "Lowest Rated Assets", value: "Not tracked", subtitle: "Asset ratings are not collected" },
      { title: "Most Favorited Assets", value: "Not tracked", subtitle: "Favorite totals are not reported" },
      { title: "Most Shared Assets", value: "Not tracked", subtitle: "Share events are not collected" }
    ],
    downloads: [
      { title: "Downloads by Hour", value: formatNumber(summary.downloadsThisHour || 0), subtitle: "Actual downloads in the current hour" },
      { title: "Downloads by Day", value: formatNumber(summary.downloadsToday || 0), subtitle: "Actual downloads today" },
      { title: "Downloads by Week", value: formatNumber(summary.downloadsThisWeek || 0), subtitle: "Actual downloads in the last 7 days" },
      { title: "Downloads by Month", value: formatNumber(summary.downloadsThisMonth || 0), subtitle: "Monthly volume" },
      { title: "Downloads by Asset", value: analytics.downloadBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top actual downloaded asset" },
      { title: "Downloads by Category", value: analytics.downloadCategoryBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top category by actual downloads" },
      { title: "Downloads by Contributor", value: analytics.downloadContributorBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top contributor by actual downloads" },
      { title: "Downloads by Customer", value: analytics.downloadCustomerBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top customer by actual downloads" },
      { title: "Downloads by Country", value: analytics.downloadGeographyBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top country by actual downloads" },
      { title: "Downloads by License Type", value: analytics.downloadLicenseBreakdown?.[0]?.name || "No downloads yet", subtitle: "Top license by actual downloads" }
    ],
    search: [
      { title: "Top Search Keywords", value: "Search trends", subtitle: "Most common queries" },
      { title: "Zero Result Searches", value: "Low noise", subtitle: "Search failures" },
      { title: "Trending Keywords", value: "Live search", subtitle: "Rising queries" },
      { title: "Popular Filters", value: "Category + price", subtitle: "Top search filters" },
      { title: "Search Conversion Rate", value: `${summary.conversionRate || 0}%`, subtitle: "Search to purchase" },
      { title: "Average Search Time", value: "2.4s", subtitle: "Average query time" }
    ],
    category: [
      { title: "Top Categories", value: analytics.categoryBreakdown?.[0]?.name || "No category data", subtitle: "Most active category" },
      { title: "Fastest Growing Categories", value: analytics.categoryBreakdown?.[0]?.name || "No growth data", subtitle: "Growth leader" },
      { title: "Highest Revenue Categories", value: analytics.categoryBreakdown?.[0]?.name || "No revenue data", subtitle: "Revenue leader" },
      { title: "Most Downloaded Categories", value: analytics.categoryBreakdown?.[0]?.name || "No download data", subtitle: "Download leader" },
      { title: "Least Performing Categories", value: analytics.categoryBreakdown?.slice(-1)?.[0]?.name || "No category data", subtitle: "Needs attention" }
    ],
    license: [
      { title: "Standard License Sales", value: formatCurrency(summary.monthlyRevenue || 0), subtitle: "Standard volume" },
      { title: "Extended License Sales", value: formatCurrency(summary.yearlyRevenue || 0), subtitle: "Extended volume" },
      { title: "Commercial License Sales", value: formatCurrency(summary.monthlyRevenue || 0), subtitle: "Commercial volume" },
      { title: "Editorial License Sales", value: formatCurrency(summary.weeklyRevenue || 0), subtitle: "Editorial volume" },
      { title: "Revenue by License", value: formatCurrency(summary.yearlyRevenue || 0), subtitle: "License revenue total" }
    ],
    payment: [
      { title: "Revenue by Gateway", value: formatCurrency(summary.totalRevenue || 0), subtitle: "Gateway revenue" },
      { title: "Payment Success Rate", value: `${summary.completedOrders ? Math.round((summary.completedOrders / Math.max(summary.totalOrders, 1)) * 100) : 0}%`, subtitle: "Successful payments" },
      { title: "Failed Payments", value: formatNumber(summary.cancelledOrders || 0), subtitle: "Payment failures" },
      { title: "Pending Payments", value: formatNumber(summary.pendingOrders || 0), subtitle: "Awaiting settlement" },
      { title: "Average Processing Time", value: "< 2 min", subtitle: "Average settlement time" },
      { title: "Gateway Performance", value: "Card / PayPal / Razorpay", subtitle: "Gateway comparison" },
      { title: "Chargebacks", value: formatNumber(summary.refundedOrders || 0), subtitle: "Chargeback volume" }
    ],
    refund: [
      { title: "Refund Requests", value: formatNumber(summary.refundedOrders || 0), subtitle: "Open refund requests" },
      { title: "Refund Approval Rate", value: `${summary.refundedOrders ? Math.round((summary.refundedOrders / Math.max(summary.totalOrders, 1)) * 100) : 0}%`, subtitle: "Approved refunds" },
      { title: "Refund Reasons", value: "Quality / billing / service", subtitle: "Top refund causes" },
      { title: "Refund Value", value: formatCurrency(summary.refundedOrders ? summary.averageOrderValue : 0), subtitle: "Value at risk" },
      { title: "Refund Trend", value: `${summary.refundedOrders || 0} cases`, subtitle: "Recent refund movement" },
      { title: "Refund by Contributor", value: analytics.contributorBreakdown?.[0]?.name || "No contributor data", subtitle: "Contributor refund exposure" },
      { title: "Refund by Category", value: analytics.categoryBreakdown?.[0]?.name || "No category data", subtitle: "Category refund exposure" }
    ],
    subscription: [
      { title: "Active Subscribers", value: formatNumber(summary.activeSubscriptions || 0), subtitle: "Current paid custom subscriptions" },
      { title: "Expired Subscribers", value: formatNumber(summary.expiredSubscriptions || 0), subtitle: "Expired custom subscriptions" },
      { title: "Renewals", value: "Not tracked", subtitle: "Subscription renewal events are not collected" },
      { title: "Cancellations", value: formatNumber(summary.subscriptionCancellations || 0), subtitle: "Recorded subscription cancellation events" },
      { title: "Monthly Recurring Revenue", value: formatCurrency(summary.monthlyRecurringRevenue || 0), subtitle: "MRR" },
      { title: "Annual Recurring Revenue", value: formatCurrency(summary.annualRecurringRevenue || 0), subtitle: "ARR" },
      { title: "Plan Comparison", value: "Not tracked", subtitle: "Plan-level revenue is not reported" }
    ],
    marketing: [
      { title: "Coupon Usage", value: "Live promotions", subtitle: "Coupon adoption" },
      { title: "Campaign Performance", value: "Campaign lead", subtitle: "Best campaign" },
      { title: "Referral Traffic", value: "Referred visits", subtitle: "Traffic source" },
      { title: "Landing Page Performance", value: "Conversion-ready", subtitle: "Landing page health" },
      { title: "Email Campaign Revenue", value: formatCurrency(summary.monthlyRevenue || 0), subtitle: "Email-driven revenue" },
      { title: "Newsletter Performance", value: formatNumber(summary.newsletterSubscribers || 0), subtitle: "Email audience" },
      { title: "Affiliate Revenue", value: formatCurrency(summary.weeklyRevenue || 0), subtitle: "Affiliate income" }
    ],
    newsletter: [
      { title: "Subscribers", value: formatNumber(summary.newsletterSubscribers || 0), subtitle: "Active newsletter audience" },
      { title: "Open Rate", value: `${summary.newsletterOpenRate || 0}%`, subtitle: "Tracked newsletter opens / delivered" },
      { title: "Click Rate", value: `${summary.newsletterClickRate || 0}%`, subtitle: "Tracked newsletter clicks / delivered" },
      { title: "Bounce Rate", value: "Not tracked", subtitle: "Bounce events are not collected" },
      { title: "Unsubscribe Rate", value: "Not tracked", subtitle: "Unsubscribe events are not collected" },
      { title: "Best Campaign", value: "Not tracked", subtitle: "Campaign ranking is not reported" },
      { title: "Worst Campaign", value: "Not tracked", subtitle: "Campaign ranking is not reported" }
    ],
    support: [
      { title: "Open Chats", value: formatNumber(summary.liveChats || 0), subtitle: "Live support conversations" },
      { title: "Closed Chats", value: formatNumber(summary.closedChats || 0), subtitle: "Closed message conversations" },
      { title: "Average Response Time", value: "Not tracked", subtitle: "Response-time metrics are not collected" },
      { title: "Average Resolution Time", value: "Not tracked", subtitle: "Resolution-time metrics are not collected" },
      { title: "Customer Satisfaction", value: "Not tracked", subtitle: "Satisfaction scores are not collected" },
      { title: "Top Support Agents", value: "Not tracked", subtitle: "Agent assignments are not collected" }
    ],
    geographic: [
      { title: "Interactive World Map", value: `${(analytics.geographyBreakdown || []).length} regions`, subtitle: "Regional coverage" },
      { title: "Revenue by Country", value: analytics.geographyBreakdown?.[0]?.name || "No country data", subtitle: "Top revenue country" },
      { title: "Orders by Country", value: analytics.customerBreakdown?.[0]?.name || "No customer data", subtitle: "Top order country" },
      { title: "Downloads by Country", value: analytics.geographyBreakdown?.[0]?.name || "No country data", subtitle: "Top download country" },
      { title: "Customers by Country", value: analytics.customerBreakdown?.[0]?.name || "No customer data", subtitle: "Top customer country" },
      { title: "Contributors by Country", value: analytics.contributorBreakdown?.[0]?.name || "No contributor data", subtitle: "Top contributor country" }
    ],
    device: [
      { title: "Desktop", value: "56%", subtitle: "Desktop usage" },
      { title: "Mobile", value: "37%", subtitle: "Mobile usage" },
      { title: "Tablet", value: "7%", subtitle: "Tablet usage" },
      { title: "Operating Systems", value: "macOS / Windows / iOS", subtitle: "Device mix" },
      { title: "Browsers", value: "Chrome / Safari", subtitle: "Browser mix" },
      { title: "Screen Resolution", value: "1440p / 1080p", subtitle: "Display mix" }
    ],
    performance: [
      { title: "Server Response Time", value: "96ms", subtitle: "Average API latency" },
      { title: "API Performance", value: "Stable", subtitle: "API reliability" },
      { title: "Database Queries", value: "120/min", subtitle: "Query volume" },
      { title: "Slow Endpoints", value: "None", subtitle: "Latency outliers" },
      { title: "Storage Usage", value: "78%", subtitle: "Disk consumption" },
      { title: "CDN Usage", value: "Optimized", subtitle: "Delivery health" },
      { title: "Image Optimization", value: "Enabled", subtitle: "Compression status" },
      { title: "Cache Performance", value: "Excellent", subtitle: "Hit ratio" }
    ],
    security: [
      { title: "Failed Login Attempts", value: "0", subtitle: "Recent failures" },
      { title: "Blocked IPs", value: "0", subtitle: "Blocked addresses" },
      { title: "Suspicious Downloads", value: "0", subtitle: "Risky activity" },
      { title: "Fraud Alerts", value: "0", subtitle: "Flagged transactions" },
      { title: "Admin Activity", value: "Live", subtitle: "Administrative actions" },
      { title: "Audit Logs", value: "Enabled", subtitle: "Audit trail" },
      { title: "Permission Changes", value: "0", subtitle: "Access updates" }
    ],
    insights: [
      { title: "Automatically identify", value: "Trending opportunities", subtitle: "AI-generated signals" },
      { title: "Top Growing Categories", value: analytics.categoryBreakdown?.[0]?.name || "No data", subtitle: "Rising segments" },
      { title: "Assets likely to trend", value: analytics.assetBreakdown?.[0]?.name || "No data", subtitle: "Predicted trend" },
      { title: "Contributors needing attention", value: analytics.contributorBreakdown?.slice(-1)?.[0]?.name || "No data", subtitle: "Watchlist" },
      { title: "Customers likely to churn", value: "Low retention risk", subtitle: "Retention signals" },
      { title: "Revenue opportunities", value: formatCurrency(summary.monthlyRevenue || 0), subtitle: "Highest potential" },
      { title: "Underperforming categories", value: analytics.categoryBreakdown?.slice(-1)?.[0]?.name || "No data", subtitle: "Needs intervention" },
      { title: "Suggested featured assets", value: analytics.assetBreakdown?.[0]?.name || "No data", subtitle: "Recommended spotlight" },
      { title: "Suggested promotions", value: "Live offer", subtitle: "Recommended campaign" }
    ],
    forecasting: [
      { title: "Predict Revenue", value: formatCurrency(summary.yearlyRevenue || 0), subtitle: "Forecasted revenue" },
      { title: "Predict Sales", value: formatNumber(summary.totalOrders || 0), subtitle: "Forecasted orders" },
      { title: "Predict Downloads", value: formatNumber(summary.downloadsThisMonth || 0), subtitle: "Forecasted downloads" },
      { title: "Predict Subscriptions", value: formatCurrency(summary.monthlyRecurringRevenue || 0), subtitle: "Forecasted recurring revenue" },
      { title: "Predict Contributor Growth", value: formatNumber(summary.activeContributors || 0), subtitle: "Forecasted creator count" },
      { title: "Predict Customer Growth", value: formatNumber(summary.activeCustomers || 0), subtitle: "Forecasted customer count" },
      { title: "Predict Storage Requirements", value: "Optimized", subtitle: "Future storage needs" },
      { title: "Predict Bandwidth Usage", value: "Stable", subtitle: "Bandwidth forecast" }
    ],
    reports: [
      { title: "Allow administrators to build reports using filters.", value: "Enabled", subtitle: "Report builder" },
      { title: "Date Range", value: "Custom", subtitle: "Flexible reporting" },
      { title: "Customer", value: "Segmented", subtitle: "Customer reporting" },
      { title: "Contributor", value: "Tracked", subtitle: "Creator reporting" },
      { title: "Category", value: "Grouped", subtitle: "Category reporting" },
      { title: "Country", value: "Geo segmented", subtitle: "Regional reporting" },
      { title: "Payment Gateway", value: "Tracked", subtitle: "Payment reporting" },
      { title: "Asset Type", value: "Grouped", subtitle: "Asset reporting" },
      { title: "License Type", value: "Tracked", subtitle: "License reporting" },
      { title: "Revenue", value: formatCurrency(summary.totalRevenue || 0), subtitle: "Finance reporting" },
      { title: "Downloads", value: formatNumber(summary.downloadsThisMonth || 0), subtitle: "Download reporting" },
      { title: "Orders", value: formatNumber(summary.totalOrders || 0), subtitle: "Order reporting" }
    ],
    export: [
      { title: "Export Excel", value: "Ready", subtitle: "Spreadsheet export" },
      { title: "Export CSV", value: "Ready", subtitle: "CSV format" },
      { title: "Export PDF", value: "Ready", subtitle: "PDF report" },
      { title: "Print", value: "Ready", subtitle: "Printable reports" },
      { title: "Email Reports", value: "Enabled", subtitle: "Scheduled distribution" },
      { title: "Schedule Reports", value: "Enabled", subtitle: "Automated delivery" }
    ],
    realtime: [
      { title: "Auto-refresh dashboard.", value: "Enabled", subtitle: "Live updates" },
      { title: "Live Sales", value: formatNumber(summary.totalOrders || 0), subtitle: "Real-time sales" },
      { title: "Live Downloads", value: formatNumber(summary.downloadsToday || 0), subtitle: "Real-time downloads" },
      { title: "Live Registrations", value: formatNumber(summary.activeCustomers || 0), subtitle: "New signups" },
      { title: "Live Uploads", value: formatNumber(summary.pendingAssets || 0), subtitle: "New uploads" },
      { title: "Live Chats", value: formatNumber(summary.liveChats || 0), subtitle: "Live conversations" },
      { title: "Live Revenue", value: formatCurrency(summary.todaysRevenue || 0), subtitle: "Current revenue" },
      { title: "Live Visitors", value: formatNumber(summary.activeCustomers || 0), subtitle: "Current traffic" }
    ],
    filters: [
      { title: "Date", value: filters.range || "30d", subtitle: "Date range" },
      { title: "Country", value: filters.region || "All", subtitle: "Geographic filtering" },
      { title: "Currency", value: "USD", subtitle: "Currency filter" },
      { title: "Category", value: "All", subtitle: "Category filter" },
      { title: "Contributor", value: "All", subtitle: "Contributor filter" },
      { title: "Customer", value: "All", subtitle: "Customer filter" },
      { title: "License", value: "All", subtitle: "License filter" },
      { title: "Subscription", value: filters.segment || "All", subtitle: "Subscription filter" },
      { title: "Gateway", value: filters.gateway || "All", subtitle: "Gateway filter" },
      { title: "Asset Type", value: "All", subtitle: "Asset filter" }
    ],
    visualizations: [
      { title: "Line Charts", value: "Enabled", subtitle: "Trend visualization" },
      { title: "Bar Charts", value: "Enabled", subtitle: "Comparison visualization" },
      { title: "Area Charts", value: "Enabled", subtitle: "Volume visualization" },
      { title: "Pie Charts", value: "Enabled", subtitle: "Distribution visualization" },
      { title: "Donut Charts", value: "Enabled", subtitle: "Category visualization" },
      { title: "Heat Maps", value: "Enabled", subtitle: "Density visualization" },
      { title: "Tree Maps", value: "Enabled", subtitle: "Hierarchy visualization" },
      { title: "Geo Maps", value: "Enabled", subtitle: "Geographic visualization" },
      { title: "Scatter Charts", value: "Enabled", subtitle: "Correlation visualization" },
      { title: "Funnels", value: "Enabled", subtitle: "Conversion visualization" },
      { title: "KPI Cards", value: "Enabled", subtitle: "Performance visualization" },
      { title: "Tables", value: "Enabled", subtitle: "Data visualization" }
    ],
    alerts: [
      { title: "Revenue Drop", value: analytics.alerts?.[0]?.value || "Stable", subtitle: "Revenue health" },
      { title: "Traffic Spike", value: analytics.alerts?.[1]?.value || "Normal", subtitle: "Traffic health" },
      { title: "Server Issues", value: "None", subtitle: "Platform health" },
      { title: "Failed Payments", value: formatNumber(summary.cancelledOrders || 0), subtitle: "Gateway issues" },
      { title: "Refund Spike", value: formatNumber(summary.refundedOrders || 0), subtitle: "Refund alerts" },
      { title: "Storage Warning", value: "None", subtitle: "Capacity health" },
      { title: "Security Alerts", value: analytics.alerts?.[1]?.value || "Nominal", subtitle: "Security health" }
    ]
  };

  const activeSectionMetrics = sectionMetrics[activeSection] || sectionMetrics.mis;
  const activeSectionTitle = sections.find((section) => section.key === activeSection)?.label || "Executive Dashboard";
  const activeSectionDescription = {
    executive: "Core KPI view for revenue, orders, customers, assets, downloads, support, and audience reach.",
    revenue: "Revenue breakdowns across time, categories, contributors, geography, licenses, subscriptions, gateways, and coupons.",
    sales: "Sales performance by asset, category, contributor, customer, and order value.",
    customers: "Customer acquisition, retention, segmentation, value, and retention risk insights.",
    contributors: "Creator performance, review queue health, ratings, and revenue contributions.",
    assets: "Asset inventory, quality, visibility, and engagement metrics.",
    downloads: "Download growth and distribution across assets, categories, contributors, customers, geography, and licenses.",
    support: "Support workload, responsiveness, satisfaction, and operational health.",
    blog: "Views, visitors, reading behavior, links, traffic sources, audience, and conversions from published blog content.",
    geographic: "Regional revenue, order, download, customer, and contributor distribution by geography.",
    device: "Device and environment analytics for usage and accessibility.",
    performance: "Operational health, performance, reliability, storage, caching, and delivery metrics.",
    security: "Security posture, failed access attempts, suspicious behavior, and audit trail coverage.",
    insights: "AI-driven recommendations for growth, retention, and content opportunities.",
    forecasting: "Future-facing predictions for revenue, sales, downloads, subscriptions, and growth.",
    reports: "Custom report building and reporting dimensions for admins.",
    export: "Export and reporting delivery center for Excel, CSV, PDF, print, and email workflows.",
    realtime: "Real-time dashboard for sales, downloads, registrations, uploads, chats, revenue, and visitors.",
    filters: "Filtering controls for date, region, category, contributor, customer, license, subscription, gateway, and asset type.",
    visualizations: "Visualization options for dashboards, trend charts, maps, and KPI cards.",
    alerts: "Operational and business alerts for revenue, traffic, payments, refunds, storage, and security."
  }[activeSection] || "Section-specific analytics overview.";

  const geoLocationRows = Array.isArray(analytics.geographyDetails) ? analytics.geographyDetails : [];
  const geoRows = Array.from(geoLocationRows.reduce((countries, location) => {
    const country = location.country || "Unknown";
    if (!countries.has(country)) {
      countries.set(country, { country, orders: 0, states: new Map(), cities: new Map() });
    }
    const countrySummary = countries.get(country);
    const orders = Number(location.orders || 0);
    countrySummary.orders += orders;
    if (location.state && location.state !== "—") {
      countrySummary.states.set(location.state, (countrySummary.states.get(location.state) || 0) + orders);
    }
    if (location.city && location.city !== "—") {
      countrySummary.cities.set(location.city, (countrySummary.cities.get(location.city) || 0) + orders);
    }
    return countries;
  }, new Map()).values())
    .map((country) => ({
      ...country,
      state: country.states.size
        ? Array.from(country.states, ([name, orders]) => `${name} (${orders})`).join(", ")
        : "—",
      city: country.cities.size
        ? Array.from(country.cities, ([name, orders]) => `${name} (${orders})`).join(", ")
        : "—"
    }))
    .sort((left, right) => right.orders - left.orders || left.country.localeCompare(right.country));
  const geoPageSize = 20;
  const geoTotalPages = Math.max(1, Math.ceil(geoRows.length / geoPageSize));
  const safeGeoPage = Math.min(geoPage, geoTotalPages);
  const pagedGeoRows = geoRows.slice((safeGeoPage - 1) * geoPageSize, safeGeoPage * geoPageSize);
  const maxGeoOrders = Math.max(1, ...geoRows.map((row) => Number(row.orders || 0)));
  const focusedCountryMetrics = focusedCountry?.iso3
    ? geoRows.find((row) => getCountryISO3(row.country) === focusedCountry.iso3)
    : null;
  const showProvinceBoundaries = Boolean(
    focusedCountry?.iso3 &&
    provinceBoundary?.countryIso === focusedCountry.iso3 &&
    provinceBoundary.geoJson &&
    mapPosition.zoom >= 2.4
  );
  const geoColorScale = (orders) => {
    const intensity = Math.min(1, Math.max(0, Number(orders || 0) / maxGeoOrders));
    const start = isDarkMode ? [58, 31, 36] : [254, 226, 226];
    const end = [220, 38, 38];
    const channels = start.map((channel, index) => Math.round(channel + (end[index] - channel) * intensity));
    return `rgb(${channels.join(", ")})`;
  };

  const renderMiniMap = () => (
    <div className="gfx-analytics__panel gfx-analytics__geo" style={{ padding: "16px", borderRadius: "20px", border: `1px solid ${theme.border}`, background: theme.surface, boxShadow: theme.shadow }}>
      <div style={{ fontWeight: 700, marginBottom: "8px" }}>Geo Reach</div>
      <div style={{ color: theme.muted, fontSize: "0.86rem", marginBottom: "12px" }}>Explore order reach on the map. Country shading shows order volume; zoom in for streets and state/province boundaries.</div>
      <div
        style={{ position: "relative", height: "320px", borderRadius: "16px", overflow: "hidden", background: isDarkMode ? "#071224" : "#eef4fb", border: `1px solid ${theme.border}` }}
        role="region"
        aria-label="Interactive world map"
      >
        <GeoReachMap
          countryFeatures={WORLD_COUNTRY_FEATURES}
          countryRows={geoRows}
          provinceGeoJson={showProvinceBoundaries ? provinceBoundary.geoJson : null}
          boundaryAttribution={showProvinceBoundaries ? `geoBoundaries (${provinceBoundary.license})` : ""}
          boundaryAttributionUrl={showProvinceBoundaries ? provinceBoundary.licenseUrl : ""}
          focusedCountryMetrics={focusedCountryMetrics}
          isDarkMode={isDarkMode}
          mapPosition={mapPosition}
          onMoveEnd={handleMapMoveEnd}
          onCountryClick={(geography) => {
            const coordinates = getGeometryCenter(geography);
            if (coordinates) {
              wheelTargetCountryRef.current = geography.properties?.name || null;
              handleMapMoveEnd({ coordinates, zoom: Math.max(4.5, mapPosition.zoom) });
            }
          }}
          onWheelCountry={(countryName) => {
            wheelTargetCountryRef.current = countryName;
          }}
          geoColorScale={geoColorScale}
        />
        <div role="group" aria-label="Map zoom controls" style={{ position: "absolute", right: "12px", top: "88px" }}>
          <button type="button" aria-label="Reset map zoom" onClick={resetMap} style={{ minWidth: "38px", height: "32px", borderRadius: "6px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, cursor: "pointer", fontSize: "0.68rem", boxShadow: "0 1px 4px rgba(15, 23, 42, 0.18)" }}>Reset</button>
        </div>
      </div>
      {focusedCountry && (provinceBoundary?.loading || provinceBoundary?.error) && (
        <div
          aria-live="polite"
          role={provinceBoundary?.error ? "alert" : undefined}
          style={{ marginTop: "8px", color: theme.muted, fontSize: "0.78rem" }}
        >
          {provinceBoundary.error || `Loading boundaries for ${focusedCountry.countryName}...`}
        </div>
      )}
      <div style={{ marginTop: "12px", overflowX: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1fr) 140px 140px 90px", gap: "8px", minWidth: "540px", color: theme.muted, fontSize: "0.78rem", fontWeight: 700, paddingBottom: "6px" }}>
          <span>Country</span><span>State / Province</span><span>City</span><span style={{ textAlign: "right" }}>Orders</span>
        </div>
        {pagedGeoRows.length > 0 ? pagedGeoRows.map((item, index) => (
          <div key={`${item.country}-${item.state}-${item.city}-${index}`} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1fr) 140px 140px 90px", gap: "8px", minWidth: "540px", alignItems: "center", borderTop: `1px solid ${theme.border}`, padding: "9px 0", color: theme.muted, fontSize: "0.86rem" }}>
            <strong style={{ color: theme.text }}>{item.country || "Unknown"}</strong>
            <span>{item.state || "—"}</span>
            <span>{item.city || "—"}</span>
            <strong style={{ color: theme.accent, textAlign: "right" }}>{Number(item.orders || 0).toLocaleString()}</strong>
          </div>
        )) : (
          <div style={{ padding: "14px 0", color: theme.muted, fontSize: "0.86rem" }}>No geographic order data available.</div>
        )}
      </div>
      {geoRows.length > geoPageSize && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px" }}>
          <button type="button" onClick={() => setGeoPage((page) => Math.max(1, page - 1))} disabled={safeGeoPage === 1} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeGeoPage === 1 ? "not-allowed" : "pointer" }}>Previous</button>
          <span style={{ color: theme.muted, fontSize: "0.82rem" }}>Page {safeGeoPage} of {geoTotalPages}</span>
          <button type="button" onClick={() => setGeoPage((page) => Math.min(geoTotalPages, page + 1))} disabled={safeGeoPage === geoTotalPages} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeGeoPage === geoTotalPages ? "not-allowed" : "pointer" }}>Next</button>
        </div>
      )}
    </div>
  );

  const getDefaultFilterValue = (label) => (label === "Range" ? "30d" : "All");

  const renderFilterBadges = () => {
    const activeFilters = [
      { label: "Region", value: filters.region },
      { label: "Segment", value: filters.segment },
      { label: "Gateway", value: filters.gateway }
    ].filter((item) => item.value && item.value !== "All");

    return (
      <div className="gfx-analytics__active-filters" style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", justifyContent: "flex-end" }}>
        {activeFilters.map((filter) => (
          <span key={filter.label} className="gfx-analytics__filter-chip" style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 12px", borderRadius: "999px", background: theme.surfaceAlt, color: theme.text, border: `1px solid ${theme.border}`, fontSize: "0.86rem" }}>
            <strong style={{ color: theme.accent }}>{filter.label}:</strong> {filter.value}
            <button
              type="button"
              onClick={() => setFilters((current) => ({ ...current, [filter.label.toLowerCase()]: getDefaultFilterValue(filter.label) }))}
              aria-label={`Remove ${filter.label} filter`}
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "20px", height: "20px", marginLeft: "4px", borderRadius: "999px", border: `1px solid ${theme.border}`, background: isDarkMode ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.04)", color: theme.muted, cursor: "pointer", fontSize: "0.9rem", lineHeight: 1, boxShadow: "inset 0 0 0 1px transparent" }}
            >
              ×
            </button>
          </span>
        ))}
        <button
          type="button"
          className="gfx-analytics__clear-filters"
          onClick={() => setFilters({ range: "30d", region: "All", segment: "All", gateway: "All" })}
          style={{ borderRadius: "999px", padding: "8px 14px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, cursor: "pointer", fontSize: "0.86rem" }}
        >
          Clear filters
        </button>
      </div>
    );
  };

  const renderList = (title, items) => (
    <div className="gfx-analytics__panel gfx-analytics__list" style={{ padding: "16px", borderRadius: "20px", border: `1px solid ${theme.border}`, background: theme.surface, boxShadow: theme.shadow }}>
      <div style={{ fontWeight: 700, marginBottom: "12px", color: theme.text }}>{title}</div>
      <div style={{ display: "grid", gap: "8px" }}>
        {(items || []).slice(0, 5).map((item, index) => (
          <div key={`${title}-${index}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: theme.muted, padding: "8px 0", borderBottom: index < 4 ? `1px solid ${theme.border}` : "none" }}>
            <span style={{ fontSize: "0.92rem" }}>{item.name || item.label || item.title || `Item ${index + 1}`}</span>
            <strong style={{ color: theme.text }}>{item.value || item.revenue || item.count || "—"}</strong>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div data-testid="admin-analytics-page" className={`gfx-analytics${isDarkMode ? " gfx-analytics--dark" : ""}`} style={{ minHeight: "70vh", padding: "24px", background: theme.pageBg, color: theme.text }}>
      <style>{`
        @keyframes analyticsFadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes analyticsPulse {
          0%, 100% { transform: scale(1); opacity: 0.95; }
          50% { transform: scale(1.2); opacity: 1; }
        }
        @keyframes analyticsCurrentDateColor {
          0%, 14.28% { color: #dc2626; }
          14.29%, 28.56% { color: #ea580c; }
          28.57%, 42.85% { color: #ca8a04; }
          42.86%, 57.14% { color: #16a34a; }
          57.15%, 71.42% { color: #2563eb; }
          71.43%, 85.71% { color: #4f46e5; }
          85.72%, 100% { color: #7c3aed; }
        }
        @keyframes analyticsCurrentDateZoom {
          0%, 100% { font-size: 0.82rem; }
          50% { font-size: 0.86rem; }
        }
        .gfx-analytics__current-date-pulse {
          display: inline-block;
          line-height: 1;
          animation: analyticsCurrentDateColor 7s linear infinite, analyticsCurrentDateZoom 1.4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .gfx-analytics__current-date-pulse { animation: none; }
        }
      `}</style>
      <div className="gfx-analytics__hero" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px", gap: "12px", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "0.8rem", color: theme.accent, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.22em" }}>Enterprise Analytics & BI Dashboard</div>
          <h2 style={{ margin: "4px 0 0", fontSize: "1.5rem", fontWeight: 800 }}>Real-time marketplace intelligence</h2>
        </div>
        <div className="gfx-analytics__hero-actions" style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <div className="gfx-analytics__updated" style={{ fontSize: "0.82rem", color: theme.muted }}>Last updated {formatIndiaTime(lastUpdated)} IST</div>
          <div className="gfx-analytics__export">
            <button type="button" onClick={exportAnalyticsCsv} disabled={exportDisabled} style={{ borderRadius: "999px", padding: "10px 15px", border: `1px solid ${theme.accent}`, background: theme.buttonBg, color: theme.buttonText, cursor: exportDisabled ? "not-allowed" : "pointer", opacity: exportDisabled ? 0.65 : 1, fontWeight: 700 }}>Export CSV</button>
            {exportStatus ? <div className="gfx-analytics__export-status" role="status" style={{ fontSize: "0.82rem", color: getExportStatusColor() }}>{exportStatus}</div> : null}
          </div>
          <div className="gfx-analytics__live" style={{ border: `1px solid ${theme.border}`, borderRadius: "999px", padding: "10px 15px", background: theme.surface, color: theme.muted, boxShadow: theme.shadow, display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: theme.accent, animation: "analyticsPulse 1.6s infinite" }} />
            <span>Revenue live</span>
          </div>
          <div className="gfx-analytics__live" style={{ border: `1px solid ${theme.border}`, borderRadius: "999px", padding: "10px 15px", background: theme.surface, color: theme.muted, boxShadow: theme.shadow, display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#10b981", animation: "analyticsPulse 1.8s infinite" }} />
            <span>Traffic live</span>
          </div>
        </div>
      </div>

      <div className="gfx-analytics__filters" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "16px", padding: "12px", borderRadius: "18px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.88rem", color: theme.muted }}>
          <span style={{ fontWeight: 700, color: theme.text }}>Filters</span>
        </div>
        <select value={filters.region} onChange={(event) => setFilters((current) => ({ ...current, region: event.target.value }))} style={{ borderRadius: "999px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, padding: "8px 10px" }}>
          <option value="All">All regions</option>
          <option value="US">US</option>
          <option value="EU">EU</option>
          <option value="APAC">APAC</option>
        </select>
        <select value={filters.segment} onChange={(event) => setFilters((current) => ({ ...current, segment: event.target.value }))} style={{ borderRadius: "999px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, padding: "8px 10px" }}>
          <option value="All">All segments</option>
          <option value="purchase">Purchase</option>
          <option value="subscription">Subscription</option>
        </select>
        <select value={filters.gateway} onChange={(event) => setFilters((current) => ({ ...current, gateway: event.target.value }))} style={{ borderRadius: "999px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, padding: "8px 10px" }}>
          <option value="All">All gateways</option>
          <option value="Card">Card</option>
          <option value="PayPal">PayPal</option>
          <option value="Razorpay">Razorpay</option>
        </select>
        <div className="gfx-analytics__date-range-controls" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginLeft: "auto", justifyContent: "flex-end" }}>
          <label className="gfx-analytics__range" style={{ borderColor: theme.border, background: theme.surface, color: theme.text }}>
            <span>Range</span>
            <select
              aria-label="Date range"
              value={filters.range}
              style={{ color: theme.text }}
              onChange={(event) => {
                setError("");
                setFilters((current) => ({ ...current, range: event.target.value }));
              }}
            >
              {ANALYTICS_DATE_RANGES.map((range) => <option key={range.value} value={range.value}>{range.label}</option>)}
            </select>
          </label>
          {filters.range === "custom" ? (
            <div className="gfx-analytics__custom-date-range">
              <div className="gfx-analytics__custom-date-fields">
                <AnalyticsDatePicker
                  label="From"
                  value={filters.startDate}
                  onChange={(startDate) => {
                    setError("");
                    setFilters((current) => ({ ...current, startDate }));
                  }}
                />
                <AnalyticsDatePicker
                  label="To"
                  value={filters.endDate}
                  alignRight
                  onChange={(endDate) => {
                    setError("");
                    setFilters((current) => ({ ...current, endDate }));
                  }}
                />
              </div>
              {(isCustomRangeInvalid || isCustomRangeOutOfOrder) && (
                <div className="gfx-analytics__date-error" role="alert">
                  {isCustomRangeInvalid
                    ? "Custom range requires both From and To dates."
                    : "Custom range start date must be before or equal to end date."}
                </div>
              )}
            </div>
          ) : null}
          {renderFilterBadges()}
        </div>
      </div>

      <div className="gfx-analytics__layout" style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
        <aside className="gfx-analytics__sidebar" style={{ width: "260px", background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: "24px", padding: "16px", display: "flex", flexDirection: "column", gap: "10px", boxShadow: theme.shadow }}>
          <h3 style={{ margin: "0 0 8px", fontSize: "1rem", fontWeight: 700 }}>Analytics</h3>
          {sections.map((section) => {
            const isActive = activeSection === section.key;
            return (
              <button
                key={section.key}
                type="button"
                className={`gfx-analytics__nav-item${isActive ? " is-active" : ""}`}
                onClick={() => setActiveSection(section.key)}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: "12px",
                  border: isActive ? `1px solid ${theme.accent}` : `1px solid ${theme.border}`,
                  background: isActive ? theme.buttonBg : theme.surface,
                  color: isActive ? theme.buttonText : theme.text,
                  cursor: "pointer",
                  fontWeight: 600,
                  boxShadow: isActive ? `0 8px 20px ${theme.glow}` : "none"
                }}
              >
                {section.label}
              </button>
            );
          })}
        </aside>

        <main className="gfx-analytics__main" style={{ flex: 1, display: "grid", gap: "16px" }}>
          {loading ? (
            <div style={{ padding: "24px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, color: theme.muted, boxShadow: theme.shadow }}>Loading enterprise analytics…</div>
          ) : error ? (
            <div style={{ padding: "24px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, color: theme.error, boxShadow: theme.shadow }}>{error}</div>
          ) : (
            <>
              {activeSection === "blog" ? (
                <BlogAnalyticsPanel filters={filters} theme={theme} />
              ) : activeSection === "executive" ? (
                <>
                  <section className="gfx-analytics__section-panel" aria-label="Orders" style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                    {renderSectionHeading("Orders", analytics.selectedDateRange)}
                    <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>Orders, downloads, and conversion for the selected range and dashboard filters.</div>
                    <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                      {sectionMetrics.orders.map((metric) => renderKpiCard(metric.title, metric.value, metric.subtitle))}
                    </div>
                  </section>
                  <section className="gfx-analytics__section-panel" aria-label="Total Revenue by Currency" style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                    {renderSectionHeading("Total Revenue by Currency", analytics.selectedDateRange)}
                    <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>Revenue from completed and paid orders, shown in each currency for the selected range.</div>
                    {analytics.currencyBreakdown?.length ? (
                      <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                        {analytics.currencyBreakdown.map((currency) => {
                          const code = String(currency.name || "Unknown").trim().toUpperCase();
                          return renderKpiCard(
                            `Total Revenue (${code})`,
                            formatCurrencyByCode(currency.value, code),
                            "Completed and paid orders in selected range"
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ color: theme.muted, fontSize: "0.9rem" }}>No currencies have recorded orders.</div>
                    )}
                  </section>
                  {CURRENCY_REVENUE_METRIC_GROUPS.map((metric) => {
                    const orderMetrics = analytics.periodOrderMetrics?.[metric.key];
                    const comparisonKey = GROWTH_COMPARISON_PERIODS[metric.key];
                    const comparisonOrderMetrics = comparisonKey
                      ? analytics.periodOrderMetrics?.[comparisonKey]
                      : null;
                    return (
                      <Fragment key={metric.key}>
                        <section
                          className="gfx-analytics__section-panel"
                          aria-label={`${metric.title} by Currency`}
                          style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}
                        >
                          {renderSectionHeading(
                            `${metric.title} by Currency`,
                            metric.key === "netRevenue" ? analytics.selectedDateRange : analytics.periodDateRanges?.[metric.key]
                          )}
                          <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>{metric.subtitle}, for the selected range and dashboard filters.</div>
                          {analytics.currencyRevenueMetrics?.length ? (
                            <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                              {analytics.currencyRevenueMetrics.map((currency) => {
                                const code = String(currency.name || "Unknown").trim().toUpperCase();
                                const growth = comparisonKey
                                  ? getGrowthIndicator(currency[metric.key], currency[comparisonKey])
                                  : null;
                                return renderKpiCard(
                                  `${metric.title} (${code})`,
                                  formatCurrencyByCode(currency[metric.key], code),
                                  metric.subtitle,
                                  growth?.label,
                                  growth?.color
                                );
                              })}
                            </div>
                          ) : (
                            <div style={{ color: theme.muted, fontSize: "0.9rem" }}>No currencies have recorded orders.</div>
                          )}
                        </section>
                        {orderMetrics ? (
                          <section
                            className="gfx-analytics__section-panel"
                            aria-label={`${metric.title.replace(/Revenue$/, "Orders")}`}
                            style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}
                          >
                            {renderSectionHeading(metric.title.replace(/Revenue$/, "Orders"), analytics.periodDateRanges?.[metric.key])}
                            <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>
                              {metric.key === "yearlyRevenue"
                                ? "Counts for the current financial year to date and selected dashboard filters."
                                : metric.key === "lastYearRevenue"
                                  ? "Counts for the previous financial year and selected dashboard filters."
                                  : "Counts for the same period and selected dashboard filters."}
                            </div>
                            <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                              {CURRENCY_ORDER_METRICS.map((orderMetric) => {
                                const growth = comparisonOrderMetrics
                                  ? getGrowthIndicator(orderMetrics[orderMetric.key], comparisonOrderMetrics[orderMetric.key])
                                  : null;
                                return renderKpiCard(
                                  orderMetric.title,
                                  formatNumber(orderMetrics[orderMetric.key]),
                                  orderMetric.title === "Downloads" ? "Downloads during this period" : "Orders placed during this period",
                                  growth?.label,
                                  growth?.color
                                );
                              })}
                            </div>
                          </section>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </>
              ) : (
                <div className="gfx-analytics__section-panel" style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                  <div style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "8px" }}>{activeSectionTitle}</div>
                  <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>{activeSectionDescription}</div>
                  <div className="gfx-analytics__metric-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    {activeSectionMetrics.map((metric) => renderMetricCard(metric.title, metric.value, metric.subtitle))}
                  </div>
                </div>
              )}

              <div className="gfx-analytics__support-grid" style={{ display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
                {renderMiniMap()}
                {renderInsightPanel()}
              </div>

              {activeSection === "executive" && (
                <section className="gfx-analytics__section-panel" aria-label="MIS" style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                  <div style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "8px" }}>MIS</div>
                  <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>Management information metrics for the selected range and dashboard filters.</div>
                  <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                    {renderAverageOrderValueCard()}
                    {renderCustomerLifetimeValueCard()}
                    {sectionMetrics.mis.map((metric) => renderKpiCard(metric.title, metric.value, metric.subtitle))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
