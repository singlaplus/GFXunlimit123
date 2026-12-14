import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { getEffectiveAuthToken } from "../utils/authSession";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import { formatIndiaDate, formatIndiaTime, getIndiaDateKey, INDIA_TIME_ZONE } from "../utils/indiaTime";
import { feature as topoFeature } from "topojson-client";
import isoCountries from "i18n-iso-countries";
import englishCountryNames from "i18n-iso-countries/langs/en.json";
import worldMapTopology from "world-atlas/countries-110m.json";
import BlogAnalyticsPanel from "./BlogAnalyticsPanel";
import GeoReachMap from "./GeoReachMap";
import VisitorLogsPanel from "./VisitorLogsPanel";
import Pagination from "../components/Pagination";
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
  { key: "blog", label: "Blog Analytics" },
  { key: "visitorLogs", label: "Visitor logs" }
];

const ANALYTICS_SECTION_STORAGE_KEY = "admin-analytics-active-section";
const ANALYTICS_SECTION_KEYS = new Set(sections.map(({ key }) => key));
const isAnalyticsRoutePath = (pathname) => pathname === "/admin/analytics" || pathname.endsWith("/analytics");

const getInitialAnalyticsSection = () => {
  if (typeof window === "undefined") return "executive";

  const navigationType = window.performance?.getEntriesByType?.("navigation")?.[0]?.type;
  if (navigationType !== "reload") {
    window.sessionStorage.removeItem(ANALYTICS_SECTION_STORAGE_KEY);
    return "executive";
  }

  const storedSection = window.sessionStorage.getItem(ANALYTICS_SECTION_STORAGE_KEY);
  return ANALYTICS_SECTION_KEYS.has(storedSection) ? storedSection : "executive";
};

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

const REVENUE_DETAIL_DATE_FILTER_KEYS = [
  "contributor",
  "asset",
  "country",
  "currency",
  "license",
  "subscription",
  "gateway",
  "coupon"
];

const CURRENCY_REVENUE_METRIC_GROUPS = [
  { key: "netRevenue", title: "Net Revenue", subtitle: "After approved refunds" },
  { key: "todaysRevenue", title: "Today's Revenue", subtitle: "Completed and paid orders today" },
  { key: "yesterdaysRevenue", title: "Yesterday's Revenue", subtitle: "Completed and paid orders yesterday" },
  { key: "weeklyRevenue", title: "Weekly Revenue", subtitle: "Completed and paid orders from Monday through today" },
  { key: "lastWeekRevenue", title: "Last Week Revenue", subtitle: "Completed and paid orders from last Monday through Sunday" },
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

const getCollectionOrderBreakdown = (data) => {
  if (Array.isArray(data?.collectionOrderBreakdown) && data.collectionOrderBreakdown.length) {
    return data.collectionOrderBreakdown;
  }

  const collectionOrders = new Map();
  (Array.isArray(data?.currencyCollectionBreakdown) ? data.currencyCollectionBreakdown : []).forEach((row) => {
    const name = String(row?.collection || "").trim();
    if (!name) return;
    collectionOrders.set(name, (collectionOrders.get(name) || 0) + Number(row.orders || 0));
  });
  return [...collectionOrders]
    .map(([name, value]) => ({ name, value }))
    .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name));
};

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

const orderDateFormatter = new Intl.DateTimeFormat("en", {
  timeZone: INDIA_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric"
});

const formatOrderDateTime = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return "—";
  const parts = Object.fromEntries(orderDateFormatter.formatToParts(date).map(({ type, value: partValue }) => [type, partValue]));
  return `${parts.day}-${parts.month}-${parts.year},\n${formatIndiaTime(date, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  }).toLowerCase()}`;
};

const formatOrderDate = (value) => {
  const formattedDateTime = formatOrderDateTime(value);
  return formattedDateTime === "—" ? formattedDateTime : formattedDateTime.split(",")[0];
};

const formatOrderTime = (value) => {
  const formattedDateTime = formatOrderDateTime(value);
  return formattedDateTime === "—" ? formattedDateTime : formattedDateTime.split(",\n")[1];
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

const formatAnalyticsDateRangeWithMonthName = (range) => {
  const formatDate = (value) => {
    if (!isValidDateInputValue(value)) return "";
    const [year, month, day] = value.split("-").map(Number);
    const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" })
      .format(new Date(Date.UTC(year, month - 1, 1)));
    return `${String(day).padStart(2, "0")}-${monthName}-${year}`;
  };
  const startDate = formatDate(range?.startDate);
  const endDate = formatDate(range?.endDate);
  if (!startDate && !endDate) return "";
  if (!startDate) return `Until ${endDate}`;
  if (!endDate) return `From ${startDate}`;
  return startDate === endDate ? startDate : `${startDate} to ${endDate}`;
};

const getPreviousComparisonDateRange = (range, rangeKey) => {
  if (!isValidDateInputValue(range?.startDate) || !isValidDateInputValue(range?.endDate)) return null;

  const startTime = Date.parse(`${range.startDate}T00:00:00Z`);
  const endTime = Date.parse(`${range.endDate}T00:00:00Z`);
  const dayCount = Math.floor((endTime - startTime) / 86_400_000) + 1;
  if (dayCount < 1) return null;

  const selectedStart = new Date(startTime);
  const selectedYear = selectedStart.getUTCFullYear();
  const selectedMonth = selectedStart.getUTCMonth();
  let previousStartTime;
  let previousEndTime;

  if (rangeKey === "this_week") {
    const weekStart = new Date(Date.UTC(selectedYear, selectedMonth, selectedStart.getUTCDate()));
    weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
    previousEndTime = weekStart.getTime() - 86_400_000;
    previousStartTime = previousEndTime - 6 * 86_400_000;
  } else if (["this_month", "previous_month"].includes(rangeKey)) {
    const selectedPeriodStart = Date.UTC(selectedYear, selectedMonth, 1);
    previousEndTime = selectedPeriodStart - 86_400_000;
    previousStartTime = Date.UTC(selectedYear, selectedMonth - 1, 1);
  } else if (["this_quarter", "previous_quarter"].includes(rangeKey)) {
    const quarterStartMonth = Math.floor(selectedMonth / 3) * 3;
    const selectedPeriodStart = Date.UTC(selectedYear, quarterStartMonth, 1);
    previousEndTime = selectedPeriodStart - 86_400_000;
    previousStartTime = Date.UTC(selectedYear, quarterStartMonth - 3, 1);
  } else if (["this_year", "previous_year"].includes(rangeKey)) {
    const selectedPeriodStart = Date.UTC(selectedYear, 0, 1);
    previousEndTime = selectedPeriodStart - 86_400_000;
    previousStartTime = Date.UTC(selectedYear - 1, 0, 1);
  } else {
    previousEndTime = startTime - 86_400_000;
    previousStartTime = previousEndTime - (dayCount - 1) * 86_400_000;
  }

  return {
    startDate: new Date(previousStartTime).toISOString().slice(0, 10),
    endDate: new Date(previousEndTime).toISOString().slice(0, 10)
  };
};

const formatAnalyticsComparisonDateRange = (range) => {
  const parseDate = (value) => {
    if (!isValidDateInputValue(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  };
  const start = parseDate(range?.startDate);
  const end = parseDate(range?.endDate);
  if (!start || !end) return "";

  const formatMonthYear = (date) => {
    const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
    return `${month}'${String(date.getUTCFullYear()).slice(-2)}`;
  };
  const lastDayOfEndMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  if (start.getUTCDate() === 1 && end.getUTCDate() === lastDayOfEndMonth) {
    const startLabel = formatMonthYear(start);
    const endLabel = formatMonthYear(end);
    return startLabel === endLabel ? startLabel : `${startLabel} to ${endLabel}`;
  }

  const formatDay = (date) => new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(date);
  if (start.getUTCFullYear() === end.getUTCFullYear()) {
    return start.getTime() === end.getTime()
      ? `${formatDay(start)}, ${start.getUTCFullYear()}`
      : `${formatDay(start)} to ${formatDay(end)}, ${end.getUTCFullYear()}`;
  }
  return `${formatDay(start)}, ${start.getUTCFullYear()} to ${formatDay(end)}, ${end.getUTCFullYear()}`;
};

const formatRevenueMonthSubtitle = (monthOffset) => {
  const [year, month] = getIndiaDateKey().split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
  return `Revenue for ${monthName}'${String(date.getUTCFullYear()).slice(-2)}`;
};

const formatRevenueQuarterSubtitle = (quarterOffset) => {
  const [year, month] = getIndiaDateKey().split("-").map(Number);
  const fiscalYearStartYear = month >= 4 ? year : year - 1;
  const fiscalQuarter = Math.floor(((month + 8) % 12) / 3) + 1;
  const quarterStart = new Date(Date.UTC(
    fiscalYearStartYear,
    3 + (fiscalQuarter - 1) * 3 + quarterOffset * 3,
    1
  ));
  const quarterEnd = new Date(Date.UTC(quarterStart.getUTCFullYear(), quarterStart.getUTCMonth() + 2, 1));
  const quarterNumber = (Math.floor((quarterStart.getUTCMonth() + 9) / 3) % 4) + 1;
  const formatMonth = (date) => new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
  return `Revenue for Q${quarterNumber} (${formatMonth(quarterStart)}-${formatMonth(quarterEnd)} '${String(quarterEnd.getUTCFullYear()).slice(-2)})`;
};

const formatRevenueYearSubtitle = (yearOffset) => {
  const [year, month] = getIndiaDateKey().split("-").map(Number);
  const fiscalYearStartYear = (month >= 4 ? year : year - 1) + yearOffset;
  const shortYear = (value) => String(value).slice(-2);
  if (yearOffset === 0) {
    return `Revenue from 1 Apr'${shortYear(fiscalYearStartYear)} through today`;
  }
  return `Revenue from 1 Apr'${shortYear(fiscalYearStartYear)} through 31 Mar'${shortYear(fiscalYearStartYear + 1)}`;
};

function AnalyticsDatePicker({ label, value, onChange, alignRight = false, portal = false, darkMode = false }) {
  const pickerRef = useRef(null);
  const calendarRef = useRef(null);
  const selectedDate = parseAnalyticsDate(value);
  const todayValue = getIndiaDateKey();
  const today = parseAnalyticsDate(todayValue);
  const [isOpen, setIsOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState(null);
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

  useEffect(() => {
    if (!isOpen || !portal) return undefined;

    const updatePopoverPosition = () => {
      const trigger = pickerRef.current?.querySelector(".gfx-analytics__date-picker-trigger");
      if (!trigger) return;
      const bounds = trigger.getBoundingClientRect();
      const dateFields = pickerRef.current.closest(".gfx-analytics__top-selling-assets-date-fields");
      const dateFieldsBounds = dateFields?.getBoundingClientRect();
      const width = Math.min(292, window.innerWidth - 32);
      const maxHeight = Math.max(180, window.innerHeight - 24);
      const expectedHeight = Math.min(296, maxHeight);
      const maxTop = Math.max(12, window.innerHeight - expectedHeight - 12);
      const preferredLeft = dateFieldsBounds
        ? dateFieldsBounds.right + 8
        : alignRight ? bounds.right - width : bounds.left;
      setPopoverPosition({
        top: Math.max(12, Math.min(bounds.top, maxTop)),
        left: Math.max(16, Math.min(preferredLeft, window.innerWidth - width - 16)),
        width,
        maxHeight
      });
    };

    updatePopoverPosition();
    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("scroll", updatePopoverPosition, true);
    return () => {
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("scroll", updatePopoverPosition, true);
    };
  }, [alignRight, isOpen, portal]);

  const calendarPopover = (
    <div
      ref={calendarRef}
      className={`gfx-analytics__calendar-popover${portal ? " is-portaled" : ""}${darkMode ? " is-dark" : ""}`}
      role="dialog"
      aria-label={`${label} calendar`}
      style={portal ? popoverPosition || undefined : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") setIsOpen(false);
      }}
    >
      <div className="gfx-analytics__calendar-header">
        <button
          type="button"
          className="gfx-analytics__purchase-frequency-sort"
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
  );

  return (
    <div
      ref={pickerRef}
      className={`gfx-analytics__custom-date-field${alignRight ? " is-right-aligned" : ""}`}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (
          !event.currentTarget.contains(nextTarget) &&
          !calendarRef.current?.contains(nextTarget)
        ) {
          setIsOpen(false);
        }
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
      {isOpen && (portal
        ? popoverPosition && typeof document !== "undefined" && createPortal(calendarPopover, document.body)
        : calendarPopover)}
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
const isValidSubscriptionRunRateByCurrency = (values) => Array.isArray(values) &&
  values.every((row) => (
    row &&
    typeof row.name === "string" &&
    /^[A-Z]{3}$/.test(row.name.trim().toUpperCase()) &&
    [
      "monthlyRecurringRevenue",
      "annualRecurringRevenue",
      "selectedRangeMonthlyRecurringRevenue",
      "selectedRangeAnnualRecurringRevenue"
    ].every((key) => Number.isFinite(Number(row[key])))
  ));
const formatCurrencyByCode = (value, currencyCode, currencyDisplay = "symbol") => {
  const currency = String(currencyCode || "").trim().toUpperCase();
  const amount = Number(value || 0);
  if (!/^[A-Z]{3}$/.test(currency)) return `${formatNumber(amount)} ${currency || "Unknown"}`;
  if (currency === "USD") {
    return `$${amount.toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    })}`;
  }
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    currencyDisplay,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(amount);
};
const getCurrencyNarrowSymbol = (currencyCode) => {
  const currency = String(currencyCode || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return currency || "Unknown";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).formatToParts(0).find((part) => part.type === "currency")?.value || currency;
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

function AnimatedAnalyticsValue({ value, style }) {
  const displayValue = String(value ?? "");
  const numericTokens = useMemo(() => Array.from(displayValue.matchAll(/(^|[^A-Za-z0-9])(-?\d[\d,]*(?:\.\d+)?)(?![A-Za-z0-9])/g), (match) => ({
    start: match.index + match[1].length,
    end: match.index + match[0].length,
    target: Number(match[2].replace(/,/g, "")),
    decimals: match[2].split(".")[1]?.length || 0
  })), [displayValue]);
  const formatValue = useCallback((progress) => {
    let result = "";
    let cursor = 0;
    numericTokens.forEach(({ start, end, target, decimals }) => {
      result += displayValue.slice(cursor, start);
      result += (target * progress).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      });
      cursor = end;
    });
    return result + displayValue.slice(cursor);
  }, [displayValue, numericTokens]);
  const [animatedValue, setAnimatedValue] = useState(() => (
    numericTokens.length ? formatValue(0) : displayValue
  ));

  useEffect(() => {
    if (!numericTokens.length) {
      setAnimatedValue(displayValue);
      return undefined;
    }

    const prefersReducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReducedMotion || numericTokens.every(({ target }) => target === 0)) {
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
      setAnimatedValue(formatValue(easedProgress));
      if (progress < 1) frameId = window.requestAnimationFrame(animate);
      else setAnimatedValue(displayValue);
    };

    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, [displayValue, formatValue, numericTokens]);

  return <span aria-label={displayValue} aria-live="off" style={style}>{animatedValue}</span>;
}

const getCompletedSubscriptionOrders = (orders) => (
  (Array.isArray(orders) ? orders : []).filter((order) => (
    String(order?.subscriptionStatus || "").trim().toLowerCase() === "completed"
  ))
);

const normalizeSubscriptionOrder = (order) => ({
  ...order,
  amount: Number(order.amount),
  subtotal: Number(order.subtotal),
  discount: Number(order.discount),
  tax: Number(order.tax),
  currency: String(order.currency || "INR").trim().toUpperCase() || "INR"
});

const buildFallbackAnalytics = () => ({
  summary: {
    totalRevenue: 0,
    netRevenue: 0,
    todaysRevenue: 0,
    revenueLast24Hours: 0,
    revenueThisHour: 0,
    revenueLast60Minutes: 0,
    weeklyRevenue: 0,
    lastWeekRevenue: 0,
    monthlyRevenue: 0,
    lastMonthRevenue: 0,
    currentQuarterRevenue: 0,
    lastQuarterRevenue: 0,
    yearlyRevenue: 0,
    lastYearRevenue: 0,
    totalOrders: 0,
    completedOrders: 0,
    pendingOrders: 0,
    cancelledOrders: 0,
    refundedOrders: 0,
    averageOrderValue: 0,
    purchaseFrequency: 0,
    uniquePurchasingCustomers: 0,
    conversionRate: 0,
    customerLifetimeValue: 0,
    largestOrderValue: 0,
    averageBasketSize: 0,
    repeatPurchaseRate: 0,
    monthlyRecurringRevenue: 0,
    annualRecurringRevenue: 0,
    activeSubscriptions: 0,
    completedSubscriptions: 0,
    expiredSubscriptions: 0,
    subscriptionCancellations: 0,
    activeCustomers: 0,
    totalCustomers: 0,
    oldCustomers: 0,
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
  subscriptionMetrics: {
    monthlyRecurringRevenue: 0,
    annualRecurringRevenue: 0,
    activeSubscriptions: 0,
    completedSubscriptions: 0,
    expiredSubscriptions: 0,
    subscriptionCancellations: 0
  },
  subscriptionRunRateByCurrency: [],
  subscriptionPlanBreakdown: [],
  subscriptionPlanCollectionDownloads: [],
  subscriptionSoldOrders: [],
  subscriptionOrders: [],
  highestValueOrders: [],
  lowestValueOrders: [],
  revenueSeries: [],
  salesSeries: [],
  categoryBreakdown: [],
  categoryOrderBreakdown: [],
  categoryCurrencyBreakdown: [],
  contributorBreakdown: [],
  approvedAssetContributorBreakdown: [],
  contributorCurrencyBreakdown: [],
  assetBreakdown: [],
  assetCurrencyBreakdown: [],
  currencyCollectionBreakdown: [],
  collectionOrderBreakdown: [],
  customerBreakdown: [],
  customerCurrencyBreakdown: [],
  geographyBreakdown: [],
  geographyCurrencyBreakdown: [],
  geographyStateCurrencyBreakdown: [],
  geographyDetails: [],
  downloadBreakdown: [],
  currencyBreakdown: [],
  currencyRevenueMetrics: [],
  customerLifetimeMetrics: [],
  periodOrderMetrics: {},
  periodDateRanges: {},
  selectedDateRange: null,
  licenseBreakdown: [],
  licenseCurrencyBreakdown: [],
  licenseCollectionBreakdown: [],
  gatewayBreakdown: [],
  gatewayCurrencyBreakdown: [],
  couponBreakdown: [],
  couponCurrencyBreakdown: [],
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

const getLowestValueOrders = (orders) => (
  (Array.isArray(orders) ? orders : [])
    .filter((order) => Number(order.amount) > 0)
    .sort((first, second) => Number(first.amount) - Number(second.amount))
);

export default function AdminAnalyticsPage() {
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const [activeSection, setActiveSection] = useState(getInitialAnalyticsSection);
  const [revenueHourMode, setRevenueHourMode] = useState("currentHour");
  const [revenueDayMode, setRevenueDayMode] = useState("today");
  const [revenueWeekMode, setRevenueWeekMode] = useState("thisWeek");
  const [revenueMonthMode, setRevenueMonthMode] = useState("thisMonth");
  const [revenueQuarterMode, setRevenueQuarterMode] = useState("thisQuarter");
  const [revenueYearMode, setRevenueYearMode] = useState("thisYear");
  const [isCategoryRevenueModalOpen, setIsCategoryRevenueModalOpen] = useState(false);
  const [isTopSellingAssetModalOpen, setIsTopSellingAssetModalOpen] = useState(false);
  const [isRepeatPurchaseModalOpen, setIsRepeatPurchaseModalOpen] = useState(false);
  const [isPurchaseFrequencyModalOpen, setIsPurchaseFrequencyModalOpen] = useState(false);
  const [purchaseFrequencySort, setPurchaseFrequencySort] = useState({ key: "", direction: "ascending" });
  const [isCustomerLifetimeValueModalOpen, setIsCustomerLifetimeValueModalOpen] = useState(false);
  const [customerAccountsScope, setCustomerAccountsScope] = useState(null);
  const [customerAccountsPage, setCustomerAccountsPage] = useState(1);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [customerAccountsTotal, setCustomerAccountsTotal] = useState(0);
  const [customerAccountsTotalPages, setCustomerAccountsTotalPages] = useState(1);
  const [customerAccountsLoading, setCustomerAccountsLoading] = useState(false);
  const [customerAccountsError, setCustomerAccountsError] = useState("");
  const [customerAccountsSort, setCustomerAccountsSort] = useState({ key: "", direction: "ascending" });
  const [topSellingAssetLimit, setTopSellingAssetLimit] = useState(5);
  const [topSellingAssetSort, setTopSellingAssetSort] = useState({ key: "rank", direction: "ascending" });
  const [activeRevenueDetail, setActiveRevenueDetail] = useState(null);
  const [revenueDetailSearchTerm, setRevenueDetailSearchTerm] = useState("");
  const [expandedCountryName, setExpandedCountryName] = useState("");
  const [expandedLicenseName, setExpandedLicenseName] = useState("");
  const [expandedCurrencyCode, setExpandedCurrencyCode] = useState("");
  const [expandedSubscriptionPlanName, setExpandedSubscriptionPlanName] = useState("");
  const [categoryRevenueLevel, setCategoryRevenueLevel] = useState("primary");
  const [categoryRevenueSort, setCategoryRevenueSort] = useState({ key: "category", currency: "", direction: "ascending" });
  const [highestValueOrdersSort, setHighestValueOrdersSort] = useState({ key: "", direction: "ascending" });
  const [subscriptionSoldOrdersSort, setSubscriptionSoldOrdersSort] = useState({ key: "", direction: "ascending" });
  const categoryRevenueCardRef = useRef(null);
  const topCategoriesCardRef = useRef(null);
  const topCollectionsCardRef = useRef(null);
  const topContributorsCardRef = useRef(null);
  const topCustomersCardRef = useRef(null);
  const highestValueOrdersCardRef = useRef(null);
  const lowestValueOrdersCardRef = useRef(null);
  const subscriptionSoldCardRef = useRef(null);
  const repeatPurchaseCardRef = useRef(null);
  const repeatPurchaseCloseButtonRef = useRef(null);
  const purchaseFrequencyCardRef = useRef(null);
  const purchaseFrequencyCloseButtonRef = useRef(null);
  const customerLifetimeValueCardRef = useRef(null);
  const customerLifetimeValueCloseButtonRef = useRef(null);
  const newCustomersCardRef = useRef(null);
  const totalCustomersCardRef = useRef(null);
  const oldCustomersCardRef = useRef(null);
  const customerAccountsCloseButtonRef = useRef(null);
  const customerAccountsReturnFocusRef = useRef(null);
  const categoryRevenueReturnFocusRef = useRef(null);
  const topSellingAssetCardRef = useRef(null);
  const topSellingAssetCloseButtonRef = useRef(null);
  const topSellingAssetTableScrollRef = useRef(null);
  const subscriptionSoldOrdersTableScrollRef = useRef(null);
  const categoryRevenueCloseButtonRef = useRef(null);
  const categoryRevenueDialogRef = useRef(null);
  const revenueDetailDialogRef = useRef(null);
  const revenueDetailCloseButtonRef = useRef(null);
  const revenueDetailCardRefs = useRef(new Map());
  const categoryRevenueRequestRef = useRef(0);
  const repeatPurchaseRequestRef = useRef(0);
  const customerAccountsRequestRef = useRef(0);
  const revenueDetailRequestRefs = useRef(new Map());
  const [analytics, setAnalytics] = useState(buildFallbackAnalytics);
  const [salesComparisonLoading, setSalesComparisonLoading] = useState(false);
  const [salesComparisonError, setSalesComparisonError] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(getIsDarkMode);
  const [filters, setFilters] = useState(getInitialAnalyticsFilters);
  const [topSellingAssetDateFilter, setTopSellingAssetDateFilter] = useState(() => ({
    range: filters.range,
    startDate: filters.startDate,
    endDate: filters.endDate
  }));
  const [topSellingAssetRows, setTopSellingAssetRows] = useState([]);
  const [topSellingAssetCurrencyBreakdown, setTopSellingAssetCurrencyBreakdown] = useState([]);
  const [topSellingAssetLoading, setTopSellingAssetLoading] = useState(false);
  const [topSellingAssetError, setTopSellingAssetError] = useState("");
  const [topSellingAssetExportStatus, setTopSellingAssetExportStatus] = useState("");
  const [topSellingAssetTableCanScroll, setTopSellingAssetTableCanScroll] = useState(false);
  const [topSellingAssetsDateRange, setTopSellingAssetsDateRange] = useState("");
  const [categoryRevenueDateFilter, setCategoryRevenueDateFilter] = useState(() => ({
    range: filters.range,
    startDate: filters.startDate,
    endDate: filters.endDate
  }));
  const [repeatPurchaseDateFilter, setRepeatPurchaseDateFilter] = useState(() => ({
    range: filters.range,
    startDate: filters.startDate,
    endDate: filters.endDate
  }));
  const [repeatPurchaseAnalytics, setRepeatPurchaseAnalytics] = useState(null);
  const [repeatPurchaseLoading, setRepeatPurchaseLoading] = useState(false);
  const [repeatPurchaseError, setRepeatPurchaseError] = useState("");
  const [repeatPurchaseExportStatus, setRepeatPurchaseExportStatus] = useState("");
  const [repeatPurchaseSort, setRepeatPurchaseSort] = useState({ key: "", direction: "ascending" });
  const [revenueDetailDateFilters, setRevenueDetailDateFilters] = useState(() => Object.fromEntries(
    REVENUE_DETAIL_DATE_FILTER_KEYS.map((key) => [key, {
      range: filters.range,
      startDate: filters.startDate,
      endDate: filters.endDate
    }])
  ));
  const [categoryRevenueAnalytics, setCategoryRevenueAnalytics] = useState(null);
  const [revenueDetailAnalyticsByKey, setRevenueDetailAnalyticsByKey] = useState({});
  const [categoryRevenueLoading, setCategoryRevenueLoading] = useState(false);
  const [revenueDetailLoadingByKey, setRevenueDetailLoadingByKey] = useState({});
  const [categoryRevenueError, setCategoryRevenueError] = useState("");
  const [revenueDetailErrorByKey, setRevenueDetailErrorByKey] = useState({});
  const [categoryRevenueExportStatus, setCategoryRevenueExportStatus] = useState("");
  const [revenueDetailExportStatus, setRevenueDetailExportStatus] = useState("");
  const [revenueDetailSort, setRevenueDetailSort] = useState({ currency: "", direction: "ascending" });
  const [exportStatus, setExportStatus] = useState("");
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [geoPage, setGeoPage] = useState(1);
  const [mapPosition, setMapPosition] = useState({ coordinates: [0, 0], zoom: 0 });
  const [focusedCountry, setFocusedCountry] = useState(null);
  const [provinceBoundary, setProvinceBoundary] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const readinessAttemptRef = useRef({ routeId: "", retryKey: -1 });
  const topSellingAssetRequestRef = useRef(0);
  const provinceBoundaryCacheRef = useRef(new Map());
  const wheelTargetCountryRef = useRef(null);

  const openCustomerAccountsModal = (scope, cardRef) => {
    customerAccountsReturnFocusRef.current = cardRef.current;
    setCustomerAccountsPage(1);
    setCustomerAccounts([]);
    setCustomerAccountsTotal(0);
    setCustomerAccountsError("");
    setCustomerAccountsSort({ key: "", direction: "ascending" });
    setCustomerAccountsScope(scope);
  };

  const closeCustomerAccountsModal = useCallback(() => {
    customerAccountsRequestRef.current += 1;
    setCustomerAccountsLoading(false);
    setCustomerAccountsScope(null);
    setCustomerAccountsPage(1);
    customerAccountsReturnFocusRef.current?.focus();
    customerAccountsReturnFocusRef.current = null;
  }, []);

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
    const dateFilter = {
      range: filters.range,
      startDate: filters.startDate,
      endDate: filters.endDate
    };
    categoryRevenueRequestRef.current += 1;
    for (const key of REVENUE_DETAIL_DATE_FILTER_KEYS) {
      revenueDetailRequestRefs.current.set(
        key,
        (revenueDetailRequestRefs.current.get(key) || 0) + 1
      );
    }
    setCategoryRevenueDateFilter(dateFilter);
    setRevenueDetailDateFilters(Object.fromEntries(
      REVENUE_DETAIL_DATE_FILTER_KEYS.map((key) => [key, dateFilter])
    ));
    setCategoryRevenueAnalytics(null);
    setRevenueDetailAnalyticsByKey({});
    setCategoryRevenueLoading(false);
    setRevenueDetailLoadingByKey({});
    setCategoryRevenueError("");
    setRevenueDetailErrorByKey({});
  }, [filters.range, filters.startDate, filters.endDate]);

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
      .then(async (res) => {
        if (!res.ok) {
          const message = await res.text();
          throw new Error(message || `CSV export failed (${res.status})`);
        }
        const contentType = String(res.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("text/csv")) {
          throw new Error("The server did not return a CSV file.");
        }
        return { blob: await res.blob(), disposition: res.headers.get("content-disposition") || "" };
      })
      .then(({ blob, disposition }) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
        a.download = filenameMatch?.[1] || `admin-analytics-${filters.range || "range"}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
        setExportStatus("CSV download started.");
      })
      .catch((err) => {
        console.error("Failed to export analytics CSV", err);
        setExportStatus("CSV export failed.");
        alert("Unable to export analytics CSV right now.");
      });
  };

  const selectAnalyticsSection = (section) => {
    setActiveSection(section);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(ANALYTICS_SECTION_STORAGE_KEY, section);
    }
  };

  useEffect(() => () => {
    if (typeof window !== "undefined" && !isAnalyticsRoutePath(window.location.pathname)) {
      window.sessionStorage.removeItem(ANALYTICS_SECTION_STORAGE_KEY);
    }
  }, []);

  const drillDown = (section) => {
    selectAnalyticsSection(section);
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
    setSalesComparisonLoading(false);
    setSalesComparisonError("");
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
            ["revenueLast60Minutes", "revenueLast24Hours", "lastWeekRevenue", "lastMonthRevenue", "currentQuarterRevenue", "lastQuarterRevenue"].includes(key)
            || (
              Object.prototype.hasOwnProperty.call(summaryData, key)
              && summaryData[key] !== undefined
              && Number.isFinite(Number(summaryData[key]))
            )
          ));
        const validSubscriptionMetrics = data?.subscriptionMetrics &&
          typeof data.subscriptionMetrics === "object" &&
          !Array.isArray(data.subscriptionMetrics) &&
          [
            "monthlyRecurringRevenue",
            "annualRecurringRevenue",
            "activeSubscriptions",
            "completedSubscriptions",
            "expiredSubscriptions",
            "subscriptionCancellations"
          ].every((key) => Number.isFinite(Number(data.subscriptionMetrics[key])));
        const validSubscriptionRunRateByCurrency = isValidSubscriptionRunRateByCurrency(data?.subscriptionRunRateByCurrency);
        const validSubscriptionPlanBreakdown = Array.isArray(data?.subscriptionPlanBreakdown) &&
          data.subscriptionPlanBreakdown.every((row) => (
            row &&
            typeof row.name === "string" &&
            typeof row.currency === "string" &&
            Number.isFinite(Number(row.orders)) &&
            Number.isFinite(Number(row.revenue)) &&
            Number.isFinite(Number(row.purchaseActivityCount)) &&
            Number.isFinite(Number(row.recordedPurchaseAmount))
          ));
        const validSubscriptionPlanCollectionDownloads = Array.isArray(data?.subscriptionPlanCollectionDownloads) &&
          data.subscriptionPlanCollectionDownloads.every((row) => (
            row &&
            typeof row.name === "string" &&
            typeof row.collection === "string" &&
            Number.isFinite(Number(row.downloads)) &&
            Array.isArray(row.estimatedValues) &&
            row.estimatedValues.every((value) => (
              value &&
              typeof value.currency === "string" &&
              Number.isFinite(Number(value.amount))
            ))
          ));
        const validHighestValueOrders = data?.highestValueOrders === undefined ||
          (Array.isArray(data.highestValueOrders) &&
            data.highestValueOrders.every((row) => (
              row &&
              typeof row.orderNumber === "string" &&
              typeof row.customerName === "string" &&
              typeof row.currency === "string" &&
              Number.isFinite(Number(row.amount)) &&
              Number.isFinite(Number(row.subtotal)) &&
              Number.isFinite(Number(row.discount)) &&
              Number.isFinite(Number(row.tax)) &&
              typeof row.paymentMethod === "string" &&
              typeof row.paymentGateway === "string" &&
              typeof row.orderStatus === "string" &&
              typeof row.paymentStatus === "string" &&
              Array.isArray(row.items) &&
              row.items.every((item) => (
                item &&
                typeof item.title === "string" &&
                Number.isFinite(Number(item.quantity)) &&
                Number.isFinite(Number(item.unitPrice)) &&
                Number.isFinite(Number(item.lineTotal)) &&
                typeof item.currency === "string"
              ))
            )));
        const validSubscriptionSoldOrders = data?.subscriptionSoldOrders === undefined ||
          (Array.isArray(data.subscriptionSoldOrders) &&
            data.subscriptionSoldOrders.every((row) => (
              row &&
              typeof row.orderNumber === "string" &&
              typeof row.customerName === "string" &&
              typeof row.planName === "string" &&
              typeof row.currency === "string" &&
              Number.isFinite(Number(row.amount)) &&
              Number.isFinite(Number(row.subtotal)) &&
              Number.isFinite(Number(row.discount)) &&
              Number.isFinite(Number(row.tax)) &&
              typeof row.subscriptionStatus === "string" &&
              typeof row.orderStatus === "string" &&
              typeof row.paymentStatus === "string"
            )));
        const validSubscriptionOrders = data?.subscriptionOrders === undefined ||
          (Array.isArray(data.subscriptionOrders) &&
            data.subscriptionOrders.every((row) => (
              row &&
              typeof row.orderNumber === "string" &&
              typeof row.customerName === "string" &&
              typeof row.planName === "string" &&
              typeof row.currency === "string" &&
              typeof row.subscriptionStatus === "string" &&
              typeof row.orderStatus === "string" &&
              typeof row.paymentStatus === "string" &&
              Number.isFinite(Number(row.amount)) &&
              Number.isFinite(Number(row.subtotal)) &&
              Number.isFinite(Number(row.discount)) &&
              Number.isFinite(Number(row.tax))
            )));
        const validSeries = Object.keys(fallback)
          .filter((key) => ![
            "summary",
            "periodOrderMetrics",
            "periodDateRanges",
            "selectedDateRange",
            "geographyDetails",
            "categoryOrderBreakdown",
            "categoryCurrencyBreakdown",
            "approvedAssetContributorBreakdown",
            "contributorCurrencyBreakdown",
            "assetCurrencyBreakdown",
            "currencyCollectionBreakdown",
            "collectionOrderBreakdown",
            "customerCurrencyBreakdown",
            "licenseCollectionBreakdown",
            "subscriptionMetrics",
            "subscriptionRunRateByCurrency",
            "subscriptionPlanBreakdown",
            "subscriptionPlanCollectionDownloads",
            "subscriptionSoldOrders",
            "subscriptionOrders",
            "highestValueOrders",
            "lowestValueOrders",
            "geographyCurrencyBreakdown",
            "geographyStateCurrencyBreakdown",
            "licenseCurrencyBreakdown",
            "gatewayCurrencyBreakdown",
            "couponCurrencyBreakdown"
          ].includes(key))
          .every((key) => Array.isArray(data?.[key]));
        const validCategoryCurrencyBreakdown = data?.categoryCurrencyBreakdown === undefined
          || Array.isArray(data.categoryCurrencyBreakdown);
        const validCategoryOrderBreakdown = data?.categoryOrderBreakdown === undefined
          || Array.isArray(data.categoryOrderBreakdown);
        const validCollectionOrderBreakdown = data?.collectionOrderBreakdown === undefined
          || Array.isArray(data.collectionOrderBreakdown);
        const validCustomerCurrencyBreakdown = data?.customerCurrencyBreakdown === undefined
          || Array.isArray(data.customerCurrencyBreakdown);
        const validApprovedAssetContributorBreakdown = data?.approvedAssetContributorBreakdown === undefined
          || (Array.isArray(data.approvedAssetContributorBreakdown) &&
            data.approvedAssetContributorBreakdown.every((row) => (
              row &&
              typeof row.name === "string" &&
              Number.isFinite(Number(row.value))
            )));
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
        const isValidOrderValueComparison = (order) => (
          order === undefined ||
          order === null ||
          (
            typeof order === "object" &&
            !Array.isArray(order) &&
            Number.isFinite(Number(order.amount)) &&
            typeof order.currency === "string"
          )
        );
        const isValidAverageOrderValueComparison = (values) => (
          values === undefined ||
          values === null ||
          (
            typeof values === "object" &&
            !Array.isArray(values) &&
            Object.entries(values).every(([currency, value]) => (
              /^[A-Z]{3}$/.test(currency) &&
              value &&
              typeof value === "object" &&
              !Array.isArray(value) &&
              Number.isFinite(Number(value.averageOrderValue)) &&
              Number.isFinite(Number(value.completedOrders)) &&
              Number(value.completedOrders) >= 0
            ))
          )
        );
        const validSalesComparison = data?.salesComparison === undefined || data.salesComparison === null || (
          typeof data.salesComparison === "object" &&
          !Array.isArray(data.salesComparison) &&
          (data.salesComparison.previousTotalOrders === null || Number.isFinite(Number(data.salesComparison.previousTotalOrders))) &&
          (data.salesComparison.previousNewCustomers === undefined ||
            data.salesComparison.previousNewCustomers === null ||
            Number.isFinite(Number(data.salesComparison.previousNewCustomers))) &&
          (data.salesComparison.previousAverageBasketSize === undefined ||
            data.salesComparison.previousAverageBasketSize === null ||
            Number.isFinite(Number(data.salesComparison.previousAverageBasketSize))) &&
          (data.salesComparison.previousRepeatPurchaseRate === undefined ||
            data.salesComparison.previousRepeatPurchaseRate === null ||
            Number.isFinite(Number(data.salesComparison.previousRepeatPurchaseRate))) &&
          isValidAverageOrderValueComparison(data.salesComparison.previousAverageOrderValueByCurrency) &&
          (data.salesComparison.previousSubscriptionOrderCount === undefined ||
            data.salesComparison.previousSubscriptionOrderCount === null ||
            Number.isFinite(Number(data.salesComparison.previousSubscriptionOrderCount))) &&
          isValidOrderValueComparison(data.salesComparison.previousHighestValueOrder) &&
          isValidOrderValueComparison(data.salesComparison.previousLowestValueOrder) &&
          data.salesComparison.previousDateRange &&
          typeof data.salesComparison.previousDateRange === "object" &&
          (data.salesComparison.previousDateRange.startDate === null || isValidDateInputValue(data.salesComparison.previousDateRange.startDate)) &&
          (data.salesComparison.previousDateRange.endDate === null || isValidDateInputValue(data.salesComparison.previousDateRange.endDate))
        );
        if (!validSummary || !validSubscriptionMetrics || !validSubscriptionRunRateByCurrency || !validSubscriptionPlanBreakdown || !validSubscriptionPlanCollectionDownloads || !validSubscriptionSoldOrders || !validSubscriptionOrders || !validHighestValueOrders || !validSeries || !validCategoryCurrencyBreakdown || !validCategoryOrderBreakdown || !validCollectionOrderBreakdown || !validCustomerCurrencyBreakdown || !validApprovedAssetContributorBreakdown || !validPeriodOrderMetrics || !validPeriodDateRanges || !validSelectedDateRange || !validSalesComparison) {
          throw new Error("Administrator analytics response was invalid.");
        }
        let salesComparisonData = data.salesComparison
          ? {
            previousTotalOrders: data.salesComparison.previousTotalOrders === null
              ? null
              : Number(data.salesComparison.previousTotalOrders),
            previousNewCustomers: data.salesComparison.previousNewCustomers === null ||
              data.salesComparison.previousNewCustomers === undefined
              ? null
              : Number(data.salesComparison.previousNewCustomers),
            previousAverageBasketSize: data.salesComparison.previousAverageBasketSize === null ||
              data.salesComparison.previousAverageBasketSize === undefined
              ? null
              : Number(data.salesComparison.previousAverageBasketSize),
            previousRepeatPurchaseRate: data.salesComparison.previousRepeatPurchaseRate === null ||
              data.salesComparison.previousRepeatPurchaseRate === undefined
              ? null
              : Number(data.salesComparison.previousRepeatPurchaseRate),
            previousAverageOrderValueByCurrency: data.salesComparison.previousAverageOrderValueByCurrency === null ||
              data.salesComparison.previousAverageOrderValueByCurrency === undefined
              ? null
              : Object.fromEntries(Object.entries(data.salesComparison.previousAverageOrderValueByCurrency).map(([currency, value]) => [
                currency.trim().toUpperCase(),
                {
                  averageOrderValue: Number(value.averageOrderValue),
                  completedOrders: Number(value.completedOrders)
                }
              ])),
            previousSubscriptionOrderCount: data.salesComparison.previousSubscriptionOrderCount === null ||
              data.salesComparison.previousSubscriptionOrderCount === undefined
              ? null
              : Number(data.salesComparison.previousSubscriptionOrderCount),
            previousHighestValueOrder: data.salesComparison.previousHighestValueOrder || null,
            previousLowestValueOrder: data.salesComparison.previousLowestValueOrder || null,
            previousDateRange: data.salesComparison.previousDateRange
          }
          : null;
        const previousDateRange = getPreviousComparisonDateRange(data.selectedDateRange, filters.range);
        const needsPreviousPeriodFetch = previousDateRange && (
          data.salesComparison === undefined ||
          data.salesComparison === null ||
          data.salesComparison.previousAverageBasketSize === undefined ||
          data.salesComparison.previousNewCustomers === undefined ||
          data.salesComparison.previousRepeatPurchaseRate === undefined ||
          data.salesComparison.previousAverageOrderValueByCurrency === undefined ||
          data.salesComparison.previousSubscriptionOrderCount === undefined ||
          data.salesComparison.previousHighestValueOrder === undefined ||
          data.salesComparison.previousLowestValueOrder === undefined
        );
        if (needsPreviousPeriodFetch) {
          setSalesComparisonLoading(true);
          const comparisonParams = new URLSearchParams({
            range: "custom",
            from: previousDateRange.startDate,
            to: previousDateRange.endDate
          });
          if (filters.region && filters.region !== "All") comparisonParams.append("region", filters.region);
          if (filters.segment && filters.segment !== "All") comparisonParams.append("segment", filters.segment);
          if (filters.gateway && filters.gateway !== "All") comparisonParams.append("gateway", filters.gateway);
          try {
            const comparisonResponse = await axios.get(
              `${API_BASE_URL}/admin/analytics/dashboard?${comparisonParams.toString()}`,
              { headers: token ? { Authorization: `Bearer ${token}` } : {} }
            );
            if (!active) return;
            const previousTotalOrders = Number(comparisonResponse?.data?.summary?.totalOrders);
            const previousNewCustomers = Number(comparisonResponse?.data?.summary?.newCustomers);
            const previousAverageBasketSize = Number(comparisonResponse?.data?.summary?.averageBasketSize);
            const previousRepeatPurchaseRate = Number(comparisonResponse?.data?.summary?.repeatPurchaseRate);
            const previousCurrencyMetrics = comparisonResponse?.data?.currencyRevenueMetrics;
            if (!Array.isArray(previousCurrencyMetrics) || !previousCurrencyMetrics.every((currency) => (
              currency &&
              typeof currency.name === "string" &&
              /^[A-Z]{3}$/.test(currency.name.trim().toUpperCase()) &&
              Number.isFinite(Number(currency.totalRevenue)) &&
              Number.isFinite(Number(currency.completedOrders)) &&
              Number(currency.completedOrders) >= 0
            ))) {
              throw new Error("Previous-period analytics response did not include valid currency revenue metrics.");
            }
            const previousAverageOrderValueByCurrency = Object.fromEntries(
              previousCurrencyMetrics.map((currency) => {
                const code = currency.name.trim().toUpperCase();
                const totalRevenue = Number(currency.totalRevenue);
                const completedOrders = Number(currency.completedOrders);
                return [
                  code,
                  {
                    averageOrderValue: completedOrders > 0
                      ? Number((totalRevenue / completedOrders).toFixed(2))
                      : 0,
                    completedOrders
                  }
                ];
              })
            );
            const previousSubscriptionOrderCount = Array.isArray(comparisonResponse?.data?.subscriptionSoldOrders)
              ? comparisonResponse.data.subscriptionSoldOrders.length
              : null;
            const previousOrders = Array.isArray(comparisonResponse?.data?.highestValueOrders)
              ? comparisonResponse.data.highestValueOrders
              : [];
            const previousHighestValueOrder = previousOrders.reduce((highest, order) => (
              !highest || Number(order.amount) > Number(highest.amount) ? {
                amount: Number(order.amount),
                currency: order.currency.trim().toUpperCase()
              } : highest
            ), null);
            const previousLowestValueOrderRow = getLowestValueOrders(previousOrders)[0];
            const previousLowestValueOrder = previousLowestValueOrderRow
              ? {
                amount: Number(previousLowestValueOrderRow.amount),
                currency: previousLowestValueOrderRow.currency.trim().toUpperCase()
              }
              : null;
            if (!Number.isFinite(previousTotalOrders) || previousTotalOrders < 0) {
              throw new Error("Previous-period analytics response did not include a valid order count.");
            }
            if (!Number.isFinite(previousNewCustomers) || previousNewCustomers < 0) {
              throw new Error("Previous-period analytics response did not include a valid new-customer count.");
            }
            if (!Number.isFinite(previousAverageBasketSize)) {
              throw new Error("Previous-period analytics response did not include a valid average basket size.");
            }
            if (!Number.isFinite(previousRepeatPurchaseRate)) {
              throw new Error("Previous-period analytics response did not include a valid repeat purchase rate.");
            }
            salesComparisonData = {
              previousTotalOrders,
              previousNewCustomers,
              previousAverageBasketSize,
              previousRepeatPurchaseRate,
              previousAverageOrderValueByCurrency,
              previousSubscriptionOrderCount,
              previousHighestValueOrder,
              previousLowestValueOrder,
              previousDateRange
            };
          } catch (comparisonError) {
            if (!active) return;
            console.error("Failed to load previous-period comparison.", comparisonError);
            setSalesComparisonError("Unable to load previous-period comparison.");
          } finally {
            if (active) setSalesComparisonLoading(false);
          }
        }
        const highestValueOrders = Array.isArray(data.highestValueOrders)
          ? data.highestValueOrders.map((row) => ({
            ...row,
            amount: Number(row.amount),
            subtotal: Number(row.subtotal),
            discount: Number(row.discount),
            tax: Number(row.tax),
            currency: row.currency.trim().toUpperCase(),
            items: row.items.map((item) => ({
              ...item,
              quantity: Number(item.quantity),
              unitPrice: Number(item.unitPrice),
              lineTotal: Number(item.lineTotal),
              currency: item.currency.trim().toUpperCase()
            }))
          }))
          : [];
        const subscriptionOrderRows = Array.isArray(data.subscriptionOrders)
          ? data.subscriptionOrders
          : data.subscriptionSoldOrders || [];
        const completedSubscriptionOrders = getCompletedSubscriptionOrders(
          data.subscriptionSoldOrders || subscriptionOrderRows
        ).map(normalizeSubscriptionOrder);
        setAnalytics({
          ...data,
          categoryOrderBreakdown: data.categoryOrderBreakdown || [],
          collectionOrderBreakdown: data.collectionOrderBreakdown || [],
          approvedAssetContributorBreakdown: Array.isArray(data.approvedAssetContributorBreakdown)
            ? data.approvedAssetContributorBreakdown.map((row) => ({ ...row, value: Number(row.value) }))
            : [],
          salesComparison: salesComparisonData,
          subscriptionMetrics: {
            monthlyRecurringRevenue: Number(data.subscriptionMetrics.monthlyRecurringRevenue),
            annualRecurringRevenue: Number(data.subscriptionMetrics.annualRecurringRevenue),
            activeSubscriptions: Number(data.subscriptionMetrics.activeSubscriptions),
            completedSubscriptions: Number(data.subscriptionMetrics.completedSubscriptions),
            expiredSubscriptions: Number(data.subscriptionMetrics.expiredSubscriptions),
            subscriptionCancellations: Number(data.subscriptionMetrics.subscriptionCancellations)
          },
          subscriptionRunRateByCurrency: data.subscriptionRunRateByCurrency.map((row) => ({
            ...row,
            name: row.name.trim().toUpperCase(),
            monthlyRecurringRevenue: Number(row.monthlyRecurringRevenue),
            annualRecurringRevenue: Number(row.annualRecurringRevenue),
            selectedRangeMonthlyRecurringRevenue: Number(row.selectedRangeMonthlyRecurringRevenue),
            selectedRangeAnnualRecurringRevenue: Number(row.selectedRangeAnnualRecurringRevenue)
          })),
          subscriptionPlanBreakdown: data.subscriptionPlanBreakdown.map((row) => ({
            ...row,
            name: row.name.trim() || "Unknown",
            currency: row.currency.trim().toUpperCase(),
            orders: Number(row.orders),
            revenue: Number(row.revenue),
            purchaseActivityCount: Number(row.purchaseActivityCount),
            recordedPurchaseAmount: Number(row.recordedPurchaseAmount)
          })),
          subscriptionPlanCollectionDownloads: data.subscriptionPlanCollectionDownloads.map((row) => ({
            ...row,
            name: row.name.trim() || "Unknown",
            collection: row.collection.trim() || "Other / Unassigned",
            downloads: Number(row.downloads),
            estimatedValues: row.estimatedValues.map((value) => ({
              currency: value.currency.trim().toUpperCase(),
              amount: Number(value.amount)
            }))
          })),
          subscriptionSoldOrders: completedSubscriptionOrders,
          subscriptionOrders: subscriptionOrderRows.map(normalizeSubscriptionOrder),
          highestValueOrders,
          lowestValueOrders: getLowestValueOrders(highestValueOrders),
          categoryCurrencyBreakdown: Array.isArray(data.categoryCurrencyBreakdown)
            ? data.categoryCurrencyBreakdown
            : null,
          contributorCurrencyBreakdown: Array.isArray(data.contributorCurrencyBreakdown) ? data.contributorCurrencyBreakdown : [],
          assetCurrencyBreakdown: Array.isArray(data.assetCurrencyBreakdown) ? data.assetCurrencyBreakdown : [],
          currencyCollectionBreakdown: Array.isArray(data.currencyCollectionBreakdown) ? data.currencyCollectionBreakdown : [],
          customerCurrencyBreakdown: Array.isArray(data.customerCurrencyBreakdown)
            ? data.customerCurrencyBreakdown
            : null,
          licenseCollectionBreakdown: Array.isArray(data.licenseCollectionBreakdown) ? data.licenseCollectionBreakdown : [],
          geographyCurrencyBreakdown: Array.isArray(data.geographyCurrencyBreakdown) ? data.geographyCurrencyBreakdown : [],
          geographyStateCurrencyBreakdown: Array.isArray(data.geographyStateCurrencyBreakdown) ? data.geographyStateCurrencyBreakdown : [],
          licenseCurrencyBreakdown: Array.isArray(data.licenseCurrencyBreakdown) ? data.licenseCurrencyBreakdown : [],
          gatewayCurrencyBreakdown: Array.isArray(data.gatewayCurrencyBreakdown) ? data.gatewayCurrencyBreakdown : [],
          couponCurrencyBreakdown: Array.isArray(data.couponCurrencyBreakdown) ? data.couponCurrencyBreakdown : []
        });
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

  useEffect(() => {
    if (!customerAccountsScope) return undefined;

    const requestId = customerAccountsRequestRef.current + 1;
    customerAccountsRequestRef.current = requestId;
    let active = true;
    const isCustomRange = filters.range === "custom" && customerAccountsScope !== "total";
    const customRangeInvalid = isCustomRange && (
      !isValidDateInputValue(filters.startDate) ||
      !isValidDateInputValue(filters.endDate) ||
      filters.startDate > filters.endDate
    );
    if (customRangeInvalid) {
      setCustomerAccounts([]);
      setCustomerAccountsTotal(0);
      setCustomerAccountsError("Choose a valid From and To date to view customer accounts.");
      setCustomerAccountsLoading(false);
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({
      scope: customerAccountsScope,
      range: filters.range,
      page: String(customerAccountsPage)
    });
    if (isCustomRange) {
      params.append("from", filters.startDate);
      params.append("to", filters.endDate);
    }

    const loadCustomerAccounts = async () => {
      setCustomerAccountsLoading(true);
      setCustomerAccountsError("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/customer-accounts?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!active || requestId !== customerAccountsRequestRef.current) return;
        const data = response?.data;
        if (
          !Array.isArray(data?.customers) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages))
        ) {
          throw new Error("Customer account response was invalid.");
        }
        setCustomerAccounts(data.customers);
        setCustomerAccountsTotal(Number(data.total));
        setCustomerAccountsTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== customerAccountsRequestRef.current) return;
        console.error("Failed to load customer account details.", requestError);
        setCustomerAccounts([]);
        setCustomerAccountsTotal(0);
        setCustomerAccountsError("Unable to load customer account details. Please try again.");
      } finally {
        if (active && requestId === customerAccountsRequestRef.current) setCustomerAccountsLoading(false);
      }
    };

    loadCustomerAccounts();
    return () => {
      active = false;
    };
  }, [customerAccountsPage, customerAccountsScope, filters.endDate, filters.range, filters.startDate]);

  useEffect(() => {
    if (!customerAccountsScope) return undefined;

    customerAccountsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCustomerAccountsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeCustomerAccountsModal, customerAccountsScope]);

  useEffect(() => {
    if (isTopSellingAssetModalOpen && topSellingAssetTableScrollRef.current) {
      topSellingAssetTableScrollRef.current.scrollLeft = 0;
    }
  }, [isTopSellingAssetModalOpen, topSellingAssetDateFilter]);

  useEffect(() => {
    if (!isTopSellingAssetModalOpen) return undefined;

    const requestId = topSellingAssetRequestRef.current + 1;
    topSellingAssetRequestRef.current = requestId;
    let active = true;
    const customRangeInvalid = topSellingAssetDateFilter.range === "custom" && (
      !isValidDateInputValue(topSellingAssetDateFilter.startDate) ||
      !isValidDateInputValue(topSellingAssetDateFilter.endDate) ||
      topSellingAssetDateFilter.startDate > topSellingAssetDateFilter.endDate
    );
    if (customRangeInvalid) {
      setTopSellingAssetRows([]);
      setTopSellingAssetCurrencyBreakdown([]);
      setTopSellingAssetLoading(false);
      setTopSellingAssetError("");
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({ range: topSellingAssetDateFilter.range });
    if (topSellingAssetDateFilter.range === "custom") {
      params.append("from", topSellingAssetDateFilter.startDate);
      params.append("to", topSellingAssetDateFilter.endDate);
    }
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);

    const loadTopSellingAssets = async () => {
      setTopSellingAssetLoading(true);
      setTopSellingAssetError("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!active || requestId !== topSellingAssetRequestRef.current) return;
        if (!Array.isArray(response?.data?.assetBreakdown)) {
          throw new Error("Top-selling asset response was invalid.");
        }
        if (!Array.isArray(response.data.assetCurrencyBreakdown)) {
          throw new Error("Top-selling asset currency response was invalid.");
        }
        setTopSellingAssetRows(response.data.assetBreakdown);
        setTopSellingAssetCurrencyBreakdown(response.data.assetCurrencyBreakdown);
        const responseRange = response.data.selectedDateRange;
        setTopSellingAssetsDateRange(
          formatAnalyticsDateRange(responseRange) ||
          formatAnalyticsDateRange(topSellingAssetDateFilter) ||
          ANALYTICS_DATE_RANGES.find((range) => range.value === topSellingAssetDateFilter.range)?.label ||
          "Selected range"
        );
      } catch (requestError) {
        if (!active || requestId !== topSellingAssetRequestRef.current) return;
        console.error("Failed to load top-selling assets for the selected date range.", requestError);
        setTopSellingAssetRows([]);
        setTopSellingAssetCurrencyBreakdown([]);
        setTopSellingAssetError("Unable to load top-selling assets for this date range. Please try again.");
      } finally {
        if (active && requestId === topSellingAssetRequestRef.current) setTopSellingAssetLoading(false);
      }
    };

    loadTopSellingAssets();
    return () => {
      active = false;
    };
  }, [filters.gateway, filters.region, filters.segment, isTopSellingAssetModalOpen, topSellingAssetDateFilter]);

  useEffect(() => {
    const scroller = topSellingAssetTableScrollRef.current;
    if (!isTopSellingAssetModalOpen || !scroller) {
      setTopSellingAssetTableCanScroll(false);
      return undefined;
    }

    const updateScrollControls = () => {
      setTopSellingAssetTableCanScroll(scroller.scrollWidth > scroller.clientWidth + 1);
    };
    updateScrollControls();
    const resizeObserver = window.ResizeObserver ? new window.ResizeObserver(updateScrollControls) : null;
    resizeObserver?.observe(scroller);
    window.addEventListener("resize", updateScrollControls);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateScrollControls);
    };
  }, [
    isTopSellingAssetModalOpen,
    topSellingAssetError,
    topSellingAssetLimit,
    topSellingAssetLoading,
    topSellingAssetRows,
    topSellingAssetCurrencyBreakdown
  ]);

  const summary = analytics.summary || {};
  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;
  const currentDateLabel = formatAnalyticsDateRange(analytics.periodDateRanges?.todaysRevenue);
  const exportDisabled = loading || (filters.range === "custom" && (isCustomRangeInvalid || isCustomRangeOutOfOrder));
  const salesComparison = analytics.salesComparison;
  const previousTotalOrders = salesComparison?.previousTotalOrders;
  const salesTrendSubtitle = previousTotalOrders === null || previousTotalOrders === undefined
    ? salesComparisonLoading
      ? "Loading the preceding period comparison"
      : salesComparisonError || "No comparison for Lifetime or open-ended custom ranges"
    : `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange) || "the previous period"}`;
  const salesComparisonIndicator = previousTotalOrders === null || previousTotalOrders === undefined
    ? {
      label: salesComparisonLoading ? "…" : salesComparisonError ? "Unavailable" : "N/A",
      color: salesComparisonError ? theme.error : theme.muted,
      ariaLabel: salesComparisonLoading
        ? "Loading the previous-period comparison"
        : salesComparisonError || "No comparable previous period is available for this date range"
    }
    : (() => {
      const current = Number(summary.totalOrders || 0);
      const previous = Number(previousTotalOrders);
      if (current === previous) {
        return {
          label: "→ 0.00%",
          color: theme.muted,
          ariaLabel: `No change from the previous period (${previous} orders)`
        };
      }
      if (previous === 0) {
        return {
          label: "↑ New",
          color: "#16a34a",
          ariaLabel: `Growth from zero to ${current} orders; percentage change is not defined`
        };
      }
      const percentage = ((current - previous) / previous) * 100;
      const isGrowth = percentage > 0;
      return {
        label: `${isGrowth ? "↑" : "↓"} ${Math.abs(percentage).toFixed(2)}%`,
        color: isGrowth ? "#16a34a" : "#dc2626",
        ariaLabel: `${isGrowth ? "Growth" : "Decline"} of ${Math.abs(percentage).toFixed(2)}% from ${previous} orders`
      };
    })();
  const previousAverageBasketSize = salesComparison?.previousAverageBasketSize;
  const averageBasketSizeComparisonIndicator = previousAverageBasketSize === null || previousAverageBasketSize === undefined
    ? {
      label: salesComparisonLoading ? "…" : salesComparisonError ? "Unavailable" : "N/A",
      color: salesComparisonError ? theme.error : theme.muted,
      ariaLabel: salesComparisonLoading
        ? "Loading the previous-period average basket size comparison"
        : salesComparisonError || "No comparable previous period is available for this date range"
    }
    : (() => {
      const current = Number(summary.averageBasketSize || 0);
      const previous = Number(previousAverageBasketSize);
      if (!Number.isFinite(previous)) {
        return {
          label: "Unavailable",
          color: theme.error,
          ariaLabel: "Previous-period average basket size is unavailable"
        };
      }
      if (current === previous) {
        return {
          label: "→ 0.00%",
          color: theme.muted,
          ariaLabel: `No change from the previous period (${previous.toFixed(2)} items)`
        };
      }
      if (previous === 0) {
        return {
          label: "↑ New",
          color: "#16a34a",
          ariaLabel: `Growth from zero to ${current.toFixed(2)} items; percentage change is not defined`
        };
      }
      const percentage = ((current - previous) / previous) * 100;
      const isGrowth = percentage > 0;
      return {
        label: `${isGrowth ? "↑" : "↓"} ${Math.abs(percentage).toFixed(2)}%`,
        color: isGrowth ? "#16a34a" : "#dc2626",
        ariaLabel: `${isGrowth ? "Growth" : "Decline"} of ${Math.abs(percentage).toFixed(2)}% from ${previous.toFixed(2)} items`
      };
    })();

  const hasComparableSalesRange = Boolean(
    salesComparison?.previousDateRange?.startDate &&
    salesComparison?.previousDateRange?.endDate
  );
  const getRangeComparisonIndicator = ({
    current,
    previous,
    metric,
    hasCurrentValue = true,
    currentCurrency,
    previousCurrency,
    precision = 2
  }) => {
    if (!hasComparableSalesRange) {
      return {
        label: salesComparisonLoading ? "…" : salesComparisonError ? "Unavailable" : "N/A",
        color: salesComparisonError ? theme.error : theme.muted,
        ariaLabel: salesComparisonLoading
          ? `Loading the previous-period ${metric} comparison`
          : salesComparisonError || `No comparable previous period is available for ${metric}`
      };
    }
    if ((salesComparisonLoading || salesComparisonError) && (previous === null || previous === undefined)) {
      return {
        label: salesComparisonLoading ? "…" : "Unavailable",
        color: salesComparisonError ? theme.error : theme.muted,
        ariaLabel: salesComparisonLoading
          ? `Loading the previous-period ${metric} comparison`
          : salesComparisonError
      };
    }
    if (!hasCurrentValue) {
      return {
        label: "N/A",
        color: theme.muted,
        ariaLabel: `No current ${metric} is available to compare`
      };
    }
    if (previous === null || previous === undefined) {
      return {
        label: "↑ New",
        color: "#16a34a",
        ariaLabel: `New ${metric} in the current period; no previous-period value is available`
      };
    }
    const currentValue = Number(current);
    const previousValue = Number(previous);
    if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue)) {
      return {
        label: "Unavailable",
        color: theme.error,
        ariaLabel: `A valid previous-period ${metric} value is unavailable`
      };
    }
    if (
      currentCurrency &&
      previousCurrency &&
      currentCurrency.trim().toUpperCase() !== previousCurrency.trim().toUpperCase()
    ) {
      return {
        label: "N/A",
        color: theme.muted,
        ariaLabel: `Cannot compare ${metric} across different currencies (${currentCurrency} and ${previousCurrency})`
      };
    }
    const formatMetricValue = (value) => currentCurrency
      ? `${currentCurrency.toUpperCase()} ${value.toFixed(precision)}`
      : `${value.toFixed(precision)} ${metric}`;
    if (currentValue === previousValue) {
      return {
        label: "→ 0.00%",
        color: theme.muted,
        ariaLabel: `No change from the previous period (${formatMetricValue(previousValue)})`
      };
    }
    if (previousValue === 0) {
      return {
        label: "↑ New",
        color: "#16a34a",
        ariaLabel: `Growth from zero to ${formatMetricValue(currentValue)}; percentage change is not defined`
      };
    }
    const percentage = ((currentValue - previousValue) / previousValue) * 100;
    const isGrowth = percentage > 0;
    return {
      label: `${isGrowth ? "↑" : "↓"} ${Math.abs(percentage).toFixed(2)}%`,
      color: isGrowth ? "#16a34a" : "#dc2626",
      ariaLabel: `${isGrowth ? "Growth" : "Decline"} of ${Math.abs(percentage).toFixed(2)}% from ${formatMetricValue(previousValue)}`
    };
  };
  const currentSubscriptionOrderCount = analytics.subscriptionSoldOrders?.length || 0;
  const subscriptionOrdersComparisonIndicator = getRangeComparisonIndicator({
    current: currentSubscriptionOrderCount,
    previous: salesComparison?.previousSubscriptionOrderCount,
    metric: "subscription orders",
    precision: 0
  });
  const repeatPurchaseRateComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.repeatPurchaseRate || 0),
    previous: salesComparison?.previousRepeatPurchaseRate,
    metric: "repeat purchase rate"
  });
  const customerGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.newCustomers || 0),
    previous: salesComparison?.previousNewCustomers,
    metric: "new customers",
    precision: 2
  });
  const currentHighestValueOrder = analytics.highestValueOrders?.[0] || null;
  const currentHighestValueAmount = Number(
    currentHighestValueOrder?.amount ?? summary.largestOrderValue ?? 0
  );
  const highestValueOrdersComparisonIndicator = getRangeComparisonIndicator({
    current: currentHighestValueAmount,
    previous: salesComparison?.previousHighestValueOrder?.amount,
    metric: "highest order value",
    hasCurrentValue: Boolean(currentHighestValueOrder) || currentHighestValueAmount > 0,
    currentCurrency: currentHighestValueOrder?.currency || "INR",
    previousCurrency: salesComparison?.previousHighestValueOrder?.currency
  });
  const currentLowestValueOrder = analytics.lowestValueOrders?.[0] || null;
  const lowestValueOrdersComparisonIndicator = getRangeComparisonIndicator({
    current: Number(currentLowestValueOrder?.amount || 0),
    previous: salesComparison?.previousLowestValueOrder?.amount,
    metric: "lowest order value",
    hasCurrentValue: Boolean(currentLowestValueOrder),
    currentCurrency: currentLowestValueOrder?.currency,
    previousCurrency: salesComparison?.previousLowestValueOrder?.currency
  });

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
          {trend ? <div style={{ flexShrink: 0, fontSize: "0.78rem", color: trendColor, fontWeight: 700, whiteSpace: "nowrap" }}><AnimatedAnalyticsValue value={trend} style={{ color: trendColor }} /></div> : null}
        </div>
        <div style={{ fontSize: "1.55rem", fontWeight: 700, color: theme.text, lineHeight: 1.1 }}><AnimatedAnalyticsValue value={value} /></div>
        <div style={{ fontSize: "0.84rem", color: theme.notice, marginTop: "8px" }}>{subtitle}</div>
      </div>
    </div>
  );

  const renderCurrencyRunRateCard = (title, currencyValues, subtitle) => (
    <div
      key={title}
      className="gfx-analytics__kpi"
      style={{
        gridColumn: "1 / -1",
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
        <div style={{ fontSize: "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: "0.16em", marginBottom: "10px" }}>{title}</div>
        <div
          aria-label={`${title} by currency`}
          className="gfx-analytics__currency-totals"
          role="list"
          style={{ display: "flex", flexWrap: "nowrap", gap: "18px", overflowX: "auto", overscrollBehaviorX: "contain", paddingBottom: "4px" }}
        >
          {currencyValues.map(({ code, amount }) => (
            <div
              key={code}
              role="listitem"
              aria-label={`${code} ${title.toLowerCase()}`}
              style={{ display: "flex", alignItems: "baseline", gap: "6px", flex: "0 0 auto", whiteSpace: "nowrap" }}
            >
              <span style={{ color: theme.muted, fontSize: "0.82rem" }}>{code}</span>
              <strong style={{ color: theme.text, fontSize: "1.1rem" }}><AnimatedAnalyticsValue value={formatCurrencyByCode(amount, code, "narrowSymbol")} /></strong>
            </div>
          ))}
          {!currencyValues.length ? <div style={{ color: theme.muted, fontSize: "0.84rem" }}>No active currencies configured.</div> : null}
        </div>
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
        className="gfx-analytics__kpi gfx-analytics__formula-kpi gfx-analytics__clv-card"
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
          cursor: "pointer",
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
                    <span style={{ color: theme.text, fontSize: "1rem", fontWeight: 700 }}><AnimatedAnalyticsValue value={`${formattedValue.symbol}${formattedValue.amount}`} /></span>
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
    const lifetimeValues = currencyMetrics
      .map((currency) => formatCurrencyByCode(
        Number(currency.customerLifetimeValue || 0),
        currency.code
      ))
      .join(" ");

    return (
      <div
        key="Customer Lifetime Value"
        ref={customerLifetimeValueCardRef}
        className="gfx-analytics__kpi gfx-analytics__formula-kpi"
        aria-describedby="clv-formula-tooltip"
        tabIndex={0}
        role="button"
        aria-haspopup="dialog"
        aria-expanded={isCustomerLifetimeValueModalOpen}
        aria-label="Customer Lifetime Value. Show formula details."
        onClick={() => setIsCustomerLifetimeValueModalOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setIsCustomerLifetimeValueModalOpen(true);
          }
        }}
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
            <div
              role="list"
              aria-label="Customer lifetime value by currency"
              style={{ minHeight: "24px", display: "grid", gridTemplateColumns: `repeat(${Math.max(currencyMetrics.length, 1)}, minmax(0, 1fr))`, gap: "8px", alignItems: "center", lineHeight: "20px" }}
            >
              {currencyMetrics.length ? currencyMetrics.map((currency) => (
                <span
                  key={currency.code}
                  role="listitem"
                  aria-label={`${currency.code} customer lifetime value`}
                  style={{ color: theme.text, fontSize: "1rem", fontWeight: 700, textAlign: "center", whiteSpace: "nowrap" }}
                >
                  <AnimatedAnalyticsValue value={formatCurrencyByCode(Number(currency.customerLifetimeValue || 0), currency.code)} />
                </span>
              )) : (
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

  const closeCustomerLifetimeValueModal = () => {
    setIsCustomerLifetimeValueModalOpen(false);
    customerLifetimeValueCardRef.current?.focus();
  };

  const renderCustomerLifetimeValueModal = () => {
    if (!isCustomerLifetimeValueModalOpen) return null;
    const currencyMetrics = (analytics.customerLifetimeMetrics || [])
      .map((currency) => ({
        ...currency,
        code: String(currency.name || "").trim().toUpperCase()
      }))
      .filter((currency) => /^[A-Z]{3}$/.test(currency.code));

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeCustomerLifetimeValueModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-lifetime-value-modal-title"
          style={{ width: "min(980px, 100%)", maxHeight: "min(680px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div>
              <span style={{ color: theme.accent, fontSize: "0.68rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>Customer insights</span>
              <h2 id="customer-lifetime-value-modal-title" style={{ margin: "6px 0", fontSize: "1.25rem" }}>Customer Lifetime Value details</h2>
              <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>Currency-wise lifetime revenue, order frequency, lifespan, and formula contribution.</p>
            </div>
            <button
              ref={customerLifetimeValueCloseButtonRef}
              type="button"
              aria-label="Close Customer Lifetime Value details"
              onClick={closeCustomerLifetimeValueModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", width: "36px", height: "36px", background: theme.surface, color: theme.text, cursor: "pointer" }}
            >×</button>
          </div>
          <div style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "12px", background: theme.surfaceAlt, color: theme.muted, fontSize: "0.84rem" }}>
              CLV = AOV × F × T; AOV = lifetime revenue ÷ lifetime orders; F = lifetime orders ÷ unique buyers ÷ average lifespan; T = average lifespan in years.
            </div>
            <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto" }}>
              <table aria-label="Customer Lifetime Value formula by currency" style={{ width: "100%", minWidth: "900px", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr>
                    {["Currency", "Lifetime Revenue", "Lifetime Orders", "Unique Customers", "AOV", "Frequency (F)", "Lifespan Years (T)", "CLV", "Formula"].map((label, index, labels) => (
                      <th key={label} scope="col" style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: index < labels.length - 1 ? `1px solid ${theme.border}` : "0", color: theme.muted, background: theme.surfaceAlt, fontSize: "0.72rem", textTransform: "uppercase", whiteSpace: "nowrap" }}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {currencyMetrics.map((currency) => {
                    const code = currency.code;
                    const revenue = Number(currency.lifetimeRevenue || 0);
                    const orders = Number(currency.lifetimeOrders || 0);
                    const customers = Number(currency.lifetimeUniqueCustomers || 0);
                    const lifespan = Number(currency.averageLifespanYears || 0);
                    const aov = orders > 0 ? revenue / orders : 0;
                    const frequency = customers > 0 && lifespan > 0 ? orders / customers / lifespan : customers > 0 ? orders / customers : 0;
                    const clv = Number(currency.customerLifetimeValue || 0);
                    return (
                      <tr key={code}>
                        <th scope="row" style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{code}</th>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatCurrencyByCode(revenue, code)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(orders)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(customers)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatCurrencyByCode(aov, code)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{frequency.toFixed(4)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{lifespan.toFixed(2)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(clv, code)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatCurrencyByCode(aov, code)} × {frequency.toFixed(4)} × {lifespan.toFixed(2)} = {formatCurrencyByCode(clv, code)}</td>
                      </tr>
                    );
                  })}
                  {!currencyMetrics.length ? (
                    <tr><td colSpan="9" style={{ padding: "18px 12px", color: theme.muted }}>No lifetime currency data available.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderMetricCard = (title, value, subtitle, controls = null, currencyValues = null, onClick = null, expanded = false, cardRef = undefined, currencyValuesLayout = "grid", trend = null, trendColor = theme.accent, trendAriaLabel = "", details = null, valueColor = null, valueItems = null) => (
    <div
      key={title}
      className={`gfx-analytics__metric-card${currencyValues ? " gfx-analytics__metric-card--currency" : ""}${onClick ? " gfx-analytics__metric-card--interactive" : ""}${title === "Customer Lifetime Value" ? " gfx-analytics__clv-metric" : ""}`}
      ref={cardRef || (title === "Revenue by Category" ? categoryRevenueCardRef : undefined)}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-expanded={onClick ? expanded : undefined}
      aria-haspopup={onClick ? "dialog" : undefined}
      aria-label={onClick
        ? title === "Revenue by Category"
          ? `${title}. ${expanded ? "Hide" : "Show"} revenue for all categories.`
          : ["New Customers", "Total Customers", "Old Customers"].includes(title)
            ? `${title}. ${expanded ? "Hide" : "Show"} customer account details.`
          : title === "Top Categories"
            ? `${title}. ${expanded ? "Hide" : "Show"} category details.`
          : title === "Top Collections"
            ? `${title}. ${expanded ? "Hide" : "Show"} collection details.`
          : title === "Top Contributors"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor details.`
          : title === "Top Customers"
            ? `${title}. ${expanded ? "Hide" : "Show"} customer details.`
          : title === "Highest Value Orders"
            ? `${title}. ${expanded ? "Hide" : "Show"} order details.`
          : title === "Lowest Value Orders"
            ? `${title}. ${expanded ? "Hide" : "Show"} order details.`
          : title === "Subscription orders"
            ? `${title}. ${expanded ? "Hide" : "Show"} subscription order details.`
          : title === "Repeat Purchase Rate"
            ? `${title}. ${expanded ? "Hide" : "Show"} repeat customer details.`
          : title === "Returning Customers"
            ? `${title}. ${expanded ? "Hide" : "Show"} repeat customer details.`
          : title === "Purchase Frequency"
            ? `${title}. ${expanded ? "Hide" : "Show"} customer frequency formula.`
          : title === "Customer Lifetime Value"
            ? `${title}. ${expanded ? "Hide" : "Show"} formula details.`
          : title === "Top Selling Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} asset details.`
          : `${title}. ${expanded ? "Hide" : "Show"} revenue details.`
        : undefined}
      onClick={onClick || undefined}
      onKeyDown={onClick ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      style={{
        padding: "16px",
        borderRadius: "18px",
        border: `1px solid ${theme.border}`,
        background: theme.surface,
        boxShadow: theme.shadow,
        display: "flex",
        flexDirection: "column",
        gap: details ? "4px" : currencyValuesLayout === "compact-trend" ? "4px" : "8px",
        ...(onClick ? { cursor: "pointer" } : {}),
        ...((currencyValues || details) ? {
          height: "125px",
          padding: details ? "10px 12px" : currencyValuesLayout === "compact-trend" ? "12px" : "16px",
          boxSizing: "border-box",
          overflow: "hidden"
        } : {})
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
        <div style={{ flex: "1 1 auto", minWidth: 0, fontSize: currencyValues ? "0.68rem" : "0.8rem", color: theme.muted, textTransform: "uppercase", letterSpacing: currencyValues ? "0.08em" : "0.16em" }}>{title}</div>
        {controls ? <div style={{ flexShrink: 0, marginLeft: "auto" }}>{controls}</div> : null}
        {trend ? <div aria-label={trendAriaLabel} title={trendAriaLabel} style={{ flexShrink: 0, color: trendColor, fontSize: "0.82rem", fontWeight: 700, whiteSpace: "nowrap" }}><AnimatedAnalyticsValue value={trend} style={{ color: trendColor }} /></div> : null}
      </div>
      {currencyValues ? (
        <div
          aria-label={`${title} currency totals`}
          className="gfx-analytics__currency-totals"
          role="list"
          style={currencyValuesLayout === "horizontal"
            ? { minHeight: 0, flex: "1 1 auto", overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", paddingBottom: "4px", display: "flex", flexWrap: "nowrap", alignItems: "center", gap: "18px" }
            : currencyValuesLayout === "compact-trend"
              ? { minHeight: 0, flex: "1 1 auto", overflowY: "auto", overscrollBehavior: "contain", paddingRight: "2px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", rowGap: "3px" }
            : { maxHeight: "132px", minHeight: 0, flex: "1 1 auto", overflowY: "scroll", overscrollBehavior: "contain", paddingRight: "4px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", alignContent: "start", columnGap: currencyValuesLayout === "compact-trend" ? "6px" : "10px", rowGap: currencyValuesLayout === "compact-trend" ? "4px" : "2px" }}
        >
          {currencyValues.map(({ code, amount, trend, trendColor = theme.accent, trendAriaLabel = "" }, index) => (
            <div
              key={code}
              role="listitem"
              style={currencyValuesLayout === "compact-trend"
                ? { display: "flex", alignItems: "center", gap: "5px", minWidth: 0, padding: "2px 6px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.text, fontSize: "0.72rem", lineHeight: 1.15, whiteSpace: "nowrap" }
                : trend
                ? { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gridTemplateRows: "auto auto", alignItems: "center", columnGap: "4px", rowGap: "1px", minWidth: 0, padding: 0, color: theme.text, fontSize: "0.78rem", lineHeight: 1.2, whiteSpace: "nowrap" }
                : { display: "flex", alignItems: "center", justifyContent: index % 2 === 0 ? "flex-start" : "flex-end", gap: "4px", minWidth: 0, flex: currencyValuesLayout === "horizontal" ? "0 0 auto" : undefined, padding: 0, color: theme.text, fontSize: "0.78rem", lineHeight: 1.2, whiteSpace: "nowrap" }}
            >
              <span style={{ color: theme.muted, fontSize: currencyValuesLayout === "compact-trend" ? "0.68rem" : undefined, gridColumn: trend && currencyValuesLayout !== "compact-trend" ? "1" : undefined }}>{code}</span>
              <strong style={{ overflow: "hidden", textOverflow: "ellipsis", fontSize: currencyValuesLayout === "compact-trend" ? "0.76rem" : undefined, gridColumn: trend && currencyValuesLayout !== "compact-trend" ? "2" : undefined, justifySelf: trend && currencyValuesLayout !== "compact-trend" ? "end" : undefined }}>
                <AnimatedAnalyticsValue value={formatCurrencyByCode(amount, code, "narrowSymbol")} />
              </strong>
              {trend ? (
                <span
                  aria-label={trendAriaLabel}
                  title={trendAriaLabel}
                  style={{
                    gridColumn: "1 / -1",
                    marginLeft: currencyValuesLayout === "compact-trend" ? "auto" : undefined,
                    justifySelf: currencyValuesLayout === "compact-trend" ? "start" : undefined,
                    padding: currencyValuesLayout === "compact-trend" ? "2px 5px" : undefined,
                    borderRadius: currencyValuesLayout === "compact-trend" ? "999px" : undefined,
                    background: currencyValuesLayout === "compact-trend"
                      ? trendColor === "#16a34a"
                        ? "rgba(22, 163, 74, 0.10)"
                        : trendColor === "#dc2626"
                          ? "rgba(220, 38, 38, 0.10)"
                          : theme.surface
                      : undefined,
                    color: trendColor,
                    fontSize: currencyValuesLayout === "compact-trend" ? "0.62rem" : "0.68rem",
                    fontWeight: 700,
                    lineHeight: 1
                  }}
                >
                  <AnimatedAnalyticsValue value={trend} style={{ color: trendColor }} />
                </span>
              ) : null}
            </div>
          ))}
          {!currencyValues.length ? <div style={{ color: theme.muted, fontSize: "0.84rem" }}>No active currencies</div> : null}
        </div>
      ) : valueItems?.length ? (
        <div
          role="list"
          aria-label={`${title} by currency`}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${valueItems.length}, minmax(0, 1fr))`,
            alignItems: "center",
            gap: "10px",
            width: "100%",
            minWidth: 0,
            lineHeight: 1.1
          }}
        >
          {valueItems.map((item) => (
            <div
              key={item.code}
              role="listitem"
              aria-label={`${item.code} ${title}`}
              style={{
                minWidth: 0,
                textAlign: "center",
                fontSize: "1.15rem",
                lineHeight: 1.1,
                fontWeight: 700,
                color: theme.text,
                whiteSpace: "nowrap"
              }}
            >
              <AnimatedAnalyticsValue value={item.value} style={{ color: theme.text }} />
            </div>
          ))}
        </div>
      ) : (
        <div style={{
          fontSize: details
            ? "15px"
            : String(value ?? "").length > 28
              ? "0.78rem"
              : String(value ?? "").length > 18
                ? "0.92rem"
                : "1.15rem",
          lineHeight: 1.1,
          fontWeight: 700,
          color: valueColor || theme.text,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap"
        }}><AnimatedAnalyticsValue value={value} style={{ color: valueColor || theme.text }} /></div>
      )}
      {details?.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: "6px", rowGap: "2px", lineHeight: 1.08, color: theme.muted, minHeight: "18px", overflow: "hidden" }}>
          {details.map((detail) => {
            const detailLength = `${detail.label}: ${detail.value}`.length;
            const detailFontSize = detailLength > 34
              ? "0.48rem"
              : detailLength > 26
                ? "0.52rem"
                : detailLength > 18
                  ? "0.56rem"
                  : "0.62rem";
            return (
              <div key={detail.label} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: detailFontSize }}>
                <strong style={{ color: theme.text }}>{detail.label}: </strong>
                <AnimatedAnalyticsValue value={detail.value} />
              </div>
            );
          })}
        </div>
      ) : null}
      <div style={{ fontSize: details ? "0.72rem" : "0.84rem", lineHeight: 1.1, color: theme.notice }}>{subtitle}</div>
    </div>
  );

  const closeCategoryRevenueModal = () => {
    setIsCategoryRevenueModalOpen(false);
    const returnFocusRef = categoryRevenueReturnFocusRef.current || categoryRevenueCardRef;
    categoryRevenueReturnFocusRef.current = null;
    returnFocusRef.current?.focus();
  };

  const updateRepeatPurchaseDateFilter = async (nextFilter) => {
    setRepeatPurchaseDateFilter(nextFilter);
    setRepeatPurchaseError("");
    setRepeatPurchaseExportStatus("");
    const requestId = ++repeatPurchaseRequestRef.current;
    const isCustomRange = nextFilter.range === "custom";
    const isCustomRangeInvalid = isCustomRange && (
      !nextFilter.startDate ||
      !nextFilter.endDate ||
      nextFilter.startDate > nextFilter.endDate
    );

    if (isCustomRangeInvalid) {
      setRepeatPurchaseAnalytics(null);
      setRepeatPurchaseLoading(false);
      return;
    }

    if (
      nextFilter.range === filters.range &&
      nextFilter.startDate === filters.startDate &&
      nextFilter.endDate === filters.endDate
    ) {
      setRepeatPurchaseAnalytics(analytics);
      setRepeatPurchaseLoading(false);
      return;
    }

    setRepeatPurchaseAnalytics(null);
    setRepeatPurchaseLoading(true);
    const params = new URLSearchParams({ range: nextFilter.range });
    if (isCustomRange) {
      params.append("from", nextFilter.startDate);
      params.append("to", nextFilter.endDate);
    }
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);

    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (requestId !== repeatPurchaseRequestRef.current) return;
      if (
        !Array.isArray(response?.data?.repeatPurchaseBreakdown) ||
        response.data.repeatPurchaseBreakdownComplete !== true
      ) {
        throw new Error("Complete repeat purchase customer details were missing from the analytics response.");
      }
      setRepeatPurchaseAnalytics(response.data);
    } catch (requestError) {
      if (requestId !== repeatPurchaseRequestRef.current) return;
      console.error("Failed to load repeat purchase details for the selected date range.", requestError);
      setRepeatPurchaseAnalytics(null);
      setRepeatPurchaseError("Unable to load repeat purchase details for this date range. Please try again.");
    } finally {
      if (requestId === repeatPurchaseRequestRef.current) setRepeatPurchaseLoading(false);
    }
  };

  const openRepeatPurchaseModal = () => {
    const dateFilter = { range: filters.range, startDate: filters.startDate, endDate: filters.endDate };
    setRepeatPurchaseDateFilter(dateFilter);
    setRepeatPurchaseAnalytics(analytics);
    setRepeatPurchaseLoading(false);
    setRepeatPurchaseError("");
    setRepeatPurchaseExportStatus("");
    setIsRepeatPurchaseModalOpen(true);
  };

  const exportRepeatPurchaseCsv = () => {
    const customers = Array.isArray(repeatPurchaseAnalytics?.repeatPurchaseBreakdown)
      ? repeatPurchaseAnalytics.repeatPurchaseBreakdown
      : [];
    if (repeatPurchaseLoading || repeatPurchaseError || !repeatPurchaseAnalytics?.repeatPurchaseBreakdownComplete || !customers.length) return;

    try {
      const totalCustomers = customers.length;
      const repeatCustomerCount = customers.filter((customer) => Number(customer.orders) > 1).length;
      const totalCompletedOrders = customers.reduce((total, customer) => total + Number(customer.orders || 0), 0);
      const rate = totalCustomers ? (repeatCustomerCount / totalCustomers) * 100 : 0;
      const isCustomRange = repeatPurchaseDateFilter?.range === "custom";
      const selectedDateRange = isCustomRange
        ? formatAnalyticsDateRange(repeatPurchaseDateFilter)
        : ANALYTICS_DATE_RANGES.find(({ value }) => value === repeatPurchaseDateFilter?.range)?.label || "Selected range";
      const rows = [
        ["Date range", selectedDateRange],
        ["Overall repeat purchase rate", `${rate.toFixed(2)}%`],
        [],
        ["Customer", "Completed orders", "Repeat customer", "Repeat buyers counted (1/0)", "All eligible customers", "Percent conversion (×100)", "Formula", "Rate contribution"],
        ...customers.map((customer) => {
          const numerator = Number(customer.orders) > 1 ? 1 : 0;
          const contribution = totalCustomers ? (numerator / totalCustomers) * 100 : 0;
          return [
            customer.name || "Unknown",
            Number(customer.orders || 0),
            numerator ? "Yes" : "No",
            numerator,
            totalCustomers,
            100,
            `${numerator} ÷ ${totalCustomers} × 100 = ${contribution.toFixed(2)}%`,
            `${contribution.toFixed(2)}%`
          ];
        }),
        [
          "Total",
          totalCompletedOrders,
          "—",
          repeatCustomerCount,
          totalCustomers,
          100,
          `${repeatCustomerCount} ÷ ${totalCustomers} × 100 = ${rate.toFixed(2)}%`,
          `${rate.toFixed(2)}%`
        ]
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      const filenameRange = isCustomRange
        ? `${repeatPurchaseDateFilter.startDate}-${repeatPurchaseDateFilter.endDate}`
        : repeatPurchaseDateFilter?.range || "range";
      link.download = `repeat-purchase-rate-${filenameRange}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
      setRepeatPurchaseExportStatus("CSV download started.");
    } catch (exportError) {
      console.error("Failed to export repeat purchase details as CSV.", exportError);
      setRepeatPurchaseExportStatus("CSV export failed.");
    }
  };

  const closeRepeatPurchaseModal = () => {
    repeatPurchaseRequestRef.current += 1;
    setRepeatPurchaseLoading(false);
    setIsRepeatPurchaseModalOpen(false);
    repeatPurchaseCardRef.current?.focus();
  };

  const openPurchaseFrequencyModal = () => {
    setRepeatPurchaseAnalytics(analytics);
    setPurchaseFrequencySort({ key: "", direction: "ascending" });
    setIsPurchaseFrequencyModalOpen(true);
  };

  const closePurchaseFrequencyModal = () => {
    setIsPurchaseFrequencyModalOpen(false);
    purchaseFrequencyCardRef.current?.focus();
  };

  const renderPurchaseFrequencyModal = () => {
    if (!isPurchaseFrequencyModalOpen) return null;
    const customers = Array.isArray(repeatPurchaseAnalytics?.repeatPurchaseBreakdown)
      ? repeatPurchaseAnalytics.repeatPurchaseBreakdown
      : [];
    const customerCompletedOrdersTotal = customers.reduce(
      (total, customer) => total + Number(customer.orders || 0),
      0
    );
    const totalCompletedOrders = Number(summary.completedOrders || customers.reduce((total, customer) => total + Number(customer.orders || 0), 0));
    const uniqueCustomers = Number(summary.uniquePurchasingCustomers || customers.length || 0);
    const purchaseFrequency = uniqueCustomers > 0 ? totalCompletedOrders / uniqueCustomers : 0;
    const purchaseFrequencyColumns = [
      { key: "srNo", label: "Sr No.", getValue: (_customer, index) => index + 1 },
      { key: "customer", label: "Customer", getValue: (customer) => customer.name || "Unknown" },
      { key: "customerOrders", label: "Customer completed orders", getValue: (customer) => Number(customer.orders || 0) },
      { key: "uniqueCustomers", label: "Total unique customers", getValue: () => uniqueCustomers },
      { key: "customerFrequency", label: "Customer frequency", getValue: (customer) => uniqueCustomers > 0 ? Number(customer.orders || 0) / uniqueCustomers : 0 },
      { key: "formula", label: "Formula", getValue: (customer) => uniqueCustomers > 0 ? Number(customer.orders || 0) / uniqueCustomers : 0 }
    ];
    const activeSortColumn = purchaseFrequencyColumns.find(({ key }) => key === purchaseFrequencySort.key);
    const sortedCustomers = activeSortColumn
      ? [...customers].sort((first, second) => {
        const firstIndex = customers.indexOf(first);
        const secondIndex = customers.indexOf(second);
        const firstValue = activeSortColumn.getValue(first, firstIndex);
        const secondValue = activeSortColumn.getValue(second, secondIndex);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return purchaseFrequencySort.direction === "ascending" ? comparison : -comparison;
      })
      : customers;
    const togglePurchaseFrequencySort = (key) => {
      setPurchaseFrequencySort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closePurchaseFrequencyModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-frequency-modal-title"
          style={{ width: "min(980px, 100%)", maxHeight: "min(680px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div>
              <span style={{ color: theme.accent, fontSize: "0.68rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>Customer insights</span>
              <h2 id="purchase-frequency-modal-title" style={{ margin: "6px 0", fontSize: "1.25rem" }}>Purchase Frequency details</h2>
              <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>Per-customer completed orders with the purchase-frequency formula.</p>
            </div>
            <button
              ref={purchaseFrequencyCloseButtonRef}
              type="button"
              aria-label="Close Purchase Frequency details"
              onClick={closePurchaseFrequencyModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", width: "36px", height: "36px", background: theme.surface, color: theme.text, cursor: "pointer" }}
            >×</button>
          </div>
          <div style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "12px", background: theme.surfaceAlt, color: theme.muted, fontSize: "0.84rem" }}>
              Purchase Frequency = Total Completed Orders ÷ Total Unique Purchasing Customers = {formatNumber(totalCompletedOrders)} ÷ {formatNumber(uniqueCustomers)} = {purchaseFrequency.toFixed(2)} orders/customer
            </div>
            <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto" }}>
              <table aria-label="Purchase Frequency formula by customer" style={{ width: "100%", minWidth: "760px", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr>
                    {purchaseFrequencyColumns.map((column) => {
                      const isActive = purchaseFrequencySort.key === column.key;
                      const direction = isActive ? purchaseFrequencySort.direction : "ascending";
                      return (
                        <th key={column.key} scope="col" aria-sort={isActive ? direction : "none"} style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, color: theme.muted, background: theme.surfaceAlt, fontSize: "0.72rem", lineHeight: 1.15, textTransform: "uppercase", whiteSpace: "normal", overflowWrap: "break-word", maxWidth: column.key === "formula" ? "150px" : "120px" }}>
                          <button
                            type="button"
                            aria-label={`Sort by ${column.label} ${isActive ? (direction === "ascending" ? "descending" : "ascending") : "ascending"}`}
                            onClick={() => togglePurchaseFrequencySort(column.key)}
                            style={{ display: "inline-flex", width: "100%", minHeight: "30px", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: 0, border: 0, borderRadius: 0, background: "transparent", color: "inherit", font: "inherit", textTransform: "inherit", boxShadow: "none", outline: "none", cursor: "pointer" }}
                          >
                            <span>{column.label}</span>
                            <span aria-hidden="true">{isActive ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedCustomers.map((customer, index) => {
                    const customerOrders = Number(customer.orders || 0);
                    const customerFrequency = uniqueCustomers > 0 ? customerOrders / uniqueCustomers : 0;
                    return (
                      <tr key={`${customer.name}-${index}`}>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{index + 1}</td>
                        <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{customer.name || "Unknown"}</th>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(customerOrders)}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(uniqueCustomers)}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{customerFrequency.toFixed(2)}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatNumber(customerOrders)} ÷ {formatNumber(uniqueCustomers)} = {customerFrequency.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                  {!customers.length ? (
                    <tr><td colSpan="6" style={{ padding: "18px 12px", color: theme.muted }}>No completed/paid customer orders for the selected range.</td></tr>
                  ) : null}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>—</td>
                    <th scope="row" style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>Total</th>
                    <td style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(customerCompletedOrdersTotal)}</td>
                    <td style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(uniqueCustomers)}</td>
                    <td style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{purchaseFrequency.toFixed(2)}</td>
                    <td style={{ padding: "8px 7px", borderTop: `2px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatNumber(totalCompletedOrders)} ÷ {formatNumber(uniqueCustomers)} = {purchaseFrequency.toFixed(2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderCustomerAccountsModal = () => {
    if (!customerAccountsScope) return null;
    const titles = {
      new: "New Customers",
      total: "Total Customers",
      old: "Old Customers"
    };
    const title = titles[customerAccountsScope];
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const subtitle = customerAccountsScope === "total"
      ? "All registered customer accounts, across every date range."
      : customerAccountsScope === "new"
        ? `Customer accounts created during ${selectedRange}.`
        : `Customer accounts created before ${selectedRange}.`;
    const customerAccountSortColumns = [
      { key: "userName", label: "User name", getValue: (customer) => customer.userName || "Unknown" },
      { key: "email", label: "Email", getValue: (customer) => customer.email || "Unknown" },
      { key: "createdAt", label: "Account created", getValue: (customer) => customer.createdAt ? new Date(customer.createdAt).getTime() : 0 },
      { key: "daysSinceCreated", label: "Days", getValue: (customer) => Number(customer.daysSinceCreated || 0) },
      { key: "lastLoginAt", label: "Last login", getValue: (customer) => customer.lastLoginAt ? new Date(customer.lastLoginAt).getTime() : -1 }
    ];
    const sortedCustomerAccounts = [...customerAccounts].sort((first, second) => {
      const column = customerAccountSortColumns.find(({ key }) => key === customerAccountsSort.key);
      if (!column) return 0;
      const firstValue = column.getValue(first);
      const secondValue = column.getValue(second);
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return customerAccountsSort.direction === "ascending" ? comparison : -comparison;
    });
    const toggleCustomerAccountsSort = (key) => {
      setCustomerAccountsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportCustomerAccountsCsv = () => {
      if (customerAccountsLoading || customerAccountsError || !sortedCustomerAccounts.length) return;

      const rows = [
        ["Sr No.", "User name", "Email", "Account created", "Days", "Last login"],
        ...sortedCustomerAccounts.map((customer, index) => [
          (customerAccountsPage - 1) * 20 + index + 1,
          customer.userName || "Unknown",
          customer.email || "Unknown",
          customer.createdAt ? formatIndiaDate(customer.createdAt) : "Unknown",
          Math.max(0, Number(customer.daysSinceCreated || 0)),
          customer.lastLoginAt ? formatIndiaDate(customer.lastLoginAt) : "Never"
        ])
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${customerAccountsScope}-customers-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div
        className="gfx-analytics__customer-accounts-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeCustomerAccountsModal();
        }}
      >
        <section
          className="gfx-analytics__customer-accounts-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-accounts-modal-title"
        >
          <header className="gfx-analytics__customer-accounts-header">
            <div>
              <span>Customer accounts</span>
              <h2 id="customer-accounts-modal-title">{title} details</h2>
              <p>{subtitle}</p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions">
              <button
                type="button"
                className="gfx-analytics__customer-accounts-export"
                aria-label={`Export ${title} table as CSV`}
                title="Export CSV"
                onClick={exportCustomerAccountsCsv}
                disabled={customerAccountsLoading || Boolean(customerAccountsError) || !sortedCustomerAccounts.length}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={customerAccountsCloseButtonRef}
                type="button"
                aria-label={`Close ${title} details`}
                onClick={closeCustomerAccountsModal}
              >
                ×
              </button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content">
            {customerAccountsLoading ? <p role="status">Loading customer accounts…</p> : null}
            {customerAccountsError ? <p role="alert">{customerAccountsError}</p> : null}
            {!customerAccountsLoading && !customerAccountsError ? (
              <>
                <div className="gfx-analytics__customer-accounts-table-scroll">
                  <table aria-label={`${title} account details`}>
                    <thead>
                      <tr>
                        <th scope="col">Sr No.</th>
                        {customerAccountSortColumns.map((column) => {
                          const isActive = customerAccountsSort.key === column.key;
                          const direction = isActive ? customerAccountsSort.direction : "ascending";
                          return (
                            <th scope="col" key={column.key}>
                              <button
                                type="button"
                                className="gfx-analytics__customer-accounts-sort"
                                aria-label={`Sort by ${column.label} ${isActive ? (direction === "ascending" ? "descending" : "ascending") : "ascending"}`}
                                onClick={() => toggleCustomerAccountsSort(column.key)}
                              >
                                <span>{column.label}</span>
                                <span aria-hidden="true">{isActive ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedCustomerAccounts.map((customer, index) => (
                        <tr key={`${customer.userName}-${customer.createdAt}-${index}`}>
                          <td>{formatNumber((customerAccountsPage - 1) * 20 + index + 1)}</td>
                          <td>{customer.userName || "Unknown"}</td>
                          <td>{customer.email || "Unknown"}</td>
                          <td>{formatIndiaDate(customer.createdAt)}</td>
                          <td>{formatNumber(Math.max(0, Number(customer.daysSinceCreated || 0)))}</td>
                          <td>{customer.lastLoginAt ? formatIndiaDate(customer.lastLoginAt) : "Never"}</td>
                        </tr>
                      ))}
                      {customerAccounts.length === 0 ? (
                        <tr>
                          <td colSpan="6">No customer accounts in this range.</td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={customerAccountsPage}
                  totalPages={customerAccountsTotalPages}
                  totalImages={customerAccountsTotal}
                  setCurrentPage={setCustomerAccountsPage}
                  darkMode={isDarkMode}
                  totalLabel={`Total ${title}`}
                  scrollToTop={false}
                  className="gfx-analytics__customer-accounts-pagination"
                />
              </>
            ) : null}
          </div>
        </section>
      </div>
    );
  };

  const renderRepeatPurchaseModal = () => {
    if (!isRepeatPurchaseModalOpen) return null;
    const hasBreakdown = Array.isArray(repeatPurchaseAnalytics?.repeatPurchaseBreakdown);
    const hasCompleteBreakdown = hasBreakdown && repeatPurchaseAnalytics.repeatPurchaseBreakdownComplete === true;
    const repeatCustomers = hasBreakdown ? repeatPurchaseAnalytics.repeatPurchaseBreakdown : [];
    const totalCustomers = repeatCustomers.length;
    const repeatCustomerCount = repeatCustomers.filter((customer) => Number(customer.orders) > 1).length;
    const totalCompletedOrders = repeatCustomers.reduce((total, customer) => total + Number(customer.orders || 0), 0);
    const repeatPurchaseRate = totalCustomers ? (repeatCustomerCount / totalCustomers) * 100 : 0;
    const repeatCustomerLabel = repeatCustomerCount === 1 ? "repeat customer" : "repeat customers";
    const totalRowColor = isDarkMode ? "#f87171" : "#b91c1c";
    const repeatPurchaseColumns = [
      { key: "name", label: "Customer", sortValue: (customer) => customer.name || "Unknown" },
      { key: "orders", label: "Completed orders", sortValue: (customer) => Number(customer.orders || 0) },
      { key: "repeatCustomer", label: "Repeat customer", sortValue: (customer) => Number(customer.orders) > 1 ? 1 : 0 },
      { key: "repeatBuyersCounted", label: "Repeat buyers counted (1/0)", sortValue: (customer) => Number(customer.orders) > 1 ? 1 : 0 },
      { key: "eligibleCustomers", label: "All eligible customers", sortable: false },
      { key: "multiplier", label: "Percent conversion (×100)", sortable: false },
      { key: "formula", label: "Formula", sortValue: (customer) => Number(customer.orders) > 1 ? 1 : 0 },
      { key: "rateContribution", label: "Rate contribution", sortValue: (customer) => Number(customer.orders) > 1 ? 1 : 0 }
    ];
    const activeRepeatPurchaseSort = repeatPurchaseColumns.find(({ key }) => key === repeatPurchaseSort.key);
    const sortedRepeatCustomers = activeRepeatPurchaseSort
      ? [...repeatCustomers].sort((first, second) => {
        const firstValue = activeRepeatPurchaseSort.sortValue(first);
        const secondValue = activeRepeatPurchaseSort.sortValue(second);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return repeatPurchaseSort.direction === "ascending" ? comparison : -comparison;
      })
      : repeatCustomers;
    const isCustomRange = repeatPurchaseDateFilter?.range === "custom";
    const customRangeInvalid = isCustomRange && (
      !repeatPurchaseDateFilter.startDate ||
      !repeatPurchaseDateFilter.endDate ||
      repeatPurchaseDateFilter.startDate > repeatPurchaseDateFilter.endDate
    );
    const repeatPurchaseDateRangeLabel = isCustomRange
      ? formatAnalyticsDateRange(repeatPurchaseDateFilter) || "Choose both dates"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === repeatPurchaseDateFilter?.range)?.label || "Selected range";

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeRepeatPurchaseModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          className="gfx-analytics__category-revenue-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="repeat-purchase-modal-title"
          style={{ width: "min(760px, 100%)", maxHeight: "min(680px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div className="gfx-analytics__category-revenue-header gfx-analytics__repeat-purchase-header" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div className="gfx-analytics__category-revenue-title-group" style={{ flex: "1 1 300px", minWidth: 0 }}>
              <span className="gfx-analytics__category-revenue-eyebrow">Customer insights</span>
              <div id="repeat-purchase-modal-title" className="gfx-analytics__category-revenue-title">Repeat Purchase Rate details</div>
              <div className="gfx-analytics__category-revenue-subtitle">
                Customer-level contribution to the rate, using the selected range and dashboard filters.
              </div>
            </div>
            <div className="gfx-analytics__category-revenue-toolbar gfx-analytics__repeat-purchase-toolbar" style={{ display: "flex", alignItems: "flex-start", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap", marginBottom: 0, padding: 0, border: 0, background: "transparent", boxShadow: "none" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.84rem", whiteSpace: "nowrap" }}>
                <span>Date range</span>
                <select
                  aria-label="Repeat Purchase Rate date range"
                  value={repeatPurchaseDateFilter?.range || "30d"}
                  onChange={(event) => {
                    void updateRepeatPurchaseDateFilter({
                      ...repeatPurchaseDateFilter,
                      range: event.target.value
                    });
                  }}
                  style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 9px", background: theme.surface, color: theme.text }}
                >
                  {ANALYTICS_DATE_RANGES.map((range) => (
                    <option key={range.value} value={range.value}>{range.label}</option>
                  ))}
                </select>
              </label>
              {isCustomRange ? (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <AnalyticsDatePicker
                    label="From"
                    portal
                    darkMode={isDarkMode}
                    value={repeatPurchaseDateFilter.startDate || ""}
                    onChange={(startDate) => {
                      void updateRepeatPurchaseDateFilter({ ...repeatPurchaseDateFilter, startDate });
                    }}
                  />
                  <AnalyticsDatePicker
                    label="To"
                    alignRight
                    portal
                    darkMode={isDarkMode}
                    value={repeatPurchaseDateFilter.endDate || ""}
                    onChange={(endDate) => {
                      void updateRepeatPurchaseDateFilter({ ...repeatPurchaseDateFilter, endDate });
                    }}
                  />
                </div>
              ) : null}
              {repeatPurchaseExportStatus ? (
                <span role="status" style={{ alignSelf: "center", color: theme.muted, fontSize: "0.82rem" }}>{repeatPurchaseExportStatus}</span>
              ) : null}
              <button
                type="button"
                className="gfx-analytics__category-revenue-export"
                aria-label="Export Repeat Purchase Rate details as CSV"
                title="Export CSV"
                onClick={exportRepeatPurchaseCsv}
                disabled={repeatPurchaseLoading || Boolean(repeatPurchaseError) || !hasCompleteBreakdown || !repeatCustomers.length || customRangeInvalid}
                style={{ marginLeft: 0, border: `1px solid ${theme.border}`, borderRadius: "8px", padding: 0, background: theme.surface, color: theme.text, cursor: repeatPurchaseLoading ? "wait" : "pointer", opacity: repeatPurchaseLoading || !hasCompleteBreakdown || !repeatCustomers.length || customRangeInvalid ? 0.6 : 1 }}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={repeatPurchaseCloseButtonRef}
                type="button"
                className="gfx-analytics__category-revenue-close"
                aria-label="Close Repeat Purchase Rate details"
                onClick={closeRepeatPurchaseModal}
                style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", background: theme.surface, color: theme.text, padding: "5px 10px", fontSize: "1.1rem", cursor: "pointer" }}
              >
                ×
              </button>
            </div>
          </div>
          <div className="gfx-analytics__category-revenue-content" style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            {isCustomRange && customRangeInvalid ? (
              <div role="alert" style={{ marginBottom: "12px", color: theme.error, fontSize: "0.84rem" }}>
                {!repeatPurchaseDateFilter.startDate || !repeatPurchaseDateFilter.endDate
                  ? "Choose both dates to load repeat purchase details."
                  : "Start date must be on or before the end date."}
              </div>
            ) : null}
            <div style={{ marginBottom: "16px", padding: "12px 14px", borderRadius: "12px", background: theme.surfaceAlt, color: theme.muted, fontSize: "0.86rem" }}>
              A customer counts as 1 repeat buyer if they have 2+ completed/paid orders; otherwise they count as 0. Divide by all customers with at least one completed/paid order in this range, then multiply by 100 to get the percentage.
            </div>
            {repeatPurchaseLoading ? (
              <div role="status" style={{ color: theme.muted }}>Loading repeat purchase details for {repeatPurchaseDateRangeLabel}…</div>
            ) : repeatPurchaseError ? (
              <div role="alert" style={{ color: theme.error }}>{repeatPurchaseError}</div>
            ) : customRangeInvalid ? null
              : !hasBreakdown ? (
              <div role="alert" style={{ color: theme.error }}>
                Repeat customer details are unavailable from the current analytics API.
              </div>
            ) : !hasCompleteBreakdown ? (
              <div role="alert" style={{ color: theme.error }}>
                The full customer list is not available yet. Restart the backend to load customer-level rate formulas.
              </div>
            ) : repeatCustomers.length ? (
              <>
                <div style={{ marginBottom: "14px", color: theme.muted, fontSize: "0.84rem" }}>
                  {repeatCustomerCount} {repeatCustomerLabel} ÷ {totalCustomers} total customers × 100 = {repeatPurchaseRate.toFixed(2)}%
                </div>
                <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                  <table aria-label="Repeat purchase formula by customer" style={{ width: "100%", minWidth: "1100px", borderCollapse: "collapse", textAlign: "left" }}>
                    <thead>
                      <tr>
                        {repeatPurchaseColumns.map((column) => {
                          const isSorted = repeatPurchaseSort.key === column.key;
                          const nextDirection = isSorted && repeatPurchaseSort.direction === "ascending" ? "descending" : "ascending";
                          const textAlign = ["orders", "repeatBuyersCounted", "eligibleCustomers", "multiplier", "formula", "rateContribution"].includes(column.key)
                            ? "right"
                            : column.key === "repeatCustomer" ? "center" : "left";
                          return (
                            <th
                              key={column.key}
                              scope="col"
                              aria-label={column.label}
                              aria-sort={column.sortable === false ? "none" : isSorted ? repeatPurchaseSort.direction : "none"}
                              style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign, textTransform: "uppercase" }}
                            >
                              {column.sortable === false ? column.label : (
                                <button
                                  type="button"
                                  className="gfx-analytics__sortable-header"
                                  aria-label={`Sort by ${column.label} ${nextDirection}`}
                                  onClick={() => setRepeatPurchaseSort((current) => ({
                                    key: column.key,
                                    direction: current.key === column.key && current.direction === "ascending" ? "descending" : "ascending"
                                  }))}
                                  style={{ display: "inline-flex", alignItems: "center", justifyContent: textAlign === "right" ? "flex-end" : textAlign === "center" ? "center" : "flex-start", gap: "6px", width: "100%", border: 0, padding: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: 700, cursor: "pointer", textAlign, textTransform: "uppercase" }}
                                >
                                  {column.label}
                                  <span aria-hidden="true">{isSorted ? (repeatPurchaseSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                                </button>
                              )}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRepeatCustomers.map((customer, index) => {
                        const isRepeatCustomer = Number(customer.orders) > 1;
                        const numerator = isRepeatCustomer ? 1 : 0;
                        const multiplier = 100;
                        const contribution = totalCustomers
                          ? (numerator / totalCustomers) * multiplier
                          : 0;
                        const formula = `${numerator} ÷ ${totalCustomers} × ${multiplier} = ${contribution.toFixed(2)}%`;

                        return (
                          <tr key={`${customer.name}-${index}`} className="gfx-analytics__category-revenue-row">
                            <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 600 }}>{customer.name || "Unknown"}</th>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(customer.orders)}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "center" }}>{isRepeatCustomer ? "Yes" : "No"}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{numerator}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{totalCustomers}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{multiplier}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formula}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{contribution.toFixed(2)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr style={{ borderTop: `2px solid ${totalRowColor}`, fontWeight: 750, background: isDarkMode ? "rgba(220, 38, 38, 0.14)" : "rgba(220, 38, 38, 0.06)" }}>
                        <th scope="row" style={{ padding: "12px", color: totalRowColor, textAlign: "left" }}>Total</th>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right" }}>{formatNumber(totalCompletedOrders)}</td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "center" }}>—</td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right" }}>{formatNumber(repeatCustomerCount)}</td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right" }}>{formatNumber(totalCustomers)}</td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right" }}>100</td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right", whiteSpace: "nowrap" }}>
                          {repeatCustomerCount} ÷ {totalCustomers} × 100 = {repeatPurchaseRate.toFixed(2)}%
                        </td>
                        <td style={{ padding: "12px", color: totalRowColor, textAlign: "right", whiteSpace: "nowrap" }}>{repeatPurchaseRate.toFixed(2)}%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            ) : (
              <div style={{ color: theme.muted }}>No completed/paid customers in the selected range.</div>
            )}
          </div>
        </section>
      </div>
    );
  };

  const toggleCategoryRevenueModal = (returnFocusRef = categoryRevenueCardRef) => {
    if (isCategoryRevenueModalOpen) {
      closeCategoryRevenueModal();
      return;
    }

    categoryRevenueReturnFocusRef.current = returnFocusRef;
    if (returnFocusRef === topCategoriesCardRef) {
      setCategoryRevenueLevel("primary");
    }
    if (
      returnFocusRef === topCategoriesCardRef ||
      returnFocusRef === topCollectionsCardRef ||
      returnFocusRef === topContributorsCardRef ||
      returnFocusRef === topCustomersCardRef
    ) {
      setCategoryRevenueSort({ key: "orders", currency: "", direction: "descending" });
    }
    setActiveRevenueDetail(null);
    setCategoryRevenueError("");
    setCategoryRevenueExportStatus("");
    setIsCategoryRevenueModalOpen(true);
  };

  const closeRevenueDetailModal = () => {
    const activeCard = revenueDetailCardRefs.current.get(activeRevenueDetail);
    setActiveRevenueDetail(null);
    activeCard?.focus();
  };

  const toggleRevenueDetailModal = (detailKey) => {
    if (activeRevenueDetail === detailKey) {
      closeRevenueDetailModal();
      return;
    }

    setIsCategoryRevenueModalOpen(false);
    setRevenueDetailSearchTerm("");
    setExpandedCountryName("");
    setExpandedLicenseName("");
    setExpandedCurrencyCode("");
    setExpandedSubscriptionPlanName("");
    setRevenueDetailExportStatus("");
    setRevenueDetailSort({ currency: "", direction: "ascending" });
    setActiveRevenueDetail(detailKey);
  };

  const updateCategoryRevenueDateFilter = async (nextFilter) => {
    setCategoryRevenueDateFilter(nextFilter);
    setCategoryRevenueError("");
    setCategoryRevenueExportStatus("");
    setRevenueDetailExportStatus("");
    const requestId = ++categoryRevenueRequestRef.current;
    const isCustomRange = nextFilter.range === "custom";
    const isCustomRangeInvalid = isCustomRange && (
      !nextFilter.startDate ||
      !nextFilter.endDate ||
      nextFilter.startDate > nextFilter.endDate
    );

    if (isCustomRangeInvalid) {
      setCategoryRevenueAnalytics(null);
      setCategoryRevenueLoading(false);
      return;
    }

    if (
      nextFilter.range === filters.range &&
      nextFilter.startDate === filters.startDate &&
      nextFilter.endDate === filters.endDate
    ) {
      setCategoryRevenueAnalytics(analytics);
      setCategoryRevenueLoading(false);
      return;
    }

    setCategoryRevenueAnalytics(null);
    setCategoryRevenueLoading(true);
    const params = new URLSearchParams();
    params.append("range", nextFilter.range);
    if (isCustomRange) {
      params.append("from", nextFilter.startDate);
      params.append("to", nextFilter.endDate);
    }
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);

    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (requestId !== categoryRevenueRequestRef.current) return;
      const hasRevenueDetails = [
        "categoryCurrencyBreakdown",
        "contributorCurrencyBreakdown",
        "assetCurrencyBreakdown",
        "geographyCurrencyBreakdown",
        "currencyBreakdown",
        "licenseCurrencyBreakdown",
        "gatewayCurrencyBreakdown",
        "couponCurrencyBreakdown"
      ].some((key) => Array.isArray(response?.data?.[key]));
      if (!hasRevenueDetails) {
        throw new Error("Revenue breakdown data was missing from the analytics response.");
      }
      setCategoryRevenueAnalytics(response.data);
    } catch (requestError) {
      if (requestId !== categoryRevenueRequestRef.current) return;
      console.error("Failed to load category revenue for the selected date range.", requestError);
      setCategoryRevenueAnalytics(null);
      setCategoryRevenueError("Unable to load revenue breakdowns for the selected date range. Please try again.");
    } finally {
      if (requestId === categoryRevenueRequestRef.current) setCategoryRevenueLoading(false);
    }
  };

  const updateRevenueDetailDateFilter = async (detailKey, nextFilter) => {
    setRevenueDetailDateFilters((current) => ({ ...current, [detailKey]: nextFilter }));
    setRevenueDetailErrorByKey((current) => ({ ...current, [detailKey]: "" }));
    setRevenueDetailExportStatus("");
    const requestId = (revenueDetailRequestRefs.current.get(detailKey) || 0) + 1;
    revenueDetailRequestRefs.current.set(detailKey, requestId);
    const isCustomRange = nextFilter.range === "custom";
    const isCustomRangeInvalid = isCustomRange && (
      !nextFilter.startDate ||
      !nextFilter.endDate ||
      nextFilter.startDate > nextFilter.endDate
    );

    if (isCustomRangeInvalid) {
      setRevenueDetailAnalyticsByKey((current) => ({ ...current, [detailKey]: null }));
      setRevenueDetailLoadingByKey((current) => ({ ...current, [detailKey]: false }));
      return;
    }

    if (
      nextFilter.range === filters.range &&
      nextFilter.startDate === filters.startDate &&
      nextFilter.endDate === filters.endDate
    ) {
      setRevenueDetailAnalyticsByKey((current) => ({ ...current, [detailKey]: analytics }));
      setRevenueDetailLoadingByKey((current) => ({ ...current, [detailKey]: false }));
      return;
    }

    setRevenueDetailAnalyticsByKey((current) => ({ ...current, [detailKey]: null }));
    setRevenueDetailLoadingByKey((current) => ({ ...current, [detailKey]: true }));
    const params = new URLSearchParams();
    params.append("range", nextFilter.range);
    if (isCustomRange) {
      params.append("from", nextFilter.startDate);
      params.append("to", nextFilter.endDate);
    }
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);

    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (requestId !== revenueDetailRequestRefs.current.get(detailKey)) return;
      const expectedField = {
        contributor: "contributorCurrencyBreakdown",
        asset: "assetCurrencyBreakdown",
        country: "geographyCurrencyBreakdown",
        currency: "currencyBreakdown",
        license: "licenseCurrencyBreakdown",
        subscription: "subscriptionMetrics",
        gateway: "gatewayCurrencyBreakdown",
        coupon: "couponCurrencyBreakdown"
      }[detailKey];
      const expectedValue = response?.data?.[expectedField];
      const validExpectedValue = detailKey === "subscription"
        ? expectedValue &&
          typeof expectedValue === "object" &&
          !Array.isArray(expectedValue) &&
          isValidSubscriptionRunRateByCurrency(response?.data?.subscriptionRunRateByCurrency) &&
          Array.isArray(response?.data?.subscriptionPlanBreakdown) &&
        response.data.subscriptionPlanBreakdown.every((row) => (
          row &&
          typeof row.name === "string" &&
          typeof row.currency === "string" &&
          Number.isFinite(Number(row.orders)) &&
          Number.isFinite(Number(row.revenue)) &&
          Number.isFinite(Number(row.purchaseActivityCount)) &&
          Number.isFinite(Number(row.recordedPurchaseAmount))
        )) &&
          Array.isArray(response?.data?.subscriptionPlanCollectionDownloads) &&
          response.data.subscriptionPlanCollectionDownloads.every((row) => (
            row &&
            typeof row.name === "string" &&
            typeof row.collection === "string" &&
            Number.isFinite(Number(row.downloads)) &&
            Array.isArray(row.estimatedValues) &&
            row.estimatedValues.every((value) => (
              value &&
              typeof value.currency === "string" &&
              Number.isFinite(Number(value.amount))
            ))
          )) &&
          [
            "monthlyRecurringRevenue",
            "annualRecurringRevenue",
            "activeSubscriptions",
            "expiredSubscriptions",
            "subscriptionCancellations"
          ].every((key) => Number.isFinite(Number(expectedValue[key])))
        : Array.isArray(expectedValue);
      if (!expectedField || !validExpectedValue) {
        throw new Error(`${detailKey} revenue data was missing from the analytics response.`);
      }
      setRevenueDetailAnalyticsByKey((current) => ({ ...current, [detailKey]: response.data }));
    } catch (requestError) {
      if (requestId !== revenueDetailRequestRefs.current.get(detailKey)) return;
      console.error(`Failed to load ${detailKey} revenue for the selected date range.`, requestError);
      setRevenueDetailAnalyticsByKey((current) => ({ ...current, [detailKey]: null }));
      setRevenueDetailErrorByKey((current) => ({
        ...current,
        [detailKey]: `Unable to load ${detailKey} revenue for the selected date range. Please try again.`
      }));
    } finally {
      if (requestId === revenueDetailRequestRefs.current.get(detailKey)) {
        setRevenueDetailLoadingByKey((current) => ({ ...current, [detailKey]: false }));
      }
    }
  };

  const exportCategoryRevenueCsv = () => {
    if (!categoryModalHasCurrencyBreakdown) return;
    try {
      const selectedDateRange = categoryRevenueDateFilter?.range === "custom"
        ? formatAnalyticsDateRange({
          startDate: categoryRevenueDateFilter.startDate,
          endDate: categoryRevenueDateFilter.endDate
        })
        : ANALYTICS_DATE_RANGES.find(({ value }) => value === categoryRevenueDateFilter?.range)?.label || "";
      const orders = Array.isArray(categoryRevenueAnalytics?.highestValueOrders)
        ? categoryRevenueAnalytics.highestValueOrders
        : [];
      const visibleOrderRows = isLowestValueOrdersModal ? getLowestValueOrders(orders) : orders;
      const orderRows = visibleOrderRows.map((order) => {
        const currency = String(order.currency || "").trim().toUpperCase() || "INR";
        const items = (Array.isArray(order.items) ? order.items : []).map((item) => {
          const itemCurrency = String(item.currency || currency).trim().toUpperCase();
          const license = item.license ? ` (${item.license})` : "";
          return `${item.title || "Untitled"} × ${Number(item.quantity || 0)}${license} — ${formatCurrencyByCode(Number(item.unitPrice || 0), itemCurrency, "narrowSymbol")} each = ${formatCurrencyByCode(Number(item.lineTotal || 0), itemCurrency, "narrowSymbol")}`;
        }).join("; ");
        return [
          order.orderNumber || `Order #${order.orderId}`,
          order.createdAt || "",
          order.customerName || "Unknown",
          order.country || "Unknown",
          order.province || "—",
          order.orderType || "Purchase",
          items || "No item details",
          formatCurrencyByCode(Number(order.subtotal || 0), currency, "narrowSymbol"),
          formatCurrencyByCode(Number(order.discount || 0), currency, "narrowSymbol"),
          formatCurrencyByCode(Number(order.tax || 0), currency, "narrowSymbol"),
          formatCurrencyByCode(Number(order.amount || 0), currency, "narrowSymbol"),
          currency,
          order.paymentMethod || "Unknown",
          order.paymentGateway || "Unknown",
          order.couponCode || "—",
          order.orderStatus || "Unknown",
          order.paymentStatus || "Unknown"
        ];
      });
      const subscriptionOrderRows = (categoryRevenueAnalytics?.subscriptionOrders || [])
        .map((order) => [
        order.orderNumber || `Order #${order.orderId}`,
        formatOrderDate(order.createdAt),
        formatOrderTime(order.createdAt),
        order.customerName || "Unknown",
        order.country || "Unknown",
        order.province || "—",
        order.subscriptionId || "—",
        order.planName || "Unknown",
        order.duration || "Unknown",
        formatOrderDate(order.startDate),
        formatOrderDate(order.endDate),
        order.subscriptionStatus || "Unknown",
        formatCurrencyByCode(Number(order.subtotal || 0), order.currency || "INR", "narrowSymbol"),
        formatCurrencyByCode(Number(order.discount || 0), order.currency || "INR", "narrowSymbol"),
        formatCurrencyByCode(Number(order.tax || 0), order.currency || "INR", "narrowSymbol"),
        formatCurrencyByCode(Number(order.amount || 0), order.currency || "INR", "narrowSymbol"),
        order.currency || "INR",
        order.paymentMethod || "Unknown",
        order.paymentGateway || "Unknown",
        order.couponCode || "—",
        order.orderStatus || "Unknown",
        order.paymentStatus || "Unknown"
      ]);
      const rows = isSubscriptionSoldModal
        ? [
          ["Date range", selectedDateRange],
          ["Order filter", "All subscription statuses"],
          [],
          ["Order #", "Date", "Time", "Customer", "Country", "Province", "Subscription ID", "Plan", "Duration", "Start date", "End date", "Subscription status", "Subtotal", "Discount", "Tax", "Total", "Currency", "Payment method", "Gateway", "Coupon", "Order status", "Payment status"],
          ...subscriptionOrderRows
        ]
        : isOrderValueModal
        ? [
          ["Date range", selectedDateRange],
          ["Order filter", isLowestValueOrdersModal ? "Completed/paid orders with amount above zero; free orders excluded" : "Completed and paid"],
          [],
          ["Order #", "Date", "Customer", "Country", "Province", "Order type", "Items", "Subtotal", "Discount", "Tax", "Total", "Currency", "Payment method", "Gateway", "Coupon", "Order status", "Payment status"],
          ...orderRows
        ]
        : [
          ["Date range", selectedDateRange],
          ...(!isTopEntityModal ? [["Category type", categoryRevenueLevel === "primary" ? "Primary" : "Secondary"]] : []),
          [],
          [
            categoryModalEntityName,
            ...(isTopContributorsModal ? ["Assets (Approved)", "Uploads"] : []),
            "Orders",
            ...categoryModalCurrencyCodes
          ],
          ...categoryRevenueDetails.map(({ category, approvedAssets, uploads, orders, currencyValues }) => [
            category,
            ...(isTopContributorsModal
              ? [approvedAssets ?? "—", uploads ?? "—"]
              : []),
            orders === null ? "—" : orders,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          [
            "Total",
            ...(isTopContributorsModal ? [categoryRevenueTotalApprovedAssets, categoryRevenueTotalUploads] : []),
            categoryRevenueTotalOrders,
            ...categoryRevenueTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]
        ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      const filenameRange = categoryRevenueDateFilter?.range === "custom"
        ? `${categoryRevenueDateFilter.startDate}-${categoryRevenueDateFilter.endDate}`
        : categoryRevenueDateFilter?.range || "range";
      const filenamePrefix = isTopEntityModal
        ? categoryModalTitle.toLowerCase().replace(/\s+/g, "-")
        : "category-revenue";
      link.download = `${filenamePrefix}-${filenameRange}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      const revokeObjectURL = window.URL.revokeObjectURL;
      if (typeof revokeObjectURL === "function") {
        window.setTimeout(() => revokeObjectURL.call(window.URL, objectUrl), 0);
      }
      setCategoryRevenueExportStatus("CSV download started.");
    } catch (exportError) {
      console.error(`Failed to export ${categoryModalExportLabel} CSV.`, exportError);
      setCategoryRevenueExportStatus("CSV export failed.");
    }
  };

  const sortCategoryRevenueByCurrency = (currency) => {
    setCategoryRevenueSort((current) => ({
      key: "currency",
      currency,
      direction: current.currency === currency && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  const sortCategoryRevenueByCategory = () => {
    setCategoryRevenueSort((current) => ({
      key: "category",
      currency: "",
      direction: current.key === "category" && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  const sortCategoryRevenueByOrders = () => {
    setCategoryRevenueSort((current) => ({
      key: "orders",
      currency: "",
      direction: current.key === "orders" && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  const sortCategoryRevenueByContributorAssetMetric = (key) => {
    setCategoryRevenueSort((current) => ({
      key,
      currency: "",
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  const isTopCategoriesModal = categoryRevenueReturnFocusRef.current === topCategoriesCardRef;
  const isTopCollectionsModal = categoryRevenueReturnFocusRef.current === topCollectionsCardRef;
  const isTopContributorsModal = categoryRevenueReturnFocusRef.current === topContributorsCardRef;
  const isTopCustomersModal = categoryRevenueReturnFocusRef.current === topCustomersCardRef;
  const isHighestValueOrdersModal = categoryRevenueReturnFocusRef.current === highestValueOrdersCardRef;
  const isLowestValueOrdersModal = categoryRevenueReturnFocusRef.current === lowestValueOrdersCardRef;
  const isOrderValueModal = isHighestValueOrdersModal || isLowestValueOrdersModal;
  const isSubscriptionSoldModal = categoryRevenueReturnFocusRef.current === subscriptionSoldCardRef;
  const isOrderDetailsModal = isOrderValueModal || isSubscriptionSoldModal;
  const isTopEntityModal = isTopCollectionsModal || isTopContributorsModal || isTopCustomersModal || isOrderDetailsModal;
  const categoryModalTitle = isTopCollectionsModal
    ? "Top Collections"
    : isTopContributorsModal
      ? "Top Contributors"
      : isTopCustomersModal
        ? "Top Customers"
        : isHighestValueOrdersModal
          ? "Highest Value Orders"
      : isLowestValueOrdersModal
        ? "Lowest Value Orders"
      : isSubscriptionSoldModal
        ? "Subscription orders"
        : isTopCategoriesModal
          ? "Top Categories"
          : "Revenue by Category and Currency";
  const categoryModalEntityName = isTopCollectionsModal
    ? "Collection"
    : isTopContributorsModal
      ? "Contributor"
      : isTopCustomersModal
        ? "Customer"
      : isSubscriptionSoldModal
        ? "Subscription order"
      : isOrderValueModal
          ? "Order"
        : "Category";
  const categoryModalRangeLabel = isTopEntityModal
    ? `${categoryModalTitle} date range`
    : "Category revenue date range";
  const categoryModalExportLabel = isTopEntityModal ? categoryModalTitle : "category revenue";
  const categoryModalCloseLabel = isTopEntityModal ? categoryModalTitle : "category revenue";
  const renderHighestValueOrdersTable = () => {
    const allOrders = Array.isArray(categoryRevenueAnalytics?.highestValueOrders)
      ? categoryRevenueAnalytics.highestValueOrders
      : [];
    const orders = isLowestValueOrdersModal ? getLowestValueOrders(allOrders) : allOrders;
    if (!orders.length) {
      return (
        <div style={{ color: theme.muted }}>
          {isLowestValueOrdersModal
            ? "No non-zero completed or paid orders match the selected filters."
            : "No completed or paid orders match the selected filters."}
        </div>
      );
    }

    const cellStyle = {
      padding: "12px 14px",
      color: theme.text,
      borderBottom: `1px solid ${theme.border}`,
      verticalAlign: "top"
    };
    const headerStyle = {
      position: "sticky",
      top: 0,
      padding: "12px 14px",
      background: theme.surface,
      color: theme.muted,
      borderBottom: `1px solid ${theme.border}`,
      fontSize: "0.76rem",
      textAlign: "left",
      textTransform: "uppercase",
      whiteSpace: "nowrap"
    };
    const emphasizedHeadings = new Set([
      "Date",
      "Customer",
      "Order type",
      "Subtotal",
      "Discount",
      "Tax",
      "Total",
      "Currency"
    ]);
    const rightAlignedOrderColumns = new Set(["subtotal", "discount", "tax", "total"]);
    const orderColumns = [
      { key: "orderNumber", label: "Order #", value: (order) => order.orderNumber || `Order #${order.orderId}` },
      { key: "date", label: "Date", value: (order) => Date.parse(order.createdAt || "") },
      { key: "customer", label: "Customer", value: (order) => order.customerName || "Unknown" },
      { key: "country", label: "Country", value: (order) => order.country || "Unknown" },
      { key: "province", label: "Province", value: (order) => order.province || "—" },
      { key: "orderType", label: "Order type", value: (order) => order.orderType || "Purchase" },
      { key: "items", label: "Items", value: (order) => (Array.isArray(order.items) ? order.items : []).map((item) => `${item.title || ""} ${item.quantity || ""} ${item.collection || ""}`).join(" ") },
      { key: "subtotal", label: "Subtotal", value: (order) => Number(order.subtotal) },
      { key: "discount", label: "Discount", value: (order) => Number(order.discount) },
      { key: "tax", label: "Tax", value: (order) => Number(order.tax) },
      { key: "total", label: "Total", value: (order) => Number(order.amount) },
      { key: "currency", label: "Currency", value: (order) => String(order.currency || "INR").toUpperCase() },
      { key: "paymentMethod", label: "Payment method", value: (order) => order.paymentMethod || "Unknown" },
      { key: "paymentGateway", label: "Gateway", value: (order) => order.paymentGateway || "Unknown" },
      { key: "coupon", label: "Coupon", value: (order) => order.couponCode || "—" },
      { key: "orderStatus", label: "Order status", value: (order) => order.orderStatus || "Unknown" },
      { key: "paymentStatus", label: "Payment status", value: (order) => order.paymentStatus || "Unknown" }
    ];
    const activeSortColumn = orderColumns.find(({ key }) => key === highestValueOrdersSort.key);
    const sortedOrders = activeSortColumn
      ? [...orders].sort((first, second) => {
        const firstValue = activeSortColumn.value(first);
        const secondValue = activeSortColumn.value(second);
        const firstValid = typeof firstValue === "number" ? Number.isFinite(firstValue) : Boolean(firstValue);
        const secondValid = typeof secondValue === "number" ? Number.isFinite(secondValue) : Boolean(secondValue);
        if (firstValid !== secondValid) return firstValid ? -1 : 1;
        if (!firstValid) return 0;
        const comparison = typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue).localeCompare(String(secondValue), undefined, { numeric: true, sensitivity: "base" });
        return highestValueOrdersSort.direction === "ascending" ? comparison : -comparison;
      })
      : orders;
    const toggleHighestValueOrdersSort = (key) => {
      setHighestValueOrdersSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };

    return (
      <div className="gfx-analytics__category-revenue-table-scroll gfx-analytics__order-details-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
        <table
          className="gfx-analytics__order-details-table"
          aria-label={isLowestValueOrdersModal ? "Non-zero completed and paid order details" : "Completed and paid order details"}
          style={{ width: "100%", minWidth: "2075px", borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", textAlign: "left" }}
        >
          <colgroup>
            {[132, 150, 125, 120, 125, 94, 320, 92, 92, 80, 100, 78, 118, 110, 115, 112, 112].map((width, index) => (
              <col key={index} style={{ width: `${width}px` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="gfx-analytics__order-details-heading">
              {orderColumns.map(({ key, label }) => {
                const isSorted = highestValueOrdersSort.key === key;
                const nextDirection = isSorted && highestValueOrdersSort.direction === "ascending" ? "descending" : "ascending";
                return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={isSorted ? highestValueOrdersSort.direction : "none"}
                  className={[
                    emphasizedHeadings.has(label) ? "gfx-analytics__order-details-emphasis" : "",
                    rightAlignedOrderColumns.has(key) ? "gfx-analytics__order-details-heading--right" : ""
                  ].filter(Boolean).join(" ") || undefined}
                  style={{ ...headerStyle, textAlign: rightAlignedOrderColumns.has(key) ? "right" : "left" }}
                >
                  <button
                    type="button"
                    className="gfx-analytics__sortable-header"
                    aria-label={`Sort by ${label} ${nextDirection}`}
                    onClick={() => toggleHighestValueOrdersSort(key)}
                    style={{ display: "inline-flex", alignItems: "center", gap: "5px", border: 0, padding: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: "inherit", letterSpacing: "inherit", cursor: "pointer", textTransform: "inherit", whiteSpace: "nowrap" }}
                  >
                    {label} <span aria-hidden="true">{isSorted ? (highestValueOrdersSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedOrders.map((order) => {
              const dateLabel = formatOrderDateTime(order.createdAt);
              const currency = String(order.currency || "").trim().toUpperCase() || "INR";
              const items = Array.isArray(order.items) ? order.items : [];
              const orderNumber = order.orderNumber || `Order #${order.orderId}`;
              return (
                <tr key={order.orderId} className="gfx-analytics__order-details-row">
                  <th scope="row" className="gfx-analytics__order-details-order-cell" style={{ ...cellStyle, whiteSpace: "nowrap" }}>
                    <span className="gfx-analytics__order-details-number">{orderNumber}</span>
                  </th>
                  <td className="gfx-analytics__order-details-date gfx-analytics__order-details-emphasis" style={cellStyle}>{dateLabel}</td>
                  <td className="gfx-analytics__order-details-customer gfx-analytics__order-details-emphasis" style={cellStyle}>{order.customerName || "Unknown"}</td>
                  <td style={cellStyle}>{order.country || "Unknown"}</td>
                  <td style={cellStyle}>{order.province || "—"}</td>
                  <td className="gfx-analytics__order-details-emphasis" style={cellStyle}>{order.orderType || "Purchase"}</td>
                  <td className="gfx-analytics__order-details-items-cell" style={{ ...cellStyle, minWidth: "300px" }}>
                    {items.length ? (
                      <ul className="gfx-analytics__order-details-items">
                        {items.map((item, index) => (
                          <li key={`${order.orderId}-${item.title}-${index}`} className="gfx-analytics__order-details-item">
                            <span className="gfx-analytics__order-details-item-name">
                              {item.title} × {formatNumber(Number(item.quantity || 0))}
                            </span>
                            <span className="gfx-analytics__order-details-item-meta">
                              {item.license ? `${item.license} · ` : ""}
                              {formatCurrencyByCode(Number(item.unitPrice || 0), item.currency || currency, "narrowSymbol")} each
                              {" · "}
                              {formatCurrencyByCode(Number(item.lineTotal || 0), item.currency || currency, "narrowSymbol")} total
                              {item.collection ? ` · ${item.collection}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : "No item details"}
                  </td>
                  {[order.subtotal, order.discount, order.tax, order.amount].map((amount, index) => (
                    <td
                      key={`${order.orderId}-amount-${index}`}
                      className={`gfx-analytics__order-details-emphasis ${index === 3 ? "gfx-analytics__order-details-total" : "gfx-analytics__order-details-money"}`}
                      style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}
                    >
                      {formatCurrencyByCode(Number(amount || 0), currency, "narrowSymbol")}
                    </td>
                  ))}
                  <td className="gfx-analytics__order-details-emphasis" style={{ ...cellStyle, whiteSpace: "nowrap" }}>
                    <span className="gfx-analytics__order-details-currency">{currency}</span>
                  </td>
                  <td style={cellStyle}>{order.paymentMethod || "Unknown"}</td>
                  <td style={cellStyle}>{order.paymentGateway || "Unknown"}</td>
                  <td className="gfx-analytics__order-details-coupon" style={cellStyle}>
                    <span className="gfx-analytics__order-details-coupon-value">{order.couponCode || "—"}</span>
                  </td>
                  <td style={cellStyle}>
                    <span className="gfx-analytics__order-details-status">{order.orderStatus || "Unknown"}</span>
                  </td>
                  <td style={cellStyle}>
                    <span className="gfx-analytics__order-details-status gfx-analytics__order-details-status--paid">
                      {order.paymentStatus || "Unknown"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };
  const renderSubscriptionSoldOrdersTable = () => {
    const orders = categoryRevenueAnalytics?.subscriptionOrders || [];
    if (!orders.length) {
      return <div style={{ color: theme.muted }}>No subscription records match the selected filters.</div>;
    }

    const columns = [
      { key: "orderNumber", label: "Order #", value: (order) => order.orderNumber || `Order #${order.orderId}` },
      { key: "createdAtDate", label: "Date", value: (order) => Date.parse(order.createdAt || "") },
      { key: "createdAtTime", label: "Time", value: (order) => Date.parse(order.createdAt || "") },
      { key: "customerName", label: "Customer", value: (order) => order.customerName || "Unknown" },
      { key: "country", label: "Country", value: (order) => order.country || "Unknown" },
      { key: "province", label: "Province", value: (order) => order.province || "—" },
      { key: "subscriptionId", label: "Subscription ID", value: (order) => Number(order.subscriptionId) },
      { key: "planName", label: "Plan", value: (order) => order.planName || "Unknown" },
      { key: "duration", label: "Duration", value: (order) => order.duration || "Unknown" },
      { key: "startDate", label: "Start date", value: (order) => Date.parse(order.startDate || "") },
      { key: "endDate", label: "End date", value: (order) => Date.parse(order.endDate || "") },
      { key: "subscriptionStatus", label: "Subscription status", value: (order) => order.subscriptionStatus || "Unknown" },
      { key: "subtotal", label: "Subtotal", value: (order) => Number(order.subtotal) },
      { key: "discount", label: "Discount", value: (order) => Number(order.discount) },
      { key: "tax", label: "Tax", value: (order) => Number(order.tax) },
      { key: "amount", label: "Total", value: (order) => Number(order.amount) },
      { key: "currency", label: "Currency", value: (order) => order.currency || "INR" },
      { key: "paymentMethod", label: "Payment method", value: (order) => order.paymentMethod || "Unknown" },
      { key: "paymentGateway", label: "Gateway", value: (order) => order.paymentGateway || "Unknown" },
      { key: "couponCode", label: "Coupon", value: (order) => order.couponCode || "—" },
      { key: "orderStatus", label: "Order status", value: (order) => order.orderStatus || "Unknown" },
      { key: "paymentStatus", label: "Payment status", value: (order) => order.paymentStatus || "Unknown" }
    ];
    const activeSortColumn = columns.find(({ key }) => key === subscriptionSoldOrdersSort.key);
    const sortedOrders = activeSortColumn
      ? [...orders].sort((first, second) => {
        const firstValue = activeSortColumn.value(first);
        const secondValue = activeSortColumn.value(second);
        const firstValid = typeof firstValue === "number" ? Number.isFinite(firstValue) : Boolean(firstValue);
        const secondValid = typeof secondValue === "number" ? Number.isFinite(secondValue) : Boolean(secondValue);
        if (firstValid !== secondValid) return firstValid ? -1 : 1;
        if (!firstValid) return 0;
        const comparison = typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue).localeCompare(String(secondValue), undefined, { numeric: true, sensitivity: "base" });
        return subscriptionSoldOrdersSort.direction === "ascending" ? comparison : -comparison;
      })
      : orders;
    const cellStyle = {
      padding: "12px 14px",
      color: theme.text,
      borderBottom: `1px solid ${theme.border}`,
      verticalAlign: "middle"
    };
    const headerStyle = {
      position: "sticky",
      top: 0,
      padding: "12px 14px",
      background: theme.surface,
      color: theme.muted,
      borderBottom: `1px solid ${theme.border}`,
      fontSize: "0.76rem",
      textAlign: "left",
      textTransform: "uppercase",
      whiteSpace: "nowrap"
    };
    const rightAlignedColumns = new Set(["subtotal", "discount", "tax", "amount"]);

    return (
      <div ref={subscriptionSoldOrdersTableScrollRef} className="gfx-analytics__category-revenue-table-scroll gfx-analytics__order-details-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
        <table
          className="gfx-analytics__order-details-table"
          aria-label="Subscription order details"
          style={{ width: "max-content", minWidth: "100%", maxWidth: "none", borderCollapse: "separate", borderSpacing: 0, tableLayout: "auto", textAlign: "left" }}
        >
          <thead>
            <tr className="gfx-analytics__order-details-heading">
              {columns.map(({ key, label }) => {
                const isSorted = subscriptionSoldOrdersSort.key === key;
                const nextDirection = isSorted && subscriptionSoldOrdersSort.direction === "ascending" ? "descending" : "ascending";
                return (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={isSorted ? subscriptionSoldOrdersSort.direction : "none"}
                    className={rightAlignedColumns.has(key) ? "gfx-analytics__order-details-heading--right" : undefined}
                    style={{ ...headerStyle, textAlign: rightAlignedColumns.has(key) ? "right" : "left" }}
                  >
                    <button
                      type="button"
                      className="gfx-analytics__sortable-header"
                      aria-label={`Sort by ${label} ${nextDirection}`}
                      onClick={() => setSubscriptionSoldOrdersSort((current) => ({
                        key,
                        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
                      }))}
                      style={{ display: "inline-flex", alignItems: "center", gap: "5px", border: 0, padding: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: "inherit", letterSpacing: "inherit", cursor: "pointer", textTransform: "inherit", whiteSpace: "nowrap" }}
                    >
                      {label} <span aria-hidden="true">{isSorted ? (subscriptionSoldOrdersSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedOrders.map((order) => {
              const currency = String(order.currency || "").trim().toUpperCase() || "INR";
              return (
                <tr key={order.orderId || `subscription-${order.subscriptionId}`} className="gfx-analytics__order-details-row">
                  <th scope="row" className="gfx-analytics__order-details-order-cell" style={{ ...cellStyle, whiteSpace: "nowrap" }}>
                    <span className="gfx-analytics__order-details-number">{order.orderNumber || `Order #${order.orderId}`}</span>
                  </th>
                  <td className="gfx-analytics__order-details-date" style={cellStyle}>{formatOrderDate(order.createdAt)}</td>
                  <td style={{ ...cellStyle, whiteSpace: "nowrap" }}>{formatOrderTime(order.createdAt)}</td>
                  <td style={cellStyle}>{order.customerName || "Unknown"}</td>
                  <td style={cellStyle}>{order.country || "Unknown"}</td>
                  <td style={cellStyle}>{order.province || "—"}</td>
                  <td style={cellStyle}>{order.subscriptionId || "—"}</td>
                  <td style={cellStyle}>{order.planName || "Unknown"}</td>
                  <td style={cellStyle}>{String(order.duration || "Unknown").replace(/_/g, " ")}</td>
                  <td style={cellStyle}>{formatOrderDate(order.startDate)}</td>
                  <td style={cellStyle}>{formatOrderDate(order.endDate)}</td>
                  <td style={cellStyle}><span className="gfx-analytics__order-details-status">{order.subscriptionStatus || "Unknown"}</span></td>
                  {[order.subtotal, order.discount, order.tax, order.amount].map((amount, index) => (
                    <td
                      key={`${order.orderId}-amount-${index}`}
                      className={`gfx-analytics__order-details-emphasis ${index === 3 ? "gfx-analytics__order-details-total" : "gfx-analytics__order-details-money"}`}
                      style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}
                    >
                      {formatCurrencyByCode(Number(amount || 0), currency, "narrowSymbol")}
                    </td>
                  ))}
                  <td style={{ ...cellStyle, whiteSpace: "nowrap" }}><span className="gfx-analytics__order-details-currency">{currency}</span></td>
                  <td style={cellStyle}>{order.paymentMethod || "Unknown"}</td>
                  <td style={cellStyle}>{order.paymentGateway || "Unknown"}</td>
                  <td className="gfx-analytics__order-details-coupon" style={cellStyle}>
                    <span className="gfx-analytics__order-details-coupon-value">{order.couponCode || "—"}</span>
                  </td>
                  <td style={cellStyle}><span className="gfx-analytics__order-details-status">{order.orderStatus || "Unknown"}</span></td>
                  <td style={cellStyle}><span className="gfx-analytics__order-details-status gfx-analytics__order-details-status--paid">{order.paymentStatus || "Unknown"}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };
  const renderCategoryRevenueModal = () => (
    <div
      className="gfx-analytics__category-revenue-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeCategoryRevenueModal();
      }}
      style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
    >
      <section
        ref={categoryRevenueDialogRef}
        className={`gfx-analytics__category-revenue-modal${isOrderDetailsModal ? " gfx-analytics__category-revenue-modal--orders" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-revenue-modal-title"
        style={{ width: isOrderDetailsModal ? "min(1180px, 100%)" : "min(800px, 100%)", maxHeight: "min(760px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
      >
        <div className="gfx-analytics__category-revenue-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
          <div className="gfx-analytics__category-revenue-title-group">
            <span className="gfx-analytics__category-revenue-eyebrow">{isSubscriptionSoldModal ? "Subscription orders" : isOrderValueModal ? "Order details" : "Revenue insights"}</span>
            <div id="category-revenue-modal-title" className="gfx-analytics__category-revenue-title">
              {categoryModalTitle}
            </div>
            <div className="gfx-analytics__category-revenue-subtitle">
              {isSubscriptionSoldModal
                ? "All subscription statuses matching the selected filters"
                : isOrderValueModal
                ? isLowestValueOrdersModal
                  ? "All non-zero completed and paid orders matching the selected filters"
                  : "All completed and paid orders matching the selected filters"
                : isTopEntityModal
                ? `A detailed view of ${categoryModalEntityName.toLowerCase()} orders and revenue across currencies`
                : "A detailed view of category performance across currencies"}
            </div>
          </div>
          <div className="gfx-analytics__category-revenue-toolbar" style={{ display: "flex", flex: "1 1 320px", alignItems: "center", justifyContent: "flex-end", gap: "12px", flexWrap: "wrap", minWidth: 0, marginBottom: 0, padding: 0, border: 0, background: "transparent", boxShadow: "none" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.84rem" }}>
              <span>Date range</span>
              <select
                aria-label={categoryModalRangeLabel}
                value={categoryRevenueDateFilter?.range || "30d"}
                onChange={(event) => {
                  void updateCategoryRevenueDateFilter({
                    ...categoryRevenueDateFilter,
                    range: event.target.value
                  });
                }}
                style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 9px", background: theme.surface, color: theme.text }}
              >
                {ANALYTICS_DATE_RANGES.map((range) => (
                  <option key={range.value} value={range.value}>{range.label}</option>
                ))}
              </select>
            </label>
            {categoryRevenueDateFilter?.range === "custom" ? (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <AnalyticsDatePicker
                  label="From"
                  value={categoryRevenueDateFilter.startDate || ""}
                  onChange={(startDate) => {
                    void updateCategoryRevenueDateFilter({ ...categoryRevenueDateFilter, startDate });
                  }}
                />
                <AnalyticsDatePicker
                  label="To"
                  value={categoryRevenueDateFilter.endDate || ""}
                  alignRight
                  onChange={(endDate) => {
                    void updateCategoryRevenueDateFilter({ ...categoryRevenueDateFilter, endDate });
                  }}
                />
              </div>
            ) : null}
            <button
              type="button"
              className="gfx-analytics__category-revenue-export"
              aria-label={`Export ${categoryModalExportLabel} table as CSV`}
              title="Export CSV"
              onClick={exportCategoryRevenueCsv}
              disabled={!categoryModalHasCurrencyBreakdown || categoryRevenueLoading}
              style={{ marginLeft: isOrderDetailsModal ? 0 : "auto", border: `1px solid ${theme.border}`, borderRadius: "8px", padding: 0, background: theme.surface, color: theme.text, cursor: categoryRevenueLoading ? "wait" : "pointer", opacity: !categoryModalHasCurrencyBreakdown || categoryRevenueLoading ? 0.6 : 1 }}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {categoryRevenueExportStatus ? (
              <span role="status" style={{ color: theme.muted, fontSize: "0.82rem" }}>{categoryRevenueExportStatus}</span>
            ) : null}
          </div>
          <button
            ref={categoryRevenueCloseButtonRef}
            type="button"
            className="gfx-analytics__category-revenue-close"
            aria-label={`Close ${categoryModalCloseLabel} details`}
            onClick={closeCategoryRevenueModal}
            style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", background: theme.surface, color: theme.text, padding: "5px 10px", fontSize: "1.1rem", cursor: "pointer" }}
          >
            ×
          </button>
        </div>
        <div className="gfx-analytics__category-revenue-content" style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
          {categoryRevenueDateFilter?.range === "custom" && (!categoryRevenueDateFilter.startDate || !categoryRevenueDateFilter.endDate || categoryRevenueDateFilter.startDate > categoryRevenueDateFilter.endDate) ? (
            <div role="alert" style={{ marginBottom: "12px", color: theme.error, fontSize: "0.84rem" }}>
              {!categoryRevenueDateFilter.startDate || !categoryRevenueDateFilter.endDate
                ? isOrderDetailsModal
                  ? "Choose both dates to load order details."
                  : "Choose both dates to load category revenue."
                : "Start date must be on or before the end date."}
            </div>
          ) : null}
          {categoryRevenueLoading ? (
            <div role="status" style={{ color: theme.muted }}>
              {isOrderDetailsModal ? "Loading order details…" : "Loading category revenue…"}
            </div>
          ) : categoryRevenueError ? (
            <div role="alert" style={{ color: theme.error }}>
              {isOrderDetailsModal
                ? "Unable to load order details for the selected filters. Please try again."
                : categoryRevenueError}
            </div>
          ) : categoryRevenueDateFilter?.range === "custom" && (!categoryRevenueDateFilter.startDate || !categoryRevenueDateFilter.endDate || categoryRevenueDateFilter.startDate > categoryRevenueDateFilter.endDate) ? (
            <div style={{ color: theme.muted }}>Choose a valid date range to view category revenue.</div>
          ) : !categoryModalHasCurrencyBreakdown ? (
            <div style={{ color: theme.muted }}>
              {isTopEntityModal
                ? `${categoryModalEntityName}-level currency details are unavailable from the current analytics API.`
                : "Category-level currency details are unavailable from the current analytics API."}
            </div>
          ) : isSubscriptionSoldModal ? (
            renderSubscriptionSoldOrdersTable()
          ) : isOrderValueModal ? (
            renderHighestValueOrdersTable()
          ) : categoryRevenueDetails.length ? (
            <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
              <table
                aria-label={isTopContributorsModal
                  ? "Contributor assets, uploads, orders and revenue by currency"
                  : `${categoryModalEntityName} orders and revenue by currency`}
                style={{ width: "100%", minWidth: `${Math.max(620, (isTopContributorsModal ? 500 : 300) + categoryModalCurrencyCodes.length * 120)}px`, borderCollapse: "collapse", textAlign: "left" }}
              >
                <thead>
                  <tr>
                    <th
                      scope="col"
                      aria-sort={categoryRevenueSort.key === "category" ? categoryRevenueSort.direction : "none"}
                      className="gfx-analytics__category-revenue-category-heading"
                      style={{ position: "sticky", top: 0, minWidth: "220px", padding: "11px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textTransform: "uppercase" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-start", gap: "10px" }}>
                        <button
                          type="button"
                          className="gfx-analytics__category-revenue-category-sort"
                          aria-label={`Sort by ${categoryModalEntityName} ${categoryRevenueSort.key === "category" && categoryRevenueSort.direction === "ascending" ? "descending" : "ascending"}`}
                          onClick={sortCategoryRevenueByCategory}
                          style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: 0, border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                        >
                          <span>{categoryModalEntityName}</span>
                          <span aria-hidden="true">{categoryRevenueSort.key === "category" ? (categoryRevenueSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                        </button>
                        {!isTopEntityModal ? (
                          <select
                            aria-label="Category type"
                            value={categoryRevenueLevel}
                            onChange={(event) => {
                              setCategoryRevenueLevel(event.target.value);
                              setCategoryRevenueSort({ key: "category", currency: "", direction: "ascending" });
                            }}
                            style={{ border: 0, padding: "0 2px", background: "transparent", color: theme.text, fontSize: "0.78rem", textTransform: "none", cursor: "pointer" }}
                          >
                            <option value="primary">Primary</option>
                            <option value="secondary">Secondary</option>
                          </select>
                        ) : null}
                      </div>
                    </th>
                    {isTopContributorsModal ? (
                      <>
                        <th
                          scope="col"
                          aria-sort={categoryRevenueSort.key === "approvedAssets" ? categoryRevenueSort.direction : "none"}
                          className="gfx-analytics__category-revenue-currency-heading"
                          style={{ position: "sticky", top: 0, minWidth: "110px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}
                        >
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by Assets (Approved) ${categoryRevenueSort.key === "approvedAssets" && categoryRevenueSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => sortCategoryRevenueByContributorAssetMetric("approvedAssets")}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                          >
                            <span>Assets (Approved)</span>
                            <span aria-hidden="true">{categoryRevenueSort.key === "approvedAssets" ? (categoryRevenueSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                        <th
                          scope="col"
                          aria-sort={categoryRevenueSort.key === "uploads" ? categoryRevenueSort.direction : "none"}
                          className="gfx-analytics__category-revenue-currency-heading"
                          style={{ position: "sticky", top: 0, minWidth: "90px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}
                        >
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by Uploads ${categoryRevenueSort.key === "uploads" && categoryRevenueSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => sortCategoryRevenueByContributorAssetMetric("uploads")}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                          >
                            <span>Uploads</span>
                            <span aria-hidden="true">{categoryRevenueSort.key === "uploads" ? (categoryRevenueSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                      </>
                    ) : null}
                    <th
                      scope="col"
                      aria-sort={categoryRevenueSort.key === "orders" ? categoryRevenueSort.direction : "none"}
                      className="gfx-analytics__category-revenue-currency-heading"
                      style={{ position: "sticky", top: 0, minWidth: "82px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}
                    >
                      <button
                        type="button"
                        className="gfx-analytics__category-revenue-order-sort"
                        aria-label={`Sort by Orders ${categoryRevenueSort.key === "orders" && categoryRevenueSort.direction === "ascending" ? "descending" : "ascending"}`}
                        onClick={sortCategoryRevenueByOrders}
                        style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                      >
                        <span>Orders</span>
                        <span aria-hidden="true">{categoryRevenueSort.key === "orders" ? (categoryRevenueSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                      </button>
                    </th>
                    {categoryModalCurrencyCodes.map((code) => (
                      <th
                        key={code}
                        scope="col"
                        aria-sort={categoryRevenueSort.key === "currency" && categoryRevenueSort.currency === code ? categoryRevenueSort.direction : "none"}
                        className="gfx-analytics__category-revenue-currency-heading"
                        style={{ position: "sticky", top: 0, minWidth: "100px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}
                      >
                        <button
                          type="button"
                          className="gfx-analytics__category-revenue-currency-sort"
                          aria-label={`Sort by ${code} revenue ${categoryRevenueSort.key === "currency" && categoryRevenueSort.currency === code && categoryRevenueSort.direction === "ascending" ? "descending" : "ascending"}`}
                          onClick={() => sortCategoryRevenueByCurrency(code)}
                          style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                        >
                          <span>{code}</span>
                          <span aria-hidden="true">{categoryRevenueSort.key === "currency" && categoryRevenueSort.currency === code ? (categoryRevenueSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {categoryRevenueDetails.map(({ category, approvedAssets, uploads, orders, currencyValues }) => (
                    <tr key={category} className="gfx-analytics__category-revenue-row">
                      <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>{category}</th>
                      {isTopContributorsModal ? (
                        <>
                          <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                            {approvedAssets === null ? "—" : formatNumber(approvedAssets)}
                          </td>
                          <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                            {uploads === null ? "—" : formatNumber(uploads)}
                          </td>
                        </>
                      ) : null}
                      <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                        {orders === null ? "—" : formatNumber(orders)}
                      </td>
                      {currencyValues.map(({ code, amount }) => (
                        <td key={code} style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                          {formatCurrencyByCode(amount, code, "narrowSymbol")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="gfx-analytics__category-revenue-total-row">
                    <th scope="row" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 750 }}>Total</th>
                    {isTopContributorsModal ? (
                      <>
                        <td title="All approved assets across contributors" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>
                          {categoryRevenueTotalApprovedAssets}
                        </td>
                        <td title="All uploaded assets" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>
                          {categoryRevenueTotalUploads}
                        </td>
                      </>
                    ) : null}
                    <td title="Completed and paid orders in the selected range" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>
                      {categoryRevenueTotalOrders}
                    </td>
                    {categoryRevenueTotals.map(({ code, amount }) => (
                      <td key={code} style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>
                        {formatCurrencyByCode(amount, code, "narrowSymbol")}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div style={{ color: theme.muted }}>
              {isTopEntityModal
                ? `No ${categoryModalEntityName.toLowerCase()} orders for the selected filters.`
                : "No category revenue for the selected filters."}
            </div>
          )}
        </div>
      </section>
    </div>
  );

  const exportRevenueDetailCsv = () => {
    if (!activeRevenueDetailConfig) return;
    try {
      const selectedDateRange = revenueDetailDateRangeLabel || "Custom range";
      const csvRows = [["Date range", selectedDateRange], []];
      if (activeRevenueDetail === "subscription") {
        csvRows.push(
          ["Subscription recurring revenue by currency", ...revenueDetailRunRateCurrencyCodes],
          ...revenueDetailRunRateRows.map(({ label, currencyValues }) => [
            label,
            ...revenueDetailRunRateCurrencyCodes.map((code) => currencyValues.find((currency) => currency.code === code)?.amount ?? "")
          ]),
          [],
          ["Subscription counts", "Selected range value"],
          ...revenueDetailCountRows.map(({ label, value }) => [label, value]),
          [],
          ["Subscription plan", "Paid orders", "Downloads", ...revenueDetailCurrencyCodes],
          ...revenueDetailRows.map(({ name, orders, downloads, currencyValues }) => [
            name,
            orders,
            downloads,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          [
            "Total",
            revenueDetailRows.reduce((total, row) => total + row.orders, 0),
            revenueDetailRows.reduce((total, row) => total + row.downloads, 0),
            ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]
        );
        csvRows.push(
          [],
          ["Subscription plan", "Collection", "Downloads", ...revenueDetailCurrencyCodes.map((code) => `Estimated value (${code})`)],
          ...revenueDetailRows.flatMap(({ name }) => (
            subscriptionPlanCollectionRows.get(name.toLocaleLowerCase()) || []
          ).map(({ name: collection, downloads, currencyValues }) => [
            name,
            collection,
            downloads,
            ...currencyValues.map(({ code, amount }) => (
              amount === null ? "" : formatCurrencyByCode(amount, code, "narrowSymbol")
            ))
          ]))
        );
        if (subscriptionPurchaseActivityRows.length) {
          csvRows.push(
            [],
            [
              "Recorded subscription purchase activity (unverified)",
              "Orders",
              ...subscriptionPurchaseActivityCurrencyCodes
            ],
            ...subscriptionPurchaseActivityRows.map(({ name, purchaseActivityCount, recordedValues }) => [
              name,
              purchaseActivityCount,
              ...recordedValues.map(({ code, amount }) => (
                amount === null ? "" : formatCurrencyByCode(amount, code, "narrowSymbol")
              ))
            ])
          );
        }
      } else if (activeRevenueDetail === "currency") {
        csvRows.push(
          ["Currency", "Revenue", "Completed orders"],
          ...revenueDetailRows.map(({ name, revenue, completedOrders }) => [
            name,
            formatCurrencyByCode(revenue, name, "narrowSymbol"),
            completedOrders
          ])
        );
      } else if (activeRevenueDetail === "asset") {
        csvRows.push(
          ["Asset", "Collection", ...revenueDetailCurrencyCodes],
          ...revenueDetailRows.map(({ name, collection, currencyValues }) => [
            name,
            collection,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          ["Total", "", ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))]
        );
      } else if (activeRevenueDetail === "country") {
        const countryCsvRows = revenueDetailRows.flatMap(({ name, orders, currencyValues }) => [
          [
            name,
            "",
            orders,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ],
          ...(countryStateRevenueRows.get(name) || []).map((state) => [
            name,
            state.name === "Unknown" ? "Unknown / Not recorded" : state.name,
            state.orders,
            ...state.currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ])
        ]);
        csvRows.push(
          ["Country", "State/Province", "Orders", ...revenueDetailCurrencyCodes],
          ...countryCsvRows,
          ["Total", "", revenueDetailRows.reduce((total, row) => total + row.orders, 0), ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))]
        );
      } else if (activeRevenueDetail === "gateway") {
        csvRows.push(
          ["Gateway", "Orders", ...revenueDetailCurrencyCodes],
          ...revenueDetailRows.map(({ name, orders, currencyValues }) => [
            name,
            orders,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          ["Total", revenueDetailRows.reduce((total, row) => total + row.orders, 0), ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))]
        );
      } else {
        csvRows.push(
          [activeRevenueDetailConfig.entityLabel, ...revenueDetailCurrencyCodes],
          ...revenueDetailRows.map(({ name, currencyValues }) => [
            name,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          ["Total", ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))]
        );
      }

      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      const activeDateFilter = revenueDetailDateFilters[activeRevenueDetail];
      const filenameRange = activeDateFilter?.range === "custom"
        ? `${activeDateFilter.startDate}-${activeDateFilter.endDate}`
        : activeDateFilter?.range || "range";
      link.download = `${activeRevenueDetail}-revenue-${filenameRange}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
      setRevenueDetailExportStatus("CSV download started.");
    } catch (exportError) {
      console.error("Failed to export revenue detail CSV.", exportError);
      setRevenueDetailExportStatus("CSV export failed.");
    }
  };

  const renderRevenueDetailModal = () => {
    if (!activeRevenueDetailConfig) return null;
    const isSubscriptionDetail = activeRevenueDetail === "subscription";
    const activeDateFilter = revenueDetailDateFilters[activeRevenueDetail];
    const isDetailLoading = revenueDetailLoadingByKey[activeRevenueDetail] || false;
    const detailError = revenueDetailErrorByKey[activeRevenueDetail] || "";
    const hasValidDateRange = activeDateFilter?.range !== "custom" || (
      Boolean(activeDateFilter.startDate) &&
      Boolean(activeDateFilter.endDate) &&
      activeDateFilter.startDate <= activeDateFilter.endDate
    );
    const exportDisabled = (
      isDetailLoading ||
      !hasValidDateRange ||
      Boolean(detailError)
    );

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeRevenueDetailModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          ref={revenueDetailDialogRef}
          className="gfx-analytics__category-revenue-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revenue-detail-modal-title"
          style={{ width: "min(900px, 100%)", maxHeight: "min(760px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div className="gfx-analytics__category-revenue-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">Revenue insights</span>
              <div id="revenue-detail-modal-title" className="gfx-analytics__category-revenue-title">{activeRevenueDetailConfig.title}</div>
              <div className="gfx-analytics__category-revenue-subtitle">
                {isSubscriptionDetail
                  ? `Subscription activity for ${(revenueDetailDateRangeLabel || "custom range").toLowerCase()}. The active count includes currently active subscriptions only. MRR/ARR include active subscriptions with remaining quota plus subscriptions whose quota was fully completed within validity, even if their term has ended; values use stored amounts and durations, not verified paid revenue. Completions use the date the download quota was reached, while expirations and cancellations use their event dates. Pending, rejected, and revoked subscriptions are excluded from completed and expired counts.`
                  : `Detailed breakdown for ${(revenueDetailDateRangeLabel || "custom range").toLowerCase()}.`}
              </div>
            </div>
            <button
              ref={revenueDetailCloseButtonRef}
              type="button"
              className="gfx-analytics__category-revenue-close"
              aria-label={`Close ${activeRevenueDetailConfig.title} details`}
              onClick={closeRevenueDetailModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", background: theme.surface, color: theme.text, padding: "5px 10px", fontSize: "1.1rem", cursor: "pointer" }}
            >
              ×
            </button>
          </div>
          <div className="gfx-analytics__category-revenue-content" style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            <div className="gfx-analytics__category-revenue-toolbar" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "16px" }}>
              <>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.84rem" }}>
                    <span>Date range</span>
                    <select
                      aria-label={`${activeRevenueDetailConfig.title} date range`}
                      value={activeDateFilter?.range || "30d"}
                      onChange={(event) => {
                        void updateRevenueDetailDateFilter(activeRevenueDetail, {
                          ...activeDateFilter,
                          range: event.target.value
                        });
                      }}
                      style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 9px", background: theme.surface, color: theme.text }}
                    >
                      {ANALYTICS_DATE_RANGES.map((range) => (
                        <option key={range.value} value={range.value}>{range.label}</option>
                      ))}
                    </select>
                  </label>
                {activeDateFilter?.range === "custom" ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <AnalyticsDatePicker
                      label="From"
                      value={activeDateFilter.startDate || ""}
                      onChange={(startDate) => {
                        void updateRevenueDetailDateFilter(activeRevenueDetail, { ...activeDateFilter, startDate });
                      }}
                    />
                    <AnalyticsDatePicker
                      label="To"
                      value={activeDateFilter.endDate || ""}
                      alignRight
                      onChange={(endDate) => {
                        void updateRevenueDetailDateFilter(activeRevenueDetail, { ...activeDateFilter, endDate });
                      }}
                    />
                  </div>
                ) : null}
              </>
              {isSearchableRevenueDetail ? (
                <input
                  type="search"
                  aria-label={revenueDetailSearchLabel}
                  placeholder={revenueDetailSearchPlaceholder}
                  value={revenueDetailSearchTerm}
                  onChange={(event) => setRevenueDetailSearchTerm(event.target.value)}
                  style={{ flex: "0 1 250px", width: "250px", height: "40px", boxSizing: "border-box", maxWidth: "100%", marginInline: "auto", padding: "8px 10px", border: `1px solid ${theme.border}`, borderRadius: "8px", background: theme.surface, color: theme.text, font: "inherit", fontSize: "0.84rem" }}
                />
              ) : null}
              <button
                type="button"
                className="gfx-analytics__category-revenue-export"
                aria-label={`Export ${activeRevenueDetailConfig.title} table as CSV`}
                onClick={exportRevenueDetailCsv}
                disabled={exportDisabled}
                style={{ marginLeft: isSearchableRevenueDetail ? 0 : "auto", border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "8px 12px", background: theme.surface, color: theme.text, cursor: exportDisabled ? "not-allowed" : "pointer", opacity: exportDisabled ? 0.6 : 1 }}
              >
                Export CSV
              </button>
              {revenueDetailExportStatus ? (
                <span role="status" style={{ color: theme.muted, fontSize: "0.82rem" }}>{revenueDetailExportStatus}</span>
              ) : null}
            </div>
            {activeDateFilter?.range === "custom" && !hasValidDateRange ? (
              <div role="alert" style={{ marginBottom: "12px", color: theme.error, fontSize: "0.84rem" }}>
                {!activeDateFilter.startDate || !activeDateFilter.endDate
                  ? "Choose both dates to load revenue."
                  : "Start date must be on or before the end date."}
              </div>
            ) : null}
            {isDetailLoading ? (
              <div role="status" style={{ color: theme.muted }}>Loading revenue details…</div>
            ) : detailError ? (
              <div role="alert" style={{ color: theme.error }}>{detailError}</div>
            ) : !hasValidDateRange ? (
              <div style={{ color: theme.muted }}>Choose a valid date range to view revenue details.</div>
            ) : isSubscriptionDetail ? (
              <>
                <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                  <table aria-label="Subscription recurring revenue by currency" style={{ width: "100%", minWidth: `${Math.max(420, 180 + revenueDetailRunRateCurrencyCodes.length * 120)}px`, borderCollapse: "collapse", textAlign: "left" }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textTransform: "uppercase" }}>Metric</th>
                        {revenueDetailRunRateCurrencyCodes.map((code) => (
                          <th key={code} scope="col" style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right", textTransform: "uppercase" }}>{code}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {revenueDetailRunRateRows.map(({ label, currencyValues }) => (
                        <tr key={label} className="gfx-analytics__category-revenue-row">
                          <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>{label}</th>
                          {revenueDetailRunRateCurrencyCodes.map((code) => {
                            const currencyValue = currencyValues.find((currency) => currency.code === code);
                            return (
                              <td key={code} style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                                {currencyValue ? formatCurrencyByCode(currencyValue.amount, code) : "—"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain", marginTop: "14px" }}>
                  <table aria-label="Subscription counts for selected range" style={{ width: "100%", minWidth: "420px", borderCollapse: "collapse", textAlign: "left" }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textTransform: "uppercase" }}>Metric</th>
                        <th scope="col" style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right", textTransform: "uppercase" }}>Selected range value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {revenueDetailCountRows.map(({ label, value }) => (
                        <tr key={label} className="gfx-analytics__category-revenue-row">
                          <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>{label}</th>
                          <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {subscriptionPurchaseActivityRows.length ? (
                  <section aria-label="Recorded subscription purchase activity" style={{ marginTop: "20px" }}>
                    <h3 style={{ margin: "0 0 10px", color: theme.text, fontSize: "0.95rem" }}>Recorded purchase activity (unverified)</h3>
                    <p style={{ margin: "0 0 10px", color: theme.muted, fontSize: "0.82rem" }}>
                      These amounts were recorded on subscription purchase activity, but have no matching paid order or payment. They are shown for reference and are not included in revenue.
                    </p>
                    <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                      <table aria-label="Unverified subscription purchase activity by plan and currency" style={{ width: "100%", minWidth: `${Math.max(620, 340 + subscriptionPurchaseActivityCurrencyCodes.length * 140)}px`, borderCollapse: "collapse", textAlign: "left" }}>
                        <thead>
                          <tr>
                            {[
                              { key: "plan", label: "Subscription plan", align: "left" },
                              { key: "records", label: "Orders", align: "right" },
                              ...subscriptionPurchaseActivityCurrencyCodes.map((code) => ({
                                key: code,
                                label: code,
                                align: "right"
                              }))
                            ].map(({ key, label, align }) => (
                              <th key={key} scope="col" style={{ minWidth: key === "plan" ? "180px" : "120px", padding: "10px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: align, textTransform: "uppercase", whiteSpace: "nowrap" }}>{label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {subscriptionPurchaseActivityRows.map(({ name, purchaseActivityCount, recordedValues }) => (
                            <tr key={name}>
                              <th scope="row" style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 600 }}>{name}</th>
                              <td style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(purchaseActivityCount)}</td>
                              {recordedValues.map(({ code, amount }) => (
                                <td key={code} style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                                  {amount === null ? "—" : formatCurrencyByCode(amount, code, "narrowSymbol")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" style={{ padding: "10px 12px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 700 }}>Total orders</th>
                            <td style={{ padding: "10px 12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 700 }}>{formatNumber(subscriptionPurchaseActivityRows.reduce((total, row) => total + row.purchaseActivityCount, 0))}</td>
                            {subscriptionPurchaseActivityTotals.map(({ code, amount }) => (
                              <td key={code} style={{ padding: "10px 12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 700 }}>
                                {amount === null ? "—" : formatCurrencyByCode(amount, code, "narrowSymbol")}
                              </td>
                            ))}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </section>
                ) : null}
                <section aria-label="Revenue by Subscription Plan" style={{ marginTop: "20px" }}>
                  <h3 style={{ margin: "0 0 10px", color: theme.text, fontSize: "0.95rem" }}>Revenue by Subscription Plan</h3>
                  <p style={{ margin: "0 0 10px", color: theme.muted, fontSize: "0.82rem" }}>
                    Eligible active, completed, or expired subscriptions with no qualifying paid order appear with zero orders and revenue. Expand a plan to view its recorded downloads and estimated asset value by collection; estimates use current configured prices and are not revenue.
                  </p>
                  {revenueDetailRows.length ? (
                    <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                      <table aria-label="Revenue by Subscription Plan by currency" style={{ width: "100%", minWidth: "720px", borderCollapse: "collapse", textAlign: "left" }}>
                        <thead>
                          <tr>
                            {[
                              { key: "name", label: "Subscription plan", align: "left" },
                              { key: "orders", label: "Paid orders", align: "right" },
                              { key: "downloads", label: "Downloads", align: "right" },
                              ...revenueDetailCurrencyCodes.map((code) => ({ key: code, label: code, align: "right" }))
                            ].map(({ key, label, align }) => {
                              const sortLabel = key === "name"
                                ? "subscription plan"
                                : key === "orders"
                                  ? "paid orders"
                                  : key === "downloads"
                                    ? "downloads"
                                    : `${key} revenue`;
                              const isSorted = revenueDetailSort.currency === key;
                              return (
                                <th key={key} scope="col" aria-sort={isSorted ? revenueDetailSort.direction : "none"} style={{ position: "sticky", top: 0, minWidth: key === "name" ? "180px" : "100px", padding: "11px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: align, textTransform: "uppercase" }}>
                                  <button
                                    type="button"
                                    className="gfx-analytics__category-revenue-currency-sort"
                                    aria-label={`Sort by ${sortLabel} ${isSorted && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                                    onClick={() => setRevenueDetailSort((current) => ({ currency: key, direction: current.currency === key && current.direction === "ascending" ? "descending" : "ascending" }))}
                                    style={{ display: "inline-flex", alignItems: "center", justifyContent: align === "right" ? "flex-end" : "flex-start", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer", textAlign: align }}
                                  >
                                    <span>{label}</span>
                                    <span aria-hidden="true">{isSorted ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                                  </button>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {revenueDetailRows.map(({ name, orders, downloads, currencyValues }) => {
                            const collectionRows = subscriptionPlanCollectionRows.get(name.toLocaleLowerCase()) || [];
                            const collectionDownloadTotal = collectionRows.reduce((total, row) => total + row.downloads, 0);
                            const collectionValueTotals = revenueDetailCurrencyCodes.map((code) => {
                              const values = collectionRows
                                .map((row) => row.currencyValues.find((value) => value.code === code)?.amount)
                                .filter((amount) => amount !== null && amount !== undefined);
                              return {
                                code,
                                amount: values.length ? values.reduce((total, amount) => total + amount, 0) : null
                              };
                            });
                            const isExpanded = expandedSubscriptionPlanName === name;
                            const breakdownId = `subscription-plan-collections-${encodeURIComponent(name)}`;
                            return (
                              <Fragment key={name}>
                                <tr className="gfx-analytics__category-revenue-row">
                                  <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>
                                    <button
                                      type="button"
                                      className="gfx-analytics__subscription-plan-toggle"
                                      aria-expanded={isExpanded}
                                      aria-controls={breakdownId}
                                      onClick={() => setExpandedSubscriptionPlanName((current) => current === name ? "" : name)}
                                      style={{ display: "inline-flex", alignItems: "center", gap: "7px", width: "100%", padding: 0, border: 0, background: "transparent", color: theme.text, font: "inherit", fontWeight: 650, textAlign: "left", cursor: "pointer" }}
                                    >
                                      <span aria-hidden="true">{isExpanded ? "−" : "+"}</span>
                                      <span>{name}</span>
                                    </button>
                                  </th>
                                  <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(orders)}</td>
                                  <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(downloads)}</td>
                                  {currencyValues.map(({ code, amount }) => (
                                    <td key={code} style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                                  ))}
                                </tr>
                                <tr id={breakdownId} hidden={!isExpanded}>
                                  <td colSpan={3 + revenueDetailCurrencyCodes.length} style={{ padding: "8px 12px 12px", background: theme.surface, borderBottom: `1px solid ${theme.border}` }}>
                                    <table aria-label={`Subscription downloads and estimated value by collection for ${name}`} style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                                      <thead>
                                        <tr>
                                          <th scope="col" style={{ padding: "8px 10px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.74rem", textTransform: "uppercase" }}>Collection</th>
                                          <th scope="col" style={{ padding: "8px 10px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.74rem", textAlign: "right", textTransform: "uppercase" }}>Downloads</th>
                                          {revenueDetailCurrencyCodes.map((code) => (
                                            <th key={code} scope="col" style={{ padding: "8px 10px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.74rem", textAlign: "right", textTransform: "uppercase", whiteSpace: "nowrap" }}>Est. value ({code})</th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {collectionRows.length ? collectionRows.map(({ name: collection, downloads, currencyValues }) => (
                                          <tr key={collection}>
                                            <th scope="row" style={{ padding: "8px 10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 500 }}>{collection}</th>
                                            <td style={{ padding: "8px 10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(downloads)}</td>
                                            {revenueDetailCurrencyCodes.map((code) => {
                                              const amount = currencyValues.find((value) => value.code === code)?.amount ?? null;
                                              return (
                                                <td key={code} style={{ padding: "8px 10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                                                  {amount === null ? "—" : formatCurrencyByCode(amount, code, "narrowSymbol")}
                                                </td>
                                              );
                                            })}
                                          </tr>
                                        )) : (
                                          <tr>
                                            <td colSpan={2 + revenueDetailCurrencyCodes.length} style={{ padding: "8px 10px", color: theme.muted }}>No subscription downloads in the selected range.</td>
                                          </tr>
                                        )}
                                      </tbody>
                                      {collectionRows.length ? (
                                        <tfoot>
                                          <tr>
                                            <th scope="row" style={{ padding: "8px 10px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 700 }}>Total downloads</th>
                                            <td style={{ padding: "8px 10px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 700 }}>{formatNumber(collectionDownloadTotal)}</td>
                                            {collectionValueTotals.map(({ code, amount }) => (
                                              <td key={code} style={{ padding: "8px 10px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 700 }}>
                                                {amount === null ? "—" : formatCurrencyByCode(amount, code, "narrowSymbol")}
                                              </td>
                                            ))}
                                          </tr>
                                        </tfoot>
                                      ) : null}
                                    </table>
                                  </td>
                                </tr>
                              </Fragment>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="gfx-analytics__category-revenue-total-row">
                            <th scope="row" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 750 }}>Total</th>
                            <td style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>{formatNumber(revenueDetailRows.reduce((total, row) => total + row.orders, 0))}</td>
                            <td style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>{formatNumber(revenueDetailRows.reduce((total, row) => total + row.downloads, 0))}</td>
                            {revenueDetailTotals.map(({ code, amount }) => (
                              <td key={code} style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                            ))}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <div style={{ color: theme.muted }}>
                      {revenueDetailSearchTerm.trim()
                        ? "No subscription plans match your search."
                        : "No subscription plan revenue for the selected filters."}
                    </div>
                  )}
                </section>
              </>
            ) : activeRevenueDetail === "currency" ? (
              <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                <table aria-label="Revenue by currency details" style={{ width: "100%", minWidth: "520px", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr>
                      {[
                        { key: "name", label: "Currency", align: "left" },
                        { key: "revenue", label: "Revenue", align: "right" },
                        { key: "orders", label: "Completed orders", align: "right" }
                      ].map((column) => (
                        <th key={column.key} scope="col" aria-sort={revenueDetailSort.currency === column.key ? revenueDetailSort.direction : "none"} style={{ padding: "11px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: column.align, textTransform: "uppercase" }}>
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by ${column.label.toLowerCase()} ${revenueDetailSort.currency === column.key && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => setRevenueDetailSort((current) => ({ currency: column.key, direction: current.currency === column.key && current.direction === "ascending" ? "descending" : "ascending" }))}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: column.align === "right" ? "flex-end" : "flex-start", gap: "6px", width: "100%", border: 0, padding: "3px 0", background: "transparent", color: "inherit", font: "inherit", textAlign: column.align, cursor: "pointer" }}
                          >
                            <span>{column.label}</span>
                            <span aria-hidden="true">{revenueDetailSort.currency === column.key ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {revenueDetailRows.length ? revenueDetailRows.map(({ name, revenue, completedOrders }) => {
                      const collectionRows = currencyCollectionRows.get(name) || [];
                      const isExpanded = expandedCurrencyCode === name;
                      return (
                        <Fragment key={name}>
                          <tr className="gfx-analytics__category-revenue-row">
                            <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>
                              <button
                                type="button"
                                className="gfx-analytics__category-revenue-currency-sort gfx-analytics__country-revenue-toggle"
                                aria-label={`${isExpanded ? "Hide" : "Show"} collection revenue for ${name}`}
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedCurrencyCode((current) => current === name ? "" : name)}
                                style={{ display: "inline-flex", alignItems: "center", gap: "7px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.text, font: "inherit", fontWeight: 650, textAlign: "left", cursor: "pointer" }}
                              >
                                <span>{name}</span>
                                <span aria-hidden="true">{isExpanded ? "−" : "+"}</span>
                              </button>
                            </th>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(revenue, name, "narrowSymbol")}</td>
                            <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(completedOrders)}</td>
                          </tr>
                          {isExpanded ? collectionRows.length ? collectionRows.map((collection) => (
                            <tr key={`${name}-${collection.name}`} className="gfx-analytics__category-revenue-row">
                              <th scope="row" style={{ padding: "10px 12px 10px 30px", color: isDarkMode ? "#b0b0b0" : "#666666", borderBottom: `1px solid ${theme.border}`, fontWeight: 400 }}>
                                {collection.name}
                              </th>
                              <td style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(collection.revenue, name, "narrowSymbol")}</td>
                              <td style={{ padding: "10px 12px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>
                                {collection.orders === null ? "—" : formatNumber(collection.orders)}
                              </td>
                            </tr>
                          )) : (
                            <tr className="gfx-analytics__category-revenue-row">
                              <td colSpan={3} style={{ padding: "10px 12px 10px 30px", color: theme.muted, borderBottom: `1px solid ${theme.border}` }}>No collection revenue recorded for {name}.</td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    }) : (
                      <tr>
                        <td colSpan={3} style={{ padding: "14px 12px", color: theme.muted, textAlign: "center" }}>No currency revenue for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : revenueDetailRows.length ? (
              <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                <table aria-label={`${activeRevenueDetailConfig.title} by currency`} style={{ width: "100%", minWidth: `${Math.max(560, (activeRevenueDetail === "asset" ? 360 : 220) + revenueDetailCurrencyCodes.length * 120)}px`, borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr>
                      <th
                        scope="col"
                        aria-sort={isSearchableRevenueDetail && revenueDetailSort.currency === "name" ? revenueDetailSort.direction : "none"}
                        style={{ position: "sticky", top: 0, minWidth: "180px", padding: "11px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textTransform: "uppercase" }}
                      >
                        {isSearchableRevenueDetail ? (
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by ${revenueDetailSortNameLabel} ${revenueDetailSort.currency === "name" && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => setRevenueDetailSort((current) => ({
                              currency: "name",
                              direction: current.currency === "name" && current.direction === "ascending" ? "descending" : "ascending"
                            }))}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-start", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer", textAlign: "left" }}
                          >
                            <span>{activeRevenueDetailConfig.entityLabel}</span>
                            <span aria-hidden="true">{revenueDetailSort.currency === "name" ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        ) : activeRevenueDetailConfig.entityLabel}
                      </th>
                      {["country", "license", "gateway"].includes(activeRevenueDetail) ? (
                        <th scope="col" aria-sort={revenueDetailSort.currency === "orders" ? revenueDetailSort.direction : "none"} style={{ position: "sticky", top: 0, minWidth: "100px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}>
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by orders ${revenueDetailSort.currency === "orders" && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => setRevenueDetailSort((current) => ({ currency: "orders", direction: current.currency === "orders" && current.direction === "ascending" ? "descending" : "ascending" }))}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                          >
                            <span>Orders</span>
                            <span aria-hidden="true">{revenueDetailSort.currency === "orders" ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                      ) : null}
                      {activeRevenueDetail === "asset" ? (
                        <th
                          scope="col"
                          aria-sort={revenueDetailSort.currency === "collection" ? revenueDetailSort.direction : "none"}
                          style={{ position: "sticky", top: 0, minWidth: "180px", padding: "11px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textTransform: "uppercase" }}
                        >
                          <button
                            type="button"
                            className="gfx-analytics__category-revenue-currency-sort"
                            aria-label={`Sort by collection ${revenueDetailSort.currency === "collection" && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => setRevenueDetailSort((current) => ({
                              currency: "collection",
                              direction: current.currency === "collection" && current.direction === "ascending" ? "descending" : "ascending"
                            }))}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-start", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer", textAlign: "left" }}
                          >
                            <span>Collection</span>
                            <span aria-hidden="true">{revenueDetailSort.currency === "collection" ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                      ) : null}
                      {revenueDetailCurrencyCodes.map((code) => (
                        <th key={code} scope="col" aria-sort={revenueDetailSort.currency === code ? revenueDetailSort.direction : "none"} style={{ position: "sticky", top: 0, minWidth: "100px", padding: "8px 12px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.78rem", textAlign: "right" }}>
                          <button
                            type="button"
                            className={isSearchableRevenueDetail ? "gfx-analytics__category-revenue-currency-sort" : undefined}
                            aria-label={`Sort by ${code} revenue ${revenueDetailSort.currency === code && revenueDetailSort.direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => setRevenueDetailSort((current) => ({ currency: code, direction: current.currency === code && current.direction === "ascending" ? "descending" : "ascending" }))}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer" }}
                          >
                            <span>{code}</span>
                            <span aria-hidden="true">{revenueDetailSort.currency === code ? (revenueDetailSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {revenueDetailRows.map(({ name, collection, orders, currencyValues }) => {
                      const assetRowKey = activeRevenueDetail === "asset" ? `${name}-${collection}` : name;
                      const stateRows = activeRevenueDetail === "country" ? countryStateRevenueRows.get(name) || [] : [];
                      const licenseCollections = activeRevenueDetail === "license" ? licenseCollectionRows.get(name) || [] : [];
                      const isExpanded = activeRevenueDetail === "country"
                        ? expandedCountryName === name
                        : activeRevenueDetail === "license" && expandedLicenseName === name;
                      return (
                        <Fragment key={assetRowKey}>
                          <tr className="gfx-analytics__category-revenue-row">
                            <th scope="row" style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: activeRevenueDetail === "asset" || name === "India" ? 750 : 650 }}>
                              {["country", "license"].includes(activeRevenueDetail) ? (
                                <button
                                  type="button"
                                  className="gfx-analytics__category-revenue-currency-sort gfx-analytics__country-revenue-toggle"
                                  aria-label={`${isExpanded ? "Hide" : "Show"} ${activeRevenueDetail === "country" ? "state/province" : "collection"} revenue for ${name}`}
                                  aria-expanded={isExpanded}
                                  disabled={activeRevenueDetail === "country" && !stateRows.length}
                                  onClick={() => activeRevenueDetail === "country"
                                    ? setExpandedCountryName((current) => current === name ? "" : name)
                                    : setExpandedLicenseName((current) => current === name ? "" : name)}
                                  style={{ display: "inline-flex", alignItems: "center", gap: "7px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.text, font: "inherit", fontWeight: name === "India" ? 750 : 650, textAlign: "left", cursor: activeRevenueDetail === "country" && !stateRows.length ? "default" : "pointer" }}
                                >
                                  <span>{name}</span>
                                  {stateRows.length || activeRevenueDetail === "license" ? <span aria-hidden="true">{isExpanded ? "−" : "+"}</span> : null}
                                </button>
                              ) : name}
                            </th>
                            {["country", "license", "gateway"].includes(activeRevenueDetail) ? (
                              <td style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(orders)}</td>
                            ) : null}
                            {activeRevenueDetail === "asset" ? (
                              <td style={{ padding: "12px", color: isDarkMode ? "#b0b0b0" : "#666666", borderBottom: `1px solid ${theme.border}`, fontWeight: 400 }}>{collection || "Other / Unassigned"}</td>
                            ) : null}
                            {currencyValues.map(({ code, amount }) => (
                              <td key={code} style={{ padding: "12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                            ))}
                          </tr>
                          {isExpanded ? stateRows.map((state) => (
                            <tr key={`${name}-${state.name}`} className="gfx-analytics__category-revenue-row">
                              <th scope="row" style={{ padding: "10px 12px 10px 30px", color: isDarkMode ? "#b0b0b0" : "#666666", borderBottom: `1px solid ${theme.border}`, fontWeight: 400 }}>
                                {state.name === "Unknown" ? "Unknown / Not recorded" : state.name}
                              </th>
                              {activeRevenueDetail === "country" ? (
                                <td style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(state.orders)}</td>
                              ) : null}
                              {state.currencyValues.map(({ code, amount }) => (
                                <td key={code} style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                              ))}
                            </tr>
                          )) : null}
                          {activeRevenueDetail === "license" && isExpanded ? licenseCollections.length ? licenseCollections.map((licenseCollection) => (
                            <tr key={`${name}-${licenseCollection.name}`} className="gfx-analytics__category-revenue-row">
                              <th scope="row" style={{ padding: "10px 12px 10px 30px", color: isDarkMode ? "#b0b0b0" : "#666666", borderBottom: `1px solid ${theme.border}`, fontWeight: 400 }}>
                                {licenseCollection.name}
                              </th>
                              <td style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatNumber(licenseCollection.orders)}</td>
                              {licenseCollection.currencyValues.map(({ code, amount }) => (
                                <td key={code} style={{ padding: "10px 12px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                              ))}
                            </tr>
                          )) : (
                            <tr className="gfx-analytics__category-revenue-row">
                              <td colSpan={revenueDetailCurrencyCodes.length + 2} style={{ padding: "10px 12px 10px 30px", color: theme.muted, borderBottom: `1px solid ${theme.border}` }}>No collection revenue recorded for {name}.</td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="gfx-analytics__category-revenue-total-row">
                      <th scope="row" style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 750 }}>Total</th>
                      {["country", "license", "gateway"].includes(activeRevenueDetail) ? (
                        <td style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>{formatNumber(revenueDetailRows.reduce((total, row) => total + row.orders, 0))}</td>
                      ) : null}
                      {activeRevenueDetail === "asset" ? (
                        <td style={{ padding: "12px", borderTop: `2px solid ${theme.border}` }} />
                      ) : null}
                      {revenueDetailTotals.map(({ code, amount }) => (
                        <td key={code} style={{ padding: "12px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(amount, code, "narrowSymbol")}</td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div style={{ color: theme.muted }}>
                {isSearchableRevenueDetail && revenueDetailSearchTerm.trim()
                  ? `No ${revenueDetailSearchEntity} match your search.`
                  : `No ${activeRevenueDetailConfig.entityLabel.toLowerCase()} revenue for the selected filters.`}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  };

  useEffect(() => {
    if (!isCategoryRevenueModalOpen) return undefined;
    categoryRevenueCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCategoryRevenueModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCategoryRevenueModalOpen]);

  useEffect(() => {
    if (!isCategoryRevenueModalOpen || !isSubscriptionSoldModal) return undefined;
    if (subscriptionSoldOrdersTableScrollRef.current) {
      subscriptionSoldOrdersTableScrollRef.current.scrollLeft = 0;
    }
    return undefined;
  }, [isCategoryRevenueModalOpen, isSubscriptionSoldModal]);

  useEffect(() => {
    if (!isTopSellingAssetModalOpen) return undefined;
    topSellingAssetCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeTopSellingAssetModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTopSellingAssetModalOpen]);

  useEffect(() => {
    if (!isRepeatPurchaseModalOpen) return undefined;
    repeatPurchaseCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsRepeatPurchaseModalOpen(false);
        repeatPurchaseCardRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRepeatPurchaseModalOpen]);

  useEffect(() => {
    if (!isPurchaseFrequencyModalOpen) return undefined;
    purchaseFrequencyCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsPurchaseFrequencyModalOpen(false);
        purchaseFrequencyCardRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPurchaseFrequencyModalOpen]);

  useEffect(() => {
    if (!isCustomerLifetimeValueModalOpen) return undefined;
    customerLifetimeValueCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsCustomerLifetimeValueModalOpen(false);
        customerLifetimeValueCardRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCustomerLifetimeValueModalOpen]);

  useEffect(() => {
    if (!activeRevenueDetail) return undefined;
    revenueDetailCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        const activeCard = revenueDetailCardRefs.current.get(activeRevenueDetail);
        setActiveRevenueDetail(null);
        activeCard?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeRevenueDetail]);

  useEffect(() => {
    if (!categoryRevenueDateFilter) return;
    if (
      categoryRevenueDateFilter.range === filters.range &&
      categoryRevenueDateFilter.startDate === filters.startDate &&
      categoryRevenueDateFilter.endDate === filters.endDate
    ) {
      setCategoryRevenueAnalytics(analytics);
    }
  }, [analytics, categoryRevenueDateFilter, filters.endDate, filters.range, filters.startDate]);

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
  const getCurrencyValues = (metricKey) => (analytics.currencyRevenueMetrics || []).map((currency) => ({
    code: String(currency.name || "").trim().toUpperCase(),
    amount: Number(currency[metricKey] || 0)
  }));
  const hasCategoryCurrencyBreakdown = Array.isArray(categoryRevenueAnalytics?.categoryCurrencyBreakdown);
  const categoryCurrencyRows = hasCategoryCurrencyBreakdown ? categoryRevenueAnalytics.categoryCurrencyBreakdown : [];
  const categoryModalBreakdownKey = isOrderValueModal
    ? "highestValueOrders"
    : isSubscriptionSoldModal
      ? "subscriptionSoldOrders"
    : isTopCollectionsModal
      ? "currencyCollectionBreakdown"
    : isTopContributorsModal
      ? "contributorCurrencyBreakdown"
      : isTopCustomersModal
        ? "customerCurrencyBreakdown"
        : "categoryCurrencyBreakdown";
  const categoryModalHasCurrencyBreakdown = Array.isArray(categoryRevenueAnalytics?.[categoryModalBreakdownKey]);
  const categoryModalCurrencyRows = categoryModalHasCurrencyBreakdown
    ? categoryRevenueAnalytics[categoryModalBreakdownKey]
    : [];
  const isTopContributorOrCustomerModal = isTopContributorsModal || isTopCustomersModal;
  const hasEntityOrderCounts = !isTopContributorOrCustomerModal || categoryModalCurrencyRows.every((row) => (
    Number.isFinite(Number(row.orders))
  ));
  const hasContributorAssetCounts = !isTopContributorsModal || categoryModalCurrencyRows.every((row) => (
    Number.isFinite(Number(row.approvedAssets)) && Number.isFinite(Number(row.uploads))
  ));
  const categoryModalCurrencyCodes = [...new Set([
    ...(categoryRevenueAnalytics?.currencyRevenueMetrics || []).map((currency) => String(currency.name || "").trim().toUpperCase()),
    ...categoryModalCurrencyRows.map((row) => String(row.currency || "").trim().toUpperCase())
  ].filter(Boolean))];
  const categoryCurrencyTotals = hasCategoryCurrencyBreakdown ? categoryModalCurrencyCodes.map((code) => ({
    code,
    amount: categoryCurrencyRows.reduce(
      (total, row) => total + (String(row.currency || "").trim().toUpperCase() === code ? Number(row.revenue || 0) : 0),
      0
    )
  })) : null;
  const categoryRevenueCategories = categoryModalCurrencyRows.reduce((categories, row) => {
    const categoryParts = String(row.category || "")
      .split(",")
      .map((value) => value.trim());
    const primaryCategory = String(row.primaryCategory || categoryParts[0] || "").trim();
    const secondaryCategory = String(row.secondaryCategory || categoryParts[1] || "").trim();
    const selectedCategory = isTopCollectionsModal
      ? String(row.collection || "Other / Unassigned").trim()
      : isTopContributorsModal || isTopCustomersModal
        ? String(row.name || "").trim()
        : categoryRevenueLevel === "primary" ? primaryCategory : secondaryCategory;
    const category = selectedCategory && selectedCategory !== "—" ? selectedCategory : "Uncategorized";
    const rows = categories.get(category) || [];
    rows.push(row);
    categories.set(category, rows);
    return categories;
  }, new Map());
  const categoryOrderCountsByName = isTopContributorOrCustomerModal && hasEntityOrderCounts
    ? categoryModalCurrencyRows.reduce((counts, row) => {
      const name = String(row?.name || "").trim();
      if (name) counts.set(name, (counts.get(name) || 0) + Number(row.orders || 0));
      return counts;
    }, new Map())
    : isTopContributorOrCustomerModal
      ? new Map()
    : (
      isTopCollectionsModal
        ? getCollectionOrderBreakdown(categoryRevenueAnalytics)
        : categoryRevenueLevel === "primary"
          ? categoryRevenueAnalytics?.categoryOrderBreakdown || []
          : []
    ).reduce((counts, row) => {
      const category = String(row?.name || "").trim();
      if (category) counts.set(category, Number(row.value || 0));
      return counts;
    }, new Map());
  categoryOrderCountsByName.forEach((_, category) => {
    if (!categoryRevenueCategories.has(category)) categoryRevenueCategories.set(category, []);
  });
  const categoryRevenueDetails = [...categoryRevenueCategories]
    .map(([category, rows]) => ({
      category,
      approvedAssets: isTopContributorsModal && hasContributorAssetCounts
        ? Number(rows[0]?.approvedAssets)
        : null,
      uploads: isTopContributorsModal && hasContributorAssetCounts
        ? Number(rows[0]?.uploads)
        : null,
      orders: isTopContributorOrCustomerModal && !hasEntityOrderCounts
        ? null
        : categoryOrderCountsByName.has(category)
          ? categoryOrderCountsByName.get(category)
          : categoryModalCurrencyCodes.reduce((total, code) => {
            const orderField = categoryRevenueLevel === "primary" ? "primaryOrders" : "secondaryOrders";
            const currencyOrderCount = rows.reduce((maximum, row) => (
              String(row.currency || "").trim().toUpperCase() === code
                ? Math.max(maximum, Number(row[orderField] || 0))
                : maximum
            ), 0);
            return total + currencyOrderCount;
          }, 0),
      currencyValues: categoryModalCurrencyCodes.map((code) => ({
        code,
        amount: rows.reduce(
          (total, row) => total + (String(row.currency || "").trim().toUpperCase() === code ? Number(row.revenue || 0) : 0),
          0
        )
      }))
    }))
    .sort((left, right) => {
      if (categoryRevenueSort.key === "orders") {
        const orderDifference = left.orders - right.orders;
        if (orderDifference !== 0) {
          return categoryRevenueSort.direction === "ascending" ? orderDifference : -orderDifference;
        }
      } else if (categoryRevenueSort.key === "approvedAssets" || categoryRevenueSort.key === "uploads") {
        const metricDifference = Number(left[categoryRevenueSort.key] || 0) - Number(right[categoryRevenueSort.key] || 0);
        if (metricDifference !== 0) {
          return categoryRevenueSort.direction === "ascending" ? metricDifference : -metricDifference;
        }
      } else if (categoryRevenueSort.key === "currency" && categoryRevenueSort.currency) {
        const leftAmount = left.currencyValues.find(({ code }) => code === categoryRevenueSort.currency)?.amount || 0;
        const rightAmount = right.currencyValues.find(({ code }) => code === categoryRevenueSort.currency)?.amount || 0;
        const amountDifference = leftAmount - rightAmount;
        if (amountDifference !== 0) {
          return categoryRevenueSort.direction === "ascending" ? amountDifference : -amountDifference;
        }
      }
      const categoryDifference = left.category.localeCompare(right.category, undefined, { sensitivity: "base" });
      return categoryRevenueSort.key === "category" && categoryRevenueSort.direction === "descending"
        ? -categoryDifference
        : categoryDifference;
    });
  const categoryRevenueTotals = categoryModalCurrencyCodes.map((code) => ({
    code,
    amount: categoryRevenueDetails.reduce(
      (total, category) => total + (category.currencyValues.find((currency) => currency.code === code)?.amount || 0),
      0
    )
  }));
  const globalPublishedAssets = categoryRevenueAnalytics?.summary?.publishedAssets;
  const globalTotalAssets = categoryRevenueAnalytics?.summary?.totalAssets;
  const categoryRevenueTotalApprovedAssets = isTopContributorsModal
    ? globalPublishedAssets != null && Number.isFinite(Number(globalPublishedAssets))
      ? formatNumber(Number(globalPublishedAssets))
      : "—"
    : hasContributorAssetCounts
      ? formatNumber(categoryRevenueDetails.reduce((total, contributor) => total + Number(contributor.approvedAssets || 0), 0))
      : "—";
  const categoryRevenueTotalUploads = isTopContributorsModal
    ? globalTotalAssets != null && Number.isFinite(Number(globalTotalAssets))
      ? formatNumber(Number(globalTotalAssets))
      : "—"
    : hasContributorAssetCounts
      ? formatNumber(categoryRevenueDetails.reduce((total, contributor) => total + Number(contributor.uploads || 0), 0))
      : "—";
  const categoryRevenueTotalOrders = isTopContributorsModal
    ? hasEntityOrderCounts
      ? formatNumber(categoryRevenueDetails.reduce((total, contributor) => total + Number(contributor.orders || 0), 0))
      : "—"
    : Number.isFinite(Number(categoryRevenueAnalytics?.summary?.completedOrders))
      ? formatNumber(Number(categoryRevenueAnalytics.summary.completedOrders))
      : "—";
  const categoryRevenueDateRangeLabel = categoryRevenueDateFilter?.range === "custom"
    ? "Custom range"
    : ANALYTICS_DATE_RANGES.find(({ value }) => value === categoryRevenueDateFilter?.range)?.label || "Last 30 days";
  const formatRevenueDetailDateRange = (dateFilter) => dateFilter?.range === "custom"
    ? formatAnalyticsDateRange({
      startDate: dateFilter.startDate,
      endDate: dateFilter.endDate
    }) || "Custom range"
    : ANALYTICS_DATE_RANGES.find(({ value }) => value === dateFilter?.range)?.label || "Last 30 days";

  const revenueDetailDefinitions = {
    contributor: { title: "Revenue by Contributor", entityLabel: "Contributor", breakdownKey: "contributorCurrencyBreakdown" },
    asset: { title: "Revenue by Asset", entityLabel: "Asset", breakdownKey: "assetCurrencyBreakdown" },
    country: { title: "Revenue by Country", entityLabel: "Country", breakdownKey: "geographyCurrencyBreakdown" },
    currency: { title: "Revenue by Currency", entityLabel: "Currency" },
    license: { title: "Revenue by License Type", entityLabel: "License type", breakdownKey: "licenseCurrencyBreakdown" },
    subscription: { title: "Revenue by Subscription", entityLabel: "Subscription plan", breakdownKey: "subscriptionPlanBreakdown" },
    gateway: { title: "Revenue by Gateway", entityLabel: "Gateway", breakdownKey: "gatewayCurrencyBreakdown" },
    coupon: { title: "Revenue by Coupon", entityLabel: "Coupon", breakdownKey: "couponCurrencyBreakdown" }
  };
  const activeRevenueDetailConfig = revenueDetailDefinitions[activeRevenueDetail] || null;
  const isSearchableRevenueDetail = ["contributor", "asset", "country", "currency", "license", "subscription", "gateway"].includes(activeRevenueDetail);
  const revenueDetailSearchLabel = activeRevenueDetail === "contributor"
    ? "Search contributors by username"
    : activeRevenueDetail === "asset"
      ? "Search assets by name"
      : activeRevenueDetail === "country"
        ? "Search countries by name"
        : activeRevenueDetail === "currency"
          ? "Search currencies by code"
          : activeRevenueDetail === "license"
            ? "Search license types by name"
            : activeRevenueDetail === "subscription"
              ? "Search subscription plans by name"
              : "Search gateways by name";
  const revenueDetailSearchPlaceholder = activeRevenueDetail === "contributor"
    ? "Search username"
    : activeRevenueDetail === "asset"
      ? "Search asset name"
      : activeRevenueDetail === "country"
        ? "Search country"
        : activeRevenueDetail === "currency"
          ? "Search currency"
          : activeRevenueDetail === "license"
            ? "Search license type"
            : activeRevenueDetail === "subscription"
              ? "Search subscription plan"
              : "Search gateway";
  const revenueDetailSearchEntity = activeRevenueDetail === "contributor"
    ? "contributors"
    : activeRevenueDetail === "asset"
      ? "assets"
      : activeRevenueDetail === "country"
        ? "countries"
        : activeRevenueDetail === "currency"
          ? "currencies"
          : activeRevenueDetail === "license"
            ? "license types"
            : activeRevenueDetail === "subscription"
              ? "subscription plans"
              : "gateways";
  const revenueDetailSortNameLabel = activeRevenueDetail === "contributor"
    ? "contributor username"
    : activeRevenueDetail === "asset"
      ? "asset name"
      : activeRevenueDetail === "country"
        ? "country"
        : activeRevenueDetail === "currency"
          ? "currency code"
          : activeRevenueDetail === "license"
            ? "license type"
            : activeRevenueDetail === "subscription"
              ? "subscription plan"
              : "gateway";
  const activeRevenueDetailDateFilter = revenueDetailDateFilters[activeRevenueDetail] || null;
  const revenueDetailMatchesDashboardFilters = activeRevenueDetailDateFilter?.range === filters.range &&
      activeRevenueDetailDateFilter?.startDate === filters.startDate &&
      activeRevenueDetailDateFilter?.endDate === filters.endDate;
  const revenueDetailAnalytics = revenueDetailMatchesDashboardFilters
    ? analytics
    : revenueDetailAnalyticsByKey[activeRevenueDetail] || null;
  const revenueDetailDateRangeLabel = formatRevenueDetailDateRange(activeRevenueDetailDateFilter);
  const getRevenueDetailDateRangeLabel = (detailKey) => formatRevenueDetailDateRange(revenueDetailDateFilters[detailKey]);
  const revenueDetailCurrencyCodes = [...new Set([
    ...(revenueDetailAnalytics?.currencyRevenueMetrics || []).map((currency) => String(currency.name || "").trim().toUpperCase()),
    ...((activeRevenueDetailConfig?.breakdownKey && revenueDetailAnalytics?.[activeRevenueDetailConfig.breakdownKey]) || [])
      .map((row) => String(row.currency || "").trim().toUpperCase())
  ].filter(Boolean))];
  const countryStateRevenueRows = new Map();
  const countryOrderCounts = new Map();
  const countryStateOrderCounts = new Map();
  const currencyCollectionRows = new Map();
  const licenseCollectionRows = new Map();
  const subscriptionPlanCollectionRows = new Map();
  const licenseOrderCounts = new Map((revenueDetailAnalytics?.licenseBreakdown || []).map((row) => [
    String(row.name || "Unknown").trim() || "Unknown",
    Number(row.orders || 0)
  ]));
  if (activeRevenueDetail === "currency") {
    const collectionsByCurrency = new Map();
    const collectionRows = revenueDetailAnalytics?.currencyCollectionBreakdown?.length
      ? revenueDetailAnalytics.currencyCollectionBreakdown
      : revenueDetailAnalytics?.assetCurrencyBreakdown || [];
    const hasCollectionOrderCounts = Boolean(revenueDetailAnalytics?.currencyCollectionBreakdown?.length);
    for (const row of collectionRows) {
      const currency = String(row.currency || "").trim().toUpperCase();
      if (!currency) continue;

      const collection = String(row.collection || "Other / Unassigned").trim() || "Other / Unassigned";
      const collections = collectionsByCurrency.get(currency) || new Map();
      const current = collections.get(collection) || { revenue: 0, orders: 0 };
      current.revenue += Number(row.revenue || 0);
      if (hasCollectionOrderCounts) current.orders += Number(row.orders || 0);
      collections.set(collection, current);
      collectionsByCurrency.set(currency, collections);
    }

    for (const [currency, collections] of collectionsByCurrency) {
      currencyCollectionRows.set(currency, [...collections]
        .map(([name, values]) => ({
          name,
          revenue: values.revenue,
          orders: hasCollectionOrderCounts ? values.orders : null
        }))
        .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" })));
    }
  }
  if (activeRevenueDetail === "license") {
    const collectionsByLicense = new Map();
    for (const row of revenueDetailAnalytics?.licenseCollectionBreakdown || []) {
      const license = String(row.name || "Unknown").trim() || "Unknown";
      const collection = String(row.collection || "Other / Unassigned").trim() || "Other / Unassigned";
      const currency = String(row.currency || "").trim().toUpperCase();
      if (!currency) continue;

      const collections = collectionsByLicense.get(license) || new Map();
      const collectionValues = collections.get(collection) || { currencyTotals: new Map(), orders: 0 };
      collectionValues.currencyTotals.set(
        currency,
        (collectionValues.currencyTotals.get(currency) || 0) + Number(row.revenue || 0)
      );
      collectionValues.orders += Number(row.orders || 0);
      collections.set(collection, collectionValues);
      collectionsByLicense.set(license, collections);
    }

    for (const [license, collections] of collectionsByLicense) {
      licenseCollectionRows.set(license, [...collections]
        .map(([name, values]) => ({
          name,
          orders: values.orders,
          currencyValues: revenueDetailCurrencyCodes.map((code) => ({
            code,
            amount: values.currencyTotals.get(code) || 0
          }))
        }))
        .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" })));
    }
  }
  if (activeRevenueDetail === "subscription") {
    const downloadsByPlan = new Map();
    for (const row of revenueDetailAnalytics?.subscriptionPlanCollectionDownloads || []) {
      const plan = (String(row.name || "Unknown").trim() || "Unknown").toLocaleLowerCase();
      const collection = String(row.collection || "Other / Unassigned").trim() || "Other / Unassigned";
      const collections = downloadsByPlan.get(plan) || new Map();
      const current = collections.get(collection) || { downloads: 0, currencyTotals: new Map() };
      current.downloads += Number(row.downloads || 0);
      for (const value of row.estimatedValues || []) {
        const currency = String(value.currency || "").trim().toUpperCase();
        if (!currency) continue;
        current.currencyTotals.set(
          currency,
          (current.currencyTotals.get(currency) || 0) + Number(value.amount || 0)
        );
      }
      collections.set(collection, current);
      downloadsByPlan.set(plan, collections);
    }

    for (const [plan, collections] of downloadsByPlan) {
      subscriptionPlanCollectionRows.set(plan, [...collections]
        .map(([name, values]) => ({
          name,
          downloads: values.downloads,
          currencyValues: revenueDetailCurrencyCodes.map((code) => ({
            code,
            amount: values.currencyTotals.has(code) ? values.currencyTotals.get(code) : null
          }))
        }))
        .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" })));
    }
  }
  if (activeRevenueDetail === "country") {
    for (const row of revenueDetailAnalytics?.geographyDetails || []) {
      const country = String(row.country || "Unknown").trim() || "Unknown";
      const stateName = String(row.state || "Unknown").trim() || "Unknown";
      const state = stateName === "—" ? "Unknown" : stateName;
      const orders = Number(row.orders || 0);
      countryOrderCounts.set(country, (countryOrderCounts.get(country) || 0) + orders);
      const stateCounts = countryStateOrderCounts.get(country) || new Map();
      stateCounts.set(state, (stateCounts.get(state) || 0) + orders);
      countryStateOrderCounts.set(country, stateCounts);
    }

    const stateTotalsByCountry = new Map();
    for (const row of revenueDetailAnalytics?.geographyStateCurrencyBreakdown || []) {
      const country = String(row.country || "Unknown").trim() || "Unknown";
      const state = String(row.state || "Unknown").trim() || "Unknown";
      const currency = String(row.currency || "").trim().toUpperCase();
      if (!currency) continue;

      const stateTotals = stateTotalsByCountry.get(country) || new Map();
      const stateTotal = stateTotals.get(state) || { currencyTotals: new Map(), orders: 0 };
      stateTotal.currencyTotals.set(
        currency,
        (stateTotal.currencyTotals.get(currency) || 0) + Number(row.revenue || 0)
      );
      if (row.orders !== undefined && row.orders !== null) {
        stateTotal.orders += Number(row.orders || 0);
      }
      stateTotals.set(state, stateTotal);
      stateTotalsByCountry.set(country, stateTotals);
    }

    for (const [country, stateTotals] of stateTotalsByCountry) {
      countryStateRevenueRows.set(country, [...stateTotals].map(([state, { currencyTotals, orders }]) => ({
        name: state,
        orders: orders || countryStateOrderCounts.get(country)?.get(state) || 0,
        currencyValues: revenueDetailCurrencyCodes.map((code) => ({
          code,
          amount: currencyTotals.get(code) || 0
        }))
      })).sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" })));
    }
  }
  const revenueDetailGroupedRows = activeRevenueDetailConfig?.breakdownKey
    ? Array.from((revenueDetailAnalytics?.[activeRevenueDetailConfig.breakdownKey] || []).reduce((entities, row) => {
      const name = String(row.name || "Unknown").trim() || "Unknown";
      const collection = activeRevenueDetail === "asset"
        ? String(row.collection || "Other / Unassigned").trim() || "Other / Unassigned"
        : "";
      const key = activeRevenueDetail === "asset"
        ? JSON.stringify([name, collection])
        : activeRevenueDetail === "subscription"
          ? name.toLocaleLowerCase()
          : name;
      const entity = entities.get(key) || { name, collection, rows: [] };
      entity.rows.push(row);
      entities.set(key, entity);
      return entities;
    }, new Map()).values())
      .map(({ name, collection, rows }) => ({
        name,
        collection,
        ...(activeRevenueDetail === "subscription"
          ? {
            downloads: (subscriptionPlanCollectionRows.get(name.toLocaleLowerCase()) || [])
              .reduce((total, row) => total + row.downloads, 0)
          }
          : {}),
        orders: activeRevenueDetail === "license"
          ? licenseOrderCounts.get(name) || 0
          : rows.some((row) => row.orders !== undefined && row.orders !== null)
            ? rows.reduce((total, row) => total + Number(row.orders || 0), 0)
            : countryOrderCounts.get(name) || 0,
        currencyValues: revenueDetailCurrencyCodes.map((code) => ({
          code,
          amount: rows.reduce(
            (total, row) => total + (String(row.currency || "").trim().toUpperCase() === code ? Number(row.revenue || 0) : 0),
            0
          )
        }))
      }))
    : [];
  const revenueDetailRows = activeRevenueDetail === "currency"
    ? [...(revenueDetailAnalytics?.currencyBreakdown || [])]
      .map((row) => ({
        name: String(row.name || "Unknown").trim() || "Unknown",
        revenue: Number(row.value || 0),
        completedOrders: Number(row.completedOrders || 0)
      }))
      .sort((left, right) => {
        const difference = revenueDetailSort.currency === "revenue"
          ? left.revenue - right.revenue
          : revenueDetailSort.currency === "orders"
            ? left.completedOrders - right.completedOrders
            : left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
        if (difference !== 0) return revenueDetailSort.direction === "ascending" ? difference : -difference;
        return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
      })
      .filter((row) => row.name.toLocaleLowerCase().includes(revenueDetailSearchTerm.trim().toLocaleLowerCase()))
    : [...revenueDetailGroupedRows].sort((left, right) => {
      if (activeRevenueDetail === "asset" && revenueDetailSort.currency === "collection") {
        const collectionDifference = String(left.collection || "").localeCompare(
          String(right.collection || ""),
          undefined,
          { sensitivity: "base" }
        );
        if (collectionDifference !== 0) {
          return revenueDetailSort.direction === "ascending" ? collectionDifference : -collectionDifference;
        }
      } else if (["country", "license", "subscription", "gateway"].includes(activeRevenueDetail) && revenueDetailSort.currency === "orders") {
        const orderDifference = left.orders - right.orders;
        if (orderDifference !== 0) {
          return revenueDetailSort.direction === "ascending" ? orderDifference : -orderDifference;
        }
      } else if (activeRevenueDetail === "subscription" && revenueDetailSort.currency === "downloads") {
        const downloadDifference = left.downloads - right.downloads;
        if (downloadDifference !== 0) {
          return revenueDetailSort.direction === "ascending" ? downloadDifference : -downloadDifference;
        }
      } else if (isSearchableRevenueDetail && revenueDetailSort.currency === "name") {
        const nameDifference = left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
        if (nameDifference !== 0) {
          return revenueDetailSort.direction === "ascending" ? nameDifference : -nameDifference;
        }
      } else if (revenueDetailSort.currency) {
        const leftAmount = left.currencyValues.find(({ code }) => code === revenueDetailSort.currency)?.amount || 0;
        const rightAmount = right.currencyValues.find(({ code }) => code === revenueDetailSort.currency)?.amount || 0;
        const amountDifference = leftAmount - rightAmount;
        if (amountDifference !== 0) {
          return revenueDetailSort.direction === "ascending" ? amountDifference : -amountDifference;
        }
      }
      return left.name.localeCompare(right.name, undefined, { sensitivity: "base" })
        || String(left.collection || "").localeCompare(String(right.collection || ""), undefined, { sensitivity: "base" });
    }).filter((row) => (
      !isSearchableRevenueDetail
      || row.name.toLocaleLowerCase().includes(revenueDetailSearchTerm.trim().toLocaleLowerCase())
    ));
  const visibleSubscriptionPlanNames = new Set(revenueDetailRows.map((row) => row.name.toLocaleLowerCase()));
  const subscriptionPurchaseActivityByPlan = new Map();
  const subscriptionPurchaseActivityCurrencySet = new Set(revenueDetailCurrencyCodes);
  if (activeRevenueDetail === "subscription") {
    for (const row of revenueDetailAnalytics?.subscriptionPlanBreakdown || []) {
      const name = String(row.name || "Unknown").trim() || "Unknown";
      const planKey = name.toLocaleLowerCase();
      const purchaseActivityCount = Number(row.purchaseActivityCount || 0);
      if (!purchaseActivityCount || !visibleSubscriptionPlanNames.has(planKey)) continue;

      const currency = String(row.currency || "").trim().toUpperCase();
      const current = subscriptionPurchaseActivityByPlan.get(planKey) || {
        name,
        purchaseActivityCount: 0,
        recordedAmounts: new Map()
      };
      current.purchaseActivityCount += purchaseActivityCount;
      if (currency) {
        subscriptionPurchaseActivityCurrencySet.add(currency);
        current.recordedAmounts.set(
          currency,
          (current.recordedAmounts.get(currency) || 0) + Number(row.recordedPurchaseAmount || 0)
        );
      }
      subscriptionPurchaseActivityByPlan.set(planKey, current);
    }
  }
  const subscriptionPurchaseActivityCurrencyCodes = [...subscriptionPurchaseActivityCurrencySet];
  const subscriptionPurchaseActivityRows = [...subscriptionPurchaseActivityByPlan.values()]
    .map(({ name, purchaseActivityCount, recordedAmounts }) => ({
      name,
      purchaseActivityCount,
      recordedValues: subscriptionPurchaseActivityCurrencyCodes.map((code) => ({
        code,
        amount: recordedAmounts.has(code) ? recordedAmounts.get(code) : null
      }))
    }))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
  const subscriptionPurchaseActivityTotals = subscriptionPurchaseActivityCurrencyCodes.map((code) => {
    const amounts = subscriptionPurchaseActivityRows
      .map((row) => row.recordedValues.find((value) => value.code === code)?.amount)
      .filter((amount) => amount !== null && amount !== undefined);
    return {
      code,
      amount: amounts.length ? amounts.reduce((total, amount) => total + amount, 0) : null
    };
  });
  const revenueDetailTotals = activeRevenueDetail === "currency"
    ? []
    : revenueDetailCurrencyCodes.map((code) => ({
      code,
      amount: revenueDetailRows.reduce(
        (total, row) => total + (row.currencyValues.find((currency) => currency.code === code)?.amount || 0),
        0
      )
    }));
  const revenueDetailSubscriptionMetrics = revenueDetailAnalytics?.subscriptionMetrics || {};
  const revenueDetailRunRateByCurrency = revenueDetailAnalytics?.subscriptionRunRateByCurrency || [];
  const revenueDetailRunRateCurrencyCodes = revenueDetailRunRateByCurrency.map(({ name }) => name);
  const revenueDetailRunRateRows = [
    {
      label: "Monthly recurring revenue",
      currencyValues: revenueDetailRunRateByCurrency.map((currency) => ({
        code: currency.name,
        amount: currency.selectedRangeMonthlyRecurringRevenue
      }))
    },
    {
      label: "Annual recurring revenue",
      currencyValues: revenueDetailRunRateByCurrency.map((currency) => ({
        code: currency.name,
        amount: currency.selectedRangeAnnualRecurringRevenue
      }))
    }
  ];
  const revenueDetailCountRows = [
    { label: "Active subscriptions", value: revenueDetailSubscriptionMetrics.activeSubscriptions || 0 },
    { label: "Completed subscriptions", value: revenueDetailSubscriptionMetrics.completedSubscriptions || 0 },
    { label: "Expired subscriptions", value: revenueDetailSubscriptionMetrics.expiredSubscriptions || 0 },
    { label: "Subscription cancellations", value: revenueDetailSubscriptionMetrics.subscriptionCancellations || 0 }
  ];
  const getRevenueDetailCurrencyTotals = (detailKey) => {
    const dateFilter = revenueDetailDateFilters[detailKey];
    const matchesDashboardFilters = dateFilter?.range === filters.range &&
      dateFilter?.startDate === filters.startDate &&
      dateFilter?.endDate === filters.endDate;
    const source = matchesDashboardFilters ? analytics : revenueDetailAnalyticsByKey[detailKey];
    if (!source) return [];
    if (detailKey === "currency") {
      return (source.currencyRevenueMetrics || []).map((currency) => ({
        code: String(currency.name || "").trim().toUpperCase(),
        amount: Number(currency.totalRevenue || 0)
      })).filter(({ code }) => code);
    }
    const breakdownKey = revenueDetailDefinitions[detailKey]?.breakdownKey;
    if (!breakdownKey) return null;
    const rows = source[breakdownKey] || [];
    const codes = [...new Set([
      ...(source.currencyRevenueMetrics || []).map((currency) => String(currency.name || "").trim().toUpperCase()),
      ...rows.map((row) => String(row.currency || "").trim().toUpperCase())
    ].filter(Boolean))];
    return codes.map((code) => ({
      code,
      amount: rows.reduce(
        (total, row) => total + (String(row.currency || "").trim().toUpperCase() === code ? Number(row.revenue || 0) : 0),
        0
      )
    }));
  };
  const revenueDetailDateControl = (title, detailKey) => (
    <select
      aria-label={`${title} date range`}
      className="gfx-analytics__category-card-date-range"
      value={revenueDetailDateFilters[detailKey]?.range || filters.range}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onChange={(event) => {
        event.stopPropagation();
        const nextFilter = { ...revenueDetailDateFilters[detailKey], range: event.target.value };
        void updateRevenueDetailDateFilter(detailKey, nextFilter);
        if (nextFilter.range === "custom") {
          setIsCategoryRevenueModalOpen(false);
          setActiveRevenueDetail(detailKey);
        }
      }}
    >
      {ANALYTICS_DATE_RANGES.map((range) => (
        <option key={range.value} value={range.value}>{range.label}</option>
      ))}
    </select>
  );
  const registerRevenueDetailCard = (detailKey) => (node) => {
    if (node) revenueDetailCardRefs.current.set(detailKey, node);
    else revenueDetailCardRefs.current.delete(detailKey);
  };
  const subscriptionDateFilter = revenueDetailDateFilters.subscription;
  const subscriptionMatchesDashboardFilters = subscriptionDateFilter?.range === filters.range &&
    subscriptionDateFilter?.startDate === filters.startDate &&
    subscriptionDateFilter?.endDate === filters.endDate;
  const subscriptionCardSource = subscriptionMatchesDashboardFilters
    ? analytics
    : revenueDetailAnalyticsByKey.subscription;
  const subscriptionCardCurrencyCodes = [...new Set([
    ...(subscriptionCardSource?.subscriptionRunRateByCurrency || [])
      .map((currency) => String(currency.name || "").trim().toUpperCase()),
    ...(subscriptionCardSource?.subscriptionPlanBreakdown || [])
      .map((row) => String(row.currency || "").trim().toUpperCase())
  ].filter(Boolean))];
  const subscriptionCardRevenueValues = subscriptionCardCurrencyCodes.map((code) => ({
    code,
    amount: (subscriptionCardSource?.subscriptionPlanBreakdown || [])
      .filter((row) => String(row.currency || "").trim().toUpperCase() === code)
      .reduce((total, row) => total + Number(row.revenue || 0), 0)
  }));
  const subscriptionCardLoading = revenueDetailLoadingByKey.subscription || false;
  const subscriptionCardError = revenueDetailErrorByKey.subscription || "";
  const subscriptionRunRateByCurrency = analytics.subscriptionRunRateByCurrency || [];
  const monthlyRunRateCurrencyValues = subscriptionRunRateByCurrency.map((currency) => ({
    code: currency.name,
    amount: currency.monthlyRecurringRevenue
  }));
  const annualRunRateCurrencyValues = subscriptionRunRateByCurrency.map((currency) => ({
    code: currency.name,
    amount: currency.annualRecurringRevenue
  }));

  const topSellingAssetCandidates = [...(analytics.assetBreakdown || [])]
    .sort((first, second) => Number(second.downloads || 0) - Number(first.downloads || 0));
  const topSellingAsset = topSellingAssetCandidates[0] || null;
  const topSellingAssetUploadedDate = topSellingAsset?.uploaded_date
    ? (() => {
      const dateParts = new Intl.DateTimeFormat("en", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC"
      }).formatToParts(new Date(topSellingAsset.uploaded_date));
      const getPart = (type) => dateParts.find((part) => part.type === type)?.value || "";
      return `${getPart("day")}-${getPart("month")}-${getPart("year")}`;
    })()
    : "Unknown";
  const topSellingAssetDetails = topSellingAsset ? [
    { label: "Collection", value: topSellingAsset.collection || "Other / Unassigned" },
    { label: "Contributor", value: topSellingAsset.contributor || "Unknown" },
    { label: "Uploaded", value: topSellingAssetUploadedDate }
  ] : null;
  const getTopSellingAssetCurrencyValues = (asset) => {
    const directValues = Array.isArray(asset.currency_values) ? asset.currency_values : [];
    const currencyValues = directValues.length
      ? directValues
      : topSellingAssetCurrencyBreakdown.filter((row) => (
        row.name === asset.name &&
        row.collection === asset.collection
      ));
    const totalsByCurrency = new Map();
    currencyValues.forEach((row) => {
      const currency = String(row.currency || "").trim().toUpperCase();
      const revenue = Number(row.revenue);
      if (!currency || !Number.isFinite(revenue) || revenue <= 0) return;
      totalsByCurrency.set(currency, (totalsByCurrency.get(currency) || 0) + revenue);
    });
    return [...totalsByCurrency.entries()]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([currency, revenue]) => ({ currency, revenue }));
  };
  const topSellingAssets = [...topSellingAssetRows]
    .sort((first, second) => Number(second.downloads || 0) - Number(first.downloads || 0))
    .slice(0, topSellingAssetLimit)
    .map((asset, index) => ({
      ...asset,
      rank: index + 1,
      currencyValues: getTopSellingAssetCurrencyValues(asset)
    }))
    .sort((first, second) => {
      let comparison = 0;
      if (topSellingAssetSort.key === "rank") {
        comparison = Number(first.rank || 0) - Number(second.rank || 0);
      } else if (topSellingAssetSort.key === "downloads") {
        comparison = Number(first.downloads || 0) - Number(second.downloads || 0);
      } else if (topSellingAssetSort.key.startsWith("revenue:")) {
        const currency = topSellingAssetSort.key.slice("revenue:".length);
        const firstValue = first.currencyValues.find((value) => value.currency === currency)?.revenue || 0;
        const secondValue = second.currencyValues.find((value) => value.currency === currency)?.revenue || 0;
        comparison = firstValue - secondValue;
      } else if (topSellingAssetSort.key === "uploaded_date") {
        const firstTime = Date.parse(first.uploaded_date || "");
        const secondTime = Date.parse(second.uploaded_date || "");
        const firstValid = Number.isFinite(firstTime);
        const secondValid = Number.isFinite(secondTime);
        if (firstValid !== secondValid) return firstValid ? -1 : 1;
        if (firstValid && secondValid) comparison = firstTime - secondTime;
      } else {
        const textByKey = {
          name: (asset) => asset.name || "Untitled",
          collection: (asset) => asset.collection || "Other / Unassigned",
          contributor: (asset) => asset.contributor || "Unknown"
        };
        comparison = String(textByKey[topSellingAssetSort.key](first))
          .localeCompare(String(textByKey[topSellingAssetSort.key](second)), undefined, { numeric: true, sensitivity: "base" });
      }
      if (comparison === 0) return first.rank - second.rank;
      return topSellingAssetSort.direction === "ascending" ? comparison : -comparison;
    });
  const topSellingAssetsDateRangeLabel = formatAnalyticsDateRange(topSellingAssetDateFilter)
    || topSellingAssetsDateRange
    || ANALYTICS_DATE_RANGES.find((range) => range.value === topSellingAssetDateFilter.range)?.label
    || "Selected range";
  const openTopSellingAssetModal = () => {
    const dateFilter = { range: filters.range, startDate: filters.startDate, endDate: filters.endDate };
    setTopSellingAssetDateFilter(dateFilter);
    setTopSellingAssetRows(analytics.assetBreakdown || []);
    setTopSellingAssetCurrencyBreakdown(analytics.assetCurrencyBreakdown || []);
    setTopSellingAssetsDateRange(
      formatAnalyticsDateRange(analytics.selectedDateRange)
      || ANALYTICS_DATE_RANGES.find((range) => range.value === filters.range)?.label
      || "Selected range"
    );
    setIsTopSellingAssetModalOpen(true);
  };
  const closeTopSellingAssetModal = () => {
    setIsTopSellingAssetModalOpen(false);
    topSellingAssetCardRef.current?.focus();
  };
  const toggleTopSellingAssetSort = (key) => {
    setTopSellingAssetSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };
  const topSellingAssetCurrencyCodes = [...new Set(
    [
      ...topSellingAssets.flatMap((asset) => asset.currencyValues.map(({ currency }) => currency)),
      ...topSellingAssetCurrencyBreakdown
        .filter((row) => Number(row.revenue) > 0)
        .map((row) => String(row.currency || "").trim().toUpperCase())
    ].filter(Boolean)
  )].sort();
  const topSellingAssetColumns = [
    { key: "rank", label: "Rank" },
    { key: "name", label: "Asset" },
    { key: "collection", label: "Collection" },
    { key: "contributor", label: "Contributor" },
    { key: "uploaded_date", label: "Uploaded" },
    { key: "downloads", label: "Downloads" },
    ...(topSellingAssetCurrencyCodes.length
      ? topSellingAssetCurrencyCodes.map((currency) => ({
        key: `revenue:${currency}`,
        label: currency,
        ariaLabel: `Revenue in ${currency}`,
        currency
      }))
      : [{ key: "revenue:none", label: "Revenue", currency: "" }])
  ];
  const getTopSellingAssetColumnValue = (asset, column) => {
    if (column.key === "rank") return asset.rank;
    if (column.key === "name") return asset.name || "Untitled";
    if (column.key === "collection") return asset.collection || "Other / Unassigned";
    if (column.key === "contributor") return asset.contributor || "Unknown";
    if (column.key === "downloads") return formatNumber(asset.downloads);
    if (column.key === "uploaded_date") {
      if (!asset.uploaded_date) return "Unknown";
      const dateParts = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
        .formatToParts(new Date(asset.uploaded_date));
      const getPart = (type) => dateParts.find((part) => part.type === type)?.value || "";
      return `${getPart("day")}-${getPart("month")}-${getPart("year")}`;
    }
    const revenue = asset.currencyValues.find((value) => value.currency === column.currency)?.revenue;
    return Number.isFinite(revenue)
      ? formatCurrencyByCode(revenue, column.currency, "narrowSymbol")
      : "—";
  };
  const exportTopSellingAssetsCsv = () => {
    if (topSellingAssetLoading || !topSellingAssets.length) return;
    try {
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const rows = [
        topSellingAssetColumns.map(({ label }) => label),
        ...topSellingAssets.map((asset) => topSellingAssetColumns.map((column) => getTopSellingAssetColumnValue(asset, column)))
      ];
      const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      const filenameRange = topSellingAssetDateFilter.range === "custom"
        ? `${topSellingAssetDateFilter.startDate}-${topSellingAssetDateFilter.endDate}`
        : topSellingAssetDateFilter.range || "range";
      link.download = `top-selling-assets-${filenameRange}-top${topSellingAssetLimit}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
      setTopSellingAssetExportStatus(`CSV download started for ${topSellingAssets.length} visible assets.`);
    } catch (exportError) {
      console.error("Failed to export visible top-selling assets as CSV.", exportError);
      setTopSellingAssetExportStatus("CSV export failed.");
    }
  };
  const renderTopSellingAssetModal = () => (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) closeTopSellingAssetModal();
      }}
      className="gfx-analytics__top-selling-assets-overlay"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="top-selling-asset-modal-title"
        className="gfx-analytics__top-selling-assets-modal"
      >
        <div className="gfx-analytics__top-selling-assets-header">
          <div className="gfx-analytics__top-selling-assets-title-group">
            <div className="gfx-analytics__top-selling-assets-eyebrow">Top Selling Asset</div>
            <h2 id="top-selling-asset-modal-title" className="gfx-analytics__top-selling-assets-title">{topSellingAsset?.name || "No sales yet"}</h2>
            <div className="gfx-analytics__top-selling-assets-range">Date range: {topSellingAssetsDateRangeLabel}</div>
          </div>
          <div className="gfx-analytics__top-selling-assets-controls">
            <label className="gfx-analytics__top-selling-assets-control">
              Date range
              <select
                aria-label="Top selling assets date range"
                value={topSellingAssetDateFilter.range}
                onChange={(event) => {
                  const range = event.target.value;
                  const nextFilter = { range, startDate: "", endDate: "" };
                  setTopSellingAssetDateFilter(nextFilter);
                  setTopSellingAssetsDateRange(
                    ANALYTICS_DATE_RANGES.find((option) => option.value === range)?.label || "Selected range"
                  );
                }}
                className="gfx-analytics__top-selling-assets-select"
              >
                {ANALYTICS_DATE_RANGES.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="gfx-analytics__top-selling-assets-control">
              Top
              <select
                aria-label="Top selling assets limit"
                value={topSellingAssetLimit}
                onChange={(event) => setTopSellingAssetLimit(Number(event.target.value))}
                className="gfx-analytics__top-selling-assets-select"
              >
                {[5, 10, 20, 50, 100].map((limit) => (
                  <option key={limit} value={limit}>{limit}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="gfx-analytics__top-selling-assets-export"
              aria-label="Export visible top-selling assets as CSV"
              title="Export visible rows as CSV"
              onClick={exportTopSellingAssetsCsv}
              disabled={topSellingAssetLoading || Boolean(topSellingAssetError) || !topSellingAssets.length}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
                <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              CSV
            </button>
            <button
              ref={topSellingAssetCloseButtonRef}
              type="button"
              aria-label="Close asset details"
              onClick={closeTopSellingAssetModal}
              className="gfx-analytics__top-selling-assets-close"
            >
              ×
            </button>
          </div>
        </div>
        {topSellingAssetDateFilter.range === "custom" ? (
          <div className="gfx-analytics__top-selling-assets-custom-range">
            <div className="gfx-analytics__custom-date-fields gfx-analytics__top-selling-assets-date-fields">
              <AnalyticsDatePicker
                label="From"
                portal
                darkMode={isDarkMode}
                value={topSellingAssetDateFilter.startDate}
                onChange={(startDate) => setTopSellingAssetDateFilter((current) => ({ ...current, startDate }))}
              />
              <AnalyticsDatePicker
                label="To"
                alignRight
                portal
                darkMode={isDarkMode}
                value={topSellingAssetDateFilter.endDate}
                onChange={(endDate) => setTopSellingAssetDateFilter((current) => ({ ...current, endDate }))}
              />
            </div>
          </div>
        ) : null}
        {topSellingAssetExportStatus ? (
          <div role="status" className="gfx-analytics__top-selling-assets-status">
            {topSellingAssetExportStatus}
          </div>
        ) : null}
        {!topSellingAssetLoading && !topSellingAssetError && topSellingAssets.length && topSellingAssetTableCanScroll ? (
          <div className="gfx-analytics__top-selling-assets-scroll-guide">
            <span>Scroll to view all currencies</span>
            <div className="gfx-analytics__top-selling-assets-scroll-buttons">
              <button
                type="button"
                aria-label="Scroll currency columns left"
                onClick={() => {
                  if (topSellingAssetTableScrollRef.current) topSellingAssetTableScrollRef.current.scrollLeft -= 360;
                }}
              >
                <span aria-hidden="true">←</span>
              </button>
              <button
                type="button"
                aria-label="Scroll currency columns right"
                onClick={() => {
                  if (topSellingAssetTableScrollRef.current) topSellingAssetTableScrollRef.current.scrollLeft += 360;
                }}
              >
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        ) : null}
        <div
          ref={topSellingAssetTableScrollRef}
          className="gfx-analytics__top-selling-assets-table-scroll"
          role="region"
          aria-label="Scrollable top-selling assets table"
          tabIndex={0}
        >
          {topSellingAssetLoading ? (
            <div role="status" style={{ color: theme.muted, padding: "12px 0" }}>Loading top-selling assets…</div>
          ) : topSellingAssetError ? (
            <div role="alert" style={{ color: theme.error, padding: "12px 0" }}>{topSellingAssetError}</div>
          ) : topSellingAssetDateFilter.range === "custom" && (
            !isValidDateInputValue(topSellingAssetDateFilter.startDate) ||
            !isValidDateInputValue(topSellingAssetDateFilter.endDate)
          ) ? (
            <div style={{ color: theme.muted, padding: "12px 0" }}>Choose both dates to view top-selling assets.</div>
          ) : topSellingAssetDateFilter.range === "custom" &&
            topSellingAssetDateFilter.startDate > topSellingAssetDateFilter.endDate ? (
            <div role="alert" style={{ color: theme.error, padding: "12px 0" }}>Start date must be before or equal to end date.</div>
          ) : topSellingAssets.length ? (
            <table className="gfx-analytics__top-selling-assets-table">
              <thead>
                <tr>
                  {topSellingAssetColumns.map(({ key, label }) => {
                    const isSorted = topSellingAssetSort.key === key;
                    const nextDirection = isSorted && topSellingAssetSort.direction === "ascending" ? "descending" : "ascending";
                    return (
                      <th
                        key={key}
                        scope="col"
                        aria-sort={isSorted ? topSellingAssetSort.direction : "none"}
                        style={{ position: "sticky", top: 0, zIndex: 1, textAlign: "left", padding: "10px", borderBottom: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.muted, whiteSpace: "nowrap" }}
                      >
                        <button
                          type="button"
                          className="gfx-analytics__sortable-header"
                          aria-label={`Sort by ${topSellingAssetColumns.find((column) => column.key === key)?.ariaLabel || label} ${nextDirection}`}
                          onClick={() => toggleTopSellingAssetSort(key)}
                          style={{ display: "flex", alignItems: "center", gap: "6px", border: 0, padding: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                        >
                          {label} <span aria-hidden="true">{isSorted ? (topSellingAssetSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {topSellingAssets.map((asset, index) => (
                  <tr key={`${asset.name}-${asset.collection}-${asset.rank}-${index}`}>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}` }}>{asset.rank}</td>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}`, fontWeight: 700 }}>{asset.name || "Untitled"}</td>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}` }}>{asset.collection || "Other / Unassigned"}</td>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}` }}>{asset.contributor || "Unknown"}</td>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>
                      {asset.uploaded_date
                        ? (() => {
                          const dateParts = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).formatToParts(new Date(asset.uploaded_date));
                          const getPart = (type) => dateParts.find((part) => part.type === type)?.value || "";
                          return `${getPart("day")}-${getPart("month")}-${getPart("year")}`;
                        })()
                        : "Unknown"}
                    </td>
                    <td style={{ padding: "10px", borderBottom: `1px solid ${theme.border}`, fontWeight: 700, whiteSpace: "nowrap" }}>
                      {getTopSellingAssetColumnValue(asset, topSellingAssetColumns[5])}
                    </td>
                    {topSellingAssetColumns.slice(6).map((column) => (
                      <td key={column.key} style={{ padding: "10px", borderBottom: `1px solid ${theme.border}`, fontWeight: 700, whiteSpace: "nowrap" }}>
                        {getTopSellingAssetColumnValue(asset, column)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ color: theme.muted, padding: "12px 0" }}>No top-selling assets available for this date range.</div>
          )}
        </div>
      </section>
    </div>
  );

  const averageOrderValueCurrencyValues = (analytics.currencyRevenueMetrics || [])
    .map((currency) => {
      const code = String(currency.name || "").trim().toUpperCase();
      const totalRevenue = Number(currency.totalRevenue || 0);
      const completedOrders = Number(currency.completedOrders || 0);
      const amount = completedOrders > 0 && Number.isFinite(totalRevenue)
        ? Number((totalRevenue / completedOrders).toFixed(2))
        : 0;
      const previousMetric = salesComparison?.previousAverageOrderValueByCurrency?.[code];
      const comparisonIndicator = getRangeComparisonIndicator({
        current: amount,
        previous: previousMetric?.averageOrderValue,
        metric: "average order value",
        hasCurrentValue: completedOrders > 0 || Number(previousMetric?.completedOrders || 0) > 0,
        currentCurrency: code,
        previousCurrency: previousMetric ? code : undefined
      });
      return {
        code,
        amount,
        trend: comparisonIndicator.label,
        trendColor: comparisonIndicator.color,
        trendAriaLabel: comparisonIndicator.ariaLabel
      };
    })
    .filter(({ code }) => /^[A-Z]{3}$/.test(code));

  const customerLifetimeValueText = (analytics.customerLifetimeMetrics || [])
    .map((currency) => ({
      code: String(currency.name || "").trim().toUpperCase(),
      value: Number(currency.customerLifetimeValue || 0)
    }))
    .filter(({ code }) => /^[A-Z]{3}$/.test(code))
    .map(({ code, value }) => formatCurrencyByCode(value, code))
    .join(" ");

  const sectionMetrics = {
    mis: [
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
      {
        title: "Revenue",
        currencyValues: getCurrencyValues(revenueHourMode === "currentHour" ? "revenueThisHour" : "revenueLast60Minutes"),
        subtitle: revenueHourMode === "currentHour"
          ? "Revenue recorded in the current hour"
          : "Revenue recorded in the last 60 minutes",
        controls: (
          <select
            aria-label="Revenue time range"
            value={revenueHourMode}
            onChange={(event) => setRevenueHourMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="currentHour">This hour</option>
            <option value="last60Minutes">Last 60 mins</option>
          </select>
        )
      },
      {
        title: "Revenue by Day",
        currencyValues: getCurrencyValues(revenueDayMode === "today" ? "todaysRevenue" : "revenueLast24Hours"),
        subtitle: revenueDayMode === "today" ? "Revenue recorded today" : "Revenue recorded in the last 24 hours",
        controls: (
          <select
            aria-label="Daily revenue time range"
            value={revenueDayMode}
            onChange={(event) => setRevenueDayMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="today">Today</option>
            <option value="last24Hours">Last 24 hr</option>
          </select>
        )
      },
      {
        title: "Revenue by Week",
        currencyValues: getCurrencyValues(revenueWeekMode === "thisWeek" ? "weeklyRevenue" : "lastWeekRevenue"),
        subtitle: revenueWeekMode === "thisWeek"
          ? "Revenue from this Monday through today"
          : "Revenue from last Monday through Sunday",
        controls: (
          <select
            aria-label="Weekly revenue time range"
            value={revenueWeekMode}
            onChange={(event) => setRevenueWeekMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="thisWeek">This week</option>
            <option value="lastWeek">Last week</option>
          </select>
        )
      },
      {
        title: "Revenue by Month",
        currencyValues: getCurrencyValues(revenueMonthMode === "thisMonth" ? "monthlyRevenue" : "lastMonthRevenue"),
        subtitle: formatRevenueMonthSubtitle(revenueMonthMode === "thisMonth" ? 0 : -1),
        controls: (
          <select
            aria-label="Monthly revenue time range"
            value={revenueMonthMode}
            onChange={(event) => setRevenueMonthMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="thisMonth">This month</option>
            <option value="lastMonth">Last month</option>
          </select>
        )
      },
      {
        title: "Revenue by Quarter",
        currencyValues: getCurrencyValues(revenueQuarterMode === "thisQuarter" ? "currentQuarterRevenue" : "lastQuarterRevenue"),
        subtitle: formatRevenueQuarterSubtitle(revenueQuarterMode === "thisQuarter" ? 0 : -1),
        controls: (
          <select
            aria-label="Quarterly revenue time range"
            value={revenueQuarterMode}
            onChange={(event) => setRevenueQuarterMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="thisQuarter">This quarter</option>
            <option value="lastQuarter">Last quarter</option>
          </select>
        )
      },
      {
        title: "Revenue by Year",
        currencyValues: getCurrencyValues(revenueYearMode === "thisYear" ? "yearlyRevenue" : "lastYearRevenue"),
        subtitle: formatRevenueYearSubtitle(revenueYearMode === "thisYear" ? 0 : -1),
        controls: (
          <select
            aria-label="Yearly revenue time range"
            value={revenueYearMode}
            onChange={(event) => setRevenueYearMode(event.target.value)}
            style={{ borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, padding: "6px 8px", fontSize: "0.78rem" }}
          >
            <option value="thisYear">This year</option>
            <option value="lastYear">Last year</option>
          </select>
        )
      },
      {
        title: "Revenue by Category",
        value: categoryRevenueLoading && !hasCategoryCurrencyBreakdown
          ? "Loading…"
          : hasCategoryCurrencyBreakdown ? undefined : "Unavailable",
        currencyValues: categoryCurrencyTotals,
        subtitle: categoryRevenueLoading
          ? "Updating category totals…"
          : categoryRevenueError
            ? "Unable to load category totals"
            : hasCategoryCurrencyBreakdown
            ? isCategoryRevenueModalOpen ? "Click to close category details" : `Showing ${categoryRevenueDateRangeLabel}`
              : "Category currency totals are unavailable from the current API",
        controls: (
          <select
            aria-label="Revenue by Category date range"
            className="gfx-analytics__category-card-date-range"
            value={categoryRevenueDateFilter?.range || filters.range}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation();
              const nextFilter = {
                ...categoryRevenueDateFilter,
                range: event.target.value
              };
              void updateCategoryRevenueDateFilter(nextFilter);
              if (nextFilter.range === "custom") setIsCategoryRevenueModalOpen(true);
            }}
          >
            {ANALYTICS_DATE_RANGES.map((range) => (
              <option key={range.value} value={range.value}>{range.label}</option>
            ))}
          </select>
        ),
        onClick: () => toggleCategoryRevenueModal(categoryRevenueCardRef),
        expanded: isCategoryRevenueModalOpen
      },
      ...["contributor", "asset", "country", "currency", "license"].map((detailKey) => {
        const detail = revenueDetailDefinitions[detailKey];
        const isExpanded = activeRevenueDetail === detailKey;
        const detailLoading = revenueDetailLoadingByKey[detailKey] || false;
        const detailError = revenueDetailErrorByKey[detailKey] || "";
        return {
          title: detail.title,
          currencyValues: getRevenueDetailCurrencyTotals(detailKey),
          subtitle: detailLoading
            ? "Updating revenue totals…"
            : detailError
              ? "Revenue totals could not be loaded."
              : `${isExpanded ? "Click to close" : "Click to view"} ${detail.entityLabel.toLowerCase()} details · ${getRevenueDetailDateRangeLabel(detailKey)}`,
          controls: revenueDetailDateControl(detail.title, detailKey),
          onClick: () => toggleRevenueDetailModal(detailKey),
          expanded: isExpanded,
          cardRef: registerRevenueDetailCard(detailKey)
        };
      }),
      {
        title: "Revenue by Subscription",
        value: undefined,
        currencyValues: subscriptionCardLoading || subscriptionCardError
          ? null
          : subscriptionCardRevenueValues,
        subtitle: subscriptionCardLoading
          ? "Updating subscription totals…"
          : subscriptionCardError
            ? "Subscription totals could not be loaded."
            : `Paid revenue by currency · ${activeRevenueDetail === "subscription" ? "Click to close" : "Click to view"} subscription activity and plan revenue · ${getRevenueDetailDateRangeLabel("subscription")}`,
        controls: revenueDetailDateControl("Revenue by Subscription", "subscription"),
        onClick: () => toggleRevenueDetailModal("subscription"),
        expanded: activeRevenueDetail === "subscription",
        cardRef: registerRevenueDetailCard("subscription"),
        currencyValuesLayout: "horizontal"
      },
      ...["gateway", "coupon"].map((detailKey) => {
        const detail = revenueDetailDefinitions[detailKey];
        const isExpanded = activeRevenueDetail === detailKey;
        const detailLoading = revenueDetailLoadingByKey[detailKey] || false;
        const detailError = revenueDetailErrorByKey[detailKey] || "";
        return {
          title: detail.title,
          currencyValues: getRevenueDetailCurrencyTotals(detailKey),
          subtitle: detailLoading
            ? "Updating revenue totals…"
            : detailError
              ? "Revenue totals could not be loaded."
              : `${isExpanded ? "Click to close" : "Click to view"} ${detail.entityLabel.toLowerCase()} details · ${getRevenueDetailDateRangeLabel(detailKey)}`,
          controls: revenueDetailDateControl(detail.title, detailKey),
          onClick: () => toggleRevenueDetailModal(detailKey),
          expanded: isExpanded,
          cardRef: registerRevenueDetailCard(detailKey)
        };
      })
    ],
    sales: [
      {
        title: "Sales Trend",
        value: formatNumber(summary.totalOrders || 0),
        subtitle: salesTrendSubtitle,
        trend: salesComparisonIndicator.label,
        trendColor: salesComparisonIndicator.color,
        trendAriaLabel: salesComparisonIndicator.ariaLabel
      },
      {
        title: "Top Selling Assets",
        value: topSellingAsset?.name || "No downloads yet",
        subtitle: "Most-downloaded asset",
        details: topSellingAssetDetails,
        onClick: topSellingAsset ? openTopSellingAssetModal : null,
        expanded: isTopSellingAssetModalOpen,
        cardRef: topSellingAsset ? topSellingAssetCardRef : undefined
      },
      {
        title: "Top Categories",
        value: analytics.categoryOrderBreakdown?.[0]?.name || "No orders yet",
        subtitle: "Most-ordered category",
        onClick: analytics.categoryOrderBreakdown?.length ? () => toggleCategoryRevenueModal(topCategoriesCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === topCategoriesCardRef,
        cardRef: analytics.categoryOrderBreakdown?.length ? topCategoriesCardRef : undefined
      },
      {
        title: "Top Collections",
        value: getCollectionOrderBreakdown(analytics)[0]?.name || "No orders yet",
        subtitle: "Most-ordered collection",
        onClick: getCollectionOrderBreakdown(analytics).length ? () => toggleCategoryRevenueModal(topCollectionsCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === topCollectionsCardRef,
        cardRef: getCollectionOrderBreakdown(analytics).length ? topCollectionsCardRef : undefined
      },
      {
        title: "Top Contributors",
        value: analytics.approvedAssetContributorBreakdown?.[0]?.name || "No approved assets yet",
        subtitle: analytics.approvedAssetContributorBreakdown?.[0]
          ? `${formatNumber(analytics.approvedAssetContributorBreakdown[0].value)} approved assets · All time`
          : "No approved assets",
        onClick: analytics.approvedAssetContributorBreakdown?.length ? () => toggleCategoryRevenueModal(topContributorsCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === topContributorsCardRef,
        cardRef: analytics.approvedAssetContributorBreakdown?.length ? topContributorsCardRef : undefined
      },
      {
        title: "Top Customers",
        value: analytics.customerBreakdown?.[0]?.name || "No customer data",
        subtitle: "Most frequent buyer",
        onClick: analytics.customerBreakdown?.length ? () => toggleCategoryRevenueModal(topCustomersCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === topCustomersCardRef,
        cardRef: analytics.customerBreakdown?.length ? topCustomersCardRef : undefined
      },
      {
        title: "Highest Value Orders",
        value: analytics.highestValueOrders?.[0]
          ? [
            formatCurrencyByCode(
              Number(analytics.highestValueOrders[0].amount),
              analytics.highestValueOrders[0].currency,
              "narrowSymbol"
            ),
            analytics.highestValueOrders[0].country || "Unknown",
            analytics.highestValueOrders[0].province || "—"
          ].join(" | ")
          : formatCurrency(summary.largestOrderValue || 0),
        subtitle: `Largest completed/paid order · ${salesTrendSubtitle}`,
        trend: highestValueOrdersComparisonIndicator.label,
        trendColor: highestValueOrdersComparisonIndicator.color,
        trendAriaLabel: highestValueOrdersComparisonIndicator.ariaLabel,
        onClick: analytics.highestValueOrders?.length ? () => toggleCategoryRevenueModal(highestValueOrdersCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === highestValueOrdersCardRef,
        cardRef: analytics.highestValueOrders?.length ? highestValueOrdersCardRef : undefined
      },
      {
        title: "Lowest Value Orders",
        value: analytics.lowestValueOrders?.[0]
          ? [
            formatCurrencyByCode(
              Number(analytics.lowestValueOrders[0].amount),
              analytics.lowestValueOrders[0].currency,
              "narrowSymbol"
            ),
            analytics.lowestValueOrders[0].country || "Unknown",
            analytics.lowestValueOrders[0].province || "—"
          ].join(" | ")
          : "No non-free orders",
        subtitle: `Lowest completed/paid order above zero · ${salesTrendSubtitle}`,
        trend: lowestValueOrdersComparisonIndicator.label,
        trendColor: lowestValueOrdersComparisonIndicator.color,
        trendAriaLabel: lowestValueOrdersComparisonIndicator.ariaLabel,
        onClick: analytics.lowestValueOrders?.length ? () => toggleCategoryRevenueModal(lowestValueOrdersCardRef) : null,
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === lowestValueOrdersCardRef,
        cardRef: analytics.lowestValueOrders?.length ? lowestValueOrdersCardRef : undefined
      },
      {
        title: "Subscription orders",
        value: formatNumber(currentSubscriptionOrderCount),
        subtitle: `Completed subscription orders · ${salesTrendSubtitle}`,
        trend: subscriptionOrdersComparisonIndicator.label,
        trendColor: subscriptionOrdersComparisonIndicator.color,
        trendAriaLabel: subscriptionOrdersComparisonIndicator.ariaLabel,
        onClick: () => toggleCategoryRevenueModal(subscriptionSoldCardRef),
        expanded: isCategoryRevenueModalOpen && categoryRevenueReturnFocusRef.current === subscriptionSoldCardRef,
        cardRef: subscriptionSoldCardRef
      },
      {
        title: "Average Basket Size",
        value: `${Number(summary.averageBasketSize || 0).toFixed(1)} items`,
        subtitle: `Items per completed order · ${salesTrendSubtitle}`,
        trend: averageBasketSizeComparisonIndicator.label,
        trendColor: averageBasketSizeComparisonIndicator.color,
        trendAriaLabel: averageBasketSizeComparisonIndicator.ariaLabel
      },
      {
        title: "Average Order Value",
        currencyValues: averageOrderValueCurrencyValues,
        subtitle: `Completed/paid AOV · ${salesTrendSubtitle}`,
        currencyValuesLayout: "compact-trend"
      },
      {
        title: "Repeat Purchase Rate",
        value: `${summary.repeatPurchaseRate || 0}%`,
        subtitle: `Customers with multiple completed orders · ${salesTrendSubtitle}`,
        trend: repeatPurchaseRateComparisonIndicator.label,
        trendColor: repeatPurchaseRateComparisonIndicator.color,
        trendAriaLabel: repeatPurchaseRateComparisonIndicator.ariaLabel,
        onClick: openRepeatPurchaseModal,
        expanded: isRepeatPurchaseModalOpen,
        cardRef: repeatPurchaseCardRef
      }
    ],
    customers: [
      {
        title: "New Customers",
        value: formatNumber(summary.newCustomers || 0),
        subtitle: "Customer accounts created in selected range",
        onClick: () => openCustomerAccountsModal("new", newCustomersCardRef),
        expanded: customerAccountsScope === "new",
        cardRef: newCustomersCardRef
      },
      {
        title: "Total Customers",
        value: formatNumber(summary.totalCustomers || 0),
        subtitle: "All registered customer accounts",
        onClick: () => openCustomerAccountsModal("total", totalCustomersCardRef),
        expanded: customerAccountsScope === "total",
        cardRef: totalCustomersCardRef
      },
      {
        title: "Old Customers",
        value: formatNumber(summary.oldCustomers || 0),
        subtitle: "Customer accounts created before selected range",
        onClick: () => openCustomerAccountsModal("old", oldCustomersCardRef),
        expanded: customerAccountsScope === "old",
        cardRef: oldCustomersCardRef
      },
      {
        title: "Returning Customers",
        value: `${summary.repeatPurchaseRate || 0}%`,
        subtitle: "Customers placing multiple orders",
        onClick: openRepeatPurchaseModal,
        expanded: isRepeatPurchaseModalOpen,
        cardRef: repeatPurchaseCardRef
      },
      {
        title: "Customer Growth",
        value: customerGrowthComparisonIndicator.label,
        subtitle: `${formatNumber(summary.newCustomers || 0)} new customer accounts · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        valueColor: customerGrowthComparisonIndicator.color,
        trendAriaLabel: customerGrowthComparisonIndicator.ariaLabel
      },
      {
        title: "Customer Lifetime Value",
        value: customerLifetimeValueText || "$0",
        valueItems: (analytics.customerLifetimeMetrics || [])
          .map((currency) => ({
            code: String(currency.name || "").trim().toUpperCase(),
            value: formatCurrencyByCode(Number(currency.customerLifetimeValue || 0), String(currency.name || "").trim().toUpperCase())
          }))
          .filter(({ code }) => /^[A-Z]{3}$/.test(code)),
        subtitle: "Average customer value",
        onClick: () => setIsCustomerLifetimeValueModalOpen(true),
        expanded: isCustomerLifetimeValueModalOpen,
        cardRef: customerLifetimeValueCardRef
      },
      {
        title: "Purchase Frequency",
        value: `${Number(summary.purchaseFrequency || 0).toFixed(2)} orders/customer`,
        subtitle: "Total Number of Orders / Total Unique Customers",
        onClick: openPurchaseFrequencyModal,
        expanded: isPurchaseFrequencyModalOpen,
        cardRef: purchaseFrequencyCardRef
      },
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
      { title: "Completed Subscribers", value: formatNumber(summary.completedSubscriptions || 0), subtitle: "Full download quota used within the subscription period" },
      { title: "Expired Subscribers", value: formatNumber(summary.expiredSubscriptions || 0), subtitle: "Expired custom subscriptions" },
      { title: "Renewals", value: "Not tracked", subtitle: "Subscription renewal events are not collected" },
      { title: "Cancellations", value: formatNumber(summary.subscriptionCancellations || 0), subtitle: "Recorded subscription cancellation events" },
      { title: "Monthly Recurring Revenue", currencyValues: monthlyRunRateCurrencyValues, currencyValuesLayout: "horizontal", subtitle: "Monthly run rate of active or quota-completed subscriptions" },
      { title: "Annual Recurring Revenue", currencyValues: annualRunRateCurrencyValues, currencyValuesLayout: "horizontal", subtitle: "Annualized run rate of active or quota-completed subscriptions" },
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
      { title: "Predict Subscriptions", currencyValues: monthlyRunRateCurrencyValues, currencyValuesLayout: "horizontal", subtitle: "Forecasted monthly recurring revenue" },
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
    visitorLogs: "Recent site visits recorded by the visitor tracker.",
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
  const geoRevenueRows = Array.isArray(analytics.geographyCurrencyBreakdown)
    ? analytics.geographyCurrencyBreakdown
    : [];
  const geoRevenueCurrencyCodes = [...new Set([
    ...(analytics.currencyRevenueMetrics || []).map((currency) => String(currency.name || "").trim().toUpperCase()),
    ...geoRevenueRows.map((row) => String(row.currency || "").trim().toUpperCase())
  ].filter(Boolean))];
  const geoCountryRevenue = new Map();
  for (const row of geoRevenueRows) {
    const countryKey = String(row.name || "Unknown").trim().toLowerCase();
    const currencyCode = String(row.currency || "").trim().toUpperCase();
    const amount = Number(row.revenue || 0);
    if (!currencyCode || !Number.isFinite(amount)) continue;
    const revenueByCurrency = geoCountryRevenue.get(countryKey) || new Map();
    revenueByCurrency.set(currencyCode, (revenueByCurrency.get(currencyCode) || 0) + amount);
    geoCountryRevenue.set(countryKey, revenueByCurrency);
  }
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
    .map((country) => {
      const getTopLocation = (locations) => Array.from(locations)
        .sort(([leftName, leftOrders], [rightName, rightOrders]) => (
          rightOrders - leftOrders || leftName.localeCompare(rightName)
        ))[0] || null;
      const topState = getTopLocation(country.states);
      const topCity = getTopLocation(country.cities);
      return {
        ...country,
        topState: topState?.[0] || "",
        topStateOrders: topState?.[1] || 0,
        topCity: topCity?.[0] || "",
        topCityOrders: topCity?.[1] || 0,
        state: country.states.size
          ? Array.from(country.states, ([name, orders]) => `${name} (${orders})`).join(", ")
          : "—",
        city: country.cities.size
          ? Array.from(country.cities, ([name, orders]) => `${name} (${orders})`).join(", ")
          : "—"
      };
    })
    .sort((left, right) => right.orders - left.orders || left.country.localeCompare(right.country));
  const geoTableRows = geoRows.map((country) => {
    const revenueByCurrency = geoCountryRevenue.get(country.country.trim().toLowerCase());
    return {
      ...country,
      currencyValues: geoRevenueCurrencyCodes.map((code) => ({
        code,
        amount: revenueByCurrency?.get(code) || 0
      }))
    };
  });
  const geoPageSize = 20;
  const geoTotalPages = Math.max(1, Math.ceil(geoRows.length / geoPageSize));
  const safeGeoPage = Math.min(geoPage, geoTotalPages);
  const pagedGeoRows = geoTableRows.slice((safeGeoPage - 1) * geoPageSize, safeGeoPage * geoPageSize);
  const showGeoReachRevenue = activeSection !== "executive";
  const geoRevenueGridColumns = showGeoReachRevenue
    ? [
      "minmax(120px, 1fr)",
      "140px",
      "140px",
      ...Array.from({ length: Math.max(1, geoRevenueCurrencyCodes.length) }, () => "minmax(112px, 1fr)")
    ].join(" ")
    : "minmax(120px, 1fr) 140px 140px 90px";
  const geoRevenueTableMinWidth = showGeoReachRevenue
    ? Math.max(540, 400 + Math.max(1, geoRevenueCurrencyCodes.length) * 112)
    : 540;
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
  const provinceMaxOrders = Math.max(
    1,
    ...Array.from(focusedCountryMetrics?.states?.values() || [0])
  );
  const provinceColorScale = (orders) => {
    const intensity = Math.min(1, Math.max(0, Number(orders || 0) / provinceMaxOrders));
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
          provinceColorScale={provinceColorScale}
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
        <div style={{ display: "grid", gridTemplateColumns: geoRevenueGridColumns, gap: "8px", minWidth: `${geoRevenueTableMinWidth}px`, color: theme.muted, fontSize: "0.78rem", fontWeight: 700, paddingBottom: "6px" }}>
          <span>Country</span>
          <span>State / Province</span>
          <span>City</span>
          {showGeoReachRevenue && geoRevenueCurrencyCodes.length
            ? geoRevenueCurrencyCodes.map((code) => <span key={code} style={{ textAlign: "right" }}>Revenue ({code})</span>)
            : <span style={{ textAlign: "right" }}>{showGeoReachRevenue ? "Revenue" : "Orders"}</span>}
        </div>
        {pagedGeoRows.length > 0 ? pagedGeoRows.map((item, index) => (
          <div key={`${item.country}-${item.state}-${item.city}-${index}`} style={{ display: "grid", gridTemplateColumns: geoRevenueGridColumns, gap: "8px", minWidth: `${geoRevenueTableMinWidth}px`, alignItems: "center", borderTop: `1px solid ${theme.border}`, padding: "9px 0", color: theme.muted, fontSize: "0.86rem" }}>
            <strong style={{ color: theme.text }}>{item.country || "Unknown"}</strong>
            <div>
              <span>{item.state || "—"}</span>
              {item.topState && (
                <span style={{ display: "block", color: "#dc2626", fontWeight: 700, marginTop: "2px" }}>
                  Top: {item.topState} ({item.topStateOrders})
                </span>
              )}
            </div>
            <div>
              <span>{item.city || "—"}</span>
              {item.topCity && (
                <span style={{ display: "block", color: "#dc2626", fontWeight: 700, marginTop: "2px" }}>
                  Top: {item.topCity} ({item.topCityOrders})
                </span>
              )}
            </div>
            {showGeoReachRevenue
              ? item.currencyValues.length
                ? item.currencyValues.map(({ code, amount }) => (
                  <strong key={`${item.country}-${code}`} style={{ color: theme.accent, textAlign: "right" }}>
                    {formatCurrencyByCode(amount, code, "narrowSymbol")}
                  </strong>
                ))
                : <span style={{ textAlign: "right" }}>—</span>
              : <strong style={{ color: theme.accent, textAlign: "right" }}>{Number(item.orders || 0).toLocaleString()}</strong>}
          </div>
        )) : (
          <div style={{ padding: "14px 0", color: theme.muted, fontSize: "0.86rem" }}>
            {showGeoReachRevenue ? "No geographic revenue data available." : "No geographic order data available."}
          </div>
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
                onClick={() => selectAnalyticsSection(section.key)}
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
          {activeSection === "visitorLogs" ? (
            <VisitorLogsPanel filters={filters} darkMode={isDarkMode} />
          ) : loading ? (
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
                <div className={`gfx-analytics__section-panel${activeSection === "sales" ? " gfx-analytics__sales-section" : ""}`} style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                  <div style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "8px" }}>{activeSectionTitle}</div>
                  <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>{activeSectionDescription}</div>
                  <div className="gfx-analytics__metric-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    {activeSectionMetrics.map((metric) => renderMetricCard(metric.title, metric.value, metric.subtitle, metric.controls, metric.currencyValues, metric.onClick, metric.expanded, metric.cardRef, metric.currencyValuesLayout, metric.trend, metric.trendColor, metric.trendAriaLabel, metric.details, metric.valueColor, metric.valueItems))}
                  </div>
                  {activeSection === "customers" && customerAccountsScope ? renderCustomerAccountsModal() : null}
                  {activeSection === "customers" && isPurchaseFrequencyModalOpen ? renderPurchaseFrequencyModal() : null}
                  {activeSection === "sales" && isTopSellingAssetModalOpen ? renderTopSellingAssetModal() : null}
                  {["sales", "customers"].includes(activeSection) && isRepeatPurchaseModalOpen ? renderRepeatPurchaseModal() : null}
                  {["revenue", "sales"].includes(activeSection) && isCategoryRevenueModalOpen ? renderCategoryRevenueModal() : null}
                  {activeSection === "revenue" && activeRevenueDetail ? renderRevenueDetailModal() : null}
                </div>
              )}

              {activeSection === "revenue" ? (
                <div className="gfx-analytics__revenue-geo">
                  {renderMiniMap()}
                </div>
              ) : (
                <div className="gfx-analytics__support-grid" style={{ display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
                  {renderMiniMap()}
                  {renderInsightPanel()}
                </div>
              )}

              {activeSection === "executive" && (
                <section className="gfx-analytics__section-panel" aria-label="MIS" style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                  <div style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "8px" }}>MIS</div>
                  <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>Management information metrics for the selected range and dashboard filters.</div>
                  <div className="gfx-analytics__kpi-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                    {renderAverageOrderValueCard()}
                    {renderCustomerLifetimeValueCard()}
                    {renderCurrencyRunRateCard("Monthly Recurring Revenue", monthlyRunRateCurrencyValues, "Monthly run rate of active or quota-completed subscriptions")}
                    {renderCurrencyRunRateCard("Annual Recurring Revenue", annualRunRateCurrencyValues, "Annualized run rate of active or quota-completed subscriptions")}
                    {sectionMetrics.mis.map((metric) => renderKpiCard(metric.title, metric.value, metric.subtitle))}
                  </div>
                </section>
              )}
              {isCustomerLifetimeValueModalOpen ? renderCustomerLifetimeValueModal() : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
