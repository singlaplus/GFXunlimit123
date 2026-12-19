import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { getEffectiveAuthToken } from "../utils/authSession";
import { getAssetPreviewUrl } from "../utils/assetPreview";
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
const TRENDING_DOWNLOAD_WINDOWS = [
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "60d", label: "Last 60 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "365d", label: "Last 1 year" }
];
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

const INACTIVE_CONTRIBUTOR_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: INDIA_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric"
});
const formatInactiveContributorDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  const parts = Object.fromEntries(
    INACTIVE_CONTRIBUTOR_DATE_FORMATTER.formatToParts(date)
      .map(({ type, value: partValue }) => [type, partValue])
  );
  return `${parts.day}-${parts.month}-${parts.year}`;
};

const sections = [
  { key: "executive", label: "Executive Dashboard" },
  { key: "revenue", label: "Revenue Analytics" },
  { key: "sales", label: "Sales Analytics" },
  { key: "customers", label: "Customer Analytics" },
  { key: "subscription", label: "Subscription Analytics" },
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

const normalizeGeoName = (value) => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase()
  .replace(/&/g, "and")
  .replace(/[^a-z0-9]/g, "");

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
const contributorLoginTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: INDIA_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true
});

const formatContributorLastLogin = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return "Never";
  const dateParts = Object.fromEntries(orderDateFormatter.formatToParts(date).map(({ type, value: partValue }) => [type, partValue]));
  const timeParts = Object.fromEntries(contributorLoginTimeFormatter.formatToParts(date).map(({ type, value: partValue }) => [type, partValue]));
  return `${dateParts.day}-${dateParts.month.slice(0, 3)}-${dateParts.year} ${timeParts.hour}:${timeParts.minute}:${timeParts.second} ${timeParts.dayPeriod.toUpperCase()}`;
};

const formatSubscriberDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = getIndiaDateKey(date).split("-");
  if (parts.length !== 3) return "";
  const [year, monthNumber, day] = parts;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[Number(monthNumber) - 1];
  return month ? `${day}-${month}-${year}` : "";
};

const normalizeSubscriberText = (value, type) => {
  const text = String(value || "").trim();
  if (!text) return "Unknown";
  if (type === "duration") {
    if (/^5[_ -]?year(s)?$/i.test(text) || /^5 year(s)?$/i.test(text)) return "5 Year";
    if (/^monthly$/i.test(text)) return "Monthly";
    if (/^yearly$/i.test(text)) return "Yearly";
    if (/^3[_ -]?months$/i.test(text)) return "3 Months";
    if (/^6[_ -]?months$/i.test(text)) return "6 Months";
    return text
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  if (type === "payment") {
    if (/^free$/i.test(text)) return "Free";
    if (/^subscription$/i.test(text)) return "Subscription";
    if (/^admin assigned$/i.test(text)) return "Admin Assigned";
    if (/^gfx['’]?s? credits$/i.test(text) || /^gfx credits$/i.test(text)) return "GFX Credits";
    return text
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  return text
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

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

const formatUploadHourRange = (hour) => {
  const normalizedHour = Number(hour);
  if (!Number.isInteger(normalizedHour) || normalizedHour < 0 || normalizedHour > 23) return "Unknown time";
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC"
  });
  const start = new Date(Date.UTC(2000, 0, 1, normalizedHour));
  const end = new Date(Date.UTC(2000, 0, 1, (normalizedHour + 1) % 24));
  return `${formatter.format(start)}–${formatter.format(end)}`;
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
    inactiveCustomers: 0,
    totalCustomers: 0,
    oldCustomers: 0,
    activeContributors: 0,
    inactiveContributors: 0,
    newCustomers: 0,
    newContributors: 0,
    newContributors: 0,
    pendingAssets: 0,
    approvalRateTotalUploads: 0,
    approvalRateApprovedUploads: 0,
    rejectionRateRejectedUploads: 0,
    publishedAssets: 0,
    featuredAssets: 0,
    trendingAssets: 0,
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
  uploadContributorBreakdown: [],
  uploadHourBreakdown: [],
  previousUploadHourBreakdown: [],
  contributorPerformanceBreakdown: [],
  previousContributorPerformanceBreakdown: [],
  approvedAssetContributorBreakdown: [],
  contributorCurrencyBreakdown: [],
  contributorPerformanceCurrencyBreakdown: [],
  contributorCommissionPercentage: 0,
  assetBreakdown: [],
  approvedSoldAssetBreakdown: [],
  assetCurrencyBreakdown: [],
  currencyCollectionBreakdown: [],
  collectionOrderBreakdown: [],
  customerBreakdown: [],
  customerCurrencyBreakdown: [],
  customerSegmentation: {
    vipCustomers: [],
    loyalCustomers: [],
    repeatCustomers: []
  },
  geographyBreakdown: [],
  geographyCurrencyBreakdown: [],
  geographyStateCurrencyBreakdown: [],
  geographyDetails: [],
  contributorUploadGeography: [],
  subscriptionGeographyDetails: [],
  subscriptionGeographyOrders: [],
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
  assetLikes: [],
  assetLikesLowest: [],
  assetFavorites: [],
  assetShares: [],
  assetShares: [],
  currencyBreakdown: [],
  licenseBreakdown: [],
  gatewayBreakdown: [],
  couponBreakdown: [],
  downloadSeries: [],
  downloadCategoryBreakdown: [],
  downloadContributorBreakdown: [],
  previousDownloadContributorBreakdown: [],
  assetOrderDownloadBreakdown: [],
  previousAssetOrderDownloadBreakdown: [],
  downloadCustomerBreakdown: [],
  downloadGeographyBreakdown: [],
  assetViews: [],
  assetLikes: [],
  assetLikesLowest: [],
  assetFavorites: [],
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
  const [isAverageSpendingModalOpen, setIsAverageSpendingModalOpen] = useState(false);
  const [isCustomerSegmentationModalOpen, setIsCustomerSegmentationModalOpen] = useState(false);
  const [isSubscriptionChurnModalOpen, setIsSubscriptionChurnModalOpen] = useState(false);
  const [isMonthlyRecurringRevenueModalOpen, setIsMonthlyRecurringRevenueModalOpen] = useState(false);
  const [monthlyRecurringRevenueRows, setMonthlyRecurringRevenueRows] = useState([]);
  const [monthlyRecurringRevenueLoading, setMonthlyRecurringRevenueLoading] = useState(false);
  const [monthlyRecurringRevenueError, setMonthlyRecurringRevenueError] = useState("");
  const [monthlyRecurringRevenueSearch, setMonthlyRecurringRevenueSearch] = useState("");
  const [monthlyRecurringRevenueSort, setMonthlyRecurringRevenueSort] = useState({ key: "purchaseDate", direction: "descending" });
  const [isPlanComparisonModalOpen, setIsPlanComparisonModalOpen] = useState(false);
  const [previousPlanComparisonRows, setPreviousPlanComparisonRows] = useState([]);
  const [planComparisonLoading, setPlanComparisonLoading] = useState(false);
  const [planComparisonError, setPlanComparisonError] = useState("");
  const [planComparisonSearch, setPlanComparisonSearch] = useState("");
  const [planComparisonCollectedSort, setPlanComparisonCollectedSort] = useState({ key: "collectedRevenue", direction: "descending" });
  const [planComparisonRecurringSort, setPlanComparisonRecurringSort] = useState({ key: "monthlyRecurringRevenue", direction: "descending" });
  const [isActiveSubscribersModalOpen, setIsActiveSubscribersModalOpen] = useState(false);
  const [activeSubscribers, setActiveSubscribers] = useState([]);
  const [previousActiveSubscribers, setPreviousActiveSubscribers] = useState(null);
  const [activeSubscribersLoading, setActiveSubscribersLoading] = useState(false);
  const [activeSubscribersError, setActiveSubscribersError] = useState("");
  const [activeSubscribersSort, setActiveSubscribersSort] = useState({ key: "createdAt", direction: "descending" });
  const [activeSubscribersSearch, setActiveSubscribersSearch] = useState("");
  const [isCompletedSubscribersModalOpen, setIsCompletedSubscribersModalOpen] = useState(false);
  const [completedSubscribers, setCompletedSubscribers] = useState([]);
  const [previousCompletedSubscribers, setPreviousCompletedSubscribers] = useState(null);
  const [completedSubscribersLoading, setCompletedSubscribersLoading] = useState(false);
  const [completedSubscribersError, setCompletedSubscribersError] = useState("");
  const [completedSubscribersSort, setCompletedSubscribersSort] = useState({ key: "last_download_at", direction: "descending" });
  const [completedSubscribersSearch, setCompletedSubscribersSearch] = useState("");
  const [isRenewalsModalOpen, setIsRenewalsModalOpen] = useState(false);
  const [renewals, setRenewals] = useState([]);
  const [previousRenewals, setPreviousRenewals] = useState(null);
  const [dueRenewals, setDueRenewals] = useState(0);
  const [dueRenewalRows, setDueRenewalRows] = useState([]);
  const [renewalsSummaryScope, setRenewalsSummaryScope] = useState("renewed");
  const [renewalsLoading, setRenewalsLoading] = useState(false);
  const [renewalsError, setRenewalsError] = useState("");
  const [renewalsSearch, setRenewalsSearch] = useState("");
  const [renewalsSort, setRenewalsSort] = useState({ key: "renewalDate", direction: "descending" });
  const [renewalsPage, setRenewalsPage] = useState(1);
  const [isCancellationsModalOpen, setIsCancellationsModalOpen] = useState(false);
  const [cancellations, setCancellations] = useState([]);
  const [previousCancellations, setPreviousCancellations] = useState(null);
  const [cancellationsLoading, setCancellationsLoading] = useState(false);
  const [cancellationsError, setCancellationsError] = useState("");
  const [cancellationsSearch, setCancellationsSearch] = useState("");
  const [cancellationsSort, setCancellationsSort] = useState({ key: "cancellationDate", direction: "descending" });
  const [cancellationsPage, setCancellationsPage] = useState(1);
  const [isExpiredSubscribersModalOpen, setIsExpiredSubscribersModalOpen] = useState(false);
  const [expiredSubscribers, setExpiredSubscribers] = useState([]);
  const [previousExpiredSubscribers, setPreviousExpiredSubscribers] = useState(null);
  const [expiredSubscribersLoading, setExpiredSubscribersLoading] = useState(false);
  const [expiredSubscribersError, setExpiredSubscribersError] = useState("");
  const [expiredSubscribersSearch, setExpiredSubscribersSearch] = useState("");
  const [expiredSubscribersSort, setExpiredSubscribersSort] = useState({ key: "endDate", direction: "descending" });
  const [customerSegmentationView, setCustomerSegmentationView] = useState("vip");
  const [customerSegmentationSort, setCustomerSegmentationSort] = useState({ key: "", direction: "ascending" });
  const [averageSpendingView, setAverageSpendingView] = useState("currency");
  const [averageSpendingCategory, setAverageSpendingCategory] = useState("all");
  const [averageSpendingSort, setAverageSpendingSort] = useState({ key: "", direction: "ascending" });
  const [purchaseFrequencySort, setPurchaseFrequencySort] = useState({ key: "", direction: "ascending" });
  const [isCustomerLifetimeValueModalOpen, setIsCustomerLifetimeValueModalOpen] = useState(false);
  const [isCustomerChurnModalOpen, setIsCustomerChurnModalOpen] = useState(false);
  const [customerLifetimeValueSort, setCustomerLifetimeValueSort] = useState({ key: "", direction: "ascending" });
  const [customerAccountsScope, setCustomerAccountsScope] = useState(null);
  const [customerAccountsPage, setCustomerAccountsPage] = useState(1);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [customerAccountsTotal, setCustomerAccountsTotal] = useState(0);
  const [customerAccountsTotalPages, setCustomerAccountsTotalPages] = useState(1);
  const [customerAccountsLoading, setCustomerAccountsLoading] = useState(false);
  const [customerAccountsError, setCustomerAccountsError] = useState("");
  const [customerAccountsSort, setCustomerAccountsSort] = useState({ key: "", direction: "ascending" });
  const [isNewContributorsModalOpen, setIsNewContributorsModalOpen] = useState(false);
  const [newContributorsPage, setNewContributorsPage] = useState(1);
  const [newContributors, setNewContributors] = useState([]);
  const [newContributorsTotal, setNewContributorsTotal] = useState(0);
  const [newContributorsTotalPages, setNewContributorsTotalPages] = useState(1);
  const [newContributorsLoading, setNewContributorsLoading] = useState(false);
  const [newContributorsError, setNewContributorsError] = useState("");
  const [newContributorsSearch, setNewContributorsSearch] = useState("");
  const [newContributorsSort, setNewContributorsSort] = useState({ key: "", direction: "ascending" });
  const [newContributorsExporting, setNewContributorsExporting] = useState(false);
  const [newContributorsExportStatus, setNewContributorsExportStatus] = useState("");
  const [isTopUploadContributorsModalOpen, setIsTopUploadContributorsModalOpen] = useState(false);
  const [topUploadContributorsPage, setTopUploadContributorsPage] = useState(1);
  const [topUploadContributors, setTopUploadContributors] = useState([]);
  const [topUploadContributorsTotal, setTopUploadContributorsTotal] = useState(0);
  const [topUploadContributorsTotalPages, setTopUploadContributorsTotalPages] = useState(1);
  const [topUploadContributorsLoading, setTopUploadContributorsLoading] = useState(false);
  const [topUploadContributorsError, setTopUploadContributorsError] = useState("");
  const [topUploadContributorsSearch, setTopUploadContributorsSearch] = useState("");
  const [topUploadContributorsSort, setTopUploadContributorsSort] = useState({ key: "uploads", direction: "descending" });
  const [topUploadContributorsExporting, setTopUploadContributorsExporting] = useState(false);
  const [topUploadContributorsExportStatus, setTopUploadContributorsExportStatus] = useState("");
  const [isContributorDownloadsModalOpen, setIsContributorDownloadsModalOpen] = useState(false);
  const [contributorDownloadsSearch, setContributorDownloadsSearch] = useState("");
  const [contributorDownloadsSort, setContributorDownloadsSort] = useState({ key: "downloads", direction: "descending" });
  const [isBestPerformingContributorsModalOpen, setIsBestPerformingContributorsModalOpen] = useState(false);
  const [bestPerformingContributorsSearch, setBestPerformingContributorsSearch] = useState("");
  const [bestPerformingContributorsSort, setBestPerformingContributorsSort] = useState({ key: "revenue", direction: "descending" });
  const [isLowestPerformingContributorsModalOpen, setIsLowestPerformingContributorsModalOpen] = useState(false);
  const [lowestPerformingContributorsSearch, setLowestPerformingContributorsSearch] = useState("");
  const [lowestPerformingContributorsSort, setLowestPerformingContributorsSort] = useState({ key: "orders", direction: "ascending" });
  const [isUploadHourModalOpen, setIsUploadHourModalOpen] = useState(false);
  const [uploadHourSearch, setUploadHourSearch] = useState("");
  const [uploadHourSort, setUploadHourSort] = useState({ key: "uploads", direction: "descending" });
  const [isInactiveContributorsModalOpen, setIsInactiveContributorsModalOpen] = useState(false);
  const [inactiveContributors, setInactiveContributors] = useState([]);
  const [inactiveContributorsLoading, setInactiveContributorsLoading] = useState(false);
  const [inactiveContributorsError, setInactiveContributorsError] = useState("");
  const [inactiveContributorsSearch, setInactiveContributorsSearch] = useState("");
  const [inactiveContributorsSort, setInactiveContributorsSort] = useState({ key: "createdAt", direction: "descending" });
  const [isAssetOrderDownloadsModalOpen, setIsAssetOrderDownloadsModalOpen] = useState(false);
  const [assetOrderDownloadsSearch, setAssetOrderDownloadsSearch] = useState("");
  const [assetOrderDownloadsSort, setAssetOrderDownloadsSort] = useState({ key: "orders", direction: "descending" });
  const [isAssetInventoryModalOpen, setIsAssetInventoryModalOpen] = useState(false);
  const [assetInventoryScope, setAssetInventoryScope] = useState("all");
  const [assetInventoryFeatureFilter, setAssetInventoryFeatureFilter] = useState("all");
  const [assetInventoryTrendingFilter, setAssetInventoryTrendingFilter] = useState("all");
  const [assetInventoryPage, setAssetInventoryPage] = useState(1);
  const [assetInventorySort, setAssetInventorySort] = useState({ key: "uploadedAt", direction: "descending" });
  const [assetInventory, setAssetInventory] = useState([]);
  const [assetInventoryTotal, setAssetInventoryTotal] = useState(0);
  const [assetInventoryTotalPages, setAssetInventoryTotalPages] = useState(1);
  const [assetInventoryLoading, setAssetInventoryLoading] = useState(false);
  const [assetInventoryError, setAssetInventoryError] = useState("");
  const [assetInventorySearch, setAssetInventorySearch] = useState("");
  const [assetInventoryExporting, setAssetInventoryExporting] = useState(false);
  const [assetInventoryExportStatus, setAssetInventoryExportStatus] = useState("");
  const [assetInventoryUpdatingIds, setAssetInventoryUpdatingIds] = useState([]);
  const [assetInventoryUpdateError, setAssetInventoryUpdateError] = useState("");
  const [assetInventoryUpdateStatus, setAssetInventoryUpdateStatus] = useState("");
  const [trendingSettingsDraft, setTrendingSettingsDraft] = useState({
    downloadWindow: "30d",
    minimumDownloads: "1",
    expiryDays: "30"
  });
  const [trendingSettingsLoading, setTrendingSettingsLoading] = useState(false);
  const [trendingSettingsSaving, setTrendingSettingsSaving] = useState(false);
  const [trendingSettingsClearing, setTrendingSettingsClearing] = useState(false);
  const [trendingSettingsError, setTrendingSettingsError] = useState("");
  const [trendingSettingsStatus, setTrendingSettingsStatus] = useState("");
  const [assetInventoryReloadKey, setAssetInventoryReloadKey] = useState(0);
  const [isPendingAssetsModalOpen, setIsPendingAssetsModalOpen] = useState(false);
  const [pendingAssetsPage, setPendingAssetsPage] = useState(1);
  const [pendingAssets, setPendingAssets] = useState([]);
  const [pendingAssetsTotal, setPendingAssetsTotal] = useState(0);
  const [pendingAssetsTotalPages, setPendingAssetsTotalPages] = useState(1);
  const [pendingAssetsLoading, setPendingAssetsLoading] = useState(false);
  const [pendingAssetsError, setPendingAssetsError] = useState("");
  const [pendingAssetsSearch, setPendingAssetsSearch] = useState("");
  const [pendingAssetsSort, setPendingAssetsSort] = useState({ key: "uploadedAt", direction: "descending" });
  const [pendingAssetsExporting, setPendingAssetsExporting] = useState(false);
  const [pendingAssetsExportStatus, setPendingAssetsExportStatus] = useState("");
  const [pendingAssetActionId, setPendingAssetActionId] = useState(null);
  const [pendingAssetActionStatus, setPendingAssetActionStatus] = useState("");
  const [contributorRateModalType, setContributorRateModalType] = useState(null);
  const isApprovalRateModalOpen = contributorRateModalType === "approval";
  const isRejectionRateModalOpen = contributorRateModalType === "rejection";
  const [approvalRateContributorsPage, setApprovalRateContributorsPage] = useState(1);
  const [approvalRateContributors, setApprovalRateContributors] = useState([]);
  const [approvalRateContributorsTotal, setApprovalRateContributorsTotal] = useState(0);
  const [approvalRateContributorsTotalPages, setApprovalRateContributorsTotalPages] = useState(1);
  const [approvalRateContributorTotals, setApprovalRateContributorTotals] = useState({
    totalUploads: 0,
    approvedUploads: 0,
    rejectedUploads: 0
  });
  const [approvalRateContributorsLoading, setApprovalRateContributorsLoading] = useState(false);
  const [approvalRateContributorsError, setApprovalRateContributorsError] = useState("");
  const [approvalRateContributorsSearch, setApprovalRateContributorsSearch] = useState("");
  const [approvalRateContributorsSort, setApprovalRateContributorsSort] = useState({ key: "uploads", direction: "descending" });
  const [approvalRateContributorsExporting, setApprovalRateContributorsExporting] = useState(false);
  const [approvalRateContributorsExportStatus, setApprovalRateContributorsExportStatus] = useState("");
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
  const averageSpendingCardRef = useRef(null);
  const averageSpendingCloseButtonRef = useRef(null);
  const customerSegmentationCardRef = useRef(null);
  const customerSegmentationCloseButtonRef = useRef(null);
  const customerLifetimeValueCardRef = useRef(null);
  const customerLifetimeValueCloseButtonRef = useRef(null);
  const customerChurnCardRef = useRef(null);
  const customerChurnCloseButtonRef = useRef(null);
  const subscriptionChurnCardRef = useRef(null);
  const subscriptionChurnCloseButtonRef = useRef(null);
  const monthlyRecurringRevenueCardRef = useRef(null);
  const monthlyRecurringRevenueCloseButtonRef = useRef(null);
  const planComparisonCardRef = useRef(null);
  const planComparisonCloseButtonRef = useRef(null);
  const planSummaryCardsScrollRef = useRef(null);
  const activeSubscribersCardRef = useRef(null);
  const activeSubscribersCloseButtonRef = useRef(null);
  const completedSubscribersCardRef = useRef(null);
  const completedSubscribersCloseButtonRef = useRef(null);
  const expiredSubscribersCardRef = useRef(null);
  const expiredSubscribersCloseButtonRef = useRef(null);
  const renewalsCardRef = useRef(null);
  const renewalsCloseButtonRef = useRef(null);
  const cancellationsCardRef = useRef(null);
  const cancellationsCloseButtonRef = useRef(null);
  const cancellationsTableWrapRef = useRef(null);
  const setCancellationsTableWrapRef = useCallback((node) => {
    cancellationsTableWrapRef.current = node;
    if (node) node.scrollLeft = 0;
  }, []);
  const renewalsDialogRef = useRef(null);
  const newCustomersCardRef = useRef(null);
  const totalCustomersCardRef = useRef(null);
  const oldCustomersCardRef = useRef(null);
  const inactiveCustomersCardRef = useRef(null);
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
  const [previousYearAnnualRevenue, setPreviousYearAnnualRevenue] = useState(null);
  const [previousYearAnnualRevenueByCurrency, setPreviousYearAnnualRevenueByCurrency] = useState({});
  const [previousYearAnnualRevenueLoading, setPreviousYearAnnualRevenueLoading] = useState(false);
  const [previousYearAnnualRevenueError, setPreviousYearAnnualRevenueError] = useState("");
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
  const [approvedSoldAssetSort, setApprovedSoldAssetSort] = useState({ key: "orders", direction: "descending" });
  const [exportStatus, setExportStatus] = useState("");
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [geoPage, setGeoPage] = useState(1);
  const [collapsedContributorCountries, setCollapsedContributorCountries] = useState(() => new Set());
  const [collapsedContributorStates, setCollapsedContributorStates] = useState(() => new Set());
  const [planSummaryCardsScroll, setPlanSummaryCardsScroll] = useState({ canScrollLeft: false, canScrollRight: false });
  const [subscriptionGeoOrderSearch, setSubscriptionGeoOrderSearch] = useState("");
  const [subscriptionGeoOrderPage, setSubscriptionGeoOrderPage] = useState(1);
  const [mapPosition, setMapPosition] = useState({ coordinates: [0, 0], zoom: 0 });
  const [focusedCountry, setFocusedCountry] = useState(null);
  const [provinceBoundary, setProvinceBoundary] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const readinessAttemptRef = useRef({ routeId: "", retryKey: -1 });
  const topSellingAssetRequestRef = useRef(0);
  const provinceBoundaryCacheRef = useRef(new Map());
  const wheelTargetCountryRef = useRef(null);
  const newContributorsRequestRef = useRef(0);
  const newContributorsCardRef = useRef(null);
  const newContributorsCloseButtonRef = useRef(null);
  const topUploadContributorsRequestRef = useRef(0);
  const topUploadContributorsCardRef = useRef(null);
  const topUploadContributorsCloseButtonRef = useRef(null);
  const contributorDownloadsCardRef = useRef(null);
  const contributorDownloadsCloseButtonRef = useRef(null);
  const bestPerformingContributorsCardRef = useRef(null);
  const bestPerformingContributorsCloseButtonRef = useRef(null);
  const lowestPerformingContributorsCardRef = useRef(null);
  const lowestPerformingContributorsCloseButtonRef = useRef(null);
  const uploadHourCardRef = useRef(null);
  const uploadHourCloseButtonRef = useRef(null);
  const inactiveContributorsCardRef = useRef(null);
  const inactiveContributorsCloseButtonRef = useRef(null);
  const assetOrderDownloadsCardRef = useRef(null);
  const assetInventoryRequestRef = useRef(0);
  const assetInventoryCardRef = useRef(null);
  const publishedAssetsCardRef = useRef(null);
  const featuredAssetsCardRef = useRef(null);
  const trendingAssetsCardRef = useRef(null);
  const mostViewedAssetsCardRef = useRef(null);
  const mostDownloadedAssetsCardRef = useRef(null);
  const mostLikedAssetsCardRef = useRef(null);
  const lowestLikedAssetsCardRef = useRef(null);
  const mostFavoritedAssetsCardRef = useRef(null);
  const mostSharedAssetsCardRef = useRef(null);
  const pendingAssetInventoryCardRef = useRef(null);
  const rejectedAssetInventoryCardRef = useRef(null);
  const assetInventoryCloseButtonRef = useRef(null);
  const assetInventoryTableScrollRef = useRef(null);
  const assetOrderDownloadsCloseButtonRef = useRef(null);
  const pendingAssetsRequestRef = useRef(0);
  const pendingAssetsCardRef = useRef(null);
  const pendingAssetsCloseButtonRef = useRef(null);
  const pendingAssetsTableScrollRef = useRef(null);
  const approvalRateContributorsRequestRef = useRef(0);
  const approvalRateCardRef = useRef(null);
  const rejectionRateCardRef = useRef(null);
  const approvalRateCloseButtonRef = useRef(null);

  const openCustomerAccountsModal = (scope, cardRef) => {
    customerAccountsReturnFocusRef.current = cardRef.current;
    setCustomerAccountsPage(1);
    setCustomerAccounts([]);
    setCustomerAccountsTotal(0);
    setCustomerAccountsError("");
    setCustomerAccountsSort({ key: "", direction: "ascending" });
    setCustomerAccountsScope(scope);
  };

  const openNewContributorsModal = () => {
    setNewContributorsPage(1);
    setNewContributorsSearch("");
    setNewContributorsSort({ key: "", direction: "ascending" });
    setNewContributorsError("");
    setNewContributorsExportStatus("");
    setIsNewContributorsModalOpen(true);
  };

  const closeNewContributorsModal = useCallback(() => {
    newContributorsRequestRef.current += 1;
    setNewContributorsLoading(false);
    setIsNewContributorsModalOpen(false);
    setNewContributorsPage(1);
    newContributorsCardRef.current?.focus();
  }, []);

  const openTopUploadContributorsModal = () => {
    setTopUploadContributorsPage(1);
    setTopUploadContributorsSearch("");
    setTopUploadContributorsSort({ key: "uploads", direction: "descending" });
    setTopUploadContributorsError("");
    setTopUploadContributorsExportStatus("");
    setIsTopUploadContributorsModalOpen(true);
  };

  const closeTopUploadContributorsModal = useCallback(() => {
    topUploadContributorsRequestRef.current += 1;
    setTopUploadContributorsLoading(false);
    setIsTopUploadContributorsModalOpen(false);
    setTopUploadContributorsPage(1);
    topUploadContributorsCardRef.current?.focus();
  }, []);

  const openContributorDownloadsModal = () => {
    setContributorDownloadsSearch("");
    setIsContributorDownloadsModalOpen(true);
  };

  const closeContributorDownloadsModal = useCallback(() => {
    setIsContributorDownloadsModalOpen(false);
    contributorDownloadsCardRef.current?.focus();
  }, []);

  const openBestPerformingContributorsModal = () => {
    setBestPerformingContributorsSearch("");
    setBestPerformingContributorsSort({ key: "revenue", direction: "descending" });
    setIsBestPerformingContributorsModalOpen(true);
  };

  const openLowestPerformingContributorsModal = () => {
    setLowestPerformingContributorsSearch("");
    setLowestPerformingContributorsSort({ key: "orders", direction: "ascending" });
    setIsLowestPerformingContributorsModalOpen(true);
  };

  const openUploadHourModal = () => {
    setUploadHourSearch("");
    setUploadHourSort({ key: "uploads", direction: "descending" });
    setIsUploadHourModalOpen(true);
  };

  const openInactiveContributorsModal = () => {
    setInactiveContributorsSearch("");
    setInactiveContributorsSort({ key: "createdAt", direction: "descending" });
    setInactiveContributorsError("");
    setIsInactiveContributorsModalOpen(true);
  };

  const closeBestPerformingContributorsModal = useCallback(() => {
    setIsBestPerformingContributorsModalOpen(false);
    bestPerformingContributorsCardRef.current?.focus();
  }, []);

  const closeLowestPerformingContributorsModal = useCallback(() => {
    setIsLowestPerformingContributorsModalOpen(false);
    lowestPerformingContributorsCardRef.current?.focus();
  }, []);

  const closeUploadHourModal = useCallback(() => {
    setIsUploadHourModalOpen(false);
    uploadHourCardRef.current?.focus();
  }, []);

  const closeInactiveContributorsModal = useCallback(() => {
    setIsInactiveContributorsModalOpen(false);
    inactiveContributorsCardRef.current?.focus();
  }, []);

  const openAssetOrderDownloadsModal = () => {
    setAssetOrderDownloadsSearch("");
    setAssetOrderDownloadsSort({ key: "orders", direction: "descending" });
    setIsAssetOrderDownloadsModalOpen(true);
  };

  const closeAssetOrderDownloadsModal = useCallback(() => {
    setIsAssetOrderDownloadsModalOpen(false);
    assetOrderDownloadsCardRef.current?.focus();
  }, []);

  const openAssetInventoryModal = (scope = "all") => {
    setAssetInventoryScope(scope);
    setAssetInventoryFeatureFilter("all");
    setAssetInventoryTrendingFilter("all");
    setAssetInventoryPage(1);
    setAssetInventorySort(scope === "trending"
      ? { key: "downloads", direction: "descending" }
      : scope === "most-viewed"
        ? { key: "views", direction: "descending" }
        : scope === "most-downloaded"
          ? { key: "downloads", direction: "descending" }
          : scope === "most-liked"
            ? { key: "likes", direction: "descending" }
          : scope === "least-liked"
            ? { key: "likes", direction: "ascending" }
          : scope === "most-favorited"
            ? { key: "favorites", direction: "descending" }
          : scope === "most-shared"
            ? { key: "shares", direction: "descending" }
        : { key: "uploadedAt", direction: "descending" });
    setAssetInventorySearch("");
    setAssetInventoryError("");
    setAssetInventoryExportStatus("");
    setAssetInventoryUpdateError("");
    setAssetInventoryUpdateStatus("");
    setIsAssetInventoryModalOpen(true);
  };

  const closeAssetInventoryModal = useCallback(() => {
    assetInventoryRequestRef.current += 1;
    setAssetInventoryLoading(false);
    setIsAssetInventoryModalOpen(false);
    setAssetInventoryPage(1);
    const cardRef = assetInventoryScope === "featuredManagement"
      ? featuredAssetsCardRef
      : assetInventoryScope === "trending"
        ? trendingAssetsCardRef
      : assetInventoryScope === "most-viewed"
        ? mostViewedAssetsCardRef
      : assetInventoryScope === "most-downloaded"
        ? mostDownloadedAssetsCardRef
      : assetInventoryScope === "most-liked"
        ? mostLikedAssetsCardRef
      : assetInventoryScope === "least-liked"
        ? lowestLikedAssetsCardRef
      : assetInventoryScope === "most-favorited"
        ? mostFavoritedAssetsCardRef
      : assetInventoryScope === "most-shared"
        ? mostSharedAssetsCardRef
      : assetInventoryScope === "published"
      ? publishedAssetsCardRef
      : assetInventoryScope === "pending"
        ? pendingAssetInventoryCardRef
        : assetInventoryScope === "rejected"
          ? rejectedAssetInventoryCardRef
          : assetInventoryCardRef;
    cardRef.current?.focus();
  }, [assetInventoryScope]);

  const openPendingAssetsModal = () => {
    setPendingAssetsPage(1);
    setPendingAssetsSearch("");
    setPendingAssetsSort({ key: "uploadedAt", direction: "descending" });
    setPendingAssetsError("");
    setPendingAssetsExportStatus("");
    setIsPendingAssetsModalOpen(true);
  };

  const closePendingAssetsModal = useCallback(() => {
    pendingAssetsRequestRef.current += 1;
    setPendingAssetsLoading(false);
    setIsPendingAssetsModalOpen(false);
    setPendingAssetsPage(1);
    pendingAssetsCardRef.current?.focus();
  }, []);

  const openContributorRateModal = (rateType) => {
    setApprovalRateContributorsPage(1);
    setApprovalRateContributors([]);
    setApprovalRateContributorsTotal(0);
    setApprovalRateContributorTotals({ totalUploads: 0, approvedUploads: 0, rejectedUploads: 0 });
    setApprovalRateContributorsTotalPages(1);
    setApprovalRateContributorsSearch("");
    setApprovalRateContributorsSort({ key: "uploads", direction: "descending" });
    setApprovalRateContributorsError("");
    setApprovalRateContributorsExportStatus("");
    setApprovalRateContributorsLoading(true);
    setContributorRateModalType(rateType);
  };

  const openApprovalRateModal = () => openContributorRateModal("approval");
  const openRejectionRateModal = () => openContributorRateModal("rejection");

  const closeContributorRateModal = useCallback(() => {
    approvalRateContributorsRequestRef.current += 1;
    setApprovalRateContributorsLoading(false);
    setContributorRateModalType(null);
    setApprovalRateContributorsPage(1);
    (contributorRateModalType === "rejection" ? rejectionRateCardRef : approvalRateCardRef).current?.focus();
  }, [contributorRateModalType]);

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
    if (!isRenewalsModalOpen) return;
    let active = true;
    const controller = new AbortController();
    setRenewalsLoading(true);
    setRenewalsError("");
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/renewals?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setRenewals(Array.isArray(response?.data?.renewals) ? response.data.renewals : []);
      setDueRenewals(Number(response?.data?.dueTotal || 0));
      setDueRenewalRows(Array.isArray(response?.data?.dueSubscriptions) ? response.data.dueSubscriptions : []);
      setPreviousRenewals(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setRenewals([]);
      setRenewalsError(error?.response?.data?.error || "Failed to load renewals.");
    }).finally(() => {
      if (active) setRenewalsLoading(false);
    });
    return () => { active=false; controller.abort(); };
  }, [isRenewalsModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    let active=true;
    const controller=new AbortController();
    const params=new URLSearchParams({range:filters.range||"30d"});
    if(filters.range==="custom"){if(filters.startDate)params.set("from",filters.startDate);if(filters.endDate)params.set("to",filters.endDate);}
    const token=localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/renewals?${params.toString()}`,{headers:token?{Authorization:`Bearer ${token}`}:{},signal:controller.signal})
      .then((response)=>{
        if(active){
          setRenewals(Array.isArray(response?.data?.renewals)?response.data.renewals:[]);
          setDueRenewals(Number(response?.data?.dueTotal||0));
          setDueRenewalRows(Array.isArray(response?.data?.dueSubscriptions)?response.data.dueSubscriptions:[]);
          setPreviousRenewals(response?.data?.previousTotal==null?null:Number(response.data.previousTotal));
        }
      })
      .catch(()=>{if(active)setPreviousRenewals(null);});
    return ()=>{active=false;controller.abort();};
  },[filters.range,filters.startDate,filters.endDate]);

  useEffect(() => {
    if (!isCancellationsModalOpen) return;
    let active = true;
    const controller = new AbortController();
    setCancellationsLoading(true);
    setCancellationsError("");
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/cancellations?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setCancellations(Array.isArray(response?.data?.cancellations) ? response.data.cancellations : []);
      setPreviousCancellations(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setCancellations([]);
      setCancellationsError(error?.response?.data?.error || "Failed to load cancellations.");
    }).finally(() => {
      if (active) setCancellationsLoading(false);
    });
    return () => { active=false; controller.abort(); };
  }, [isCancellationsModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    let active=true;
    const controller=new AbortController();
    const params=new URLSearchParams({range:filters.range||"30d"});
    if(filters.range==="custom"){if(filters.startDate)params.set("from",filters.startDate);if(filters.endDate)params.set("to",filters.endDate);}
    const token=localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/cancellations?${params.toString()}`,{headers:token?{Authorization:`Bearer ${token}`}:{},signal:controller.signal})
      .then((response)=>{if(active){setCancellations(Array.isArray(response?.data?.cancellations)?response.data.cancellations:[]);setPreviousCancellations(response?.data?.previousTotal==null?null:Number(response.data.previousTotal));}})
      .catch(()=>{if(active)setPreviousCancellations(null);});
    return ()=>{active=false;controller.abort();};
  },[filters.range,filters.startDate,filters.endDate]);

  useEffect(() => {
    if (!isExpiredSubscribersModalOpen) return;
    let active = true;
    const controller = new AbortController();
    setExpiredSubscribersLoading(true);
    setExpiredSubscribersError("");
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/expired-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setExpiredSubscribers(Array.isArray(response?.data?.subscribers) ? response.data.subscribers : []);
      setPreviousExpiredSubscribers(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setExpiredSubscribers([]);
      setExpiredSubscribersError(error?.response?.data?.error || "Failed to load expired subscribers.");
    }).finally(() => {
      if (active) setExpiredSubscribersLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isExpiredSubscribersModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/expired-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (active) setPreviousExpiredSubscribers(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch(() => {
      if (active) setPreviousExpiredSubscribers(null);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    if (!isCompletedSubscribersModalOpen) return;
    let active = true;
    const controller = new AbortController();
    setCompletedSubscribersLoading(true);
    setCompletedSubscribersError("");
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/completed-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setCompletedSubscribers(Array.isArray(response?.data?.subscribers) ? response.data.subscribers : []);
      setPreviousCompletedSubscribers(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setCompletedSubscribers([]);
      setCompletedSubscribersError(error?.response?.data?.error || "Failed to load completed subscribers.");
    }).finally(() => {
      if (active) setCompletedSubscribersLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isCompletedSubscribersModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/completed-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (active) setPreviousCompletedSubscribers(response?.data?.previousTotal == null ? null : Number(response.data.previousTotal));
    }).catch(() => {
      if (active) setPreviousCompletedSubscribers(null);
    });
    return () => {
      active = false;
      controller.abort();
    };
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
        Authorization: `Bearer ${token}`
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
            ["revenueLast60Minutes", "revenueLast24Hours", "lastWeekRevenue", "lastMonthRevenue", "currentQuarterRevenue", "lastQuarterRevenue", "inactiveCustomers", "featuredAssets", "trendingAssets"].includes(key)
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
            row.payingSubscribers != null &&
            Number.isFinite(Number(row.payingSubscribers)) &&
            row.recurringSubscribers != null &&
            Number.isFinite(Number(row.recurringSubscribers)) &&
            row.monthlyRecurringRevenue != null &&
            Number.isFinite(Number(row.monthlyRecurringRevenue)) &&
            Number.isFinite(Number(row.purchaseActivityCount)) &&
            Number.isFinite(Number(row.recordedPurchaseAmount))
          ));
        const validSubscriptionGeographyDetails = data?.subscriptionGeographyDetails === undefined ||
          (Array.isArray(data.subscriptionGeographyDetails) &&
            data.subscriptionGeographyDetails.every((row) => (
              row &&
              typeof row.country === "string" &&
              typeof row.state === "string" &&
              typeof row.city === "string" &&
              typeof row.planName === "string" &&
              typeof row.currency === "string" &&
              Number.isFinite(Number(row.subscriptions)) &&
              (row.orders === undefined || Number.isFinite(Number(row.orders))) &&
              Number.isFinite(Number(row.revenue))
            )));
        const validContributorUploadGeography = data?.contributorUploadGeography === undefined ||
          (Array.isArray(data.contributorUploadGeography) &&
            data.contributorUploadGeography.every((row) => (
              row &&
              typeof row.country === "string" &&
              typeof row.state === "string" &&
              typeof row.city === "string" &&
              Number.isFinite(Number(row.uploads)) &&
              (row.latitude == null || Number.isFinite(Number(row.latitude))) &&
              (row.longitude == null || Number.isFinite(Number(row.longitude)))
            )));
        const validSubscriptionGeographyOrders = data?.subscriptionGeographyOrders === undefined ||
          (Array.isArray(data.subscriptionGeographyOrders) &&
            data.subscriptionGeographyOrders.every((row) => (
              row &&
              typeof row.orderId === "string" &&
              typeof row.orderNumber === "string" &&
              (row.orderDate === null || typeof row.orderDate === "string") &&
              typeof row.country === "string" &&
              typeof row.state === "string" &&
              typeof row.city === "string" &&
              typeof row.planName === "string" &&
              typeof row.currency === "string" &&
              Number.isFinite(Number(row.amount)) &&
              (row.orderType === undefined || typeof row.orderType === "string") &&
              (row.subscriptionStatus === undefined || typeof row.subscriptionStatus === "string") &&
              typeof row.orderStatus === "string" &&
              typeof row.paymentStatus === "string"
            )));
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
            "contributorUploadGeography",
            "subscriptionGeographyDetails",
            "subscriptionGeographyOrders",
            "categoryOrderBreakdown",
            "categoryCurrencyBreakdown",
            "approvedAssetContributorBreakdown",
            "contributorCurrencyBreakdown",
            "contributorPerformanceCurrencyBreakdown",
            "contributorCommissionPercentage",
            "assetCurrencyBreakdown",
            "currencyCollectionBreakdown",
            "collectionOrderBreakdown",
            "customerCurrencyBreakdown",
            "customerSegmentation",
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
            "couponCurrencyBreakdown",
            "previousDownloadContributorBreakdown",
            "uploadHourBreakdown",
            "previousUploadHourBreakdown",
            "contributorPerformanceBreakdown",
            "previousContributorPerformanceBreakdown",
            "assetOrderDownloadBreakdown",
            "previousAssetOrderDownloadBreakdown"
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
        const validCustomerSegmentation = data?.customerSegmentation === undefined
          || (
            data.customerSegmentation &&
            typeof data.customerSegmentation === "object" &&
            Array.isArray(data.customerSegmentation.vipCustomers) &&
            Array.isArray(data.customerSegmentation.loyalCustomers) &&
            (data.customerSegmentation.repeatCustomers === undefined ||
              Array.isArray(data.customerSegmentation.repeatCustomers))
          );
        const validApprovedAssetContributorBreakdown = data?.approvedAssetContributorBreakdown === undefined
          || (Array.isArray(data.approvedAssetContributorBreakdown) &&
            data.approvedAssetContributorBreakdown.every((row) => (
              row &&
              typeof row.name === "string" &&
              Number.isFinite(Number(row.value))
            )));
        const validUploadContributorBreakdown = data?.uploadContributorBreakdown === undefined
          || (Array.isArray(data.uploadContributorBreakdown) &&
            data.uploadContributorBreakdown.every((row) => (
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
          (data.salesComparison.previousNewContributors === undefined ||
            data.salesComparison.previousNewContributors === null ||
            Number.isFinite(Number(data.salesComparison.previousNewContributors))) &&
          (data.salesComparison.previousTopUploadContributorUploads === undefined ||
            data.salesComparison.previousTopUploadContributorUploads === null ||
            Number.isFinite(Number(data.salesComparison.previousTopUploadContributorUploads))) &&
          (data.salesComparison.previousPendingAssets === undefined ||
            data.salesComparison.previousPendingAssets === null ||
            Number.isFinite(Number(data.salesComparison.previousPendingAssets))) &&
          (data.salesComparison.previousRejectedAssets === undefined ||
            data.salesComparison.previousRejectedAssets === null ||
            (Number.isFinite(Number(data.salesComparison.previousRejectedAssets)) &&
              Number(data.salesComparison.previousRejectedAssets) >= 0)) &&
          (data.salesComparison.previousAssetsUploaded === undefined ||
            data.salesComparison.previousAssetsUploaded === null ||
            Number.isFinite(Number(data.salesComparison.previousAssetsUploaded))) &&
          (data.salesComparison.previousPublishedAssets === undefined ||
            data.salesComparison.previousPublishedAssets === null ||
            Number.isFinite(Number(data.salesComparison.previousPublishedAssets))) &&
          (data.salesComparison.previousFeaturedAssets === undefined ||
            data.salesComparison.previousFeaturedAssets === null ||
            (Number.isFinite(Number(data.salesComparison.previousFeaturedAssets)) &&
              Number(data.salesComparison.previousFeaturedAssets) >= 0)) &&
          (data.salesComparison.previousTrendingAssets === undefined ||
            data.salesComparison.previousTrendingAssets === null ||
            (Number.isFinite(Number(data.salesComparison.previousTrendingAssets)) &&
              Number(data.salesComparison.previousTrendingAssets) >= 0)) &&
          (data.salesComparison.previousApprovalRate === undefined ||
            data.salesComparison.previousApprovalRate === null ||
            Number.isFinite(Number(data.salesComparison.previousApprovalRate))) &&
          (data.salesComparison.previousRejectionRate === undefined ||
            data.salesComparison.previousRejectionRate === null ||
            Number.isFinite(Number(data.salesComparison.previousRejectionRate))) &&
          (data.salesComparison.previousAverageBasketSize === undefined ||
            data.salesComparison.previousAverageBasketSize === null ||
            Number.isFinite(Number(data.salesComparison.previousAverageBasketSize))) &&
          (data.salesComparison.previousRepeatPurchaseRate === undefined ||
            data.salesComparison.previousRepeatPurchaseRate === null ||
            Number.isFinite(Number(data.salesComparison.previousRepeatPurchaseRate))) &&
          isValidAverageOrderValueComparison(data.salesComparison.previousAverageOrderValueByCurrency) &&
          (data.salesComparison.previousContributorBreakdown === undefined ||
            data.salesComparison.previousContributorBreakdown === null ||
            Array.isArray(data.salesComparison.previousContributorBreakdown)) &&
          (data.salesComparison.previousContributorCurrencyBreakdown === undefined ||
            data.salesComparison.previousContributorCurrencyBreakdown === null ||
            Array.isArray(data.salesComparison.previousContributorCurrencyBreakdown)) &&
          (data.salesComparison.previousContributorPerformanceCurrencyBreakdown === undefined ||
            data.salesComparison.previousContributorPerformanceCurrencyBreakdown === null ||
            Array.isArray(data.salesComparison.previousContributorPerformanceCurrencyBreakdown)) &&
          (data.salesComparison.previousContributorPerformanceBreakdown === undefined ||
            data.salesComparison.previousContributorPerformanceBreakdown === null ||
            Array.isArray(data.salesComparison.previousContributorPerformanceBreakdown)) &&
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
        if (!validSummary || !validSubscriptionMetrics || !validSubscriptionRunRateByCurrency || !validSubscriptionPlanBreakdown || !validSubscriptionGeographyDetails || !validContributorUploadGeography || !validSubscriptionGeographyOrders || !validSubscriptionPlanCollectionDownloads || !validSubscriptionSoldOrders || !validSubscriptionOrders || !validHighestValueOrders || !validSeries || !validCategoryCurrencyBreakdown || !validCategoryOrderBreakdown || !validCollectionOrderBreakdown || !validCustomerCurrencyBreakdown || !validCustomerSegmentation || !validApprovedAssetContributorBreakdown || !validUploadContributorBreakdown || !validPeriodOrderMetrics || !validPeriodDateRanges || !validSelectedDateRange || !validSalesComparison) {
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
            previousNewContributors: data.salesComparison.previousNewContributors === null ||
              data.salesComparison.previousNewContributors === undefined
              ? null
              : Number(data.salesComparison.previousNewContributors),
            previousTopUploadContributorUploads: data.salesComparison.previousTopUploadContributorUploads === null ||
              data.salesComparison.previousTopUploadContributorUploads === undefined
              ? null
              : Number(data.salesComparison.previousTopUploadContributorUploads),
            previousPendingAssets: data.salesComparison.previousPendingAssets === null ||
              data.salesComparison.previousPendingAssets === undefined
              ? null
              : Number(data.salesComparison.previousPendingAssets),
            previousFeaturedAssets: data.salesComparison.previousFeaturedAssets === null ||
              data.salesComparison.previousFeaturedAssets === undefined
              ? null
              : Number(data.salesComparison.previousFeaturedAssets),
            previousTrendingAssets: data.salesComparison.previousTrendingAssets === null ||
              data.salesComparison.previousTrendingAssets === undefined
              ? null
              : Number(data.salesComparison.previousTrendingAssets),
            previousRejectedAssets: data.salesComparison.previousRejectedAssets === null ||
              data.salesComparison.previousRejectedAssets === undefined
              ? null
              : Number(data.salesComparison.previousRejectedAssets),
            previousAssetsUploaded: data.salesComparison.previousAssetsUploaded === null ||
              data.salesComparison.previousAssetsUploaded === undefined
              ? null
              : Number(data.salesComparison.previousAssetsUploaded),
            previousPublishedAssets: data.salesComparison.previousPublishedAssets === null ||
              data.salesComparison.previousPublishedAssets === undefined
              ? null
              : Number(data.salesComparison.previousPublishedAssets),
            previousApprovalRate: data.salesComparison.previousApprovalRate === null ||
              data.salesComparison.previousApprovalRate === undefined
              ? null
              : Number(data.salesComparison.previousApprovalRate),
            previousRejectionRate: data.salesComparison.previousRejectionRate === null ||
              data.salesComparison.previousRejectionRate === undefined
              ? null
              : Number(data.salesComparison.previousRejectionRate),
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
            previousContributorBreakdown: Array.isArray(data.salesComparison.previousContributorBreakdown)
              ? data.salesComparison.previousContributorBreakdown
              : null,
            previousContributorCurrencyBreakdown: Array.isArray(data.salesComparison.previousContributorCurrencyBreakdown)
              ? data.salesComparison.previousContributorCurrencyBreakdown
              : null,
            previousContributorPerformanceCurrencyBreakdown: Array.isArray(data.salesComparison.previousContributorPerformanceCurrencyBreakdown)
              ? data.salesComparison.previousContributorPerformanceCurrencyBreakdown
              : null,
            previousContributorPerformanceBreakdown: Array.isArray(data.salesComparison.previousContributorPerformanceBreakdown)
              ? data.salesComparison.previousContributorPerformanceBreakdown
              : null,
            previousContributorRevenueByCurrency: data.salesComparison.previousContributorRevenueByCurrency || null,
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
          data.salesComparison.previousNewContributors === undefined ||
          data.salesComparison.previousTopUploadContributorUploads === undefined ||
          data.salesComparison.previousPendingAssets === undefined ||
          data.salesComparison.previousTrendingAssets === undefined ||
          data.salesComparison.previousTrendingAssets === null ||
          data.salesComparison.previousRejectedAssets === undefined ||
          data.salesComparison.previousRejectedAssets === null ||
          data.salesComparison.previousAssetsUploaded === undefined ||
          data.salesComparison.previousAssetsUploaded === null ||
          data.salesComparison.previousPublishedAssets === undefined ||
          data.salesComparison.previousPublishedAssets === null ||
          data.salesComparison.previousApprovalRate === undefined ||
          data.salesComparison.previousRejectionRate === undefined ||
          data.salesComparison.previousRepeatPurchaseRate === undefined ||
          data.salesComparison.previousAverageOrderValueByCurrency === undefined ||
          data.salesComparison.previousContributorRevenueByCurrency === undefined ||
          data.salesComparison.previousContributorRevenueByCurrency === null ||
          !Array.isArray(data.salesComparison.previousContributorBreakdown) ||
          !Array.isArray(data.salesComparison.previousContributorCurrencyBreakdown) ||
          !Array.isArray(data.salesComparison.previousContributorPerformanceCurrencyBreakdown) ||
          !Array.isArray(data.salesComparison.previousContributorPerformanceBreakdown) ||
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
            const previousContributorCurrencyBreakdown = Array.isArray(comparisonResponse?.data?.contributorCurrencyBreakdown)
              ? comparisonResponse.data.contributorCurrencyBreakdown
              : [];
            const previousContributorPerformanceCurrencyBreakdown = Array.isArray(
              comparisonResponse?.data?.contributorPerformanceCurrencyBreakdown
            ) ? comparisonResponse.data.contributorPerformanceCurrencyBreakdown : [];
            const previousContributorPerformanceBreakdown = Array.isArray(
              comparisonResponse?.data?.contributorPerformanceBreakdown
            ) ? comparisonResponse.data.contributorPerformanceBreakdown : [];
            const previousContributorBreakdown = Array.isArray(comparisonResponse?.data?.contributorBreakdown)
              ? comparisonResponse.data.contributorBreakdown.map((row) => ({
                name: String(row?.name || "").trim(),
                value: Number(row?.value || 0)
              })).filter((row) => row.name)
              : [];
            const previousContributorRevenueByCurrency = Object.fromEntries(
              previousContributorCurrencyBreakdown.reduce((totals, row) => {
                const code = String(row?.currency || "").trim().toUpperCase();
                if (!code) return totals;
                const current = totals.find(([currencyCode]) => currencyCode === code);
                if (current) current[1] += Number(row.revenue || 0);
                else totals.push([code, Number(row.revenue || 0)]);
                return totals;
              }, [])
            );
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
            const previousNewContributors = Number(comparisonResponse?.data?.summary?.newContributors);
            if (!Number.isFinite(previousNewContributors) || previousNewContributors < 0) {
              throw new Error("Previous-period analytics response did not include a valid new-contributor count.");
            }
            const previousTopUploadContributorUploads = Number(
              comparisonResponse?.data?.uploadContributorBreakdown?.[0]?.value ?? 0
            );
            if (!Number.isFinite(previousTopUploadContributorUploads) || previousTopUploadContributorUploads < 0) {
              throw new Error("Previous-period analytics response did not include a valid top upload contributor count.");
            }
            const previousPendingAssets = Number(comparisonResponse?.data?.summary?.pendingAssets);
            if (!Number.isFinite(previousPendingAssets) || previousPendingAssets < 0) {
              throw new Error("Previous-period analytics response did not include a valid pending asset count.");
            }
            const previousFeaturedAssets = Number(comparisonResponse?.data?.summary?.featuredAssets || 0);
            if (!Number.isFinite(previousFeaturedAssets) || previousFeaturedAssets < 0) {
              throw new Error("Previous-period analytics response did not include a valid featured asset count.");
            }
            const previousTrendingAssets = Number(comparisonResponse?.data?.summary?.trendingAssets || 0);
            if (!Number.isFinite(previousTrendingAssets) || previousTrendingAssets < 0) {
              throw new Error("Previous-period analytics response did not include a valid trending asset count.");
            }
            const previousApprovalRateTotalUploads = Number(
              comparisonResponse?.data?.summary?.approvalRateTotalUploads
            );
            const previousApprovalRateApprovedUploads = Number(
              comparisonResponse?.data?.summary?.approvalRateApprovedUploads
            );
            if (
              !Number.isFinite(previousApprovalRateTotalUploads) ||
              previousApprovalRateTotalUploads < 0 ||
              !Number.isFinite(previousApprovalRateApprovedUploads) ||
              previousApprovalRateApprovedUploads < 0 ||
              previousApprovalRateApprovedUploads > previousApprovalRateTotalUploads
            ) {
              throw new Error("Previous-period analytics response did not include valid contributor approval counts.");
            }
            const previousApprovalRate = previousApprovalRateTotalUploads > 0
              ? (previousApprovalRateApprovedUploads / previousApprovalRateTotalUploads) * 100
              : 0;
            const previousRejectionRateRejectedUploads = Number(
              comparisonResponse?.data?.summary?.rejectionRateRejectedUploads
            );
            const hasValidPreviousRejectionRateCounts = Number.isFinite(previousRejectionRateRejectedUploads) &&
              previousRejectionRateRejectedUploads >= 0 &&
              previousRejectionRateRejectedUploads <= previousApprovalRateTotalUploads;
            const previousRejectionRate = hasValidPreviousRejectionRateCounts && previousApprovalRateTotalUploads > 0
              ? (previousRejectionRateRejectedUploads / previousApprovalRateTotalUploads) * 100
              : null;
            if (!Number.isFinite(previousAverageBasketSize)) {
              throw new Error("Previous-period analytics response did not include a valid average basket size.");
            }
            if (!Number.isFinite(previousRepeatPurchaseRate)) {
              throw new Error("Previous-period analytics response did not include a valid repeat purchase rate.");
            }
            salesComparisonData = {
              previousTotalOrders,
              previousNewCustomers,
              previousNewContributors,
              previousTopUploadContributorUploads,
              previousPendingAssets,
              previousFeaturedAssets,
              previousTrendingAssets,
              previousRejectedAssets: hasValidPreviousRejectionRateCounts
                ? previousRejectionRateRejectedUploads
                : null,
              previousAssetsUploaded: previousApprovalRateTotalUploads,
              previousPublishedAssets: previousApprovalRateApprovedUploads,
              previousApprovalRate,
              previousRejectionRate,
              previousAverageBasketSize,
              previousRepeatPurchaseRate,
              previousAverageOrderValueByCurrency,
              previousContributorRevenueByCurrency,
              previousContributorBreakdown,
              previousContributorCurrencyBreakdown,
              previousContributorPerformanceCurrencyBreakdown,
              previousContributorPerformanceBreakdown,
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
          uploadContributorBreakdown: Array.isArray(data.uploadContributorBreakdown)
            ? data.uploadContributorBreakdown.map((row) => ({ ...row, value: Number(row.value) }))
            : [],
          uploadHourBreakdown: Array.isArray(data.uploadHourBreakdown)
            ? data.uploadHourBreakdown.map((row) => ({
              ...row,
              hour: Number(row.hour),
              value: Number(row.value)
            }))
            : [],
          previousUploadHourBreakdown: Array.isArray(data.previousUploadHourBreakdown)
            ? data.previousUploadHourBreakdown.map((row) => ({
              ...row,
              hour: Number(row.hour),
              value: Number(row.value)
            }))
            : [],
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
            payingSubscribers: Number(row.payingSubscribers),
            recurringSubscribers: Number(row.recurringSubscribers),
            monthlyRecurringRevenue: Number(row.monthlyRecurringRevenue),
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
          customerSegmentation: data.customerSegmentation
            ? {
              vipCustomers: data.customerSegmentation.vipCustomers.map((row) => ({
                name: String(row.name || "Unknown").trim() || "Unknown",
                orders: Number(row.orders || 0),
                firstOrderAt: row.firstOrderAt || null,
                lastOrderAt: row.lastOrderAt || null
              })),
              loyalCustomers: data.customerSegmentation.loyalCustomers.map((row) => ({
                name: String(row.name || "Unknown").trim() || "Unknown",
                weeksChecked: Number(row.weeksChecked || 0),
                weeksWithTwoOrMoreOrders: Number(row.weeksWithTwoOrMoreOrders || 0),
                minimumOrdersPerWeek: Number(row.minimumOrdersPerWeek || 0),
                maximumOrdersPerWeek: Number(row.maximumOrdersPerWeek || 0),
                averageOrdersPerWeek: Number(row.averageOrdersPerWeek || 0)
              })),
              repeatCustomers: Array.isArray(data.customerSegmentation.repeatCustomers)
                ? data.customerSegmentation.repeatCustomers.map((row) => ({
                  name: String(row.name || "Unknown").trim() || "Unknown",
                  currentMonthOrders: Number(row.currentMonthOrders || 0),
                  previousMonthOrders: Number(row.previousMonthOrders || 0),
                  currentMonthStart: row.currentMonthStart || null,
                  previousMonthStart: row.previousMonthStart || null
                }))
                : fallback.customerSegmentation.repeatCustomers
            }
            : fallback.customerSegmentation,
          licenseCollectionBreakdown: Array.isArray(data.licenseCollectionBreakdown) ? data.licenseCollectionBreakdown : [],
          geographyCurrencyBreakdown: Array.isArray(data.geographyCurrencyBreakdown) ? data.geographyCurrencyBreakdown : [],
          geographyStateCurrencyBreakdown: Array.isArray(data.geographyStateCurrencyBreakdown) ? data.geographyStateCurrencyBreakdown : [],
          contributorUploadGeography: Array.isArray(data.contributorUploadGeography)
            ? data.contributorUploadGeography.map((row) => ({
              country: String(row.country || "Unknown").trim() || "Unknown",
              state: String(row.state || "—").trim() || "—",
              city: String(row.city || "—").trim() || "—",
              uploads: Number(row.uploads || 0),
              latitude: row.latitude == null ? null : Number(row.latitude),
              longitude: row.longitude == null ? null : Number(row.longitude)
            }))
            : [],
          subscriptionGeographyDetails: Array.isArray(data.subscriptionGeographyDetails)
            ? data.subscriptionGeographyDetails.map((row) => ({
              ...row,
              country: String(row.country || "Unknown").trim() || "Unknown",
              state: String(row.state || "—").trim() || "—",
              city: String(row.city || "—").trim() || "—",
              planName: String(row.planName || "Unknown").trim() || "Unknown",
              currency: String(row.currency || "INR").trim().toUpperCase(),
              subscriptions: Number(row.subscriptions || 0),
              orders: Number(row.orders ?? 0),
              revenue: Number(row.revenue || 0)
            }))
            : [],
          subscriptionGeographyOrders: Array.isArray(data.subscriptionGeographyOrders)
            ? data.subscriptionGeographyOrders.map((row) => ({
              ...row,
              orderId: String(row.orderId || ""),
              orderNumber: String(row.orderNumber || "Unknown order"),
              orderDate: row.orderDate || null,
              country: String(row.country || "Unknown").trim() || "Unknown",
              state: String(row.state || "—").trim() || "—",
              city: String(row.city || "—").trim() || "—",
              planName: String(row.planName || "Unknown").trim() || "Unknown",
              orderType: String(row.orderType || "subscription").trim().toLowerCase() || "subscription",
              currency: String(row.currency || "INR").trim().toUpperCase(),
              amount: Number(row.amount || 0),
              subscriptionStatus: String(row.subscriptionStatus || row.orderStatus || "Unknown").trim().toLowerCase() || "unknown",
              orderStatus: String(row.orderStatus || "Unknown").trim() || "Unknown",
              paymentStatus: String(row.paymentStatus || "Unknown").trim() || "Unknown"
            }))
            : [],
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
    let active = true;
    const controller = new AbortController();
    setPreviousYearAnnualRevenueLoading(true);
    setPreviousYearAnnualRevenueError("");
    const params = new URLSearchParams({ range: "previous_year" });
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);
    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      const value = response?.data?.subscriptionMetrics?.annualRecurringRevenue;
      setPreviousYearAnnualRevenue(value == null ? null : Number(value));
      setPreviousYearAnnualRevenueByCurrency(
        Object.fromEntries(
          (Array.isArray(response?.data?.subscriptionRunRateByCurrency)
            ? response.data.subscriptionRunRateByCurrency
            : []
          ).map((currency) => [
            String(currency.name || "").trim().toUpperCase(),
            Number(currency.annualRecurringRevenue || 0)
          ])
        )
      );
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setPreviousYearAnnualRevenue(null);
      setPreviousYearAnnualRevenueByCurrency({});
      setPreviousYearAnnualRevenueError("Unable to load last-year subscription revenue.");
    }).finally(() => {
      if (active) setPreviousYearAnnualRevenueLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters.region, filters.segment, filters.gateway]);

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
    setNewContributorsPage(1);
  }, [filters.endDate, filters.range, filters.startDate]);
  useEffect(() => {
    setTopUploadContributorsPage(1);
  }, [filters.endDate, filters.range, filters.startDate]);
  useEffect(() => {
    setPendingAssetsPage(1);
  }, [filters.endDate, filters.range, filters.startDate]);
  useEffect(() => {
    setApprovalRateContributorsPage(1);
  }, [filters.endDate, filters.range, filters.startDate]);

  useEffect(() => {
    if (!isNewContributorsModalOpen) return undefined;

    const requestId = newContributorsRequestRef.current + 1;
    newContributorsRequestRef.current = requestId;
    let active = true;
    const customRangeInvalid = filters.range === "custom" && (
      !isValidDateInputValue(filters.startDate) ||
      !isValidDateInputValue(filters.endDate) ||
      filters.startDate > filters.endDate
    );
    if (customRangeInvalid) {
      setNewContributors([]);
      setNewContributorsTotal(0);
      setNewContributorsTotalPages(1);
      setNewContributorsError("Choose a valid From and To date to view contributors.");
      setNewContributorsLoading(false);
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({
      range: filters.range,
      page: String(newContributorsPage)
    });
    if (filters.range === "custom") {
      params.set("from", filters.startDate);
      params.set("to", filters.endDate);
    }
    if (newContributorsSearch.trim()) params.set("search", newContributorsSearch.trim());

    const loadNewContributors = async () => {
      setNewContributorsLoading(true);
      setNewContributorsError("");
      setNewContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/new-contributors?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!active || requestId !== newContributorsRequestRef.current) return;
        const data = response?.data;
        if (
          !Array.isArray(data?.contributors) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages)) ||
          data.contributors.some((contributor) => (
            !contributor ||
            !Number.isFinite(Number(contributor.id)) ||
            typeof contributor.fullName !== "string" ||
            typeof contributor.username !== "string" ||
            typeof contributor.email !== "string" ||
            typeof contributor.status !== "string"
          ))
        ) {
          throw new Error("New contributor response was invalid.");
        }
        setNewContributors(data.contributors);
        setNewContributorsTotal(Number(data.total));
        setNewContributorsTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== newContributorsRequestRef.current) return;
        console.error("Failed to load new contributor details.", requestError);
        setNewContributors([]);
        setNewContributorsTotal(0);
        setNewContributorsTotalPages(1);
        setNewContributorsError("Unable to load new contributor details. Please try again.");
      } finally {
        if (active && requestId === newContributorsRequestRef.current) setNewContributorsLoading(false);
      }
    };

    loadNewContributors();
    return () => {
      active = false;
    };
  }, [
    filters.endDate,
    filters.range,
    filters.startDate,
    isNewContributorsModalOpen,
    newContributorsPage,
    newContributorsSearch
  ]);

  useEffect(() => {
    if (!isTopUploadContributorsModalOpen) return undefined;

    const requestId = topUploadContributorsRequestRef.current + 1;
    topUploadContributorsRequestRef.current = requestId;
    let active = true;
    const customRangeInvalid = filters.range === "custom" && (
      !isValidDateInputValue(filters.startDate) ||
      !isValidDateInputValue(filters.endDate) ||
      filters.startDate > filters.endDate
    );
    if (customRangeInvalid) {
      setTopUploadContributors([]);
      setTopUploadContributorsTotal(0);
      setTopUploadContributorsTotalPages(1);
      setTopUploadContributorsError("Choose a valid From and To date to view contributors.");
      setTopUploadContributorsLoading(false);
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({
      range: filters.range,
      page: String(topUploadContributorsPage)
    });
    if (filters.range === "custom") {
      params.set("from", filters.startDate);
      params.set("to", filters.endDate);
    }
    if (topUploadContributorsSearch.trim()) params.set("search", topUploadContributorsSearch.trim());

    const loadTopUploadContributors = async () => {
      setTopUploadContributorsLoading(true);
      setTopUploadContributorsError("");
      setTopUploadContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/top-upload-contributors?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response?.data;
        if (
          !Array.isArray(data?.contributors) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages)) ||
          data.contributors.some((contributor) => (
            !contributor ||
            !Number.isFinite(Number(contributor.id)) ||
            typeof contributor.fullName !== "string" ||
            typeof contributor.username !== "string" ||
            !Number.isFinite(Number(contributor.uploads))
          ))
        ) {
          throw new Error("Top upload contributor response was invalid.");
        }
        if (!active || requestId !== topUploadContributorsRequestRef.current) return;
        setTopUploadContributors(data.contributors);
        setTopUploadContributorsTotal(Number(data.total));
        setTopUploadContributorsTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== topUploadContributorsRequestRef.current) return;
        console.error("Failed to load top upload contributor details.", requestError);
        setTopUploadContributors([]);
        setTopUploadContributorsTotal(0);
        setTopUploadContributorsTotalPages(1);
        setTopUploadContributorsError("Unable to load top contributor details. Please try again.");
      } finally {
        if (active && requestId === topUploadContributorsRequestRef.current) setTopUploadContributorsLoading(false);
      }
    };

    loadTopUploadContributors();
    return () => {
      active = false;
    };
  }, [
    filters.endDate,
    filters.range,
    filters.startDate,
    isTopUploadContributorsModalOpen,
    topUploadContributorsPage,
    topUploadContributorsSearch
  ]);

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
    if (!isNewContributorsModalOpen) return undefined;

    newContributorsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeNewContributorsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeNewContributorsModal, isNewContributorsModalOpen]);

  useEffect(() => {
    if (!isTopUploadContributorsModalOpen) return undefined;

    topUploadContributorsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeTopUploadContributorsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeTopUploadContributorsModal, isTopUploadContributorsModalOpen]);

  useEffect(() => {
    if (!isContributorDownloadsModalOpen) return undefined;
    contributorDownloadsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeContributorDownloadsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeContributorDownloadsModal, isContributorDownloadsModalOpen]);

  useEffect(() => {
    if (!isBestPerformingContributorsModalOpen) return undefined;
    bestPerformingContributorsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeBestPerformingContributorsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeBestPerformingContributorsModal, isBestPerformingContributorsModalOpen]);

  useEffect(() => {
    if (!isLowestPerformingContributorsModalOpen) return undefined;
    lowestPerformingContributorsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeLowestPerformingContributorsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeLowestPerformingContributorsModal, isLowestPerformingContributorsModalOpen]);

  useEffect(() => {
    if (!isUploadHourModalOpen) return undefined;
    uploadHourCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeUploadHourModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeUploadHourModal, isUploadHourModalOpen]);

  useEffect(() => {
    if (!isInactiveContributorsModalOpen) return undefined;
    inactiveContributorsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeInactiveContributorsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeInactiveContributorsModal, isInactiveContributorsModalOpen]);

  useEffect(() => {
    if (!isInactiveContributorsModalOpen) return undefined;
    let active = true;
    const loadInactiveContributors = async () => {
      setInactiveContributorsLoading(true);
      setInactiveContributorsError("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/inactive-contributors`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!active) return;
        if (!Array.isArray(response?.data?.contributors)) {
          throw new Error("Inactive contributor response was invalid.");
        }
        setInactiveContributors(response.data.contributors);
      } catch (requestError) {
        if (!active) return;
        console.error("Failed to load inactive contributor details.", requestError);
        setInactiveContributors([]);
        setInactiveContributorsError("Unable to load inactive contributors. Please try again.");
      } finally {
        if (active) setInactiveContributorsLoading(false);
      }
    };
    loadInactiveContributors();
    return () => {
      active = false;
    };
  }, [isInactiveContributorsModalOpen]);

  useEffect(() => {
    if (!isAssetOrderDownloadsModalOpen) return undefined;
    assetOrderDownloadsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeAssetOrderDownloadsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeAssetOrderDownloadsModal, isAssetOrderDownloadsModalOpen]);

  useEffect(() => {
    if (!isPendingAssetsModalOpen) return undefined;

    const requestId = pendingAssetsRequestRef.current + 1;
    pendingAssetsRequestRef.current = requestId;
    let active = true;
    const params = new URLSearchParams({ range: filters.range, page: String(pendingAssetsPage) });
    if (filters.range === "custom") {
      params.set("from", filters.startDate);
      params.set("to", filters.endDate);
    }
    if (pendingAssetsSearch.trim()) params.set("search", pendingAssetsSearch.trim());

    const loadPendingAssets = async () => {
      setPendingAssetsLoading(true);
      setPendingAssetsError("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/pending-assets?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response?.data;
        if (
          !Array.isArray(data?.assets) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages)) ||
          data.assets.some((asset) => (
            !asset ||
            !Number.isFinite(Number(asset.id)) ||
            (asset.isFeatured !== undefined && typeof asset.isFeatured !== "boolean")
          ))
        ) {
          throw new Error("Pending asset response was invalid.");
        }
        if (!active || requestId !== pendingAssetsRequestRef.current) return;
        setPendingAssets(data.assets);
        setPendingAssetsTotal(Number(data.total));
        setPendingAssetsTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== pendingAssetsRequestRef.current) return;
        setPendingAssets([]);
        setPendingAssetsTotal(0);
        setPendingAssetsTotalPages(1);
        setPendingAssetsError("Unable to load pending asset details. Please try again.");
      } finally {
        if (active && requestId === pendingAssetsRequestRef.current) setPendingAssetsLoading(false);
      }
    };

    loadPendingAssets();
    return () => {
      active = false;
    };
  }, [
    filters.endDate,
    filters.range,
    filters.startDate,
    isPendingAssetsModalOpen,
    pendingAssetsPage,
    pendingAssetsSearch
  ]);

  const assetInventoryRequestRange = assetInventoryScope === "trending" ? "lifetime" : filters.range;
  useEffect(() => {
    if (!isAssetInventoryModalOpen) return undefined;

    const requestId = assetInventoryRequestRef.current + 1;
    assetInventoryRequestRef.current = requestId;
    let active = true;
    const params = new URLSearchParams({
      range: assetInventoryRequestRange,
      page: String(assetInventoryPage),
      sort: assetInventorySort.key,
      direction: assetInventorySort.direction
    });
    const requestScope = assetInventoryScope === "featuredManagement"
      ? "all"
      : assetInventoryScope === "trending" && assetInventoryTrendingFilter === "all"
        ? "live"
        : assetInventoryScope === "most-downloaded"
          ? "live"
          : assetInventoryScope === "most-liked"
            ? "most-liked"
          : assetInventoryScope === "least-liked"
            ? "least-liked"
        : assetInventoryScope === "most-favorited"
          ? "most-favorited"
        : assetInventoryScope === "most-shared"
          ? "most-shared"
        : assetInventoryScope;
    if (requestScope !== "all") params.set("scope", requestScope);
    if (assetInventoryScope === "featuredManagement" && assetInventoryFeatureFilter !== "all") {
      params.set("feature", assetInventoryFeatureFilter);
    }
    if (assetInventoryRequestRange === "custom") {
      params.set("from", filters.startDate);
      params.set("to", filters.endDate);
    }
    if (assetInventorySearch.trim()) params.set("search", assetInventorySearch.trim());

    let refreshInProgress = false;
    const loadAssetInventory = async ({ showLoading = false } = {}) => {
      if (refreshInProgress) return;
      refreshInProgress = true;
      if (showLoading) setAssetInventoryLoading(true);
      setAssetInventoryError("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/assets?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response?.data;
        if (
          !Array.isArray(data?.assets) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages)) ||
          data.assets.some((asset) => !asset || !Number.isFinite(Number(asset.id)))
        ) {
          throw new Error("Asset inventory response was invalid.");
        }
        if (!active || requestId !== assetInventoryRequestRef.current) return;
        setAssetInventory(data.assets);
        setAssetInventoryTotal(Number(data.total));
        setAssetInventoryTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== assetInventoryRequestRef.current) return;
        console.error("Failed to load asset inventory details.", requestError);
        setAssetInventory([]);
        setAssetInventoryTotal(0);
        setAssetInventoryTotalPages(1);
        setAssetInventoryError("Unable to load asset inventory. Please try again.");
      } finally {
        refreshInProgress = false;
        if (showLoading && active && requestId === assetInventoryRequestRef.current) {
          setAssetInventoryLoading(false);
        }
      }
    };

    loadAssetInventory({ showLoading: true });
    const refreshTimer = assetInventoryScope === "featuredManagement" ||
      assetInventoryScope === "trending" ||
      assetInventoryScope === "most-viewed" ||
      assetInventoryScope === "most-downloaded" ||
      assetInventoryScope === "most-liked" ||
      assetInventoryScope === "least-liked"
      ? window.setInterval(() => {
        void loadAssetInventory();
      }, 30000)
      : null;
    return () => {
      active = false;
      if (refreshTimer !== null) window.clearInterval(refreshTimer);
    };
  }, [
    assetInventoryPage,
    assetInventoryFeatureFilter,
    assetInventoryTrendingFilter,
    assetInventorySearch,
    assetInventoryReloadKey,
    assetInventoryScope,
    assetInventorySort.direction,
    assetInventorySort.key,
    filters.endDate,
    assetInventoryRequestRange,
    filters.startDate,
    isAssetInventoryModalOpen
  ]);

  useEffect(() => {
    if (!isAssetInventoryModalOpen || assetInventoryScope !== "trending") return undefined;
    let active = true;
    setTrendingSettingsLoading(true);
    setTrendingSettingsError("");
    setTrendingSettingsStatus("");

    const loadTrendingSettings = async () => {
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/assets/trending-settings`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const settings = response?.data?.settings;
        if (
          !settings ||
          !TRENDING_DOWNLOAD_WINDOWS.some(({ value }) => value === settings.downloadWindow) ||
          !Number.isInteger(Number(settings.minimumDownloads)) ||
          !Number.isInteger(Number(settings.expiryDays))
        ) {
          throw new Error("Trending settings response was invalid.");
        }
        if (!active) return;
        setTrendingSettingsDraft(settings.autoEnabled === false
          ? { downloadWindow: "", minimumDownloads: "", expiryDays: "" }
          : {
            downloadWindow: settings.downloadWindow,
            minimumDownloads: String(settings.minimumDownloads),
            expiryDays: String(settings.expiryDays)
          });
      } catch (error) {
        if (!active) return;
        console.error("Failed to load trending settings.", error);
        setTrendingSettingsError("Could not load automatic trending settings.");
      } finally {
        if (active) setTrendingSettingsLoading(false);
      }
    };

    void loadTrendingSettings();
    return () => {
      active = false;
    };
  }, [assetInventoryScope, isAssetInventoryModalOpen]);

  useEffect(() => {
    if (!isApprovalRateModalOpen && !isRejectionRateModalOpen) return undefined;

    const requestId = approvalRateContributorsRequestRef.current + 1;
    approvalRateContributorsRequestRef.current = requestId;
    let active = true;
    const customRangeInvalid = filters.range === "custom" && (
      !isValidDateInputValue(filters.startDate) ||
      !isValidDateInputValue(filters.endDate) ||
      filters.startDate > filters.endDate
    );
    if (customRangeInvalid) {
      setApprovalRateContributors([]);
      setApprovalRateContributorsTotal(0);
      setApprovalRateContributorTotals({ totalUploads: 0, approvedUploads: 0, rejectedUploads: 0 });
      setApprovalRateContributorsTotalPages(1);
      setApprovalRateContributorsError(`Choose a valid From and To date to view ${isRejectionRateModalOpen ? "rejection" : "approval"} details.`);
      setApprovalRateContributorsLoading(false);
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({
      range: filters.range,
      page: String(approvalRateContributorsPage)
    });
    if (filters.range === "custom") {
      params.set("from", filters.startDate);
      params.set("to", filters.endDate);
    }
    if (approvalRateContributorsSearch.trim()) {
      params.set("search", approvalRateContributorsSearch.trim());
    }

    const loadApprovalRateContributors = async () => {
      setApprovalRateContributorsLoading(true);
      setApprovalRateContributorsError("");
      setApprovalRateContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/top-upload-contributors?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response?.data;
        if (
          !Array.isArray(data?.contributors) ||
          !Number.isFinite(Number(data?.total)) ||
          !Number.isFinite(Number(data?.totalPages)) ||
          !Number.isFinite(Number(data?.totals?.totalUploads)) ||
          !Number.isFinite(Number(data?.totals?.approvedUploads)) ||
          !Number.isFinite(Number(data?.totals?.rejectedUploads)) ||
          data.contributors.some((contributor) => (
            !contributor ||
            !Number.isFinite(Number(contributor.id)) ||
            typeof contributor.fullName !== "string" ||
            typeof contributor.username !== "string" ||
            !Number.isFinite(Number(contributor.uploads)) ||
            !Number.isFinite(Number(contributor.approved)) ||
            !Number.isFinite(Number(contributor.rejected))
          ))
        ) {
          throw new Error(`${isRejectionRateModalOpen ? "Rejection" : "Approval"}-rate contributor response was invalid.`);
        }
        if (!active || requestId !== approvalRateContributorsRequestRef.current) return;
        setApprovalRateContributors(data.contributors);
        setApprovalRateContributorsTotal(Number(data.total));
        setApprovalRateContributorTotals({
          totalUploads: Number(data.totals.totalUploads),
          approvedUploads: Number(data.totals.approvedUploads),
          rejectedUploads: Number(data.totals.rejectedUploads)
        });
        setApprovalRateContributorsTotalPages(Math.max(1, Number(data.totalPages)));
      } catch (requestError) {
        if (!active || requestId !== approvalRateContributorsRequestRef.current) return;
        console.error(`Failed to load ${isRejectionRateModalOpen ? "rejection" : "approval"}-rate contributor details.`, requestError);
        setApprovalRateContributors([]);
        setApprovalRateContributorsTotal(0);
        setApprovalRateContributorTotals({ totalUploads: 0, approvedUploads: 0, rejectedUploads: 0 });
        setApprovalRateContributorsTotalPages(1);
        setApprovalRateContributorsError(`Unable to load ${isRejectionRateModalOpen ? "rejection" : "approval"}-rate details. Please try again.`);
      } finally {
        if (active && requestId === approvalRateContributorsRequestRef.current) {
          setApprovalRateContributorsLoading(false);
        }
      }
    };

    loadApprovalRateContributors();
    return () => {
      active = false;
    };
  }, [
    approvalRateContributorsPage,
    approvalRateContributorsSearch,
    filters.endDate,
    filters.range,
    filters.startDate,
    isApprovalRateModalOpen,
    isRejectionRateModalOpen
  ]);

  useEffect(() => {
    if (!isPendingAssetsModalOpen) return undefined;
    pendingAssetsCloseButtonRef.current?.focus();
    const resetScrollFrame = window.requestAnimationFrame(() => {
      if (pendingAssetsTableScrollRef.current) {
        pendingAssetsTableScrollRef.current.scrollLeft = 0;
      }
    });
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closePendingAssetsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(resetScrollFrame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closePendingAssetsModal, isPendingAssetsModalOpen]);

  useEffect(() => {
    if (!isAssetInventoryModalOpen) return undefined;
    assetInventoryCloseButtonRef.current?.focus();
    const resetScrollFrame = window.requestAnimationFrame(() => {
      if (assetInventoryTableScrollRef.current) {
        assetInventoryTableScrollRef.current.scrollLeft = 0;
      }
    });
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeAssetInventoryModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(resetScrollFrame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeAssetInventoryModal, isAssetInventoryModalOpen]);

  useEffect(() => {
    if (!isApprovalRateModalOpen && !isRejectionRateModalOpen) return undefined;

    approvalRateCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeContributorRateModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeContributorRateModal, isApprovalRateModalOpen, isRejectionRateModalOpen]);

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
          label: "↑ 100.00%",
          color: "#16a34a",
          ariaLabel: `Growth of 100.00% from 0 orders`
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
          label: "↑ 100.00%",
          color: "#16a34a",
          ariaLabel: "Growth of 100.00% from 0.00 items"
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
        label: "N/A",
        color: theme.muted,
        ariaLabel: `No previous-period value is available to compare ${metric}`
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
        label: "↑ 100.00%",
        color: "#16a34a",
        ariaLabel: `Growth of 100.00% from ${formatMetricValue(previousValue)}`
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
  const activeSubscribersComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.activeSubscriptions || 0),
    previous: previousActiveSubscribers,
    metric: "active subscribers",
    precision: 0
  });
  const completedSubscribersComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.completedSubscriptions || 0),
    previous: previousCompletedSubscribers,
    metric: "completed subscribers",
    precision: 0
  });
  const expiredSubscribersComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.expiredSubscriptions || 0),
    previous: previousExpiredSubscribers,
    metric: "expired subscribers",
    precision: 0
  });
  const renewalsComparisonIndicator = getRangeComparisonIndicator({
    current: renewals.length,
    previous: previousRenewals,
    metric: "renewals",
    precision: 0
  });
  const cancellationsComparisonIndicator = getRangeComparisonIndicator({
    current: cancellations.length,
    previous: previousCancellations,
    metric: "cancellations",
    precision: 0
  });
  const currentAnnualSubscriptionRevenue = Number(analytics.subscriptionMetrics?.annualRecurringRevenue || 0);
  const annualRecurringRevenueComparisonIndicator = (() => {
    if (previousYearAnnualRevenueLoading) {
      return {
        label: "…",
        color: theme.muted,
        ariaLabel: "Loading last-year subscription revenue comparison"
      };
    }
    if (previousYearAnnualRevenueError) {
      return {
        label: "Unavailable",
        color: theme.error,
        ariaLabel: previousYearAnnualRevenueError
      };
    }
    if (previousYearAnnualRevenue === null || previousYearAnnualRevenue === undefined) {
      return {
        label: "N/A",
        color: theme.muted,
        ariaLabel: "No last-year subscription revenue is available to compare"
      };
    }
    const previous = Number(previousYearAnnualRevenue);
    if (currentAnnualSubscriptionRevenue === previous) {
      return {
        label: "→ 0.00%",
        color: theme.muted,
        ariaLabel: `No change from last year (${previous.toFixed(2)} subscription revenue)`
      };
    }
    if (previous === 0) {
      return {
        label: "↑ 100.00%",
        color: "#16a34a",
        ariaLabel: "Growth of 100.00% from 0.00 subscription revenue"
      };
    }
    const percentage = ((currentAnnualSubscriptionRevenue - previous) / previous) * 100;
    const isGrowth = percentage > 0;
    return {
      label: `${isGrowth ? "↑" : "↓"} ${Math.abs(percentage).toFixed(2)}%`,
      color: isGrowth ? "#16a34a" : "#dc2626",
      ariaLabel: `${isGrowth ? "Growth" : "Decline"} of ${Math.abs(percentage).toFixed(2)}% from last year's ${previous.toFixed(2)} subscription revenue`
    };
  })();
  const currentSubscriptionChurnRate = (() => {
    const completed = Number(summary.completedSubscriptions || 0);
    const expired = Number(summary.expiredSubscriptions || 0);
    const cancelled = Number(summary.subscriptionCancellations || 0);
    const due = completed + expired + cancelled;
    return due > 0 ? ((expired + cancelled) / due) * 100 : 0;
  })();
  const previousSubscriptionChurnRate =
    previousCompletedSubscribers === null ||
    previousCompletedSubscribers === undefined ||
    previousExpiredSubscribers === null ||
    previousExpiredSubscribers === undefined ||
    previousCancellations === null ||
    previousCancellations === undefined
      ? null
      : (() => {
          const due = Number(previousCompletedSubscribers) +
            Number(previousExpiredSubscribers) +
            Number(previousCancellations);
          return due > 0
            ? ((Number(previousExpiredSubscribers) + Number(previousCancellations)) / due) * 100
            : 0;
        })();
  const subscriptionChurnComparisonIndicator = getRangeComparisonIndicator({
    current: currentSubscriptionChurnRate,
    previous: previousSubscriptionChurnRate,
    metric: "subscription churn"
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
  const newContributorGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.newContributors || 0),
    previous: salesComparison?.previousNewContributors,
    metric: "new contributors",
    precision: 0
  });
  const topUploadContributorGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(analytics.uploadContributorBreakdown?.[0]?.value || 0),
    previous: salesComparison?.previousTopUploadContributorUploads,
    metric: "top contributor uploads",
    hasCurrentValue: Boolean(analytics.uploadContributorBreakdown?.length),
    precision: 0
  });
  const topDownloadContributor = analytics.downloadContributorBreakdown?.[0] || null;
  const topDownloadContributorPrevious = (analytics.previousDownloadContributorBreakdown || [])
    .find((row) => row.name === topDownloadContributor?.name);
  const topDownloadContributorGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(topDownloadContributor?.value || 0),
    previous: topDownloadContributorPrevious ? Number(topDownloadContributorPrevious.value || 0) : null,
    metric: "top contributor downloads",
    hasCurrentValue: Boolean(topDownloadContributor),
    precision: 0
  });
  const topPerformingContributor = analytics.contributorBreakdown?.[0] || null;
  const topPerformingContributorCurrencyValues = (analytics.contributorPerformanceCurrencyBreakdown || [])
    .filter((row) => row.name === topPerformingContributor?.name)
    .reduce((totals, row) => {
      const code = String(row.currency || "").trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code)) {
        totals.set(code, (totals.get(code) || 0) + Number(row.revenue || 0));
      }
      return totals;
    }, new Map());
  const topPerformingContributorPrevious = (salesComparison?.previousContributorBreakdown || [])
    .find((row) => row.name === topPerformingContributor?.name);
  const topPerformingContributorGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(topPerformingContributor?.value || 0),
    previous: hasComparableSalesRange
      ? Number(topPerformingContributorPrevious?.value || 0)
      : null,
    metric: "top performing contributor revenue",
    hasCurrentValue: Boolean(topPerformingContributor),
    precision: 0
  });
  const lowestPerformingContributor = analytics.contributorPerformanceBreakdown?.[0] || null;
  const lowestPerformingContributorPrevious = (salesComparison?.previousContributorPerformanceBreakdown || [])
    .find((row) => row.name === lowestPerformingContributor?.name);
  const lowestPerformingContributorGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(lowestPerformingContributor?.orders || 0),
    previous: hasComparableSalesRange
      ? Number(lowestPerformingContributorPrevious?.orders || 0)
      : null,
    metric: "lowest performing contributor orders",
    hasCurrentValue: Boolean(lowestPerformingContributor),
    precision: 0
  });
  const bestUploadHour = analytics.uploadHourBreakdown?.[0] || null;
  const bestUploadHourPrevious = (analytics.previousUploadHourBreakdown || [])
    .find((row) => Number(row.hour) === Number(bestUploadHour?.hour));
  const bestUploadHourGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(bestUploadHour?.value || 0),
    previous: hasComparableSalesRange
      ? Number(bestUploadHourPrevious?.value || 0)
      : null,
    metric: "best contributor upload hour",
    hasCurrentValue: Boolean(bestUploadHour),
    precision: 0
  });
  const topOrderedAsset = (analytics.assetOrderDownloadBreakdown || [])
    .find((asset) => Number(asset.orders || 0) > 0) || null;
  const topOrderedAssetPrevious = (analytics.previousAssetOrderDownloadBreakdown || [])
    .find((asset) => String(asset.asset_id) === String(topOrderedAsset?.asset_id));
  const topOrderedAssetGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(topOrderedAsset?.orders || 0),
    previous: hasComparableSalesRange
      ? Number(topOrderedAssetPrevious?.orders || 0)
      : null,
    metric: "top ordered asset orders",
    hasCurrentValue: Boolean(topOrderedAsset),
    precision: 0
  });
  const pendingReviewsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.pendingAssets || 0),
    previous: salesComparison?.previousPendingAssets,
    metric: "pending reviews",
    precision: 0
  });
  const approvalRateTotalUploads = Number(summary.approvalRateTotalUploads || 0);
  const approvalRateApprovedUploads = Number(summary.approvalRateApprovedUploads || 0);
  const assetUploadsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: approvalRateTotalUploads,
    previous: salesComparison?.previousAssetsUploaded,
    metric: "asset uploads",
    precision: 0
  });
  const publishedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: approvalRateApprovedUploads,
    previous: salesComparison?.previousPublishedAssets,
    metric: "published assets",
    precision: 0
  });
  const featuredAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.featuredAssets || 0),
    previous: salesComparison?.previousFeaturedAssets,
    metric: "featured assets",
    precision: 0
  });
  const trendingAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.trendingAssets || 0),
    previous: salesComparison?.previousTrendingAssets,
    metric: "trending assets",
    precision: 0
  });
  const mostViewedAsset = analytics.assetViews?.[0] || null;
  const mostViewedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(mostViewedAsset?.value || 0),
    previous: hasComparableSalesRange ? mostViewedAsset?.previousValue : null,
    metric: "most viewed asset views",
    hasCurrentValue: Boolean(mostViewedAsset),
    precision: 0
  });
  const mostDownloadedAsset = analytics.downloadBreakdown?.[0] || null;
  const mostDownloadedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(mostDownloadedAsset?.value || 0),
    previous: hasComparableSalesRange ? mostDownloadedAsset?.previousValue : null,
    metric: "most downloaded asset downloads",
    hasCurrentValue: Boolean(mostDownloadedAsset),
    precision: 0
  });
  const mostLikedAsset = analytics.assetLikes?.[0] || null;
  const mostLikedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(mostLikedAsset?.value || 0),
    previous: hasComparableSalesRange ? mostLikedAsset?.previousValue : null,
    metric: "most liked asset likes",
    hasCurrentValue: Boolean(mostLikedAsset),
    precision: 0
  });
  const lowestLikedAsset = analytics.assetLikesLowest?.[0] || null;
  const lowestLikedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(lowestLikedAsset?.value || 0),
    previous: hasComparableSalesRange ? lowestLikedAsset?.previousValue : null,
    metric: "lowest liked asset likes",
    hasCurrentValue: Boolean(lowestLikedAsset),
    precision: 0
  });
  const mostFavoritedAsset = analytics.assetFavorites?.[0] || null;
  const mostFavoritedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(mostFavoritedAsset?.value || 0),
    previous: hasComparableSalesRange ? mostFavoritedAsset?.previousValue : null,
    metric: "most favorited asset favorites",
    hasCurrentValue: Boolean(mostFavoritedAsset),
    precision: 0
  });
  const mostSharedAsset = analytics.assetShares?.[0] || null;
  const mostSharedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(mostSharedAsset?.value || 0),
    previous: hasComparableSalesRange ? mostSharedAsset?.previousValue : null,
    metric: "most shared asset shares",
    hasCurrentValue: Boolean(mostSharedAsset),
    precision: 0
  });
  const pendingAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: Number(summary.pendingAssets || 0),
    previous: salesComparison?.previousPendingAssets,
    metric: "pending assets",
    precision: 0
  });
  const currentApprovalRate = approvalRateTotalUploads > 0
    ? (approvalRateApprovedUploads / approvalRateTotalUploads) * 100
    : 0;
  const approvalRateGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: currentApprovalRate,
    previous: salesComparison?.previousApprovalRate,
    metric: "asset approval rate",
    hasCurrentValue: approvalRateTotalUploads > 0
  });
  const rejectionRateTotalUploads = approvalRateTotalUploads;
  const rejectionRateRejectedUploads = Number(summary.rejectionRateRejectedUploads || 0);
  const rejectedAssetsGrowthComparisonIndicator = getRangeComparisonIndicator({
    current: rejectionRateRejectedUploads,
    previous: salesComparison?.previousRejectedAssets,
    metric: "rejected assets",
    precision: 0
  });
  const currentRejectionRate = rejectionRateTotalUploads > 0
    ? (rejectionRateRejectedUploads / rejectionRateTotalUploads) * 100
    : 0;
  const rejectionRateComparisonIndicator = getRangeComparisonIndicator({
    current: currentRejectionRate,
    previous: salesComparison?.previousRejectionRate,
    metric: "asset rejection rate",
    hasCurrentValue: rejectionRateTotalUploads > 0
  });
  const rejectionRateGrowthComparisonIndicator = {
    ...rejectionRateComparisonIndicator,
    color: rejectionRateComparisonIndicator.label.startsWith("↑")
      ? "#dc2626"
      : rejectionRateComparisonIndicator.label.startsWith("↓")
        ? "#16a34a"
        : rejectionRateComparisonIndicator.color
  };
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

  const closeCustomerChurnModal = () => {
    setIsCustomerChurnModalOpen(false);
    customerChurnCardRef.current?.focus();
  };

  const renderCustomerChurnModal = () => {
    if (!isCustomerChurnModalOpen) return null;

    const lostCustomers = Number(summary.lostCustomers);
    const startingCustomers = Number(summary.startingCustomers);
    const hasBackendValues = Number.isFinite(lostCustomers)
      && Number.isFinite(startingCustomers)
      && startingCustomers > 0;
    const fallbackLostCustomers = Number(summary.inactiveCustomers);
    const fallbackStartingCustomers = Number(summary.oldCustomers);
    const resolvedLostCustomers = hasBackendValues
      ? lostCustomers
      : (Number.isFinite(fallbackLostCustomers) ? fallbackLostCustomers : 0);
    const resolvedStartingCustomers = hasBackendValues
      ? startingCustomers
      : (Number.isFinite(fallbackStartingCustomers) ? fallbackStartingCustomers : 0);
    const churnRate = resolvedStartingCustomers > 0
      ? (resolvedLostCustomers / resolvedStartingCustomers) * 100
      : 0;

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeCustomerChurnModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.72)", backdropFilter: "blur(12px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-churn-modal-title"
          style={{ width: "min(680px, 100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "22px 24px", borderBottom: `1px solid ${theme.border}`, background: `linear-gradient(135deg, ${theme.surface}, ${theme.surfaceAlt})` }}>
            <div>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "7px", color: theme.accent, fontSize: "0.68rem", fontWeight: 850, letterSpacing: "0.16em", textTransform: "uppercase" }}>
                <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: theme.accent, boxShadow: `0 0 0 5px ${theme.accent}18` }} />
                Customer insights
              </span>
              <h2 id="customer-churn-modal-title" style={{ margin: "8px 0 5px", fontSize: "1.32rem", letterSpacing: "-0.02em" }}>Customer Churn details</h2>
              <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>Verified calculation for the selected analytics range.</p>
            </div>
            <button
              ref={customerChurnCloseButtonRef}
              type="button"
              aria-label="Close Customer Churn details"
              onClick={closeCustomerChurnModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "12px", width: "38px", height: "38px", background: theme.surface, color: theme.text, cursor: "pointer", fontSize: "1.2rem", boxShadow: "0 5px 18px rgba(15, 23, 42, 0.08)" }}
            >×</button>
          </div>
          <div style={{ padding: "22px 24px 24px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "14px", marginBottom: "16px" }}>
              <div style={{ position: "relative", overflow: "hidden", padding: "18px", borderRadius: "16px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt}, ${theme.surface})` }}>
                <div style={{ position: "absolute", right: "-18px", top: "-24px", width: "74px", height: "74px", borderRadius: "50%", background: "#ef4444", opacity: 0.08 }} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.76rem", marginBottom: "8px", fontWeight: 700 }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#ef4444" }} />
                  Lost Customers
                </div>
                <div style={{ fontSize: "2rem", lineHeight: 1, fontWeight: 850, letterSpacing: "-0.04em" }}>{formatNumber(resolvedLostCustomers)}</div>
              </div>
              <div style={{ position: "relative", overflow: "hidden", padding: "18px", borderRadius: "16px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt}, ${theme.surface})` }}>
                <div style={{ position: "absolute", right: "-18px", top: "-24px", width: "74px", height: "74px", borderRadius: "50%", background: theme.accent, opacity: 0.08 }} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.76rem", marginBottom: "8px", fontWeight: 700 }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: theme.accent }} />
                  Starting Customers
                </div>
                <div style={{ fontSize: "2rem", lineHeight: 1, fontWeight: 850, letterSpacing: "-0.04em" }}>{formatNumber(resolvedStartingCustomers)}</div>
              </div>
            </div>
            <div aria-label="Customer Churn formula" style={{ padding: "20px", borderRadius: "18px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt} 0%, ${theme.surface} 100%)` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "16px" }}>
                <div style={{ color: theme.muted, fontSize: "0.72rem", fontWeight: 850, textTransform: "uppercase", letterSpacing: "0.12em" }}>Calculation</div>
                <div style={{ color: theme.accent, fontSize: "0.78rem", fontWeight: 800, padding: "5px 9px", borderRadius: "999px", background: `${theme.accent}12`, border: `1px solid ${theme.accent}22` }}>Standard formula</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", padding: "16px 10px", borderRadius: "14px", border: `1px solid ${theme.border}`, background: theme.surface, flexWrap: "wrap" }}>
                <span style={{ color: "#ef4444", fontSize: "1.15rem", fontWeight: 850 }}>{formatNumber(resolvedLostCustomers)}</span>
                <span style={{ color: theme.muted }}>÷</span>
                <span style={{ color: theme.accent, fontSize: "1.15rem", fontWeight: 850 }}>{formatNumber(resolvedStartingCustomers)}</span>
                <span style={{ color: theme.muted }}>× 100</span>
                <span style={{ color: theme.muted }}>=</span>
                <span style={{ fontSize: "1.25rem", fontWeight: 900 }}>{churnRate.toFixed(2)}%</span>
              </div>
              <div style={{ marginTop: "14px", height: "8px", borderRadius: "999px", background: theme.border, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(churnRate, 100).toFixed(2)}%`, height: "100%", borderRadius: "999px", background: `linear-gradient(90deg, ${theme.accent}, #ef4444)`, transition: "width 300ms ease" }} />
              </div>
              <div style={{ textAlign: "center", color: theme.muted, fontSize: "0.82rem", marginTop: "8px" }}>
                Lost Customers / Starting Customers × 100
              </div>
              <div aria-hidden="true" style={{ textAlign: "center", marginTop: "12px", fontSize: "0.95rem", fontWeight: 750 }}>
                {formatNumber(resolvedLostCustomers)} / {formatNumber(resolvedStartingCustomers)} × 100 = {churnRate.toFixed(2)}%
              </div>
              <div style={{ marginTop: "16px", padding: "16px", borderRadius: "16px", border: `1px solid ${theme.accent}28`, background: `linear-gradient(135deg, ${theme.accent}12, ${theme.accent}05)`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                <div>
                  <div style={{ color: theme.muted, fontSize: "0.72rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.1em" }}>Final churn rate</div>
                  <div style={{ color: theme.muted, fontSize: "0.76rem", marginTop: "3px" }}>Customers lost from the starting cohort</div>
                </div>
                <strong style={{ color: theme.accent, fontSize: "2.25rem", lineHeight: 1, letterSpacing: "-0.05em" }}>{churnRate.toFixed(2)}%</strong>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const openActiveSubscribersModal = () => {
    setActiveSubscribersSearch("");
    setIsActiveSubscribersModalOpen(true);
  };

  const openCompletedSubscribersModal = () => {
    setCompletedSubscribersSearch("");
    setIsCompletedSubscribersModalOpen(true);
  };

  const openExpiredSubscribersModal = () => {
    setExpiredSubscribersSearch("");
    setIsExpiredSubscribersModalOpen(true);
  };

  const openRenewalsModal = () => {
    setRenewalsSearch("");
    setRenewalsPage(1);
    setRenewalsSummaryScope("renewed");
    setIsRenewalsModalOpen(true);
  };

  const closeRenewalsModal = () => {
    setIsRenewalsModalOpen(false);
    renewalsCardRef.current?.focus();
  };

  const openCancellationsModal = () => {
    setCancellationsSearch("");
    setCancellationsPage(1);
    setIsCancellationsModalOpen(true);
  };

  const closeCancellationsModal = () => {
    setIsCancellationsModalOpen(false);
    cancellationsCardRef.current?.focus();
  };

  const closeExpiredSubscribersModal = () => {
    setIsExpiredSubscribersModalOpen(false);
    expiredSubscribersCardRef.current?.focus();
  };

  const closeCompletedSubscribersModal = () => {
    setIsCompletedSubscribersModalOpen(false);
    completedSubscribersCardRef.current?.focus();
  };

  const closeActiveSubscribersModal = () => {
    setIsActiveSubscribersModalOpen(false);
    activeSubscribersCardRef.current?.focus();
  };

  const openMonthlyRecurringRevenueModal = () => {
    setMonthlyRecurringRevenueSearch("");
    setIsMonthlyRecurringRevenueModalOpen(true);
  };

  const closeMonthlyRecurringRevenueModal = () => {
    setIsMonthlyRecurringRevenueModalOpen(false);
    monthlyRecurringRevenueCardRef.current?.focus();
  };

  const openPlanComparisonModal = () => {
    setPlanComparisonSearch("");
    setPlanComparisonError("");
    setPreviousPlanComparisonRows([]);
    setPlanComparisonLoading(Boolean(getPreviousComparisonDateRange(analytics.selectedDateRange, filters.range)));
    setIsPlanComparisonModalOpen(true);
  };

  const closePlanComparisonModal = () => {
    setIsPlanComparisonModalOpen(false);
    planComparisonCardRef.current?.focus();
  };

  useEffect(() => {
    if (!isPlanComparisonModalOpen) return undefined;
    let active = true;
    const controller = new AbortController();
    const previousDateRange = getPreviousComparisonDateRange(analytics.selectedDateRange, filters.range);
    setPlanComparisonError("");
    setPreviousPlanComparisonRows([]);
    if (!previousDateRange) {
      setPlanComparisonLoading(false);
      return () => {
        active = false;
        controller.abort();
      };
    }

    setPlanComparisonLoading(true);
    const params = new URLSearchParams({
      range: "custom",
      from: previousDateRange.startDate,
      to: previousDateRange.endDate
    });
    if (filters.region && filters.region !== "All") params.append("region", filters.region);
    if (filters.segment && filters.segment !== "All") params.append("segment", filters.segment);
    if (filters.gateway && filters.gateway !== "All") params.append("gateway", filters.gateway);
    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    axios.get(`${API_BASE_URL}/admin/analytics/dashboard?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      const rows = response?.data?.subscriptionPlanBreakdown;
      if (!Array.isArray(rows) || !rows.every((row) =>
        row && typeof row.name === "string" && typeof row.currency === "string" &&
        Number.isFinite(Number(row.revenue)) &&
        row.payingSubscribers != null &&
        Number.isFinite(Number(row.payingSubscribers)) &&
        row.recurringSubscribers != null &&
        Number.isFinite(Number(row.recurringSubscribers)) &&
        row.monthlyRecurringRevenue != null &&
        Number.isFinite(Number(row.monthlyRecurringRevenue))
      )) {
        throw new Error("Previous-period plan revenue response is invalid.");
      }
      setPreviousPlanComparisonRows(rows.map((row) => ({
        ...row,
        name: row.name.trim() || "Unknown",
        currency: row.currency.trim().toUpperCase(),
        revenue: Number(row.revenue),
        payingSubscribers: Number(row.payingSubscribers),
        recurringSubscribers: Number(row.recurringSubscribers),
        monthlyRecurringRevenue: Number(row.monthlyRecurringRevenue),
        orders: Number(row.orders || 0)
      })));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      console.error("Failed to load previous-period plan comparison.", error);
      setPlanComparisonError("Unable to load previous-period plan comparison.");
    }).finally(() => {
      if (active) setPlanComparisonLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isPlanComparisonModalOpen, analytics.selectedDateRange, filters.range, filters.region, filters.segment, filters.gateway]);

  useEffect(() => {
    if (!isPlanComparisonModalOpen) return undefined;
    planComparisonCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closePlanComparisonModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPlanComparisonModalOpen]);

  useEffect(() => {
    if (!isMonthlyRecurringRevenueModalOpen) return undefined;
    let active = true;
    const controller = new AbortController();
    setMonthlyRecurringRevenueLoading(true);
    setMonthlyRecurringRevenueError("");
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/monthly-recurring-revenue?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setMonthlyRecurringRevenueRows(Array.isArray(response?.data?.subscriptions)
        ? response.data.subscriptions
        : []);
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setMonthlyRecurringRevenueRows([]);
      setMonthlyRecurringRevenueError(error?.response?.data?.error || "Failed to load monthly recurring revenue.");
    }).finally(() => {
      if (active) setMonthlyRecurringRevenueLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isMonthlyRecurringRevenueModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    if (!isMonthlyRecurringRevenueModalOpen) return undefined;
    monthlyRecurringRevenueCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeMonthlyRecurringRevenueModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMonthlyRecurringRevenueModalOpen]);

  useEffect(() => {
    if (!isActiveSubscribersModalOpen) return;
    let active = true;
    const controller = new AbortController();
    setActiveSubscribersLoading(true);
    setActiveSubscribersError("");

    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/active-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setActiveSubscribers(Array.isArray(response?.data?.subscribers) ? response.data.subscribers : []);
      setPreviousActiveSubscribers(response?.data?.previousTotal === null || response?.data?.previousTotal === undefined
        ? null
        : Number(response.data.previousTotal));
    }).catch((error) => {
      if (!active || axios.isCancel?.(error) || error?.code === "ERR_CANCELED") return;
      setActiveSubscribers([]);
      setActiveSubscribersError(error?.response?.data?.error || "Failed to load active subscribers.");
    }).finally(() => {
      if (active) setActiveSubscribersLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [isActiveSubscribersModalOpen, filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const params = new URLSearchParams({ range: filters.range || "30d" });
    if (filters.range === "custom") {
      if (filters.startDate) params.set("from", filters.startDate);
      if (filters.endDate) params.set("to", filters.endDate);
    }
    const token = localStorage.getItem("token");
    axios.get(`${API_BASE_URL}/admin/analytics/active-subscriptions?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal
    }).then((response) => {
      if (!active) return;
      setPreviousActiveSubscribers(response?.data?.previousTotal === null || response?.data?.previousTotal === undefined
        ? null
        : Number(response.data.previousTotal));
    }).catch(() => {
      if (active) setPreviousActiveSubscribers(null);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters.range, filters.startDate, filters.endDate]);

  useEffect(() => {
    if (!isActiveSubscribersModalOpen) return undefined;
    activeSubscribersCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeActiveSubscribersModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActiveSubscribersModalOpen]);

  useEffect(() => {
    if (!isCompletedSubscribersModalOpen) return undefined;
    completedSubscribersCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCompletedSubscribersModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCompletedSubscribersModalOpen]);

  useEffect(() => {
    if (!isExpiredSubscribersModalOpen) return undefined;
    expiredSubscribersCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeExpiredSubscribersModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isExpiredSubscribersModalOpen]);

  useEffect(() => {
    if (!isRenewalsModalOpen) return undefined;
    if (renewalsDialogRef.current) renewalsDialogRef.current.scrollTop = 0;
    renewalsCloseButtonRef.current?.focus({ preventScroll: true });
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeRenewalsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRenewalsModalOpen]);

  useEffect(() => {
    if (!isCancellationsModalOpen) return undefined;
    if (cancellationsTableWrapRef.current) cancellationsTableWrapRef.current.scrollLeft = 0;
    cancellationsCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCancellationsModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCancellationsModalOpen]);

  useEffect(() => {
    if (!isCancellationsModalOpen || cancellationsLoading) return undefined;
    const frame = window.requestAnimationFrame(() => {
      if (cancellationsTableWrapRef.current) cancellationsTableWrapRef.current.scrollLeft = 0;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isCancellationsModalOpen, cancellationsLoading]);

  const renderMonthlyRecurringRevenueModal = () => {
    if (!isMonthlyRecurringRevenueModalOpen) return null;
    const columns = [
      { key: "srNo", label: "Sr No." }, { key: "subscriberName", label: "Subscriber" }, { key: "email", label: "Email" },
      { key: "planName", label: "Plan" }, { key: "planDuration", label: "Duration" }, { key: "purchaseDate", label: "Purchase date" },
      { key: "paymentMethod", label: "Payment method" }, { key: "startDate", label: "Start date" }, { key: "endDate", label: "End date" },
      { key: "usedDownloads", label: "Used downloads" }, { key: "downloadLimit", label: "Download limit" }, { key: "amount", label: "Amount" },
      { key: "monthlyRecurringRevenue", label: "Monthly recurring revenue" }, { key: "status", label: "Status" }
    ];
    const getSortValue = (row, key) => {
      if (key === "srNo") return 0;
      if (["purchaseDate", "startDate", "endDate"].includes(key)) return Date.parse(row[key] || "") || 0;
      if (["usedDownloads", "downloadLimit", "amount", "monthlyRecurringRevenue"].includes(key)) return Number(row[key] || 0);
      return String(row[key] || "").toLocaleLowerCase();
    };
    const searchTerm = monthlyRecurringRevenueSearch.trim().toLocaleLowerCase();
    const filteredRows = searchTerm ? monthlyRecurringRevenueRows.filter((row) => [
      row.subscriberName, row.email, row.planName, row.planDuration, row.paymentMethod,
      row.purchaseDate ? formatSubscriberDate(row.purchaseDate) : "", row.startDate ? formatSubscriberDate(row.startDate) : "",
      row.endDate ? formatSubscriberDate(row.endDate) : "", row.usedDownloads, row.downloadLimit, row.amount,
      row.currency, row.monthlyRecurringRevenue, row.status
    ].some((value) => String(value ?? "").toLocaleLowerCase().includes(searchTerm))) : monthlyRecurringRevenueRows;
    const sortedRows = [...filteredRows].sort((first, second) => {
      const firstValue = getSortValue(first, monthlyRecurringRevenueSort.key);
      const secondValue = getSortValue(second, monthlyRecurringRevenueSort.key);
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return monthlyRecurringRevenueSort.direction === "ascending" ? comparison : -comparison;
    });
    const toggleSort = (key) => setMonthlyRecurringRevenueSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
    const exportCsv = () => {
      if (!sortedRows.length) return;
      const rows = [
        ["Sr No.", "Subscriber", "Email", "Plan", "Duration", "Purchase date", "Payment method", "Start date", "End date", "Used downloads", "Download limit", "Amount", "Currency", "Monthly recurring revenue", "Status"],
        ...sortedRows.map((row, index) => [
          index + 1, row.subscriberName || "Unknown", row.email || "Unknown",
          normalizeSubscriberText(row.planName, "plan"), normalizeSubscriberText(row.planDuration, "duration"),
          row.purchaseDate ? formatSubscriberDate(row.purchaseDate) : "Unknown",
          normalizeSubscriberText(row.paymentMethod, "payment"), row.startDate ? formatSubscriberDate(row.startDate) : "—",
          row.endDate ? formatSubscriberDate(row.endDate) : "—", row.usedDownloads ?? 0,
          row.downloadLimit == null ? "Unlimited" : row.downloadLimit, row.amount ?? 0,
          row.currency || "INR", row.monthlyRecurringRevenue ?? 0, normalizeSubscriberText(row.status, "plan")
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
      link.download = `monthly-recurring-revenue-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };
    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event) => {
        if (event.target === event.currentTarget) closeMonthlyRecurringRevenueModal();
      }} style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15,23,42,.72)", backdropFilter: "blur(12px)" }}>
        <section role="dialog" aria-modal="true" aria-labelledby="monthly-recurring-revenue-modal-title" style={{ width: "min(1180px,100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15,23,42,.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading">
              <span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot" />Subscription insights</span>
              <h2 id="monthly-recurring-revenue-modal-title">Monthly Recurring Revenue details</h2>
              <p>Range: {filters.range === "custom" ? `${filters.startDate || "—"} to ${filters.endDate || "—"}` : (filters.range || "30d")} · {formatNumber(sortedRows.length)} subscription(s)</p>
            </div>
            <label className="gfx-analytics__subscriber-search">
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" /><path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              <input type="search" aria-label="Search Monthly Recurring Revenue" placeholder="Search subscriptions" value={monthlyRecurringRevenueSearch} onChange={(event) => setMonthlyRecurringRevenueSearch(event.target.value)} />
            </label>
            <div className="gfx-analytics__active-subscribers-header-actions">
              <button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Monthly Recurring Revenue table as CSV" title="Export CSV" onClick={exportCsv} disabled={monthlyRecurringRevenueLoading || Boolean(monthlyRecurringRevenueError) || !sortedRows.length}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button className="gfx-analytics__active-subscribers-close" ref={monthlyRecurringRevenueCloseButtonRef} type="button" aria-label="Close Monthly Recurring Revenue details" onClick={closeMonthlyRecurringRevenueModal}>×</button>
            </div>
          </header>
          <div style={{ padding: "18px 24px 24px" }}>
            {monthlyRecurringRevenueLoading ? <div style={{ padding: "28px", textAlign: "center", color: theme.muted }}>Loading monthly recurring revenue...</div> :
              monthlyRecurringRevenueError ? <div style={{ padding: "28px", textAlign: "center", color: "#dc2626" }}>{monthlyRecurringRevenueError}</div> :
              <div className="gfx-analytics__active-subscribers-table-wrap">
                <table className="gfx-analytics__active-subscribers-table" aria-label="Monthly Recurring Revenue details">
                  <thead><tr>{columns.map((column) => {
                    const isSorted = monthlyRecurringRevenueSort.key === column.key;
                    const nextDirection = isSorted && monthlyRecurringRevenueSort.direction === "ascending" ? "descending" : "ascending";
                    return <th key={column.key} scope="col" aria-sort={isSorted ? monthlyRecurringRevenueSort.direction : "none"}>{column.key === "srNo" ? <span>Sr No.</span> : <button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${nextDirection}`} onClick={() => toggleSort(column.key)}><span>{column.label}</span><span aria-hidden="true">{isSorted ? (monthlyRecurringRevenueSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span></button>}</th>;
                  })}</tr></thead>
                  <tbody>{sortedRows.map((row, index) => <tr key={row.id}>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "center", fontWeight: 700 }}>{index + 1}</td>
                    <th scope="row" style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.subscriberName || "Unknown"}</th>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{row.email || "Unknown"}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 700 }}>{normalizeSubscriberText(row.planName, "plan")}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(row.planDuration, "duration")}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.purchaseDate ? formatSubscriberDate(row.purchaseDate) : "Unknown"}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(row.paymentMethod, "payment")}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.startDate ? formatSubscriberDate(row.startDate) : "—"}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.endDate ? formatSubscriberDate(row.endDate) : "—"}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.usedDownloads || 0)}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{row.downloadLimit == null ? "Unlimited" : formatNumber(row.downloadLimit)}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatCurrencyByCode(row.amount || 0, row.currency || "INR")}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(row.monthlyRecurringRevenue || 0, row.currency || "INR")}</td>
                    <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{normalizeSubscriberText(row.status, "plan")}</td>
                  </tr>)}
                  {!sortedRows.length ? <tr><td colSpan={14} style={{ padding: "28px 12px", color: theme.muted, textAlign: "center" }}>No monthly recurring revenue subscriptions found in the selected date range.</td></tr> : null}</tbody>
                </table>
              </div>}
          </div>
        </section>
      </div>
    );
  };

  const renderPlanComparisonModal = () => {
    if (!isPlanComparisonModalOpen) return null;
    const aggregateByPlanAndCurrency = (rows) => {
      const aggregated = new Map();
      (rows || []).forEach((row) => {
        const name = String(row.name || "Unknown").trim() || "Unknown";
        const currency = String(row.currency || "INR").trim().toUpperCase();
        const key = `${name.toLocaleLowerCase()}::${currency}`;
        const existing = aggregated.get(key) || {
          name,
          currency,
          payingSubscribers: 0,
          recurringSubscribers: 0,
          collectedRevenue: 0,
          monthlyRecurringRevenue: 0
        };
        existing.payingSubscribers += Number(row.payingSubscribers || 0);
        existing.recurringSubscribers += Number(row.recurringSubscribers || 0);
        existing.collectedRevenue += Number(row.revenue || 0);
        existing.monthlyRecurringRevenue += Number(row.monthlyRecurringRevenue || 0);
        aggregated.set(key, existing);
      });
      return aggregated;
    };
    const currentRows = aggregateByPlanAndCurrency(analytics.subscriptionPlanBreakdown);
    const previousRows = aggregateByPlanAndCurrency(previousPlanComparisonRows);
    const mergedRows = new Map(currentRows);
    const previousRange = getPreviousComparisonDateRange(analytics.selectedDateRange, filters.range);
    const hasPreviousComparison = Boolean(previousRange && !planComparisonLoading && !planComparisonError);
    previousRows.forEach((previous, key) => {
      const current = mergedRows.get(key) || {
        name: previous.name,
        currency: previous.currency,
        payingSubscribers: 0,
        recurringSubscribers: 0,
        collectedRevenue: 0,
        monthlyRecurringRevenue: 0
      };
      mergedRows.set(key, {
        ...current,
        previousPayingSubscribers: previous.payingSubscribers,
        previousCollectedRevenue: previous.collectedRevenue,
        previousRecurringSubscribers: previous.recurringSubscribers,
        previousMonthlyRecurringRevenue: previous.monthlyRecurringRevenue
      });
    });
    const getComparison = (currentValue, previousValue) => {
      if (!hasPreviousComparison) return { previousValue: null, changeLabel: "—", changeColor: theme.muted, changeRate: null };
      const previous = previousValue ?? 0;
      const change = currentValue - previous;
      return {
        previousValue: previous,
        changeLabel: previous === 0 && currentValue > 0
          ? "New"
          : `${change > 0 ? "↑ " : change < 0 ? "↓ " : ""}${(previous === 0 ? 0 : Math.abs((change / previous) * 100)).toFixed(2)}%`,
        changeColor: change < 0 ? "#dc2626" : "#16a34a",
        changeRate: previous === 0 ? (currentValue > 0 ? Infinity : 0) : change / previous
      };
    };
    const rows = [...mergedRows.values()].map((row) => {
      const collectedComparison = getComparison(row.collectedRevenue, row.previousCollectedRevenue);
      const recurringComparison = getComparison(row.monthlyRecurringRevenue, row.previousMonthlyRecurringRevenue);
      return {
        ...row,
        averageCollectedRevenue: row.payingSubscribers > 0 ? row.collectedRevenue / row.payingSubscribers : null,
        averageMonthlyRecurringRevenue: row.recurringSubscribers > 0 ? row.monthlyRecurringRevenue / row.recurringSubscribers : null,
        collectedPreviousValue: collectedComparison.previousValue,
        collectedChangeLabel: collectedComparison.changeLabel,
        collectedChangeColor: collectedComparison.changeColor,
        collectedChangeRate: collectedComparison.changeRate,
        recurringPreviousValue: recurringComparison.previousValue,
        recurringChangeLabel: recurringComparison.changeLabel,
        recurringChangeColor: recurringComparison.changeColor,
        recurringChangeRate: recurringComparison.changeRate
      };
    });
    const searchTerm = planComparisonSearch.trim().toLocaleLowerCase();
    const filteredRows = searchTerm
      ? rows.filter((row) => [
        row.name, row.currency, row.payingSubscribers, row.recurringSubscribers,
        row.collectedRevenue, row.monthlyRecurringRevenue, row.averageCollectedRevenue,
        row.averageMonthlyRecurringRevenue, row.previousCollectedRevenue,
        row.previousMonthlyRecurringRevenue, row.collectedChangeLabel, row.recurringChangeLabel
      ].some((value) => String(value ?? "").toLocaleLowerCase().includes(searchTerm)))
      : rows;
    const sortRows = (inputRows, sort) => [...inputRows].sort((first, second) => {
      const firstValue = first[sort.key];
      const secondValue = second[sort.key];
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(String(secondValue ?? ""), undefined, { numeric: true, sensitivity: "base" })
        : firstValue === secondValue ? 0 : (firstValue ?? 0) > (secondValue ?? 0) ? 1 : -1;
      return sort.direction === "ascending" ? comparison : -comparison;
    });
    const collectedColumns = [
      { key: "name", label: "Plan", render: (row) => row.name, numeric: false },
      { key: "currency", label: "Currency", render: (row) => row.currency, numeric: false },
      { key: "payingSubscribers", label: "Paying subscribers", render: (row) => formatNumber(row.payingSubscribers) },
      { key: "collectedRevenue", label: "Collected revenue", render: (row) => formatCurrencyByCode(row.collectedRevenue, row.currency), strong: true },
      { key: "averageCollectedRevenue", label: "Avg. collected / payer", render: (row) => row.averageCollectedRevenue == null ? "—" : formatCurrencyByCode(row.averageCollectedRevenue, row.currency) },
      { key: "collectedPreviousValue", label: "Previous collected", render: (row) => row.collectedPreviousValue == null ? "—" : formatCurrencyByCode(row.collectedPreviousValue, row.currency) },
      { key: "collectedChangeRate", label: "Growth / degrowth", render: (row) => row.collectedChangeLabel, color: (row) => row.collectedChangeColor }
    ];
    const recurringColumns = [
      { key: "name", label: "Plan", render: (row) => row.name, numeric: false },
      { key: "currency", label: "Currency", render: (row) => row.currency, numeric: false },
      { key: "recurringSubscribers", label: "Recurring subscribers", render: (row) => formatNumber(row.recurringSubscribers) },
      { key: "monthlyRecurringRevenue", label: "Monthly recurring revenue", render: (row) => formatCurrencyByCode(row.monthlyRecurringRevenue, row.currency), strong: true },
      { key: "averageMonthlyRecurringRevenue", label: "Avg. MRR / subscriber", render: (row) => row.averageMonthlyRecurringRevenue == null ? "—" : formatCurrencyByCode(row.averageMonthlyRecurringRevenue, row.currency) },
      { key: "recurringPreviousValue", label: "Previous-period MRR", render: (row) => row.recurringPreviousValue == null ? "—" : formatCurrencyByCode(row.recurringPreviousValue, row.currency) },
      { key: "recurringChangeRate", label: "Growth / degrowth", render: (row) => row.recurringChangeLabel, color: (row) => row.recurringChangeColor }
    ];
    const collectedRows = sortRows(filteredRows, planComparisonCollectedSort);
    const recurringRows = sortRows(filteredRows, planComparisonRecurringSort);
    const toggleSort = (setSort) => (key) => setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
    const renderPlanComparisonTable = (tableLabel, columns, tableRows, sort, onSort) => (
      <div className="gfx-analytics__active-subscribers-table-wrap">
        <table className="gfx-analytics__active-subscribers-table gfx-analytics__plan-comparison-table" aria-label={tableLabel}>
          <thead><tr>{columns.map((column) => {
            const isSorted = sort.key === column.key;
            const nextDirection = isSorted && sort.direction === "ascending" ? "descending" : "ascending";
            return <th key={column.key} scope="col" aria-sort={isSorted ? sort.direction : "none"}>
              <button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${nextDirection}`} onClick={() => onSort(column.key)}>
                <span>{column.label}</span><span aria-hidden="true">{isSorted ? (sort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
              </button>
            </th>;
          })}</tr></thead>
          <tbody>{tableRows.map((row) => <tr key={`${row.name.toLocaleLowerCase()}-${row.currency}`}>
            {columns.map((column, index) => {
              const cellStyle = {
                padding: "12px",
                borderBottom: `1px solid ${theme.border}`,
                borderRight: index < columns.length - 1 ? `1px solid ${theme.border}` : undefined,
                textAlign: column.numeric === false ? "left" : "right",
                color: column.color ? column.color(row) : undefined,
                fontWeight: column.strong || index === 0 ? 750 : undefined
              };
              return index === 0
                ? <th key={column.key} scope="row" style={cellStyle}>{column.render(row)}</th>
                : <td key={column.key} style={cellStyle}>{column.render(row)}</td>;
            })}
          </tr>)}
          {!tableRows.length ? <tr><td colSpan={columns.length} style={{ padding: "28px 12px", color: theme.muted, textAlign: "center" }}>No subscription plan data found in the selected date range.</td></tr> : null}</tbody>
        </table>
      </div>
    );
    const exportCsv = () => {
      if (!collectedRows.length) return;
      const csvRows = [
        ["Plan", "Currency", "Paying subscribers", "Collected revenue", "Avg. collected / payer", "Previous collected revenue", "Collected growth / degrowth", "Recurring subscribers", "Monthly recurring revenue", "Avg. MRR / subscriber", "Previous-period MRR", "MRR growth / degrowth"],
        ...collectedRows.map((row) => [
          row.name, row.currency, row.payingSubscribers, row.collectedRevenue,
          row.averageCollectedRevenue ?? "", row.collectedPreviousValue ?? "",
          row.collectedChangeLabel, row.recurringSubscribers, row.monthlyRecurringRevenue,
          row.averageMonthlyRecurringRevenue ?? "", row.recurringPreviousValue ?? "",
          row.recurringChangeLabel
        ])
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `subscription-plan-comparison-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };
    const currentRangeLabel = formatAnalyticsDateRange(analytics.selectedDateRange) || filters.range || "Selected range";
    const previousRangeLabel = previousRange ? formatAnalyticsDateRange(previousRange) : "Unavailable";
    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event) => {
        if (event.target === event.currentTarget) closePlanComparisonModal();
      }} style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15,23,42,.72)", backdropFilter: "blur(12px)" }}>
        <section role="dialog" aria-modal="true" aria-labelledby="plan-comparison-modal-title" style={{ width: "min(1180px,100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15,23,42,.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading">
              <span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot" />Subscription insights</span>
              <h2 id="plan-comparison-modal-title">Plan Comparison</h2>
              <p>Current: {currentRangeLabel} · Previous: {previousRangeLabel} · {formatNumber(filteredRows.length)} plan/currency row(s)</p>
            </div>
            <label className="gfx-analytics__subscriber-search">
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" /><path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              <input type="search" aria-label="Search Plan Comparison" placeholder="Search plans" value={planComparisonSearch} onChange={(event) => setPlanComparisonSearch(event.target.value)} />
            </label>
            <div className="gfx-analytics__active-subscribers-header-actions">
              <button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Plan Comparison table as CSV" title="Export CSV" onClick={exportCsv} disabled={planComparisonLoading || !collectedRows.length}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button className="gfx-analytics__active-subscribers-close" ref={planComparisonCloseButtonRef} type="button" aria-label="Close Plan Comparison" onClick={closePlanComparisonModal}>×</button>
            </div>
          </header>
          <div style={{ padding: "18px 24px 24px" }}>
            {planComparisonLoading ? <div role="status" style={{ padding: "0 0 14px", color: theme.muted }}>Loading previous-period plan comparison...</div> : null}
            {planComparisonError ? <div role="alert" style={{ padding: "0 0 14px", color: "#dc2626" }}>{planComparisonError} Current-period plan details remain available.</div> : null}
            <section aria-label="Collected subscription revenue">
              <h3 style={{ margin: "8px 0 10px", fontSize: "16px" }}>Collected payments</h3>
              {renderPlanComparisonTable("Collected subscription revenue by plan", collectedColumns, collectedRows, planComparisonCollectedSort, toggleSort(setPlanComparisonCollectedSort))}
            </section>
            <section aria-label="Recurring subscription revenue" style={{ marginTop: "24px" }}>
              <h3 style={{ margin: "8px 0 10px", fontSize: "16px" }}>Recurring MRR</h3>
              {renderPlanComparisonTable("Recurring MRR by plan", recurringColumns, recurringRows, planComparisonRecurringSort, toggleSort(setPlanComparisonRecurringSort))}
            </section>
          </div>
        </section>
      </div>
    );
  };

  const renderActiveSubscribersModal = () => {
    if (!isActiveSubscribersModalOpen) return null;

    const columns = [
      { key: "srNo", label: "Sr No." },
      { key: "subscriberName", label: "Subscriber" },
      { key: "email", label: "Email" },
      { key: "planName", label: "Plan" },
      { key: "planDuration", label: "Duration" },
      { key: "purchaseDate", label: "Purchase date" },
      { key: "paymentMethod", label: "Payment method" },
      { key: "startDate", label: "Start date" },
      { key: "endDate", label: "End date" },
      { key: "usedDownloads", label: "Used downloads" },
      { key: "downloadLimit", label: "Download limit" },
      { key: "amount", label: "Amount" },
      { key: "createdAt", label: "Subscription created" }
    ];
    const getSortValue = (subscriber, key) => {
      if (key === "srNo") return 0;
      if (["startDate", "endDate", "createdAt", "purchaseDate"].includes(key)) return Date.parse(subscriber[key] || "") || 0;
      if (["usedDownloads", "downloadLimit", "amount"].includes(key)) return Number(subscriber[key] || 0);
      return String(subscriber[key] || "").toLocaleLowerCase();
    };
    const activeSearchTerm = activeSubscribersSearch.trim().toLocaleLowerCase();
    const filteredActiveSubscribers = !activeSearchTerm
      ? activeSubscribers
      : activeSubscribers.filter((subscriber) => [
        subscriber.subscriberName,
        subscriber.email,
        normalizeSubscriberText(subscriber.planName, "plan"),
        normalizeSubscriberText(subscriber.planDuration, "duration"),
        subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "",
        normalizeSubscriberText(subscriber.paymentMethod, "payment"),
        subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "",
        subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "",
        subscriber.usedDownloads,
        subscriber.downloadLimit,
        subscriber.amount,
        subscriber.currency
      ].some((value) => String(value ?? "").toLocaleLowerCase().includes(activeSearchTerm)));
    const sortedSubscribers = [...filteredActiveSubscribers].sort((first, second) => {
      const firstValue = getSortValue(first, activeSubscribersSort.key);
      const secondValue = getSortValue(second, activeSubscribersSort.key);
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return activeSubscribersSort.direction === "ascending" ? comparison : -comparison;
    });
    const toggleSort = (key) => {
      setActiveSubscribersSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportCsv = () => {
      if (!sortedSubscribers.length) return;
      const rows = [
        ["Sr No.", "Subscriber", "Email", "Plan", "Duration", "Purchase date", "Payment method", "Start date", "End date", "Used downloads", "Download limit", "Amount", "Currency", "Subscription created"],
        ...sortedSubscribers.map((subscriber, index) => [
          index + 1,
          subscriber.subscriberName || "Unknown",
          subscriber.email || "Unknown",
          normalizeSubscriberText(subscriber.planName, "plan"),
          normalizeSubscriberText(subscriber.planDuration, "duration"),
          subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "Unknown",
          normalizeSubscriberText(subscriber.paymentMethod, "payment"),
          subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "—",
          subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "—",
          subscriber.usedDownloads ?? 0,
          subscriber.downloadLimit == null ? "Unlimited" : subscriber.downloadLimit,
          subscriber.amount ?? 0,
          subscriber.currency || "INR",
          subscriber.createdAt ? formatSubscriberDate(subscriber.createdAt) : "Unknown"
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
      link.download = `active-subscriptions-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeActiveSubscribersModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.72)", backdropFilter: "blur(12px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="active-subscribers-modal-title"
          style={{ width: "min(1180px, 100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}
        >
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading">
              <span className="gfx-analytics__active-subscribers-eyebrow">
                <span className="gfx-analytics__active-subscribers-eyebrow-dot" />
                Subscription insights
              </span>
              <h2 id="active-subscribers-modal-title">Active Subscribers details</h2>
              <p>Range: {filters.range === "custom" ? `${filters.startDate || "—"} to ${filters.endDate || "—"}` : (filters.range || "30d")} · {formatNumber(sortedSubscribers.length)} active subscriber(s)</p>
            </div>
            <label className="gfx-analytics__subscriber-search">
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
                <circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" />
                <path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                aria-label="Search Active Subscribers"
                placeholder="Search subscribers"
                value={activeSubscribersSearch}
                onChange={(event) => setActiveSubscribersSearch(event.target.value)}
              />
            </label>
            <div className="gfx-analytics__active-subscribers-header-actions">
              <button
                className="gfx-analytics__active-subscribers-export"
                type="button"
                aria-label="Export Active Subscribers table as CSV"
                title="Export CSV"
                onClick={exportCsv}
                disabled={activeSubscribersLoading || Boolean(activeSubscribersError) || !sortedSubscribers.length}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                className="gfx-analytics__active-subscribers-close"
                ref={activeSubscribersCloseButtonRef}
                type="button"
                aria-label="Close Active Subscribers details"
                onClick={closeActiveSubscribersModal}
              >×</button>
            </div>
          </header>
          <div style={{ padding: "18px 24px 24px" }}>
            {activeSubscribersLoading ? (
              <div style={{ padding: "28px", textAlign: "center", color: theme.muted }}>Loading active subscribers...</div>
            ) : activeSubscribersError ? (
              <div style={{ padding: "28px", textAlign: "center", color: "#dc2626" }}>{activeSubscribersError}</div>
            ) : (
              <div className="gfx-analytics__active-subscribers-table-wrap">
                <table className="gfx-analytics__active-subscribers-table" aria-label="Active Subscriber details">
                  <thead>
                    <tr>
                      {columns.map((column) => {
                        const isSorted = activeSubscribersSort.key === column.key;
                        const nextDirection = isSorted && activeSubscribersSort.direction === "ascending" ? "descending" : "ascending";
                        return (
                          <th key={column.key} scope="col" aria-sort={isSorted ? activeSubscribersSort.direction : "none"}>
                            {column.key === "srNo" ? (
                              <span>Sr No.</span>
                            ) : (
                            <button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${nextDirection}`} onClick={() => toggleSort(column.key)}>
                              <span>{column.label}</span>
                              <span aria-hidden="true">{isSorted ? (activeSubscribersSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                            </button>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedSubscribers.map((subscriber, index) => (
                      <tr key={subscriber.id}>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "center", fontWeight: 700 }}>{index + 1}</td>
                        <th scope="row" style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{subscriber.subscriberName || "Unknown"}</th>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{subscriber.email || "Unknown"}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 700 }}>{normalizeSubscriberText(subscriber.planName, "plan")}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(subscriber.planDuration, "duration")}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "Unknown"}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(subscriber.paymentMethod, "payment")}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "—"}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "—"}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(subscriber.usedDownloads || 0)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{subscriber.downloadLimit == null || Number(subscriber.downloadLimit) < 0 ? "Unlimited" : formatNumber(subscriber.downloadLimit)}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(Number(subscriber.amount || 0), subscriber.currency || "INR")}</td>
                        <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.createdAt ? formatSubscriberDate(subscriber.createdAt) : "Unknown"}</td>
                      </tr>
                    ))}
                    {!sortedSubscribers.length ? (
                      <tr><td colSpan={columns.length} style={{ padding: "28px 12px", color: theme.muted, textAlign: "center" }}>No active subscribers found in the selected date range.</td></tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  };

  const renderCompletedSubscribersModal = () => {
    if (!isCompletedSubscribersModalOpen) return null;
    const columns = [
      { key: "srNo", label: "Sr No." },
      { key: "subscriberName", label: "Subscriber" },
      { key: "email", label: "Email" },
      { key: "planName", label: "Plan" },
      { key: "planDuration", label: "Duration" },
      { key: "purchaseDate", label: "Purchase date" },
      { key: "paymentMethod", label: "Payment method" },
      { key: "startDate", label: "Start date" },
      { key: "endDate", label: "End date" },
      { key: "usedDownloads", label: "Used downloads" },
      { key: "downloadLimit", label: "Download limit" },
      { key: "last_download_at", label: "Completed at" },
      { key: "amount", label: "Amount" }
    ];
    const completedSearchTerm = completedSubscribersSearch.trim().toLocaleLowerCase();
    const filteredCompletedSubscribers = !completedSearchTerm
      ? completedSubscribers
      : completedSubscribers.filter((subscriber) => [
        subscriber.subscriberName,
        subscriber.email,
        normalizeSubscriberText(subscriber.planName, "plan"),
        normalizeSubscriberText(subscriber.planDuration, "duration"),
        subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "",
        normalizeSubscriberText(subscriber.paymentMethod, "payment"),
        subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "",
        subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "",
        subscriber.used_downloads ?? subscriber.usedDownloads,
        subscriber.downloadLimit,
        subscriber.last_download_at ? formatSubscriberDate(subscriber.last_download_at) : "",
        subscriber.amount,
        subscriber.currency
      ].some((value) => String(value ?? "").toLocaleLowerCase().includes(completedSearchTerm)));
    const sortedSubscribers = [...filteredCompletedSubscribers].sort((first, second) => {
      if (completedSubscribersSort.key === "srNo") return 0;
      const numericKeys = ["usedDownloads", "used_downloads", "downloadLimit", "amount"];
      const dateKeys = ["startDate", "endDate", "purchaseDate", "last_download_at"];
      const firstValue = numericKeys.includes(completedSubscribersSort.key)
        ? Number(completedSubscribersSort.key === "usedDownloads"
          ? (first.used_downloads ?? first.usedDownloads ?? 0)
          : (first[completedSubscribersSort.key] || 0))
        : dateKeys.includes(completedSubscribersSort.key)
          ? (Date.parse(first[completedSubscribersSort.key] || "") || 0)
          : String(first[completedSubscribersSort.key] || "").toLocaleLowerCase();
      const secondValue = numericKeys.includes(completedSubscribersSort.key)
        ? Number(completedSubscribersSort.key === "usedDownloads"
          ? (second.used_downloads ?? second.usedDownloads ?? 0)
          : (second[completedSubscribersSort.key] || 0))
        : dateKeys.includes(completedSubscribersSort.key)
          ? (Date.parse(second[completedSubscribersSort.key] || "") || 0)
          : String(second[completedSubscribersSort.key] || "").toLocaleLowerCase();
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return completedSubscribersSort.direction === "ascending" ? comparison : -comparison;
    });
    const toggleSort = (key) => setCompletedSubscribersSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
    const exportCsv = () => {
      if (!sortedSubscribers.length) return;
      const rows = [
        ["Sr No.", "Subscriber", "Email", "Plan", "Duration", "Purchase date", "Payment method", "Start date", "End date", "Used downloads", "Download limit", "Completed at", "Amount", "Currency"],
        ...sortedSubscribers.map((subscriber, index) => [
          index + 1, subscriber.subscriberName || "Unknown", subscriber.email || "Unknown",
          normalizeSubscriberText(subscriber.planName, "plan"), normalizeSubscriberText(subscriber.planDuration, "duration"),
          subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "Unknown",
          normalizeSubscriberText(subscriber.paymentMethod, "payment"),
          subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "—",
          subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "—",           subscriber.used_downloads ?? subscriber.usedDownloads ?? 0,
          subscriber.downloadLimit ?? "Unlimited", subscriber.last_download_at ? formatSubscriberDate(subscriber.last_download_at) : "Unknown",
          subscriber.amount ?? 0, subscriber.currency || "INR"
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
      link.download = `completed-subscriptions-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event) => {
        if (event.target === event.currentTarget) closeCompletedSubscribersModal();
      }} style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.72)", backdropFilter: "blur(12px)" }}>
        <section role="dialog" aria-modal="true" aria-labelledby="completed-subscribers-modal-title" style={{ width: "min(1180px, 100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading">
              <span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot" />Subscription insights</span>
              <h2 id="completed-subscribers-modal-title">Completed Subscribers details</h2>
              <p>Range: {filters.range === "custom" ? `${filters.startDate || "—"} to ${filters.endDate || "—"}` : (filters.range || "30d")} · {formatNumber(sortedSubscribers.length)} completed subscriber(s)</p>
            </div>
            <label className="gfx-analytics__subscriber-search">
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none">
                <circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" />
                <path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                aria-label="Search Completed Subscribers"
                placeholder="Search subscribers"
                value={completedSubscribersSearch}
                onChange={(event) => setCompletedSubscribersSearch(event.target.value)}
              />
            </label>
            <div className="gfx-analytics__active-subscribers-header-actions">
              <button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Completed Subscribers table as CSV" title="Export CSV" onClick={exportCsv} disabled={completedSubscribersLoading || Boolean(completedSubscribersError) || !sortedSubscribers.length}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button ref={completedSubscribersCloseButtonRef} className="gfx-analytics__active-subscribers-close" type="button" aria-label="Close Completed Subscribers details" onClick={closeCompletedSubscribersModal}>×</button>
            </div>
          </header>
          <div style={{ padding: "18px 24px 24px" }}>
            {completedSubscribersLoading ? <div style={{ padding: "28px", textAlign: "center", color: theme.muted }}>Loading completed subscribers...</div>
              : completedSubscribersError ? <div style={{ padding: "28px", textAlign: "center", color: "#dc2626" }}>{completedSubscribersError}</div>
              : <div className="gfx-analytics__active-subscribers-table-wrap"><table className="gfx-analytics__active-subscribers-table" aria-label="Completed Subscriber details"><thead><tr>{columns.map((column) => {
                const isSorted = completedSubscribersSort.key === column.key;
                const nextDirection = isSorted && completedSubscribersSort.direction === "ascending" ? "descending" : "ascending";
                return <th key={column.key} scope="col" aria-sort={isSorted ? completedSubscribersSort.direction : "none"}>{column.key === "srNo" ? <span>Sr No.</span> : <button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${nextDirection}`} onClick={() => toggleSort(column.key)}><span>{column.label}</span><span aria-hidden="true">{isSorted ? (completedSubscribersSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span></button>}</th>;
              })}</tr></thead><tbody>{sortedSubscribers.map((subscriber, index) => (
                <tr key={subscriber.id}>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "center", fontWeight: 700 }}>{index + 1}</td>
                  <th scope="row" style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{subscriber.subscriberName || "Unknown"}</th>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{subscriber.email || "Unknown"}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 700 }}>{normalizeSubscriberText(subscriber.planName, "plan")}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(subscriber.planDuration, "duration")}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.purchaseDate ? formatSubscriberDate(subscriber.purchaseDate) : "Unknown"}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{normalizeSubscriberText(subscriber.paymentMethod, "payment")}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{subscriber.startDate ? formatSubscriberDate(subscriber.startDate) : "—"}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{subscriber.endDate ? formatSubscriberDate(subscriber.endDate) : "—"}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(subscriber.used_downloads ?? subscriber.usedDownloads ?? 0)}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{subscriber.downloadLimit == null ? "Unlimited" : formatNumber(subscriber.downloadLimit)}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{subscriber.last_download_at ? formatSubscriberDate(subscriber.last_download_at) : "Unknown"}</td>
                  <td style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(Number(subscriber.amount || 0), subscriber.currency || "INR")}</td>
                </tr>
              ))}{!sortedSubscribers.length ? <tr><td colSpan={columns.length} style={{ padding: "28px 12px", color: theme.muted, textAlign: "center" }}>No completed subscribers found in the selected date range.</td></tr> : null}</tbody></table></div>}
          </div>
        </section>
      </div>
    );
  };

  const renderExpiredSubscribersModal = () => {
    if (!isExpiredSubscribersModalOpen) return null;
    const columns = [
      { key: "srNo", label: "Sr No." },
      { key: "subscriberName", label: "Subscriber" },
      { key: "email", label: "Email" },
      { key: "planName", label: "Plan" },
      { key: "planDuration", label: "Duration" },
      { key: "purchaseDate", label: "Purchase date" },
      { key: "paymentMethod", label: "Payment method" },
      { key: "startDate", label: "Start date" },
      { key: "endDate", label: "End date" },
      { key: "usedDownloads", label: "Used downloads" },
      { key: "downloadLimit", label: "Download limit" },
      { key: "amount", label: "Amount" }
    ];
    const term = expiredSubscribersSearch.trim().toLocaleLowerCase();
    const filtered = term ? expiredSubscribers.filter((row) => [
      row.subscriberName, row.email, row.planName, row.planDuration, row.paymentMethod,
      row.startDate, row.endDate, row.purchaseDate, row.usedDownloads, row.downloadLimit, row.amount
    ].some((value) => String(value ?? "").toLocaleLowerCase().includes(term))) : expiredSubscribers;
    const sorted = [...filtered].sort((left, right) => {
      const first = expiredSubscribersSort.key === "usedDownloads" || expiredSubscribersSort.key === "downloadLimit" || expiredSubscribersSort.key === "amount"
        ? Number(left[expiredSubscribersSort.key] || 0)
        : ["startDate","endDate","purchaseDate"].includes(expiredSubscribersSort.key)
          ? (Date.parse(left[expiredSubscribersSort.key] || "") || 0)
          : String(left[expiredSubscribersSort.key] || "").toLocaleLowerCase();
      const second = expiredSubscribersSort.key === "usedDownloads" || expiredSubscribersSort.key === "downloadLimit" || expiredSubscribersSort.key === "amount"
        ? Number(right[expiredSubscribersSort.key] || 0)
        : ["startDate","endDate","purchaseDate"].includes(expiredSubscribersSort.key)
          ? (Date.parse(right[expiredSubscribersSort.key] || "") || 0)
          : String(right[expiredSubscribersSort.key] || "").toLocaleLowerCase();
      const comparison = typeof first === "string" ? first.localeCompare(second, undefined, { numeric: true, sensitivity: "base" }) : first - second;
      return expiredSubscribersSort.direction === "ascending" ? comparison : -comparison;
    });
    const exportCsv = () => {
      if (!sorted.length) return;
      const rows = [["Sr No.","Subscriber","Email","Plan","Duration","Purchase Date","Payment Method","Start Date","End Date","Used Downloads","Download Limit","Amount","Currency"], ...sorted.map((row,index)=>[
        index+1,row.subscriberName||"Unknown",row.email||"Unknown",normalizeSubscriberText(row.planName,"plan"),normalizeSubscriberText(row.planDuration,"duration"),
        row.purchaseDate?formatSubscriberDate(row.purchaseDate):"Unknown",normalizeSubscriberText(row.paymentMethod,"payment"),
        row.startDate?formatSubscriberDate(row.startDate):"—",row.endDate?formatSubscriberDate(row.endDate):"—",
        row.usedDownloads??0,row.downloadLimit??"Unlimited",row.amount??0,row.currency||"INR"
      ])];
      const csvCell=(value)=>{const text=String(value??"");const safe=/^[=+\-@]/.test(text.trimStart())?`'${text}`:text;return `"${safe.replace(/"/g,'""')}"`;};
      const csv=`\uFEFF${rows.map(row=>row.map(csvCell).join(",")).join("\r\n")}`;
      const url=window.URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const link=document.createElement("a");
      link.href=url;link.download=`expired-subscribers-${filters.range||"range"}-${getIndiaDateKey()}.csv`;document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>window.URL.revokeObjectURL(url),0);
    };
    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event)=>{if(event.target===event.currentTarget)closeExpiredSubscribersModal();}} style={{position:"fixed",inset:0,zIndex:10000,display:"flex",alignItems:"center",justifyContent:"center",padding:"20px",background:"rgba(15,23,42,.72)",backdropFilter:"blur(12px)"}}>
        <section role="dialog" aria-modal="true" aria-labelledby="expired-subscribers-modal-title" style={{width:"min(1180px,100%)",maxHeight:"calc(100vh - 40px)",overflowY:"auto",borderRadius:"24px",border:`1px solid ${theme.border}`,background:theme.surface,color:theme.text,boxShadow:"0 32px 100px rgba(15,23,42,.48)",animation:"gfx-analytics-modal-enter 180ms ease-out"}}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading">
              <span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot"/>Subscription insights</span>
              <h2 id="expired-subscribers-modal-title">Expired Subscribers details</h2>
              <p>Range: {filters.range==="custom"?`${filters.startDate||"—"} to ${filters.endDate||"—"}`:(filters.range||"30d")} · {formatNumber(sorted.length)} expired subscriber(s)</p>
            </div>
            <label className="gfx-analytics__subscriber-search"><svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6"/><path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg><input type="search" aria-label="Search Expired Subscribers" placeholder="Search subscribers" value={expiredSubscribersSearch} onChange={(event)=>setExpiredSubscribersSearch(event.target.value)}/></label>
            <div className="gfx-analytics__active-subscribers-header-actions">
              <button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Expired Subscribers table as CSV" title="Export CSV" onClick={exportCsv} disabled={expiredSubscribersLoading||Boolean(expiredSubscribersError)||!sorted.length}><svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
              <button ref={expiredSubscribersCloseButtonRef} className="gfx-analytics__active-subscribers-close" type="button" aria-label="Close Expired Subscribers details" onClick={closeExpiredSubscribersModal}>×</button>
            </div>
          </header>
          <div style={{padding:"18px 24px 24px"}}>
            {expiredSubscribersLoading?<div style={{padding:"28px",textAlign:"center",color:theme.muted}}>Loading expired subscribers...</div>:expiredSubscribersError?<div style={{padding:"28px",textAlign:"center",color:"#dc2626"}}>{expiredSubscribersError}</div>:<div className="gfx-analytics__active-subscribers-table-wrap"><table className="gfx-analytics__active-subscribers-table" aria-label="Expired Subscriber details"><thead><tr>{columns.map((column)=>{const active=expiredSubscribersSort.key===column.key;const next=active&&expiredSubscribersSort.direction==="ascending"?"descending":"ascending";return <th key={column.key} scope="col" aria-sort={active?expiredSubscribersSort.direction:"none"}>{column.key==="srNo"?<span>Sr No.</span>:<button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${next}`} onClick={()=>setExpiredSubscribersSort(current=>({key:column.key,direction:current.key===column.key&&current.direction==="ascending"?"descending":"ascending"}))}><span>{column.label}</span><span aria-hidden="true">{active?(expiredSubscribersSort.direction==="ascending"?"▲":"▼"):"↕"}</span></button>}</th>;})}</tr></thead><tbody>{sorted.map((row,index)=><tr key={row.id}><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"center",fontWeight:700}}>{index+1}</td><th scope="row" style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:750}}>{row.subscriberName||"Unknown"}</th><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{row.email||"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:700}}>{normalizeSubscriberText(row.planName,"plan")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.planDuration,"duration")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.purchaseDate?formatSubscriberDate(row.purchaseDate):"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.paymentMethod,"payment")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.startDate?formatSubscriberDate(row.startDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.endDate?formatSubscriberDate(row.endDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"right"}}>{formatNumber(row.usedDownloads||0)}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"right"}}>{row.downloadLimit==null?"Unlimited":formatNumber(row.downloadLimit)}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,whiteSpace:"nowrap",fontWeight:750}}>{formatCurrencyByCode(Number(row.amount||0),row.currency||"INR")}</td></tr>)}{!sorted.length?<tr><td colSpan={columns.length} style={{padding:"28px 12px",color:theme.muted,textAlign:"center"}}>No expired subscribers found in the selected date range.</td></tr>:null}</tbody></table></div>}
          </div>
        </section>
      </div>
    );
  };

  const renderRenewalsModal = () => {
    if (!isRenewalsModalOpen) return null;
    const tableRows = renewalsSummaryScope === "due" ? dueRenewalRows : renewals;
    const term = renewalsSearch.trim().toLocaleLowerCase();
    const filtered = term ? tableRows.filter((row)=>[
      row.subscriberName,row.email,row.planName,row.planDuration,row.paymentMethod,row.renewalDate,row.purchaseDate,row.startDate,row.endDate,row.amount,row.currency
    ].some((value)=>String(value??"").toLocaleLowerCase().includes(term))) : tableRows;
    let sorted=[...filtered].sort((left,right)=>{
      const key=renewalsSummaryScope==="due"&&renewalsSort.key==="renewalDate"?"endDate":renewalsSort.key;
      const dateKeys=["renewalDate","purchaseDate","startDate","endDate","previousRenewalAt"];
      const numericKeys=["amount"];
      const first=numericKeys.includes(key)?Number(left[key]||0):dateKeys.includes(key)?(Date.parse(left[key]||"")||0):String(left[key]||"").toLocaleLowerCase();
      const second=numericKeys.includes(key)?Number(right[key]||0):dateKeys.includes(key)?(Date.parse(right[key]||"")||0):String(right[key]||"").toLocaleLowerCase();
      const comparison=typeof first==="string"?first.localeCompare(second,undefined,{numeric:true,sensitivity:"base"}):first-second;
      return renewalsSort.direction==="ascending"?comparison:-comparison;
    });
    const renewalsPageSize = 10;
    const renewalsTotalPages = Math.max(1, Math.ceil(sorted.length / renewalsPageSize));
    const safeRenewalsPage = Math.min(renewalsPage, renewalsTotalPages);
    const sortedForExport = [...sorted];
    sorted = sorted.slice(
      (safeRenewalsPage - 1) * renewalsPageSize,
      safeRenewalsPage * renewalsPageSize
    );
    const exportCsv=()=>{if(!sortedForExport.length)return;const rows=[["Sr No.","Subscriber","Email","Plan","Duration",renewalsSummaryScope==="due"?"Due Date":"Renewal Date","Purchase Date","Previous Renewal","Start Date","End Date","Payment Method","Amount","Currency"],...sortedForExport.map((row,index)=>[index+1,row.subscriberName||"Unknown",row.email||"Unknown",normalizeSubscriberText(row.planName,"plan"),normalizeSubscriberText(row.planDuration,"duration"),renewalsSummaryScope==="due"?(row.endDate?formatSubscriberDate(row.endDate):"Unknown"):row.renewalDate?formatSubscriberDate(row.renewalDate):"Unknown",row.purchaseDate?formatSubscriberDate(row.purchaseDate):"Unknown",renewalsSummaryScope==="due"?"—":row.previousRenewalAt?formatSubscriberDate(row.previousRenewalAt):"—",row.startDate?formatSubscriberDate(row.startDate):"—",row.endDate?formatSubscriberDate(row.endDate):"—",normalizeSubscriberText(row.paymentMethod,"payment"),row.amount??0,row.currency||"INR"])];const csvCell=(value)=>{const text=String(value??"");const safe=/^[=+\-@]/.test(text.trimStart())?`'${text}`:text;return `"${safe.replace(/"/g,'""')}"`;};const csv=`\uFEFF${rows.map(row=>row.map(csvCell).join(",")).join("\r\n")}`;const url=window.URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const link=document.createElement("a");link.href=url;link.download=`renewals-${filters.range||"range"}-${getIndiaDateKey()}.csv`;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>window.URL.revokeObjectURL(url),0);};
    const renewalRate=dueRenewals>0?(renewals.length/dueRenewals)*100:0;
    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event)=>{if(event.target===event.currentTarget)closeRenewalsModal();}} style={{position:"fixed",inset:0,zIndex:10000,display:"flex",alignItems:"center",justifyContent:"center",padding:"20px",background:"rgba(15,23,42,.72)",backdropFilter:"blur(12px)"}}>
        <section ref={renewalsDialogRef} role="dialog" aria-modal="true" aria-labelledby="renewals-modal-title" style={{width:"min(1180px,100%)",maxHeight:"calc(100vh - 40px)",overflowY:"auto",borderRadius:"24px",border:`1px solid ${theme.border}`,background:theme.surface,color:theme.text,boxShadow:"0 32px 100px rgba(15,23,42,.48)",animation:"gfx-analytics-modal-enter 180ms ease-out"}}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading"><span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot"/>Subscription insights</span><h2 id="renewals-modal-title">Renewals details</h2><p>Range: {filters.range==="custom"?`${filters.startDate||"—"} to ${filters.endDate||"—"}`:(filters.range||"30d")} · {formatNumber(sortedForExport.length)} {renewalsSummaryScope==="due"?"due":"renewed"} subscription(s)</p></div>
            <label className="gfx-analytics__subscriber-search"><svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6"/><path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg><input type="search" aria-label="Search Renewals" placeholder="Search renewals" value={renewalsSearch} onChange={(event)=>{setRenewalsSearch(event.target.value);setRenewalsPage(1);}}/></label>
            <div className="gfx-analytics__active-subscribers-header-actions"><button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Renewals table as CSV" title="Export CSV" onClick={exportCsv} disabled={renewalsLoading||Boolean(renewalsError)||!sorted.length}><svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></button><button ref={renewalsCloseButtonRef} className="gfx-analytics__active-subscribers-close" type="button" aria-label="Close Renewals details" onClick={closeRenewalsModal}>×</button></div>
          </header>
          <div style={{padding:"18px 24px 24px"}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:"12px",marginBottom:"14px"}}>
              {[["renewed","Renewed",renewals.length,"#16a34a"],["due","Due for Renewal",dueRenewals,theme.accent],[null,"Renewal Rate",`${renewalRate.toFixed(2)}%`,"#7c3aed"]].map(([scope,label,value,color])=> scope ? (
                <div
                  key={label}
                  role="button"
                  tabIndex={0}
                  aria-pressed={renewalsSummaryScope===scope}
                  onClick={()=>{setRenewalsSummaryScope(scope);setRenewalsPage(1);setRenewalsSearch("");}}
                  onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setRenewalsSummaryScope(scope);setRenewalsPage(1);setRenewalsSearch("");}}}
                  style={{padding:"14px",borderRadius:"14px",border:`1px solid ${renewalsSummaryScope===scope?color:theme.border}`,background:renewalsSummaryScope===scope?`${color}12`:theme.surfaceAlt,cursor:"pointer"}}
                >
                  <div style={{color:theme.muted,fontSize:".76rem",fontWeight:750}}>{label}</div>
                  <div style={{color,fontSize:"1.45rem",fontWeight:850,marginTop:"6px"}}>{typeof value==="number"?formatNumber(value):value}</div>
                </div>
              ) : (
                <div key={label} style={{padding:"14px",borderRadius:"14px",border:`1px solid ${theme.border}`,background:theme.surfaceAlt}}>
                  <div style={{color:theme.muted,fontSize:".76rem",fontWeight:750}}>{label}</div>
                  <div style={{color,fontSize:"1.45rem",fontWeight:850,marginTop:"6px"}}>{typeof value==="number"?formatNumber(value):value}</div>
                </div>
              ))}
            </div>
            {renewalsLoading?<div style={{padding:"28px",textAlign:"center",color:theme.muted}}>Loading renewals...</div>:renewalsError?<div style={{padding:"28px",textAlign:"center",color:"#dc2626"}}>{renewalsError}</div>:<div className="gfx-analytics__active-subscribers-table-wrap"><Pagination currentPage={safeRenewalsPage} totalPages={renewalsTotalPages} totalImages={sortedForExport.length} setCurrentPage={setRenewalsPage} darkMode={isDarkMode} totalLabel="Renewals" scrollToTop={false} className="gfx-analytics__renewals-pagination"/><table className="gfx-analytics__active-subscribers-table" aria-label="Renewal Subscriber details"><thead><tr>{[
              {key:"srNo",label:"Sr No."},{key:"subscriberName",label:"Subscriber"},{key:"email",label:"Email"},{key:"planName",label:"Plan"},{key:"planDuration",label:"Duration"},{key:"renewalDate",label:renewalsSummaryScope==="due"?"Due date":"Renewal date"},{key:"purchaseDate",label:"Purchase date"},{key:"previousRenewalAt",label:"Previous renewal"},{key:"startDate",label:"Start date"},{key:"endDate",label:"End date"},{key:"paymentMethod",label:"Payment method"},{key:"amount",label:"Amount"}
            ].map((column)=>{const active=renewalsSort.key===column.key;const next=active&&renewalsSort.direction==="ascending"?"descending":"ascending";return <th key={column.key} scope="col" aria-sort={active?renewalsSort.direction:"none"}>{column.key==="srNo"?<span>Sr No.</span>:<button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${next}`} onClick={()=>setRenewalsSort(current=>({key:column.key,direction:current.key===column.key&&current.direction==="ascending"?"descending":"ascending"}))}><span>{column.label}</span><span aria-hidden="true">{active?(renewalsSort.direction==="ascending"?"▲":"▼"):"↕"}</span></button>}</th>;})}</tr></thead><tbody>{sorted.map((row,index)=><tr key={row.id}><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"center",fontWeight:700}}>{(safeRenewalsPage - 1) * renewalsPageSize + index + 1}</td><th scope="row" style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:750}}>{row.subscriberName||"Unknown"}</th><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{row.email||"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:700}}>{normalizeSubscriberText(row.planName,"plan")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.planDuration,"duration")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{renewalsSummaryScope==="due"?(row.endDate?formatSubscriberDate(row.endDate):"Unknown"):row.renewalDate?formatSubscriberDate(row.renewalDate):"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.purchaseDate?formatSubscriberDate(row.purchaseDate):"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{renewalsSummaryScope==="due"?"—":row.previousRenewalAt?formatSubscriberDate(row.previousRenewalAt):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.startDate?formatSubscriberDate(row.startDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.endDate?formatSubscriberDate(row.endDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.paymentMethod,"payment")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,whiteSpace:"nowrap",fontWeight:750}}>{formatCurrencyByCode(Number(row.amount||0),row.currency||"INR")}</td></tr>)}{!sorted.length?<tr><td colSpan={12} style={{padding:"28px 12px",color:theme.muted,textAlign:"center"}}>No renewals found in the selected date range.</td></tr>:null}</tbody></table></div>}
          </div>
        </section>
      </div>
    );
  };

  const renderCancellationsModal = () => {
    if (!isCancellationsModalOpen) return null;
    const term = cancellationsSearch.trim().toLocaleLowerCase();
    const filtered = term ? cancellations.filter((row)=>[
      row.subscriberName,row.email,row.planName,row.planDuration,row.paymentMethod,row.cancellationDate,row.purchaseDate,row.previousStatus,row.currentStatus,row.startDate,row.endDate,row.usedDownloads,row.downloadLimit,row.revokedBy,row.adminUsername,row.revokedByRole
    ].some((value)=>String(value??"").toLocaleLowerCase().includes(term))) : cancellations;
    let sorted=[...filtered].sort((left,right)=>{
      const key=cancellationsSort.key;
      const dateKeys=["cancellationDate","purchaseDate","startDate","endDate"];
      const numericKeys=["downloadLimit","usedDownloads"];
      const first=numericKeys.includes(key)?Number(left[key]||0):dateKeys.includes(key)?(Date.parse(left[key]||"")||0):String(left[key]||"").toLocaleLowerCase();
      const second=numericKeys.includes(key)?Number(right[key]||0):dateKeys.includes(key)?(Date.parse(right[key]||"")||0):String(right[key]||"").toLocaleLowerCase();
      const comparison=typeof first==="string"?first.localeCompare(second,undefined,{numeric:true,sensitivity:"base"}):first-second;
      return cancellationsSort.direction==="ascending"?comparison:-comparison;
    });
    const pageSize=10,totalPages=Math.max(1,Math.ceil(sorted.length/pageSize)),safePage=Math.min(cancellationsPage,totalPages);
    const forExport=[...sorted];sorted=sorted.slice((safePage-1)*pageSize,safePage*pageSize);
    const exportCsv=()=>{if(!forExport.length)return;const rows=[["Sr No.","Subscriber","Email","Plan","Duration","Cancellation Date","Purchase Date","Previous Status","Current Status","Start Date","End Date","Payment Method","Download Limit","Used Downloads","Revoked By","Admin Username","Revoker Role"],...forExport.map((r,i)=>[i+1,r.subscriberName||"Unknown",r.email||"Unknown",normalizeSubscriberText(r.planName,"plan"),normalizeSubscriberText(r.planDuration,"duration"),r.cancellationDate?formatSubscriberDate(r.cancellationDate):"Unknown",r.purchaseDate?formatSubscriberDate(r.purchaseDate):"Unknown",normalizeSubscriberText(r.previousStatus,"plan"),normalizeSubscriberText(r.currentStatus,"plan"),r.startDate?formatSubscriberDate(r.startDate):"—",r.endDate?formatSubscriberDate(r.endDate):"—",normalizeSubscriberText(r.paymentMethod,"payment"),r.downloadLimit==null?"Unlimited":r.downloadLimit,r.usedDownloads??0,r.revokedBy||"Administrator",r.adminUsername||r.revokedBy||"Administrator",r.revokedByRole||"Super Admin"])];const csvCell=(v)=>{const text=String(v??"");const safe=/^[=+\-@]/.test(text.trimStart())?`'${text}`:text;return `"${safe.replace(/"/g,'""')}"`;};const csv=`\uFEFF${rows.map(row=>row.map(csvCell).join(",")).join("\r\n")}`;const url=window.URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const link=document.createElement("a");link.href=url;link.download=`cancellations-${filters.range||"range"}-${getIndiaDateKey()}.csv`;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>window.URL.revokeObjectURL(url),0);};
    return (
      <div className="gfx-analytics__category-revenue-overlay" onClick={(event)=>{if(event.target===event.currentTarget)closeCancellationsModal();}} style={{position:"fixed",inset:0,zIndex:10000,display:"flex",alignItems:"center",justifyContent:"center",padding:"20px",background:"rgba(15,23,42,.72)",backdropFilter:"blur(12px)"}}>
        <section role="dialog" aria-modal="true" aria-labelledby="cancellations-modal-title" style={{width:"min(1180px,100%)",maxHeight:"calc(100vh - 40px)",overflowY:"auto",borderRadius:"24px",border:`1px solid ${theme.border}`,background:theme.surface,color:theme.text,boxShadow:"0 32px 100px rgba(15,23,42,.48)",animation:"gfx-analytics-modal-enter 180ms ease-out"}}>
          <header className="gfx-analytics__active-subscribers-header">
            <div className="gfx-analytics__active-subscribers-heading"><span className="gfx-analytics__active-subscribers-eyebrow"><span className="gfx-analytics__active-subscribers-eyebrow-dot"/>Subscription insights</span><h2 id="cancellations-modal-title">Cancellations details</h2><p>Range: {filters.range==="custom"?`${filters.startDate||"—"} to ${filters.endDate||"—"}`:(filters.range||"30d")} · {formatNumber(forExport.length)} cancellation(s)</p></div>
            <label className="gfx-analytics__subscriber-search"><svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6"/><path d="m12.2 12.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg><input type="search" aria-label="Search Cancellations" placeholder="Search cancellations" value={cancellationsSearch} onChange={(event)=>{setCancellationsSearch(event.target.value);setCancellationsPage(1);}}/></label>
            <div className="gfx-analytics__active-subscribers-header-actions"><button className="gfx-analytics__active-subscribers-export" type="button" aria-label="Export Cancellations table as CSV" title="Export CSV" onClick={exportCsv} disabled={cancellationsLoading||Boolean(cancellationsError)||!forExport.length}><svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></button><button ref={cancellationsCloseButtonRef} className="gfx-analytics__active-subscribers-close" type="button" aria-label="Close Cancellations details" onClick={closeCancellationsModal}>×</button></div>
          </header>
          <div style={{padding:"18px 24px 24px"}}>
            {cancellationsLoading?<div style={{padding:"28px",textAlign:"center",color:theme.muted}}>Loading cancellations...</div>:cancellationsError?<div style={{padding:"28px",textAlign:"center",color:"#dc2626"}}>{cancellationsError}</div>:<div ref={setCancellationsTableWrapRef} className="gfx-analytics__active-subscribers-table-wrap"><Pagination currentPage={safePage} totalPages={totalPages} totalImages={forExport.length} setCurrentPage={setCancellationsPage} darkMode={isDarkMode} totalLabel="Cancellations" scrollToTop={false} className="gfx-analytics__renewals-pagination"/><table className="gfx-analytics__active-subscribers-table" aria-label="Cancellation Subscriber details"><thead><tr>{[
              {key:"srNo",label:"Sr No."},{key:"subscriberName",label:"Subscriber"},{key:"email",label:"Email"},{key:"planName",label:"Plan"},{key:"planDuration",label:"Duration"},{key:"cancellationDate",label:"Cancellation date"},{key:"purchaseDate",label:"Purchase date"},{key:"previousStatus",label:"Previous status"},{key:"currentStatus",label:"Current status"},{key:"startDate",label:"Start date"},{key:"endDate",label:"End date"},{key:"paymentMethod",label:"Payment method"},{key:"downloadLimit",label:"Download limit"},{key:"usedDownloads",label:"Used downloads"},{key:"revokedBy",label:"Revoked by"},{key:"adminUsername",label:"Admin Username"},{key:"revokedByRole",label:"Revoker role"}
            ].map((column)=>{const active=cancellationsSort.key===column.key;const next=active&&cancellationsSort.direction==="ascending"?"descending":"ascending";return <th key={column.key} scope="col" aria-sort={active?cancellationsSort.direction:"none"}>{column.key==="srNo"?<span>Sr No.</span>:<button className="gfx-analytics__active-subscribers-sort" type="button" aria-label={`Sort by ${column.label} ${next}`} onClick={()=>setCancellationsSort(current=>({key:column.key,direction:current.key===column.key&&current.direction==="ascending"?"descending":"ascending"}))}><span>{column.label}</span><span aria-hidden="true">{active?(cancellationsSort.direction==="ascending"?"▲":"▼"):"↕"}</span></button>}</th>;})}</tr></thead><tbody>{sorted.map((row,index)=><tr key={row.id}><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"center",fontWeight:700}}>{(safePage-1)*pageSize+index+1}</td><th scope="row" style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:750}}>{row.subscriberName||"Unknown"}</th><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{row.email||"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,fontWeight:700}}>{normalizeSubscriberText(row.planName,"plan")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.planDuration,"duration")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.cancellationDate?formatSubscriberDate(row.cancellationDate):"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.purchaseDate?formatSubscriberDate(row.purchaseDate):"Unknown"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.previousStatus,"plan")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.currentStatus,"plan")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.startDate?formatSubscriberDate(row.startDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{row.endDate?formatSubscriberDate(row.endDate):"—"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{normalizeSubscriberText(row.paymentMethod,"payment")}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"right"}}>{row.downloadLimit==null?"Unlimited":formatNumber(row.downloadLimit)}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`,textAlign:"right"}}>{formatNumber(row.usedDownloads||0)}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{row.revokedBy||"Administrator"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,borderRight:`1px solid ${theme.border}`}}>{row.adminUsername||row.revokedBy||"Administrator"}</td><td style={{padding:"12px",borderBottom:`1px solid ${theme.border}`,whiteSpace:"nowrap"}}>{normalizeSubscriberText(row.revokedByRole,"plan")}</td></tr>)}{!sorted.length?<tr><td colSpan={17} style={{padding:"28px 12px",color:theme.muted,textAlign:"center"}}>No cancellations found in the selected date range.</td></tr>:null}</tbody></table></div>}
          </div>
        </section>
      </div>
    );
  };

  const closeSubscriptionChurnModal = () => {
    setIsSubscriptionChurnModalOpen(false);
    subscriptionChurnCardRef.current?.focus();
  };

  const renderSubscriptionChurnModal = () => {
    if (!isSubscriptionChurnModalOpen) return null;

    const completedSubscriptions = Number(summary.completedSubscriptions || 0);
    const expiredSubscriptions = Number(summary.expiredSubscriptions || 0);
    const subscriptionCancellations = Number(summary.subscriptionCancellations || 0);
    const subscriptionsDueForRenewal = completedSubscriptions + expiredSubscriptions + subscriptionCancellations;
    const subscriptionsNotRenewed = expiredSubscriptions + subscriptionCancellations;
    const subscriptionChurnRate = subscriptionsDueForRenewal > 0
      ? (subscriptionsNotRenewed / subscriptionsDueForRenewal) * 100
      : 0;

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSubscriptionChurnModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.72)", backdropFilter: "blur(12px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="subscription-churn-modal-title"
          style={{ width: "min(680px, 100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", borderRadius: "24px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.48)", animation: "gfx-analytics-modal-enter 180ms ease-out" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "22px 24px", borderBottom: `1px solid ${theme.border}`, background: `linear-gradient(135deg, ${theme.surface}, ${theme.surfaceAlt})` }}>
            <div>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "7px", color: theme.accent, fontSize: "0.68rem", fontWeight: 850, letterSpacing: "0.16em", textTransform: "uppercase" }}>
                <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: theme.accent, boxShadow: `0 0 0 5px ${theme.accent}18` }} />
                Subscription insights
              </span>
              <h2 id="subscription-churn-modal-title" style={{ margin: "8px 0 5px", fontSize: "1.32rem", letterSpacing: "-0.02em" }}>Subscription Churn details</h2>
              <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>Verified renewal calculation for the selected analytics range.</p>
            </div>
            <button
              ref={subscriptionChurnCloseButtonRef}
              type="button"
              aria-label="Close Subscription Churn details"
              onClick={closeSubscriptionChurnModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "12px", width: "38px", height: "38px", background: theme.surface, color: theme.text, cursor: "pointer", fontSize: "1.2rem", boxShadow: "0 5px 18px rgba(15, 23, 42, 0.08)" }}
            >×</button>
          </div>
          <div style={{ padding: "22px 24px 24px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "14px", marginBottom: "16px" }}>
              <div style={{ position: "relative", overflow: "hidden", padding: "18px", borderRadius: "16px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt}, ${theme.surface})` }}>
                <div style={{ position: "absolute", right: "-18px", top: "-24px", width: "74px", height: "74px", borderRadius: "50%", background: "#ef4444", opacity: 0.08 }} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.76rem", marginBottom: "8px", fontWeight: 700 }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#ef4444" }} />
                  Subscriptions Not Renewed
                </div>
                <div style={{ fontSize: "2rem", lineHeight: 1, fontWeight: 850, letterSpacing: "-0.04em" }}>{formatNumber(subscriptionsNotRenewed)}</div>
              </div>
              <div style={{ position: "relative", overflow: "hidden", padding: "18px", borderRadius: "16px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt}, ${theme.surface})` }}>
                <div style={{ position: "absolute", right: "-18px", top: "-24px", width: "74px", height: "74px", borderRadius: "50%", background: theme.accent, opacity: 0.08 }} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: theme.muted, fontSize: "0.76rem", marginBottom: "8px", fontWeight: 700 }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: theme.accent }} />
                  Subscriptions Due for Renewal
                </div>
                <div style={{ fontSize: "2rem", lineHeight: 1, fontWeight: 850, letterSpacing: "-0.04em" }}>{formatNumber(subscriptionsDueForRenewal)}</div>
              </div>
            </div>
            <div aria-label="Subscription Churn formula" style={{ padding: "20px", borderRadius: "18px", border: `1px solid ${theme.border}`, background: `linear-gradient(145deg, ${theme.surfaceAlt} 0%, ${theme.surface} 100%)` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "16px" }}>
                <div style={{ color: theme.muted, fontSize: "0.72rem", fontWeight: 850, textTransform: "uppercase", letterSpacing: "0.12em" }}>Calculation</div>
                <div style={{ color: theme.accent, fontSize: "0.78rem", fontWeight: 800, padding: "5px 9px", borderRadius: "999px", background: `${theme.accent}12`, border: `1px solid ${theme.accent}22` }}>Renewal formula</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", padding: "16px 10px", borderRadius: "14px", border: `1px solid ${theme.border}`, background: theme.surface, flexWrap: "wrap" }}>
                <span style={{ color: "#ef4444", fontSize: "1.15rem", fontWeight: 850 }}>{formatNumber(subscriptionsNotRenewed)}</span>
                <span style={{ color: theme.muted }}>÷</span>
                <span style={{ color: theme.accent, fontSize: "1.15rem", fontWeight: 850 }}>{formatNumber(subscriptionsDueForRenewal)}</span>
                <span style={{ color: theme.muted }}>× 100</span>
                <span style={{ color: theme.muted }}>=</span>
                <span style={{ fontSize: "1.25rem", fontWeight: 900 }}>{subscriptionChurnRate.toFixed(2)}%</span>
              </div>
              <div style={{ marginTop: "14px", height: "8px", borderRadius: "999px", background: theme.border, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(subscriptionChurnRate, 100).toFixed(2)}%`, height: "100%", borderRadius: "999px", background: `linear-gradient(90deg, ${theme.accent}, #ef4444)`, transition: "width 300ms ease" }} />
              </div>
              <div style={{ textAlign: "center", color: theme.muted, fontSize: "0.82rem", marginTop: "8px" }}>
                Subscriptions Not Renewed / Subscriptions Due for Renewal × 100
              </div>
              <div aria-hidden="true" style={{ textAlign: "center", marginTop: "12px", fontSize: "0.95rem", fontWeight: 750 }}>
                {formatNumber(subscriptionsNotRenewed)} / {formatNumber(subscriptionsDueForRenewal)} × 100 = {subscriptionChurnRate.toFixed(2)}%
              </div>
              <div style={{ marginTop: "16px", padding: "16px", borderRadius: "16px", border: `1px solid ${theme.accent}28`, background: `linear-gradient(135deg, ${theme.accent}12, ${theme.accent}05)`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                <div>
                  <div style={{ color: theme.muted, fontSize: "0.72rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.1em" }}>Final subscription churn</div>
                  <div style={{ color: theme.muted, fontSize: "0.76rem", marginTop: "3px" }}>Subscriptions not renewed from due cohort</div>
                </div>
                <strong style={{ color: theme.accent, fontSize: "2.25rem", lineHeight: 1, letterSpacing: "-0.05em" }}>{subscriptionChurnRate.toFixed(2)}%</strong>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const openCustomerSegmentationModal = () => {
    setCustomerSegmentationView("vip");
    setCustomerSegmentationSort({ key: "", direction: "ascending" });
    setIsCustomerSegmentationModalOpen(true);
  };

  const closeCustomerSegmentationModal = () => {
    setIsCustomerSegmentationModalOpen(false);
    setCustomerAccountsScope(null);
    customerSegmentationCardRef.current?.focus();
  };

  const renderCustomerSegmentationModal = () => {
    if (!isCustomerSegmentationModalOpen) return null;

    const viewConfig = {
      vip: {
        label: "VIP Customers",
        columns: [
          { key: "name", label: "Customer" },
          { key: "orders", label: "12-Month Orders" },
          { key: "firstOrderAt", label: "First Order" },
          { key: "lastOrderAt", label: "Last Order" }
        ],
        rows: vipCustomerRows,
        getValue: (row, key) => {
          if (key === "name") return row.name || "";
          if (key === "orders") return Number(row.orders || 0);
          if (key === "firstOrderAt") return row.firstOrderAt ? new Date(row.firstOrderAt).getTime() : 0;
          return row.lastOrderAt ? new Date(row.lastOrderAt).getTime() : 0;
        }
      },
      loyal: {
        label: "Loyal Customers",
        columns: [
          { key: "name", label: "Customer" },
          { key: "weeksChecked", label: "Weeks Checked" },
          { key: "weeksWithTwoOrMoreOrders", label: "2+ Order Weeks" },
          { key: "minimumOrdersPerWeek", label: "Min Orders / Week" },
          { key: "maximumOrdersPerWeek", label: "Max Orders / Week" },
          { key: "averageOrdersPerWeek", label: "Avg Orders / Week" }
        ],
        rows: loyalCustomerRows,
        getValue: (row, key) => key === "name" ? row.name || "" : Number(row[key] || 0)
      },
      repeat: {
        label: "Repeat Customers",
        columns: [
          { key: "name", label: "Customer" },
          { key: "currentMonthOrders", label: "Current Month Orders" },
          { key: "previousMonthOrders", label: "Previous Month Orders" },
          { key: "currentMonthStart", label: "Current Month" },
          { key: "previousMonthStart", label: "Previous Month" }
        ],
        rows: repeatCustomerRows,
        getValue: (row, key) => {
          if (key === "name") return row.name || "";
          if (key === "currentMonthOrders") return Number(row.currentMonthOrders || 0);
          if (key === "previousMonthOrders") return Number(row.previousMonthOrders || 0);
          if (key === "currentMonthStart") return row.currentMonthStart ? new Date(row.currentMonthStart).getTime() : 0;
          return row.previousMonthStart ? new Date(row.previousMonthStart).getTime() : 0;
        }
      }
    };
    const activeConfig = viewConfig[customerSegmentationView];
    const activeSortColumn = activeConfig.columns.find(({ key }) => key === customerSegmentationSort.key);
    const sortedRows = activeSortColumn
      ? [...activeConfig.rows].sort((first, second) => {
        const firstValue = activeConfig.getValue(first, activeSortColumn.key);
        const secondValue = activeConfig.getValue(second, activeSortColumn.key);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return customerSegmentationSort.direction === "ascending" ? comparison : -comparison;
      })
      : activeConfig.rows;
    const toggleCustomerSegmentationSort = (key) => {
      setCustomerSegmentationSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };

    return (
      <div
        onClick={(event) => {
          if (event.target === event.currentTarget) closeCustomerSegmentationModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-segmentation-modal-title"
          style={{ width: "min(980px, 100%)", maxHeight: "min(680px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div>
              <span style={{ color: theme.accent, fontSize: "0.68rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>Customer insights</span>
              <h2 id="customer-segmentation-modal-title" style={{ margin: "6px 0", fontSize: "1.25rem" }}>Customer Segmentation details</h2>
              <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>VIP, loyal, and repeat customer details.</p>
            </div>
            <button
              ref={customerSegmentationCloseButtonRef}
              type="button"
              aria-label="Close Customer Segmentation details"
              onClick={closeCustomerSegmentationModal}
              style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", width: "36px", height: "36px", background: theme.surface, color: theme.text, cursor: "pointer" }}
            >×</button>
          </div>
          <div style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            <div role="group" aria-label="Customer Segmentation view" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
              {customerSegmentationStats.map((stat) => (
                <button
                  key={stat.key}
                  type="button"
                  aria-pressed={customerSegmentationView === stat.key}
                  onClick={() => {
                    setCustomerSegmentationView(stat.key);
                    setCustomerSegmentationSort({ key: "", direction: "ascending" });
                  }}
                  style={{
                    padding: "8px 12px",
                    borderRadius: "999px",
                    border: `1px solid ${customerSegmentationView === stat.key ? theme.accent : theme.border}`,
                    background: customerSegmentationView === stat.key ? theme.accent : theme.surface,
                    color: customerSegmentationView === stat.key ? "#fff" : theme.text,
                    cursor: "pointer",
                    fontWeight: 700
                  }}
                >
                  {stat.label}
                </button>
              ))}
            </div>
            <div style={{ maxWidth: "100%", overflowX: "auto" }}>
              <table aria-label={`${activeConfig.label} details`} style={{ width: "100%", minWidth: "680px", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr>
                    {activeConfig.columns.map((column, index, columns) => {
                      const isSorted = customerSegmentationSort.key === column.key;
                      const direction = isSorted ? customerSegmentationSort.direction : "ascending";
                      return (
                        <th key={column.key} scope="col" aria-sort={isSorted ? direction : "none"} style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: index < columns.length - 1 ? `1px solid ${theme.border}` : "0", color: theme.muted, background: theme.surfaceAlt, fontSize: "0.72rem", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            aria-label={`Sort by ${column.label} ${isSorted && direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => toggleCustomerSegmentationSort(column.key)}
                            style={{ display: "inline-flex", width: "100%", minHeight: 0, alignItems: "center", justifyContent: "space-between", gap: "8px", padding: 0, border: 0, borderRadius: 0, background: "transparent", color: "inherit", font: "inherit", textTransform: "inherit", boxShadow: "none", outline: "none", transform: "none", cursor: "pointer" }}
                          >
                            <span>{column.label}</span>
                            <span aria-hidden="true">{isSorted ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row, index) => {
                    if (customerSegmentationView === "vip") {
                      return (
                        <tr key={`${row.name}-${index}`}>
                          <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.name}</th>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.orders)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.firstOrderAt ? formatIndiaDate(row.firstOrderAt) : "Unknown"}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.lastOrderAt ? formatIndiaDate(row.lastOrderAt) : "Unknown"}</td>
                        </tr>
                      );
                    }
                    if (customerSegmentationView === "loyal") {
                      return (
                        <tr key={`${row.name}-${index}`}>
                          <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.name}</th>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.weeksChecked)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.weeksWithTwoOrMoreOrders)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.minimumOrdersPerWeek)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.maximumOrdersPerWeek)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{Number(row.averageOrdersPerWeek || 0).toFixed(2)}</td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={`${row.name}-${index}`}>
                        <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.name}</th>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.currentMonthOrders)}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.previousMonthOrders)}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.currentMonthStart ? formatIndiaDate(row.currentMonthStart) : "Unknown"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{row.previousMonthStart ? formatIndiaDate(row.previousMonthStart) : "Unknown"}</td>
                      </tr>
                    );
                  })}
                  {!sortedRows.length ? (
                    <tr><td colSpan={activeConfig.columns.length} style={{ padding: "18px 12px", color: theme.muted }}>No customer details available for this view.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderCustomerLifetimeValueModal = () => {
    if (!isCustomerLifetimeValueModalOpen) return null;
    const currencyMetrics = (analytics.customerLifetimeMetrics || [])
      .map((currency) => ({
        ...currency,
        code: String(currency.name || "").trim().toUpperCase()
      }))
      .filter((currency) => /^[A-Z]{3}$/.test(currency.code));
    const customerLifetimeValueColumns = [
      { key: "code", label: "Currency" },
      { key: "revenue", label: "Lifetime Revenue" },
      { key: "orders", label: "Lifetime Orders" },
      { key: "customers", label: "Unique Customers" },
      { key: "aov", label: "AOV" },
      { key: "frequency", label: "Frequency (F)" },
      { key: "lifespan", label: "Lifespan Years (T)" },
      { key: "clv", label: "CLV" },
      { key: "formula", label: "Formula" }
    ];
    const getCustomerLifetimeValueRow = (currency) => {
      const revenue = Number(currency.lifetimeRevenue || 0);
      const orders = Number(currency.lifetimeOrders || 0);
      const customers = Number(currency.lifetimeUniqueCustomers || 0);
      const lifespan = Number(currency.averageLifespanYears || 0);
      const aov = orders > 0 ? revenue / orders : 0;
      const frequency = customers > 0 && lifespan > 0
        ? orders / customers / lifespan
        : customers > 0
          ? orders / customers
          : 0;
      return {
        code: currency.code,
        revenue,
        orders,
        customers,
        aov,
        frequency,
        lifespan,
        clv: Number(currency.customerLifetimeValue || 0)
      };
    };
    const activeSortColumn = customerLifetimeValueColumns.find(({ key }) => key === customerLifetimeValueSort.key);
    const sortedCurrencyMetrics = activeSortColumn
      ? [...currencyMetrics].sort((first, second) => {
        const firstValue = getCustomerLifetimeValueRow(first)[activeSortColumn.key];
        const secondValue = getCustomerLifetimeValueRow(second)[activeSortColumn.key];
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return customerLifetimeValueSort.direction === "ascending" ? comparison : -comparison;
      })
      : currencyMetrics;
    const toggleCustomerLifetimeValueSort = (key) => {
      setCustomerLifetimeValueSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };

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
                    {customerLifetimeValueColumns.map((column, index, columns) => {
                      const isSorted = customerLifetimeValueSort.key === column.key;
                      const direction = isSorted ? customerLifetimeValueSort.direction : "ascending";
                      return (
                        <th key={column.key} scope="col" aria-sort={isSorted ? direction : "none"} style={{ padding: "12px", borderBottom: `1px solid ${theme.border}`, borderRight: index < columns.length - 1 ? `1px solid ${theme.border}` : "0", color: theme.muted, background: theme.surfaceAlt, fontSize: "0.72rem", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            aria-label={`Sort by ${column.label} ${isSorted && direction === "ascending" ? "descending" : "ascending"}`}
                            onClick={() => toggleCustomerLifetimeValueSort(column.key)}
                            style={{ display: "inline-flex", width: "100%", minHeight: 0, alignItems: "center", justifyContent: "space-between", gap: "8px", padding: 0, border: 0, borderRadius: 0, background: "transparent", color: "inherit", font: "inherit", textTransform: "inherit", boxShadow: "none", outline: "none", transform: "none", cursor: "pointer" }}
                          >
                            <span>{column.label}</span>
                            <span aria-hidden="true">{isSorted ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedCurrencyMetrics.map((currency) => {
                    const { code, revenue, orders, customers, aov, frequency, lifespan, clv } = getCustomerLifetimeValueRow(currency);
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
      className={`gfx-analytics__metric-card${currencyValues ? " gfx-analytics__metric-card--currency" : ""}${title === "Contributor Revenue" ? " gfx-analytics__metric-card--contributor-revenue" : ""}${onClick ? " gfx-analytics__metric-card--interactive" : ""}${title === "Customer Lifetime Value" ? " gfx-analytics__clv-metric" : ""}`}
      ref={cardRef || (title === "Revenue by Category" ? categoryRevenueCardRef : undefined)}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-expanded={onClick ? expanded : undefined}
      aria-haspopup={onClick ? "dialog" : undefined}
      aria-label={onClick
        ? title === "Revenue by Category"
          ? `${title}. ${expanded ? "Hide" : "Show"} revenue for all categories.`
          : ["New Customers", "Total Customers", "Old Customers", "Inactive Customers"].includes(title)
            ? `${title}. ${expanded ? "Hide" : "Show"} customer account details.`
          : title === "New Contributors"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor account details.`
          : title === "Top Categories"
            ? `${title}. ${expanded ? "Hide" : "Show"} category details.`
          : title === "Top Collections"
            ? `${title}. ${expanded ? "Hide" : "Show"} collection details.`
          : title === "Top Contributors"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor details.`
          : title === "Contributor Downloads"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor download details.`
          : title === "Top Ordered Asset"
            ? `${title}. ${expanded ? "Hide" : "Show"} asset order and download details.`
          : title === "Best Contributor Upload Time"
            ? `${title}. ${expanded ? "Hide" : "Show"} upload hour details.`
          : title === "Inactive Contributors"
            ? `${title}. ${expanded ? "Hide" : "Show"} inactive contributor details.`
          : ["Best Performing Contributors", "Lowest Performing Contributors"].includes(title)
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor performance details.`
          : title === "Assets Uploaded"
            ? `${title}. ${expanded ? "Hide" : "Show"} searchable asset inventory.`
          : title === "Published Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} published asset inventory.`
          : title === "Pending Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} pending asset inventory.`
          : title === "Rejected Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} rejected asset inventory.`
          : title === "Featured Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} featured asset management.`
          : title === "Trending Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} trending asset inventory.`
          : title === "Most Viewed Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} most viewed asset inventory.`
          : title === "Most Downloaded Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} most downloaded asset inventory.`
          : title === "Most Liked Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} most liked asset inventory.`
          : title === "Lowest Liked Assets"
            ? `${title}. ${expanded ? "Hide" : "Show"} lowest liked asset inventory.`
          : title === "Pending Reviews"
            ? `${title}. ${expanded ? "Hide" : "Show"} pending asset details.`
          : title === "Approval Rate"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor approval details.`
          : title === "Rejection Rate"
            ? `${title}. ${expanded ? "Hide" : "Show"} contributor rejection details.`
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
          : title === "Average Spending"
            ? `${title}. ${expanded ? "Hide" : "Show"} average spending details.`
          : title === "Customer Lifetime Value"
            ? `${title}. ${expanded ? "Hide" : "Show"} formula details.`
          : title === "Customer Churn"
            ? `${title}. ${expanded ? "Hide" : "Show"} churn calculation.`
          : title === "Subscription Churn"
            ? `${title}. ${expanded ? "Hide" : "Show"} renewal churn calculation.`
          : title === "Active Subscribers"
            ? `${title}. ${expanded ? "Hide" : "Show"} active subscriber details.`
          : title === "Completed Subscribers"
            ? `${title}. ${expanded ? "Hide" : "Show"} completed subscriber details.`
          : title === "Expired Subscribers"
            ? `${title}. ${expanded ? "Hide" : "Show"} expired subscriber details.`
          : title === "Renewals"
            ? `${title}. ${expanded ? "Hide" : "Show"} renewal details.`
          : title === "Cancellations"
            ? `${title}. ${expanded ? "Hide" : "Show"} cancellation details.`
          : title === "Monthly Recurring Revenue"
            ? `${title}. ${expanded ? "Hide" : "Show"} monthly recurring revenue details.`
          : title === "Plan Comparison"
            ? `${title}. ${expanded ? "Hide" : "Show"} plan revenue and subscriber comparison.`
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
        gap: details ? "4px" : ["compact-trend", "contributor-revenue"].includes(currencyValuesLayout) ? "4px" : "8px",
        ...(onClick ? { cursor: "pointer" } : {}),
        ...((currencyValues || details) ? {
          height: "125px",
          padding: details ? "10px 12px" : ["compact-trend", "contributor-revenue"].includes(currencyValuesLayout) ? "10px" : "16px",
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
        <>
          {["Best Performing Contributors", "Lowest Performing Contributors"].includes(title) ? (
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, lineHeight: 1.1 }}>
              <div style={{ flex: "0 1 auto", minWidth: 0, fontSize: "1.15rem", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <AnimatedAnalyticsValue value={value} style={{ color: theme.text }} />
              </div>
              <div
                aria-label={`${title} currency totals`}
                role="list"
                style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, overflowX: "auto", overscrollBehaviorX: "contain", scrollbarWidth: "none" }}
              >
                {currencyValues.map(({ code, amount }) => (
                  <div key={code} role="listitem" style={{ display: "flex", alignItems: "center", gap: "4px", flex: "0 0 auto", color: theme.text, fontSize: "0.78rem", lineHeight: 1.1, whiteSpace: "nowrap" }}>
                    <span style={{ color: theme.muted }}>{code}</span>
                    <strong><AnimatedAnalyticsValue value={formatCurrencyByCode(amount, code, "narrowSymbol")} /></strong>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {!["Best Performing Contributors", "Lowest Performing Contributors"].includes(title) ? <div
          aria-label={`${title} currency totals`}
          className="gfx-analytics__currency-totals"
          role="list"
          tabIndex={currencyValuesLayout === "contributor-revenue" ? 0 : undefined}
          style={currencyValuesLayout === "horizontal"
            ? { minHeight: 0, flex: "1 1 auto", overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", paddingBottom: "4px", display: "flex", flexWrap: "nowrap", alignItems: "center", gap: "18px" }
            : currencyValuesLayout === "contributor-revenue"
              ? { minHeight: 0, flex: "1 1 auto", overflowY: "auto", overscrollBehavior: "contain", paddingRight: "2px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", alignContent: "start", columnGap: "6px", rowGap: "3px" }
            : currencyValuesLayout === "trend-grid"
              ? { minHeight: 0, flex: "1 1 auto", overflowY: "auto", overscrollBehavior: "contain", paddingBottom: "2px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(76px, 1fr))", alignItems: "start", alignContent: "start", columnGap: "8px", rowGap: "4px" }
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
                : currencyValuesLayout === "contributor-revenue"
                  ? { display: "grid", gridTemplateColumns: "max-content max-content", gridTemplateRows: "auto auto", alignItems: "center", columnGap: "4px", rowGap: "2px", minWidth: 0, padding: 0, color: theme.text, fontSize: "0.72rem", lineHeight: 1.15, whiteSpace: "nowrap" }
                : currencyValuesLayout === "trend-grid"
                  ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: "auto auto", alignItems: "center", justifyItems: "center", gap: "2px", minWidth: 0, padding: 0, color: theme.text, fontSize: "0.78rem", lineHeight: 1.2, whiteSpace: "nowrap" }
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
                    justifySelf: currencyValuesLayout === "trend-grid" ? "center" : ["compact-trend", "contributor-revenue"].includes(currencyValuesLayout) ? "start" : undefined,
                    padding: currencyValuesLayout === "contributor-revenue" ? "1px 5px" : currencyValuesLayout === "compact-trend" ? "2px 5px" : undefined,
                    borderRadius: currencyValuesLayout === "compact-trend" ? "999px" : currencyValuesLayout === "contributor-revenue" ? "6px" : undefined,
                    background: ["compact-trend", "contributor-revenue"].includes(currencyValuesLayout)
                      ? trendColor === "#16a34a"
                        ? "rgba(22, 163, 74, 0.10)"
                        : trendColor === "#dc2626"
                          ? "rgba(220, 38, 38, 0.10)"
                          : theme.surface
                      : undefined,
                    color: trendColor,
                    fontSize: ["compact-trend", "contributor-revenue"].includes(currencyValuesLayout) ? "0.62rem" : "0.68rem",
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
          </div> : null}
        </>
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

  const renderCustomerSegmentationCard = () => (
    <div
      key="Customer Segmentation"
      ref={customerSegmentationCardRef}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-expanded={isCustomerSegmentationModalOpen}
      aria-label="Customer Segmentation. Show customer segment details."
      onClick={openCustomerSegmentationModal}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openCustomerSegmentationModal();
        }
      }}
      style={{
        padding: "16px",
        borderRadius: "18px",
        border: `1px solid ${theme.border}`,
        background: theme.surface,
        boxShadow: theme.shadow,
        minHeight: "125px",
        boxSizing: "border-box",
        cursor: "pointer",
        animation: "analyticsFadeIn 320ms ease"
      }}
    >
      <div style={{ marginBottom: "10px", color: theme.muted, fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.16em" }}>Customer Segmentation</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "10px" }}>
        {customerSegmentationStats.map((stat) => (
          <div key={stat.key} style={{ minWidth: 0, textAlign: "center" }}>
            <div style={{ color: theme.text, fontSize: "1.15rem", lineHeight: 1.1, fontWeight: 750 }}>{formatNumber(stat.value)}</div>
            <div style={{ marginTop: "5px", color: theme.text, fontSize: "0.68rem", lineHeight: 1.15, fontWeight: 700 }}>{stat.label}</div>
            <div style={{ marginTop: "3px", color: theme.muted, fontSize: "0.58rem", lineHeight: 1.15 }}>{stat.subtitle}</div>
          </div>
        ))}
      </div>
    </div>
  );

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

  const renderCustomerInsightsModal = (mode = "purchase") => {
    if (mode !== "average" && !isPurchaseFrequencyModalOpen) return null;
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

    const closeAverageSpendingModal = () => {
      setIsAverageSpendingModalOpen(false);
      averageSpendingCardRef.current?.focus();
    };

    const renderAverageSpendingModal = () => {
      if (!isAverageSpendingModalOpen) return null;

      const currencyRows = (analytics.currencyRevenueMetrics || [])
        .map((currency) => ({
          name: String(currency.name || "").trim().toUpperCase(),
          currency: String(currency.name || "").trim().toUpperCase(),
          revenue: Number(currency.totalRevenue || 0),
          orders: Number(currency.completedOrders || 0)
        }))
        .filter(({ currency }) => /^[A-Z]{3}$/.test(currency));

      const collectionRows = (analytics.currencyCollectionBreakdown || [])
        .map((row) => ({
          name: String(row.collection || "Other / Unassigned").trim() || "Other / Unassigned",
          currency: String(row.currency || "").trim().toUpperCase(),
          revenue: Number(row.revenue || 0),
          orders: Number(row.orders || 0)
        }))
        .filter(({ currency }) => /^[A-Z]{3}$/.test(currency));

      const countryRows = (analytics.geographyCurrencyBreakdown || [])
        .map((row) => ({
          name: String(row.name || "Unknown").trim() || "Unknown",
          currency: String(row.currency || "").trim().toUpperCase(),
          revenue: Number(row.revenue || 0),
          orders: Number(row.orders || 0)
        }))
        .filter(({ currency }) => /^[A-Z]{3}$/.test(currency));

      const cityRows = (analytics.geographyDetails || [])
        .map((row) => ({
          name: String(row.city || "Unknown").trim() || "Unknown",
          country: String(row.country || "Unknown").trim() || "Unknown",
          state: String(row.state || "Unknown").trim() || "Unknown",
          currency: String(row.currency || "").trim().toUpperCase(),
          revenue: Number(row.revenue || 0),
          orders: Number(row.orders || 0)
        }))
        .filter(({ currency }) => /^[A-Z]{3}$/.test(currency));

      const categoryRows = [...(analytics.categoryCurrencyBreakdown || [])
        .map((row) => {
          const categoryParts = String(row.category || "")
            .split(",")
            .map((value) => value.trim());
          const category = String(row.primaryCategory || categoryParts[0] || "Uncategorized").trim() || "Uncategorized";
          return {
            name: category,
            currency: String(row.currency || "").trim().toUpperCase(),
            revenue: Number(row.revenue || 0),
            orders: Number(row.primaryOrders || 0)
          };
        })
        .filter(({ currency }) => /^[A-Z]{3}$/.test(currency))
        .reduce((totals, row) => {
          const key = `${row.name}\u0000${row.currency}`;
          const current = totals.get(key) || { ...row, revenue: 0, orders: 0 };
          current.revenue += row.revenue;
          current.orders += row.orders;
          totals.set(key, current);
          return totals;
        }, new Map())
        .values()];
      const categoryOptions = [...new Set(categoryRows.map(({ name }) => name))]
        .sort((first, second) => first.localeCompare(second, undefined, { sensitivity: "base" }));
      const filteredCategoryRows = averageSpendingCategory === "all"
        ? categoryRows
        : categoryRows.filter(({ name }) => name === averageSpendingCategory);

      const views = {
        currency: { label: "Currency wise", rows: currencyRows, scopeLabel: "Currency" },
        collection: { label: "Collection wise", rows: collectionRows, scopeLabel: "Collection" },
        country: { label: "Country wise", rows: countryRows, scopeLabel: "Country" },
        city: { label: "City wise", rows: cityRows, scopeLabel: "City" },
        category: { label: "Category wise", rows: filteredCategoryRows, scopeLabel: "Category" }
      };
      const activeView = views[averageSpendingView];
      const averageSpendingColumns = averageSpendingView === "city"
        ? [
          { key: "country", label: "Country" },
          { key: "city", label: "City" },
          { key: "currency", label: "Currency" },
          { key: "revenue", label: "Revenue" },
          { key: "orders", label: "Completed/Paid Orders" },
          { key: "average", label: "Average Spending" }
        ]
        : averageSpendingView === "currency"
          ? [
            { key: "currency", label: "Currency" },
            { key: "revenue", label: "Revenue" },
            { key: "orders", label: "Completed/Paid Orders" },
            { key: "average", label: "Average Spending" }
          ]
          : [
            { key: "name", label: activeView.scopeLabel },
            { key: "currency", label: "Currency" },
            { key: "revenue", label: "Revenue" },
            { key: "orders", label: "Completed/Paid Orders" },
            { key: "average", label: "Average Spending" }
          ];
      const getAverageSpendingRowValue = (row, key) => {
        if (key === "country") return row.country || "";
        if (key === "city") return row.name || "";
        if (key === "currency") return row.currency || "";
        if (key === "revenue") return Number(row.revenue || 0);
        if (key === "orders") return Number(row.orders || 0);
        if (key === "average") return row.orders > 0 ? Number(row.revenue || 0) / Number(row.orders) : 0;
        return row.name || "";
      };
      const activeSortColumn = averageSpendingColumns.find(({ key }) => key === averageSpendingSort.key);
      const sortedRows = activeSortColumn
        ? [...activeView.rows].sort((first, second) => {
          const firstValue = getAverageSpendingRowValue(first, activeSortColumn.key);
          const secondValue = getAverageSpendingRowValue(second, activeSortColumn.key);
          const comparison = typeof firstValue === "string"
            ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
            : firstValue - secondValue;
          return averageSpendingSort.direction === "ascending" ? comparison : -comparison;
        })
        : activeView.rows;
      const toggleAverageSpendingSort = (key) => {
        setAverageSpendingSort((current) => ({
          key,
          direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
        }));
      };
      const totalRows = [...activeView.rows.reduce((totals, row) => {
        const current = totals.get(row.currency) || { currency: row.currency, revenue: 0, orders: 0 };
        current.revenue += row.revenue;
        current.orders += row.orders;
        totals.set(row.currency, current);
        return totals;
      }, new Map()).values()]
        .sort((first, second) => first.currency.localeCompare(second.currency));

      const exportAverageSpendingCsv = () => {
        if (!activeView.rows.length) return;

        const csvCell = (value) => {
          const text = String(value ?? "");
          const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        };
        const scopeHeader = averageSpendingView === "city"
          ? ["Country", "City"]
          : [activeView.scopeLabel];
        const csvRows = [
          ["Average Spending", averageSpendingView],
          ["Formula", "Total Revenue / Completed/Paid Orders"],
          [],
          [...scopeHeader, "Currency", "Revenue", "Completed/Paid Orders", "Average Spending"],
          ...activeView.rows.map((row) => {
            const average = row.orders > 0 ? row.revenue / row.orders : 0;
            const scopeValues = averageSpendingView === "city"
              ? [row.country, row.name]
              : [row.name];
            return [...scopeValues, row.currency, row.revenue, row.orders, average];
          }),
          ...totalRows.map((row) => {
            const average = row.orders > 0 ? row.revenue / row.orders : 0;
            return [
              ...(averageSpendingView === "city" ? ["Total", "—"] : ["Total"]),
              row.currency,
              row.revenue,
              row.orders,
              average
            ];
          })
        ];
        const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const objectUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `average-spending-${averageSpendingView}-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
      };

      return (
        <div
          className="gfx-analytics__category-revenue-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeAverageSpendingModal();
          }}
          style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="average-spending-modal-title"
            style={{ width: "min(980px, 100%)", maxHeight: "min(680px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
              <div>
                <span style={{ color: theme.accent, fontSize: "0.68rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>Customer insights</span>
                <h2 id="average-spending-modal-title" style={{ margin: "6px 0", fontSize: "1.25rem" }}>Average Spending details</h2>
                <p style={{ margin: 0, color: theme.muted, fontSize: "0.84rem" }}>Average spend per completed or paid order.</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  className="gfx-analytics__average-spending-export"
                  aria-label={`Export Average Spending ${averageSpendingView} table as CSV`}
                  title="Export CSV"
                  onClick={exportAverageSpendingCsv}
                  disabled={!activeView.rows.length}
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "36px", height: "36px", border: "1px solid #dc2626", borderRadius: "50%", background: "#dc2626", color: "#fff", cursor: activeView.rows.length ? "pointer" : "not-allowed", opacity: activeView.rows.length ? 1 : 0.55 }}
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="currentColor">
                    <path d="M9.25 2.5h1.5v7.19l2.22-2.22 1.06 1.06-4.03 4.03-4.03-4.03 1.06-1.06 2.22 2.22V2.5ZM3.5 12.5h1.5v2.5c0 .28.22.5.5.5h9c.28 0 .5-.22.5-.5V12.5h1.5v2.5A2 2 0 0 1 15 17H5a2 2 0 0 1-2-2v-2.5Z" />
                  </svg>
                </button>
                <button
                  ref={averageSpendingCloseButtonRef}
                  type="button"
                  aria-label="Close Average Spending details"
                  onClick={closeAverageSpendingModal}
                  style={{ border: `1px solid ${theme.border}`, borderRadius: "50%", width: "36px", height: "36px", background: theme.surface, color: theme.text, cursor: "pointer" }}
                >×</button>
              </div>
            </div>
            <div style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
              <div style={{ marginBottom: "14px", padding: "12px 14px", borderRadius: "12px", background: theme.surfaceAlt, color: theme.muted, fontSize: "0.84rem" }}>
                Average Spending = Total Revenue ÷ Completed/Paid Orders
              </div>
              <div role="group" aria-label="Average Spending view" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
                {Object.entries(views).filter(([key]) => key !== "category" && key !== "city").map(([key, view]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={averageSpendingView === key}
                    onClick={() => setAverageSpendingView(key)}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "999px",
                      border: `1px solid ${averageSpendingView === key ? theme.accent : theme.border}`,
                      background: averageSpendingView === key ? theme.accent : theme.surface,
                      color: averageSpendingView === key ? "#fff" : theme.text,
                      cursor: "pointer",
                      fontWeight: 700
                    }}
                  >
                    {view.label}
                  </button>
                ))}
                {["country", "city"].includes(averageSpendingView) ? (
                  <button
                    type="button"
                    aria-pressed={averageSpendingView === "city"}
                    onClick={() => setAverageSpendingView("city")}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "999px",
                      border: `1px solid ${averageSpendingView === "city" ? theme.accent : theme.border}`,
                      background: averageSpendingView === "city" ? theme.accent : theme.surface,
                      color: averageSpendingView === "city" ? "#fff" : theme.text,
                      cursor: "pointer",
                      fontWeight: 700
                    }}
                  >
                    City wise
                  </button>
                ) : null}
                <select
                  aria-label="Category wise"
                  value={averageSpendingCategory}
                  onChange={(event) => {
                    setAverageSpendingCategory(event.target.value);
                    setAverageSpendingView("category");
                  }}
                  style={{
                    padding: "5px 9px",
                    borderRadius: "999px",
                    border: `1px solid ${averageSpendingView === "category" ? theme.accent : theme.border}`,
                    background: averageSpendingView === "category" ? theme.accent : theme.surface,
                    color: averageSpendingView === "category" ? "#fff" : theme.text,
                    cursor: "pointer",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    lineHeight: 1.2,
                    maxWidth: "190px"
                  }}
                >
                  <option value="all">All categories</option>
                  {categoryOptions.map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </div>
              <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto" }}>
                <table aria-label={`Average Spending by ${averageSpendingView}`} style={{ width: "100%", minWidth: "720px", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr>
                      {[
                        ...(averageSpendingView === "city"
                          ? ["Country", "City"]
                          : averageSpendingView === "currency"
                            ? []
                            : [activeView.scopeLabel]),
                        "Currency",
                        "Revenue",
                        "Completed/Paid Orders",
                        "Average Spending"
                      ].map((label, index, labels) => {
                        const column = averageSpendingColumns[index];
                        const isSorted = averageSpendingSort.key === column.key;
                        const direction = isSorted ? averageSpendingSort.direction : "ascending";
                        return (
                          <th key={`${label}-${index}`} scope="col" aria-sort={isSorted ? direction : "none"} style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: index < labels.length - 1 ? `1px solid ${theme.border}` : "0", color: theme.muted, background: theme.surfaceAlt, fontSize: "0.72rem", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              className="gfx-analytics__sortable-header"
                              aria-label={`Sort by ${column.label} ${isSorted && direction === "ascending" ? "descending" : "ascending"}`}
                              onClick={() => toggleAverageSpendingSort(column.key)}
                              style={{ display: "inline-flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: 0, border: 0, borderRadius: 0, background: "transparent", color: "inherit", font: "inherit", textTransform: "inherit", boxShadow: "none", outline: "none", cursor: "pointer" }}
                            >
                              <span>{label}</span>
                              <span aria-hidden="true">{isSorted ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRows.map((row, index) => {
                      const average = row.orders > 0 ? row.revenue / row.orders : 0;
                      return (
                        <tr key={`${row.name}-${row.currency}-${index}`}>
                          {averageSpendingView === "city" ? (
                            <>
                              <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.country}</th>
                              <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.name}</td>
                            </>
                          ) : averageSpendingView === "currency" ? (
                            <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.currency}</td>
                          ) : (
                            <th scope="row" style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.name}</th>
                          )}
                          {averageSpendingView !== "currency" ? (
                            <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{row.currency}</td>
                          ) : null}
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{formatCurrencyByCode(row.revenue, row.currency)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.orders)}</td>
                          <td style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(average, row.currency)}</td>
                        </tr>
                      );
                    })}
                    {!activeView.rows.length ? (
                      <tr><td colSpan={averageSpendingView === "city" ? 6 : averageSpendingView === "currency" ? 4 : 5} style={{ padding: "18px 12px", color: theme.muted }}>No average spending data available for this view.</td></tr>
                    ) : null}
                  </tbody>
                  <tfoot>
                    {totalRows.map((row) => {
                      const average = row.orders > 0 ? row.revenue / row.orders : 0;
                      return (
                        <tr key={`total-${row.currency}`}>
                          <th scope="row" style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>
                            {averageSpendingView === "currency" ? `Total ${row.currency}` : "Total"}
                          </th>
                          {averageSpendingView === "city" ? (
                            <td style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>—</td>
                          ) : null}
                          {averageSpendingView !== "currency" ? (
                            <td style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, fontWeight: 750 }}>{row.currency}</td>
                          ) : null}
                          <td style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(row.revenue, row.currency)}</td>
                          <td style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(row.orders)}</td>
                          <td style={{ padding: "10px 12px", borderTop: `2px solid ${theme.border}`, whiteSpace: "nowrap", fontWeight: 750 }}>{formatCurrencyByCode(average, row.currency)}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                </table>
              </div>
            </div>
          </section>
        </div>
      );
    };

    if (mode === "average") return renderAverageSpendingModal();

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
                            className="gfx-analytics__sortable-header"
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
      old: "Old Customers",
      inactive: "Inactive Customers"
    };
    const title = titles[customerAccountsScope];
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const subtitle = customerAccountsScope === "total"
      ? "All registered customer accounts, across every date range."
      : customerAccountsScope === "new"
        ? `Customer accounts created during ${selectedRange}.`
        : customerAccountsScope === "old"
          ? `Customer accounts created before ${selectedRange}.`
          : "Customer accounts with no login in the last 90 days.";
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

  const renderAssetInventoryModal = () => {
    if (!isAssetInventoryModalOpen) return null;
    const isPublishedInventory = assetInventoryScope === "published";
    const isPendingInventory = assetInventoryScope === "pending";
    const isRejectedInventory = assetInventoryScope === "rejected";
    const isFeaturedManagement = assetInventoryScope === "featuredManagement";
    const isTrendingAssets = assetInventoryScope === "trending";
    const isMostViewedAssets = assetInventoryScope === "most-viewed";
    const isMostDownloadedAssets = assetInventoryScope === "most-downloaded";
    const isMostLikedAssets = assetInventoryScope === "most-liked";
    const isLowestLikedAssets = assetInventoryScope === "least-liked";
    const isMostFavoritedAssets = assetInventoryScope === "most-favorited";
    const isMostSharedAssets = assetInventoryScope === "most-shared";
    const hasAssetEngagementColumns = isFeaturedManagement || isTrendingAssets || isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets || isLowestLikedAssets || isMostFavoritedAssets || isMostSharedAssets;
    const inventoryTitle = isPublishedInventory
      ? "Published Asset Inventory"
      : isPendingInventory
        ? "Pending Asset Inventory"
        : isRejectedInventory
          ? "Rejected Asset Inventory"
          : isFeaturedManagement
            ? "Featured Asset Management"
            : isTrendingAssets
              ? "Trending Assets"
              : isMostViewedAssets
                ? "Most Viewed Assets"
                : isMostDownloadedAssets
                  ? "Most Downloaded Assets"
                : isMostLikedAssets
                  ? "Most Liked Assets"
                : isLowestLikedAssets
                  ? "Lowest Liked Assets"
                : isMostFavoritedAssets
                  ? "Most Favorited Assets"
                : isMostSharedAssets
                  ? "Most Shared Assets"
            : "Asset Inventory";
    const inventoryPrefix = isPublishedInventory
      ? "published-assets"
      : isPendingInventory
        ? "pending-assets"
        : isRejectedInventory
          ? "rejected-assets"
          : isFeaturedManagement
            ? "featured-assets"
            : isTrendingAssets
              ? "trending-assets"
              : isMostViewedAssets
                ? "most-viewed-assets"
                : isMostDownloadedAssets
                  ? "most-downloaded-assets"
                : isMostLikedAssets
                  ? "most-liked-assets"
                : isLowestLikedAssets
                  ? "lowest-liked-assets"
                : isMostFavoritedAssets
                  ? "most-favorited-assets"
                : isMostSharedAssets
                  ? "most-shared-assets"
            : "asset-inventory";
    const selectedRange = isTrendingAssets
      ? "Lifetime"
      : filters.range === "custom"
        ? formatAnalyticsDateRange(filters) || "custom range"
        : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const columns = [
      { key: "assetName", label: "Asset Name" },
      { key: "collection", label: "Collection" },
      { key: "contributor", label: "Contributor" },
      { key: "uploadedAt", label: "Upload Date & Time (IST)" },
      { key: "status", label: "Current Status" },
      ...(isMostViewedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "likes", label: "Likes", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isMostDownloadedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "likes", label: "Likes", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isMostLikedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "likes", label: "Likes in Range", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isLowestLikedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "likes", label: "Likes in Range", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isMostFavoritedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "favorites", label: "Favorites in Range", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isMostSharedAssets ? [
        { key: "views", label: "Views", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "shares", label: "Shares in Range", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : isTrendingAssets ? [
        { key: "likes", label: "Likes", className: "gfx-analytics__asset-inventory-metric-column" },
        { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
      ] : [])
    ];
    const toggleSort = (key) => {
      setAssetInventorySort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
      setAssetInventoryPage(1);
    };
    const renderSortableColumn = (column) => {
      const active = assetInventorySort.key === column.key;
      const nextDirection = active && assetInventorySort.direction === "ascending" ? "descending" : "ascending";
      return (
        <th
          scope="col"
          key={column.key}
          className={column.className}
          aria-sort={active ? assetInventorySort.direction : "none"}
        >
          <button
            type="button"
            className="gfx-analytics__customer-accounts-sort"
            aria-label={`Sort by ${column.label} ${nextDirection}`}
            onClick={() => toggleSort(column.key)}
          >
            <span>{column.label}</span>
            <span aria-hidden="true">{active ? (assetInventorySort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
          </button>
        </th>
      );
    };
    const getPageParams = (page) => {
      const inventoryRange = isTrendingAssets ? "lifetime" : filters.range;
      const params = new URLSearchParams({
        range: inventoryRange,
        page: String(page),
        sort: assetInventorySort.key,
        direction: assetInventorySort.direction
      });
      const requestScope = assetInventoryScope === "featuredManagement"
        ? "all"
        : assetInventoryScope === "trending" && assetInventoryTrendingFilter === "all"
          ? "live"
          : assetInventoryScope === "most-downloaded"
            ? "live"
          : assetInventoryScope === "most-liked"
            ? "most-liked"
          : assetInventoryScope === "least-liked"
            ? "least-liked"
          : assetInventoryScope;
      if (requestScope !== "all") params.set("scope", requestScope);
      if (isFeaturedManagement && assetInventoryFeatureFilter !== "all") {
        params.set("feature", assetInventoryFeatureFilter);
      }
      if (inventoryRange === "custom") {
        params.set("from", filters.startDate);
        params.set("to", filters.endDate);
      }
      if (assetInventorySearch.trim()) params.set("search", assetInventorySearch.trim());
      return params;
    };
    const formatAssetUploadDateTime = (value) => {
      const date = value ? new Date(value) : null;
      if (!date || !Number.isFinite(date.getTime())) return "Unknown";
      const dateLabel = formatSubscriberDate(date);
      const timeLabel = contributorLoginTimeFormatter.format(date).toUpperCase();
      return dateLabel ? `${dateLabel} ${timeLabel} IST` : "Unknown";
    };
    const formatFeaturedDateTime = (value, isLastUpdated = false) => {
      const dateTime = value ? formatAssetUploadDateTime(value) : "—";
      return isLastUpdated && dateTime !== "—" ? `${dateTime} (last updated)` : dateTime;
    };
    const formatTrendingDateTime = (value) => (
      value ? formatAssetUploadDateTime(value) : "—"
    );
    const formatTrendingExpiryDays = (asset) => {
      if (!asset.isTrending) return "—";
      const now = Date.now();
      const expiryTimes = [asset.manualTrendingExpiresAt, asset.autoTrendingExpiresAt]
        .filter(Boolean)
        .map((value) => Date.parse(value))
        .filter((value) => Number.isFinite(value) && value > now);
      if (!expiryTimes.length) return "—";
      const daysRemaining = Math.ceil((Math.max(...expiryTimes) - now) / DAY_IN_MILLISECONDS);
      return `${daysRemaining} ${daysRemaining === 1 ? "day" : "days"}`;
    };
    const toggleFeaturedAsset = async (asset) => {
      const assetId = Number(asset.id);
      const featured = !Boolean(asset.isFeatured);
      setAssetInventoryUpdatingIds((current) => [...new Set([...current, assetId])]);
      setAssetInventoryUpdateError("");
      setAssetInventoryUpdateStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.patch(
          `${API_BASE_URL}/admin/analytics/assets/${assetId}/featured`,
          { featured },
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const updatedAsset = response?.data?.asset;
        if (
          Number(updatedAsset?.id) !== assetId ||
          typeof updatedAsset?.isFeatured !== "boolean" ||
          updatedAsset.isFeatured !== featured ||
          (updatedAsset.featuredAt !== null && typeof updatedAsset.featuredAt !== "string") ||
          (featured && !Number.isFinite(Date.parse(updatedAsset.featuredAt))) ||
          (!featured && updatedAsset.featuredAt !== null)
        ) {
          throw new Error("Featured asset update response was invalid.");
        }
        setAssetInventory((current) => current.map((row) => (
          Number(row.id) === assetId
            ? {
              ...row,
              isFeatured: updatedAsset.isFeatured,
              featuredAt: updatedAsset.featuredAt,
              featuredAtIsLastUpdated: false
            }
            : row
        )));
        setAnalytics((current) => {
          const currentCount = Number(current.summary?.featuredAssets || 0);
          const change = updatedAsset.isFeatured === Boolean(asset.isFeatured)
            ? 0
            : updatedAsset.isFeatured ? 1 : -1;
          return {
            ...current,
            summary: {
              ...current.summary,
              featuredAssets: Math.max(0, currentCount + change)
            }
          };
        });
        if (isFeaturedManagement && assetInventoryFeatureFilter === "featured" && !updatedAsset.isFeatured) {
          setAssetInventoryReloadKey((current) => current + 1);
        }
        setAssetInventoryUpdateStatus("Featured status updated.");
        window.dispatchEvent(new Event("asset-updated"));
      } catch (updateError) {
        console.error("Failed to update featured asset status.", updateError);
        setAssetInventoryUpdateError("Could not update the featured status. Please try again.");
      } finally {
        setAssetInventoryUpdatingIds((current) => current.filter((id) => id !== assetId));
      }
    };
    const toggleTrendingAsset = async (asset) => {
      const assetId = Number(asset.id);
      const trending = !Boolean(asset.isManualTrending ?? asset.isTrending);
      setAssetInventoryUpdatingIds((current) => [...new Set([...current, assetId])]);
      setAssetInventoryUpdateError("");
      setAssetInventoryUpdateStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.patch(
          `${API_BASE_URL}/admin/analytics/assets/${assetId}/trending`,
          { trending },
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const updatedAsset = response?.data?.asset;
        if (
          Number(updatedAsset?.id) !== assetId ||
          typeof updatedAsset?.isTrending !== "boolean" ||
          typeof updatedAsset?.isManualTrending !== "boolean" ||
          updatedAsset.isManualTrending !== trending ||
          typeof updatedAsset?.isAutoTrending !== "boolean" ||
          typeof updatedAsset.trendingUpdatedAt !== "string" ||
          !Number.isFinite(Date.parse(updatedAsset.trendingUpdatedAt))
        ) {
          throw new Error("Trending asset update response was invalid.");
        }
        setAssetInventory((current) => current.map((row) => (
          Number(row.id) === assetId
            ? {
              ...row,
              isTrending: updatedAsset.isTrending,
              isManualTrending: updatedAsset.isManualTrending,
              isAutoTrending: updatedAsset.isAutoTrending,
              manualTrendingExpiresAt: updatedAsset.manualTrendingExpiresAt,
              autoTrendingExpiresAt: updatedAsset.autoTrendingExpiresAt,
              trendingUpdatedAt: updatedAsset.trendingUpdatedAt
            }
            : row
        )));
        if (assetInventoryTrendingFilter === "trending" && !updatedAsset.isTrending) {
          setAssetInventoryReloadKey((current) => current + 1);
        }
        setAssetInventoryUpdateStatus("Trending status updated.");
        window.dispatchEvent(new Event("asset-updated"));
      } catch (updateError) {
        console.error("Failed to update trending asset status.", updateError);
        setAssetInventoryUpdateError("Could not update the Trending status. Please try again.");
      } finally {
        setAssetInventoryUpdatingIds((current) => current.filter((id) => id !== assetId));
      }
    };
    const saveTrendingSettings = async (event) => {
      event.preventDefault();
      const minimumDownloads = Number(trendingSettingsDraft.minimumDownloads);
      const expiryDays = Number(trendingSettingsDraft.expiryDays);
      setTrendingSettingsSaving(true);
      setTrendingSettingsError("");
      setTrendingSettingsStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.put(
          `${API_BASE_URL}/admin/analytics/assets/trending-settings`,
          {
            downloadWindow: trendingSettingsDraft.downloadWindow,
            minimumDownloads,
            expiryDays
          },
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const savedSettings = response?.data?.settings;
        if (
          !savedSettings ||
          savedSettings.downloadWindow !== trendingSettingsDraft.downloadWindow ||
          Number(savedSettings.minimumDownloads) !== minimumDownloads ||
          Number(savedSettings.expiryDays) !== expiryDays
        ) {
          throw new Error("Trending settings save response was invalid.");
        }
        const updatedCount = response?.data?.evaluation?.updatedCount;
        if (!Number.isInteger(updatedCount) || updatedCount < 0) {
          throw new Error("Trending evaluation response was invalid.");
        }
        setTrendingSettingsDraft({
          downloadWindow: savedSettings.downloadWindow,
          minimumDownloads: String(savedSettings.minimumDownloads),
          expiryDays: String(savedSettings.expiryDays)
        });
        setAssetInventoryReloadKey((key) => key + 1);
        setTrendingSettingsStatus(
          updatedCount === 0
            ? "Saved · 0 assets match now; next check 5 PM IST."
            : `Saved · ${updatedCount} assets match now; next check 5 PM IST.`
        );
      } catch (error) {
        console.error("Failed to save trending settings.", error);
        setTrendingSettingsError(
          error?.response?.data?.error || "Could not save trending settings. Please try again."
        );
      } finally {
        setTrendingSettingsSaving(false);
      }
    };
    const clearTrendingSettings = async () => {
      setTrendingSettingsClearing(true);
      setTrendingSettingsError("");
      setTrendingSettingsStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.delete(
          `${API_BASE_URL}/admin/analytics/assets/trending-settings`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        if (response?.data?.settings?.autoEnabled !== false) {
          throw new Error("Trending settings clear response was invalid.");
        }
        setTrendingSettingsDraft({
          downloadWindow: "",
          minimumDownloads: "",
          expiryDays: ""
        });
        setAssetInventoryReloadKey((key) => key + 1);
        setTrendingSettingsStatus("Cleared · automatic trending paused.");
      } catch (error) {
        console.error("Failed to clear trending settings.", error);
        setTrendingSettingsError(
          error?.response?.data?.error || "Could not clear trending settings. Please try again."
        );
      } finally {
        setTrendingSettingsClearing(false);
      }
    };
    const exportCsv = async () => {
      if (assetInventoryLoading || assetInventoryError || !assetInventoryTotal || assetInventoryExporting) return;
      setAssetInventoryExporting(true);
      setAssetInventoryExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const rows = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const response = await axios.get(`${API_BASE_URL}/admin/analytics/assets?${getPageParams(page).toString()}`, { headers });
          const data = response?.data;
          if (!Array.isArray(data?.assets) || !Number.isFinite(Number(data?.totalPages))) {
            throw new Error("Asset inventory export response was invalid.");
          }
          totalPages = Math.max(1, Number(data.totalPages));
          rows.push(...data.assets);
          page += 1;
        }
        const csvRows = [
          [
            "Asset Name",
            "Collection",
            "Contributor",
            "Upload Date & Time (IST)",
            "Current Status",
            ...(isFeaturedManagement
              ? ["Featured", "Featured / Last Updated Date & Time (IST)"]
              : isMostViewedAssets
                ? ["All-time Views", "Likes", "All-time Downloads"]
                : isMostDownloadedAssets
                  ? ["All-time Views", "Likes", `Downloads in ${selectedRange}`]
                : isMostLikedAssets
                  ? ["All-time Views", `Likes in ${selectedRange}`, `Downloads in ${selectedRange}`]
                  : isLowestLikedAssets
                    ? ["All-time Views", `Likes in ${selectedRange}`, `Downloads in ${selectedRange}`]
                  : isMostFavoritedAssets
                    ? ["All-time Views", `Favorites in ${selectedRange}`, `Downloads in ${selectedRange}`]
              : isTrendingAssets
                ? ["Likes", "All-time Downloads", "Trending", "Trending Updated Date & Time (IST)", "Expires In (Days)"]
                : [])
          ],
          ...rows.map((asset) => [
            asset.assetName || "Untitled",
            asset.collection || "Unassigned",
            asset.contributor || "Unknown",
            formatAssetUploadDateTime(asset.uploadedAt),
            asset.status || "unknown",
            ...(isFeaturedManagement
              ? [
                asset.isFeatured ? "Yes" : "No",
                formatFeaturedDateTime(asset.featuredAt, asset.featuredAtIsLastUpdated)
              ]
              : isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets || isLowestLikedAssets
                ? [
                  formatNumber(asset.views),
                  formatNumber(asset.likes),
                  formatNumber(asset.downloads)
                ]
              : isMostFavoritedAssets
                ? [
                  formatNumber(asset.views),
                  formatNumber(asset.favorites),
                  formatNumber(asset.downloads)
                ]
              : isTrendingAssets
                ? [
                  formatNumber(asset.likes),
                  formatNumber(asset.downloads),
                  asset.isTrending ? "Yes" : "No",
                  formatTrendingDateTime(asset.trendingUpdatedAt),
                  formatTrendingExpiryDays(asset)
                ]
                : [])
          ])
        ];
        const csvCell = (value) => {
          const text = String(value ?? "");
          const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        };
        const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
        const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
        const link = document.createElement("a");
        link.href = objectUrl;
        const rangeFileLabel = filters.range === "custom"
          ? `${filters.startDate}-to-${filters.endDate}`
          : filters.range;
        link.download = `${inventoryPrefix}-${rangeFileLabel}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
        setAssetInventoryExportStatus("CSV download started.");
      } catch (exportError) {
        console.error("Failed to export asset inventory.", exportError);
        setAssetInventoryExportStatus("CSV export failed. Please try again.");
      } finally {
        setAssetInventoryExporting(false);
      }
    };

    return (
      <div className="gfx-analytics__customer-accounts-overlay gfx-analytics__asset-inventory-overlay" onClick={(event) => {
        if (event.target === event.currentTarget) closeAssetInventoryModal();
      }}>
        <section className="gfx-analytics__customer-accounts-modal gfx-analytics__asset-inventory-modal" role="dialog" aria-modal="true"         aria-labelledby="asset-inventory-modal-title">
          <header className="gfx-analytics__customer-accounts-header gfx-analytics__asset-inventory-header">
            <div className="gfx-analytics__asset-inventory-title">
              <span>Asset management</span>
              <h2 id="asset-inventory-modal-title">{inventoryTitle}</h2>
              <p className="gfx-analytics__asset-inventory-subtitle">
                {isTrendingAssets
                  ? assetInventoryTrendingFilter === "all"
                    ? "All currently live assets · all-time downloads"
                    : "Manually selected Trending assets · all-time downloads"
                  : isMostViewedAssets
                    ? `Currently live assets · ranked by views in ${selectedRange}`
                    : isMostDownloadedAssets
                      ? `Currently live assets · ranked by downloads in ${selectedRange}`
                      : isMostLikedAssets
                        ? `Currently live assets · ranked by likes in ${selectedRange}`
                        : isLowestLikedAssets
                          ? `Currently live assets · ranked by lowest likes in ${selectedRange} (minimum 1)`
                        : isMostFavoritedAssets
                          ? `Currently live assets · ranked by favorites in ${selectedRange}`
                        : isMostSharedAssets
                          ? `Currently live assets · ranked by shares in ${selectedRange}`
                    : <>
                    {isPublishedInventory
                      ? "Published assets during"
                      : isPendingInventory
                        ? "Pending assets during"
                        : isRejectedInventory
                          ? "Rejected assets during"
                          : isFeaturedManagement
                            ? `${assetInventoryFeatureFilter === "featured" ? "Featured" : "All"} assets during`
                            : "Uploads during"} {selectedRange}
                  </>}
                <strong>{formatNumber(assetInventoryTotal)} assets</strong>
              </p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions gfx-analytics__asset-inventory-actions">
              {isFeaturedManagement ? (
                <label className="gfx-analytics__asset-inventory-filter">
                  <span>Show</span>
                  <select
                    aria-label="Filter assets"
                    value={assetInventoryFeatureFilter}
                    onChange={(event) => {
                      setAssetInventoryFeatureFilter(event.target.value);
                      setAssetInventoryPage(1);
                    }}
                  >
                    <option value="all">All assets</option>
                    <option value="featured">Featured</option>
                  </select>
                </label>
              ) : null}
              {isTrendingAssets ? (
                <label className="gfx-analytics__asset-inventory-filter">
                  <span>Show</span>
                  <select
                    aria-label="Filter trending assets"
                    value={assetInventoryTrendingFilter}
                    onChange={(event) => {
                      setAssetInventoryTrendingFilter(event.target.value);
                      setAssetInventoryPage(1);
                    }}
                  >
                    <option value="all">All Assets</option>
                    <option value="trending">Trending</option>
                  </select>
                </label>
              ) : null}
              <label className="gfx-analytics__asset-inventory-search">
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <circle cx="8.75" cy="8.75" r="5.75" stroke="currentColor" strokeWidth="1.6" />
                  <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  aria-label={`Search ${isPublishedInventory ? "published " : isPendingInventory ? "pending " : isRejectedInventory ? "rejected " : ""}asset inventory`}
                  placeholder="Search asset, collection, contributor, status"
                  value={assetInventorySearch}
                  onChange={(event) => {
                    setAssetInventorySearch(event.target.value);
                    setAssetInventoryPage(1);
                  }}
                />
              </label>
              <button
                type="button"
                className="gfx-analytics__customer-accounts-export"
                aria-label={`Export ${inventoryTitle} as CSV`}
                title="Export CSV"
                onClick={exportCsv}
                disabled={assetInventoryLoading || Boolean(assetInventoryError) || !assetInventoryTotal || assetInventoryExporting}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button className="gfx-analytics__asset-inventory-close" ref={assetInventoryCloseButtonRef} type="button" aria-label={`Close ${inventoryTitle}`} onClick={closeAssetInventoryModal}>×</button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content">
            {assetInventoryLoading ? <p role="status">Loading asset inventory…</p> : null}
            {assetInventoryError ? <p role="alert">{assetInventoryError}</p> : null}
            {assetInventoryExportStatus ? <p role="status">{assetInventoryExportStatus}</p> : null}
            {assetInventoryUpdateStatus ? <p role="status">{assetInventoryUpdateStatus}</p> : null}
            {assetInventoryUpdateError ? <p role="alert">{assetInventoryUpdateError}</p> : null}
            {!assetInventoryLoading && !assetInventoryError ? (
              <>
                <div className="gfx-analytics__asset-inventory-toolbar">
                  <p className="gfx-analytics__customer-accounts-count gfx-analytics__asset-inventory-count">
                    Showing {assetInventory.length ? (assetInventoryPage - 1) * 20 + 1 : 0}–{Math.min(assetInventoryPage * 20, assetInventoryTotal)} of {formatNumber(assetInventoryTotal)} assets
                  </p>
                  {isTrendingAssets ? (
                    <form className="gfx-analytics__trending-settings" onSubmit={saveTrendingSettings}>
                      <select
                        aria-label="Automatic trending download window"
                        required
                        value={trendingSettingsDraft.downloadWindow}
                        disabled={trendingSettingsLoading || Boolean(trendingSettingsError) || trendingSettingsSaving || trendingSettingsClearing}
                        onChange={(event) => setTrendingSettingsDraft((current) => ({
                          ...current,
                          downloadWindow: event.target.value
                        }))}
                      >
                        <option value="" disabled>Select period</option>
                        {TRENDING_DOWNLOAD_WINDOWS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        aria-label="Minimum downloads"
                        title="Minimum downloads required for automatic trending"
                        placeholder="Min downloads"
                        min="1"
                        max="1000000"
                        step="1"
                        required
                        value={trendingSettingsDraft.minimumDownloads}
                        disabled={trendingSettingsLoading || Boolean(trendingSettingsError) || trendingSettingsSaving || trendingSettingsClearing}
                        onChange={(event) => setTrendingSettingsDraft((current) => ({
                          ...current,
                          minimumDownloads: event.target.value
                        }))}
                      />
                      <input
                        type="number"
                        aria-label="Trending expiry days"
                        title="Trending expiry in days, used for automatic and manual trending"
                        placeholder="Expiry days"
                        min="1"
                        max="3650"
                        step="1"
                        required
                        value={trendingSettingsDraft.expiryDays}
                        disabled={trendingSettingsLoading || Boolean(trendingSettingsError) || trendingSettingsSaving || trendingSettingsClearing}
                        onChange={(event) => setTrendingSettingsDraft((current) => ({
                          ...current,
                          expiryDays: event.target.value
                        }))}
                      />
                      <button
                        type="submit"
                        disabled={trendingSettingsLoading || Boolean(trendingSettingsError) || trendingSettingsSaving || trendingSettingsClearing}
                      >
                        {trendingSettingsSaving ? "Saving…" : "Save"}
                      </button>
                      <button
                        type="button"
                        className="gfx-analytics__trending-settings-clear"
                        aria-label="Clear trending settings fields"
                        title="Clear fields"
                        disabled={trendingSettingsLoading || Boolean(trendingSettingsError) || trendingSettingsSaving || trendingSettingsClearing}
                        aria-busy={trendingSettingsClearing}
                        onClick={clearTrendingSettings}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path d="m6 6 8 8M14 6l-8 8" />
                        </svg>
                      </button>
                      {trendingSettingsLoading ? <span role="status">Loading rules…</span> : null}
                      {trendingSettingsError ? <span role="alert">{trendingSettingsError}</span> : null}
                      {trendingSettingsStatus ? <span role="status">{trendingSettingsStatus}</span> : null}
                    </form>
                  ) : null}
                </div>
                <div
                  ref={assetInventoryTableScrollRef}
                  className={`gfx-analytics__customer-accounts-table-scroll gfx-analytics__asset-inventory-table-scroll${isFeaturedManagement ? " gfx-analytics__asset-inventory-table-scroll--feature-management" : isTrendingAssets ? " gfx-analytics__asset-inventory-table-scroll--trending" : isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets || isLowestLikedAssets || isMostFavoritedAssets || isMostSharedAssets ? " gfx-analytics__asset-inventory-table-scroll--most-viewed" : ""}`}
                >
                  <table aria-label={`${inventoryTitle} details`}>
                    <thead>
                      <tr>
                        <th scope="col">Sr No.</th>
                        {hasAssetEngagementColumns ? (
                          <th scope="col">Thumbnail</th>
                        ) : null}
                        {columns.map(renderSortableColumn)}
                        {isFeaturedManagement ? <th scope="col">Feature</th> : null}
                        {isFeaturedManagement ? (
                          [
                            { key: "likes", label: "Likes", className: "gfx-analytics__asset-inventory-metric-column" },
                            { key: "downloads", label: "Downloads", className: "gfx-analytics__asset-inventory-metric-column" }
                          ].map(renderSortableColumn)
                        ) : null}
                        {isFeaturedManagement ? <th scope="col">Featured / Last Updated Date &amp; Time (IST)</th> : null}
                        {isTrendingAssets ? <th scope="col">Manual / Auto</th> : null}
                        {isTrendingAssets ? <th scope="col">Trending Updated Date &amp; Time (IST)</th> : null}
                        {isTrendingAssets ? <th scope="col">Expires In (Days)</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {assetInventory.map((asset, index) => (
                        <tr key={asset.id}>
                          <td>{(assetInventoryPage - 1) * 20 + index + 1}</td>
                          {hasAssetEngagementColumns ? (
                            <td className="gfx-analytics__asset-inventory-thumbnail-cell">
                              <img
                                src={getAssetPreviewUrl(
                                  { id: asset.id, thumbnail_generated_at: asset.thumbnail_generated_at },
                                  { quality: 50, watermark: false, thumbnailOnly: true }
                                )}
                                alt={`${asset.assetName || "Untitled"} thumbnail`}
                                loading="lazy"
                                decoding="async"
                              />
                            </td>
                          ) : null}
                          <td>{asset.assetName || "Untitled"}</td>
                          <td>{asset.collection || "Unassigned"}</td>
                          <td>{asset.contributor || "Unknown"}</td>
                          <td>{formatAssetUploadDateTime(asset.uploadedAt)}</td>
                          <td><span className="gfx-analytics__asset-inventory-status">{asset.status || "unknown"}</span></td>
                          {isFeaturedManagement ? (
                            <>
                              <td className="gfx-analytics__asset-feature-cell">
                                <input
                                  className="gfx-analytics__asset-feature-checkbox"
                                  type="checkbox"
                                  aria-label={`Feature ${asset.assetName || "Untitled"}`}
                                  checked={Boolean(asset.isFeatured)}
                                  disabled={assetInventoryUpdatingIds.includes(Number(asset.id))}
                                  onChange={() => toggleFeaturedAsset(asset)}
                                />
                              </td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.likes)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.downloads)}</td>
                              <td>{formatFeaturedDateTime(asset.featuredAt, asset.featuredAtIsLastUpdated)}</td>
                            </>
                          ) : null}
                          {isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets || isLowestLikedAssets ? (
                            <>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.views)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.likes)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.downloads)}</td>
                            </>
                          ) : null}
                          {isMostFavoritedAssets ? (
                            <>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.views)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.favorites)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.downloads)}</td>
                            </>
                          ) : null}
                          {isMostSharedAssets ? (
                            <>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.views)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.shares)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.downloads)}</td>
                            </>
                          ) : null}
                          {isTrendingAssets ? (
                            <>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.likes)}</td>
                              <td className="gfx-analytics__asset-inventory-metric-cell">{formatNumber(asset.downloads)}</td>
                              <td className="gfx-analytics__asset-trending-cell">
                                <input
                                  className="gfx-analytics__asset-trending-checkbox"
                                  type="checkbox"
                                  aria-label={`Manually trend ${asset.assetName || "Untitled"}`}
                                  checked={Boolean(asset.isManualTrending ?? asset.isTrending)}
                                  disabled={assetInventoryUpdatingIds.includes(Number(asset.id))}
                                  onChange={() => toggleTrendingAsset(asset)}
                                />
                                {asset.isAutoTrending ? <span className="gfx-analytics__asset-auto-trending">Auto</span> : null}
                              </td>
                              <td>{formatTrendingDateTime(asset.trendingUpdatedAt)}</td>
                              <td>{formatTrendingExpiryDays(asset)}</td>
                            </>
                          ) : null}
                        </tr>
                      ))}
                      {!assetInventory.length ? (
                        <tr>
                          <td colSpan={isFeaturedManagement ? 11 : isTrendingAssets ? 12 : isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets || isLowestLikedAssets || isMostFavoritedAssets ? 10 : 6}>
                            {isLowestLikedAssets
                              ? "No live assets with at least one like match this search."
                              : isMostFavoritedAssets
                                ? "No live assets with recorded favorites match this search."
                              : isTrendingAssets || isMostViewedAssets || isMostDownloadedAssets || isMostLikedAssets
                                ? assetInventoryTrendingFilter === "all"
                                  ? "No live assets match this search."
                                  : "No trending assets match this search."
                                : `No ${isPublishedInventory ? "published " : isPendingInventory ? "pending " : isRejectedInventory ? "rejected " : ""}assets match this date range and search.`}
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={assetInventoryPage}
                  totalPages={assetInventoryTotalPages}
                  totalImages={assetInventoryTotal}
                  setCurrentPage={setAssetInventoryPage}
                  darkMode={isDarkMode}
                  totalLabel={isPublishedInventory ? "Published Assets" : isPendingInventory ? "Pending Assets" : isRejectedInventory ? "Rejected Assets" : isTrendingAssets ? assetInventoryTrendingFilter === "all" ? "Live Assets" : "Trending Assets" : isMostViewedAssets ? "Most Viewed Assets" : isMostDownloadedAssets ? "Most Downloaded Assets" : isMostLikedAssets ? "Most Liked Assets" : isLowestLikedAssets ? "Lowest Liked Assets" : isMostFavoritedAssets ? "Most Favorited Assets" : "Assets"}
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

  const renderPendingAssetsModal = () => {
    if (!isPendingAssetsModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const columns = [
      { key: "id", label: "ID", getValue: (asset) => Number(asset.id) },
      { key: "title", label: "Title", getValue: (asset) => asset.title || "Untitled" },
      { key: "filename", label: "Filename", getValue: (asset) => asset.filename || "Unknown" },
      { key: "collection", label: "Collection", getValue: (asset) => asset.collection || "Unassigned" },
      { key: "category", label: "Category", getValue: (asset) => asset.category || "Uncategorized" },
      { key: "username", label: "Contributor", getValue: (asset) => asset.username || "Unknown" },
      { key: "status", label: "Status", getValue: (asset) => asset.status || "pending" },
      { key: "uploadedAt", label: "Uploaded", getValue: (asset) => Date.parse(asset.uploadedAt || "") || 0 }
    ];
    const sortRows = (rows) => {
      const column = columns.find(({ key }) => key === pendingAssetsSort.key);
      if (!column) return rows;
      return [...rows].sort((first, second) => {
        const firstValue = column.getValue(first);
        const secondValue = column.getValue(second);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return pendingAssetsSort.direction === "ascending" ? comparison : -comparison;
      });
    };
    const toggleSort = (key) => setPendingAssetsSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
    const getPageParams = (page) => {
      const params = new URLSearchParams({ range: filters.range, page: String(page) });
      if (filters.range === "custom") {
        params.set("from", filters.startDate);
        params.set("to", filters.endDate);
      }
      if (pendingAssetsSearch.trim()) params.set("search", pendingAssetsSearch.trim());
      return params;
    };
    const getAssetUrl = (asset) => {
      const slug = String(asset.title || asset.filename || "asset")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "asset";
      return `/asset/${slug}-${asset.id}`;
    };
    const runPendingAssetAction = async (asset, action) => {
      if (pendingAssetActionId !== null) return;
      if (action === "delete" && !window.confirm(`Permanently delete "${asset.title || "this asset"}" (ID ${asset.id})? This cannot be undone.`)) return;

      setPendingAssetActionId(asset.id);
      setPendingAssetActionStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        if (action === "delete") {
          await axios.delete(`${API_BASE_URL}/images/${asset.id}`, { headers });
        } else {
          await axios.put(`${API_BASE_URL}/admin/${action}/${asset.id}`, {}, { headers });
        }
        setPendingAssets((current) => current.filter((row) => Number(row.id) !== Number(asset.id)));
        setPendingAssetsTotal((current) => Math.max(0, current - 1));
        setPendingAssetsTotalPages((current) => Math.max(1, Math.ceil(Math.max(0, pendingAssetsTotal - 1) / 20)));
        setAnalytics((current) => ({
          ...current,
          summary: {
            ...current.summary,
            pendingAssets: Math.max(0, Number(current.summary?.pendingAssets || 0) - 1)
          }
        }));
        setPendingAssetActionStatus(action === "approve"
          ? `Asset #${asset.id} approved.`
          : action === "reject"
            ? `Asset #${asset.id} rejected.`
            : `Asset #${asset.id} deleted.`);
      } catch (actionError) {
        console.error(`Failed to ${action} pending asset.`, actionError);
        setPendingAssetActionStatus(`Failed to ${action} asset #${asset.id}. Please try again.`);
      } finally {
        setPendingAssetActionId(null);
      }
    };
    const exportCsv = async () => {
      if (pendingAssetsLoading || pendingAssetsError || !pendingAssetsTotal || pendingAssetsExporting) return;
      setPendingAssetsExporting(true);
      setPendingAssetsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const rows = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const response = await axios.get(`${API_BASE_URL}/admin/analytics/pending-assets?${getPageParams(page).toString()}`, { headers });
          const data = response?.data;
          if (!Array.isArray(data?.assets) || !Number.isFinite(Number(data?.totalPages))) throw new Error("Invalid export response");
          totalPages = Math.max(1, Number(data.totalPages));
          rows.push(...data.assets);
          page += 1;
        }
        const csvRows = [
          ["Sr No.", "ID", "Title", "Filename", "Collection", "Category", "Contributor", "Status", "Uploaded"],
          ...sortRows(rows).map((asset, index) => [
            index + 1,
            asset.id,
            asset.title || "Untitled",
            asset.filename || "Unknown",
            asset.collection || "Unassigned",
            asset.category || "Uncategorized",
            asset.username || "Unknown",
            asset.status || "pending",
            formatSubscriberDate(asset.uploadedAt) || "Unknown"
          ])
        ];
        const csvCell = (value) => {
          const text = String(value ?? "");
          const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        };
        const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
        const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `pending-reviews-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
        setPendingAssetsExportStatus("CSV download started.");
      } catch (exportError) {
        setPendingAssetsExportStatus("CSV export failed. Please try again.");
      } finally {
        setPendingAssetsExporting(false);
      }
    };
    const sortedAssets = sortRows(pendingAssets);
    return (
      <div className="gfx-analytics__customer-accounts-overlay" onClick={(event) => {
        if (event.target === event.currentTarget) closePendingAssetsModal();
      }}>
        <section className="gfx-analytics__customer-accounts-modal gfx-analytics__new-contributors-modal" role="dialog" aria-modal="true" aria-labelledby="pending-assets-modal-title">
          <header className="gfx-analytics__customer-accounts-header">
            <div>
              <span>Review queue</span>
              <h2 id="pending-assets-modal-title">Pending Reviews details</h2>
              <p>Assets awaiting review during {selectedRange} · {formatNumber(pendingAssetsTotal)} asset(s)</p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions gfx-analytics__new-contributors-header-actions">
              <input className="gfx-analytics__new-contributors-search" type="search" aria-label="Search pending assets" placeholder="Search title, filename, collection, contributor" value={pendingAssetsSearch} onChange={(event) => {
                setPendingAssetsSearch(event.target.value);
                setPendingAssetsPage(1);
              }} />
              <button type="button" className="gfx-analytics__customer-accounts-export" aria-label="Export Pending Reviews table as CSV" title="Export CSV" onClick={exportCsv} disabled={pendingAssetsLoading || Boolean(pendingAssetsError) || !pendingAssetsTotal || pendingAssetsExporting}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button ref={pendingAssetsCloseButtonRef} type="button" aria-label="Close Pending Reviews details" onClick={closePendingAssetsModal}>×</button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content">
            {pendingAssetsLoading ? <p role="status">Loading pending reviews…</p> : null}
            {pendingAssetsError ? <p role="alert">{pendingAssetsError}</p> : null}
            {pendingAssetsExportStatus ? <p role="status">{pendingAssetsExportStatus}</p> : null}
            {pendingAssetActionStatus ? <p role="status">{pendingAssetActionStatus}</p> : null}
            {!pendingAssetsLoading && !pendingAssetsError ? (
              <>
                <p className="gfx-analytics__customer-accounts-count">Showing {pendingAssets.length ? (pendingAssetsPage - 1) * 20 + 1 : 0}–{Math.min(pendingAssetsPage * 20, pendingAssetsTotal)} of {formatNumber(pendingAssetsTotal)} assets</p>
                <div ref={pendingAssetsTableScrollRef} className="gfx-analytics__customer-accounts-table-scroll gfx-analytics__pending-review-table-scroll">
                  <table aria-label="Pending Reviews asset details">
                    <thead><tr>
                      <th scope="col">Sr No.</th>
                      {columns.map((column) => {
                        const active = pendingAssetsSort.key === column.key;
                        const nextDirection = active && pendingAssetsSort.direction === "ascending" ? "descending" : "ascending";
                        return <th scope="col" key={column.key} aria-sort={active ? pendingAssetsSort.direction : "none"}>
                          <button type="button" className="gfx-analytics__customer-accounts-sort" aria-label={`Sort by ${column.label} ${nextDirection}`} onClick={() => toggleSort(column.key)}>
                            <span>{column.label}</span><span aria-hidden="true">{active ? (pendingAssetsSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                          </button>
                        </th>;
                      })}
                      <th scope="col">View</th>
                      <th scope="col">Approve</th>
                      <th scope="col">Reject</th>
                      <th scope="col">Delete</th>
                    </tr></thead>
                    <tbody>
                      {sortedAssets.map((asset, index) => (
                        <tr key={asset.id}>
                          <td>{(pendingAssetsPage - 1) * 20 + index + 1}</td>
                          <td>{asset.id}</td>
                          <td>{asset.title || "Untitled"}</td>
                          <td>{asset.filename || "Unknown"}</td>
                          <td>{asset.collection || "Unassigned"}</td>
                          <td>{asset.category || "Uncategorized"}</td>
                          <td>{asset.username || "Unknown"}</td>
                          <td>{asset.status || "pending"}</td>
                          <td>{formatSubscriberDate(asset.uploadedAt) || "Unknown"}</td>
                          <td>
                            <a
                              href={getAssetUrl(asset)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`View asset ${asset.id}`}
                              className="gfx-analytics__pending-review-action gfx-analytics__pending-review-action--view"
                            >
                              View
                            </a>
                          </td>
                          <td>
                            <button type="button" className="gfx-analytics__pending-review-action gfx-analytics__pending-review-action--approve" aria-label={`Approve asset ${asset.id}`} disabled={pendingAssetActionId !== null} onClick={() => runPendingAssetAction(asset, "approve")}>Approve</button>
                          </td>
                          <td>
                            <button type="button" className="gfx-analytics__pending-review-action gfx-analytics__pending-review-action--reject" aria-label={`Reject asset ${asset.id}`} disabled={pendingAssetActionId !== null} onClick={() => runPendingAssetAction(asset, "reject")}>Reject</button>
                          </td>
                          <td>
                            <button type="button" className="gfx-analytics__pending-review-action gfx-analytics__pending-review-action--delete" aria-label={`Delete asset ${asset.id}`} disabled={pendingAssetActionId !== null} onClick={() => runPendingAssetAction(asset, "delete")}>Delete</button>
                          </td>
                        </tr>
                      ))}
                      {!pendingAssets.length ? <tr><td colSpan={13}>No pending assets match this date range and search.</td></tr> : null}
                    </tbody>
                  </table>
                </div>
                <Pagination currentPage={pendingAssetsPage} totalPages={pendingAssetsTotalPages} totalImages={pendingAssetsTotal} setCurrentPage={setPendingAssetsPage} darkMode={isDarkMode} totalLabel="Pending Reviews" scrollToTop={false} className="gfx-analytics__customer-accounts-pagination" />
              </>
            ) : null}
          </div>
        </section>
      </div>
    );
  };

  const renderContributorDownloadsModal = () => {
    if (!isContributorDownloadsModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const previousMap = new Map(
      (analytics.previousDownloadContributorBreakdown || []).map((row) => [
        String(row.name || "").trim(),
        Number(row.value || 0)
      ])
    );
    const normalizedSearch = contributorDownloadsSearch.trim().toLocaleLowerCase();
    const rows = (analytics.downloadContributorBreakdown || [])
      .map((row, index) => {
        const currentDownloads = Number(row.value || 0);
        const previousDownloads = previousMap.get(String(row.name || "").trim()) ?? 0;
        const growth = previousDownloads > 0
          ? ((currentDownloads - previousDownloads) / previousDownloads) * 100
          : currentDownloads > 0 ? 100 : 0;
        return {
          name: row.name || "Unknown",
          downloads: currentDownloads,
          previousDownloads,
          growth,
          orders: Number(row.orders || 0),
          position: index + 1
        };
      })
      .filter((row) => row.name.toLocaleLowerCase().includes(normalizedSearch));
    const columns = [
      { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
      { key: "name", label: "Contributor", ariaLabel: "contributor", align: "left" },
      { key: "downloads", label: "Downloads", ariaLabel: "downloads", align: "right" },
      { key: "previousDownloads", label: "Previous downloads", ariaLabel: "previous downloads", align: "right" },
      { key: "growth", label: "Growth / De-growth", ariaLabel: "growth or de-growth", align: "right" },
      { key: "orders", label: "Ordered assets", ariaLabel: "ordered assets", align: "right" }
    ];
    const sortedRows = [...rows].sort((first, second) => {
      const firstValue = first[contributorDownloadsSort.key];
      const secondValue = second[contributorDownloadsSort.key];
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return contributorDownloadsSort.direction === "ascending" ? comparison : -comparison;
    });
    const contributorDownloadTotals = rows.reduce((totals, row) => ({
      downloads: totals.downloads + row.downloads,
      previousDownloads: totals.previousDownloads + row.previousDownloads,
      orders: totals.orders + row.orders
    }), { downloads: 0, previousDownloads: 0, orders: 0 });
    contributorDownloadTotals.growth = contributorDownloadTotals.previousDownloads > 0
      ? ((contributorDownloadTotals.downloads - contributorDownloadTotals.previousDownloads) / contributorDownloadTotals.previousDownloads) * 100
      : contributorDownloadTotals.downloads > 0 ? 100 : 0;
    const toggleSort = (key) => {
      setContributorDownloadsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportContributorDownloadsCsv = () => {
      if (!sortedRows.length) return;
      const csvRows = [
        ["Sr No.", "Contributor", "Downloads", "Previous downloads", "Growth / De-growth", "Ordered assets"],
        ...sortedRows.map((row, index) => [
          index + 1,
          row.name,
          row.downloads,
          row.previousDownloads,
          `${row.growth.toFixed(2)}%`,
          row.orders
        ]),
        ["", "Total", contributorDownloadTotals.downloads, contributorDownloadTotals.previousDownloads, `${contributorDownloadTotals.growth.toFixed(2)}%`, contributorDownloadTotals.orders]
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `contributor-downloads-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        role="presentation"
        onClick={(event) => {
        if (event.target === event.currentTarget) closeContributorDownloadsModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          className="gfx-analytics__category-revenue-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contributor-downloads-modal-title"
          style={{ width: "min(920px, 100%)", maxHeight: "min(760px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div className="gfx-analytics__category-revenue-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">Download insights</span>
              <div id="contributor-downloads-modal-title" className="gfx-analytics__category-revenue-title">Downloads by Contributor</div>
              <div className="gfx-analytics__category-revenue-subtitle">Contributor asset activity for {selectedRange.toLowerCase()}.</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <input type="search" value={contributorDownloadsSearch} onChange={(event) => setContributorDownloadsSearch(event.target.value)} placeholder="Search contributor" aria-label="Search contributors by username"
                style={{ height: "36px", border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "0 10px", background: theme.surface, color: theme.text }} />
              <button
                className="gfx-analytics__category-revenue-export"
                type="button"
                aria-label="Export Contributor Downloads table as CSV"
                title="Export CSV"
                onClick={exportContributorDownloadsCsv}
                disabled={!rows.length}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button ref={contributorDownloadsCloseButtonRef} type="button" aria-label="Close contributor downloads details" onClick={closeContributorDownloadsModal}
                style={{ width: "36px", height: "36px", border: `1px solid ${theme.border}`, borderRadius: "50%", background: theme.surface, color: theme.text, cursor: "pointer" }}>×</button>
            </div>
          </div>
          <div style={{ overflow: "auto", padding: "20px 24px" }}>
            <table aria-label="Contributor downloads and order details" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {columns.map((column) => {
                    const isSorted = contributorDownloadsSort.key === column.key;
                    const nextDirection = isSorted && contributorDownloadsSort.direction === "ascending" ? "descending" : "ascending";
                    return (
                      <th key={column.key} scope="col" aria-sort={isSorted ? contributorDownloadsSort.direction : "none"} style={{ textAlign: column.align, padding: "10px", borderBottom: `1px solid ${theme.border}` }}>
                        <button
                          className="gfx-analytics__active-subscribers-sort"
                          type="button"
                          aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`}
                          onClick={() => toggleSort(column.key)}
                        >
                          <span>{column.label}</span>
                          <span aria-hidden="true">{isSorted ? (contributorDownloadsSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row, index) => (
                  <tr key={row.name}>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "center", fontWeight: 700 }}>{index + 1}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}` }}>{row.name}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.downloads)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.previousDownloads)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right", color: row.growth > 0 ? "#16a34a" : row.growth < 0 ? "#dc2626" : theme.muted }}>
                      {row.growth > 0 ? "↑ " : row.growth < 0 ? "↓ " : "→ "}{Math.abs(row.growth).toFixed(2)}%
                    </td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(row.orders)}</td>
                  </tr>
                ))}
                {!rows.length ? (
                  <tr><td colSpan={columns.length} style={{ padding: "20px", textAlign: "center", color: theme.muted }}>No contributor download data for the selected filters.</td></tr>
                ) : null}
              </tbody>
              {rows.length ? (
                <tfoot>
                  <tr>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "center", fontWeight: 750 }}>—</td>
                    <th scope="row" style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "left", fontWeight: 750 }}>Total</th>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(contributorDownloadTotals.downloads)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(contributorDownloadTotals.previousDownloads)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750, color: contributorDownloadTotals.growth > 0 ? "#16a34a" : contributorDownloadTotals.growth < 0 ? "#dc2626" : theme.muted }}>
                      {contributorDownloadTotals.growth > 0 ? "↑ " : contributorDownloadTotals.growth < 0 ? "↓ " : "→ "}{Math.abs(contributorDownloadTotals.growth).toFixed(2)}%
                    </td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(contributorDownloadTotals.orders)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>
      </div>
    );
  };

  const renderAssetOrderDownloadsModal = () => {
    if (!isAssetOrderDownloadsModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const assetRowsById = new Map();
    (analytics.assetOrderDownloadBreakdown || []).forEach((asset) => {
      const assetId = String(asset.asset_id || "");
      assetRowsById.set(assetId, {
        assetId,
        name: asset.name || "Untitled",
        orders: Number(asset.orders || 0),
        downloads: Number(asset.downloads || 0),
        previousOrders: 0,
        previousDownloads: 0
      });
    });
    (analytics.previousAssetOrderDownloadBreakdown || []).forEach((asset) => {
      const assetId = String(asset.asset_id || "");
      const existing = assetRowsById.get(assetId) || {
        assetId,
        name: asset.name || "Untitled",
        orders: 0,
        downloads: 0,
        previousOrders: 0,
        previousDownloads: 0
      };
      existing.previousOrders = Number(asset.orders || 0);
      existing.previousDownloads = Number(asset.downloads || 0);
      assetRowsById.set(assetId, existing);
    });
    const hasPreviousPeriod = hasComparableSalesRange;
    const getGrowth = (current, previous) => previous > 0
      ? ((current - previous) / previous) * 100
      : current > 0 ? 100 : 0;
    const normalizedSearch = assetOrderDownloadsSearch.trim().toLocaleLowerCase();
    const rows = [...assetRowsById.values()]
      .map((asset) => ({
        ...asset,
        previousOrders: hasPreviousPeriod ? asset.previousOrders : null,
        previousDownloads: hasPreviousPeriod ? asset.previousDownloads : null,
        orderGrowth: hasPreviousPeriod ? getGrowth(asset.orders, asset.previousOrders) : null,
        downloadGrowth: hasPreviousPeriod ? getGrowth(asset.downloads, asset.previousDownloads) : null
      }))
      .filter((asset) => (
        asset.orders > 0 ||
        asset.downloads > 0 ||
        (hasPreviousPeriod && (asset.previousOrders > 0 || asset.previousDownloads > 0))
      ))
      .filter((asset) => (
        asset.name.toLocaleLowerCase().includes(normalizedSearch) ||
        asset.assetId.toLocaleLowerCase().includes(normalizedSearch)
      ))
      .map((asset, index) => ({ ...asset, position: index + 1 }));
    const columns = [
      { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
      { key: "name", label: "Asset", ariaLabel: "asset", align: "left" },
      { key: "assetId", label: "Asset ID", ariaLabel: "asset ID", align: "left" },
      { key: "orders", label: "Orders", ariaLabel: "orders", align: "right" },
      { key: "previousOrders", label: "Previous orders", ariaLabel: "previous orders", align: "right" },
      { key: "orderGrowth", label: "Order growth / de-growth", ariaLabel: "order growth or de-growth", align: "right" },
      { key: "downloads", label: "Downloads", ariaLabel: "downloads", align: "right" },
      { key: "previousDownloads", label: "Previous downloads", ariaLabel: "previous downloads", align: "right" },
      { key: "downloadGrowth", label: "Download growth / de-growth", ariaLabel: "download growth or de-growth", align: "right" }
    ];
    const sortedRows = [...rows].sort((first, second) => {
      const firstValue = first[assetOrderDownloadsSort.key];
      const secondValue = second[assetOrderDownloadsSort.key];
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : (firstValue ?? Number.NEGATIVE_INFINITY) - (secondValue ?? Number.NEGATIVE_INFINITY);
      return assetOrderDownloadsSort.direction === "ascending" ? comparison : -comparison;
    });
    const totals = rows.reduce((result, asset) => ({
      orders: result.orders,
      previousOrders: hasPreviousPeriod ? result.previousOrders + asset.previousOrders : null,
      downloads: result.downloads + asset.downloads,
      previousDownloads: hasPreviousPeriod ? result.previousDownloads + asset.previousDownloads : null
    }), {
      orders: Number(summary.completedOrders || 0),
      previousOrders: hasPreviousPeriod ? 0 : null,
      downloads: 0,
      previousDownloads: hasPreviousPeriod ? 0 : null
    });
    const totalsOrderGrowth = hasPreviousPeriod ? getGrowth(totals.orders, totals.previousOrders) : null;
    const totalsDownloadGrowth = hasPreviousPeriod ? getGrowth(totals.downloads, totals.previousDownloads) : null;
    const formatGrowth = (growth) => growth === null
      ? "N/A"
      : `${growth > 0 ? "↑ " : growth < 0 ? "↓ " : "→ "}${Math.abs(growth).toFixed(2)}%`;
    const growthColor = (growth) => growth === null
      ? theme.muted
      : growth > 0 ? "#16a34a" : growth < 0 ? "#dc2626" : theme.muted;
    const toggleSort = (key) => {
      setAssetOrderDownloadsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportAssetOrderDownloadsCsv = () => {
      if (!sortedRows.length) return;
      const csvRows = [
        ["Sr No.", "Asset", "Asset ID", "Orders", "Previous orders", "Order growth / de-growth", "Downloads", "Previous downloads", "Download growth / de-growth"],
        ...sortedRows.map((asset, index) => [
          index + 1,
          asset.name,
          asset.assetId,
          asset.orders,
          asset.previousOrders === null ? "N/A" : asset.previousOrders,
          asset.orderGrowth === null ? "N/A" : `${asset.orderGrowth.toFixed(2)}%`,
          asset.downloads,
          asset.previousDownloads === null ? "N/A" : asset.previousDownloads,
          asset.downloadGrowth === null ? "N/A" : `${asset.downloadGrowth.toFixed(2)}%`
        ]),
        [
          "",
          "Total",
          "",
          totals.orders,
          totals.previousOrders === null ? "N/A" : totals.previousOrders,
          totalsOrderGrowth === null ? "N/A" : `${totalsOrderGrowth.toFixed(2)}%`,
          totals.downloads,
          totals.previousDownloads === null ? "N/A" : totals.previousDownloads,
          totalsDownloadGrowth === null ? "N/A" : `${totalsDownloadGrowth.toFixed(2)}%`
        ]
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `asset-orders-downloads-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div
        className="gfx-analytics__category-revenue-overlay"
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeAssetOrderDownloadsModal();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.62)", backdropFilter: "blur(7px)" }}
      >
        <section
          className="gfx-analytics__category-revenue-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="asset-order-downloads-modal-title"
          style={{ width: "min(1100px, 100%)", maxHeight: "min(760px, calc(100vh - 40px))", overflow: "hidden", borderRadius: "22px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text, boxShadow: "0 32px 100px rgba(15, 23, 42, 0.34)", display: "flex", flexDirection: "column" }}
        >
          <div className="gfx-analytics__category-revenue-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">Asset activity</span>
              <div id="asset-order-downloads-modal-title" className="gfx-analytics__category-revenue-title">Orders &amp; Downloads by Asset</div>
              <div className="gfx-analytics__category-revenue-subtitle">Order and download activity for {selectedRange.toLowerCase()}.</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <input
                type="search"
                value={assetOrderDownloadsSearch}
                onChange={(event) => setAssetOrderDownloadsSearch(event.target.value)}
                placeholder="Search asset or ID"
                aria-label="Search assets by name or ID"
                style={{ height: "36px", border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "0 10px", background: theme.surface, color: theme.text }}
              />
              <button
                className="gfx-analytics__category-revenue-export"
                type="button"
                aria-label="Export asset orders and downloads table as CSV"
                title="Export CSV"
                onClick={exportAssetOrderDownloadsCsv}
                disabled={!rows.length}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={assetOrderDownloadsCloseButtonRef}
                type="button"
                aria-label="Close asset orders and downloads details"
                onClick={closeAssetOrderDownloadsModal}
                style={{ width: "36px", height: "36px", border: `1px solid ${theme.border}`, borderRadius: "50%", background: theme.surface, color: theme.text, cursor: "pointer" }}
              >×</button>
            </div>
          </div>
          <div style={{ overflow: "auto", padding: "20px 24px" }}>
            <table aria-label="Asset order and download details" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {columns.map((column) => {
                    const isSorted = assetOrderDownloadsSort.key === column.key;
                    const nextDirection = isSorted && assetOrderDownloadsSort.direction === "ascending" ? "descending" : "ascending";
                    return (
                      <th key={column.key} scope="col" aria-sort={isSorted ? assetOrderDownloadsSort.direction : "none"} style={{ textAlign: column.align, padding: "10px", borderBottom: `1px solid ${theme.border}` }}>
                        <button
                          className="gfx-analytics__active-subscribers-sort"
                          type="button"
                          aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`}
                          onClick={() => toggleSort(column.key)}
                        >
                          <span>{column.label}</span>
                          <span aria-hidden="true">{isSorted ? (assetOrderDownloadsSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((asset, index) => (
                  <tr key={asset.assetId || asset.name}>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "center", fontWeight: 700 }}>{index + 1}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}` }}>{asset.name}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}` }}>{asset.assetId || "—"}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(asset.orders)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{asset.previousOrders === null ? "N/A" : formatNumber(asset.previousOrders)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right", color: growthColor(asset.orderGrowth) }}>{formatGrowth(asset.orderGrowth)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(asset.downloads)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{asset.previousDownloads === null ? "N/A" : formatNumber(asset.previousDownloads)}</td>
                    <td style={{ padding: "12px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right", color: growthColor(asset.downloadGrowth) }}>{formatGrowth(asset.downloadGrowth)}</td>
                  </tr>
                ))}
                {!rows.length ? (
                  <tr><td colSpan={columns.length} style={{ padding: "20px", textAlign: "center", color: theme.muted }}>No asset order or download data for the selected filters.</td></tr>
                ) : null}
              </tbody>
              {rows.length ? (
                <tfoot>
                  <tr>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "center", fontWeight: 750 }}>—</td>
                    <th scope="row" style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "left", fontWeight: 750 }}>Total</th>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}` }}>—</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(totals.orders)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{totals.previousOrders === null ? "N/A" : formatNumber(totals.previousOrders)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750, color: growthColor(totalsOrderGrowth) }}>{formatGrowth(totalsOrderGrowth)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{formatNumber(totals.downloads)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>{totals.previousDownloads === null ? "N/A" : formatNumber(totals.previousDownloads)}</td>
                    <td style={{ padding: "12px 10px", borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750, color: growthColor(totalsDownloadGrowth) }}>{formatGrowth(totalsDownloadGrowth)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>
      </div>
    );
  };

  const renderBestPerformingContributorsModal = (mode = "best") => {
    const isLowest = mode === "lowest";
    const isModalOpen = isLowest
      ? isLowestPerformingContributorsModalOpen
      : isBestPerformingContributorsModalOpen;
    if (!isModalOpen) return null;
    const modalTitle = isLowest ? "Lowest Performing Contributors" : "Best Performing Contributors";
    const modalEyebrow = isLowest ? "Contributor performance" : "Contributor performance";
    const modalDescription = isLowest
      ? "Minimum completed/paid orders · zero orders excluded"
      : "Revenue, order and download activity";
    const searchValue = isLowest
      ? lowestPerformingContributorsSearch
      : bestPerformingContributorsSearch;
    const setSearchValue = isLowest
      ? setLowestPerformingContributorsSearch
      : setBestPerformingContributorsSearch;
    const sortValue = isLowest
      ? lowestPerformingContributorsSort
      : bestPerformingContributorsSort;
    const setSortValue = isLowest
      ? setLowestPerformingContributorsSort
      : setBestPerformingContributorsSort;
    const closeModal = isLowest
      ? closeLowestPerformingContributorsModal
      : closeBestPerformingContributorsModal;
    const closeButtonRef = isLowest
      ? lowestPerformingContributorsCloseButtonRef
      : bestPerformingContributorsCloseButtonRef;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const aggregateRows = (rows, valueKey) => (rows || []).reduce((totals, row) => {
      const name = String(row?.name || "").trim();
      if (!name) return totals;
      totals.set(name, (totals.get(name) || 0) + Number(row[valueKey] || 0));
      return totals;
    }, new Map());
    const aggregateCurrencyRows = (rows) => (rows || []).reduce((totals, row) => {
      const name = String(row?.name || "").trim();
      const code = String(row?.currency || "").trim().toUpperCase();
      if (!name || !/^[A-Z]{3}$/.test(code)) return totals;
      const currencyTotals = totals.get(name) || new Map();
      currencyTotals.set(code, (currencyTotals.get(code) || 0) + Number(row.revenue || 0));
      totals.set(name, currencyTotals);
      return totals;
    }, new Map());
    const sumCurrencyMap = (currencyMap) => [...(currencyMap || new Map()).values()]
      .reduce((total, amount) => total + Number(amount || 0), 0);
    const currentCompanyRevenueByCurrency = aggregateCurrencyRows(
      analytics.contributorPerformanceCurrencyBreakdown
    );
    const previousCompanyRevenueByCurrency = aggregateCurrencyRows(
      salesComparison?.previousContributorPerformanceCurrencyBreakdown
    );
    const currentRevenue = new Map([...currentCompanyRevenueByCurrency]
      .map(([name, currencyMap]) => [name, sumCurrencyMap(currencyMap)]));
    const previousRevenue = new Map([...previousCompanyRevenueByCurrency]
      .map(([name, currencyMap]) => [name, sumCurrencyMap(currencyMap)]));
    const currentPerformance = new Map((analytics.contributorPerformanceBreakdown || []).map((row) => [
      String(row.name || "").trim(),
      {
        uploads: Number(row.uploads || 0),
        orders: Number(row.orders || 0)
      }
    ]));
    const previousPerformance = new Map((salesComparison?.previousContributorPerformanceBreakdown || []).map((row) => [
      String(row.name || "").trim(),
      {
        uploads: Number(row.uploads || 0),
        orders: Number(row.orders || 0)
      }
    ]));
    const currentOrders = aggregateRows(analytics.contributorCurrencyBreakdown, "orders");
    const currentDownloads = aggregateRows(analytics.downloadContributorBreakdown, "value");
    const previousOrders = aggregateRows(salesComparison?.previousContributorCurrencyBreakdown, "orders");
    const previousDownloads = aggregateRows(analytics.previousDownloadContributorBreakdown, "value");
    const names = isLowest
      ? [...new Set([
        ...currentPerformance.keys(),
        ...previousPerformance.keys(),
        ...currentDownloads.keys(),
        ...previousDownloads.keys()
      ])]
      : [...new Set([
        ...currentRevenue.keys(),
        ...currentOrders.keys(),
        ...currentDownloads.keys(),
        ...previousRevenue.keys(),
        ...previousOrders.keys(),
        ...previousDownloads.keys()
      ])];
    const hasPreviousPeriod = hasComparableSalesRange;
    const contributorCommissionRate = Number(analytics.contributorCommissionPercentage || 0) / 100;
    const applyCommission = (currencyMap) => new Map([...currencyMap]
      .map(([code, amount]) => [code, amount * contributorCommissionRate]));
    const formatCurrencyMap = (currencyMap) => [...currencyMap]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([code, amount]) => formatCurrencyByCode(amount, code, "narrowSymbol"))
      .join(" · ") || "—";
    const getGrowth = (current, previous) => previous > 0
      ? ((current - previous) / previous) * 100
      : current > 0 ? 100 : 0;
    const normalizedSearch = searchValue.trim().toLocaleLowerCase();
    const rows = names
      .map((name) => {
        if (isLowest) {
          const current = currentPerformance.get(name) || { uploads: 0, orders: 0 };
          const previous = previousPerformance.get(name) || { uploads: 0, orders: 0 };
          const downloads = currentDownloads.get(name) || 0;
          const priorDownloads = previousDownloads.get(name) || 0;
          return {
            name,
            uploads: current.uploads,
            orders: current.orders,
            previousUploads: hasPreviousPeriod ? previous.uploads : null,
            previousOrders: hasPreviousPeriod ? previous.orders : null,
            orderGrowth: hasPreviousPeriod ? getGrowth(current.orders, previous.orders) : null,
            downloads,
            previousDownloads: hasPreviousPeriod ? priorDownloads : null,
            downloadGrowth: hasPreviousPeriod ? getGrowth(downloads, priorDownloads) : null
          };
        }
        const revenue = currentRevenue.get(name) || 0;
        const companyRevenueByCurrency = currentCompanyRevenueByCurrency.get(name) || new Map();
        const priorCompanyRevenueByCurrency = previousCompanyRevenueByCurrency.get(name) || new Map();
        const contributorShareByCurrency = applyCommission(companyRevenueByCurrency);
        const priorContributorShareByCurrency = applyCommission(priorCompanyRevenueByCurrency);
        const orders = currentOrders.get(name) || 0;
        const downloads = currentDownloads.get(name) || 0;
        const priorRevenue = previousRevenue.get(name) || 0;
        const priorOrders = previousOrders.get(name) || 0;
        const priorDownloads = previousDownloads.get(name) || 0;
        return {
          name,
          revenue,
          contributorShare: sumCurrencyMap(contributorShareByCurrency),
          companyRevenueByCurrency,
          contributorShareByCurrency,
          previousRevenue: hasPreviousPeriod ? priorRevenue : null,
          previousContributorShare: hasPreviousPeriod
            ? sumCurrencyMap(priorContributorShareByCurrency)
            : null,
          previousCompanyRevenueByCurrency: hasPreviousPeriod ? priorCompanyRevenueByCurrency : null,
          previousContributorShareByCurrency: hasPreviousPeriod ? priorContributorShareByCurrency : null,
          revenueGrowth: hasPreviousPeriod ? getGrowth(revenue, priorRevenue) : null,
          contributorShareGrowth: hasPreviousPeriod
            ? getGrowth(sumCurrencyMap(contributorShareByCurrency), sumCurrencyMap(priorContributorShareByCurrency))
            : null,
          orders,
          previousOrders: hasPreviousPeriod ? priorOrders : null,
          orderGrowth: hasPreviousPeriod ? getGrowth(orders, priorOrders) : null,
          downloads,
          previousDownloads: hasPreviousPeriod ? priorDownloads : null,
          downloadGrowth: hasPreviousPeriod ? getGrowth(downloads, priorDownloads) : null
        };
      })
      .filter((row) => (
        isLowest
          ? row.orders > 0
          : (
            row.revenue > 0 ||
            row.orders > 0 ||
            row.downloads > 0 ||
            (hasPreviousPeriod && (
              row.previousRevenue > 0 ||
              row.previousOrders > 0 ||
              row.previousDownloads > 0
            ))
          )
      ))
      .filter((row) => row.name.toLocaleLowerCase().includes(normalizedSearch));
    const columns = isLowest
      ? [
        { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
        { key: "name", label: "Contributor", ariaLabel: "contributor", align: "left" },
        { key: "uploads", label: "Uploads", ariaLabel: "uploads", align: "right" },
        { key: "orders", label: "Orders", ariaLabel: "orders", align: "right" },
        { key: "previousOrders", label: "Previous orders", ariaLabel: "previous orders", align: "right" },
        { key: "orderGrowth", label: "Order growth / de-growth", ariaLabel: "order growth or de-growth", align: "right" },
        { key: "downloads", label: "Downloads", ariaLabel: "downloads", align: "right" },
        { key: "previousDownloads", label: "Previous downloads", ariaLabel: "previous downloads", align: "right" },
        { key: "downloadGrowth", label: "Download growth / de-growth", ariaLabel: "download growth or de-growth", align: "right" }
      ]
      : [
        { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
        { key: "name", label: "Contributor", ariaLabel: "contributor", align: "left" },
        { key: "revenue", label: "Company Revenue", ariaLabel: "company revenue", align: "right" },
        { key: "previousRevenue", label: "Previous company revenue", ariaLabel: "previous company revenue", align: "right" },
        { key: "revenueGrowth", label: "Company revenue growth / de-growth", ariaLabel: "company revenue growth or de-growth", align: "right" },
        { key: "contributorShare", label: "Contributor Share", ariaLabel: "contributor share", align: "right" },
        { key: "previousContributorShare", label: "Previous contributor share", ariaLabel: "previous contributor share", align: "right" },
        { key: "contributorShareGrowth", label: "Contributor share growth / de-growth", ariaLabel: "contributor share growth or de-growth", align: "right" },
        { key: "orders", label: "Orders", ariaLabel: "orders", align: "right" },
        { key: "previousOrders", label: "Previous orders", ariaLabel: "previous orders", align: "right" },
        { key: "orderGrowth", label: "Order growth / de-growth", ariaLabel: "order growth or de-growth", align: "right" },
        { key: "downloads", label: "Downloads", ariaLabel: "downloads", align: "right" },
        { key: "previousDownloads", label: "Previous downloads", ariaLabel: "previous downloads", align: "right" },
        { key: "downloadGrowth", label: "Download growth / de-growth", ariaLabel: "download growth or de-growth", align: "right" }
      ];
    const sortedRows = [...rows].sort((first, second) => {
      const firstValue = first[sortValue.key];
      const secondValue = second[sortValue.key];
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : (firstValue ?? Number.NEGATIVE_INFINITY) - (secondValue ?? Number.NEGATIVE_INFINITY);
      return sortValue.direction === "ascending" ? comparison : -comparison;
    }).map((row, index) => ({ ...row, position: index + 1 }));
    const topContributor = sortedRows[0] || null;
    const totals = rows.reduce((result, row) => ({
      uploads: result.uploads + (row.uploads || 0),
      previousUploads: hasPreviousPeriod ? result.previousUploads + (row.previousUploads || 0) : null,
      revenue: result.revenue + (row.revenue || 0),
      previousRevenue: hasPreviousPeriod ? result.previousRevenue + (row.previousRevenue || 0) : null,
      orders: result.orders + (row.orders || 0),
      previousOrders: hasPreviousPeriod ? result.previousOrders + (row.previousOrders || 0) : null,
      downloads: result.downloads + (row.downloads || 0),
      previousDownloads: hasPreviousPeriod ? result.previousDownloads + (row.previousDownloads || 0) : null
    }), {
      uploads: 0,
      previousUploads: hasPreviousPeriod ? 0 : null,
      revenue: 0,
      previousRevenue: hasPreviousPeriod ? 0 : null,
      orders: 0,
      previousOrders: hasPreviousPeriod ? 0 : null,
      downloads: 0,
      previousDownloads: hasPreviousPeriod ? 0 : null
    });
    const revenueGrowth = hasPreviousPeriod ? getGrowth(totals.revenue, totals.previousRevenue) : null;
    const totalsCompanyRevenueByCurrency = isLowest
      ? new Map()
      : rows.reduce((totalsMap, row) => {
        row.companyRevenueByCurrency.forEach((amount, code) => {
          totalsMap.set(code, (totalsMap.get(code) || 0) + amount);
        });
        return totalsMap;
      }, new Map());
    const totalsPreviousCompanyRevenueByCurrency = hasPreviousPeriod && !isLowest
      ? rows.reduce((totalsMap, row) => {
        row.previousCompanyRevenueByCurrency.forEach((amount, code) => {
          totalsMap.set(code, (totalsMap.get(code) || 0) + amount);
        });
        return totalsMap;
      }, new Map())
      : null;
    const totalsContributorShareByCurrency = applyCommission(totalsCompanyRevenueByCurrency);
    const totalsPreviousContributorShareByCurrency = hasPreviousPeriod && !isLowest
      ? applyCommission(totalsPreviousCompanyRevenueByCurrency)
      : null;
    const contributorShareGrowth = hasPreviousPeriod
      ? getGrowth(
        sumCurrencyMap(totalsContributorShareByCurrency),
        sumCurrencyMap(totalsPreviousContributorShareByCurrency)
      )
      : null;
    const orderGrowth = hasPreviousPeriod ? getGrowth(totals.orders, totals.previousOrders) : null;
    const downloadGrowth = hasPreviousPeriod ? getGrowth(totals.downloads, totals.previousDownloads) : null;
    const formatGrowth = (growth) => growth === null
      ? "N/A"
      : `${growth > 0 ? "↑ " : growth < 0 ? "↓ " : "→ "}${Math.abs(growth).toFixed(2)}%`;
    const growthColor = (growth) => growth === null
      ? theme.muted
      : growth > 0 ? "#16a34a" : growth < 0 ? "#dc2626" : theme.muted;
    const toggleSort = (key) => {
      setSortValue((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportCsv = () => {
      if (!sortedRows.length) return;
      const csvRows = isLowest
        ? [
          ["Sr No.", "Contributor", "Uploads", "Orders", "Previous orders", "Order growth / de-growth", "Downloads", "Previous downloads", "Download growth / de-growth"],
          ...sortedRows.map((row) => [
            row.position,
            row.name,
            row.uploads,
            row.orders,
            row.previousOrders === null ? "N/A" : row.previousOrders,
            row.orderGrowth === null ? "N/A" : `${row.orderGrowth.toFixed(2)}%`,
            row.downloads,
            row.previousDownloads === null ? "N/A" : row.previousDownloads,
            row.downloadGrowth === null ? "N/A" : `${row.downloadGrowth.toFixed(2)}%`
          ]),
          [
            "",
            "Total",
            totals.uploads,
            totals.orders,
            totals.previousOrders === null ? "N/A" : totals.previousOrders,
            orderGrowth === null ? "N/A" : `${orderGrowth.toFixed(2)}%`,
            totals.downloads,
            totals.previousDownloads === null ? "N/A" : totals.previousDownloads,
            downloadGrowth === null ? "N/A" : `${downloadGrowth.toFixed(2)}%`
          ]
        ]
        : [
          ["Sr No.", "Contributor", "Company Revenue", "Previous company revenue", "Company revenue growth / de-growth", "Contributor Share", "Previous contributor share", "Contributor share growth / de-growth", "Orders", "Previous orders", "Order growth / de-growth", "Downloads", "Previous downloads", "Download growth / de-growth"],
          ...sortedRows.map((row) => [
            row.position,
            row.name,
            formatCurrencyMap(row.companyRevenueByCurrency),
            row.previousCompanyRevenueByCurrency === null
              ? "N/A"
              : formatCurrencyMap(row.previousCompanyRevenueByCurrency),
            row.revenueGrowth === null ? "N/A" : `${row.revenueGrowth.toFixed(2)}%`,
            formatCurrencyMap(row.contributorShareByCurrency),
            row.previousContributorShareByCurrency === null
              ? "N/A"
              : formatCurrencyMap(row.previousContributorShareByCurrency),
            row.contributorShareGrowth === null ? "N/A" : `${row.contributorShareGrowth.toFixed(2)}%`,
            row.orders,
            row.previousOrders === null ? "N/A" : row.previousOrders,
            row.orderGrowth === null ? "N/A" : `${row.orderGrowth.toFixed(2)}%`,
            row.downloads,
            row.previousDownloads === null ? "N/A" : row.previousDownloads,
            row.downloadGrowth === null ? "N/A" : `${row.downloadGrowth.toFixed(2)}%`
          ]),
          [
            "",
            "Total",
            formatCurrencyMap(totalsCompanyRevenueByCurrency),
            totalsPreviousCompanyRevenueByCurrency === null
              ? "N/A"
              : formatCurrencyMap(totalsPreviousCompanyRevenueByCurrency),
            revenueGrowth === null ? "N/A" : `${revenueGrowth.toFixed(2)}%`,
            formatCurrencyMap(totalsContributorShareByCurrency),
            totalsPreviousContributorShareByCurrency === null
              ? "N/A"
              : formatCurrencyMap(totalsPreviousContributorShareByCurrency),
            contributorShareGrowth === null ? "N/A" : `${contributorShareGrowth.toFixed(2)}%`,
            totals.orders,
            totals.previousOrders === null ? "N/A" : totals.previousOrders,
            orderGrowth === null ? "N/A" : `${orderGrowth.toFixed(2)}%`,
            totals.downloads,
            totals.previousDownloads === null ? "N/A" : totals.previousDownloads,
            downloadGrowth === null ? "N/A" : `${downloadGrowth.toFixed(2)}%`
          ]
        ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${isLowest ? "lowest" : "best"}-performing-contributors-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div
        className="gfx-analytics__category-revenue-overlay gfx-analytics__premium-contributor-overlay"
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeModal();
        }}
      >
        <section
          className="gfx-analytics__category-revenue-modal gfx-analytics__premium-contributor-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contributor-performance-modal-title"
        >
          <div className="gfx-analytics__category-revenue-header gfx-analytics__premium-contributor-header">
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">{modalEyebrow}</span>
              <div id="contributor-performance-modal-title" className="gfx-analytics__category-revenue-title">{modalTitle}</div>
              <div className="gfx-analytics__category-revenue-subtitle">{modalDescription} for {selectedRange.toLowerCase()}.</div>
            </div>
            <div className="gfx-analytics__premium-contributor-actions">
              <input
                type="search"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search contributor"
                aria-label="Search contributors"
                className="gfx-analytics__premium-contributor-search"
              />
              <button
                className="gfx-analytics__category-revenue-export"
                type="button"
                aria-label={`Export ${modalTitle} table as CSV`}
                title="Export CSV"
                onClick={exportCsv}
                disabled={!rows.length}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                className="gfx-analytics__category-revenue-close gfx-analytics__premium-contributor-close"
                aria-label={`Close ${modalTitle} details`}
                onClick={closeModal}
              >×</button>
            </div>
          </div>
          <div className="gfx-analytics__premium-contributor-body">
            <div className="gfx-analytics__premium-contributor-summary" aria-label={`${modalTitle} summary`}>
              <div className="gfx-analytics__premium-contributor-summary-card gfx-analytics__premium-contributor-summary-card--primary">
                <span>{isLowest ? "Lowest contributor" : "Top contributor"}</span>
                <strong>{topContributor?.name || "No revenue yet"}</strong>
                <small>{topContributor ? `${formatNumber(topContributor.orders)} orders · ${formatNumber(topContributor.downloads)} downloads` : "No activity for selected range"}</small>
              </div>
              {isLowest ? (
                <>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Minimum orders</span>
                    <strong>{topContributor ? formatNumber(topContributor.orders) : "—"}</strong>
                    <small>Completed or paid orders</small>
                  </div>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Uploads</span>
                    <strong>{topContributor ? formatNumber(topContributor.uploads) : "—"}</strong>
                    <small>Assets uploaded in selected range</small>
                  </div>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Orders</span>
                    <strong>{topContributor ? formatNumber(topContributor.orders) : "—"}</strong>
                    <small>Completed or paid orders</small>
                  </div>
                </>
              ) : (
                <>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Company revenue</span>
                    <strong>{topContributor ? formatCurrencyMap(topContributor.companyRevenueByCurrency) : "—"}</strong>
                    <small>Currency-wise allocated revenue</small>
                  </div>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Contributor share</span>
                    <strong>{topContributor ? formatCurrencyMap(topContributor.contributorShareByCurrency) : "—"}</strong>
                    <small>Current contributor earnings</small>
                  </div>
                  <div className="gfx-analytics__premium-contributor-summary-card">
                    <span>Commission rate</span>
                    <strong>{formatNumber(analytics.contributorCommissionPercentage || 0)}%</strong>
                    <small>Applied to company revenue</small>
                  </div>
                </>
              )}
            </div>
            <div className="gfx-analytics__premium-contributor-table-scroll">
            <table aria-label={`${modalTitle} details`} className="gfx-analytics__premium-contributor-table">
              <thead>
                <tr>
                  {columns.map((column) => {
                    const isSorted = sortValue.key === column.key;
                    const nextDirection = isSorted && sortValue.direction === "ascending" ? "descending" : "ascending";
                    return (
                      <th key={column.key} scope="col" aria-sort={isSorted ? sortValue.direction : "none"} style={{ textAlign: column.align }}>
                        <button
                          className="gfx-analytics__active-subscribers-sort"
                          type="button"
                          aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`}
                          onClick={() => toggleSort(column.key)}
                        >
                          <span>{column.label}</span>
                          <span aria-hidden="true">{isSorted ? (sortValue.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row) => (
                  <tr key={row.name} className="gfx-analytics__premium-contributor-row">
                    <td className="gfx-analytics__premium-contributor-rank">{row.position}</td>
                    <td className="gfx-analytics__premium-contributor-name">{row.name}</td>
                    {isLowest ? (
                      <>
                        <td>{formatNumber(row.uploads)}</td>
                        <td>{formatNumber(row.orders)}</td>
                        <td>{row.previousOrders === null ? "N/A" : formatNumber(row.previousOrders)}</td>
                        <td style={{ color: growthColor(row.orderGrowth) }}>{formatGrowth(row.orderGrowth)}</td>
                        <td>{formatNumber(row.downloads)}</td>
                        <td>{row.previousDownloads === null ? "N/A" : formatNumber(row.previousDownloads)}</td>
                        <td style={{ color: growthColor(row.downloadGrowth) }}>{formatGrowth(row.downloadGrowth)}</td>
                      </>
                    ) : (
                      <>
                        <td>{formatCurrencyMap(row.companyRevenueByCurrency)}</td>
                        <td>{row.previousCompanyRevenueByCurrency === null ? "N/A" : formatCurrencyMap(row.previousCompanyRevenueByCurrency)}</td>
                        <td style={{ color: growthColor(row.revenueGrowth) }}>{formatGrowth(row.revenueGrowth)}</td>
                        <td>{formatCurrencyMap(row.contributorShareByCurrency)}</td>
                        <td>{row.previousContributorShareByCurrency === null ? "N/A" : formatCurrencyMap(row.previousContributorShareByCurrency)}</td>
                        <td style={{ color: growthColor(row.contributorShareGrowth) }}>{formatGrowth(row.contributorShareGrowth)}</td>
                        <td>{formatNumber(row.orders)}</td>
                        <td>{row.previousOrders === null ? "N/A" : formatNumber(row.previousOrders)}</td>
                        <td style={{ color: growthColor(row.orderGrowth) }}>{formatGrowth(row.orderGrowth)}</td>
                        <td>{formatNumber(row.downloads)}</td>
                        <td>{row.previousDownloads === null ? "N/A" : formatNumber(row.previousDownloads)}</td>
                        <td style={{ color: growthColor(row.downloadGrowth) }}>{formatGrowth(row.downloadGrowth)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {!rows.length ? (
                  <tr><td colSpan={columns.length} style={{ padding: "20px", textAlign: "center", color: theme.muted }}>No contributor performance data for the selected filters.</td></tr>
                ) : null}
              </tbody>
              {rows.length ? (
                <tfoot>
                  <tr className="gfx-analytics__premium-contributor-total">
                    <td>—</td>
                    <th scope="row">Total</th>
                    {isLowest ? (
                      <>
                        <td>{formatNumber(totals.uploads)}</td>
                        <td>{formatNumber(totals.orders)}</td>
                        <td>{totals.previousOrders === null ? "N/A" : formatNumber(totals.previousOrders)}</td>
                        <td style={{ color: growthColor(orderGrowth) }}>{formatGrowth(orderGrowth)}</td>
                        <td>{formatNumber(totals.downloads)}</td>
                        <td>{totals.previousDownloads === null ? "N/A" : formatNumber(totals.previousDownloads)}</td>
                        <td style={{ color: growthColor(downloadGrowth) }}>{formatGrowth(downloadGrowth)}</td>
                      </>
                    ) : (
                      <>
                        <td>{formatCurrencyMap(totalsCompanyRevenueByCurrency)}</td>
                        <td>{totalsPreviousCompanyRevenueByCurrency === null ? "N/A" : formatCurrencyMap(totalsPreviousCompanyRevenueByCurrency)}</td>
                        <td style={{ color: growthColor(revenueGrowth) }}>{formatGrowth(revenueGrowth)}</td>
                        <td>{formatCurrencyMap(totalsContributorShareByCurrency)}</td>
                        <td>{totalsPreviousContributorShareByCurrency === null ? "N/A" : formatCurrencyMap(totalsPreviousContributorShareByCurrency)}</td>
                        <td style={{ color: growthColor(contributorShareGrowth) }}>{formatGrowth(contributorShareGrowth)}</td>
                        <td>{formatNumber(totals.orders)}</td>
                        <td>{totals.previousOrders === null ? "N/A" : formatNumber(totals.previousOrders)}</td>
                        <td style={{ color: growthColor(orderGrowth) }}>{formatGrowth(orderGrowth)}</td>
                        <td>{formatNumber(totals.downloads)}</td>
                        <td>{totals.previousDownloads === null ? "N/A" : formatNumber(totals.previousDownloads)}</td>
                        <td style={{ color: growthColor(downloadGrowth) }}>{formatGrowth(downloadGrowth)}</td>
                      </>
                    )}
                  </tr>
                </tfoot>
              ) : null}
            </table>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderUploadHourModal = () => {
    if (!isUploadHourModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const currentMap = new Map((analytics.uploadHourBreakdown || []).map((row) => [
      Number(row.hour),
      Number(row.value || 0)
    ]));
    const previousMap = new Map((analytics.previousUploadHourBreakdown || []).map((row) => [
      Number(row.hour),
      Number(row.value || 0)
    ]));
    const hasPreviousPeriod = hasComparableSalesRange;
    const normalizedSearch = uploadHourSearch.trim().toLocaleLowerCase();
    const rows = [...new Set([
      ...currentMap.keys(),
      ...previousMap.keys()
    ])]
      .map((hour) => {
        const uploads = currentMap.get(hour) || 0;
        const previousUploads = hasPreviousPeriod ? (previousMap.get(hour) || 0) : null;
        return {
          hour,
          rangeLabel: formatUploadHourRange(hour),
          uploads,
          previousUploads,
          growth: hasPreviousPeriod
            ? previousUploads > 0
              ? ((uploads - previousUploads) / previousUploads) * 100
              : uploads > 0 ? 100 : 0
            : null
        };
      })
      .filter((row) => row.uploads > 0 || (hasPreviousPeriod && row.previousUploads > 0))
      .filter((row) => row.rangeLabel.toLocaleLowerCase().includes(normalizedSearch));
    const columns = [
      { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
      { key: "rangeLabel", label: "1-hour interval", ariaLabel: "one-hour interval", align: "left" },
      { key: "uploads", label: "Uploads", ariaLabel: "uploads", align: "right" },
      { key: "previousUploads", label: "Previous uploads", ariaLabel: "previous uploads", align: "right" },
      { key: "growth", label: "Growth / De-growth", ariaLabel: "growth or de-growth", align: "right" }
    ];
    const sortedRows = [...rows].sort((first, second) => {
      const firstValue = first[uploadHourSort.key];
      const secondValue = second[uploadHourSort.key];
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : (firstValue ?? Number.NEGATIVE_INFINITY) - (secondValue ?? Number.NEGATIVE_INFINITY);
      return uploadHourSort.direction === "ascending" ? comparison : -comparison;
    }).map((row, index) => ({ ...row, position: index + 1 }));
    const totals = rows.reduce((result, row) => ({
      uploads: result.uploads + row.uploads,
      previousUploads: hasPreviousPeriod ? result.previousUploads + row.previousUploads : null
    }), { uploads: 0, previousUploads: hasPreviousPeriod ? 0 : null });
    const totalGrowth = hasPreviousPeriod
      ? totals.previousUploads > 0
        ? ((totals.uploads - totals.previousUploads) / totals.previousUploads) * 100
        : totals.uploads > 0 ? 100 : 0
      : null;
    const formatGrowth = (growth) => growth === null
      ? "N/A"
      : `${growth > 0 ? "↑ " : growth < 0 ? "↓ " : "→ "}${Math.abs(growth).toFixed(2)}%`;
    const growthColor = (growth) => growth === null
      ? theme.muted
      : growth > 0 ? "#16a34a" : growth < 0 ? "#dc2626" : theme.muted;
    const toggleSort = (key) => {
      setUploadHourSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const exportCsv = () => {
      if (!sortedRows.length) return;
      const csvRows = [
        ["Sr No.", "1-hour interval", "Uploads", "Previous uploads", "Growth / De-growth"],
        ...sortedRows.map((row) => [
          row.position,
          row.rangeLabel,
          row.uploads,
          row.previousUploads === null ? "N/A" : row.previousUploads,
          row.growth === null ? "N/A" : `${row.growth.toFixed(2)}%`
        ]),
        ["", "Total", totals.uploads, totals.previousUploads === null ? "N/A" : totals.previousUploads, totalGrowth === null ? "N/A" : `${totalGrowth.toFixed(2)}%`]
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `contributor-upload-hours-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div className="gfx-analytics__category-revenue-overlay gfx-analytics__premium-contributor-overlay" role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeUploadHourModal();
        }}>
        <section className="gfx-analytics__category-revenue-modal gfx-analytics__premium-contributor-modal" role="dialog" aria-modal="true" aria-labelledby="upload-hour-modal-title">
          <div className="gfx-analytics__category-revenue-header gfx-analytics__premium-contributor-header">
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">Upload timing</span>
              <div id="upload-hour-modal-title" className="gfx-analytics__category-revenue-title">Contributor Upload Hours</div>
              <div className="gfx-analytics__category-revenue-subtitle">One-hour upload intervals for {selectedRange.toLowerCase()}.</div>
            </div>
            <div className="gfx-analytics__premium-contributor-actions">
              <input type="search" value={uploadHourSearch} onChange={(event) => setUploadHourSearch(event.target.value)}
                placeholder="Search hour" aria-label="Search upload hours" className="gfx-analytics__premium-contributor-search" />
              <button className="gfx-analytics__category-revenue-export" type="button" aria-label="Export contributor upload hours table as CSV"
                title="Export CSV" onClick={exportCsv} disabled={!rows.length}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button ref={uploadHourCloseButtonRef} type="button" className="gfx-analytics__category-revenue-close gfx-analytics__premium-contributor-close"
                aria-label="Close contributor upload hours details" onClick={closeUploadHourModal}>×</button>
            </div>
          </div>
          <div className="gfx-analytics__premium-contributor-body">
            <div className="gfx-analytics__premium-contributor-table-scroll">
              <table aria-label="Contributor upload hour details" className="gfx-analytics__detail-table">
                <thead><tr>{columns.map((column) => {
                  const isSorted = uploadHourSort.key === column.key;
                  const nextDirection = isSorted && uploadHourSort.direction === "ascending" ? "descending" : "ascending";
                  return (
                    <th key={column.key} scope="col" aria-sort={isSorted ? uploadHourSort.direction : "none"} style={{ textAlign: column.align }}>
                      <button className="gfx-analytics__active-subscribers-sort" type="button"
                        aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`} onClick={() => toggleSort(column.key)}>
                        <span>{column.label}</span><span aria-hidden="true">{isSorted ? (uploadHourSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                      </button>
                    </th>
                  );
                })}</tr></thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.hour}>
                      <td>{row.position}</td><td>{row.rangeLabel}</td><td>{formatNumber(row.uploads)}</td>
                      <td>{row.previousUploads === null ? "N/A" : formatNumber(row.previousUploads)}</td>
                      <td style={{ color: growthColor(row.growth) }}>{formatGrowth(row.growth)}</td>
                    </tr>
                  ))}
                  {!rows.length ? <tr><td colSpan={columns.length} style={{ textAlign: "center", padding: "20px", color: theme.muted }}>No upload-hour data for selected filters.</td></tr> : null}
                </tbody>
                {rows.length ? <tfoot><tr>
                  <td>—</td><th scope="row">Total</th><td>{formatNumber(totals.uploads)}</td>
                  <td>{totals.previousUploads === null ? "N/A" : formatNumber(totals.previousUploads)}</td>
                  <td style={{ color: growthColor(totalGrowth) }}>{formatGrowth(totalGrowth)}</td>
                </tr></tfoot> : null}
              </table>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderInactiveContributorsModal = () => {
    if (!isInactiveContributorsModalOpen) return null;
    const normalizedSearch = inactiveContributorsSearch.trim().toLocaleLowerCase();
    const rows = inactiveContributors
      .filter((row) => [
        row.fullName,
        row.username,
        row.email,
        row.status
      ].some((value) => String(value || "").toLocaleLowerCase().includes(normalizedSearch)));
    const getSortValue = (row, key) => {
      if (key === "createdAt" || key === "lastLoginAt") {
        return row[key] ? new Date(row[key]).getTime() : -1;
      }
      if (["totalUploads", "approvedUploads", "pendingUploads", "rejectedUploads"].includes(key)) {
        return Number(row[key] || 0);
      }
      return String(row[key] || "");
    };
    const sortedRows = [...rows].sort((first, second) => {
      const firstValue = getSortValue(first, inactiveContributorsSort.key);
      const secondValue = getSortValue(second, inactiveContributorsSort.key);
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return inactiveContributorsSort.direction === "ascending" ? comparison : -comparison;
    }).map((row, index) => ({ ...row, position: index + 1 }));
    const columns = [
      { key: "position", label: "Sr No.", ariaLabel: "serial number", align: "center" },
      { key: "fullName", label: "Full name", ariaLabel: "full name", align: "left" },
      { key: "username", label: "Username", ariaLabel: "username", align: "left" },
      { key: "email", label: "Email", ariaLabel: "email", align: "left" },
      { key: "status", label: "Status", ariaLabel: "account status", align: "left" },
      { key: "createdAt", label: "Created", ariaLabel: "created date", align: "left" },
      { key: "lastLoginAt", label: "Last login", ariaLabel: "last login date", align: "left" },
      { key: "totalUploads", label: "Uploads", ariaLabel: "uploads", align: "right" },
      { key: "approvedUploads", label: "Approved", ariaLabel: "approved uploads", align: "right" },
      { key: "pendingUploads", label: "Pending", ariaLabel: "pending uploads", align: "right" },
      { key: "rejectedUploads", label: "Rejected", ariaLabel: "rejected uploads", align: "right" }
    ];
    const toggleSort = (key) => {
      setInactiveContributorsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const totals = rows.reduce((result, row) => ({
      totalUploads: result.totalUploads + Number(row.totalUploads || 0),
      approvedUploads: result.approvedUploads + Number(row.approvedUploads || 0),
      pendingUploads: result.pendingUploads + Number(row.pendingUploads || 0),
      rejectedUploads: result.rejectedUploads + Number(row.rejectedUploads || 0)
    }), { totalUploads: 0, approvedUploads: 0, pendingUploads: 0, rejectedUploads: 0 });
    const exportCsv = () => {
      if (!sortedRows.length) return;
      const csvRows = [
        ["Sr No.", "Full name", "Username", "Email", "Status", "Created", "Last login", "Uploads", "Approved", "Pending", "Rejected"],
        ...sortedRows.map((row) => [
          row.position,
          row.fullName || "Unknown",
          row.username || "Unknown",
          row.email || "Unknown",
          row.status || "Unknown",
          row.createdAt ? formatInactiveContributorDate(row.createdAt) : "Unknown",
          row.lastLoginAt ? formatInactiveContributorDate(row.lastLoginAt) : "Never",
          row.totalUploads || 0,
          row.approvedUploads || 0,
          row.pendingUploads || 0,
          row.rejectedUploads || 0
        ]),
        ["", "Total", "", "", "", "", "", totals.totalUploads, totals.approvedUploads, totals.pendingUploads, totals.rejectedUploads]
      ];
      const csvCell = (value) => {
        const text = String(value ?? "");
        const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
      const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `inactive-contributors-${getIndiaDateKey()}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
    };

    return (
      <div className="gfx-analytics__category-revenue-overlay gfx-analytics__premium-contributor-overlay" role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeInactiveContributorsModal();
        }}>
        <section className="gfx-analytics__category-revenue-modal gfx-analytics__premium-contributor-modal" role="dialog" aria-modal="true" aria-labelledby="inactive-contributors-modal-title">
          <div className="gfx-analytics__category-revenue-header gfx-analytics__premium-contributor-header">
            <div className="gfx-analytics__category-revenue-title-group">
              <span className="gfx-analytics__category-revenue-eyebrow">Contributor activity</span>
              <div id="inactive-contributors-modal-title" className="gfx-analytics__category-revenue-title">Inactive Contributors</div>
              <div className="gfx-analytics__category-revenue-subtitle">Contributors who have not logged in during the past 90 days, including those who have never logged in.</div>
            </div>
            <div className="gfx-analytics__premium-contributor-actions">
              <input type="search" value={inactiveContributorsSearch} onChange={(event) => setInactiveContributorsSearch(event.target.value)}
                placeholder="Search contributor" aria-label="Search inactive contributors" className="gfx-analytics__premium-contributor-search" />
              <button className="gfx-analytics__category-revenue-export" type="button" aria-label="Export inactive contributors table as CSV"
                title="Export CSV" onClick={exportCsv} disabled={!rows.length || inactiveContributorsLoading || Boolean(inactiveContributorsError)}>
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button ref={inactiveContributorsCloseButtonRef} type="button" className="gfx-analytics__category-revenue-close gfx-analytics__premium-contributor-close"
                aria-label="Close inactive contributors details" onClick={closeInactiveContributorsModal}>×</button>
            </div>
          </div>
          <div className="gfx-analytics__premium-contributor-body">
            {inactiveContributorsLoading ? <p role="status">Loading inactive contributors…</p> : null}
            {inactiveContributorsError ? <p role="alert">{inactiveContributorsError}</p> : null}
            {!inactiveContributorsLoading && !inactiveContributorsError ? (
              <div className="gfx-analytics__premium-contributor-table-scroll">
                <table aria-label="Inactive contributor details" className="gfx-analytics__detail-table gfx-analytics__inactive-contributors-table">
                  <thead><tr>{columns.map((column) => {
                    const isSorted = inactiveContributorsSort.key === column.key;
                    const nextDirection = isSorted && inactiveContributorsSort.direction === "ascending" ? "descending" : "ascending";
                    return (
                      <th key={column.key} scope="col" aria-sort={isSorted ? inactiveContributorsSort.direction : "none"} style={{ textAlign: column.align }}>
                        <button className="gfx-analytics__active-subscribers-sort" type="button"
                          aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`} onClick={() => toggleSort(column.key)}>
                          <span>{column.label}</span><span aria-hidden="true">{isSorted ? (inactiveContributorsSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      </th>
                    );
                  })}</tr></thead>
                  <tbody>
                    {sortedRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.position}</td><td>{row.fullName || "Unknown"}</td><td>{row.username || "Unknown"}</td>
                          <td>{row.email || "Unknown"}</td><td>{row.status || "Unknown"}</td>
                          <td>{row.createdAt ? formatInactiveContributorDate(row.createdAt) : "Unknown"}</td>
                          <td>{row.lastLoginAt ? formatInactiveContributorDate(row.lastLoginAt) : "Never"}</td>
                        <td>{formatNumber(row.totalUploads || 0)}</td><td>{formatNumber(row.approvedUploads || 0)}</td>
                        <td>{formatNumber(row.pendingUploads || 0)}</td><td>{formatNumber(row.rejectedUploads || 0)}</td>
                      </tr>
                    ))}
                    {!rows.length ? <tr><td colSpan={columns.length} style={{ textAlign: "center", padding: "20px", color: theme.muted }}>No inactive contributors match this search.</td></tr> : null}
                  </tbody>
                  {rows.length ? <tfoot><tr>
                    <td>—</td><th scope="row" colSpan={6}>Total</th>
                    <td>{formatNumber(totals.totalUploads)}</td><td>{formatNumber(totals.approvedUploads)}</td>
                    <td>{formatNumber(totals.pendingUploads)}</td><td>{formatNumber(totals.rejectedUploads)}</td>
                  </tr></tfoot> : null}
                </table>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    );
  };

  const renderTopUploadContributorsModal = () => {
    if (!isTopUploadContributorsModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const sortColumns = [
      { key: "id", label: "ID", getValue: (contributor) => Number(contributor.id) },
      { key: "fullName", label: "Full name", getValue: (contributor) => contributor.fullName || "Unknown" },
      { key: "username", label: "Username", getValue: (contributor) => contributor.username || "Unknown" },
      { key: "email", label: "Email", getValue: (contributor) => contributor.email || "Unknown" },
      { key: "status", label: "Status", getValue: (contributor) => contributor.status || "Unknown" },
      { key: "uploads", label: "Uploads", getValue: (contributor) => Number(contributor.uploads || 0) },
      { key: "approved", label: "Approved", getValue: (contributor) => Number(contributor.approved || 0) },
      { key: "pending", label: "Pending", getValue: (contributor) => Number(contributor.pending || 0) },
      { key: "rejected", label: "Rejected", getValue: (contributor) => Number(contributor.rejected || 0) }
    ];
    const sortRows = (rows) => {
      const column = sortColumns.find(({ key }) => key === topUploadContributorsSort.key);
      if (!column) return rows;
      return [...rows].sort((first, second) => {
        const firstValue = column.getValue(first);
        const secondValue = column.getValue(second);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return topUploadContributorsSort.direction === "ascending" ? comparison : -comparison;
      });
    };
    const sortedContributors = sortRows(topUploadContributors);
    const toggleSort = (key) => {
      setTopUploadContributorsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const getPageParams = (page) => {
      const params = new URLSearchParams({ range: filters.range, page: String(page) });
      if (filters.range === "custom") {
        params.set("from", filters.startDate);
        params.set("to", filters.endDate);
      }
      if (topUploadContributorsSearch.trim()) params.set("search", topUploadContributorsSearch.trim());
      return params;
    };
    const exportCsv = async () => {
      if (topUploadContributorsLoading || topUploadContributorsError || !topUploadContributorsTotal || topUploadContributorsExporting) return;
      setTopUploadContributorsExporting(true);
      setTopUploadContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const exportRows = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const response = await axios.get(`${API_BASE_URL}/admin/analytics/top-upload-contributors?${getPageParams(page).toString()}`, { headers });
          if (!Array.isArray(response?.data?.contributors) || !Number.isFinite(Number(response?.data?.totalPages))) {
            throw new Error("Top contributor export response was invalid.");
          }
          totalPages = Math.max(1, Number(response.data.totalPages));
          exportRows.push(...response.data.contributors);
          page += 1;
        }
        const rows = [
          ["Sr No.", "ID", "Full name", "Username", "Email", "Status", "Uploads", "Approved", "Pending", "Rejected"],
          ...sortRows(exportRows).map((contributor, index) => [
            index + 1,
            contributor.id,
            contributor.fullName || "Unknown",
            contributor.username || "Unknown",
            contributor.email || "Unknown",
            contributor.status || "Unknown",
            Number(contributor.uploads || 0),
            Number(contributor.approved || 0),
            Number(contributor.pending || 0),
            Number(contributor.rejected || 0)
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
        link.download = `top-contributors-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
        setTopUploadContributorsExportStatus("CSV download started.");
      } catch (exportError) {
        console.error("Failed to export top contributors CSV.", exportError);
        setTopUploadContributorsExportStatus("CSV export failed. Please try again.");
      } finally {
        setTopUploadContributorsExporting(false);
      }
    };
    const columns = [{ key: "serialNumber", label: "Sr No." }, ...sortColumns];
    return (
      <div
        className="gfx-analytics__customer-accounts-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeTopUploadContributorsModal();
        }}
      >
        <section
          className="gfx-analytics__customer-accounts-modal gfx-analytics__new-contributors-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="top-upload-contributors-modal-title"
        >
          <header className="gfx-analytics__customer-accounts-header">
            <div>
              <span>Contributor uploads</span>
              <h2 id="top-upload-contributors-modal-title">Top Contributors details</h2>
              <p>Uploads during {selectedRange} · {formatNumber(topUploadContributorsTotal)} contributor(s)</p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions gfx-analytics__new-contributors-header-actions">
              <input
                className="gfx-analytics__new-contributors-search"
                type="search"
                aria-label="Search top contributors"
                placeholder="Search name, username, email, status"
                value={topUploadContributorsSearch}
                onChange={(event) => {
                  setTopUploadContributorsSearch(event.target.value);
                  setTopUploadContributorsPage(1);
                }}
              />
              <button
                type="button"
                className="gfx-analytics__customer-accounts-export"
                aria-label="Export Top Contributors table as CSV"
                title="Export CSV"
                onClick={exportCsv}
                disabled={topUploadContributorsLoading || Boolean(topUploadContributorsError) || !topUploadContributorsTotal || topUploadContributorsExporting}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={topUploadContributorsCloseButtonRef}
                type="button"
                aria-label="Close Top Contributors details"
                onClick={closeTopUploadContributorsModal}
              >
                ×
              </button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content">
            {topUploadContributorsLoading ? <p role="status">Loading top contributors…</p> : null}
            {topUploadContributorsError ? <p role="alert">{topUploadContributorsError}</p> : null}
            {topUploadContributorsExportStatus ? <p role="status">{topUploadContributorsExportStatus}</p> : null}
            {!topUploadContributorsLoading && !topUploadContributorsError ? (
              <>
                <p className="gfx-analytics__customer-accounts-count">
                  Showing {topUploadContributors.length ? (topUploadContributorsPage - 1) * 20 + 1 : 0}–{Math.min(topUploadContributorsPage * 20, topUploadContributorsTotal)} of {formatNumber(topUploadContributorsTotal)} contributors
                </p>
                <div className="gfx-analytics__customer-accounts-table-scroll">
                  <table aria-label="Top Contributors upload details">
                    <thead>
                      <tr>
                        {columns.map(({ key, label }) => {
                          if (key === "serialNumber") return <th scope="col" key={key}>{label}</th>;
                          const isActive = topUploadContributorsSort.key === key;
                          const direction = isActive ? topUploadContributorsSort.direction : "ascending";
                          const nextDirection = isActive && direction === "ascending" ? "descending" : "ascending";
                          return (
                            <th scope="col" key={key} aria-sort={isActive ? direction : "none"}>
                              <button
                                type="button"
                                className="gfx-analytics__customer-accounts-sort"
                                aria-label={`Sort by ${label} ${nextDirection}`}
                                onClick={() => toggleSort(key)}
                              >
                                <span>{label}</span>
                                <span aria-hidden="true">{isActive ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedContributors.map((contributor, index) => (
                        <tr key={contributor.id}>
                          <td>{(topUploadContributorsPage - 1) * 20 + index + 1}</td>
                          <td>{contributor.id}</td>
                          <td>{contributor.fullName || "Unknown"}</td>
                          <td>{contributor.username || "Unknown"}</td>
                          <td>{contributor.email || "Unknown"}</td>
                          <td>{contributor.status || "Unknown"}</td>
                          <td>{formatNumber(Number(contributor.uploads || 0))}</td>
                          <td>{formatNumber(Number(contributor.approved || 0))}</td>
                          <td>{formatNumber(Number(contributor.pending || 0))}</td>
                          <td>{formatNumber(Number(contributor.rejected || 0))}</td>
                        </tr>
                      ))}
                      {!topUploadContributors.length ? (
                        <tr><td colSpan={columns.length}>No contributors uploaded assets in this date range.</td></tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={topUploadContributorsPage}
                  totalPages={topUploadContributorsTotalPages}
                  totalImages={topUploadContributorsTotal}
                  setCurrentPage={setTopUploadContributorsPage}
                  darkMode={isDarkMode}
                  totalLabel="Top Contributors"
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

  const renderContributorRateModal = () => {
    if (!isApprovalRateModalOpen && !isRejectionRateModalOpen) return null;
    const isRejectionRate = isRejectionRateModalOpen;
    const rateTypeLabel = isRejectionRate ? "Rejection" : "Approval";
    const rateTypeLabelLower = rateTypeLabel.toLowerCase();
    const outcomeKey = isRejectionRate ? "rejected" : "approved";
    const outcomeLabel = isRejectionRate ? "Rejected uploads" : "Approved uploads";
    const rateColumnKey = isRejectionRate ? "rejectionRate" : "approvalRate";
    const rateColumnLabel = isRejectionRate ? "Rejection rate" : "Approval rate";
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const columns = [
      { key: "fullName", label: "Contributor", getValue: (contributor) => contributor.fullName || "Unknown" },
      { key: "username", label: "Username", getValue: (contributor) => contributor.username || "Unknown" },
      { key: "uploads", label: "Total uploads", getValue: (contributor) => Number(contributor.uploads || 0) },
      { key: outcomeKey, label: outcomeLabel, getValue: (contributor) => Number(contributor[outcomeKey] || 0) },
      {
        key: rateColumnKey,
        label: rateColumnLabel,
        getValue: (contributor) => Number(contributor.uploads) > 0
          ? Number(contributor[outcomeKey] || 0) / Number(contributor.uploads) * 100
          : 0
      }
    ];
    const sortedContributors = [...approvalRateContributors].sort((first, second) => {
      const column = columns.find(({ key }) => key === approvalRateContributorsSort.key);
      if (!column) return 0;
      const firstValue = column.getValue(first);
      const secondValue = column.getValue(second);
      const comparison = typeof firstValue === "string"
        ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
        : firstValue - secondValue;
      return approvalRateContributorsSort.direction === "ascending" ? comparison : -comparison;
    });
    const toggleSort = (key) => setApprovalRateContributorsSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
    const getPageParams = (page) => {
      const params = new URLSearchParams({ range: filters.range, page: String(page) });
      if (filters.range === "custom") {
        params.set("from", filters.startDate);
        params.set("to", filters.endDate);
      }
      if (approvalRateContributorsSearch.trim()) {
        params.set("search", approvalRateContributorsSearch.trim());
      }
      return params;
    };
    const exportCsv = async () => {
      if (
        approvalRateContributorsLoading ||
        approvalRateContributorsError ||
        !approvalRateContributorsTotal ||
        approvalRateContributorsExporting
      ) return;

      setApprovalRateContributorsExporting(true);
      setApprovalRateContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const exportRows = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const response = await axios.get(
            `${API_BASE_URL}/admin/analytics/top-upload-contributors?${getPageParams(page).toString()}`,
            { headers }
          );
          if (!Array.isArray(response?.data?.contributors) || !Number.isFinite(Number(response?.data?.totalPages))) {
            throw new Error(`${rateTypeLabel} rate export response was invalid.`);
          }
          totalPages = Math.max(1, Number(response.data.totalPages));
          exportRows.push(...response.data.contributors);
          page += 1;
        }
        const contributorExportUploads = exportRows.reduce((total, contributor) => total + Number(contributor.uploads || 0), 0);
        const contributorExportOutcomeCount = exportRows.reduce((total, contributor) => total + Number(contributor[outcomeKey] || 0), 0);
        const activeSortColumn = columns.find(({ key }) => key === approvalRateContributorsSort.key);
        const orderedExportRows = activeSortColumn
          ? [...exportRows].sort((first, second) => {
            const firstValue = activeSortColumn.getValue(first);
            const secondValue = activeSortColumn.getValue(second);
            const comparison = typeof firstValue === "string"
              ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
              : firstValue - secondValue;
            return approvalRateContributorsSort.direction === "ascending" ? comparison : -comparison;
          })
          : exportRows;
        const csvRows = [
          ["Sr No.", "Contributor", "Username", "Total uploads", outcomeLabel, rateColumnLabel],
          ...orderedExportRows.map((contributor, index) => {
            const uploads = Number(contributor.uploads || 0);
            const outcomeCount = Number(contributor[outcomeKey] || 0);
            return [
              index + 1,
              contributor.fullName || "Unknown",
              contributor.username || "Unknown",
              uploads,
              outcomeCount,
              `${uploads > 0 ? (outcomeCount / uploads * 100).toFixed(2) : "0.00"}%`
            ];
          }),
          [
            "Contributor subtotal",
            "",
            "",
            contributorExportUploads,
            contributorExportOutcomeCount,
            `${contributorExportUploads > 0 ? (contributorExportOutcomeCount / contributorExportUploads * 100).toFixed(2) : "0.00"}%`
          ],
          [
            "All assets total",
            "",
            "",
            totalUploads,
            outcomeCount,
            `${totalRate.toFixed(2)}%`
          ]
        ];
        const csvCell = (value) => {
          const text = String(value ?? "");
          const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        };
        const csv = `\uFEFF${csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
        const objectUrl = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `contributor-${rateTypeLabelLower}-rate-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
        setApprovalRateContributorsExportStatus("CSV download started.");
      } catch (exportError) {
        console.error(`Failed to export ${rateTypeLabelLower}-rate contributor CSV.`, exportError);
        setApprovalRateContributorsExportStatus("CSV export failed. Please try again.");
      } finally {
        setApprovalRateContributorsExporting(false);
      }
    };
    const renderSortHeader = (column) => {
      const isActive = approvalRateContributorsSort.key === column.key;
      const nextDirection = isActive && approvalRateContributorsSort.direction === "ascending"
        ? "descending"
        : "ascending";
      return (
        <th key={column.key} scope="col" aria-sort={isActive ? approvalRateContributorsSort.direction : "none"}>
          <button
            type="button"
            className="gfx-analytics__customer-accounts-sort"
            aria-label={`Sort by ${column.label} ${nextDirection}`}
            onClick={() => toggleSort(column.key)}
          >
            <span>{column.label}</span>
            <span aria-hidden="true">{isActive ? (approvalRateContributorsSort.direction === "ascending" ? "▲" : "▼") : "↕"}</span>
          </button>
        </th>
      );
    };
    const contributorTotalUploads = approvalRateContributorTotals.totalUploads;
    const contributorOutcomeCount = isRejectionRate
      ? approvalRateContributorTotals.rejectedUploads
      : approvalRateContributorTotals.approvedUploads;
    const contributorRate = contributorTotalUploads > 0
      ? (contributorOutcomeCount / contributorTotalUploads) * 100
      : 0;
    const totalUploads = rejectionRateTotalUploads;
    const outcomeCount = isRejectionRate ? rejectionRateRejectedUploads : approvalRateApprovedUploads;
    const totalRate = totalUploads > 0 ? (outcomeCount / totalUploads) * 100 : 0;

    return (
      <div
        className="gfx-analytics__customer-accounts-overlay gfx-analytics__approval-rate-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeContributorRateModal();
        }}
      >
        <section
          className="gfx-analytics__customer-accounts-modal gfx-analytics__new-contributors-modal gfx-analytics__approval-rate-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contributor-rate-modal-title"
        >
          <header className="gfx-analytics__customer-accounts-header gfx-analytics__approval-rate-header">
            <div className="gfx-analytics__approval-rate-heading">
              <span>Contributor {isRejectionRate ? "rejections" : "approvals"}</span>
              <h2 id="contributor-rate-modal-title">{rateTypeLabel} Rate details</h2>
              <p>Uploads during {selectedRange} · {formatNumber(approvalRateContributorsTotal)} contributor(s)</p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions gfx-analytics__new-contributors-header-actions gfx-analytics__approval-rate-actions">
              <input
                className="gfx-analytics__new-contributors-search gfx-analytics__approval-rate-search"
                type="search"
                aria-label={`Search ${rateTypeLabelLower} rate contributors`}
                placeholder="Search name, username, email, status"
                value={approvalRateContributorsSearch}
                onChange={(event) => {
                  setApprovalRateContributorsSearch(event.target.value);
                  setApprovalRateContributorsPage(1);
                }}
              />
              <button
                type="button"
                className="gfx-analytics__customer-accounts-export gfx-analytics__approval-rate-export"
                aria-label={`Export ${rateTypeLabel} Rate table as CSV`}
                title="Export CSV"
                onClick={exportCsv}
                disabled={
                  approvalRateContributorsLoading ||
                  Boolean(approvalRateContributorsError) ||
                  !approvalRateContributorsTotal ||
                  approvalRateContributorsExporting
                }
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={approvalRateCloseButtonRef}
                type="button"
                className="gfx-analytics__approval-rate-close"
                aria-label={`Close ${rateTypeLabel} Rate details`}
                onClick={closeContributorRateModal}
              >
                ×
              </button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content gfx-analytics__approval-rate-content">
            <div className="gfx-analytics__approval-rate-overview">
              <div className="gfx-analytics__approval-rate-overview-primary">
                <div>
                  <span>Overall {rateTypeLabelLower} rate</span>
                  <strong>{totalRate.toFixed(2)}%</strong>
                </div>
                <div
                  className="gfx-analytics__approval-rate-progress"
                  role="progressbar"
                  aria-label={`Overall ${rateTypeLabelLower} rate`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.max(0, totalRate))}
                >
                  <span style={{ width: `${Math.min(100, Math.max(0, totalRate))}%` }} />
                </div>
                <small>{formatNumber(outcomeCount)} {isRejectionRate ? "rejected" : "approved"} from {formatNumber(totalUploads)} uploaded assets</small>
              </div>
              <div className="gfx-analytics__approval-rate-overview-stats">
                <div>
                  <span>{isRejectionRate ? "Rejected assets" : "Approved assets"}</span>
                  <strong>{formatNumber(outcomeCount)}</strong>
                </div>
                <div>
                  <span>Total assets</span>
                  <strong>{formatNumber(totalUploads)}</strong>
                </div>
                <div>
                  <span>Contributors</span>
                  <strong>{formatNumber(approvalRateContributorsTotal)}</strong>
                </div>
              </div>
            </div>
            <p className="gfx-analytics__customer-accounts-count gfx-analytics__approval-rate-formula">
              Overall {rateTypeLabelLower} rate = {isRejectionRate ? "rejected" : "approved"} assets ÷ all uploaded assets · {formatNumber(outcomeCount)} ÷ {formatNumber(totalUploads)} = {totalRate.toFixed(2)}%
            </p>
            {approvalRateContributorsLoading ? <p role="status">Loading {rateTypeLabelLower} details…</p> : null}
            {approvalRateContributorsError ? <p role="alert">{approvalRateContributorsError}</p> : null}
            {approvalRateContributorsExportStatus ? <p role="status">{approvalRateContributorsExportStatus}</p> : null}
            {!approvalRateContributorsLoading && !approvalRateContributorsError ? (
              <>
                <div className="gfx-analytics__customer-accounts-table-scroll">
                  <table aria-label={`${rateTypeLabel} Rate contributor details`}>
                    <thead>
                      <tr>
                        <th scope="col">Sr No.</th>
                        {columns.map(renderSortHeader)}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedContributors.map((contributor, index) => {
                        const uploads = Number(contributor.uploads || 0);
                        const contributorOutcome = Number(contributor[outcomeKey] || 0);
                        const contributorRateValue = uploads > 0 ? (contributorOutcome / uploads) * 100 : 0;
                        return (
                          <tr key={contributor.id}>
                            <td>{(approvalRateContributorsPage - 1) * 20 + index + 1}</td>
                            <td>{contributor.fullName || "Unknown"}</td>
                            <td>{contributor.username || "Unknown"}</td>
                            <td>{formatNumber(uploads)}</td>
                            <td>{formatNumber(contributorOutcome)}</td>
                            <td>{contributorRateValue.toFixed(2)}%</td>
                          </tr>
                        );
                      })}
                      {!approvalRateContributors.length ? (
                        <tr><td colSpan={columns.length + 1}>No contributor {isRejectionRate ? "rejections" : "uploads"} in this date range and search.</td></tr>
                      ) : null}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>—</td>
                        <th scope="row">Contributor subtotal</th>
                        <td>—</td>
                        <td>{formatNumber(contributorTotalUploads)}</td>
                        <td>{formatNumber(contributorOutcomeCount)}</td>
                        <td>{contributorRate.toFixed(2)}%</td>
                      </tr>
                      <tr>
                        <td>—</td>
                        <th scope="row">All assets total</th>
                        <td>—</td>
                        <td>{formatNumber(totalUploads)}</td>
                        <td>{formatNumber(outcomeCount)}</td>
                        <td>{totalRate.toFixed(2)}%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <Pagination
                  currentPage={approvalRateContributorsPage}
                  totalPages={approvalRateContributorsTotalPages}
                  totalImages={approvalRateContributorsTotal}
                  setCurrentPage={setApprovalRateContributorsPage}
                  darkMode={isDarkMode}
                  totalLabel={`${rateTypeLabel} Rate contributors`}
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

  const renderNewContributorsModal = () => {
    if (!isNewContributorsModalOpen) return null;
    const selectedRange = filters.range === "custom"
      ? formatAnalyticsDateRange(filters) || "custom range"
      : ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range";
    const getTimestamp = (value, fallback) => {
      if (!value) return fallback;
      const timestamp = Date.parse(value);
      return Number.isFinite(timestamp) ? timestamp : fallback;
    };
    const sortColumns = [
      { key: "id", label: "ID", getValue: (contributor) => Number(contributor.id) },
      { key: "fullName", label: "Full name", getValue: (contributor) => contributor.fullName || "Unknown" },
      { key: "username", label: "Username", getValue: (contributor) => contributor.username || "Unknown" },
      { key: "email", label: "Email", getValue: (contributor) => contributor.email || "Unknown" },
      { key: "status", label: "Status", getValue: (contributor) => contributor.status || "Unknown" },
      { key: "createdAt", label: "Joined", getValue: (contributor) => getTimestamp(contributor.createdAt, 0) },
      { key: "lastLoginAt", label: "Last login", getValue: (contributor) => getTimestamp(contributor.lastLoginAt, -1) },
      { key: "totalUploads", label: "Uploads", getValue: (contributor) => Number(contributor.totalUploads || 0) },
      { key: "approvedUploads", label: "Approved", getValue: (contributor) => Number(contributor.approvedUploads || 0) },
      { key: "pendingUploads", label: "Pending", getValue: (contributor) => Number(contributor.pendingUploads || 0) },
      { key: "rejectedUploads", label: "Rejected", getValue: (contributor) => Number(contributor.rejectedUploads || 0) }
    ];
    const sortContributorRows = (rows) => {
      const column = sortColumns.find(({ key }) => key === newContributorsSort.key);
      if (!column) return rows;

      return [...rows].sort((first, second) => {
        const firstValue = column.getValue(first);
        const secondValue = column.getValue(second);
        const comparison = typeof firstValue === "string"
          ? firstValue.localeCompare(secondValue, undefined, { numeric: true, sensitivity: "base" })
          : firstValue - secondValue;
        return newContributorsSort.direction === "ascending" ? comparison : -comparison;
      });
    };
    const sortedNewContributors = sortContributorRows(newContributors);
    const columns = [
      { key: "serialNumber", label: "Sr No." },
      ...sortColumns
    ];
    const toggleNewContributorsSort = (key) => {
      setNewContributorsSort((current) => ({
        key,
        direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
      }));
    };
    const getPageParams = (page) => {
      const params = new URLSearchParams({
        range: filters.range,
        page: String(page)
      });
      if (filters.range === "custom") {
        params.set("from", filters.startDate);
        params.set("to", filters.endDate);
      }
      if (newContributorsSearch.trim()) params.set("search", newContributorsSearch.trim());
      return params;
    };
    const exportNewContributorsCsv = async () => {
      if (newContributorsLoading || newContributorsError || !newContributorsTotal || newContributorsExporting) return;

      setNewContributorsExporting(true);
      setNewContributorsExportStatus("");
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const exportRows = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const response = await axios.get(
            `${API_BASE_URL}/admin/analytics/new-contributors?${getPageParams(page).toString()}`,
            { headers }
          );
          const data = response?.data;
          if (
            !Array.isArray(data?.contributors) ||
            !Number.isFinite(Number(data?.totalPages)) ||
            data.contributors.some((contributor) => (
              !contributor ||
              !Number.isFinite(Number(contributor.id)) ||
              typeof contributor.fullName !== "string" ||
              typeof contributor.username !== "string" ||
              typeof contributor.email !== "string" ||
              typeof contributor.status !== "string"
            ))
          ) {
            throw new Error("New contributor export response was invalid.");
          }
          totalPages = Math.max(1, Number(data.totalPages));
          exportRows.push(...data.contributors);
          page += 1;
        }

        const orderedExportRows = sortContributorRows(exportRows);
        const rows = [
          ["Sr No.", "ID", "Full name", "Username", "Email", "Status", "Joined", "Last login", "Uploads", "Approved uploads", "Pending uploads", "Rejected uploads"],
          ...orderedExportRows.map((contributor, index) => [
            index + 1,
            contributor.id,
            contributor.fullName || "Unknown",
            contributor.username || "Unknown",
            contributor.email || "Unknown",
            contributor.status || "Unknown",
            formatSubscriberDate(contributor.createdAt) || "Unknown",
            formatContributorLastLogin(contributor.lastLoginAt),
            Number(contributor.totalUploads || 0),
            Number(contributor.approvedUploads || 0),
            Number(contributor.pendingUploads || 0),
            Number(contributor.rejectedUploads || 0)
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
        link.download = `new-contributors-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
        setNewContributorsExportStatus("CSV download started.");
      } catch (exportError) {
        console.error("Failed to export new contributors CSV.", exportError);
        setNewContributorsExportStatus("CSV export failed. Please try again.");
      } finally {
        setNewContributorsExporting(false);
      }
    };
    return (
      <div
        className="gfx-analytics__customer-accounts-overlay"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeNewContributorsModal();
        }}
      >
        <section
          className="gfx-analytics__customer-accounts-modal gfx-analytics__new-contributors-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-contributors-modal-title"
        >
          <header className="gfx-analytics__customer-accounts-header">
            <div>
              <span>Contributor accounts</span>
              <h2 id="new-contributors-modal-title">New Contributors details</h2>
              <p>Accounts created during {selectedRange} · {formatNumber(newContributorsTotal)} contributor(s)</p>
            </div>
            <div className="gfx-analytics__customer-accounts-header-actions gfx-analytics__new-contributors-header-actions">
              <input
                className="gfx-analytics__new-contributors-search"
                type="search"
                aria-label="Search new contributors"
                placeholder="Search name, username, email, status"
                value={newContributorsSearch}
                onChange={(event) => {
                  setNewContributorsSearch(event.target.value);
                  setNewContributorsPage(1);
                }}
              />
              <button
                type="button"
                className="gfx-analytics__customer-accounts-export"
                aria-label="Export New Contributors table as CSV"
                title="Export CSV"
                onClick={exportNewContributorsCsv}
                disabled={newContributorsLoading || Boolean(newContributorsError) || !newContributorsTotal || newContributorsExporting}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                ref={newContributorsCloseButtonRef}
                type="button"
                aria-label="Close New Contributors details"
                onClick={closeNewContributorsModal}
              >
                ×
              </button>
            </div>
          </header>
          <div className="gfx-analytics__customer-accounts-content">
            {newContributorsLoading ? <p role="status">Loading new contributors…</p> : null}
            {newContributorsError ? <p role="alert">{newContributorsError}</p> : null}
            {newContributorsExportStatus ? <p role="status">{newContributorsExportStatus}</p> : null}
            {!newContributorsLoading && !newContributorsError ? (
              <>
                <p className="gfx-analytics__customer-accounts-count">
                  Showing {newContributors.length ? (newContributorsPage - 1) * 20 + 1 : 0}–{Math.min(newContributorsPage * 20, newContributorsTotal)} of {formatNumber(newContributorsTotal)} contributors
                </p>
                <div className="gfx-analytics__customer-accounts-table-scroll">
                  <table aria-label="New Contributors account details">
                    <thead>
                      <tr>
                        {columns.map(({ key, label }) => {
                          if (key === "serialNumber") return <th scope="col" key={key}>{label}</th>;
                          const isActive = newContributorsSort.key === key;
                          const direction = isActive ? newContributorsSort.direction : "ascending";
                          const nextDirection = isActive && direction === "ascending" ? "descending" : "ascending";
                          return (
                            <th scope="col" key={key} aria-sort={isActive ? direction : "none"}>
                              <button
                                type="button"
                                className="gfx-analytics__customer-accounts-sort"
                                aria-label={`Sort by ${label} ${nextDirection}`}
                                onClick={() => toggleNewContributorsSort(key)}
                              >
                                <span>{label}</span>
                                <span aria-hidden="true">{isActive ? (direction === "ascending" ? "▲" : "▼") : "↕"}</span>
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedNewContributors.map((contributor, index) => (
                        <tr key={contributor.id}>
                          <td>{(newContributorsPage - 1) * 20 + index + 1}</td>
                          <td>{contributor.id}</td>
                          <td>{contributor.fullName || "Unknown"}</td>
                          <td>{contributor.username || "Unknown"}</td>
                          <td>{contributor.email || "Unknown"}</td>
                          <td>{contributor.status || "Unknown"}</td>
                          <td>{formatSubscriberDate(contributor.createdAt) || "Unknown"}</td>
                          <td>{formatContributorLastLogin(contributor.lastLoginAt)}</td>
                          <td>{formatNumber(Number(contributor.totalUploads || 0))}</td>
                          <td>{formatNumber(Number(contributor.approvedUploads || 0))}</td>
                          <td>{formatNumber(Number(contributor.pendingUploads || 0))}</td>
                          <td>{formatNumber(Number(contributor.rejectedUploads || 0))}</td>
                        </tr>
                      ))}
                      {!newContributors.length ? (
                        <tr><td colSpan={columns.length}>No new contributors match this date range and search.</td></tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={newContributorsPage}
                  totalPages={newContributorsTotalPages}
                  totalImages={newContributorsTotal}
                  setCurrentPage={setNewContributorsPage}
                  darkMode={isDarkMode}
                  totalLabel="New Contributors"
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
    setApprovedSoldAssetSort({ key: "orders", direction: "descending" });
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
          row.payingSubscribers != null &&
          Number.isFinite(Number(row.payingSubscribers)) &&
          row.recurringSubscribers != null &&
          Number.isFinite(Number(row.recurringSubscribers)) &&
          row.monthlyRecurringRevenue != null &&
          Number.isFinite(Number(row.monthlyRecurringRevenue)) &&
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
      } else if (activeRevenueDetail === "contributor") {
        csvRows.push(
          ["Currency", "Current revenue", "Previous period revenue", "Growth/degrowth"],
          ...contributorCurrencyComparisonRows.map((row) => [
            row.code,
            formatCurrencyByCode(row.current, row.code, "narrowSymbol"),
            formatCurrencyByCode(row.previous, row.code, "narrowSymbol"),
            row.label
          ]),
          [],
          ["Contributor", "Approved uploads", "Orders", ...revenueDetailCurrencyCodes],
          ...revenueDetailRows.map(({ name, orders, currencyValues }) => [
            name,
            (revenueDetailAnalytics?.approvedAssetContributorBreakdown || [])
              .find((row) => row.name === name)?.value ?? "",
            orders,
            ...currencyValues.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))
          ]),
          ["Total", "", revenueDetailRows.reduce((total, row) => total + (row.orders || 0), 0),
            ...revenueDetailTotals.map(({ code, amount }) => formatCurrencyByCode(amount, code, "narrowSymbol"))],
          [],
          ["Asset ID", "Asset", "Filename", "Contributor", "Type", "Category", "Collection", "Status", "Uploaded date", "Orders", "Downloads", ...revenueDetailCurrencyCodes],
          ...sortedApprovedSoldAssetRows.map((asset) => {
            const currencyValues = asset.currency_values || [];
            return [
              asset.asset_id || "",
              asset.name || "Untitled",
              asset.filename || "—",
              asset.contributor || "Unknown",
              asset.asset_type || "Unclassified",
              asset.category || "Uncategorized",
              asset.collection || "Other / Unassigned",
              asset.status || "Unknown",
              asset.uploaded_date || "",
              asset.orders || 0,
              asset.downloads || 0,
              ...revenueDetailCurrencyCodes.map((code) => {
                const amount = (currencyValues || [])
                  .filter((value) => String(value.currency || "").toUpperCase() === code)
                  .reduce((total, value) => total + Number(value.revenue || 0), 0);
                return formatCurrencyByCode(amount, code, "narrowSymbol");
              })
            ];
          }),
          [
            "",
            `Total (${approvedSoldAssetRows.length} assets; ${approvedSoldAssetTotals.uniqueOrderIds.size} unique orders; ${approvedSoldAssetTotals.assetOrderEntries} asset-order entries)`,
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            approvedSoldAssetTotals.uniqueOrderIds.size,
            approvedSoldAssetTotals.downloads,
            ...revenueDetailCurrencyCodes.map((code) => formatCurrencyByCode(
              approvedSoldAssetTotals.revenueByCurrency[code] || 0,
              code,
              "narrowSymbol"
            ))
          ]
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
          <div className="gfx-analytics__category-revenue-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap", padding: "20px 24px", borderBottom: `1px solid ${theme.border}` }}>
            <div className="gfx-analytics__category-revenue-title-group" style={{ flex: "1 1 220px", minWidth: 0 }}>
              <span className="gfx-analytics__category-revenue-eyebrow">Revenue insights</span>
              <div id="revenue-detail-modal-title" className="gfx-analytics__category-revenue-title">{activeRevenueDetailConfig.title}</div>
              <div className="gfx-analytics__category-revenue-subtitle">
                {isSubscriptionDetail
                  ? `Subscription activity for ${(revenueDetailDateRangeLabel || "custom range").toLowerCase()}. The active count includes currently active subscriptions only. MRR/ARR include active subscriptions with remaining quota plus subscriptions whose quota was fully completed within validity, even if their term has ended; values use stored amounts and durations, not verified paid revenue. Completions use the date the download quota was reached, while expirations and cancellations use their event dates. Pending, rejected, and revoked subscriptions are excluded from completed and expired counts.`
                  : `Detailed breakdown for ${(revenueDetailDateRangeLabel || "custom range").toLowerCase()}.`}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px", flex: "0 1 auto", flexWrap: "wrap", maxWidth: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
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
              </div>
              {isSearchableRevenueDetail ? (
                <input
                  type="search"
                  aria-label={revenueDetailSearchLabel}
                  placeholder={revenueDetailSearchPlaceholder}
                  value={revenueDetailSearchTerm}
                  onChange={(event) => setRevenueDetailSearchTerm(event.target.value)}
                  style={{ flex: "1 1 180px", width: "220px", minWidth: "120px", maxWidth: "min(220px, 34vw)", height: "40px", boxSizing: "border-box", padding: "8px 10px", border: `1px solid ${theme.border}`, borderRadius: "8px", background: theme.surface, color: theme.text, font: "inherit", fontSize: "0.84rem" }}
                />
              ) : null}
              <button
                type="button"
                className="gfx-analytics__category-revenue-export"
                aria-label={`Export ${activeRevenueDetailConfig.title} table as CSV`}
                onClick={exportRevenueDetailCsv}
                disabled={exportDisabled}
                title="Export CSV"
                style={{ cursor: exportDisabled ? "not-allowed" : "pointer", opacity: exportDisabled ? 0.6 : 1 }}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none">
                  <path d="M10 2.5v9m0 0 3.25-3.25M10 11.5 6.75 8.25M3.5 12.5v3A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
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
          </div>
          <div className="gfx-analytics__category-revenue-content" style={{ overflowY: "auto", padding: "18px 24px 24px" }}>
            {revenueDetailExportStatus ? (
              <div className="gfx-analytics__category-revenue-toolbar" style={{ display: "flex", alignItems: "center", marginBottom: "16px" }}>
                <span role="status" style={{ color: theme.muted, fontSize: "0.82rem" }}>{revenueDetailExportStatus}</span>
              </div>
            ) : null}
            {activeDateFilter?.range === "custom" && !hasValidDateRange ? (
              <div role="alert" style={{ marginBottom: "12px", color: theme.error, fontSize: "0.84rem" }}>
                {!activeDateFilter.startDate || !activeDateFilter.endDate
                  ? "Choose both dates to load revenue."
                  : "Start date must be on or before the end date."}
              </div>
            ) : null}
            {activeRevenueDetail === "contributor" ? (
              <>
                <section aria-label="Approved contributor asset totals" style={{ marginBottom: "16px" }}>
                  <h3 style={{ margin: "0 0 10px", color: theme.text, fontSize: "0.95rem" }}>Approved contributor asset totals for this range</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                    {[
                      {
                        label: "Unique orders",
                        value: formatNumber(approvedSoldAssetTotals.uniqueOrderIds.size),
                        subtitle: "Completed and paid orders containing approved assets"
                      },
                      {
                        label: "Downloads",
                        value: formatNumber(approvedSoldAssetTotals.downloads),
                        subtitle: "Downloads for approved sold assets"
                      }
                    ].map((metric) => (
                      <div key={metric.label} style={{ padding: "12px", border: `1px solid ${theme.border}`, borderRadius: "10px", background: isDarkMode ? "rgba(255,255,255,.03)" : "rgba(15,23,42,.02)" }}>
                        <strong style={{ display: "block", color: theme.muted, fontSize: "0.78rem" }}>{metric.label}</strong>
                        <span style={{ display: "block", marginTop: "5px", color: theme.text, fontWeight: 700 }}>{metric.value}</span>
                        <small style={{ display: "block", marginTop: "4px", color: theme.muted }}>{metric.subtitle}</small>
                      </div>
                    ))}
                  </div>
                  <p style={{ margin: "10px 0 0", color: theme.muted, fontSize: "0.8rem" }}>
                    Currency revenue below uses these same approved assets; other marketplace orders are excluded.
                  </p>
                </section>
                <section aria-label="Contributor revenue currency comparison" style={{ marginBottom: "16px" }}>
                  <h3 style={{ margin: "0 0 10px", color: theme.text, fontSize: "0.95rem" }}>Approved asset revenue by currency vs previous period</h3>
                  {contributorCurrencyComparisonRows.length ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                      {contributorCurrencyComparisonRows.map((row) => (
                        <div key={row.code} style={{ padding: "12px", border: `1px solid ${theme.border}`, borderRadius: "10px", background: isDarkMode ? "rgba(255,255,255,.03)" : "rgba(15,23,42,.02)" }}>
                          <strong style={{ display: "block", color: theme.text }}>{row.code}</strong>
                          <span style={{ display: "block", marginTop: "5px", color: theme.text }}>{formatCurrencyByCode(row.current, row.code, "narrowSymbol")}</span>
                          <small style={{ display: "block", marginTop: "4px", color: theme.muted }}>
                            Previous: {formatCurrencyByCode(row.previous, row.code, "narrowSymbol")}
                          </small>
                          <span style={{ display: "block", marginTop: "5px", color: row.change > 0 ? "#16a34a" : row.change < 0 ? "#dc2626" : theme.muted, fontWeight: 700 }}>
                            {row.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ color: theme.muted }}>No contributor revenue is available for the selected period.</div>
                  )}
                </section>
              </>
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
            {activeRevenueDetail === "contributor" ? (
              <section aria-label="Approved sold assets" style={{ marginTop: "20px" }}>
                <h3 style={{ margin: "0 0 10px", color: theme.text, fontSize: "0.95rem" }}>Approved assets sold in this period</h3>
                <p style={{ margin: "0 0 10px", color: theme.muted, fontSize: "0.8rem" }}>
                  {formatNumber(approvedSoldAssetTotals.uniqueOrderIds.size)} unique orders across these assets ({formatNumber(approvedSoldAssetTotals.assetOrderEntries)} asset-order entries).
                  There are {formatNumber(Number(revenueDetailAnalytics?.summary?.completedOrders || 0))} completed orders overall in this range; orders without an approved asset are not included below.
                </p>
                {approvedSoldAssetRows.length ? (
                  <div className="gfx-analytics__category-revenue-table-scroll" style={{ maxWidth: "100%", overflowX: "auto", overscrollBehaviorX: "contain" }}>
                    <table aria-label="Contributor approved sold asset details" style={{ width: "100%", minWidth: "980px", borderCollapse: "collapse", textAlign: "left" }}>
                      <thead>
                        <tr>
                          {approvedSoldAssetColumns.map((column) => {
                            const isSorted = approvedSoldAssetSort.key === column.key;
                            const nextDirection = isSorted && approvedSoldAssetSort.direction === "ascending" ? "descending" : "ascending";
                            return (
                              <th key={column.key} scope="col" aria-sort={isSorted ? approvedSoldAssetSort.direction : "none"} style={{ position: "sticky", top: 0, minWidth: column.key === "name" ? "180px" : "100px", padding: "9px 10px", background: theme.surface, color: theme.muted, borderBottom: `1px solid ${theme.border}`, fontSize: "0.76rem", textAlign: column.align, textTransform: "uppercase" }}>
                                <button
                                  className="gfx-analytics__category-revenue-currency-sort"
                                  type="button"
                                  aria-label={`Sort by ${column.ariaLabel} ${nextDirection}`}
                                  onClick={() => toggleApprovedSoldAssetSort(column.key)}
                                  style={{ display: "inline-flex", alignItems: "center", justifyContent: column.align === "right" ? "flex-end" : "flex-start", gap: "6px", width: "100%", padding: "3px 0", border: 0, background: "transparent", color: theme.muted, font: "inherit", cursor: "pointer", textAlign: column.align }}
                                >
                                  <span>{column.label}</span>
                                  <span aria-hidden="true">{isSorted ? (approvedSoldAssetSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                                </button>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {sortedApprovedSoldAssetRows.map((asset) => (
                          <tr key={asset.asset_id || `${asset.name}-${asset.filename}`} className="gfx-analytics__category-revenue-row">
                            <th scope="row" style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, fontWeight: 650 }}>{asset.name || "Untitled"}</th>
                            <td style={{ padding: "10px", color: theme.muted, borderBottom: `1px solid ${theme.border}` }}>{asset.asset_id || "—"}</td>
                            <td style={{ padding: "10px", color: theme.muted, borderBottom: `1px solid ${theme.border}` }}>{asset.filename || "—"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}` }}>{asset.contributor || "Unknown"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}` }}>{asset.asset_type || "Unclassified"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}` }}>{asset.category || "Uncategorized"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}` }}>{asset.collection || "Other / Unassigned"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}` }}>{asset.status || "Unknown"}</td>
                            <td style={{ padding: "10px", color: theme.muted, borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{asset.uploaded_date ? formatOrderDate(asset.uploaded_date) : "—"}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(asset.orders || 0)}</td>
                            <td style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{formatNumber(asset.downloads || 0)}</td>
                            {revenueDetailCurrencyCodes.map((code) => {
                              const amount = (asset.currency_values || [])
                                .filter((value) => String(value.currency || "").toUpperCase() === code)
                                .reduce((total, value) => total + Number(value.revenue || 0), 0);
                              return (
                                <td key={code} style={{ padding: "10px", color: theme.text, borderBottom: `1px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                                  {formatCurrencyByCode(amount, code, "narrowSymbol")}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="gfx-analytics__category-revenue-total-row">
                          <th scope="row" style={{ padding: "10px", color: theme.text, borderTop: `2px solid ${theme.border}`, fontWeight: 750 }}>
                            Total ({formatNumber(approvedSoldAssetRows.length)} assets; {formatNumber(approvedSoldAssetTotals.uniqueOrderIds.size)} unique orders)
                          </th>
                          <td colSpan={8} style={{ padding: "10px", color: theme.muted, borderTop: `2px solid ${theme.border}` }}>—</td>
                          <td style={{ padding: "10px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>
                            {formatNumber(approvedSoldAssetTotals.uniqueOrderIds.size)}
                          </td>
                          <td style={{ padding: "10px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", fontWeight: 750 }}>
                            {formatNumber(approvedSoldAssetTotals.downloads)}
                          </td>
                          {revenueDetailCurrencyCodes.map((code) => (
                            <td key={code} style={{ padding: "10px", color: theme.text, borderTop: `2px solid ${theme.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 750 }}>
                              {formatCurrencyByCode(approvedSoldAssetTotals.revenueByCurrency[code] || 0, code, "narrowSymbol")}
                            </td>
                          ))}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div style={{ color: theme.muted }}>No approved sold assets for the selected filters.</div>
                )}
              </section>
            ) : null}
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
    if (!isAverageSpendingModalOpen) return undefined;
    averageSpendingCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsAverageSpendingModalOpen(false);
        averageSpendingCardRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAverageSpendingModalOpen]);

  useEffect(() => {
    if (!isCustomerSegmentationModalOpen) return undefined;
    customerSegmentationCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsCustomerSegmentationModalOpen(false);
        setCustomerAccountsScope(null);
        customerSegmentationCardRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCustomerSegmentationModalOpen]);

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
    if (!isCustomerChurnModalOpen) return undefined;
    customerChurnCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeCustomerChurnModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCustomerChurnModalOpen]);

  useEffect(() => {
    if (!isSubscriptionChurnModalOpen) return undefined;
    subscriptionChurnCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeSubscriptionChurnModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubscriptionChurnModalOpen]);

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
  const approvedSoldAssetRows = activeRevenueDetail === "contributor"
    ? (revenueDetailAnalytics?.approvedSoldAssetBreakdown || []).filter((asset) => {
      const search = revenueDetailSearchTerm.trim().toLocaleLowerCase();
      if (!search) return true;
      return [
        asset.name,
        asset.filename,
        asset.asset_id,
        asset.contributor,
        asset.category,
        asset.collection
      ].some((value) => String(value || "").toLocaleLowerCase().includes(search));
    })
    : [];
  const approvedSoldAssetColumns = [
    { key: "name", label: "Asset", ariaLabel: "asset name", align: "left" },
    { key: "asset_id", label: "Asset ID", ariaLabel: "asset ID", align: "left" },
    { key: "filename", label: "Filename", ariaLabel: "filename", align: "left" },
    { key: "contributor", label: "Contributor", ariaLabel: "contributor", align: "left" },
    { key: "asset_type", label: "Type", ariaLabel: "type", align: "left" },
    { key: "category", label: "Category", ariaLabel: "category", align: "left" },
    { key: "collection", label: "Collection", ariaLabel: "collection", align: "left" },
    { key: "status", label: "Status", ariaLabel: "status", align: "left" },
    { key: "uploaded_date", label: "Uploaded", ariaLabel: "uploaded date", align: "left" },
    { key: "orders", label: "Orders", ariaLabel: "orders", align: "right" },
    { key: "downloads", label: "Downloads", ariaLabel: "downloads", align: "right" },
    ...revenueDetailCurrencyCodes.map((code) => ({
      key: code,
      label: code,
      ariaLabel: `${code} revenue`,
      align: "right"
    }))
  ];
  const getApprovedSoldAssetSortValue = (asset, key) => {
    if (!revenueDetailCurrencyCodes.includes(key)) return asset[key];
    return (asset.currency_values || [])
      .filter((value) => String(value.currency || "").toUpperCase() === key)
      .reduce((total, value) => total + Number(value.revenue || 0), 0);
  };
  const sortedApprovedSoldAssetRows = [...approvedSoldAssetRows].sort((first, second) => {
    const firstValue = getApprovedSoldAssetSortValue(first, approvedSoldAssetSort.key);
    const secondValue = getApprovedSoldAssetSortValue(second, approvedSoldAssetSort.key);
    let comparison;
    if (["orders", "downloads", ...revenueDetailCurrencyCodes].includes(approvedSoldAssetSort.key)) {
      comparison = Number(firstValue || 0) - Number(secondValue || 0);
    } else if (approvedSoldAssetSort.key === "uploaded_date") {
      const firstDate = Date.parse(firstValue || "");
      const secondDate = Date.parse(secondValue || "");
      comparison = Number.isFinite(firstDate) && Number.isFinite(secondDate)
        ? firstDate - secondDate
        : String(firstValue || "").localeCompare(String(secondValue || ""), undefined, { numeric: true, sensitivity: "base" });
    } else {
      const firstNumber = Number(firstValue);
      const secondNumber = Number(secondValue);
      comparison = approvedSoldAssetSort.key === "asset_id" &&
        firstValue !== null && firstValue !== undefined && String(firstValue) !== "" &&
        secondValue !== null && secondValue !== undefined && String(secondValue) !== "" &&
        Number.isFinite(firstNumber) && Number.isFinite(secondNumber)
        ? firstNumber - secondNumber
        : String(firstValue || "").localeCompare(String(secondValue || ""), undefined, { numeric: true, sensitivity: "base" });
    }
    return approvedSoldAssetSort.direction === "ascending" ? comparison : -comparison;
  });
  const toggleApprovedSoldAssetSort = (key) => {
    setApprovedSoldAssetSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };
  const approvedSoldAssetTotals = approvedSoldAssetRows.reduce(
    (totals, asset) => {
      totals.assetOrderEntries += Number(asset.orders || 0);
      totals.downloads += Number(asset.downloads || 0);
      for (const orderId of asset.order_ids || []) {
        if (orderId !== null && orderId !== undefined) totals.uniqueOrderIds.add(String(orderId));
      }
      for (const value of asset.currency_values || []) {
        const code = String(value.currency || "").trim().toUpperCase();
        if (code) totals.revenueByCurrency[code] = (totals.revenueByCurrency[code] || 0) + Number(value.revenue || 0);
      }
      return totals;
    },
    { assetOrderEntries: 0, uniqueOrderIds: new Set(), downloads: 0, revenueByCurrency: {} }
  );
  const previousContributorRevenueByCurrency = salesComparison?.previousContributorRevenueByCurrency || {};
  const contributorCurrencyComparisonRows = activeRevenueDetail === "contributor"
    ? [...new Set([
      ...revenueDetailCurrencyCodes,
      ...Object.keys(previousContributorRevenueByCurrency).map((code) => String(code).trim().toUpperCase())
    ].filter(Boolean))].map((code) => {
      const current = Number(approvedSoldAssetTotals.revenueByCurrency[code] || 0);
      const previous = Number(previousContributorRevenueByCurrency[code] || 0);
      const change = previous > 0
        ? ((current - previous) / previous) * 100
        : current > 0 ? 100 : 0;
      return {
        code,
        current,
        previous,
        change,
        label: previous === 0
          ? current > 0 ? "New revenue" : "→ 0.00%"
          : `${change > 0 ? "↑" : change < 0 ? "↓" : "→"} ${Math.abs(change).toFixed(2)}%`
      };
    })
    : [];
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
  const selectedRangeMonthlyRunRateCurrencyValues = subscriptionRunRateByCurrency.map((currency) => ({
    code: currency.name,
    amount: currency.selectedRangeMonthlyRecurringRevenue
  }));
  const annualRunRateCurrencyValues = subscriptionRunRateByCurrency.map((currency) => ({
    code: currency.name,
    amount: currency.annualRecurringRevenue,
    ...(() => {
      const code = String(currency.name || "").trim().toUpperCase();
      const previous = previousYearAnnualRevenueByCurrency[code];
      if (previousYearAnnualRevenueLoading) {
        return { trend: "…", trendColor: theme.muted, trendAriaLabel: `Loading last-year ${code} subscription revenue comparison` };
      }
      if (previousYearAnnualRevenueError) {
        return { trend: "Unavailable", trendColor: theme.error, trendAriaLabel: previousYearAnnualRevenueError };
      }
      if (previous === null || previous === undefined || !Number.isFinite(previous)) {
        return { trend: "N/A", trendColor: theme.muted, trendAriaLabel: `No last-year ${code} subscription revenue is available to compare` };
      }
      const current = Number(currency.annualRecurringRevenue || 0);
      if (current === previous) {
        return { trend: "→ 0.00%", trendColor: theme.muted, trendAriaLabel: `No change in ${code} from last year (${previous.toFixed(2)})` };
      }
      if (previous === 0) {
        return { trend: "↑ 100.00%", trendColor: "#16a34a", trendAriaLabel: `Growth of 100.00% in ${code} from 0.00` };
      }
      const percentage = ((current - previous) / previous) * 100;
      const isGrowth = percentage > 0;
      return {
        trend: `${isGrowth ? "↑" : "↓"} ${Math.abs(percentage).toFixed(2)}%`,
        trendColor: isGrowth ? "#16a34a" : "#dc2626",
        trendAriaLabel: `${isGrowth ? "Growth" : "Decline"} of ${Math.abs(percentage).toFixed(2)}% in ${code} from last year's ${previous.toFixed(2)}`
      };
    })()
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

  const contributorRevenueByCurrency = (analytics.contributorCurrencyBreakdown || []).reduce((totals, row) => {
    const code = String(row.currency || "").trim().toUpperCase();
    const revenue = Number(row.revenue || 0);
    if (/^[A-Z]{3}$/.test(code) && Number.isFinite(revenue)) {
      totals.set(code, (totals.get(code) || 0) + revenue);
    }
    return totals;
  }, new Map());
  const cardPreviousContributorRevenueByCurrency = salesComparison?.previousContributorRevenueByCurrency;
  const normalizedPreviousContributorRevenueByCurrency = new Map(
    Object.entries(cardPreviousContributorRevenueByCurrency || {})
      .map(([code, revenue]) => [String(code).trim().toUpperCase(), Number(revenue)])
      .filter(([code, revenue]) => /^[A-Z]{3}$/.test(code) && Number.isFinite(revenue))
  );
  const contributorRevenueCurrencyValues = [...new Set([
    ...contributorRevenueByCurrency.keys(),
    ...normalizedPreviousContributorRevenueByCurrency.keys()
  ])].map((code) => {
    const comparisonIndicator = getRangeComparisonIndicator({
      current: contributorRevenueByCurrency.get(code) || 0,
      previous: cardPreviousContributorRevenueByCurrency
        ? normalizedPreviousContributorRevenueByCurrency.get(code) ?? 0
        : undefined,
      metric: `${code} contributor revenue`,
      currentCurrency: code,
      previousCurrency: code
    });
    return {
      code,
      amount: contributorRevenueByCurrency.get(code) || 0,
      trend: comparisonIndicator.label,
      trendColor: comparisonIndicator.color,
      trendAriaLabel: comparisonIndicator.ariaLabel
    };
  });
  const contributorRevenueSubtitle = salesComparison?.previousDateRange?.startDate &&
    salesComparison?.previousDateRange?.endDate
    ? `All contributors · vs ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
    : `All contributors · ${salesTrendSubtitle}`;

  const customerLifetimeValueText = (analytics.customerLifetimeMetrics || [])
    .map((currency) => ({
      code: String(currency.name || "").trim().toUpperCase(),
      value: Number(currency.customerLifetimeValue || 0)
    }))
    .filter(({ code }) => /^[A-Z]{3}$/.test(code))
    .map(({ code, value }) => formatCurrencyByCode(value, code))
    .join(" ");

  const vipCustomerRows = analytics.customerSegmentation?.vipCustomers || [];
  const loyalCustomerRows = analytics.customerSegmentation?.loyalCustomers || [];
  const repeatCustomerRows = analytics.customerSegmentation?.repeatCustomers || [];
  const vipCustomerCount = vipCustomerRows.length;
  const loyalCustomerCount = loyalCustomerRows.length;
  const repeatCustomerCount = repeatCustomerRows.length;
  const customerSegmentationStats = [
    { key: "vip", label: "VIP Customers", value: vipCustomerCount, subtitle: "1000+ orders in 12 months" },
    { key: "loyal", label: "Loyal Customers", value: loyalCustomerCount, subtitle: "2+ orders in each of last 12 weeks" },
    { key: "repeat", label: "Repeat Customers", value: repeatCustomerCount, subtitle: "2 consecutive active months" }
  ];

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
        expanded: customerAccountsScope === "new" && !isCustomerSegmentationModalOpen,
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
      {
        title: "Average Spending",
        value: formatCurrency(summary.averageOrderValue || 0),
        valueItems: averageOrderValueCurrencyValues.map(({ code, amount }) => ({
          code,
          value: formatCurrencyByCode(amount, code)
        })),
        subtitle: "Average spend per order",
        onClick: () => {
          setAverageSpendingView("currency");
          setAverageSpendingCategory("all");
          setIsAverageSpendingModalOpen(true);
        },
        expanded: isAverageSpendingModalOpen,
        cardRef: averageSpendingCardRef
      },
      {
        title: "Customer Segmentation",
        value: "VIP / Loyal / New",
        subtitle: "Customer segment counts",
        onClick: openCustomerSegmentationModal,
        expanded: isCustomerSegmentationModalOpen,
        cardRef: customerSegmentationCardRef
      },
      {
        title: "Inactive Customers",
        value: formatNumber(summary.inactiveCustomers || 0),
        subtitle: "No login in the last 90 days",
        onClick: () => openCustomerAccountsModal("inactive", inactiveCustomersCardRef),
        expanded: customerAccountsScope === "inactive",
        cardRef: inactiveCustomersCardRef
      },
      {
        title: "Customer Churn",
        value: (() => {
          const lostCustomers = Number(summary.lostCustomers);
          const startingCustomers = Number(summary.startingCustomers);
          if (Number.isFinite(lostCustomers) && Number.isFinite(startingCustomers) && startingCustomers > 0) {
            return `${((lostCustomers / startingCustomers) * 100).toFixed(2)}%`;
          }
          const inactiveCustomers = Number(summary.inactiveCustomers);
          const oldCustomers = Number(summary.oldCustomers);
          if (Number.isFinite(inactiveCustomers) && Number.isFinite(oldCustomers) && oldCustomers > 0) {
            return `${((inactiveCustomers / oldCustomers) * 100).toFixed(2)}%`;
          }
          return "0.00%";
        })(),
        subtitle: "Lost Customers / Starting Customers × 100",
        onClick: () => setIsCustomerChurnModalOpen(true),
        expanded: isCustomerChurnModalOpen,
        cardRef: customerChurnCardRef
      }
    ],
    contributors: [
      {
        title: "New Contributors",
        value: formatNumber(summary.newContributors || 0),
        subtitle: `Contributor accounts created in selected range · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: newContributorGrowthComparisonIndicator.label,
        trendColor: newContributorGrowthComparisonIndicator.color,
        trendAriaLabel: newContributorGrowthComparisonIndicator.ariaLabel,
        onClick: openNewContributorsModal,
        expanded: isNewContributorsModalOpen,
        cardRef: newContributorsCardRef
      },
      {
        title: "Top Contributors",
        value: analytics.uploadContributorBreakdown?.[0]?.name || "No uploads in range",
        subtitle: analytics.uploadContributorBreakdown?.[0]
          ? `${formatNumber(analytics.uploadContributorBreakdown[0].value)} total uploads in selected range`
          : "No uploads in selected range",
        trend: topUploadContributorGrowthComparisonIndicator.label,
        trendColor: topUploadContributorGrowthComparisonIndicator.color,
        trendAriaLabel: topUploadContributorGrowthComparisonIndicator.ariaLabel,
        onClick: analytics.uploadContributorBreakdown?.length ? openTopUploadContributorsModal : null,
        expanded: isTopUploadContributorsModalOpen,
        cardRef: analytics.uploadContributorBreakdown?.length ? topUploadContributorsCardRef : undefined
      },
      {
        title: "Pending Reviews",
        value: formatNumber(summary.pendingAssets || 0),
        subtitle: "Content awaiting review",
        trend: pendingReviewsGrowthComparisonIndicator.label,
        trendColor: pendingReviewsGrowthComparisonIndicator.color,
        trendAriaLabel: pendingReviewsGrowthComparisonIndicator.ariaLabel,
        onClick: summary.pendingAssets > 0 ? openPendingAssetsModal : null,
        expanded: isPendingAssetsModalOpen,
        cardRef: summary.pendingAssets > 0 ? pendingAssetsCardRef : undefined
      },
      {
        title: "Approval Rate",
        value: `${currentApprovalRate.toFixed(2)}%`,
        subtitle: `${formatNumber(approvalRateApprovedUploads)} of ${formatNumber(approvalRateTotalUploads)} uploaded assets approved in selected range · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: approvalRateGrowthComparisonIndicator.label,
        trendColor: approvalRateGrowthComparisonIndicator.color,
        trendAriaLabel: approvalRateGrowthComparisonIndicator.ariaLabel,
        onClick: openApprovalRateModal,
        expanded: isApprovalRateModalOpen,
        cardRef: approvalRateCardRef
      },
      {
        title: "Rejection Rate",
        value: `${currentRejectionRate.toFixed(2)}%`,
        subtitle: `${formatNumber(rejectionRateRejectedUploads)} of ${formatNumber(rejectionRateTotalUploads)} uploaded assets rejected in selected range · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: rejectionRateGrowthComparisonIndicator.label,
        trendColor: rejectionRateGrowthComparisonIndicator.color,
        trendAriaLabel: rejectionRateGrowthComparisonIndicator.ariaLabel,
        onClick: openRejectionRateModal,
        expanded: isRejectionRateModalOpen,
        cardRef: rejectionRateCardRef
      },
      {
        title: "Contributor Revenue",
        currencyValues: contributorRevenueCurrencyValues,
        subtitle: contributorRevenueSubtitle,
        currencyValuesLayout: "contributor-revenue",
        onClick: () => toggleRevenueDetailModal("contributor"),
        expanded: activeRevenueDetail === "contributor",
        cardRef: registerRevenueDetailCard("contributor")
      },
      {
        title: "Contributor Downloads",
        value: topDownloadContributor?.name || "No downloads yet",
        subtitle: topDownloadContributor
          ? `${formatNumber(topDownloadContributor.value)} downloads by top contributor in selected range`
          : "No downloads in selected range",
        trend: topDownloadContributorGrowthComparisonIndicator.label,
        trendColor: topDownloadContributorGrowthComparisonIndicator.color,
        trendAriaLabel: topDownloadContributorGrowthComparisonIndicator.ariaLabel,
        onClick: openContributorDownloadsModal,
        expanded: isContributorDownloadsModalOpen,
        cardRef: contributorDownloadsCardRef
      },
      {
        title: "Top Ordered Asset",
        value: topOrderedAsset?.name || "No orders yet",
        subtitle: topOrderedAsset
          ? `${formatNumber(topOrderedAsset.orders)} times ordered in selected range`
          : "No ordered assets in selected range",
        trend: topOrderedAssetGrowthComparisonIndicator.label,
        trendColor: topOrderedAssetGrowthComparisonIndicator.color,
        trendAriaLabel: topOrderedAssetGrowthComparisonIndicator.ariaLabel,
        onClick: openAssetOrderDownloadsModal,
        expanded: isAssetOrderDownloadsModalOpen,
        cardRef: assetOrderDownloadsCardRef
      },
      {
        title: "Best Performing Contributors",
        value: topPerformingContributor?.name || "None yet",
        currencyValues: [...topPerformingContributorCurrencyValues]
          .map(([code, amount]) => ({ code, amount })),
        subtitle: topPerformingContributor
          ? "Currency-wise company revenue by top contributor in selected range"
          : "No contributor revenue in selected range",
        currencyValuesLayout: "horizontal",
        trend: topPerformingContributorGrowthComparisonIndicator.label,
        trendColor: topPerformingContributorGrowthComparisonIndicator.color,
        trendAriaLabel: topPerformingContributorGrowthComparisonIndicator.ariaLabel,
        onClick: openBestPerformingContributorsModal,
        expanded: isBestPerformingContributorsModalOpen,
        cardRef: bestPerformingContributorsCardRef
      },
      {
        title: "Lowest Performing Contributors",
        value: lowestPerformingContributor?.name || "None yet",
        subtitle: lowestPerformingContributor
          ? `${formatNumber(lowestPerformingContributor.orders)} minimum orders · ${formatNumber(lowestPerformingContributor.uploads)} uploads`
          : "No contributors with orders in selected range",
        trend: lowestPerformingContributorGrowthComparisonIndicator.label,
        trendColor: lowestPerformingContributorGrowthComparisonIndicator.color,
        trendAriaLabel: lowestPerformingContributorGrowthComparisonIndicator.ariaLabel,
        onClick: openLowestPerformingContributorsModal,
        expanded: isLowestPerformingContributorsModalOpen,
        cardRef: lowestPerformingContributorsCardRef
      },
      {
        title: "Best Contributor Upload Time",
        value: bestUploadHour
          ? formatUploadHourRange(bestUploadHour.hour)
          : "No upload time yet",
        subtitle: bestUploadHour
          ? `${formatNumber(bestUploadHour.value)} uploads by contributors in selected range`
          : "No contributor uploads in selected range",
        trend: bestUploadHourGrowthComparisonIndicator.label,
        trendColor: bestUploadHourGrowthComparisonIndicator.color,
        trendAriaLabel: bestUploadHourGrowthComparisonIndicator.ariaLabel,
        onClick: openUploadHourModal,
        expanded: isUploadHourModalOpen,
        cardRef: uploadHourCardRef
      },
      {
        title: "Inactive Contributors",
        value: formatNumber(summary.inactiveContributors || 0),
        subtitle: "No login in the past 90 days",
        onClick: openInactiveContributorsModal,
        expanded: isInactiveContributorsModalOpen,
        cardRef: inactiveContributorsCardRef
      }
    ],
    assets: [
      {
        title: "Assets Uploaded",
        value: formatNumber(approvalRateTotalUploads),
        subtitle: `Uploaded in ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: assetUploadsGrowthComparisonIndicator.label,
        trendColor: assetUploadsGrowthComparisonIndicator.color,
        trendAriaLabel: assetUploadsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("all"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "all",
        cardRef: assetInventoryCardRef
      },
      {
        title: "Published Assets",
        value: formatNumber(approvalRateApprovedUploads),
        subtitle: `Published in ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: publishedAssetsGrowthComparisonIndicator.label,
        trendColor: publishedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: publishedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("published"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "published",
        cardRef: publishedAssetsCardRef
      },
      {
        title: "Pending Assets",
        value: formatNumber(summary.pendingAssets || 0),
        subtitle: `Awaiting review · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: pendingAssetsGrowthComparisonIndicator.label,
        trendColor: pendingAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: pendingAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("pending"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "pending",
        cardRef: pendingAssetInventoryCardRef
      },
      {
        title: "Rejected Assets",
        value: formatNumber(rejectionRateRejectedUploads),
        subtitle: `Assets rejected in ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: rejectedAssetsGrowthComparisonIndicator.label,
        trendColor: rejectedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: rejectedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("rejected"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "rejected",
        cardRef: rejectedAssetInventoryCardRef
      },
      {
        title: "Featured Assets",
        value: formatNumber(summary.featuredAssets || 0),
        subtitle: `Marked as featured in ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: featuredAssetsGrowthComparisonIndicator.label,
        trendColor: featuredAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: featuredAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("featuredManagement"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "featuredManagement",
        cardRef: featuredAssetsCardRef
      },
      {
        title: "Trending Assets",
        value: formatNumber(summary.trendingAssets || 0),
        subtitle: `Downloaded in ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
          salesComparison?.previousDateRange?.startDate
            ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
            : "No comparable previous period"
        }`,
        trend: trendingAssetsGrowthComparisonIndicator.label,
        trendColor: trendingAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: trendingAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("trending"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "trending",
        cardRef: trendingAssetsCardRef
      },
      {
        title: "Most Viewed Assets",
        value: mostViewedAsset?.name || "No views yet",
        subtitle: mostViewedAsset
          ? `${formatNumber(mostViewedAsset.value)} recorded views · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No recorded views · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: mostViewedAssetsGrowthComparisonIndicator.label,
        trendColor: mostViewedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: mostViewedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("most-viewed"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "most-viewed",
        cardRef: mostViewedAssetsCardRef
      },
      {
        title: "Most Downloaded Assets",
        value: mostDownloadedAsset?.name || "No downloads yet",
        subtitle: mostDownloadedAsset
          ? `${formatNumber(mostDownloadedAsset.value)} actual downloads · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No actual downloads · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: mostDownloadedAssetsGrowthComparisonIndicator.label,
        trendColor: mostDownloadedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: mostDownloadedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("most-downloaded"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "most-downloaded",
        cardRef: mostDownloadedAssetsCardRef
      },
      {
        title: "Most Liked Assets",
        value: mostLikedAsset?.name || "No likes yet",
        subtitle: mostLikedAsset
          ? `${formatNumber(mostLikedAsset.value)} ${Number(mostLikedAsset.value) === 1 ? "like" : "likes"} · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No recorded likes · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: mostLikedAssetsGrowthComparisonIndicator.label,
        trendColor: mostLikedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: mostLikedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("most-liked"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "most-liked",
        cardRef: mostLikedAssetsCardRef
      },
      {
        title: "Lowest Liked Assets",
        value: lowestLikedAsset?.name || "No liked assets yet",
        subtitle: lowestLikedAsset
          ? `${formatNumber(lowestLikedAsset.value)} ${Number(lowestLikedAsset.value) === 1 ? "like" : "likes"} · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No assets with recorded likes · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: lowestLikedAssetsGrowthComparisonIndicator.label,
        trendColor: lowestLikedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: lowestLikedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("least-liked"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "least-liked",
        cardRef: lowestLikedAssetsCardRef
      },
      {
        title: "Most Favorited Assets",
        value: mostFavoritedAsset?.name || "No favorites yet",
        subtitle: mostFavoritedAsset
          ? `${formatNumber(mostFavoritedAsset.value)} ${Number(mostFavoritedAsset.value) === 1 ? "favorite" : "favorites"} · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No recorded favorites · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: mostFavoritedAssetsGrowthComparisonIndicator.label,
        trendColor: mostFavoritedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: mostFavoritedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("most-favorited"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "most-favorited",
        cardRef: mostFavoritedAssetsCardRef
      },
      {
        title: "Most Shared Assets",
        value: mostSharedAsset?.name || "No shares yet",
        subtitle: mostSharedAsset
          ? `${formatNumber(mostSharedAsset.value)} ${Number(mostSharedAsset.value) === 1 ? "share" : "shares"} · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"} · ${
            salesComparison?.previousDateRange?.startDate && salesComparison?.previousDateRange?.endDate
              ? `Compared with ${formatAnalyticsComparisonDateRange(salesComparison.previousDateRange)}`
              : "No comparable previous period"
          }`
          : `No recorded shares · ${formatAnalyticsDateRange(analytics.selectedDateRange) || ANALYTICS_DATE_RANGES.find(({ value }) => value === filters.range)?.label || "selected range"}`,
        trend: mostSharedAssetsGrowthComparisonIndicator.label,
        trendColor: mostSharedAssetsGrowthComparisonIndicator.color,
        trendAriaLabel: mostSharedAssetsGrowthComparisonIndicator.ariaLabel,
        onClick: () => openAssetInventoryModal("most-shared"),
        expanded: isAssetInventoryModalOpen && assetInventoryScope === "most-shared",
        cardRef: mostSharedAssetsCardRef
      }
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
      {
        title: "Active Subscribers",
        value: formatNumber(summary.activeSubscriptions || 0),
        subtitle: "Current paid custom subscriptions",
        trend: activeSubscribersComparisonIndicator.label,
        trendColor: activeSubscribersComparisonIndicator.color,
        trendAriaLabel: activeSubscribersComparisonIndicator.ariaLabel,
        onClick: openActiveSubscribersModal,
        expanded: isActiveSubscribersModalOpen,
        cardRef: activeSubscribersCardRef
      },
      {
        title: "Completed Subscribers",
        value: formatNumber(summary.completedSubscriptions || 0),
        subtitle: "Subscriptions marked as completed",
        trend: completedSubscribersComparisonIndicator.label,
        trendColor: completedSubscribersComparisonIndicator.color,
        trendAriaLabel: completedSubscribersComparisonIndicator.ariaLabel,
        onClick: openCompletedSubscribersModal,
        expanded: isCompletedSubscribersModalOpen,
        cardRef: completedSubscribersCardRef
      },
      {
        title: "Expired Subscribers",
        value: formatNumber(summary.expiredSubscriptions || 0),
        subtitle: "Expired custom subscriptions",
        trend: expiredSubscribersComparisonIndicator.label,
        trendColor: expiredSubscribersComparisonIndicator.color,
        trendAriaLabel: expiredSubscribersComparisonIndicator.ariaLabel,
        onClick: openExpiredSubscribersModal,
        expanded: isExpiredSubscribersModalOpen,
        cardRef: expiredSubscribersCardRef
      },
      {
        title: "Renewals",
        value: formatNumber(renewals.length),
        subtitle: "Renewed subscriptions in the selected range",
        trend: renewalsComparisonIndicator.label,
        trendColor: renewalsComparisonIndicator.color,
        trendAriaLabel: renewalsComparisonIndicator.ariaLabel,
        onClick: openRenewalsModal,
        expanded: isRenewalsModalOpen,
        cardRef: renewalsCardRef
      },
      {
        title: "Cancellations",
        value: formatNumber(cancellations.length),
        subtitle: "Recorded subscription cancellation events",
        trend: cancellationsComparisonIndicator.label,
        trendColor: cancellationsComparisonIndicator.color,
        trendAriaLabel: cancellationsComparisonIndicator.ariaLabel,
        onClick: openCancellationsModal,
        expanded: isCancellationsModalOpen,
        cardRef: cancellationsCardRef
      },
      {
        title: "Subscription Churn",
        value: `${currentSubscriptionChurnRate.toFixed(2)}%`,
        subtitle: "Subscriptions Not Renewed / Subscriptions Due for Renewal × 100",
        trend: subscriptionChurnComparisonIndicator.label,
        trendColor: subscriptionChurnComparisonIndicator.color,
        trendAriaLabel: subscriptionChurnComparisonIndicator.ariaLabel,
        onClick: () => setIsSubscriptionChurnModalOpen(true),
        expanded: isSubscriptionChurnModalOpen,
        cardRef: subscriptionChurnCardRef
      },
      {
        title: "Monthly Recurring Revenue",
        currencyValues: selectedRangeMonthlyRunRateCurrencyValues,
        currencyValuesLayout: "horizontal",
        subtitle: "Monthly run rate of active or quota-completed subscriptions",
        onClick: openMonthlyRecurringRevenueModal,
        expanded: isMonthlyRecurringRevenueModalOpen,
        cardRef: monthlyRecurringRevenueCardRef
      },
      {
        title: "Annual Recurring Revenue",
        currencyValues: annualRunRateCurrencyValues,
        currencyValuesLayout: "trend-grid",
        subtitle: "Annualized run rate of active or quota-completed subscriptions",
        trend: annualRecurringRevenueComparisonIndicator.label,
        trendColor: annualRecurringRevenueComparisonIndicator.color,
        trendAriaLabel: annualRecurringRevenueComparisonIndicator.ariaLabel
      },
      {
        title: "Plan Comparison",
        value: `${formatNumber(analytics.subscriptionPlanBreakdown.length)} plan/currency rows`,
        subtitle: "Compare collected payments and recurring MRR by plan",
        onClick: openPlanComparisonModal,
        expanded: isPlanComparisonModalOpen,
        cardRef: planComparisonCardRef
      }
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
    subscription: "Subscription activity, renewals, cancellations, recurring revenue, and retention risk insights.",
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

  const isSubscriptionGeoReach = activeSection === "subscription";
  const isContributorGeoReach = activeSection === "contributors";
  const isSingleSupportGrid = ["subscription", "contributors"].includes(activeSection);
  const subscriptionGeoDetails = Array.isArray(analytics.subscriptionGeographyDetails)
    ? analytics.subscriptionGeographyDetails
    : [];
  const subscriptionGeoOrders = Array.isArray(analytics.subscriptionGeographyOrders)
    ? analytics.subscriptionGeographyOrders
    : [];
  const subscriptionPlanBreakdownRows = Array.isArray(analytics.subscriptionPlanBreakdown)
    ? analytics.subscriptionPlanBreakdown
    : [];
  const subscriptionPlanNameByKey = new Map();
  [
    ...subscriptionGeoDetails,
    ...(isSubscriptionGeoReach ? subscriptionGeoOrders : []),
    ...subscriptionPlanBreakdownRows.map((row) => ({ planName: row.name }))
  ].forEach((row) => {
    const planName = row.planName || "Unknown";
    const planKey = planName.toLocaleLowerCase();
    const currentName = subscriptionPlanNameByKey.get(planKey);
    if (!currentName || planName < currentName) {
      subscriptionPlanNameByKey.set(planKey, planName);
    }
  });
  const normalizeSubscriptionGeoPlanName = (planName) => (
    subscriptionPlanNameByKey.get((planName || "Unknown").toLocaleLowerCase()) || planName || "Unknown"
  );
  const subscriptionGeoOrdersByBreakdown = new Map();
  const subscriptionGeoOrdersBySummary = new Map();
  if (isSubscriptionGeoReach) {
    subscriptionGeoOrders.forEach((order) => {
      const breakdown = {
        status: order.subscriptionStatus || order.orderStatus || "unknown",
        orderType: String(order.orderType || "subscription").replace(/_/g, " "),
        planName: normalizeSubscriptionGeoPlanName(order.planName),
        country: order.country || "Unknown",
        state: order.state || "—",
        city: order.city || "—",
        currency: order.currency || "INR",
        amount: 0,
        orders: 0
      };
      const key = JSON.stringify([
        breakdown.status,
        breakdown.orderType,
        breakdown.planName,
        breakdown.country,
        breakdown.state,
        breakdown.city,
        breakdown.currency
      ].map((value) => value.toLocaleLowerCase()));
      const currentBreakdown = subscriptionGeoOrdersByBreakdown.get(key) || { ...breakdown, key };
      currentBreakdown.amount += Number(order.amount || 0);
      currentBreakdown.orders += 1;
      subscriptionGeoOrdersByBreakdown.set(key, currentBreakdown);

      const summary = {
        status: breakdown.status,
        orderType: breakdown.orderType,
        planName: breakdown.planName,
        currency: breakdown.currency,
        amount: 0,
        orders: 0
      };
      const summaryKey = JSON.stringify([
        summary.status,
        summary.orderType,
        summary.planName,
        summary.currency
      ].map((value) => value.toLocaleLowerCase()));
      const currentSummary = subscriptionGeoOrdersBySummary.get(summaryKey) || { ...summary, key: summaryKey };
      currentSummary.amount += Number(order.amount || 0);
      currentSummary.orders += 1;
      subscriptionGeoOrdersBySummary.set(summaryKey, currentSummary);
    });
  }
  const subscriptionGeoOrderStatusOrder = ["pending", "rejected", "revoked", "completed"];
  const subscriptionGeoOrderSummaryGroups = Array.from(subscriptionGeoOrdersBySummary.values()).sort((left, right) => {
    const leftStatusRank = subscriptionGeoOrderStatusOrder.indexOf(left.status);
    const rightStatusRank = subscriptionGeoOrderStatusOrder.indexOf(right.status);
    return (
      (leftStatusRank === -1 ? subscriptionGeoOrderStatusOrder.length : leftStatusRank) -
        (rightStatusRank === -1 ? subscriptionGeoOrderStatusOrder.length : rightStatusRank) ||
      left.status.localeCompare(right.status) ||
      left.orderType.localeCompare(right.orderType) ||
      left.planName.localeCompare(right.planName, undefined, { sensitivity: "base" }) ||
      left.currency.localeCompare(right.currency)
    );
  });
  const subscriptionGeoOrderPlanCardsByKey = new Map();
  const getSubscriptionGeoOrderPlanCard = (planName) => {
    const planKey = planName.trim().toLocaleLowerCase();
    if (!planKey || planKey === "—" || planKey === "unknown") return null;
    const planCard = subscriptionGeoOrderPlanCardsByKey.get(planKey) || {
      planName: normalizeSubscriptionGeoPlanName(planName),
      breakdowns: [],
      metricsByCurrency: new Map()
    };
    subscriptionGeoOrderPlanCardsByKey.set(planKey, planCard);
    return planCard;
  };
  subscriptionPlanBreakdownRows.forEach((row) => {
    const planCard = getSubscriptionGeoOrderPlanCard(row.name || "Unknown");
    if (!planCard) return;
    const currency = String(row.currency || "INR").trim().toUpperCase() || "INR";
    const currencyMetrics = planCard.metricsByCurrency.get(currency) || {
      currency,
      orders: 0,
      revenue: 0,
      payingSubscribers: 0,
      recurringSubscribers: 0,
      purchaseActivityCount: 0,
      recordedPurchaseAmount: 0
    };
    currencyMetrics.orders += Number(row.orders || 0);
    currencyMetrics.revenue += Number(row.revenue || 0);
    currencyMetrics.payingSubscribers += Number(row.payingSubscribers || 0);
    currencyMetrics.recurringSubscribers += Number(row.recurringSubscribers || 0);
    currencyMetrics.purchaseActivityCount += Number(row.purchaseActivityCount || 0);
    currencyMetrics.recordedPurchaseAmount += Number(row.recordedPurchaseAmount || 0);
    planCard.metricsByCurrency.set(currency, currencyMetrics);
  });
  subscriptionGeoDetails.forEach((row) => {
    getSubscriptionGeoOrderPlanCard(row.planName || "Unknown");
  });
  subscriptionGeoOrderSummaryGroups.forEach((group) => {
    const planCard = getSubscriptionGeoOrderPlanCard(group.planName);
    if (!planCard) return;
    planCard.breakdowns.push(group);
  });
  const subscriptionGeoOrderPlanCards = Array.from(subscriptionGeoOrderPlanCardsByKey.values())
    .map((planCard) => ({
      ...planCard,
      metrics: Array.from(planCard.metricsByCurrency.values()).sort((left, right) => left.currency.localeCompare(right.currency))
    }))
    .sort((left, right) => left.planName.localeCompare(right.planName, undefined, { sensitivity: "base" }));
  const updatePlanSummaryCardsScroll = useCallback(() => {
    const node = planSummaryCardsScrollRef.current;
    const maxScrollLeft = node ? node.scrollWidth - node.clientWidth : 0;
    setPlanSummaryCardsScroll({
      canScrollLeft: Boolean(node && node.scrollLeft > 0),
      canScrollRight: Boolean(node && node.scrollLeft < maxScrollLeft - 1)
    });
  }, []);
  useEffect(() => {
    const node = planSummaryCardsScrollRef.current;
    if (!isSubscriptionGeoReach || !node) {
      updatePlanSummaryCardsScroll();
      return undefined;
    }

    updatePlanSummaryCardsScroll();
    node.addEventListener("scroll", updatePlanSummaryCardsScroll, { passive: true });
    window.addEventListener("resize", updatePlanSummaryCardsScroll);
    return () => {
      node.removeEventListener("scroll", updatePlanSummaryCardsScroll);
      window.removeEventListener("resize", updatePlanSummaryCardsScroll);
    };
  }, [isSubscriptionGeoReach, subscriptionGeoOrderPlanCards.length, updatePlanSummaryCardsScroll]);
  const subscriptionGeoOrderGroups = Array.from(subscriptionGeoOrdersByBreakdown.values()).sort((left, right) => {
    const leftStatusRank = subscriptionGeoOrderStatusOrder.indexOf(left.status);
    const rightStatusRank = subscriptionGeoOrderStatusOrder.indexOf(right.status);
    return (
      (leftStatusRank === -1 ? subscriptionGeoOrderStatusOrder.length : leftStatusRank) -
        (rightStatusRank === -1 ? subscriptionGeoOrderStatusOrder.length : rightStatusRank) ||
      left.status.localeCompare(right.status) ||
      left.orderType.localeCompare(right.orderType) ||
      left.planName.localeCompare(right.planName, undefined, { sensitivity: "base" }) ||
      left.country.localeCompare(right.country, undefined, { sensitivity: "base" }) ||
      left.state.localeCompare(right.state, undefined, { sensitivity: "base" }) ||
      left.city.localeCompare(right.city, undefined, { sensitivity: "base" }) ||
      left.currency.localeCompare(right.currency)
    );
  });
  const normalizedSubscriptionGeoOrderSearch = subscriptionGeoOrderSearch.trim().toLocaleLowerCase();
  const filteredSubscriptionGeoOrderGroups = subscriptionGeoOrderGroups.filter((group) => (
    [
      group.status,
      group.orderType,
      group.planName,
      group.country,
      group.state,
      group.city,
      group.currency
    ].some((value) => value.toLocaleLowerCase().includes(normalizedSubscriptionGeoOrderSearch))
  ));
  const filteredSubscriptionGeoOrderCount = filteredSubscriptionGeoOrderGroups.reduce(
    (total, group) => total + group.orders,
    0
  );
  const subscriptionGeoOrdersPageSize = 20;
  const subscriptionGeoOrdersTotalPages = Math.max(
    1,
    Math.ceil(filteredSubscriptionGeoOrderGroups.length / subscriptionGeoOrdersPageSize)
  );
  const safeSubscriptionGeoOrderPage = Math.min(subscriptionGeoOrderPage, subscriptionGeoOrdersTotalPages);
  const pagedSubscriptionGeoOrderGroups = filteredSubscriptionGeoOrderGroups.slice(
    (safeSubscriptionGeoOrderPage - 1) * subscriptionGeoOrdersPageSize,
    safeSubscriptionGeoOrderPage * subscriptionGeoOrdersPageSize
  );
  const exportSubscriptionGeoOrdersCsv = () => {
    if (!filteredSubscriptionGeoOrderGroups.length) return;
    const rows = [
      ["Status", "Order type", "Plan", "Country", "State / Province", "City", "Currency", "Amount", "Orders"],
      ...filteredSubscriptionGeoOrderGroups.map((group) => [
        group.status,
        group.orderType,
        group.planName,
        group.country,
        group.state,
        group.city,
        group.currency,
        group.amount,
        group.orders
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
    link.download = `orders-breakdown-${filters.range || "range"}-${getIndiaDateKey()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0);
  };
  const contributorUploadLocationsByKey = new Map();
  if (isContributorGeoReach) {
    (analytics.contributorUploadGeography || []).forEach((row) => {
      const country = String(row.country || "Unknown").trim() || "Unknown";
      const state = String(row.state || "—").trim() || "—";
      const city = String(row.city || "—").trim() || "—";
      const key = JSON.stringify([country, state, city].map((value) => value.toLocaleLowerCase()));
      const location = contributorUploadLocationsByKey.get(key) || {
        country,
        state,
        city,
        uploads: 0,
        latitude: null,
        longitude: null
      };
      location.uploads += Number(row.uploads || 0);
      if (location.latitude == null && row.latitude != null && Number.isFinite(Number(row.latitude))) {
        location.latitude = Number(row.latitude);
      }
      if (location.longitude == null && row.longitude != null && Number.isFinite(Number(row.longitude))) {
        location.longitude = Number(row.longitude);
      }
      contributorUploadLocationsByKey.set(key, location);
    });
  }
  const contributorUploadLocations = Array.from(contributorUploadLocationsByKey.values());
  const geoLocationRows = isContributorGeoReach
    ? contributorUploadLocations.map((row) => ({
      country: row.country,
      state: row.state,
      city: row.city,
      orders: row.uploads
    }))
    : isSubscriptionGeoReach
    ? subscriptionGeoDetails.map((row) => ({
      country: row.country,
      state: row.state,
      city: row.city,
      orders: row.orders
    }))
    : Array.isArray(analytics.geographyDetails) ? analytics.geographyDetails : [];
  const geoRevenueRows = isContributorGeoReach
    ? []
    : isSubscriptionGeoReach
    ? subscriptionGeoDetails.map((row) => ({
      name: row.country,
      currency: row.currency,
      revenue: row.revenue
    }))
    : Array.isArray(analytics.geographyCurrencyBreakdown)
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
  const geoSubscriptionPlansByLocation = new Map();
  if (isSubscriptionGeoReach) {
    subscriptionGeoDetails.forEach((row) => {
      const country = row.country || "Unknown";
      const state = row.state || "—";
      const city = row.city || "—";
      const planKey = (row.planName || "Unknown").toLocaleLowerCase();
      const planName = subscriptionPlanNameByKey.get(planKey) || row.planName || "Unknown";
      const key = [country, state, city, planName].map((value) => value.toLocaleLowerCase()).join("::");
      const locationPlan = geoSubscriptionPlansByLocation.get(key) || {
        country,
        state,
        city,
        planName,
        totalOrders: 0,
        ordersByCurrency: new Map(),
        revenueByCurrency: new Map()
      };
      const orders = Number(row.orders || 0);
      locationPlan.totalOrders += orders;
      locationPlan.ordersByCurrency.set(
        row.currency,
        (locationPlan.ordersByCurrency.get(row.currency) || 0) + orders
      );
      locationPlan.revenueByCurrency.set(
        row.currency,
        (locationPlan.revenueByCurrency.get(row.currency) || 0) + Number(row.revenue || 0)
      );
      geoSubscriptionPlansByLocation.set(key, locationPlan);
    });
  }
  let contributorUploadHierarchyRows = [];
  if (isContributorGeoReach) {
    const countries = new Map();
    contributorUploadLocations.forEach((location) => {
      const country = countries.get(location.country) || {
        country: location.country,
        uploads: 0,
        states: new Map(),
        citiesWithoutState: new Map()
      };
      country.uploads += location.uploads;
      if (location.state !== "—") {
        const stateKey = normalizeGeoName(location.state) || location.state.toLocaleLowerCase();
        const state = country.states.get(stateKey) || {
          state: location.state,
          uploads: 0,
          cities: new Map()
        };
        state.uploads += location.uploads;
        if (location.city !== "—") {
          const cityKey = normalizeGeoName(location.city) || location.city.toLocaleLowerCase();
          const city = state.cities.get(cityKey) || {
            city: location.city,
            uploads: 0
          };
          city.uploads += location.uploads;
          state.cities.set(cityKey, city);
        }
        country.states.set(stateKey, state);
      } else if (location.city !== "—") {
        const cityKey = normalizeGeoName(location.city) || location.city.toLocaleLowerCase();
        const city = country.citiesWithoutState.get(cityKey) || {
          city: location.city,
          uploads: 0,
        };
        city.uploads += location.uploads;
        country.citiesWithoutState.set(cityKey, city);
      }
      countries.set(location.country, country);
    });
    contributorUploadHierarchyRows = Array.from(countries.values())
      .sort((left, right) => right.uploads - left.uploads || left.country.localeCompare(right.country))
      .map((country) => ({
        ...country,
        key: `country:${country.country}`,
        states: Array.from(country.states.values())
          .sort((left, right) => right.uploads - left.uploads || left.state.localeCompare(right.state))
          .map((state) => ({
            ...state,
            key: JSON.stringify([country.country, state.state]),
            cities: Array.from(state.cities.values())
              .sort((left, right) => right.uploads - left.uploads || left.city.localeCompare(right.city))
              .map((city) => ({
                ...city,
                key: JSON.stringify([country.country, state.state, city.city])
              }))
          })),
        citiesWithoutState: Array.from(country.citiesWithoutState.values())
          .sort((left, right) => right.uploads - left.uploads || left.city.localeCompare(right.city))
          .map((city) => ({
            ...city,
            key: JSON.stringify([country.country, city.city])
          }))
      }));
  }
  const geoTableRows = isContributorGeoReach
    ? contributorUploadHierarchyRows
    : isSubscriptionGeoReach
    ? Array.from(geoSubscriptionPlansByLocation.values())
      .sort((left, right) => (
        right.totalOrders - left.totalOrders ||
        left.country.localeCompare(right.country) ||
        left.state.localeCompare(right.state) ||
        left.city.localeCompare(right.city) ||
        left.planName.localeCompare(right.planName)
      ))
      .map((locationPlan) => ({
        ...locationPlan,
        orderCurrencyValues: geoRevenueCurrencyCodes.map((code) => ({
          code,
          orders: locationPlan.ordersByCurrency.get(code) || 0
        })),
        currencyValues: geoRevenueCurrencyCodes.map((code) => ({
          code,
          amount: locationPlan.revenueByCurrency.get(code) || 0
        }))
      }))
    : geoRows.map((country) => {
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
  const geoTotalPages = Math.max(1, Math.ceil(geoTableRows.length / geoPageSize));
  const safeGeoPage = Math.min(geoPage, geoTotalPages);
  const pagedGeoRows = geoTableRows.slice((safeGeoPage - 1) * geoPageSize, safeGeoPage * geoPageSize);
  const visibleContributorUploadRows = isContributorGeoReach
    ? pagedGeoRows.flatMap((country) => {
      const countryExpanded = !collapsedContributorCountries.has(country.country);
      const rows = [{
        key: country.key,
        kind: "country",
        country: country.country,
        state: "",
        city: "",
        uploads: country.uploads,
        hasChildren: country.states.length > 0 || country.citiesWithoutState.length > 0,
        expanded: countryExpanded
      }];
      if (!countryExpanded) return rows;

      country.states.forEach((state) => {
        const stateExpanded = !collapsedContributorStates.has(state.key);
        rows.push({
          key: `state:${state.key}`,
          kind: "state",
          parentCountry: country.country,
          country: "",
          state: state.state,
          stateKey: state.key,
          city: "",
          uploads: state.uploads,
          hasChildren: state.cities.length > 0,
          expanded: stateExpanded
        });
        if (stateExpanded) {
          state.cities.forEach((city) => rows.push({
            key: `city:${city.key}`,
            kind: "city",
            country: "",
            state: "",
            city: city.city,
            uploads: city.uploads,
            hasChildren: false,
            expanded: false
          }));
        }
      });
      country.citiesWithoutState.forEach((city) => rows.push({
        key: `city:${city.key}`,
        kind: "city",
        country: "",
        state: "",
        city: city.city,
        uploads: city.uploads,
        hasChildren: false,
        expanded: false
      }));
      return rows;
    })
    : [];
  const toggleContributorCountry = (countryName) => {
    setCollapsedContributorCountries((current) => {
      const next = new Set(current);
      if (next.has(countryName)) next.delete(countryName);
      else next.add(countryName);
      return next;
    });
  };
  const toggleContributorState = (stateKey) => {
    setCollapsedContributorStates((current) => {
      const next = new Set(current);
      if (next.has(stateKey)) next.delete(stateKey);
      else next.add(stateKey);
      return next;
    });
  };
  const showGeoReachRevenue = activeSection !== "executive" && !isContributorGeoReach;
  const geoRevenueGridColumns = showGeoReachRevenue
    ? [
      "minmax(120px, 1fr)",
      "140px",
      "140px",
      ...(isSubscriptionGeoReach ? ["minmax(120px, 1fr)"] : []),
      ...(isSubscriptionGeoReach
        ? ["100px", ...geoRevenueCurrencyCodes.map(() => "minmax(88px, 1fr)")]
        : []),
      ...Array.from({ length: Math.max(1, geoRevenueCurrencyCodes.length) }, () => "minmax(112px, 1fr)")
    ].join(" ")
    : "minmax(120px, 1fr) 140px 140px 90px";
  const geoRevenueTableMinWidth = showGeoReachRevenue
    ? Math.max(
      540,
      400 +
        (isSubscriptionGeoReach
          ? 120 + 100 + geoRevenueCurrencyCodes.length * 88
          : 0) +
        Math.max(1, geoRevenueCurrencyCodes.length) * 112
    )
    : 540;
  const maxGeoOrders = Math.max(1, ...geoRows.map((row) => Number(row.orders || 0)));
  const focusedCountryMetrics = focusedCountry?.iso3
    ? geoRows.find((row) => getCountryISO3(row.country) === focusedCountry.iso3)
    : null;
  const geoColumnDividerStyle = isSubscriptionGeoReach
    ? { borderRight: `1px solid ${theme.border}`, paddingRight: "8px" }
    : {};
  const showProvinceBoundaries = Boolean(
    focusedCountry?.iso3 &&
    provinceBoundary?.countryIso === focusedCountry.iso3 &&
    provinceBoundary.geoJson &&
    mapPosition.zoom >= 2.4
  );
  const focusedProvinceFeature = showProvinceBoundaries
    ? provinceBoundary.geoJson.features.find((feature) => (
      geometryContainsPoint(feature.geometry, mapPosition.coordinates)
    ))
    : null;
  const focusedProvinceName = focusedProvinceFeature?.properties?.shapeName ||
    focusedProvinceFeature?.properties?.shapeNameAlt ||
    "";
  const highlightedCities = [];
  if (isSubscriptionGeoReach && focusedProvinceName && mapPosition.zoom >= 6) {
    const cityOrders = new Map();
    subscriptionGeoDetails.forEach((row) => {
      if (
        getCountryISO3(row.country) !== focusedCountry?.iso3 ||
        normalizeGeoName(row.state) !== normalizeGeoName(focusedProvinceName) ||
        !row.city ||
        row.city === "—" ||
        Number(row.orders || 0) <= 0
      ) {
        return;
      }
      const cityKey = normalizeGeoName(row.city);
      if (!cityKey) return;
      const city = cityOrders.get(cityKey) || { name: row.city, orders: 0 };
      city.orders += Number(row.orders || 0);
      cityOrders.set(cityKey, city);
    });
    highlightedCities.push(...Array.from(cityOrders.values()).map((city) => city.name));
  }
  const showCityHighlights = highlightedCities.length > 0;
  const showProvinceHighlights = showProvinceBoundaries && !showCityHighlights;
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
  const maxUploadCityCount = Math.max(
    1,
    ...contributorUploadLocations.map((location) => location.uploads)
  );
  const uploadCityColorScale = (uploads) => {
    const intensity = Math.min(1, Math.max(0, Number(uploads || 0) / maxUploadCityCount));
    const start = isDarkMode ? [58, 31, 36] : [254, 226, 226];
    const end = [220, 38, 38];
    const channels = start.map((channel, index) => Math.round(channel + (end[index] - channel) * intensity));
    return `rgb(${channels.join(", ")})`;
  };
  const uploadCityFeatures = isContributorGeoReach
    ? contributorUploadLocations
      .filter((location) => (
        location.city !== "—" &&
        Number.isFinite(location.latitude) &&
        Number.isFinite(location.longitude) &&
        location.uploads > 0
      ))
      .map((location) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [location.longitude, location.latitude]
        },
        properties: {
          country: location.country,
          state: location.state,
          city: location.city,
          uploadCount: location.uploads,
          uploadColor: uploadCityColorScale(location.uploads)
        }
      }))
    : [];

  const renderMiniMap = () => (
    <div className="gfx-analytics__panel gfx-analytics__geo" style={{ padding: "16px", borderRadius: "20px", border: `1px solid ${theme.border}`, background: theme.surface, boxShadow: theme.shadow }}>
      <div style={{ fontWeight: 700, marginBottom: "8px" }}>Geo Reach</div>
      <div style={{ color: theme.muted, fontSize: "0.86rem", marginBottom: "12px" }}>
        {isContributorGeoReach
          ? "Red shading shows contributor upload counts by saved upload-time location. Rejected or subsequently deleted uploads remain counted; uploads without saved location remain Unknown."
          : isSubscriptionGeoReach
          ? "Red highlights subscription purchases in the selected date range: countries at world view, provinces when zoomed in, and city markers at city zoom. The table below includes all order types and statuses."
          : "Explore order reach on the map. Country shading shows order volume; zoom in for streets and state/province boundaries."}
      </div>
      {isContributorGeoReach && (
        <div role="note" style={{ color: theme.muted, fontSize: "0.8rem", marginBottom: "12px" }}>
          Geo Reach counts finalized contributor uploads by upload date, even if they are later rejected or deleted. Older uploads without a reliable contributor identity cannot be verified.
        </div>
      )}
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
          highlightedCities={highlightedCities}
          uploadCityFeatures={uploadCityFeatures}
          showCityHighlights={showCityHighlights}
          showProvinceHighlights={showProvinceHighlights}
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
      {isContributorGeoReach ? (
        <div style={{ marginTop: "12px", overflowX: "auto" }}>
          <div
            role="table"
            aria-label="Contributor upload geography breakdown"
            style={{ minWidth: "620px" }}
          >
            <div
              role="row"
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(160px, 1.3fr) minmax(155px, 1.1fr) minmax(155px, 1.1fr) 100px",
                gap: "8px",
                color: theme.muted,
                fontSize: "0.78rem",
                fontWeight: 700,
                paddingBottom: "6px"
              }}
            >
              <span role="columnheader">Country</span>
              <span role="columnheader">State / Province</span>
              <span role="columnheader">City</span>
              <span role="columnheader" style={{ textAlign: "right" }}>Uploads</span>
            </div>
            {visibleContributorUploadRows.length ? visibleContributorUploadRows.map((row) => (
            <div
              key={row.key}
              role="row"
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(160px, 1.3fr) minmax(155px, 1.1fr) minmax(155px, 1.1fr) 100px",
                gap: "8px",
                minWidth: "620px",
                alignItems: "center",
                borderTop: `1px solid ${theme.border}`,
                padding: "9px 0",
                color: theme.muted,
                fontSize: "0.86rem"
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "6px", color: row.kind === "country" ? theme.text : theme.muted, fontWeight: row.kind === "country" ? 700 : 400 }}>
                {row.kind === "country" && row.hasChildren ? (
                  <button
                    type="button"
                    aria-label={`${row.expanded ? "Collapse" : "Expand"} ${row.country}`}
                    aria-expanded={row.expanded}
                    onClick={() => toggleContributorCountry(row.country)}
                    style={{ width: "20px", padding: 0, border: 0, background: "transparent", color: theme.accent, cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
                  >
                    {row.expanded ? "▾" : "▸"}
                  </button>
                ) : row.kind === "country" ? <span aria-hidden="true" style={{ width: "20px" }} /> : null}
                {row.kind === "country" ? row.country : ""}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "6px", paddingLeft: row.kind === "state" ? "16px" : 0, color: row.kind === "state" ? theme.text : theme.muted, fontWeight: row.kind === "state" ? 650 : 400 }}>
                {row.kind === "state" && row.hasChildren ? (
                  <button
                    type="button"
                    aria-label={`${row.expanded ? "Collapse" : "Expand"} ${row.state} in ${row.parentCountry}`}
                    aria-expanded={row.expanded}
                    onClick={() => toggleContributorState(row.stateKey)}
                    style={{ width: "20px", padding: 0, border: 0, background: "transparent", color: theme.accent, cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
                  >
                    {row.expanded ? "▾" : "▸"}
                  </button>
                ) : row.kind === "state" ? <span aria-hidden="true" style={{ width: "20px" }} /> : null}
                {row.kind === "state" ? row.state : ""}
              </span>
              <span style={{ paddingLeft: row.kind === "city" ? "32px" : 0, color: row.kind === "city" ? theme.text : theme.muted }}>
                {row.kind === "city" ? row.city : ""}
              </span>
              <strong style={{ color: "#dc2626", textAlign: "right" }}>
                {Number(row.uploads || 0).toLocaleString()}
              </strong>
            </div>
            )) : (
              <div style={{ padding: "14px 0", borderTop: `1px solid ${theme.border}`, color: theme.muted, fontSize: "0.86rem" }}>
                No upload geography is available for the selected date range.
              </div>
            )}
          </div>
        </div>
      ) : isSubscriptionGeoReach ? (
        <div style={{ marginTop: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
            <div style={{ fontWeight: 700, color: theme.text }}>Summary by plan</div>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                aria-label="Scroll plan cards left"
                disabled={!planSummaryCardsScroll.canScrollLeft}
                onClick={() => planSummaryCardsScrollRef.current?.scrollBy({ left: -262, behavior: "smooth" })}
                style={{ width: "32px", height: "32px", border: `1px solid ${theme.border}`, borderRadius: "8px", background: theme.surfaceAlt, color: theme.text, cursor: planSummaryCardsScroll.canScrollLeft ? "pointer" : "not-allowed", opacity: planSummaryCardsScroll.canScrollLeft ? 1 : 0.45 }}
              >
                <span aria-hidden="true">←</span>
              </button>
              <button
                type="button"
                aria-label="Scroll plan cards right"
                disabled={!planSummaryCardsScroll.canScrollRight}
                onClick={() => planSummaryCardsScrollRef.current?.scrollBy({ left: 262, behavior: "smooth" })}
                style={{ width: "32px", height: "32px", border: `1px solid ${theme.border}`, borderRadius: "8px", background: theme.surfaceAlt, color: theme.text, cursor: planSummaryCardsScroll.canScrollRight ? "pointer" : "not-allowed", opacity: planSummaryCardsScroll.canScrollRight ? 1 : 0.45 }}
              >
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
          <section
            ref={planSummaryCardsScrollRef}
            className="gfx-analytics__subscription-plan-cards"
            aria-label="Summary cards by plan"
            style={{ display: "flex", flexWrap: "nowrap", gap: "12px", overflowX: "auto", scrollBehavior: "smooth", scrollSnapType: "x proximity", paddingBottom: "4px" }}
          >
            {subscriptionGeoOrderPlanCards.map((planCard) => (
              <article
                key={planCard.planName.toLocaleLowerCase()}
                aria-label={`${planCard.planName} plan summary`}
                style={{ flex: "0 0 250px", minWidth: 0, padding: "11px", border: `1px solid ${theme.border}`, borderRadius: "12px", background: theme.surfaceAlt, color: theme.text, scrollSnapAlign: "start" }}
              >
                <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem", fontWeight: 700 }}>{planCard.planName}</h3>
                <div style={{ display: "grid", gap: "8px" }}>
                  {planCard.breakdowns.length ? planCard.breakdowns.map((group) => (
                    <div
                      key={group.key}
                      role="group"
                      aria-label={`${group.status} ${group.orderType} ${group.currency}`}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", padding: "7px 0", borderTop: `1px solid ${theme.border}` }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, textTransform: "capitalize" }}>{group.status}</div>
                        <div style={{ color: theme.muted, fontSize: "0.72rem", overflowWrap: "anywhere" }}>{group.orderType} · {group.currency}</div>
                      </div>
                      <div style={{ flexShrink: 0, textAlign: "right" }}>
                        <div style={{ fontWeight: 700 }}>{formatCurrencyByCode(group.amount, group.currency)}</div>
                        <div style={{ color: theme.muted, fontSize: "0.72rem" }}>
                          {group.orders} {group.orderType.includes("download")
                            ? group.orders === 1 ? "record" : "records"
                            : group.orders === 1 ? "order" : "orders"}
                        </div>
                      </div>
                    </div>
                  )) : (
                    <div style={{ padding: "7px 0", borderTop: `1px solid ${theme.border}`, color: theme.muted, fontSize: "0.75rem" }}>
                      No status-wise orders in this range.
                    </div>
                  )}
                  {planCard.metrics.length > 0 && (
                    <div style={{ paddingTop: "7px", borderTop: `1px solid ${theme.border}` }}>
                      <div style={{ marginBottom: "5px", fontWeight: 600, fontSize: "0.75rem" }}>Plan analytics by currency</div>
                      <div style={{ display: "grid", gap: "5px" }}>
                        {planCard.metrics.map((metric) => (
                          <div key={metric.currency} role="group" aria-label={`${metric.currency} plan metrics`} style={{ color: theme.muted, fontSize: "0.7rem", overflowWrap: "anywhere" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                              <span>{metric.currency} · {metric.orders} paid {metric.orders === 1 ? "order" : "orders"}</span>
                              <strong style={{ color: theme.text }}>{formatCurrencyByCode(metric.revenue, metric.currency)}</strong>
                            </div>
                            <div>Recurring: {metric.recurringSubscribers} · Activity: {metric.purchaseActivityCount}</div>
                            {metric.purchaseActivityCount > 0 && (
                              <div>Recorded amount: {formatCurrencyByCode(metric.recordedPurchaseAmount, metric.currency)}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
            {!subscriptionGeoOrderPlanCards.length && (
              <div style={{ flex: "0 0 250px", padding: "14px", border: `1px solid ${theme.border}`, borderRadius: "12px", color: theme.muted, textAlign: "center" }}>
                No plan orders found for the selected date range.
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          <div style={{ marginTop: "12px", overflowX: "auto" }}>
            <div style={{ display: "grid", gridTemplateColumns: geoRevenueGridColumns, gap: "8px", minWidth: `${geoRevenueTableMinWidth}px`, color: theme.muted, fontSize: "0.78rem", fontWeight: 700, paddingBottom: "6px" }}>
              <span style={geoColumnDividerStyle}>Country</span>
              <span style={geoColumnDividerStyle}>State / Province</span>
              <span style={geoColumnDividerStyle}>City</span>
              {showGeoReachRevenue && geoRevenueCurrencyCodes.length
                ? geoRevenueCurrencyCodes.map((code) => <span key={code} style={{ ...geoColumnDividerStyle, textAlign: "right" }}>Revenue ({code})</span>)
                : <span style={{ ...geoColumnDividerStyle, textAlign: "right" }}>{showGeoReachRevenue ? "Revenue" : "Orders"}</span>}
            </div>
            {pagedGeoRows.length > 0 ? pagedGeoRows.map((item, index) => (
              <div key={`${item.country}-${item.state}-${item.city}-${index}`} style={{ display: "grid", gridTemplateColumns: geoRevenueGridColumns, gap: "8px", minWidth: `${geoRevenueTableMinWidth}px`, alignItems: "center", borderTop: `1px solid ${theme.border}`, padding: "9px 0", color: theme.muted, fontSize: "0.86rem" }}>
                <strong style={{ ...geoColumnDividerStyle, color: theme.text }}>{item.country || "Unknown"}</strong>
                <div style={geoColumnDividerStyle}>
                  <span>{item.state || "—"}</span>
                  {item.topState && (
                    <span style={{ display: "block", color: "#dc2626", fontWeight: 700, marginTop: "2px" }}>
                      Top: {item.topState} ({item.topStateOrders})
                    </span>
                  )}
                </div>
                <div style={geoColumnDividerStyle}>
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
                      <strong key={`${item.country}-${code}`} style={{ ...geoColumnDividerStyle, color: theme.accent, textAlign: "right" }}>
                        {formatCurrencyByCode(amount, code, "narrowSymbol")}
                      </strong>
                    ))
                    : <span style={{ ...geoColumnDividerStyle, textAlign: "right" }}>—</span>
                  : <strong style={{ ...geoColumnDividerStyle, color: theme.accent, textAlign: "right" }}>{Number(item.orders || 0).toLocaleString()}</strong>}
              </div>
            )) : (
              <div style={{ padding: "14px 0", color: theme.muted, fontSize: "0.86rem" }}>
                {showGeoReachRevenue ? "No geographic revenue data available." : "No geographic order data available."}
              </div>
            )}
          </div>
          {geoTableRows.length > geoPageSize && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px" }}>
              <button type="button" onClick={() => setGeoPage((page) => Math.max(1, page - 1))} disabled={safeGeoPage === 1} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeGeoPage === 1 ? "not-allowed" : "pointer" }}>Previous</button>
              <span style={{ color: theme.muted, fontSize: "0.82rem" }}>Page {safeGeoPage} of {geoTotalPages}</span>
              <button type="button" onClick={() => setGeoPage((page) => Math.min(geoTotalPages, page + 1))} disabled={safeGeoPage === geoTotalPages} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeGeoPage === geoTotalPages ? "not-allowed" : "pointer" }}>Next</button>
            </div>
          )}
        </>
      )}
      {isSubscriptionGeoReach && (
        <div style={{ marginTop: "18px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", marginBottom: "10px" }}>
            <div style={{ fontWeight: 700, color: theme.text }}>
              All orders by type, location &amp; status <span style={{ color: theme.muted, fontWeight: 500 }}>({filteredSubscriptionGeoOrderCount} of {subscriptionGeoOrders.length} orders)</span>
            </div>
            <input
              type="search"
              aria-label="Search all orders breakdown"
              placeholder="Search type, plan, place, status"
              value={subscriptionGeoOrderSearch}
              onChange={(event) => {
                setSubscriptionGeoOrderSearch(event.target.value);
                setSubscriptionGeoOrderPage(1);
              }}
              style={{ minWidth: "260px", maxWidth: "100%", padding: "8px 10px", border: `1px solid ${theme.border}`, borderRadius: "8px", background: theme.surfaceAlt, color: theme.text }}
            />
            <button
              className="gfx-analytics__subscription-geo-export"
              type="button"
              aria-label="Export all orders breakdown as CSV"
              title="Export CSV"
              onClick={exportSubscriptionGeoOrdersCsv}
              disabled={!filteredSubscriptionGeoOrderGroups.length}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none">
                <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="gfx-analytics__subscription-sales-table" aria-label="All orders breakdown" style={{ width: "100%", minWidth: "100%", borderCollapse: "collapse", color: theme.text, fontSize: "0.82rem" }}>
              <thead>
                <tr>
                  {["Status", "Order type", "Plan", "Country", "State / Province", "City", "Currency", "Amount", "Orders"].map((label) => (
                    <th key={label} scope="col" style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, background: theme.surfaceAlt, color: theme.muted, textAlign: "left" }}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedSubscriptionGeoOrderGroups.map((group) => (
                  <tr key={group.key}>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.status}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.orderType}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.planName}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.country}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.state}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.city}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}` }}>{group.currency}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, borderRight: `1px solid ${theme.border}`, textAlign: "right" }}>{formatCurrencyByCode(group.amount, group.currency)}</td>
                    <td style={{ padding: "9px 10px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>{group.orders}</td>
                  </tr>
                ))}
                {!pagedSubscriptionGeoOrderGroups.length && (
                  <tr>
                    <td colSpan={9} style={{ padding: "14px 10px", borderBottom: `1px solid ${theme.border}`, color: theme.muted, textAlign: "center" }}>
                      {subscriptionGeoOrders.length
                        ? "No orders match this search."
                        : "No orders found for the selected date range."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredSubscriptionGeoOrderGroups.length > subscriptionGeoOrdersPageSize && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginTop: "10px" }}>
              <button type="button" onClick={() => setSubscriptionGeoOrderPage((page) => Math.max(1, page - 1))} disabled={safeSubscriptionGeoOrderPage === 1} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeSubscriptionGeoOrderPage === 1 ? "not-allowed" : "pointer" }}>Previous</button>
              <span style={{ color: theme.muted, fontSize: "0.82rem" }}>Page {safeSubscriptionGeoOrderPage} of {subscriptionGeoOrdersTotalPages}</span>
              <button type="button" onClick={() => setSubscriptionGeoOrderPage((page) => Math.min(subscriptionGeoOrdersTotalPages, page + 1))} disabled={safeSubscriptionGeoOrderPage === subscriptionGeoOrdersTotalPages} style={{ border: `1px solid ${theme.border}`, borderRadius: "8px", padding: "7px 10px", background: theme.surfaceAlt, color: theme.text, cursor: safeSubscriptionGeoOrderPage === subscriptionGeoOrdersTotalPages ? "not-allowed" : "pointer" }}>Next</button>
            </div>
          )}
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
                <div className={`gfx-analytics__section-panel${activeSection === "sales" ? " gfx-analytics__sales-section" : ""}${activeSection === "assets" ? " gfx-analytics__asset-section" : ""}`} style={{ padding: "20px", borderRadius: "24px", background: theme.surface, border: `1px solid ${theme.border}`, boxShadow: theme.shadow }}>
                  <div style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "8px" }}>{activeSectionTitle}</div>
                  <div style={{ color: theme.muted, fontSize: "0.9rem", marginBottom: "16px" }}>{activeSectionDescription}</div>
                  <div className="gfx-analytics__metric-grid" style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    {activeSectionMetrics.map((metric) => metric.title === "Customer Segmentation"
                      ? renderCustomerSegmentationCard()
                      : renderMetricCard(metric.title, metric.value, metric.subtitle, metric.controls, metric.currencyValues, metric.onClick, metric.expanded, metric.cardRef, metric.currencyValuesLayout, metric.trend, metric.trendColor, metric.trendAriaLabel, metric.details, metric.valueColor, metric.valueItems))}
                  </div>
                  {activeSection === "customers" && customerAccountsScope && !isCustomerSegmentationModalOpen ? renderCustomerAccountsModal() : null}
                  {activeSection === "customers" && isPurchaseFrequencyModalOpen ? renderCustomerInsightsModal() : null}
                  {activeSection === "customers" && isAverageSpendingModalOpen ? renderCustomerInsightsModal("average") : null}
                  {activeSection === "customers" && isCustomerChurnModalOpen ? renderCustomerChurnModal() : null}
                  {activeSection === "contributors" && isNewContributorsModalOpen ? renderNewContributorsModal() : null}
                  {activeSection === "contributors" && isTopUploadContributorsModalOpen ? renderTopUploadContributorsModal() : null}
                  {activeSection === "contributors" && isContributorDownloadsModalOpen ? renderContributorDownloadsModal() : null}
                  {activeSection === "contributors" && isAssetOrderDownloadsModalOpen ? renderAssetOrderDownloadsModal() : null}
                  {activeSection === "contributors" && isBestPerformingContributorsModalOpen ? renderBestPerformingContributorsModal() : null}
                  {activeSection === "contributors" && isLowestPerformingContributorsModalOpen ? renderBestPerformingContributorsModal("lowest") : null}
                  {activeSection === "contributors" && isUploadHourModalOpen ? renderUploadHourModal() : null}
                  {activeSection === "contributors" && isInactiveContributorsModalOpen ? renderInactiveContributorsModal() : null}
                  {activeSection === "contributors" && isPendingAssetsModalOpen ? renderPendingAssetsModal() : null}
                  {activeSection === "contributors" && (isApprovalRateModalOpen || isRejectionRateModalOpen) ? renderContributorRateModal() : null}
                  {activeSection === "subscription" && isActiveSubscribersModalOpen ? renderActiveSubscribersModal() : null}
                  {activeSection === "subscription" && isCompletedSubscribersModalOpen ? renderCompletedSubscribersModal() : null}
                  {activeSection === "subscription" && isExpiredSubscribersModalOpen ? renderExpiredSubscribersModal() : null}
                  {activeSection === "subscription" && isRenewalsModalOpen ? renderRenewalsModal() : null}
                  {activeSection === "subscription" && isCancellationsModalOpen ? renderCancellationsModal() : null}
                  {activeSection === "subscription" && isSubscriptionChurnModalOpen ? renderSubscriptionChurnModal() : null}
                  {activeSection === "subscription" && isMonthlyRecurringRevenueModalOpen ? renderMonthlyRecurringRevenueModal() : null}
                  {activeSection === "subscription" && isPlanComparisonModalOpen ? renderPlanComparisonModal() : null}
                  {activeSection === "assets" && isAssetInventoryModalOpen ? renderAssetInventoryModal() : null}
                  {activeSection === "sales" && isTopSellingAssetModalOpen ? renderTopSellingAssetModal() : null}
                  {["sales", "customers"].includes(activeSection) && isRepeatPurchaseModalOpen ? renderRepeatPurchaseModal() : null}
                  {["revenue", "sales"].includes(activeSection) && isCategoryRevenueModalOpen ? renderCategoryRevenueModal() : null}
                  {(
                    activeSection === "revenue" ||
                    (activeSection === "contributors" && activeRevenueDetail === "contributor")
                  ) && activeRevenueDetail ? renderRevenueDetailModal() : null}
                </div>
              )}

              {activeSection === "revenue" ? (
                <div className="gfx-analytics__revenue-geo">
                  {renderMiniMap()}
                </div>
              ) : (
                <div className={`gfx-analytics__support-grid${isSingleSupportGrid ? " gfx-analytics__support-grid--single" : ""}${activeSection === "assets" ? " gfx-analytics__support-grid--assets" : ""}`} style={{ display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
                  {renderMiniMap()}
                  {isSingleSupportGrid ? null : renderInsightPanel()}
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
              {isCustomerSegmentationModalOpen ? renderCustomerSegmentationModal() : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
