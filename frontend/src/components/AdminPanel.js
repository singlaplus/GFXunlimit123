import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import axios from "axios";
import { toast } from "react-toastify";
import "./AdminPanel.css";
import Pagination from "./Pagination";
import EmailActionButton from "./EmailActionButton";
import { buildAuthHeaders as getAuthHeaders, getEffectiveAuthToken } from "../utils/authSession";
import AdminEmailSettings from "../pages/AdminEmailSettings";
import AdminEmailLogs from "../pages/AdminEmailLogs";
import AdminNewsletter from "../pages/AdminNewsletter";
import AdminEmailScheduled from "../pages/AdminEmailScheduled";
import AdminPromotionsPanel from "./AdminPromotionsPanel";
import AdminEmailTemplates from "../pages/AdminEmailTemplates";
import AdminEmailQueue from "../pages/AdminEmailQueue";
import AdminNotificationRules from "../pages/AdminNotificationRules";
import AdminEmailAnalytics from "../pages/AdminEmailAnalytics";
import AdminBackupPage from "../pages/AdminBackupPage";
import TaxMailSMTPSettings from "./TaxMailSMTPSettings";
import TaxMailTemplates from "./TaxMailTemplates";
import { limitWords, formatKeywords } from "../utils/uploadInputLimits";
import { getAssetPreviewUrl, getAssetThumbnailUrl } from "../utils/assetPreview";
import { ADMIN_ROUTE_BASE_PATH } from "../utils/routeState";
import {
  formatIndiaDate,
  formatIndiaDateTime,
  formatIndiaDateTimeLocal,
  indiaDateTimeLocalToISOString,
  getIndiaDateKey
} from "../utils/indiaTime";
import AssetThumbnail from "./AssetThumbnail";
import UpcomingAssetRibbons from "./UpcomingAssetRibbons";
import SitemapGenerationPanel from "./SitemapGenerationPanel";
import LinksScanPanel from "./LinksScanPanel";
import LoginSecurityDetailsModal from "./LoginSecurityDetailsModal";

const CATEGORY_STORAGE_KEY = "asset-categories";
const COLLECTION_STORAGE_KEY = "asset-collections";
const ASSET_STORAGE_CARD_COUNT_KEY = "admin-assets-connection-card-count";
const THUMBNAIL_STORAGE_CARD_COUNT_KEY = "admin-thumbnails-connection-card-count";
const USER_DELETE_COOLING_PERIOD_MINUTES = 60;
const ADMIN_DASHBOARD_SECTION_STORAGE_KEY = "admin-dashboard-section";
const ADMIN_DASHBOARD_SECTIONS = new Set(["dashboard", "contributor-approval", "customer-approval"]);
const CUSTOMER_DETAILS_PAGE_SIZE = 10;

const sortTodayReviewedAssetsFirst = (assets) => {
  const today = getIndiaDateKey(new Date());
  return [...(Array.isArray(assets) ? assets : [])].sort((left, right) => {
    const leftApproved = String(left?.status || "").trim().toLowerCase() === "approved";
    const rightApproved = String(right?.status || "").trim().toLowerCase() === "approved";
    const leftToday = leftApproved && getIndiaDateKey(left.reviewed_at || left.updated_at || left.created_at) === today;
    const rightToday = rightApproved && getIndiaDateKey(right.reviewed_at || right.updated_at || right.created_at) === today;
    if (leftToday !== rightToday) return leftToday ? -1 : 1;

    const leftTime = Date.parse(left.reviewed_at || left.updated_at || left.created_at || "") || 0;
    const rightTime = Date.parse(right.reviewed_at || right.updated_at || right.created_at || "") || 0;
    if (leftTime !== rightTime) return rightTime - leftTime;
    return Number(right?.id || 0) - Number(left?.id || 0);
  });
};
const CUSTOMER_DETAILS_COLUMNS = [
  ["id", "ID"],
  ["full_name", "Full name"],
  ["username", "Username"],
  ["email", "Email"],
  ["identity_number", "Identity number"],
  ["role", "Role"],
  ["credits", "Credits"],
  ["customer_order_count", "Orders placed"],
  ["customer_sales_amount", "Sales amount"],
  ["favorite_count", "Favorites"],
  ["cart_product_count", "Cart products"],
  ["status", "Status"],
  ["otp_enabled", "OTP enabled"],
  ["created_at", "Joining date"],
  ["last_login_at", "Last login"],
  ["login_monitoring_active", "Monitoring active"],
  ["login_monitoring_until", "Monitoring expiry timer"],
  ["support_message_count", "Support messages received"]
];
const CUSTOMER_DETAILS_SEARCH_FIELDS = [
  ["full_name", "Full name"],
  ["username", "Username"],
  ["email", "Email"],
  ["identity_number", "Identity number"]
];
const DEFAULT_THUMBNAIL_FORMATS = ["jpg", "png", "eps", "psd", "video"];
const THUMBNAIL_FORMAT_OPTIONS = [
  ["jpg", "JPG / JPEG"],
  ["png", "PNG"],
  ["eps", "EPS"],
  ["psd", "PSD"],
  ["video", "Video"],
];
const DEFAULT_VIDEO_PREVIEW_SETTINGS = {
  multipleVideoThumbnails: false,
  includeVideoPreview: false,
  generateOptimizedVideoPreview: false,
  videoQuality: 60,
  videoMaxHeight: 720,
  videoMaxFileSizeMb: 2,
};
const SUPPORTED_VIDEO_FILE_EXTENSIONS = [
  ".mp4", ".m4v", ".mov", ".avi", ".mkv", ".webm", ".mpeg", ".mpg", ".mpe",
  ".m2v", ".m2ts", ".mts", ".ts", ".3gp", ".3g2", ".wmv", ".asf", ".flv",
  ".f4v", ".ogv", ".vob", ".mxf", ".y4m",
];
const VIDEO_FILE_EXTENSION_SET = new Set(SUPPORTED_VIDEO_FILE_EXTENSIONS);
const DEFAULT_THUMBNAIL_SETTINGS = { quality: 37, maxFileSizeKb: 50, dimensionPercent: 20 };
const getThumbnailSettingsFormat = (filename) => {
  const extension = String(filename || "").split(".").pop()?.toLowerCase();
  if (extension === "jpeg") return "jpg";
  return VIDEO_FILE_EXTENSION_SET.has(`.${extension}`) ? "video" : extension;
};
const DEFAULT_FORMAT_SETTINGS = Object.fromEntries(
  DEFAULT_THUMBNAIL_FORMATS.map((format) => [
    format,
    format === "video"
      ? { ...DEFAULT_THUMBNAIL_SETTINGS, ...DEFAULT_VIDEO_PREVIEW_SETTINGS }
      : { ...DEFAULT_THUMBNAIL_SETTINGS },
  ])
);
const PREVIEW_SAMPLE_SESSION_KEY = "admin-thumbnail-preview-sample-session";
const PREVIEW_SAMPLE_HISTORY_KEY = "admin-thumbnail-preview-sample-history";
const BRANDING_ASSET_LABELS = {
  logo: "Website logo",
  favicon: "Website favicon",
  watermarkLogo: "Watermark logo",
  watermarkFavicon: "Watermark favicon",
  heroBanner: "Hero banner image",
  customerBanner: "Customer Banner",
  contributorBanner: "Contributor Banner",
  aboutHero: "About page hero",
  pricingHero: "Pricing page hero",
  careersHero: "Careers page hero",
  contactHero: "Contact page hero",
  privacyPolicyHero: "Privacy Policy hero",
  privacyPolicyCardIcon: "Privacy Policy card icon",
  termsAndConditionsHero: "Terms and Conditions hero",
  termsAndConditionsCardIcon: "Terms and Conditions card icon",
  cookiePolicyHero: "Cookie Policy hero",
  cookiePolicyCardIcon: "Cookie Policy card icon",
  helpCenterHero: "Help Center hero",
  helpCenterCardIcon: "Help Center card icon",
  developersHero: "Developers page hero",
  developersCardIcon: "Developers page card icon",
  partnersHero: "Partners page hero",
  partnersCardIcon: "Partners page card icon",
  profileIconCustomer: "Customer profile icon",
  profileIconContributor: "Contributor profile icon",
  profileIconAdmin: "Admin profile icon",
};
const COMPANY_PAGE_HERO_SLUGS = {
  aboutHero: "about",
  pricingHero: "pricing",
  careersHero: "careers",
  contactHero: "contact",
};
const getBrandingAssetLabel = (assetType) => BRANDING_ASSET_LABELS[assetType] || "Website logo";
const getBrandingFilenameFromUrl = (imageUrl) => {
  if (typeof imageUrl !== "string" || !imageUrl.startsWith("/api/files/branding/")) return null;
  const filename = imageUrl.slice("/api/files/branding/".length).split(/[?#]/, 1)[0];
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
};
const isBrandingFileUrl = (imageUrl) => (
  typeof imageUrl === "string" &&
  /^\/api\/files\/branding\/[^/?#\\]+$/.test(imageUrl) &&
  ![...imageUrl].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
);
const createPrivacyPolicyCardIconFile = (imageUrl) => {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageUrl || "");
  if (!match) throw new Error("The Privacy Policy card icon is not an inline PNG or JPEG image.");
  const binary = window.atob(match[2]);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const extension = match[1] === "image/jpeg" ? "jpg" : "png";
  return new File([bytes], `privacy-policy-cardIcon.${extension}`, { type: match[1] });
};

const readStorageCardCount = (key, maximum) => {
  if (typeof window === "undefined") return 1;

  const storedCount = Number(window.localStorage.getItem(key));
  return Number.isInteger(storedCount) && storedCount >= 1 && storedCount <= maximum
    ? storedCount
    : 1;
};

export const getAnimatedCountIncrement = (target, stepIndex) => {
  const magnitude = target > 1000000 ? 100000
    : target > 100000 ? 10000
      : target > 10000 ? 1000
        : target > 1000 ? 100
          : target > 100 ? 10
            : 1;
  const variation = ((stepIndex * 37 + target * 13) % 31) / 100;
  return Math.max(1, Math.round(magnitude * (0.85 + variation)));
};

export const buildAnimatedCountSteps = (target) => {
  if (!Number.isFinite(target) || target <= 0) return [];

  const normalizedTarget = Math.floor(target);
  const magnitude = normalizedTarget > 1000000 ? 100000
    : normalizedTarget > 100000 ? 10000
      : normalizedTarget > 10000 ? 1000
        : normalizedTarget > 1000 ? 100
          : normalizedTarget > 100 ? 10
            : 1;
  const stepCount = Math.min(100, Math.ceil(normalizedTarget / magnitude));
  const rawSteps = Array.from(
    { length: stepCount },
    (_, index) => getAnimatedCountIncrement(normalizedTarget, index + 1)
  );
  const rawTotal = rawSteps.reduce((total, step) => total + step, 0);
  const steps = rawSteps.map((step) => Math.max(1, Math.floor((step / rawTotal) * normalizedTarget)));
  const currentTotal = steps.reduce((total, step) => total + step, 0);
  steps[steps.length - 1] += normalizedTarget - currentTotal;
  return steps;
};

export const getAnimatedCountDuration = (target) => (
  target > 100000 ? 4000 : target > 1000 ? 3000 : 2000
);

function AnimatedAssetCount({ value }) {
  const [displayedValue, setDisplayedValue] = useState(0);

  useEffect(() => {
    const target = Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
    const prefersReducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion || target === 0) {
      setDisplayedValue(target);
      return undefined;
    }

    const steps = buildAnimatedCountSteps(target);
    const intervalMs = getAnimatedCountDuration(target) / steps.length;
    setDisplayedValue(0);
    let currentValue = 0;
    let stepIndex = 0;
    const timer = window.setInterval(() => {
      currentValue = Math.min(target, currentValue + steps[stepIndex]);
      stepIndex += 1;
      setDisplayedValue(currentValue);
      if (currentValue >= target) window.clearInterval(timer);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [value]);

  return <span className="admin-asset-count" aria-label={Number(value).toLocaleString()}>{displayedValue.toLocaleString()}</span>;
}

function ThumbnailGenerationSettingsPage({ onBack }) {
  const [settings, setSettings] = useState(null);
  const [editingFormat, setEditingFormat] = useState("jpg");
  const [form, setForm] = useState({
    quality: 37,
    maxFileSizeKb: 50,
    dimensionPercent: 20,
    formats: [...DEFAULT_THUMBNAIL_FORMATS],
    ...DEFAULT_VIDEO_PREVIEW_SETTINGS,
    formatSettings: DEFAULT_FORMAT_SETTINGS,
  });
  const [maxFileSizeUnit, setMaxFileSizeUnit] = useState("KB");
  const [maxFileSizeInput, setMaxFileSizeInput] = useState("50");
  const [selectedFile, setSelectedFile] = useState(null);
  const [sampleUploadProgress, setSampleUploadProgress] = useState(null);
  const [previewGenerationInProgress, setPreviewGenerationInProgress] = useState(false);
  const [previewGenerationPercent, setPreviewGenerationPercent] = useState(0);
  const [previewProgressError, setPreviewProgressError] = useState("");
  const [pendingSampleRename, setPendingSampleRename] = useState(null);
  const [sampleFileInputVersion, setSampleFileInputVersion] = useState(0);
  const [preview, setPreview] = useState(null);
  const [sampleSession, setSampleSession] = useState(null);
  const [retainedSampleSessionIds, setRetainedSampleSessionIds] = useState([]);
  const [previewDestinationPath, setPreviewDestinationPath] = useState("");
  const [previewDestinationValidated, setPreviewDestinationValidated] = useState(false);
  const [destinationBrowser, setDestinationBrowser] = useState(null);
  const [destinationBrowserLoading, setDestinationBrowserLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const activationRefreshRef = useRef(false);
  const applySettingsResponseRef = useRef(null);
  const readSettingsRef = useRef(null);
  const endpoint = `${API_BASE_URL}/admin/thumbnail-generation-settings`;
  const authConfig = () => ({ headers: getAuthHeaders() });
  const normalizeSettingsRecord = (value) => {
    const formats = Array.isArray(value?.formats) ? value.formats : DEFAULT_THUMBNAIL_FORMATS;
    const selectedFormats = new Set(formats);
    const legacySettings = {
      quality: Number(value?.quality ?? DEFAULT_THUMBNAIL_SETTINGS.quality),
      maxFileSizeKb: Number(value?.maxFileSizeKb ?? DEFAULT_THUMBNAIL_SETTINGS.maxFileSizeKb),
      dimensionPercent: Number(value?.dimensionPercent ?? DEFAULT_THUMBNAIL_SETTINGS.dimensionPercent),
      ...DEFAULT_VIDEO_PREVIEW_SETTINGS,
      multipleVideoThumbnails: value?.multipleVideoThumbnails === true,
      includeVideoPreview: value?.includeVideoPreview === true,
      generateOptimizedVideoPreview: value?.generateOptimizedVideoPreview === true,
      videoQuality: Number(value?.videoQuality ?? DEFAULT_VIDEO_PREVIEW_SETTINGS.videoQuality),
      videoMaxHeight: Number(value?.videoMaxHeight ?? DEFAULT_VIDEO_PREVIEW_SETTINGS.videoMaxHeight),
      videoMaxFileSizeMb: Number(value?.videoMaxFileSizeMb ?? DEFAULT_VIDEO_PREVIEW_SETTINGS.videoMaxFileSizeMb),
    };
    const formatSettings = Object.fromEntries(DEFAULT_THUMBNAIL_FORMATS.map((format) => {
      const saved = value?.formatSettings?.[format];
      const fallback = saved === undefined && value?.formatSettings === undefined && selectedFormats.has(format)
        ? legacySettings
        : DEFAULT_FORMAT_SETTINGS[format];
      const merged = { ...fallback, ...saved };
      return [format, format === "video"
        ? {
            ...merged,
            quality: Number(merged.quality),
            maxFileSizeKb: Number(merged.maxFileSizeKb),
            dimensionPercent: Number(merged.dimensionPercent),
            videoQuality: Number(merged.videoQuality),
            videoMaxHeight: Number(merged.videoMaxHeight),
            videoMaxFileSizeMb: Number(merged.videoMaxFileSizeMb),
          }
        : {
            quality: Number(merged.quality),
            maxFileSizeKb: Number(merged.maxFileSizeKb),
            dimensionPercent: Number(merged.dimensionPercent),
          }];
    }));
    return {
      ...value,
      quality: Number(value?.quality ?? DEFAULT_THUMBNAIL_SETTINGS.quality),
      maxFileSizeKb: Number(value?.maxFileSizeKb ?? DEFAULT_THUMBNAIL_SETTINGS.maxFileSizeKb),
      dimensionPercent: Number(value?.dimensionPercent ?? DEFAULT_THUMBNAIL_SETTINGS.dimensionPercent),
      formats: DEFAULT_THUMBNAIL_FORMATS.filter((format) => selectedFormats.has(format)),
      ...legacySettings,
      formatSettings,
    };
  };
  const normalizeSettingsResponse = (value) => ({
    ...value,
    active: normalizeSettingsRecord(value?.active),
    draft: normalizeSettingsRecord(value?.draft),
  });
  const applySettingsResponse = (value) => {
    const normalized = normalizeSettingsResponse(value);
    const nextFormat = normalized.draft.formats.includes(editingFormat)
      ? editingFormat
      : normalized.draft.formats[0] || editingFormat || "jpg";
    const nextFormatSettings = normalized.draft.formatSettings[nextFormat] || DEFAULT_FORMAT_SETTINGS[nextFormat];
    setSettings(normalized);
    setEditingFormat(nextFormat);
    setForm({ ...normalized.draft, ...nextFormatSettings, formats: [...normalized.draft.formats] });
    const sizeInKb = Number(nextFormatSettings.maxFileSizeKb);
    setMaxFileSizeInput(maxFileSizeUnit === "MB" ? (sizeInKb / 1024).toFixed(5) : String(sizeInKb));
    return normalized;
  };
  const readSettings = async () => {
    const response = await axios.get(endpoint, authConfig());
    return applySettingsResponse(response.data);
  };
  applySettingsResponseRef.current = applySettingsResponse;
  readSettingsRef.current = readSettings;

  useEffect(() => {
    let active = true;
    axios.get(endpoint, authConfig())
      .then((response) => {
        if (!active) return;
        applySettingsResponseRef.current(response.data);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.response?.data?.error || "Unable to load thumbnail settings.");
      });
    return () => { active = false; };
  }, [endpoint]);

  useEffect(() => {
    let active = true;
    const restorePreviewState = async () => {
      try {
        const response = await axios.get(`${endpoint}/preview-samples/state`, authConfig());
        let previewState = response.data;
        const savedSessionId = window.sessionStorage.getItem(PREVIEW_SAMPLE_SESSION_KEY);
        const savedHistory = window.sessionStorage.getItem(PREVIEW_SAMPLE_HISTORY_KEY);
        let legacyHistory = [];
        let historyError = "";
        if (savedHistory) {
          try {
            const parsedHistory = JSON.parse(savedHistory);
            if (!Array.isArray(parsedHistory) || parsedHistory.some((id) => typeof id !== "string" || !id)) {
              throw new TypeError("Saved sample test history is invalid.");
            }
            legacyHistory = parsedHistory;
          } catch {
            historyError = "Saved browser preview history could not be read; those files were left untouched.";
          }
        }
        const legacyIds = [...new Set([...legacyHistory, ...(savedSessionId ? [savedSessionId] : [])])];
        if (legacyIds.length) {
          const importResponse = await axios.post(`${endpoint}/preview-samples/import`, {
            sessionIds: legacyIds,
            currentSessionId: savedSessionId || null,
          }, authConfig());
          previewState = importResponse.data;
        }
        if (!active) return;
        setPreviewDestinationPath(previewState.destinationPath || "");
        setPreviewDestinationValidated(Boolean(previewState.destinationPath));
        setSampleSession(previewState.sample || null);
        setPreview(previewState.preview || null);
        const sessionIds = Array.isArray(previewState.sessionIds) ? previewState.sessionIds : [];
        setRetainedSampleSessionIds(sessionIds.filter((id) => id !== previewState.sample?.id));
        window.sessionStorage.removeItem(PREVIEW_SAMPLE_SESSION_KEY);
        window.sessionStorage.removeItem(PREVIEW_SAMPLE_HISTORY_KEY);
        if (historyError) setErrorMessage(historyError);
      } catch (error) {
        if (active) {
          setErrorMessage(error.response?.data?.error || "Unable to restore the user's sample preview.");
        }
      }
    };
    restorePreviewState();
    return () => { active = false; };
  }, [endpoint]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!settings?.pendingActivationAt || Date.parse(settings.pendingActivationAt) > now || activationRefreshRef.current) return;
    activationRefreshRef.current = true;
    readSettingsRef.current()
      .catch((error) => setErrorMessage(error.response?.data?.error || "Unable to confirm scheduled activation."))
      .finally(() => { activationRefreshRef.current = false; });
  }, [settings?.pendingActivationAt, now]);

  const savedFormatSettings = form.formatSettings || settings?.draft.formatSettings || DEFAULT_FORMAT_SETTINGS;
  const editingSettings = {
    quality: Number(form.quality),
    maxFileSizeKb: Number(form.maxFileSizeKb),
    dimensionPercent: Number(form.dimensionPercent),
    ...(editingFormat === "video" ? {
      multipleVideoThumbnails: form.multipleVideoThumbnails === true,
      includeVideoPreview: form.includeVideoPreview === true,
      generateOptimizedVideoPreview: form.generateOptimizedVideoPreview === true,
      videoQuality: Number(form.videoQuality),
      videoMaxHeight: Number(form.videoMaxHeight),
      videoMaxFileSizeMb: Number(form.videoMaxFileSizeMb),
    } : {}),
  };
  const formatSettings = {
    ...savedFormatSettings,
    [editingFormat]: {
      ...savedFormatSettings[editingFormat],
      ...editingSettings,
    },
  };
  const videoSettings = formatSettings.video;
  const numericForm = {
    ...editingSettings,
    multipleVideoThumbnails: videoSettings.multipleVideoThumbnails,
    includeVideoPreview: videoSettings.includeVideoPreview,
    generateOptimizedVideoPreview: videoSettings.generateOptimizedVideoPreview,
    videoQuality: videoSettings.videoQuality,
    videoMaxHeight: videoSettings.videoMaxHeight,
    videoMaxFileSizeMb: videoSettings.videoMaxFileSizeMb,
    formats: DEFAULT_THUMBNAIL_FORMATS.filter((format) => (
      format === editingFormat || (Array.isArray(form.formats) && form.formats.includes(format))
    )),
    formatSettings,
  };
  const isValid = Number.isInteger(numericForm.quality) && numericForm.quality >= 1 && numericForm.quality <= 100
    && Number.isInteger(numericForm.maxFileSizeKb) && numericForm.maxFileSizeKb >= 10 && numericForm.maxFileSizeKb <= 2048
    && Number.isInteger(numericForm.dimensionPercent) && numericForm.dimensionPercent >= 1 && numericForm.dimensionPercent <= 100
    && (editingFormat !== "video" || (
      Number.isInteger(numericForm.videoQuality) && numericForm.videoQuality >= 1 && numericForm.videoQuality <= 100
      && [360, 480, 720, 1080].includes(numericForm.videoMaxHeight)
      && Number.isInteger(numericForm.videoMaxFileSizeMb) && numericForm.videoMaxFileSizeMb >= 1 && numericForm.videoMaxFileSizeMb <= 2048
    ))
    && Array.isArray(numericForm.formats) && numericForm.formats.length > 0;
  const editingFormatKeys = editingFormat === "video"
    ? ["quality", "maxFileSizeKb", "dimensionPercent", "multipleVideoThumbnails", "includeVideoPreview", "generateOptimizedVideoPreview", "videoQuality", "videoMaxHeight", "videoMaxFileSizeMb"]
    : ["quality", "maxFileSizeKb", "dimensionPercent"];
  const isDirty = !settings ||
    JSON.stringify(numericForm.formats) !== JSON.stringify(settings.draft.formats || DEFAULT_THUMBNAIL_FORMATS) ||
    editingFormatKeys.some((key) => (
      numericForm.formatSettings[editingFormat][key] !== settings.draft.formatSettings[editingFormat][key]
    ));
  const selectedFileFormat = selectedFile
    ? getThumbnailSettingsFormat(selectedFile.name)
    : sampleSession?.format;
  const selectedFileFormatLabel = selectedFileFormat === "video"
    ? "Video"
    : selectedFileFormat?.toUpperCase();
  const isSelectedFileFormatEnabled = !selectedFileFormat || numericForm.formats.includes(selectedFileFormat);
  const hasSampleHistory = retainedSampleSessionIds.length > 0;
  const hasSampleSessions = hasSampleHistory || Boolean(sampleSession);
  const pendingMs = settings?.pendingActivationAt
    ? Math.max(0, Date.parse(settings.pendingActivationAt) - now)
    : 0;
  const countdown = `${String(Math.floor(pendingMs / 60000)).padStart(2, "0")}:${String(Math.floor((pendingMs % 60000) / 1000)).padStart(2, "0")}`;
  const liveSettingsByFormat = [
    ...THUMBNAIL_FORMAT_OPTIONS.map(([format, label]) => ({ format, label })),
  ].map(({ format, label }) => {
    const usesCustomSettings = Boolean(settings?.active?.formats?.includes(format));
    return {
      format,
      label,
      usesCustomSettings,
      values: settings
        ? (usesCustomSettings
          ? settings.active.formatSettings?.[format] || settings.active
          : DEFAULT_FORMAT_SETTINGS[format])
        : null,
    };
  });
  const liveToggleLabel = (enabled) => (settings ? (enabled ? "On" : "Off") : "…");

  const updateForm = (key, value) => {
    setForm((current) => {
      const currentFormatSettings = current.formatSettings || DEFAULT_FORMAT_SETTINGS;
      const formatSettings = {
        ...currentFormatSettings,
        [editingFormat]: {
          ...currentFormatSettings[editingFormat],
          [key]: value,
        },
      };
      return { ...current, [key]: value, formatSettings };
    });
    setErrorMessage("");
  };
  const updateMaxFileSize = (value) => {
    setMaxFileSizeInput(value);
    const size = Number(value);
    const sizeInKb = maxFileSizeUnit === "MB" ? Math.round(size * 1024) : Math.round(size);
    updateForm("maxFileSizeKb", value === "" ? "" : sizeInKb);
  };
  const updateMaxFileSizeUnit = (unit) => {
    setMaxFileSizeUnit(unit);
    const sizeInKb = Number(form.maxFileSizeKb);
    if (Number.isFinite(sizeInKb)) {
      setMaxFileSizeInput(unit === "MB" ? (sizeInKb / 1024).toFixed(5) : String(sizeInKb));
    }
  };
  const selectEditingFormat = (format) => {
    const formatSettings = form.formatSettings?.[format]
      || settings?.draft.formatSettings?.[format]
      || DEFAULT_FORMAT_SETTINGS[format];
    setEditingFormat(format);
    setForm((current) => ({ ...current, ...formatSettings }));
    const sizeInKb = Number(formatSettings.maxFileSizeKb);
    setMaxFileSizeInput(maxFileSizeUnit === "MB" ? (sizeInKb / 1024).toFixed(5) : String(sizeInKb));
    setErrorMessage("");
  };
  const openDestinationBrowser = async (directoryPath = "") => {
    setDestinationBrowserLoading(true);
    setErrorMessage("");
    setDestinationBrowser((current) => current || { path: null, roots: [], directories: [] });
    try {
      const params = directoryPath ? { path: directoryPath } : {};
      const response = await axios.get(`${endpoint}/preview-folders`, {
        ...authConfig(),
        params,
      });
      setDestinationBrowser(response.data);
    } catch (error) {
      const message = error.response?.data?.error
        || (error.response?.status === 401 ? "Your admin session is no longer authorized. Sign in again and retry." : "Unable to browse server folders.");
      setErrorMessage(message);
      setDestinationBrowser((current) => ({ ...(current || {}), error: message }));
    } finally {
      setDestinationBrowserLoading(false);
    }
  };
  const savePreviewDestination = async (requestedPath) => {
    const trimmedPath = requestedPath.trim();
    if (!trimmedPath) {
      setErrorMessage("Enter or browse to an existing server folder first.");
      return;
    }
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await axios.put(`${endpoint}/preview-samples/state`, {
        destinationPath: trimmedPath,
      }, authConfig());
      setPreviewDestinationPath(response.data.destinationPath);
      setPreviewDestinationValidated(true);
      setSampleSession(response.data.sample || null);
      setRetainedSampleSessionIds(
        (response.data.sessionIds || []).filter((id) => id !== response.data.sample?.id)
      );
      setPreview(response.data.preview || null);
      setDestinationBrowser(null);
    } catch (error) {
      setPreviewDestinationValidated(false);
      setErrorMessage(error.response?.data?.error || "The selected server folder is unavailable.");
    } finally {
      setBusy(false);
    }
  };
  const usePreviewDestination = () => savePreviewDestination(previewDestinationPath);
  const uploadSampleFile = async (filenameOverride = null) => {
    if (!selectedFile || !previewDestinationValidated) {
      setErrorMessage("Choose a sample file and set its destination folder first.");
      return;
    }
    if (!isSelectedFileFormatEnabled) {
      setErrorMessage(`Select ${selectedFileFormatLabel} in Apply to before uploading this sample.`);
      return;
    }
    setBusy(true);
    setSampleUploadProgress({ percent: null });
    setErrorMessage("");
    try {
      const data = new FormData();
      data.append("destinationPath", previewDestinationPath);
      if (filenameOverride) data.append("filename", filenameOverride);
      data.append("file", selectedFile);
      const response = await axios.post(`${endpoint}/preview-samples`, data, {
        ...authConfig(),
        skipGlobalLoading: true,
        onUploadProgress: ({ loaded, total }) => {
          const percent = Number.isFinite(total) && total > 0
            ? Math.min(100, Math.round((loaded / total) * 100))
            : null;
          setSampleUploadProgress({ percent });
        },
      });
      setSampleSession(response.data);
      setRetainedSampleSessionIds((response.data.sessionIds || []).filter((id) => id !== response.data.id));
      setPreview(null);
      setPendingSampleRename(null);
    } catch (error) {
      const conflict = error.response?.data;
      if (conflict?.code === "SAMPLE_FILENAME_EXISTS" && conflict.suggestedFilename) {
        setPendingSampleRename({
          existingFilename: conflict.existingFilename,
          suggestedFilename: conflict.suggestedFilename,
        });
      } else {
        setErrorMessage(conflict?.error || "Unable to upload the sample file.");
      }
    } finally {
      setSampleUploadProgress(null);
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await axios.put(`${endpoint}/draft`, numericForm, authConfig());
      return applySettingsResponse(response.data);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to save thumbnail settings.");
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!sampleSession) {
      setErrorMessage("Upload the sample file before generating its preview.");
      return;
    }
    setBusy(true);
    setPreviewGenerationInProgress(true);
    setPreviewGenerationPercent(0);
    setPreviewProgressError("");
    setErrorMessage("");
    setPreview(null);
    let polling = true;
    let progressTimer;
    const pollProgress = async () => {
      try {
        const response = await axios.get(
          `${endpoint}/preview-samples/${sampleSession.id}/progress`,
          { ...authConfig(), skipGlobalLoading: true }
        );
        if (!polling) return;
        const percent = response.data?.percent;
        if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
          throw new Error("The server returned an invalid preview progress value.");
        }
        setPreviewGenerationPercent(percent);
        if (response.data.status !== "complete") {
          progressTimer = setTimeout(pollProgress, 500);
        }
      } catch (error) {
        if (!polling) return;
        setPreviewProgressError(
          error.response?.data?.error || error.message || "Unable to read preview generation progress."
        );
      }
    };
    void pollProgress();
    try {
      const response = await axios.post(
        `${endpoint}/preview-samples/${sampleSession.id}/generate`,
        { settings: numericForm },
        { ...authConfig(), skipGlobalLoading: true }
      );
      setPreviewGenerationPercent(100);
      setPreview(response.data);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to generate the preview.");
    } finally {
      polling = false;
      clearTimeout(progressTimer);
      setPreviewGenerationInProgress(false);
      setPreviewGenerationPercent(0);
      setPreviewProgressError("");
      setBusy(false);
    }
  };
  const cleanSampleFiles = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const stateResponse = await axios.get(`${endpoint}/preview-samples/state`, authConfig());
      const sampleIdsToClean = stateResponse.data.sessionIds || [];
      const activeSessionId = stateResponse.data.sample?.id || null;
      let remainingRetainedIds = sampleIdsToClean.filter((id) => id !== activeSessionId);
      // Remove the newest sessions first so older hashes cannot block cleanup of overwritten paths.
      for (const sampleId of [...sampleIdsToClean].reverse()) {
        await axios.delete(`${endpoint}/preview-samples/${encodeURIComponent(sampleId)}`, authConfig());
        remainingRetainedIds = remainingRetainedIds.filter((id) => id !== sampleId);
        setRetainedSampleSessionIds(remainingRetainedIds);
        if (sampleId === activeSessionId) {
          setSampleSession(null);
          setPreview(null);
          setSelectedFile(null);
          setSampleFileInputVersion((version) => version + 1);
        }
      }
      await axios.delete(`${endpoint}/preview-samples/state`, authConfig());
      setSelectedFile(null);
      setPreview(null);
      setSampleSession(null);
      setRetainedSampleSessionIds([]);
      setSampleFileInputVersion((version) => version + 1);
      window.sessionStorage.removeItem(PREVIEW_SAMPLE_SESSION_KEY);
      window.sessionStorage.removeItem(PREVIEW_SAMPLE_HISTORY_KEY);
      setPreviewDestinationPath("");
      setPreviewDestinationValidated(false);
      setDestinationBrowser(null);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to clean the sample files.");
    } finally {
      setBusy(false);
    }
  };
  const startNewSampleTest = async () => {
    if (!sampleSession) return;
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await axios.post(`${endpoint}/preview-samples/new-test`, {}, authConfig());
      setPreviewDestinationPath(response.data.destinationPath || "");
      setPreviewDestinationValidated(Boolean(response.data.destinationPath));
      setSampleSession(response.data.sample || null);
      setRetainedSampleSessionIds((response.data.sessionIds || []).filter((id) => id !== response.data.sample?.id));
      setSelectedFile(null);
      setSampleFileInputVersion((version) => version + 1);
      setPreview(response.data.preview || null);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to start a new sample test.");
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      if (isDirty) {
        const draftResponse = await axios.put(`${endpoint}/draft`, numericForm, authConfig());
        applySettingsResponse(draftResponse.data);
      }
      const response = await axios.post(`${endpoint}/activation`, {}, authConfig());
      applySettingsResponse(response.data);
      const formatLabel = THUMBNAIL_FORMAT_OPTIONS.find(([format]) => format === editingFormat)?.[1]
        || editingFormat.toUpperCase();
      toast.success(`${formatLabel} settings saved and activated successfully.`);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to activate settings.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await axios.delete(`${endpoint}/activation`, authConfig());
      applySettingsResponse(response.data);
    } catch (error) {
      setErrorMessage(error.response?.data?.error || "Unable to stop activation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="thumbnail-settings-page thumbnail-settings-page--new">
      <header className="thumbnail-settings-hero">
        <div className="thumbnail-settings-hero__copy">
          <span className="thumbnail-settings-eyebrow">Admin control center · Thumbnail studio</span>
          <h2>New Upload Thumbnail Settings</h2>
          <p>Fine-tune, preview, and activate thumbnail output for future uploads.</p>
        </div>
        <button type="button" className="thumbnail-settings-back" onClick={onBack}>
          Back to Controls
        </button>
      </header>

      {errorMessage && <p role="alert" className="thumbnail-settings-error">{errorMessage}</p>}

      <section className="thumbnail-settings-panel" aria-label="Current active thumbnail settings">
        <div className="thumbnail-panel-heading">
          <div>
            <span className="thumbnail-settings-eyebrow">Now in production</span>
            <h3>Current live settings</h3>
          </div>
          <span className="thumbnail-live-indicator"><span aria-hidden="true" />Live</span>
        </div>
        <div className="thumbnail-live-grid">
          {liveSettingsByFormat.map(({ format, label, usesCustomSettings, values }) => (
            <div key={format} className="thumbnail-live-item">
              <h4 className="thumbnail-live-item__label">{label}</h4>
              <div
                role="group"
                aria-label={`${label} live settings`}
                className={`thumbnail-live-card${format === "video" ? " thumbnail-live-card--video" : ""}`}
              >
                {format === "video" ? (
                  <div
                    className="thumbnail-live-card__video-details"
                    tabIndex={0}
                    aria-label="Video thumbnail and video preview settings"
                  >
                    <p className="thumbnail-live-card__section-label">Thumbnail settings</p>
                    <p>Image quality: {values?.quality ?? "…"}</p>
                    <p>Maximum thumbnail size: {values?.maxFileSizeKb ?? "…"} KB</p>
                    <p>Thumbnail dimensions: {values?.dimensionPercent ?? "…"}%</p>
                    <p>Multiple thumbnails: {liveToggleLabel(values?.multipleVideoThumbnails)}</p>
                    <p className="thumbnail-live-card__section-label">Video settings</p>
                    <p>Playable preview: {liveToggleLabel(values?.includeVideoPreview)}</p>
                    <p>Optimized MP4: {liveToggleLabel(values?.generateOptimizedVideoPreview)}</p>
                    <p>Video quality: {values?.videoQuality ?? "…"}</p>
                    <p>Maximum resolution: {values?.videoMaxHeight ?? "…"}p</p>
                    <p>Maximum video size: {values?.videoMaxFileSizeMb ?? "…"} MB</p>
                  </div>
                ) : (
                  <div className="thumbnail-live-card__settings-rows">
                    <p>Quality: {values?.quality ?? "…"}</p>
                    <p>Maximum size: {values?.maxFileSizeKb ?? "…"} KB</p>
                    <p>Dimensions: {values?.dimensionPercent ?? "…"}%</p>
                  </div>
                )}
                {(!settings || !usesCustomSettings) && (
                  <span className="thumbnail-live-card__status thumbnail-live-card__status--default">
                    {!settings ? "Loading live settings…" : "Default settings in use"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="thumbnail-settings-panel thumbnail-draft-panel" aria-label="Draft thumbnail generation settings">
        <div className="thumbnail-draft-header">
          <div>
            <span className="thumbnail-settings-eyebrow">Configure output</span>
            <h3>Draft settings for future uploads</h3>
          </div>
          <div role="radiogroup" aria-label="Apply settings to one file format" className="thumbnail-format-toggles">
            <span className="thumbnail-format-toggles__label">Apply to</span>
            {THUMBNAIL_FORMAT_OPTIONS.map(([format, label]) => (
              <label key={format} className="thumbnail-format-toggle">
                <input
                  type="radio"
                  name="thumbnail-output-format"
                  checked={editingFormat === format}
                  disabled={busy || !settings || Boolean(settings?.pendingActivationAt)}
                  onChange={() => selectEditingFormat(format)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="thumbnail-setting-fields">
          {[
            ["quality", "WebP quality", 10, 100],
            ["maxFileSizeKb", "Maximum file size", 10, 2048],
            ["dimensionPercent", "Dimensions (% of source)", 1, 100],
          ].map(([key, label, min, max]) => (
            <label key={key} className={`thumbnail-setting-field ${key === "quality" ? "thumbnail-setting-field--quality" : ""}`}>
              <span className="thumbnail-setting-field__label">{key === "quality" ? `${label}: ${form[key]}` : label}</span>
              {key === "maxFileSizeKb" ? (
                <div className="thumbnail-size-controls">
                  <input
                    type="number"
                    aria-label="Maximum file size"
                    min={maxFileSizeUnit === "MB" ? 10 / 1024 : min}
                    max={maxFileSizeUnit === "MB" ? 2 : max}
                    step={maxFileSizeUnit === "MB" ? "any" : "1"}
                    value={maxFileSizeInput}
                    disabled={busy || !settings || Boolean(settings?.pendingActivationAt)}
                    onChange={(event) => updateMaxFileSize(event.target.value)}
                    className="thumbnail-setting-control"
                  />
                  <select
                    aria-label="Maximum file size unit"
                    value={maxFileSizeUnit}
                    disabled={busy || !settings || Boolean(settings?.pendingActivationAt)}
                    onChange={(event) => updateMaxFileSizeUnit(event.target.value)}
                    className="thumbnail-setting-control thumbnail-size-unit"
                  >
                    <option value="KB">KB</option>
                    <option value="MB">MB</option>
                  </select>
                </div>
              ) : (
                <input
                  type={key === "quality" ? "range" : "number"}
                  aria-label={label}
                  min={min}
                  max={max}
                  step="1"
                  value={form[key]}
                  disabled={busy || !settings || Boolean(settings?.pendingActivationAt)}
                  onChange={(event) => updateForm(key, event.target.value)}
                  className={key === "quality" ? "thumbnail-quality-slider" : "thumbnail-setting-control"}
                />
              )}
            </label>
          ))}
        </div>
        {editingFormat === "video" && (
          <fieldset className="thumbnail-video-output-options" disabled={busy || !settings || Boolean(settings?.pendingActivationAt)}>
            <legend>Video output options</legend>
            <label>
              <input
                type="checkbox"
                aria-label="Generate multiple video thumbnails"
                checked={numericForm.multipleVideoThumbnails}
                onChange={(event) => updateForm("multipleVideoThumbnails", event.target.checked)}
              />
              Generate multiple WebP thumbnails (automatic: 3 up to 10 seconds, 4 up to 20 seconds, and up to 6 for longer videos)
            </label>
            <label>
              <input
                type="checkbox"
                aria-label="Include playable video preview"
                checked={numericForm.includeVideoPreview}
                onChange={(event) => updateForm("includeVideoPreview", event.target.checked)}
              />
              Include a playable video preview (uses the original unless an optimized copy is enabled)
            </label>
            {numericForm.includeVideoPreview && (
              <div className="thumbnail-video-optimized-options">
                <label>
                  <input
                    type="checkbox"
                    aria-label="Generate optimized video preview"
                    checked={numericForm.generateOptimizedVideoPreview}
                    onChange={(event) => updateForm("generateOptimizedVideoPreview", event.target.checked)}
                  />
                  Generate an optimized MP4 preview from the original video
                </label>
                {numericForm.generateOptimizedVideoPreview && (
                  <div className="thumbnail-video-encoding-fields">
                    <label className="thumbnail-setting-field thumbnail-setting-field--quality">
                      <span className="thumbnail-setting-field__label">Video quality: {numericForm.videoQuality}</span>
                      <input
                        type="range"
                        aria-label="Video quality"
                        min="1"
                        max="100"
                        step="1"
                        value={form.videoQuality}
                        onChange={(event) => updateForm("videoQuality", event.target.value)}
                        className="thumbnail-quality-slider"
                      />
                    </label>
                    <label className="thumbnail-setting-field">
                      <span className="thumbnail-setting-field__label">Maximum video resolution</span>
                      <select
                        aria-label="Maximum video resolution"
                        value={numericForm.videoMaxHeight}
                        onChange={(event) => updateForm("videoMaxHeight", event.target.value)}
                        className="thumbnail-setting-control"
                      >
                        {[360, 480, 720, 1080].map((height) => (
                          <option key={height} value={height}>{height}p</option>
                        ))}
                      </select>
                    </label>
                    <label className="thumbnail-setting-field">
                      <span className="thumbnail-setting-field__label">Maximum video file size (MB)</span>
                      <input
                        type="number"
                        aria-label="Maximum video file size (MB)"
                        min="1"
                        max="2048"
                        step="1"
                        value={form.videoMaxFileSizeMb}
                        onChange={(event) => updateForm("videoMaxFileSizeMb", event.target.value)}
                        className="thumbnail-setting-control"
                      />
                    </label>
                    <p className="thumbnail-video-encoding-help">Quality 1 is lowest and 100 is highest; the size cap takes priority if needed. Lower resolution or smaller size can reduce sharpness. The original video is never replaced.</p>
                  </div>
                )}
              </div>
            )}
          </fieldset>
        )}
        <div className="thumbnail-draft-actions">
          <p>Save draft stores settings only; upload a sample below to generate previews, then activate to use them for new uploads.</p>
          <button type="button" className="thumbnail-button thumbnail-button--secondary" disabled={busy || !settings || !isValid || !isDirty || Boolean(settings?.pendingActivationAt)} onClick={saveDraft}>
          Save draft
          </button>
        </div>
      </section>

      <section className="thumbnail-settings-panel thumbnail-preview-panel" aria-label="Preview thumbnail generation">
        <div className="thumbnail-panel-heading">
          <div>
            <span className="thumbnail-settings-eyebrow">Test before going live</span>
            <h3>Preview with a sample file</h3>
            <p>Follow each step in order. Your original and generated preview stay together in the selected server folder.</p>
          </div>
        </div>
        <div className="thumbnail-preview-steps">
          <section aria-label="Step 1: Set sample destination" className="thumbnail-preview-step">
            <h4 className="thumbnail-preview-step__title"><span>01</span>Set the shared destination path</h4>
            <p className="thumbnail-preview-step__description">Choose any server folder the backend can access. The original sample and generated preview will use this same folder.</p>
            <div className="thumbnail-destination-controls">
              <input
                type="text"
                aria-label="Sample and preview destination path"
                value={previewDestinationPath}
                disabled={busy || hasSampleSessions}
                onChange={(event) => {
                  setPreviewDestinationPath(event.target.value);
                  setPreviewDestinationValidated(false);
                }}
                placeholder="Enter an existing server folder path"
                className="thumbnail-setting-control"
              />
              <button type="button" className="thumbnail-button thumbnail-button--secondary" disabled={busy || hasSampleSessions} onClick={usePreviewDestination}>
                Use this path
              </button>
              <button type="button" className="thumbnail-button thumbnail-button--secondary" disabled={busy || hasSampleSessions} onClick={() => openDestinationBrowser()}>
                Browse folders
              </button>
            </div>
            {previewDestinationValidated && <p role="status" className="thumbnail-preview-status">Destination folder is ready.</p>}
            {destinationBrowser && (
              <div className="thumbnail-folder-browser-backdrop">
                <div role="dialog" aria-modal="true" aria-labelledby="thumbnail-folder-browser-title" className="thumbnail-folder-browser">
                  <h5 id="thumbnail-folder-browser-title">Choose a server folder</h5>
                  {destinationBrowserLoading ? <p>Loading folders…</p> : (
                    <>
                      {destinationBrowser.error && <p role="alert" className="thumbnail-preview-status">{destinationBrowser.error}</p>}
                      {destinationBrowser.path && (
                        <>
                          <p className="thumbnail-file-path">Current folder: {destinationBrowser.path}</p>
                          <div className="thumbnail-folder-browser__actions">
                            <button
                              type="button"
                              className="thumbnail-button thumbnail-button--secondary"
                              disabled={busy}
                              onClick={() => savePreviewDestination(destinationBrowser.path)}
                            >
                              Use current folder
                            </button>
                            {destinationBrowser.parentPath && (
                              <button type="button" className="thumbnail-button thumbnail-button--secondary" onClick={() => openDestinationBrowser(destinationBrowser.parentPath)}>
                                Parent folder
                              </button>
                            )}
                          </div>
                        </>
                      )}
                      {(destinationBrowser.roots || destinationBrowser.directories || []).map((directory) => (
                        <button
                          key={directory.path}
                          type="button"
                          className="thumbnail-folder-entry"
                          onClick={() => openDestinationBrowser(directory.path)}
                        >
                          {directory.name} — {directory.path}
                        </button>
                      ))}
                      {destinationBrowser.path && !destinationBrowser.directories?.length && <p>No subfolders in this location.</p>}
                    </>
                  )}
                  <button type="button" className="thumbnail-button thumbnail-button--secondary" onClick={() => setDestinationBrowser(null)}>Close folder browser</button>
                </div>
              </div>
            )}
          </section>

          {previewDestinationValidated && (
            <section aria-label="Step 2: Upload sample file" className="thumbnail-preview-step">
              <h4 className="thumbnail-preview-step__title"><span>02</span>Upload the sample file</h4>
              <label className="thumbnail-sample-file-field">
                <span>Select a JPG, PNG, EPS, PSD, or video file (including MP4, MOV, AVI, MKV, and WebM, up to 2 GB). If its filename is already taken in the Step 1 folder, you can confirm a numbered rename before upload.</span>
                <input
                  key={sampleFileInputVersion}
                  type="file"
                  accept={`.jpg,.jpeg,.png,.eps,.psd,${SUPPORTED_VIDEO_FILE_EXTENSIONS.join(",")}`}
                  disabled={busy || !previewDestinationValidated || Boolean(sampleSession)}
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setSelectedFile(file);
                    const fileFormat = getThumbnailSettingsFormat(file?.name);
                    if (DEFAULT_THUMBNAIL_FORMATS.includes(fileFormat) && !settings?.pendingActivationAt) {
                      selectEditingFormat(fileFormat);
                    }
                    setPendingSampleRename(null);
                    setPreview(null);
                  }}
                  className="thumbnail-file-input"
                />
              </label>
              {(selectedFile || sampleSession) && !isSelectedFileFormatEnabled && (
                <p role="status" className="thumbnail-preview-warning">
                  Check {selectedFileFormatLabel} above before generating this sample's preview.
                </p>
              )}
              <button type="button" className="thumbnail-button thumbnail-button--primary thumbnail-step-action" disabled={busy || !previewDestinationValidated || !selectedFile || !isSelectedFileFormatEnabled || Boolean(sampleSession)} onClick={() => uploadSampleFile()}>
                {sampleUploadProgress ? "Uploading…" : "Upload sample file"}
              </button>
              {sampleUploadProgress && (
                <div className="thumbnail-operation-progress" role="status" aria-live="polite">
                  <div className="thumbnail-operation-progress__label">
                    <span>Uploading sample file</span>
                    {sampleUploadProgress.percent !== null && <strong>{sampleUploadProgress.percent}%</strong>}
                  </div>
                  <progress
                    aria-label="Sample file upload progress"
                    max="100"
                    {...(sampleUploadProgress.percent !== null ? { value: sampleUploadProgress.percent } : {})}
                  />
                </div>
              )}
              {sampleSession && (
                <p role="status" className="thumbnail-file-path">
                  Original: {sampleSession.sourcePath}<br />
                  Preview will be: {sampleSession.outputPath}
                </p>
              )}
            </section>
          )}

          {sampleSession && (
            <section aria-label="Step 3: Generate preview" className="thumbnail-preview-step" aria-busy={previewGenerationInProgress}>
              <h4 className="thumbnail-preview-step__title"><span>03</span>Generate the preview file</h4>
              <p className="thumbnail-preview-step__description">
                WebP thumbnails will be saved beside the original sample. If enabled for a video, the original video will also be available as a playable preview.
              </p>
              <button type="button" className="thumbnail-button thumbnail-button--primary thumbnail-step-action" disabled={busy || Boolean(preview) || !isValid || !isSelectedFileFormatEnabled} onClick={handlePreview}>
                {previewGenerationInProgress ? "Generating preview…" : "Generate preview file"}
              </button>
              {previewGenerationInProgress && (
                <div className="thumbnail-operation-progress" role="status" aria-live="polite">
                  <div className="thumbnail-operation-progress__label">
                    <span>
                      {previewProgressError
                        ? "Live progress is unavailable; generation is still running."
                        : "Generating preview on the server. Larger videos may take longer."}
                    </span>
                    {!previewProgressError && <strong>{previewGenerationPercent}%</strong>}
                  </div>
                  {previewProgressError && <span>{previewProgressError}</span>}
                  <progress
                    aria-label="Preview generation progress"
                    max="100"
                    {...(!previewProgressError ? { value: previewGenerationPercent } : {})}
                  />
                </div>
              )}
            </section>
          )}

          {preview && (
            <section aria-label="Step 4: Download generated preview" className="thumbnail-preview-step thumbnail-preview-step--result">
              <h4 className="thumbnail-preview-step__title"><span>04</span>Download generated preview</h4>
              <div className="thumbnail-preview-result">
                <div className="thumbnail-preview-result__details">
                  <p className="thumbnail-file-path">
                    Generated files: {(preview.previews || [preview]).map((item) => item.outputPath).join(", ")}
                  </p>
                  <p className="thumbnail-preview-metadata">{preview.width} × {preview.height} px · WebP · {preview.sizeBytes} bytes · quality {preview.quality}</p>
                  {preview.optimizedVideoWarning && (
                    <p role="status" className="thumbnail-preview-warning">
                      Thumbnail frames were generated, but no optimized MP4 was created: {preview.optimizedVideoWarning}
                    </p>
                  )}
                  {preview.optimizedVideo && (
                    <>
                      {preview.optimizedVideo.outputPath && (
                        <p className="thumbnail-file-path">Optimized video file: {preview.optimizedVideo.outputPath}</p>
                      )}
                      <p className="thumbnail-preview-metadata">
                        Optimized MP4 · {preview.optimizedVideo.width} × {preview.optimizedVideo.height} px · {(preview.optimizedVideo.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </p>
                      <a
                        className="thumbnail-button thumbnail-button--secondary"
                        href={`${API_BASE_URL.replace(/\/+$/, "")}${preview.optimizedVideoUrl}&download=true`}
                      >
                        Download optimized MP4
                      </a>
                    </>
                  )}
                  {(preview.previews || [preview]).map((item) => (
                    <a key={item.filename} className="thumbnail-button thumbnail-button--primary" href={item.preview} download={item.filename}>
                      {(preview.previews || [preview]).length === 1
                        ? "Download generated preview"
                        : `Download ${item.filename}`}
                    </a>
                  ))}
                </div>
                <div className="thumbnail-preview-image-wrap">
                  {(preview.previews || [preview]).map((item, index) => (
                    <figure key={item.filename} className="thumbnail-video-frame">
                      <img
                        src={item.preview}
                        alt={index === 0 && (preview.previews || [preview]).length === 1
                          ? "Generated thumbnail preview"
                          : `Generated thumbnail preview ${index + 1}`}
                      />
                      {Number.isFinite(item.timestamp) && <figcaption>{item.timestamp.toFixed(2)} sec</figcaption>}
                    </figure>
                  ))}
                  {preview.videoPreview && preview.videoPreviewUrl && (
                    <video
                      controls
                      preload="metadata"
                      src={`${API_BASE_URL.replace(/\/+$/, "")}${preview.optimizedVideoUrl || preview.videoPreviewUrl}`}
                      aria-label={preview.optimizedVideo ? "Optimized video preview" : "Original video preview"}
                    />
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
        {pendingSampleRename && (
          <div className="thumbnail-folder-browser-backdrop">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="thumbnail-sample-rename-title"
              className="thumbnail-folder-browser thumbnail-sample-rename-dialog"
            >
              <h5 id="thumbnail-sample-rename-title">This filename already exists</h5>
              <p>
                “{pendingSampleRename.existingFilename}” is already in this folder.
                Rename the new file to “{pendingSampleRename.suggestedFilename}” and upload it?
              </p>
              <div className="thumbnail-folder-browser__actions">
                <button
                  type="button"
                  className="thumbnail-button thumbnail-button--primary"
                  disabled={busy}
                  onClick={() => uploadSampleFile(pendingSampleRename.suggestedFilename)}
                >
                  {busy ? "Uploading…" : "Rename and upload"}
                </button>
                <button
                  type="button"
                  className="thumbnail-button thumbnail-button--secondary"
                  disabled={busy}
                  onClick={() => setPendingSampleRename(null)}
                >
                  Cancel upload
                </button>
              </div>
            </section>
          </div>
        )}
        {hasSampleSessions && (
          <div className="thumbnail-preview-session-actions">
            {sampleSession && (
              <button
                type="button"
                className="thumbnail-button thumbnail-button--secondary"
                disabled={busy}
                onClick={startNewSampleTest}
              >
                New test
              </button>
            )}
            <div className="thumbnail-preview-session-actions__copy">
              <strong>Keep testing in this folder</strong>
              <p>New test keeps all previous sample and preview files. Only manual clean deletes these test files.</p>
            </div>
            <button
              type="button"
              className="thumbnail-button thumbnail-button--danger"
              disabled={busy}
              onClick={cleanSampleFiles}
            >
              Manual clean and start again
            </button>
          </div>
        )}
      </section>

      <section className="thumbnail-settings-panel thumbnail-activation-panel" aria-label="Activate thumbnail settings">
        <div>
          <span className="thumbnail-settings-eyebrow">Final step</span>
          <h3>Apply to new uploads</h3>
          <p>After activation, new thumbnail jobs use these settings. Existing thumbnails are not changed.</p>
        </div>
        {settings?.pendingActivationAt ? (
          <div className="thumbnail-activation-pending">
            <p role="status">Settings go live in <strong>{countdown}</strong>.</p>
            <button type="button" className="thumbnail-button thumbnail-button--danger" disabled={busy} onClick={handleCancel}>
              Stop timer
            </button>
          </div>
        ) : (
          <button type="button" className="thumbnail-button thumbnail-button--primary thumbnail-activate-button" disabled={busy || !settings || !isValid} onClick={handleActivate}>
           Save and activate now
          </button>
        )}
      </section>
    </section>
  );
}

function AdminAssetThumbnail({ image, isDarkMode }) {
  return (
    <AssetThumbnail
      image={image}
      darkMode={isDarkMode}
      style={{
        width: "100%",
        minHeight: "120px",
        maxHeight: "150px",
        objectFit: "cover",
        borderRadius: "6px",
      }}
    />
  );
}

const hasUpcomingSchedule = (image) => Boolean(image?.is_upcoming ?? image?.isUpcoming);

const normalizeAdminUser = (user = {}) => ({
  ...user,
  total_uploads: user.total_uploads ?? user.upload_count ?? user.accepted_upload_count ?? 0,
  orders: user.orders ?? user.order_count ?? 0,
  approved: user.approved ?? user.approved_upload_count ?? user.accepted_upload_count ?? 0,
  pending: user.pending ?? user.pending_upload_count ?? 0,
  rejected: user.rejected ?? user.rejected_upload_count ?? 0
});
const formatCoolingRemaining = (coolingUntil, now = Date.now()) => {
  const remainingSeconds = Math.max(0, Math.ceil((new Date(coolingUntil).getTime() - now) / 1000));
  if (!remainingSeconds) return "Live now";
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.ceil((remainingSeconds % 3600) / 60);
  return `${hours}h ${minutes}m remaining`;
};
const formatRequestAge = (createdAt, now = Date.now()) => {
  const createdTime = new Date(createdAt || "").getTime();
  if (!Number.isFinite(createdTime)) return "Request time unavailable";

  const ageMinutes = Math.floor(Math.max(0, now - createdTime) / 60000);
  if (ageMinutes < 1) return "Just now";
  if (ageMinutes < 60) return `${ageMinutes}m ago`;

  const ageHours = Math.floor(ageMinutes / 60);
  if (ageHours < 24) return `${ageHours}h ago`;

  const ageDays = Math.floor(ageHours / 24);
  if (ageDays < 7) return `${ageDays}d ago`;
  if (ageDays < 30) return `${Math.floor(ageDays / 7)}w ago`;

  const ageMonths = Math.floor(ageDays / 30);
  if (ageMonths < 12) return `${ageMonths}mo ago`;
  return `${Math.floor(ageMonths / 12)}y ago`;
};
const getApprovalRequestInfo = (user) => {
  const role = String(user?.role || "").toLowerCase();
  if (role === "contributor") {
    return {
      title: "Contributor registration request",
      description: "A new contributor account is awaiting approval."
    };
  }
  return {
    title: "Customer registration request",
    description: "A new customer account is awaiting approval."
  };
};
const formatFileSize = (bytes) => {
  if (typeof bytes !== "number" || bytes < 0) return "0 KB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};
const formatDriveFreeSize = (bytes) => {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "0 KB";
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
};
const formatTaxFormSubmittedAt = (submittedAt) => {
  if (!submittedAt) return "—";
  return formatIndiaDate(submittedAt, { day: "2-digit", month: "short", year: "numeric" }) || "—";
};
const getCustomerSortValue = (customer, key) => key === "full_name" ? customer.displayName : customer.user[key];
const sortCustomerUsers = (customers, key, direction) => [...customers].sort((first, second) => {
  const firstValue = getCustomerSortValue(first, key);
  const secondValue = getCustomerSortValue(second, key);
  const firstEmpty = firstValue === null || firstValue === undefined || firstValue === "";
  const secondEmpty = secondValue === null || secondValue === undefined || secondValue === "";
  if (firstEmpty || secondEmpty) {
    if (firstEmpty && secondEmpty) return 0;
    return firstEmpty ? 1 : -1;
  }

  const firstNumber = Number(firstValue);
  const secondNumber = Number(secondValue);
  const bothNumeric = !Number.isNaN(firstNumber) && !Number.isNaN(secondNumber) && typeof firstValue !== "boolean" && typeof secondValue !== "boolean";
  const comparison = bothNumeric
    ? firstNumber - secondNumber
    : String(firstValue).localeCompare(String(secondValue), undefined, { numeric: true, sensitivity: "base" });
  return direction === "ascending" ? comparison : -comparison;
});
const isCustomerMonitoringActive = (user, now) => {
  const expiresAt = new Date(user.login_monitoring_until || "").getTime();
  return Boolean(user.login_monitoring_active) && Number.isFinite(expiresAt) && expiresAt > now;
};
const formatMonitoringExpiry = (monitoringUntil, now) => {
  const expiresAt = new Date(monitoringUntil || "").getTime();
  if (!Number.isFinite(expiresAt)) return "—";
  const remainingSeconds = Math.ceil((expiresAt - now) / 1000);
  if (remainingSeconds <= 0) return "Expired";
  const days = Math.floor(remainingSeconds / 86400);
  const hours = Math.floor((remainingSeconds % 86400) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s remaining`;
};
const formatCustomerValue = (user, key, now = Date.now()) => {
  const value = user[key];
  if (key === "login_monitoring_active") {
    return isCustomerMonitoringActive(user, now) ? "Active" : "Inactive";
  }
  if (key === "login_monitoring_until") {
    return formatMonitoringExpiry(value, now);
  }
  if (key === "support_message_count") {
    return Number(value || 0).toLocaleString();
  }
  if (value === null || value === undefined || value === "") return "-";
  if (key === "created_at") {
    return formatIndiaDate(value, { day: "2-digit", month: "short", year: "numeric" }) || "-";
  }
  if (key === "last_login_at") {
    return formatIndiaDateTime(value, { dateStyle: "medium", timeStyle: "short" }) || "-";
  }
  if (key === "customer_sales_amount") {
    const salesByCurrency = Array.isArray(user.customer_sales_by_currency)
      ? user.customer_sales_by_currency.filter(({ amount }) => Number(amount) > 0)
      : [];
    if (salesByCurrency.length > 0) {
      return salesByCurrency
        .map(({ currency, amount }) => `${currency} ${new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount))}`)
        .join(" · ");
    }
    const salesAmount = Number(value);
    return Number.isFinite(salesAmount)
      ? new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(salesAmount)
      : "-";
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};
const formatAssetReviewDate = (reviewedAt) => {
  if (!reviewedAt) return "Date unavailable";
  return formatIndiaDate(reviewedAt, { day: "2-digit", month: "short", year: "numeric" }) || "Date unavailable";
};
const formatBrandingFileDate = (addedAt) => {
  const date = new Date(addedAt || "");
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const dateParts = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${dateParts.day}-${dateParts.month}-${dateParts.year}`;
};
const formatTaxFormExpiresIn = (submittedAt, status, now = new Date()) => {
  if (String(status || "").toLowerCase() === "expired") return "Expired";
  if (!submittedAt) return "—";
  const submittedDate = new Date(submittedAt);
  if (Number.isNaN(submittedDate.getTime())) return "—";

  const expiryDate = new Date(submittedDate.getTime() + (363 * 24 * 60 * 60 * 1000));
  const remainingMs = expiryDate.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  if (remainingDays <= 0) return "Expired";
  return `${remainingDays} day${remainingDays === 1 ? "" : "s"} left`;
};

export const getTaxFormExpiryDate = (submittedAt) => {
  if (!submittedAt) return null;
  const submittedDate = new Date(submittedAt);
  if (Number.isNaN(submittedDate.getTime())) return null;

  return new Date(submittedDate.getTime() + (363 * 24 * 60 * 60 * 1000));
};

export const getTaxFormTemplateData = (user = {}, now = new Date()) => {
  const contributorName = user.full_name || user.username || user.email || "Contributor";
  const formType = user.tax_form_data?.formType || user.tax_form_type || "W-8BEN";
  const submissionDate = user.tax_form_submitted_at ? formatIndiaDate(user.tax_form_submitted_at, { day: "2-digit", month: "short", year: "numeric" }) : "recent submission";
  const expiryDate = getTaxFormExpiryDate(user.tax_form_submitted_at);
  const expiryDateText = expiryDate ? formatIndiaDate(expiryDate, { day: "2-digit", month: "short", year: "numeric" }) : "date unavailable";
  const daysLeftText = (() => {
    if (!expiryDate) return "0";
    const remainingMs = expiryDate.getTime() - now.getTime();
    const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
    return String(remainingDays);
  })();

  return {
    contributor_name: contributorName,
    form_type: formType,
    submission_date: submissionDate,
    expiry_date: expiryDateText,
    days_left: daysLeftText,
  };
};

export const renderTaxFormTemplate = (template = {}, user = {}, now = new Date()) => {
  const data = getTaxFormTemplateData(user, now);
  const subject = String(template.subject || "")
    .replace(/\{\{\s*contributor_name\s*\}\}/gi, data.contributor_name)
    .replace(/\{\{\s*form_type\s*\}\}/gi, data.form_type)
    .replace(/\{\{\s*submission_date\s*\}\}/gi, data.submission_date)
    .replace(/\{\{\s*expiry_date\s*\}\}/gi, data.expiry_date)
    .replace(/\{\{\s*days_left\s*\}\}/gi, data.days_left);

  const body = String(template.body || "")
    .replace(/\{\{\s*contributor_name\s*\}\}/gi, data.contributor_name)
    .replace(/\{\{\s*form_type\s*\}\}/gi, data.form_type)
    .replace(/\{\{\s*submission_date\s*\}\}/gi, data.submission_date)
    .replace(/\{\{\s*expiry_date\s*\}\}/gi, data.expiry_date)
    .replace(/\{\{\s*days_left\s*\}\}/gi, data.days_left);

  return { subject, body };
};
const formatTaxFormLocation = (formData) => {
  const safeFormData = formData && typeof formData === "object" ? formData : {};
  const location = [safeFormData.city, safeFormData.country].filter(Boolean).join(", ");
  return location || "—";
};
const formatTaxFormEntityType = (user) => {
  if (user.tax_form_data?.entityType) return user.tax_form_data.entityType;
  if (user.tax_form_type === "W-8BEN") return "Individual";
  if (user.tax_form_type === "W-9") return "Business";
  return "—";
};
const HERO_BADGE_DEFAULT = "✨ World's Next Creative Marketplace";
const HERO_HEADING_LINE_1_DEFAULT = "Discover Millions of";
const HERO_HEADING_LINE_2_DEFAULT = "Creative Stock Assets";
const HERO_PARAGRAPH_DEFAULT = "Browse {totalImages}+ royalty-free photos, vectors, illustrations, PSD files, templates and creative assets from creators around the world.";
const TOP_TAB_DEFAULT = "GFXunlimit";
const DEFAULT_CATEGORY_OPTIONS = [
  { id: "default-images", name: "Images" },
  { id: "default-vector", name: "Vector/illustrations" },
  { id: "default-psd", name: "PSD" },
  { id: "default-videos", name: "Videos" },
  { id: "default-templates", name: "Templates" }
];

function CardWrapper({ cardId, cardOrder, isLayoutEditMode, isDarkMode, moveCard, children, className = "", style = {} }) {
  const safeCardOrder = Array.isArray(cardOrder) ? cardOrder : [];
  const cardIndex = safeCardOrder.indexOf(cardId);
  const canMoveLeft = cardIndex > 0;
  const canMoveRight = cardIndex < safeCardOrder.length - 1;

  if (!isLayoutEditMode) {
    return <div className={`admin-panel-card ${className}`.trim()} style={{
      order: cardIndex,
      flexBasis: "calc(33.333% - 14px)",
      background: isDarkMode ? "linear-gradient(180deg, rgba(15,23,42,0.96), rgba(17,24,39,0.96))" : "linear-gradient(180deg, rgba(255,255,255,0.96), rgba(248,250,252,0.94))",
      border: isDarkMode ? "1px solid rgba(148,163,184,0.22)" : "1px solid rgba(148,163,184,0.3)",
      color: isDarkMode ? "#f8fafc" : "#0f172a",
      boxShadow: isDarkMode ? "0 10px 28px rgba(2, 6, 23, 0.32), inset 0 1px 0 rgba(148,163,184,0.08)" : "0 10px 28px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255,255,255,0.8)",
      ...style
    }}>{children}</div>;
  }

  return (
    <div
      className={`admin-panel-card ${className}`.trim()}
      style={{
        position: "relative",
        border: "2px solid #2196f3",
        background: isDarkMode ? "#111827" : "#f0f8ff",
        color: isDarkMode ? "#f8fafc" : "#0f172a",
        order: cardIndex,
        flexBasis: "calc(33.333% - 14px)",
        ...style
      }}
    >
      <div
        style={{
          position: "absolute",
          top: "8px",
          right: "8px",
          display: "flex",
          flexDirection: "row",
          gap: "4px"
        }}
      >
        <button
          type="button"
          onClick={() => moveCard(cardId, "left")}
          disabled={!canMoveLeft}
          title="Move card left"
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "50%",
            border: "none",
            background: canMoveLeft ? "#43a047" : "#ccc",
            color: "white",
            cursor: canMoveLeft ? "pointer" : "not-allowed",
            fontSize: "18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}
        >
          ←
        </button>
        <button
          type="button"
          onClick={() => moveCard(cardId, "right")}
          disabled={!canMoveRight}
          title="Move card right"
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "50%",
            border: "none",
            background: canMoveRight ? "#43a047" : "#ccc",
            color: "white",
            cursor: canMoveRight ? "pointer" : "not-allowed",
            fontSize: "18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}
        >
          →
        </button>
      </div>
      <div>{children}</div>
    </div>
  );
}

function AdminDashboardContent({ images, users, collections, isDarkMode }) {
  const [section, setSection] = useState(() => {
    if (typeof window === "undefined") return "dashboard";
    const navigationType = window.performance?.getEntriesByType?.("navigation")?.[0]?.type;
    if (navigationType !== "reload") {
      window.sessionStorage.removeItem(ADMIN_DASHBOARD_SECTION_STORAGE_KEY);
      return "dashboard";
    }

    const storedSection = window.sessionStorage.getItem(ADMIN_DASHBOARD_SECTION_STORAGE_KEY);
    return ADMIN_DASHBOARD_SECTIONS.has(storedSection) ? storedSection : "dashboard";
  });
  const [resolvedUserIds, setResolvedUserIds] = useState(() => new Set());
  const [pendingActionUserId, setPendingActionUserId] = useState(null);
  const [viewingUser, setViewingUser] = useState(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const pendingAssets = images.filter((image) => String(image?.status || "").toLowerCase() === "pending").length;
  const pendingContributors = users.filter((user) => String(user?.role || "").toLowerCase() === "contributor" && String(user?.status || "").toLowerCase() === "pending" && !resolvedUserIds.has(String(user.id)));
  const pendingCustomers = users.filter((user) => String(user?.role || "").toLowerCase() === "customer" && String(user?.status || "").toLowerCase() === "pending" && !resolvedUserIds.has(String(user.id)));
  const approvalUsers = section === "contributor-approval" ? pendingContributors : pendingCustomers;
  const approvalLabel = section === "contributor-approval" ? "Contributor Approval" : "Customer Approval";

  useEffect(() => {
    const dashboardPath = window.location.pathname;
    return () => {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.pathname !== dashboardPath || currentUrl.searchParams.get("tab") !== "admin_dashboard") {
        window.sessionStorage.removeItem(ADMIN_DASHBOARD_SECTION_STORAGE_KEY);
      }
    };
  }, []);

  const selectSection = (nextSection) => {
    setSection(nextSection);
    window.sessionStorage.setItem(ADMIN_DASHBOARD_SECTION_STORAGE_KEY, nextSection);
  };

  const updateRequestStatus = async (user, status) => {
    const userId = String(user.id);
    setPendingActionUserId(userId);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.put(`${API_BASE_URL}/admin/users/${user.id}/${status}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setResolvedUserIds((previous) => new Set(previous).add(userId));
      toast.success(`Account request ${status === "approve" ? "approved" : "rejected"}.`);
    } catch (error) {
      console.error(`Failed to ${status} account request`, error);
      toast.error(`Failed to ${status} account request.`);
    } finally {
      setPendingActionUserId(null);
    }
  };

  return (
    <div className={`admin-dashboard${isDarkMode ? " is-dark" : ""}`} style={{ colorScheme: isDarkMode ? "dark" : "light" }}>
      <div className="admin-dashboard-layout">
        <aside className="admin-dashboard-menu" aria-label="Admin dashboard menu" style={{ background: isDarkMode ? "#111827" : "#f8fafc", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0" }}>
          {[
            ["dashboard", "Dashboard"],
            ["contributor-approval", `Contributor Approval (${pendingContributors.length})`],
            ["customer-approval", `Customer Approval (${pendingCustomers.length})`]
          ].map(([menuSection, label]) => (
            <button className="admin-dashboard-menu__button" key={menuSection} type="button" onClick={() => selectSection(menuSection)} aria-pressed={section === menuSection} style={{ background: section === menuSection ? "#1976d2" : "transparent", color: section === menuSection ? "#fff" : "inherit" }}>
              {label}
            </button>
          ))}
        </aside>

        {section === "dashboard" ? (
          <section className="admin-dashboard-content" aria-labelledby="admin-dashboard-heading">
            <div>
              <p className="admin-dashboard-eyebrow">Admin overview</p>
              <h1 id="admin-dashboard-heading" style={{ margin: "6px 0 0", fontSize: "2rem" }}>Dashboard</h1>
              <p className="admin-dashboard-description">Monitor marketplace activity and jump into the areas that need attention.</p>
            </div>
            <div className="admin-dashboard-stat-grid">
              {[["Total assets", images.length], ["Pending assets", pendingAssets], ["Users", users.length], ["Collections", collections.length]].map(([label, value]) => (
                <div className="admin-dashboard-stat-card" key={label} data-stat={label.toLowerCase().replace(/\s+/g, "-")}>
                  <div className="admin-dashboard-stat-card__label">{label}</div>
                  <strong style={{ display: "block", marginTop: "8px", fontSize: "1.8rem" }}><AnimatedAssetCount value={value} /></strong>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="admin-dashboard-content admin-dashboard-approvals" aria-labelledby="admin-approval-heading">
            <div>
              <p className="admin-dashboard-eyebrow">User management</p>
              <h1 id="admin-approval-heading" className="admin-dashboard-heading">{approvalLabel}</h1>
            </div>
            {approvalUsers.length === 0 ? <p>No pending approvals.</p> : (
              <div style={{ display: "grid", gap: "10px" }}>
                {approvalUsers.map((user) => {
                  const requestAge = formatRequestAge(user.created_at, currentTime);
                  const requestInfo = getApprovalRequestInfo(user);
                  return (
                    <article className="admin-dashboard-approval-row" key={user.id}>
                      <div className="admin-dashboard-approval-user">
                        <div className="admin-dashboard-approval-topic">
                          <strong>{requestInfo.title}</strong>
                          <span>{requestInfo.description}</span>
                        </div>
                        <strong>{user.full_name || user.username || user.email}</strong>
                        <div>{user.email || user.username}</div>
                        <time dateTime={user.created_at || undefined}>{requestAge === "Request time unavailable" ? requestAge : `Requested ${requestAge}`}</time>
                      </div>
                      <div className="admin-dashboard-approval-actions">
                        <button type="button" className="admin-dashboard-action--view" onClick={() => setViewingUser(user)} aria-label={`View ${user.full_name || user.username || user.email}`}>View</button>
                        <button type="button" className="admin-dashboard-action--approve" onClick={() => updateRequestStatus(user, "approve")} disabled={pendingActionUserId === String(user.id)}>{pendingActionUserId === String(user.id) ? "Working…" : "Approve"}</button>
                        <button type="button" className="admin-dashboard-action--reject" onClick={() => updateRequestStatus(user, "reject")} disabled={pendingActionUserId === String(user.id)}>{pendingActionUserId === String(user.id) ? "Working…" : "Reject"}</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
      {viewingUser && (
        <div className="admin-dashboard-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setViewingUser(null);
        }}>
          <section className="admin-dashboard-user-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-dashboard-user-title">
            <header>
              <div>
                <p className="admin-dashboard-eyebrow">Review request</p>
                <h2 id="admin-dashboard-user-title">{getApprovalRequestInfo(viewingUser).title}</h2>
                <p className="admin-dashboard-user-dialog__description">{getApprovalRequestInfo(viewingUser).description}</p>
              </div>
              <button type="button" onClick={() => setViewingUser(null)} aria-label="Close user details">×</button>
            </header>
            <dl>
              <div><dt>Name</dt><dd>{viewingUser.full_name || "—"}</dd></div>
              <div><dt>Username</dt><dd>{viewingUser.username || "—"}</dd></div>
              <div><dt>Email</dt><dd>{viewingUser.email || "—"}</dd></div>
              <div><dt>Role</dt><dd>{viewingUser.role || "—"}</dd></div>
              <div><dt>Request received</dt><dd>{viewingUser.created_at ? new Date(viewingUser.created_at).toLocaleString() : "Unavailable"}</dd></div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}

function ExistingUploadSettingsPage({ isDarkMode }) {
  const [settings, setSettings] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const endpoint = `${API_BASE_URL}/admin/thumbnail-generation-settings`;

  useEffect(() => {
    let active = true;
    axios.get(endpoint, { headers: getAuthHeaders() })
      .then((response) => {
        if (!response.data?.active) throw new Error("Thumbnail settings response was invalid.");
        if (active) setSettings(response.data.active);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.response?.data?.error || error.message || "Unable to load thumbnail settings.");
      });
    return () => { active = false; };
  }, [endpoint]);

  const liveSettingsByFormat = THUMBNAIL_FORMAT_OPTIONS.map(([format, label]) => {
    const usesCustomSettings = Boolean(settings?.formats?.includes(format));
    return {
      format,
      label,
      usesCustomSettings,
      values: settings
        ? (usesCustomSettings
          ? settings.formatSettings?.[format] || settings
          : DEFAULT_FORMAT_SETTINGS[format])
        : null,
    };
  });
  const liveToggleLabel = (enabled) => (settings ? (enabled ? "On" : "Off") : "…");

  return (
    <section className="thumbnail-settings-page thumbnail-settings-page--existing">
      <header className="thumbnail-settings-hero">
        <div className="thumbnail-settings-hero__copy">
          <span className="thumbnail-settings-eyebrow">Admin control center · Thumbnail studio</span>
          <h2>Existing Upload Setting</h2>
          <p>Current live thumbnail settings for each format.</p>
        </div>
      </header>

      {errorMessage && <p role="alert" className="thumbnail-settings-error">{errorMessage}</p>}

      <section className="thumbnail-settings-panel" aria-label="Current live thumbnail settings">
        <div className="thumbnail-panel-heading">
          <div>
            <span className="thumbnail-settings-eyebrow">Now in production</span>
            <h3>Current live settings</h3>
          </div>
          <span className="thumbnail-live-indicator"><span aria-hidden="true" />Live</span>
        </div>
        <div className="thumbnail-live-grid">
          {liveSettingsByFormat.map(({ format, label, usesCustomSettings, values }) => (
            <div key={format} className="thumbnail-live-item">
              <h4 className="thumbnail-live-item__label">{label}</h4>
              <div
                role="group"
                aria-label={`${label} live settings`}
                className={`thumbnail-live-card${format === "video" ? " thumbnail-live-card--video" : ""}`}
              >
                {format === "video" ? (
                  <div
                    className="thumbnail-live-card__video-details"
                    tabIndex={0}
                    aria-label="Video thumbnail and video preview settings"
                  >
                    <p className="thumbnail-live-card__section-label">Thumbnail settings</p>
                    <p>Image quality: {values?.quality ?? "…"}</p>
                    <p>Maximum thumbnail size: {values?.maxFileSizeKb ?? "…"} KB</p>
                    <p>Thumbnail dimensions: {values?.dimensionPercent ?? "…"}%</p>
                    <p>Multiple thumbnails: {liveToggleLabel(values?.multipleVideoThumbnails)}</p>
                    <p className="thumbnail-live-card__section-label">Video settings</p>
                    <p>Playable preview: {liveToggleLabel(values?.includeVideoPreview)}</p>
                    <p>Optimized MP4: {liveToggleLabel(values?.generateOptimizedVideoPreview)}</p>
                    <p>Video quality: {values?.videoQuality ?? "…"}</p>
                    <p>Maximum resolution: {values?.videoMaxHeight ?? "…"}p</p>
                    <p>Maximum video size: {values?.videoMaxFileSizeMb ?? "…"} MB</p>
                  </div>
                ) : (
                  <div className="thumbnail-live-card__settings-rows">
                    <p>Quality: {values?.quality ?? "…"}</p>
                    <p>Maximum size: {values?.maxFileSizeKb ?? "…"} KB</p>
                    <p>Dimensions: {values?.dimensionPercent ?? "…"}%</p>
                  </div>
                )}
                {(!settings || !usesCustomSettings) && (
                  <span className="thumbnail-live-card__status thumbnail-live-card__status--default">
                    {!settings ? "Loading live settings…" : "Default settings in use"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      <ExistingUploadAssetsTable darkMode={isDarkMode} />
    </section>
  );
}

function ExistingUploadAssetsTable({ darkMode }) {
  const [assets, setAssets] = useState([]);
  const [liveAssetIds, setLiveAssetIds] = useState(() => new Set());
  const [previewAsset, setPreviewAsset] = useState(null);
  const [regenerationRequestIds, setRegenerationRequestIds] = useState(() => new Set());
  const [pendingRegenerationIds, setPendingRegenerationIds] = useState(() => new Set());
  const [regenerationMessages, setRegenerationMessages] = useState({});
  const [titleSearch, setTitleSearch] = useState("");
  const [collectionSearch, setCollectionSearch] = useState("");
  const [fileTypeSearch, setFileTypeSearch] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: "", direction: "ascending" });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const adminAssetsEndpoint = `${API_BASE_URL}/admin/images`;
  const liveAssetsEndpoint = `${API_BASE_URL}/images?limit=1000&page=1`;
  const pageSize = 20;

  useEffect(() => {
    let active = true;
    Promise.all([
      axios.get(adminAssetsEndpoint, { headers: getAuthHeaders() }),
      axios.get(liveAssetsEndpoint),
    ])
      .then(([assetsResponse, liveAssetsResponse]) => {
        if (!Array.isArray(assetsResponse.data)) throw new TypeError("Admin asset response was invalid.");
        if (!Array.isArray(liveAssetsResponse.data?.images)) throw new TypeError("Live asset response was invalid.");
        if (!active) return;
        setAssets(assetsResponse.data);
        setLiveAssetIds(new Set(
          liveAssetsResponse.data.images
            .map((asset) => Number(asset.id))
            .filter(Number.isSafeInteger)
        ));
      })
      .catch((error) => {
        if (active) setErrorMessage(error.response?.data?.error || error.message || "Unable to load assets.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [adminAssetsEndpoint, liveAssetsEndpoint]);

  const formatLabel = (asset) => {
    const filename = String(asset.original_filename || asset.filename || "");
    const extension = filename.match(/\.([^.\\/]+)$/)?.[1]?.toUpperCase();
    return extension === "JPEG" ? "JPG / JPEG" : extension || String(asset.type || "—").toUpperCase();
  };
  const isAssetLive = (asset) => (
    String(asset.status || "").toLowerCase() === "approved" &&
    liveAssetIds.has(Number(asset.id))
  );
  const getThumbnailQuality = (asset) => {
    if (asset.thumbnail_quality === null || asset.thumbnail_quality === undefined || asset.thumbnail_quality === "") {
      return null;
    }
    const quality = Number(asset.thumbnail_quality);
    return Number.isFinite(quality) ? quality : null;
  };
  const thumbnailQualityLabel = (value) => (
    value === null || value === undefined || value === ""
      ? "Not recorded"
      : `${value}%`
  );
  const uploadedDateLabel = (value) => (value ? formatIndiaDate(value) || "—" : "—");
  const normalizeSearch = (value) => String(value || "").trim().toLowerCase();
  const matchesSearch = (value, search) => (
    String(value || "").toLowerCase().includes(normalizeSearch(search))
  );
  const filteredAssets = assets.filter((asset) => (
    matchesSearch(asset.title || "Untitled asset", titleSearch) &&
    matchesSearch(asset.collection || "", collectionSearch) &&
    matchesSearch(formatLabel(asset), fileTypeSearch)
  ));
  const sortedAssets = [...filteredAssets];
  if (sortConfig.key) {
    sortedAssets.sort((left, right) => {
      let comparison = 0;
      if (sortConfig.key === "title") {
        comparison = String(left.title || "Untitled asset").localeCompare(
          String(right.title || "Untitled asset"),
          undefined,
          { sensitivity: "base", numeric: true }
        );
      } else if (sortConfig.key === "collection") {
        comparison = String(left.collection || "").localeCompare(
          String(right.collection || ""),
          undefined,
          { sensitivity: "base", numeric: true }
        );
      } else if (sortConfig.key === "fileType") {
        comparison = formatLabel(left).localeCompare(
          formatLabel(right),
          undefined,
          { sensitivity: "base", numeric: true }
        );
      } else if (sortConfig.key === "uploadedDate") {
        const leftDate = left.created_at ? new Date(left.created_at).getTime() : Number.NaN;
        const rightDate = right.created_at ? new Date(right.created_at).getTime() : Number.NaN;
        if (!Number.isFinite(leftDate)) return Number.isFinite(rightDate) ? 1 : 0;
        if (!Number.isFinite(rightDate)) return -1;
        comparison = leftDate - rightDate;
      } else if (sortConfig.key === "quality") {
        const leftQuality = getThumbnailQuality(left);
        const rightQuality = getThumbnailQuality(right);
        if (leftQuality === null) return rightQuality === null ? 0 : 1;
        if (rightQuality === null) return -1;
        comparison = leftQuality - rightQuality;
      } else if (sortConfig.key === "live") {
        comparison = Number(isAssetLive(left)) - Number(isAssetLive(right));
      }
      return sortConfig.direction === "ascending" ? comparison : -comparison;
    });
  }
  const totalPages = Math.max(1, Math.ceil(sortedAssets.length / pageSize));
  const firstAssetIndex = (currentPage - 1) * pageSize;
  const visibleAssets = sortedAssets.slice(firstAssetIndex, firstAssetIndex + pageSize);
  const handleSearchChange = (setter) => (event) => {
    setter(event.target.value);
    setCurrentPage(1);
  };
  const toggleSort = (key) => {
    setSortConfig((previous) => ({
      key,
      direction: previous.key === key && previous.direction === "ascending"
        ? "descending"
        : "ascending",
    }));
    setCurrentPage(1);
  };
  const sortButtonLabel = (key, label) => {
    const direction = sortConfig.key === key && sortConfig.direction === "ascending"
      ? "descending"
      : "ascending";
    return `Sort by ${label} ${direction}`;
  };
  const isRegenerationError = (message) => /failed|unable|could not|error/i.test(String(message || ""));

  useEffect(() => {
    if (!previewAsset) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setPreviewAsset(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewAsset]);

  useEffect(() => {
    if (pendingRegenerationIds.size === 0) return undefined;
    let active = true;
    let timeoutId;
    const pollRegenerationStatus = async () => {
      try {
        const response = await axios.get(adminAssetsEndpoint, { headers: getAuthHeaders() });
        if (!Array.isArray(response.data)) throw new TypeError("Admin asset response was invalid.");
        if (!active) return;
        setAssets(response.data);
        const assetsById = new Map(response.data.map((asset) => [Number(asset.id), asset]));
        const completedIds = [];
        for (const assetId of pendingRegenerationIds) {
          const asset = assetsById.get(assetId);
          const status = String(asset?.thumbnail_status || "").toUpperCase();
          if (!["COMPLETED", "READY", "FAILED"].includes(status)) continue;
          completedIds.push(assetId);
          const failed = status === "FAILED";
          const message = failed
            ? asset.thumbnail_error || "Thumbnail regeneration failed."
            : "Thumbnail regenerated.";
          setRegenerationMessages((previous) => ({ ...previous, [assetId]: message }));
          if (failed) toast.error(message);
          else toast.success(message);
        }
        if (completedIds.length > 0) {
          setPendingRegenerationIds((previous) => {
            const next = new Set(previous);
            completedIds.forEach((assetId) => next.delete(assetId));
            return next;
          });
        }
        if (active) timeoutId = window.setTimeout(pollRegenerationStatus, 3000);
      } catch (error) {
        if (!active) return;
        console.error("Failed to refresh thumbnail regeneration status", error);
        const message = error.response?.data?.error || error.message || "Unable to check thumbnail regeneration status.";
        setRegenerationMessages((previous) => {
          const next = { ...previous };
          pendingRegenerationIds.forEach((assetId) => { next[assetId] = message; });
          return next;
        });
        setPendingRegenerationIds(new Set());
        toast.error(message);
      }
    };
    timeoutId = window.setTimeout(pollRegenerationStatus, 1500);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [adminAssetsEndpoint, pendingRegenerationIds]);

  const regenerateAssetThumbnail = async (asset) => {
    const assetId = Number(asset.id);
    setRegenerationRequestIds((previous) => new Set(previous).add(assetId));
    setRegenerationMessages((previous) => ({ ...previous, [assetId]: "" }));
    try {
      await axios.post(
        `${API_BASE_URL}/images/${encodeURIComponent(String(assetId))}/thumbnail/retry`,
        {},
        { headers: getAuthHeaders() }
      );
      setAssets((previous) => previous.map((item) => (
        Number(item.id) === assetId ? { ...item, thumbnail_status: "PROCESSING" } : item
      )));
      setPendingRegenerationIds((previous) => new Set(previous).add(assetId));
      setRegenerationMessages((previous) => ({ ...previous, [assetId]: "Regeneration queued." }));
    } catch (error) {
      console.error(`Failed to queue thumbnail regeneration for asset ${assetId}`, error);
      const message = error.response?.data?.error || error.message || "Unable to queue thumbnail regeneration.";
      setRegenerationMessages((previous) => ({ ...previous, [assetId]: message }));
      toast.error(message);
    } finally {
      setRegenerationRequestIds((previous) => {
        const next = new Set(previous);
        next.delete(assetId);
        return next;
      });
    }
  };

  return (
    <section className="thumbnail-settings-panel" aria-label="All asset thumbnail quality">
      <div className="thumbnail-panel-heading">
        <div>
          <span className="thumbnail-settings-eyebrow">Asset library</span>
          <h3>All assets</h3>
        </div>
        {!isLoading && !errorMessage && (
          <span className="thumbnail-live-indicator">{assets.length.toLocaleString()} assets</span>
        )}
      </div>

      {isLoading ? (
        <p role="status">Loading assets…</p>
      ) : errorMessage ? (
        <p role="alert" className="thumbnail-settings-error">{errorMessage}</p>
      ) : assets.length === 0 ? (
        <p role="status">No assets found.</p>
      ) : (
        <>
          <div className="existing-assets-table-wrap">
            <table className="existing-assets-table" aria-label="All assets">
              <thead>
                <tr>
                  <th scope="col" className="existing-assets-table__serial">S.No.</th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "title" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("title", "title")}
                      onClick={() => toggleSort("title")}
                    >
                      <span>Title</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "title" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                    <input
                      type="search"
                      className="existing-assets-table__search"
                      aria-label="Search title"
                      placeholder="Search title"
                      value={titleSearch}
                      onChange={handleSearchChange(setTitleSearch)}
                    />
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "collection" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("collection", "collection")}
                      onClick={() => toggleSort("collection")}
                    >
                      <span>Collection</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "collection" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                    <input
                      type="search"
                      className="existing-assets-table__search"
                      aria-label="Search collection"
                      placeholder="Search collection"
                      value={collectionSearch}
                      onChange={handleSearchChange(setCollectionSearch)}
                    />
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "fileType" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("fileType", "file type")}
                      onClick={() => toggleSort("fileType")}
                    >
                      <span>File type</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "fileType" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                    <input
                      type="search"
                      className="existing-assets-table__search"
                      aria-label="Search file type"
                      placeholder="Search file type"
                      value={fileTypeSearch}
                      onChange={handleSearchChange(setFileTypeSearch)}
                    />
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "uploadedDate" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("uploadedDate", "uploaded date")}
                      onClick={() => toggleSort("uploadedDate")}
                    >
                      <span>Uploaded date</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "uploadedDate" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "quality" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("quality", "thumbnail quality")}
                      onClick={() => toggleSort("quality")}
                    >
                      <span>Thumbnail quality</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "quality" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortConfig.key === "live" ? sortConfig.direction : "none"}
                  >
                    <button
                      type="button"
                      className="existing-assets-table__sort-button"
                      aria-label={sortButtonLabel("live", "live status")}
                      onClick={() => toggleSort("live")}
                    >
                      <span>Live status</span>
                      <span aria-hidden="true">
                        {sortConfig.key === "live" ? (sortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                  <th scope="col">Regenerate</th>
                </tr>
              </thead>
              <tbody>
                {sortedAssets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="existing-assets-table__empty">
                      No assets match these filters.
                    </td>
                  </tr>
                ) : visibleAssets.map((asset, index) => (
                  <tr key={asset.id}>
                    <td className="existing-assets-table__serial" data-label="S.No.">{firstAssetIndex + index + 1}</td>
                    <th scope="row" data-label="Title">
                      <button
                        type="button"
                        className="existing-assets-table__title-button"
                        title="View thumbnail"
                        onClick={() => setPreviewAsset(asset)}
                      >
                        {asset.title || "Untitled asset"}
                      </button>
                    </th>
                    <td data-label="Collection">{asset.collection || "—"}</td>
                    <td data-label="File type">{formatLabel(asset)}</td>
                    <td data-label="Uploaded date">{uploadedDateLabel(asset.created_at)}</td>
                    <td data-label="Thumbnail quality">{thumbnailQualityLabel(asset.thumbnail_quality)}</td>
                    <td data-label="Live status">
                      <span className={`existing-assets-table__live-status${isAssetLive(asset) ? " is-live" : ""}`}>
                        {isAssetLive(asset) ? "Live" : "Not live"}
                      </span>
                    </td>
                    <td className="existing-assets-table__action" data-label="Regenerate">
                      <button
                        type="button"
                        className="existing-assets-table__regenerate-button"
                        aria-label={`Regenerate thumbnail for ${asset.title || "Untitled asset"}`}
                        disabled={regenerationRequestIds.has(Number(asset.id)) || pendingRegenerationIds.has(Number(asset.id))}
                        onClick={() => regenerateAssetThumbnail(asset)}
                      >
                        {regenerationRequestIds.has(Number(asset.id))
                          ? "Queueing…"
                          : pendingRegenerationIds.has(Number(asset.id))
                            ? "Regenerating…"
                            : "Regenerate"}
                      </button>
                      {regenerationMessages[Number(asset.id)] && (
                        <span
                          className={`existing-assets-table__action-message${isRegenerationError(regenerationMessages[Number(asset.id)]) ? " is-error" : ""}`}
                          role={isRegenerationError(regenerationMessages[Number(asset.id)]) ? "alert" : "status"}
                        >
                          {regenerationMessages[Number(asset.id)]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalImages={sortedAssets.length}
              setCurrentPage={setCurrentPage}
              darkMode={darkMode}
              totalLabel="Total Assets"
            />
          )}
        </>
      )}
      {previewAsset && (
        <div
          className="existing-assets-preview-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewAsset(null);
          }}
        >
          <section
            className="existing-assets-preview"
            role="dialog"
            aria-modal="true"
            aria-labelledby="existing-assets-preview-title"
          >
            <div className="existing-assets-preview__header">
              <h3 id="existing-assets-preview-title">{previewAsset.title || "Untitled asset"}</h3>
              <button
                type="button"
                aria-label="Close thumbnail preview"
                onClick={() => setPreviewAsset(null)}
              >
                ×
              </button>
            </div>
            <AssetThumbnail
              image={previewAsset}
              darkMode={darkMode}
              style={{
                width: "100%",
                height: "min(70vh, 720px)",
                objectFit: "contain",
              }}
            />
          </section>
        </div>
      )}
    </section>
  );
}

function AdminPanel({ initialDailyReportSettingsPage = false, initialDailyReportPreviewPage = false }) {
  const location = useLocation();
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const adminBasePath = ADMIN_ROUTE_BASE_PATH;
  const [currentWindowPath, setCurrentWindowPath] = useState(() => (typeof window !== "undefined" ? window.location.pathname : location.pathname || "/"));

  useEffect(() => {
    const syncWindowPath = () => setCurrentWindowPath(window.location.pathname);
    syncWindowPath();
    window.addEventListener("popstate", syncWindowPath);
    return () => window.removeEventListener("popstate", syncWindowPath);
  }, []);

  const statusParam = new URLSearchParams(location.search).get("status");
  const tabParam = new URLSearchParams(location.search).get("tab") || "";
  const statusFilter = (statusParam || "all").toLowerCase();
  const isDailyReportSettingsPath = currentWindowPath === `${adminBasePath}/email/daily-report-settings`;
  const isDailyReportPreviewPath = currentWindowPath === `${adminBasePath}/email/daily-report-preview`;
  const isDailyReportSettingsPage = Boolean(initialDailyReportSettingsPage) || isDailyReportSettingsPath;
  const [dailyReportSettingsPageOpen, setDailyReportSettingsPageOpen] = useState(Boolean(initialDailyReportSettingsPage));
  const isDailyReportSettingsRouteOpen = isDailyReportSettingsPage || dailyReportSettingsPageOpen;
  const [dailyReportPreviewPageOpen, setDailyReportPreviewPageOpen] = useState(Boolean(initialDailyReportPreviewPage));
  const isDailyReportPreviewRouteOpen = Boolean(initialDailyReportPreviewPage) || isDailyReportPreviewPath || dailyReportPreviewPageOpen;

  useEffect(() => {
    setDailyReportSettingsPageOpen((previous) => (isDailyReportSettingsPage || previous ? true : previous));
  }, [isDailyReportSettingsPage]);

  const [images, setImages] = useState([]);
  const [thumbnailGenerationSettings, setThumbnailGenerationSettings] = useState({
    quality: 37,
    maxFileSizeKb: 50,
    dimensionPercent: 20,
  });
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [uploadFolderPath, setUploadFolderPath] = useState("");
  const [uploadFolderPathError, setUploadFolderPathError] = useState("");
  const [uploadFolderSizeBytes, setUploadFolderSizeBytes] = useState(null);
  const [thumbnailFolderPath, setThumbnailFolderPath] = useState("");
  const [thumbnailFolderSizeBytes, setThumbnailFolderSizeBytes] = useState(null);
  const [driveFreeBytes, setDriveFreeBytes] = useState(null);
  const [storageConnections, setStorageConnections] = useState({ assets: true, thumbnails: true });
  const [storageConnectionSaving, setStorageConnectionSaving] = useState("");
  const [storageCardConnections, setStorageCardConnections] = useState({ assets: {}, thumbnails: {} });
  const [storageCardConnectionSaving, setStorageCardConnectionSaving] = useState("");
  const [assetStorageLocations, setAssetStorageLocations] = useState([]);
  const [thumbnailStorageLocations, setThumbnailStorageLocations] = useState([]);
  const [defaultAssetLocationId, setDefaultAssetLocationId] = useState("");
  const [defaultThumbnailLocationId, setDefaultThumbnailLocationId] = useState("");
  const [assetLocationDraft, setAssetLocationDraft] = useState("");
  const [thumbnailLocationDraft, setThumbnailLocationDraft] = useState("");
  const [assetLocationTarget, setAssetLocationTarget] = useState(1);
  const [thumbnailLocationTarget, setThumbnailLocationTarget] = useState(1);
  const [storageLocationsSaving, setStorageLocationsSaving] = useState(false);
  const [storageLocationMessage, setStorageLocationMessage] = useState("");
  const [isAddStorageMenuOpen, setIsAddStorageMenuOpen] = useState(false);
  const [assetLocationCardCount, setAssetLocationCardCount] = useState(
    () => readStorageCardCount(ASSET_STORAGE_CARD_COUNT_KEY, 99)
  );
  const [thumbnailLocationCardCount, setThumbnailLocationCardCount] = useState(
    () => readStorageCardCount(THUMBNAIL_STORAGE_CARD_COUNT_KEY, 9)
  );
  const addStorageMenuRef = useRef(null);
  const adminAssetRequestSequenceRef = useRef(0);
  const adminUsersRequestSequenceRef = useRef(0);
  const adminDashboardRequestSequenceRef = useRef(0);
  const liveAssetsRequestSequenceRef = useRef(0);
  const adminAccountRequestSequenceRef = useRef(0);
  const [storageBrowseTarget, setStorageBrowseTarget] = useState("");
  const [storageBrowsePath, setStorageBrowsePath] = useState("");
  const [storageBrowseParentPath, setStorageBrowseParentPath] = useState("");
  const [storageBrowseRoots, setStorageBrowseRoots] = useState([]);
  const [storageBrowseDirectories, setStorageBrowseDirectories] = useState([]);
  const [storageBrowseLoading, setStorageBrowseLoading] = useState(false);
  const [storageBrowseError, setStorageBrowseError] = useState("");
  const [storageBrowseCreateOpen, setStorageBrowseCreateOpen] = useState(false);
  const [storageBrowseFolderName, setStorageBrowseFolderName] = useState("");
  const [storageBrowseCreating, setStorageBrowseCreating] = useState(false);
  const [databaseName, setDatabaseName] = useState("");
  const [databaseHost, setDatabaseHost] = useState("");
  const [databasePort, setDatabasePort] = useState(null);
  const [databaseDataDirectory, setDatabaseDataDirectory] = useState("");
  const [databaseDataDirectoryExists, setDatabaseDataDirectoryExists] = useState(false);
  const [databaseDataDirectorySource, setDatabaseDataDirectorySource] = useState("postgres");
  const [databaseBackupFolder, setDatabaseBackupFolder] = useState("");
  const [databaseBackupFolderExists, setDatabaseBackupFolderExists] = useState(false);
  const [databaseDataDirectorySizeBytes, setDatabaseDataDirectorySizeBytes] = useState(null);
  const [databaseDataDirectoryFreeBytes, setDatabaseDataDirectoryFreeBytes] = useState(null);
  const [databaseSizeBytes, setDatabaseSizeBytes] = useState(null);
  const [databaseBackupFolderSizeBytes, setDatabaseBackupFolderSizeBytes] = useState(null);
  const [databaseBackupFolderFreeBytes, setDatabaseBackupFolderFreeBytes] = useState(null);
  const [databaseDataDirectoryError, setDatabaseDataDirectoryError] = useState("");
  const [brandingLogoDirectoryDraft, setBrandingLogoDirectoryDraft] = useState("");
  const [brandingLogoStorageInfo, setBrandingLogoStorageInfo] = useState(null);
  const [brandingFileSort, setBrandingFileSort] = useState({ key: "", direction: "ascending" });
  const [brandingFileSearch, setBrandingFileSearch] = useState("");
  const [privacyPolicyImages, setPrivacyPolicyImages] = useState({ cardIconImage: "", updatedAt: null });
  const [brandingLogoStorageLoading, setBrandingLogoStorageLoading] = useState(false);
  const [brandingLogoStorageSaving, setBrandingLogoStorageSaving] = useState(false);
  const [brandingLogoStorageMessage, setBrandingLogoStorageMessage] = useState("");
  const [brandingLogoMigrationVisible, setBrandingLogoMigrationVisible] = useState(false);
  const [brandingLogoMigrationSaving, setBrandingLogoMigrationSaving] = useState(false);
  const [sitemapFilePath, setSitemapFilePath] = useState("");
  const [sitemapSettingsLoading, setSitemapSettingsLoading] = useState(false);
  const [sitemapSettingsSaving, setSitemapSettingsSaving] = useState(false);
  const [sitemapSettingsMessage, setSitemapSettingsMessage] = useState("");
  const [sitemapSettingsError, setSitemapSettingsError] = useState("");
  const [sitemapSettingsRetry, setSitemapSettingsRetry] = useState(0);
  const [redirectRules, setRedirectRules] = useState([]);
  const [redirectFrom, setRedirectFrom] = useState("");
  const [redirectTo, setRedirectTo] = useState("");
  const [redirectSearch, setRedirectSearch] = useState("");
  const [redirectSearchField, setRedirectSearchField] = useState("both");
  const [redirectDateSortOrder, setRedirectDateSortOrder] = useState(null);
  const [redirectCurrentPage, setRedirectCurrentPage] = useState(1);
  const [redirectRulesUpdatingIds, setRedirectRulesUpdatingIds] = useState(new Set());
  const [redirectRulesLoading, setRedirectRulesLoading] = useState(false);
  const [redirectRulesSaving, setRedirectRulesSaving] = useState(false);
  const [redirectRulesError, setRedirectRulesError] = useState("");

  useEffect(() => {
    if (!isAddStorageMenuOpen) return undefined;
    const closeMenuOnOutsideClick = (event) => {
      if (!addStorageMenuRef.current?.contains(event.target)) {
        setIsAddStorageMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", closeMenuOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeMenuOnOutsideClick);
  }, [isAddStorageMenuOpen]);
  const [databaseConnectionStatus, setDatabaseConnectionStatus] = useState("Connected");
  const [authStateVersion, setAuthStateVersion] = useState(0);
  const currentAuthToken = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
  const [users, setUsers] = useState([]);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminEmailDraft, setAdminEmailDraft] = useState("");
  const [adminEmailLoading, setAdminEmailLoading] = useState(false);
  const [adminEmailLoaded, setAdminEmailLoaded] = useState(false);
  const [adminEmailEditing, setAdminEmailEditing] = useState(false);
  const [adminEmailSaving, setAdminEmailSaving] = useState(false);
  const [adminEmailSendingOtp, setAdminEmailSendingOtp] = useState(false);
  const [adminEmailOtpSent, setAdminEmailOtpSent] = useState(false);
  const [adminEmailOtpCode, setAdminEmailOtpCode] = useState("");
  const [adminEmailVerificationToken, setAdminEmailVerificationToken] = useState("");
  const [adminEmailResendCountdown, setAdminEmailResendCountdown] = useState(0);
  const [adminEmailError, setAdminEmailError] = useState("");
  const [adminEmailMessage, setAdminEmailMessage] = useState("");
  const [adminEmailModalOpen, setAdminEmailModalOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  useEffect(() => {
    if (adminEmailResendCountdown <= 0) return undefined;
    const timer = window.setTimeout(
      () => setAdminEmailResendCountdown((seconds) => Math.max(0, seconds - 1)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [adminEmailResendCountdown]);

  const [customerSortConfig, setCustomerSortConfig] = useState({ key: "", direction: "ascending" });
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [customerCurrentPage, setCustomerCurrentPage] = useState(1);
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryError, setNewCategoryError] = useState("");
  const [newCollection, setNewCollection] = useState("");
  const [deleteWarning, setDeleteWarning] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [liveCurrentPage, setLiveCurrentPage] = useState(1);
  const [liveSearchQuery, setLiveSearchQuery] = useState("");
  const [liveCategoryFilter, setLiveCategoryFilter] = useState("");
  const [liveCollectionFilter, setLiveCollectionFilter] = useState("");
  const [liveTypeFilter, setLiveTypeFilter] = useState("");
  const [isLiveAssetSelectionMode, setIsLiveAssetSelectionMode] = useState(false);
  const [selectedLiveAssetIds, setSelectedLiveAssetIds] = useState(() => new Set());
  const [bulkLiveAssetAction, setBulkLiveAssetAction] = useState("");
  const [bulkAssetProgress, setBulkAssetProgress] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [hasSavedAssetDetails, setHasSavedAssetDetails] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", categoryPrimary: "", categorySecondary: "", collection: "", keywords: "", description: "", type: "", isFeatured: false, isTrending: false, isUpcoming: false, upcomingStartsAt: "" });
  const [upcomingDatePopoverOpen, setUpcomingDatePopoverOpen] = useState(false);
  const [upcomingTimePopoverOpen, setUpcomingTimePopoverOpen] = useState(false);
  const [upcomingCalendarMonth, setUpcomingCalendarMonth] = useState(() => new Date());
  const [editingUserId, setEditingUserId] = useState(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [deleteConfirmationUser, setDeleteConfirmationUser] = useState(null);
  const [userFilter, setUserFilter] = useState("all");
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [isUserSelectionMode, setIsUserSelectionMode] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState(() => new Set());
  const [bulkUserAction, setBulkUserAction] = useState("");
  const [contributorSearch, setContributorSearch] = useState("");
  const [taxFormSearch, setTaxFormSearch] = useState("");
  const [taxFormSortConfig, setTaxFormSortConfig] = useState({ key: "", direction: "ascending" });
  const [selectedContributor, setSelectedContributor] = useState(null);
  const [selectedTaxForm, setSelectedTaxForm] = useState(null);
  const [hoveredContributorId, setHoveredContributorId] = useState(null);
  const [loginSecurityUser, setLoginSecurityUser] = useState(null);
  const [loginSecurityDetails, setLoginSecurityDetails] = useState(null);
  const [loginSecurityLoading, setLoginSecurityLoading] = useState(false);
  const [loginSecurityUnlocking, setLoginSecurityUnlocking] = useState(false);
  const [loginSecurityResetting, setLoginSecurityResetting] = useState(false);
  const [isUserSaving, setIsUserSaving] = useState(false);

  const openLoginSecurityDetails = async (user) => {
    setLoginSecurityUser(user);
    setLoginSecurityDetails(null);
    setLoginSecurityLoading(true);
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/users/${user.id}/login-security`, {
        headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` }
      });
      setLoginSecurityDetails(response.data);
    } catch (error) {
      console.error("Failed to load login security details", error);
      toast.error(error.response?.data?.error || "Failed to load login attempt details.");
    } finally {
      setLoginSecurityLoading(false);
    }
  };

  const unlockLoginSecurityUser = async () => {
    if (!loginSecurityUser) return;
    setLoginSecurityUnlocking(true);
    try {
      await axios.post(`${API_BASE_URL}/admin/users/${loginSecurityUser.id}/login-security/unlock`, {}, {
        headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` }
      });
      toast.success("Login lock cleared. The account status was not changed.");
      await openLoginSecurityDetails(loginSecurityUser);
    } catch (error) {
      console.error("Failed to clear login lock", error);
      toast.error(error.response?.data?.error || "Failed to clear login lock.");
    } finally {
      setLoginSecurityUnlocking(false);
    }
  };

  const resetLoginSecurityCycle = async () => {
    if (!loginSecurityUser || !window.confirm(
      "Reset this user's login security cycle? This clears the current lock and monitoring period but keeps the audit history."
    )) return;
    setLoginSecurityResetting(true);
    try {
      await axios.post(`${API_BASE_URL}/admin/users/${loginSecurityUser.id}/login-security/reset-cycle`, {}, {
        headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` }
      });
      toast.success("Login security cycle reset. Audit history was preserved.");
      await openLoginSecurityDetails(loginSecurityUser);
      await fetchUsers();
    } catch (error) {
      console.error("Failed to reset login security cycle", error);
      toast.error(error.response?.data?.error || "Failed to reset login security cycle.");
    } finally {
      setLoginSecurityResetting(false);
    }
  };

  const syncContributorUrl = (username) => {
    if (typeof window === "undefined") return;

    const nextParams = new URLSearchParams(location.search || "");
    nextParams.set("tab", "contributordetails");

    if (username) {
      nextParams.set("username", username);
    } else {
      nextParams.delete("username");
    }

    const nextUrl = `${window.location.pathname}?${nextParams.toString()}`;
    window.history.pushState({}, "", nextUrl);
  };
  const [creditUserId, setCreditUserId] = useState("");
  const [creditAmount, setCreditAmount] = useState("");
  const [isAddingCredits, setIsAddingCredits] = useState(false);
  const [otpSettings, setOtpSettings] = useState({ default_recipient: "", bcc_recipients: "", login_subject: "Login OTP", registration_subject: "Account Verification OTP", recovery_subject: "Password Recovery OTP", login_body: "Hello {{full_name}},<br>Your login OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.", registration_body: "Hello {{full_name}},<br>Your account verification OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.", recovery_body: "Hello {{full_name}},<br>Your password recovery OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.", valid_minutes: "" });
  const [otpSettingsSaved, setOtpSettingsSaved] = useState(null);
  const [otpSettingsMessage, setOtpSettingsMessage] = useState("");
  const [otpSettingsSaving, setOtpSettingsSaving] = useState(false);
  const [otpSettingsModal, setOtpSettingsModal] = useState(null);
  const OTP_SETTINGS_MODAL_TITLES = { general: "Default OTP Delivery Settings", login: "Login OTP Settings", registration: "Registration OTP Settings", recovery: "Forgot Password OTP Settings" };
  const [userEditForm, setUserEditForm] = useState({ full_name: "", username: "", email: "", role: "", identity_number: "", credits: "", status: "", password: "", otp_enabled: true, custom_permissions: { bulk_upload: false } });
  const [viewingCategoryId, setViewingCategoryId] = useState(null);
  const [viewingCollectionId, setViewingCollectionId] = useState(null);
  const [showCategoryGrid, setShowCategoryGrid] = useState(false);
  const [showCollectionGrid, setShowCollectionGrid] = useState(false);
  const [brandingLogoFile, setBrandingLogoFile] = useState(null);
  const [brandingFaviconFile, setBrandingFaviconFile] = useState(null);
  const [brandingWatermarkLogoFile, setBrandingWatermarkLogoFile] = useState(null);
  const [brandingWatermarkFaviconFile, setBrandingWatermarkFaviconFile] = useState(null);
  const [profileIconCustomerFile, setProfileIconCustomerFile] = useState(null);
  const [profileIconContributorFile, setProfileIconContributorFile] = useState(null);
  const [profileIconAdminFile, setProfileIconAdminFile] = useState(null);
  const [heroBannerFile, setHeroBannerFile] = useState(null);
  const [customerBannerFile, setCustomerBannerFile] = useState(null);
  const [contributorBannerFile, setContributorBannerFile] = useState(null);
  const [customerBannerPreviewUrl, setCustomerBannerPreviewUrl] = useState("");
  const [contributorBannerPreviewUrl, setContributorBannerPreviewUrl] = useState("");
  const [brandingConfig, setBrandingConfig] = useState({});
  const [brandingMessage, setBrandingMessage] = useState("");
  const [heroBannerMessage, setHeroBannerMessage] = useState("");
  const [customerBannerMessage, setCustomerBannerMessage] = useState("");
  const [contributorBannerMessage, setContributorBannerMessage] = useState("");
  const [heroTextMessage, setHeroTextMessage] = useState("");
  const [brandingUploading, setBrandingUploading] = useState(false);
  const [heroBannerSaving, setHeroBannerSaving] = useState(false);
  const [customerBannerSaving, setCustomerBannerSaving] = useState(false);
  const [contributorBannerSaving, setContributorBannerSaving] = useState(false);
  const [customerBannerModal, setCustomerBannerModal] = useState(false);
  const [contributorBannerModal, setContributorBannerModal] = useState(false);
  const [heroTextSaving, setHeroTextSaving] = useState(false);
  const [heroBadge, setHeroBadge] = useState("");
  const [heroHeadingLine1, setHeroHeadingLine1] = useState("");
  const [heroHeadingLine2, setHeroHeadingLine2] = useState("");
  const [heroParagraph, setHeroParagraph] = useState("");
  const [topTab, setTopTab] = useState(TOP_TAB_DEFAULT);
  const [heroTextModal, setHeroTextModal] = useState(null);
  const heroBannerInputRef = useRef(null);
  const customerBannerInputRef = useRef(null);
  const contributorBannerInputRef = useRef(null);
  useEffect(() => {
    if (!customerBannerFile) {
      setCustomerBannerPreviewUrl("");
      return undefined;
    }

    const previewUrl = URL.createObjectURL(customerBannerFile);
    setCustomerBannerPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [customerBannerFile]);

  useEffect(() => {
    if (!contributorBannerFile) {
      setContributorBannerPreviewUrl("");
      return undefined;
    }

    const previewUrl = URL.createObjectURL(contributorBannerFile);
    setContributorBannerPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [contributorBannerFile]);

  const customerBannerImageUrl = customerBannerPreviewUrl ||
    (brandingConfig.customerBanner ? `${API_BASE_URL}${brandingConfig.customerBanner}` : "");
  const contributorBannerImageUrl = contributorBannerPreviewUrl ||
    (brandingConfig.contributorBanner ? `${API_BASE_URL}${brandingConfig.contributorBanner}` : "");
  const [editingCategoryInModal, setEditingCategoryInModal] = useState(null);
  const [editingCategoryNameInModal, setEditingCategoryNameInModal] = useState("");
  const [editingCollectionInModal, setEditingCollectionInModal] = useState(null);
  const [editingCollectionNameInModal, setEditingCollectionNameInModal] = useState("");
  const [selectedImageForStatus, setSelectedImageForStatus] = useState(null);
  const [selectedImageStatus, setSelectedImageStatus] = useState("approved");
  const [liveAssetIds, setLiveAssetIds] = useState(() => new Set());
  const [liveAssetsLoading, setLiveAssetsLoading] = useState(false);
  const [liveAssetsError, setLiveAssetsError] = useState("");
  const [liveAssetsExportStatus, setLiveAssetsExportStatus] = useState("");
  const [userExportStatus, setUserExportStatus] = useState("");
  const [selectedPaymentGateway, setSelectedPaymentGateway] = useState(null);
  const [paymentGatewayIdentifier, setPaymentGatewayIdentifier] = useState("");
  const [paymentGatewaySettings, setPaymentGatewaySettings] = useState({});
  const [paymentGatewaySaving, setPaymentGatewaySaving] = useState(false);
  const [paymentGatewayMessage, setPaymentGatewayMessage] = useState("");
  const [contributorCommission, setContributorCommission] = useState(0);
  const [commissionModalOpen, setCommissionModalOpen] = useState(false);
  const [commissionInput, setCommissionInput] = useState("0");
  const [isDarkMode, setIsDarkMode] = useState(() => typeof document !== "undefined" && document.body.classList.contains("dark-mode"));

    useEffect(() => {
      const savedCommission = Number(localStorage.getItem("contributorCommission") || "0");
      if (Number.isFinite(savedCommission) && savedCommission >= 0 && savedCommission <= 100) {
        setContributorCommission(savedCommission);
        setCommissionInput(String(savedCommission));
      }
    }, []);
  const PAYMENT_GATEWAY_OPTIONS = ["Development", "Google Pay", "Paytm", "Credit Card", "Stripe", "PayPal", "Razorpay", "Cashfree"];
  const [paymentGatewayOptions, setPaymentGatewayOptions] = useState(PAYMENT_GATEWAY_OPTIONS);
  const SOCIAL_LINKS_STORAGE_KEY = "footer-social-links";
  const SOCIAL_LINKS_EVENT = "footer-social-links-changed";
  const DEFAULT_SOCIAL_LINKS = [
    { platform: "twitter", url: "https://twitter.com" },
    { platform: "instagram", url: "https://instagram.com" },
    { platform: "facebook", url: "https://facebook.com" },
    { platform: "", url: "" },
    { platform: "", url: "" }
  ];
  const SOCIAL_LINK_OPTIONS = [
    { value: "", label: "Select platform" },
    { value: "twitter", label: "Twitter" },
    { value: "instagram", label: "Instagram" },
    { value: "facebook", label: "Facebook" },
    { value: "linkedin", label: "LinkedIn" },
    { value: "youtube", label: "YouTube" },
    { value: "pinterest", label: "Pinterest" },
    { value: "tiktok", label: "TikTok" },
    { value: "snapchat", label: "Snapchat" },
    { value: "reddit", label: "Reddit" },
    { value: "telegram", label: "Telegram" },
    { value: "discord", label: "Discord" },
    { value: "github", label: "GitHub" },
    { value: "dribbble", label: "Dribbble" },
    { value: "behance", label: "Behance" },
    { value: "medium", label: "Medium" },
    { value: "mastodon", label: "Mastodon" },
    { value: "x", label: "X" }
  ];
  const resolveEnabledPaymentGateways = (settings = {}) => {
    const normalizedSettings = settings && typeof settings === "object" ? settings : {};
    const explicitGateways = Array.isArray(normalizedSettings.enabledGateways)
      ? normalizedSettings.enabledGateways
      : [];

    const inferredGateways = Array.isArray(normalizedSettings.enabledGateways)
      ? []
      : Object.values(normalizedSettings)
        .filter((value) => value && typeof value === "object" && value.gateway)
        .map((value) => String(value.gateway).trim())
        .filter(Boolean);

    return [...new Set([...explicitGateways, ...inferredGateways].map((gateway) => String(gateway).trim()).filter(Boolean))];
  };

  const [enabledPaymentGateways, setEnabledPaymentGateways] = useState([]);

  // Handle token from URL query parameter (for testing/debugging)
  useEffect(() => {
    const queryToken = new URLSearchParams(location.search).get("token");
    if (queryToken && typeof window !== "undefined") {
      localStorage.setItem("token", queryToken);
      // Remove token from URL to clean up
      const newUrl = window.location.pathname + '?tab=' + tabParam;
      window.history.replaceState({}, document.title, newUrl);
    }
  }, []);

  useEffect(() => {
    const fetchPaymentGateways = async () => {
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const res = await axios.get(`${API_BASE_URL}/admin/payment-settings`, {
          skipGlobalLoading: true,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        setPaymentGatewaySettings(res.data && typeof res.data === "object" ? res.data : {});
        const deletedGateways = Array.isArray(res.data?.deletedGateways) ? res.data.deletedGateways : [];
        setPaymentGatewayOptions(PAYMENT_GATEWAY_OPTIONS.filter((gateway) => !deletedGateways.some((deletedGateway) => String(deletedGateway).toLowerCase() === gateway.toLowerCase())));
        setEnabledPaymentGateways(resolveEnabledPaymentGateways(res.data || {}));
      } catch (err) {
        console.error("Failed to load payment gateways from backend", err);
        setPaymentGatewaySettings({});
        setPaymentGatewayOptions(PAYMENT_GATEWAY_OPTIONS);
        setEnabledPaymentGateways([]);
      }
    };

    fetchPaymentGateways();
    const intervalId = setInterval(fetchPaymentGateways, 5000);
    const onFocus = () => fetchPaymentGateways();
    const onGatewayUpdated = () => fetchPaymentGateways();
    window.addEventListener("focus", onFocus);
    window.addEventListener("payment-gateways-updated", onGatewayUpdated);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("payment-gateways-updated", onGatewayUpdated);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onAssetCollectionRefresh = () => fetchCollections();
    const onAuthChanged = () => setAuthStateVersion((value) => value + 1);
    window.addEventListener("asset-refresh", onAssetCollectionRefresh);
    window.addEventListener("asset-updated", onAssetCollectionRefresh);
    window.addEventListener("asset-collections-updated", onAssetCollectionRefresh);
    window.addEventListener("home-assets-refresh", onAssetCollectionRefresh);
    window.addEventListener("auth-changed", onAuthChanged);
    return () => {
      window.removeEventListener("asset-refresh", onAssetCollectionRefresh);
      window.removeEventListener("asset-updated", onAssetCollectionRefresh);
      window.removeEventListener("asset-collections-updated", onAssetCollectionRefresh);
      window.removeEventListener("home-assets-refresh", onAssetCollectionRefresh);
      window.removeEventListener("auth-changed", onAuthChanged);
    };
  }, []);

  useEffect(() => {
    const syncTheme = () => setIsDarkMode(typeof document !== "undefined" && document.body.classList.contains("dark-mode"));
    syncTheme();
    if (typeof document !== "undefined") {
      const observer = new MutationObserver(syncTheme);
      observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
      return () => observer.disconnect();
    }
  }, []);

  const isControlsTab = tabParam === "controls";
  const isAdminDashboardTab = tabParam === "admin_dashboard";
  const isStartupAdminDashboard = String(localStorage.getItem("userRole") || "").trim().toLowerCase() === "admin" &&
    (
      ["/dashboard", "/customer"].includes(location.pathname) ||
      (location.pathname === adminBasePath && isAdminDashboardTab)
    );
  const isBackupTab = tabParam === "backup";
  const isRestoreTab = tabParam === "restore";
  const isEmptyAdminBodyTab = tabParam === "restore";
  const isLiveAssetsTab = tabParam === "live-assets";
  const isRejectedAssetsView = !tabParam && statusFilter === "rejected";
  const isPendingAssetsView = !tabParam && statusFilter === "pending";
  const isApprovedAssetsView = !tabParam && statusFilter === "approved";
  const isReviewedAssetsView = !tabParam && statusFilter === "reviewed";
  const isAllAssetsView = !tabParam && statusFilter === "all";
  const isBulkAssetSelectionView = isLiveAssetsTab || isRejectedAssetsView || isPendingAssetsView || isApprovedAssetsView;
  const isUsersTab = tabParam === "users";
  const isContributorDetailsTab = tabParam === "contributordetails";
  const isTaxFormsTab = tabParam === "taxforms";
  const isControlsTaxFormsTab = tabParam === "controls_taxforms";
  const isControlsDatabaseTab = tabParam === "controls_database";
  const isControlsAssetsTab = tabParam === "controls_assets";
  const isThumbnailGenerationNewSettingsTab = tabParam === "controls/thumbnailgeneration_newsettings";
  const isThumbnailGenerationExistingSettingsTab = tabParam === "controls/thumbnailgeneration_existingsettings";
  const isThumbnailGenerationSettingsTab = isThumbnailGenerationNewSettingsTab || isThumbnailGenerationExistingSettingsTab;
  const isRedirectionLinksTab = tabParam === "controls/redirection_links";
  const isLinksTab = tabParam === "links";
  const isSitemapTab = tabParam === "sitemap";
  const isCustomerDetailsTab = tabParam === "customerdetails";
  useEffect(() => {
    if (!isControlsTab) return undefined;
    let active = true;
    axios.get(`${API_BASE_URL}/admin/thumbnail-generation-settings`, {
      headers: currentAuthToken ? { Authorization: `Bearer ${currentAuthToken}` } : {},
    })
      .then((response) => {
        if (active && response.data?.active) setThumbnailGenerationSettings(response.data.active);
      })
      .catch((error) => {
        console.error("Failed to load active thumbnail generation settings", error);
      });
    return () => { active = false; };
  }, [isControlsTab, currentAuthToken, authStateVersion]);
  const normalizeSitemapDirectoryPath = (value) => {
    const sitemapPath = String(value || "").trim().replace(/[\\/]+$/, "");
    return sitemapPath.replace(/([\\/])sitemap\.xml$/i, "") || (sitemapPath ? "/" : "");
  };

  useEffect(() => {
    if (!isSitemapTab) return undefined;

    let active = true;
    setSitemapSettingsLoading(true);
    setSitemapSettingsMessage("");
    setSitemapSettingsError("");
    axios.get(`${API_BASE_URL}/admin/sitemap-settings`, { headers: buildAuthHeaders() })
      .then((response) => {
        if (active) setSitemapFilePath(normalizeSitemapDirectoryPath(response.data?.path));
      })
      .catch((error) => {
        if (!active) return;
        console.error("Failed to load sitemap path", error);
        setSitemapSettingsError(error.response?.data?.error || "Unable to load the sitemap path.");
      })
      .finally(() => {
        if (active) setSitemapSettingsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isSitemapTab, sitemapSettingsRetry]);

  useEffect(() => {
    if (!isRedirectionLinksTab && !isControlsTab) return undefined;
    let active = true;
    setRedirectRulesLoading(true);
    setRedirectRulesError("");
    axios.get(`${API_BASE_URL}/admin/redirect-rules`, { headers: buildAuthHeaders() })
      .then((response) => {
        if (!Array.isArray(response.data)) throw new Error("Redirect rules response was invalid.");
        if (active) setRedirectRules(response.data);
      })
      .catch((error) => {
        console.error("Failed to load redirect rules", error);
        if (active) setRedirectRulesError(error.response?.data?.error || "Unable to load redirect rules.");
      })
      .finally(() => {
        if (active) setRedirectRulesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isRedirectionLinksTab, isControlsTab, authStateVersion]);

  const saveRedirectRule = async (event) => {
    event.preventDefault();
    setRedirectRulesSaving(true);
    setRedirectRulesError("");
    const rawRedirectFrom = String(redirectFrom || "").trim();
    let normalizedRedirectFrom = rawRedirectFrom;
    if (/^https?:\/\//i.test(rawRedirectFrom)) {
      try {
        const parsedRedirectFrom = new URL(rawRedirectFrom);
        if (typeof window !== "undefined" && parsedRedirectFrom.origin === window.location.origin && !parsedRedirectFrom.hash) {
          normalizedRedirectFrom = `${parsedRedirectFrom.pathname || "/"}${parsedRedirectFrom.search}`;
        }
      } catch (_error) {
        // Let the backend return the standard validation message for malformed URLs.
      }
    }
    try {
      const response = await axios.post(
        `${API_BASE_URL}/admin/redirect-rules`,
        { redirect_from: normalizedRedirectFrom, redirect_to: redirectTo },
        { headers: buildAuthHeaders() }
      );
      setRedirectRules((current) => [...current, response.data]);
      setRedirectFrom("");
      setRedirectTo("");
      toast.success("Redirect rule saved.");
    } catch (error) {
      console.error("Failed to save redirect rule", error);
      setRedirectRulesError(error.response?.data?.error || "Unable to save redirect rule.");
    } finally {
      setRedirectRulesSaving(false);
    }
  };

  const deleteRedirectRule = async (id) => {
    try {
      await axios.delete(`${API_BASE_URL}/admin/redirect-rules/${id}`, { headers: buildAuthHeaders() });
      setRedirectRules((current) => current.filter((rule) => rule.id !== id));
      toast.success("Redirect rule deleted.");
    } catch (error) {
      console.error("Failed to delete redirect rule", error);
      setRedirectRulesError(error.response?.data?.error || "Unable to delete redirect rule.");
    }
  };

  const toggleRedirectRule = async (rule) => {
    const enabled = rule.enabled === false;
    setRedirectRulesUpdatingIds((current) => new Set(current).add(rule.id));
    setRedirectRulesError("");
    try {
      await axios.put(
        `${API_BASE_URL}/admin/redirect-rules/${rule.id}/enabled`,
        { enabled },
        { headers: buildAuthHeaders() }
      );
      setRedirectRules((current) => current.map((item) => (
        item.id === rule.id ? { ...item, enabled } : item
      )));
      toast.success(`Redirect ${enabled ? "enabled" : "disabled"}.`);
    } catch (error) {
      console.error("Failed to update redirect rule status", error);
      setRedirectRulesError(error.response?.data?.error || "Unable to update redirect rule status.");
    } finally {
      setRedirectRulesUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(rule.id);
        return next;
      });
    }
  };

  const normalizedRedirectSearch = String(redirectSearch || "").trim().toLowerCase();
  const activeRedirectRulesCount = redirectRules.filter((rule) => rule.enabled !== false).length;
  const disabledRedirectRulesCount = redirectRules.filter((rule) => rule.enabled === false).length;
  const filteredRedirectRules = redirectRules.filter((rule) => {
    if (!normalizedRedirectSearch) return true;
    const matchesFrom = String(rule.redirect_from || "").toLowerCase().includes(normalizedRedirectSearch);
    const matchesTo = String(rule.redirect_to || "").toLowerCase().includes(normalizedRedirectSearch);
    if (redirectSearchField === "from") return matchesFrom;
    if (redirectSearchField === "to") return matchesTo;
    return matchesFrom || matchesTo;
  });
  const sortedRedirectRules = redirectDateSortOrder
    ? [...filteredRedirectRules].sort((first, second) => {
        const firstDate = new Date(first.created_at || "").getTime();
        const secondDate = new Date(second.created_at || "").getTime();
        const firstValid = Number.isFinite(firstDate);
        const secondValid = Number.isFinite(secondDate);
        if (!firstValid && !secondValid) return 0;
        if (!firstValid) return 1;
        if (!secondValid) return -1;
        return redirectDateSortOrder === "ascending"
          ? firstDate - secondDate
          : secondDate - firstDate;
      })
    : filteredRedirectRules;
  const redirectPageSize = 20;
  const redirectTotalPages = Math.max(1, Math.ceil(sortedRedirectRules.length / redirectPageSize));
  const paginatedRedirectRules = sortedRedirectRules.slice(
    (redirectCurrentPage - 1) * redirectPageSize,
    redirectCurrentPage * redirectPageSize
  );

  useEffect(() => {
    if (redirectCurrentPage > redirectTotalPages) {
      setRedirectCurrentPage(redirectTotalPages);
    }
  }, [redirectCurrentPage, redirectTotalPages]);

  useEffect(() => {
    setSelectedLiveAssetIds(new Set());
  }, [currentPage, liveCurrentPage, statusFilter, tabParam]);

  useEffect(() => {
    setIsLiveAssetSelectionMode(false);
  }, [statusFilter, tabParam]);

  useEffect(() => {
    setIsUserSelectionMode(false);
    setSelectedUserIds(new Set());
  }, [userFilter, userSearchQuery, tabParam]);

  useEffect(() => {
    if (!isControlsAssetsTab) return undefined;

    let active = true;
    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    axios.get(`${API_BASE_URL}/admin/assets/location?assetCardCount=${assetLocationCardCount}&thumbnailCardCount=${thumbnailLocationCardCount}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then((response) => {
      if (!active) return;
      setUploadFolderPath(String(response.data?.uploadFolderPath || ""));
      setUploadFolderSizeBytes(Number(response.data?.folderSizeBytes || 0));
      setThumbnailFolderPath(String(response.data?.thumbnailFolderPath || ""));
      setThumbnailFolderSizeBytes(Number(response.data?.thumbnailFolderSizeBytes || 0));
      setDriveFreeBytes(Number(response.data?.driveFreeBytes || 0));
      if (response.data?.connections) {
        setStorageConnections({
          assets: response.data.connections.assets !== false,
          thumbnails: response.data.connections.thumbnails !== false,
        });
      }
      if (response.data?.cardConnections) {
        setStorageCardConnections(response.data.cardConnections);
      }
      const connections = response.data?.connections;
      if (connections) {
        const assetLocations = Array.isArray(response.data?.assetLocations)
          ? response.data.assetLocations
          : Array.isArray(connections.assetLocations) ? connections.assetLocations : [];
        const thumbnailLocations = Array.isArray(response.data?.thumbnailLocations)
          ? response.data.thumbnailLocations
          : Array.isArray(connections.thumbnailLocations) ? connections.thumbnailLocations : [];
        setAssetStorageLocations(assetLocations);
        setThumbnailStorageLocations(thumbnailLocations);
        setDefaultAssetLocationId(connections.defaultAssetLocationId || assetLocations[0]?.id || "");
        setDefaultThumbnailLocationId(connections.defaultThumbnailLocationId || thumbnailLocations[0]?.id || "");
        setAssetLocationCardCount((count) => Math.max(
          Number.isInteger(response.data?.cardCounts?.assets) ? response.data.cardCounts.assets : count,
          assetLocations.length
        ));
        setThumbnailLocationCardCount((count) => Math.max(
          Number.isInteger(response.data?.cardCounts?.thumbnails) ? response.data.cardCounts.thumbnails : count,
          thumbnailLocations.length
        ));
        if (Number.isInteger(response.data?.cardCounts?.assets)) {
          window.localStorage.setItem(ASSET_STORAGE_CARD_COUNT_KEY, String(Math.max(response.data.cardCounts.assets, assetLocations.length)));
        }
        if (Number.isInteger(response.data?.cardCounts?.thumbnails)) {
          window.localStorage.setItem(THUMBNAIL_STORAGE_CARD_COUNT_KEY, String(Math.max(response.data.cardCounts.thumbnails, thumbnailLocations.length)));
        }
      }
      setUploadFolderPathError("");
    }).catch(() => {
      if (!active) return;
      setUploadFolderPath("");
      setUploadFolderSizeBytes(null);
      setThumbnailFolderPath("");
      setThumbnailFolderSizeBytes(null);
      setDriveFreeBytes(null);
      setUploadFolderPathError("Unable to load the upload folder path.");
    });

    return () => {
      active = false;
    };
  }, [isControlsAssetsTab]);

  const toggleStorageConnection = async (storage) => {
    const nextValue = !storageConnections[storage];
    setStorageConnectionSaving(storage);
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/assets/connections`,
        { [storage]: nextValue },
        { headers: getAuthHeaders() }
      );
      setStorageConnections(response.data.connections);
      const storageLabel = storage === "assets" ? "Assets" : "Thumbnails";
      if (nextValue) {
        toast.success(`${storageLabel} storage connected.`);
      } else {
        toast.error(`${storageLabel} storage disconnected.`);
      }
    } catch (error) {
      console.error("Failed to update storage connection", error);
      toast.error(error.response?.data?.error || "Unable to update storage connection.");
    } finally {
      setStorageConnectionSaving("");
    }
  };

  const isStorageCardConnected = (storage, locationNumber) => {
    const cardStatus = storageCardConnections[storage]?.[String(locationNumber)];
    if (typeof cardStatus === "boolean") return cardStatus;
    if (locationNumber === 1) return storageConnections[storage];
    const locations = storage === "assets" ? assetStorageLocations : thumbnailStorageLocations;
    return locations[locationNumber - 1] ? storageConnections[storage] : false;
  };

  const toggleStorageCardConnection = async (storage, locationNumber) => {
    const nextValue = !isStorageCardConnected(storage, locationNumber);
    const connectionKey = `${storage}-${locationNumber}`;
    setStorageCardConnectionSaving(connectionKey);
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/assets/card-connections`,
        { storage, locationNumber, connected: nextValue },
        { headers: getAuthHeaders() }
      );
      setStorageCardConnections(response.data.cardConnections);
      const storageLabel = storage === "assets" ? "Assets" : "Thumbnails";
      const cardLabel = `${storageLabel} (${locationNumber})`;
      if (nextValue) {
        toast.success(`${cardLabel} marked connected.`);
      } else {
        toast.success(`${cardLabel} marked disconnected.`);
      }
    } catch (error) {
      console.error("Failed to update storage-card connection", error);
      toast.error(error.response?.data?.error || "Unable to update storage-card connection.");
    } finally {
      setStorageCardConnectionSaving("");
    }
  };

  const renderStorageCardConnectionToggle = (storage, locationNumber) => {
    const connected = isStorageCardConnected(storage, locationNumber);
    const connectionKey = `${storage}-${locationNumber}`;
    const saving = storageCardConnectionSaving === connectionKey;
    const label = storage === "assets" ? "Assets" : "Thumbnails";
    return (
      <button
        type="button"
        aria-pressed={connected}
        aria-label={`${connected ? "Disconnect" : "Connect"} ${label} (${locationNumber})`}
        disabled={Boolean(storageCardConnectionSaving)}
        onClick={() => toggleStorageCardConnection(storage, locationNumber)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          width: "100%",
          padding: "10px 12px",
          borderRadius: "10px",
          border: isDarkMode ? "1px solid #334155" : "1px solid #cbd5e1",
          background: isDarkMode ? "#0f172a" : "rgba(255,255,255,0.82)",
          color: isDarkMode ? "#f8fafc" : "#0f172a",
          fontWeight: 700,
          cursor: storageCardConnectionSaving ? "wait" : "pointer",
        }}
      >
        <span>{saving ? "Saving..." : connected ? "Connected" : "Disconnected"}</span>
        <span
          aria-hidden="true"
          style={{
            position: "relative",
            display: "inline-block",
            width: "34px",
            height: "20px",
            borderRadius: "999px",
            background: connected ? "#16a34a" : (isDarkMode ? "#64748b" : "#cbd5e1"),
            transition: "background 0.18s ease",
          }}
        >
          <span style={{
            position: "absolute",
            top: "2px",
            left: connected ? "16px" : "2px",
            width: "16px",
            height: "16px",
            borderRadius: "50%",
            background: "#fff",
            boxShadow: "0 1px 3px rgba(15,23,42,0.3)",
            transition: "left 0.18s ease",
          }} />
        </span>
      </button>
    );
  };

  const refreshStorageLocationDetails = async () => {
    const response = await axios.get(`${API_BASE_URL}/admin/assets/location`, {
      headers: getAuthHeaders(),
    });
    const connections = response.data?.connections || {};
    const assetLocations = response.data?.assetLocations || connections.assetLocations || [];
    const thumbnailLocations = response.data?.thumbnailLocations || connections.thumbnailLocations || [];
    setAssetStorageLocations(assetLocations);
    setThumbnailStorageLocations(thumbnailLocations);
    if (Number.isInteger(response.data?.cardCounts?.assets)) {
      setAssetLocationCardCount(Math.max(response.data.cardCounts.assets, assetLocations.length));
      window.localStorage.setItem(ASSET_STORAGE_CARD_COUNT_KEY, String(Math.max(response.data.cardCounts.assets, assetLocations.length)));
    }
    if (Number.isInteger(response.data?.cardCounts?.thumbnails)) {
      setThumbnailLocationCardCount(Math.max(response.data.cardCounts.thumbnails, thumbnailLocations.length));
      window.localStorage.setItem(THUMBNAIL_STORAGE_CARD_COUNT_KEY, String(Math.max(response.data.cardCounts.thumbnails, thumbnailLocations.length)));
    }
    setDefaultAssetLocationId(connections.defaultAssetLocationId || assetLocations[0]?.id || "");
    setDefaultThumbnailLocationId(connections.defaultThumbnailLocationId || thumbnailLocations[0]?.id || "");
    setUploadFolderPath(String(response.data?.uploadFolderPath || ""));
    setThumbnailFolderPath(String(response.data?.thumbnailFolderPath || ""));
    setUploadFolderSizeBytes(Number(response.data?.folderSizeBytes || 0));
    setThumbnailFolderSizeBytes(Number(response.data?.thumbnailFolderSizeBytes || 0));
    setDriveFreeBytes(Number(response.data?.driveFreeBytes || 0));
    if (response.data?.cardConnections) setStorageCardConnections(response.data.cardConnections);
  };

  const setDefaultStorageLocation = async (type, locationId) => {
    setStorageLocationsSaving(true);
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/assets/locations/default`,
        { type, locationId },
        { headers: getAuthHeaders() }
      );
      const connections = response.data?.connections || {};
      setAssetStorageLocations(connections.assetLocations || []);
      setThumbnailStorageLocations(connections.thumbnailLocations || []);
      setDefaultAssetLocationId(connections.defaultAssetLocationId || "");
      setDefaultThumbnailLocationId(connections.defaultThumbnailLocationId || "");
      await refreshStorageLocationDetails();
      toast.success(`${type === "assets" ? "Assets" : "Thumbnails"} default location selected for new uploads.`);
      if (response.data?.backgroundQueueReady === false) {
        toast.error("Default was selected, but background thumbnail processing could not start.");
      }
    } catch (error) {
      console.error("Failed to set default storage location", error);
      toast.error(error.response?.data?.error || "Unable to set the default storage location.");
    } finally {
      setStorageLocationsSaving(false);
    }
  };

  const deleteStorageLocationCard = async (type, locationNumber) => {
    const locations = type === "assets" ? assetStorageLocations : thumbnailStorageLocations;
    const location = locations[locationNumber - 1];
    const count = type === "assets" ? assetLocationCardCount : thumbnailLocationCardCount;
    const countKey = type === "assets" ? ASSET_STORAGE_CARD_COUNT_KEY : THUMBNAIL_STORAGE_CARD_COUNT_KEY;
    const setCount = type === "assets" ? setAssetLocationCardCount : setThumbnailLocationCardCount;
    const label = type === "assets" ? "Assets" : "Thumbnails";
    setStorageLocationsSaving(true);
    try {
      const response = await axios.delete(`${API_BASE_URL}/admin/assets/locations`, {
        data: { type, locationId: location?.id || null, locationNumber },
        headers: getAuthHeaders(),
      });
      if (response.data?.cardConnections) setStorageCardConnections(response.data.cardConnections);
      await refreshStorageLocationDetails();
      const remainingLocationCount = (type === "assets"
        ? response.data?.connections?.assetLocations
        : response.data?.connections?.thumbnailLocations)?.length || 1;
      const countValue = type === "assets" ? response.data?.cardCounts?.assets : response.data?.cardCounts?.thumbnails;
      const nextCount = Number.isInteger(countValue)
        ? Math.max(countValue, remainingLocationCount)
        : Math.max(1, Math.max(count - 1, remainingLocationCount));
      setCount(nextCount);
      window.localStorage.setItem(countKey, String(nextCount));
      toast.success(`${label} (${locationNumber}) card deleted.`);
    } catch (error) {
      console.error(`Failed to delete ${label.toLowerCase()} storage card`, error);
      toast.error(error.response?.data?.error || `Unable to delete ${label.toLowerCase()} storage card.`);
    } finally {
      setStorageLocationsSaving(false);
    }
  };

  const addStorageLocationCard = async (type) => {
    const isAssets = type === "assets";
    const currentCount = isAssets ? assetLocationCardCount : thumbnailLocationCardCount;
    const maximum = isAssets ? 99 : 9;
    const countKey = isAssets ? ASSET_STORAGE_CARD_COUNT_KEY : THUMBNAIL_STORAGE_CARD_COUNT_KEY;
    const setCount = isAssets ? setAssetLocationCardCount : setThumbnailLocationCardCount;
    if (currentCount >= maximum) return;

    setStorageLocationsSaving(true);
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/assets/card-counts`,
        { type, count: currentCount + 1 },
        { headers: getAuthHeaders() }
      );
      const savedCount = isAssets ? response.data?.cardCounts?.assets : response.data?.cardCounts?.thumbnails;
      if (!Number.isInteger(savedCount) || savedCount !== currentCount + 1) {
        throw new Error("The server did not confirm the new storage-card count.");
      }
      setCount(savedCount);
      window.localStorage.setItem(countKey, String(savedCount));
    } catch (error) {
      console.error(`Failed to add ${type} storage card`, error);
      toast.error(error.response?.data?.error || `Unable to add ${type} storage card.`);
    } finally {
      setStorageLocationsSaving(false);
    }
  };

  const renderStorageLocationDefaultButton = (type, locationNumber) => {
    const locations = type === "assets" ? assetStorageLocations : thumbnailStorageLocations;
    const location = locations[locationNumber - 1];
    const isDefault = location && location.id === (
      type === "assets" ? defaultAssetLocationId : defaultThumbnailLocationId
    );
    if (isDefault) {
      return (
        <span
          className="storage-location-active-indicator"
          role="status"
          aria-label={`${type === "assets" ? "Assets" : "Thumbnails"} (${locationNumber}) active default`}
        >
          <span aria-hidden="true" className="storage-location-active-dot" />
          Active
        </span>
      );
    }
    return (
      <button
        type="button"
        className="storage-location-default-button storage-location-action-button"
        aria-label={`Default ${type === "assets" ? "Assets" : "Thumbnails"} (${locationNumber})`}
        aria-pressed={Boolean(isDefault)}
        disabled={!location || storageLocationsSaving}
        title={!location ? "Choose a folder before making this the default." : "Use this location for new uploads"}
        onClick={() => location && setDefaultStorageLocation(type, location.id)}
        style={{ background: type === "assets" ? (isDarkMode ? "#134e4a" : "#ccfbf1") : (isDarkMode ? "#3b246b" : "#ede9fe"), borderColor: type === "assets" ? (isDarkMode ? "#115e59" : "#99f6e4") : (isDarkMode ? "#5b21b6" : "#ddd6fe"), color: type === "assets" ? (isDarkMode ? "#99f6e4" : "#0f766e") : (isDarkMode ? "#ddd6fe" : "#6d28d9"), cursor: !location || storageLocationsSaving ? "default" : "pointer" }}
      >
        Default
      </button>
    );
  };

  const selectStorageBrowserFolder = () => {
    if (storageBrowseTarget === "sitemap") {
      setSitemapFilePath(storageBrowsePath);
      setSitemapSettingsMessage("");
      setSitemapSettingsError("");
    } else if (storageBrowseTarget === "branding-logo") {
      setBrandingLogoDirectoryDraft(storageBrowsePath);
      setBrandingLogoStorageMessage("");
    } else {
      const setter = storageBrowseTarget === "assets" ? setAssetLocationDraft : setThumbnailLocationDraft;
      setter(storageBrowsePath);
      setStorageLocationMessage("");
    }
    setStorageBrowseTarget("");
  };

  const openStorageFolderBrowser = async (target) => {
    setStorageBrowseTarget(target);
    setStorageBrowsePath("");
    setStorageBrowseParentPath("");
    setStorageBrowseDirectories([]);
    setStorageBrowseRoots([]);
    setStorageBrowseError("");
    setStorageBrowseCreateOpen(false);
    setStorageBrowseFolderName("");
    setStorageBrowseLoading(true);
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/assets/folder-browser`, {
        headers: getAuthHeaders(),
      });
      setStorageBrowseRoots(Array.isArray(response.data?.roots) ? response.data.roots : []);
    } catch (error) {
      console.error("Failed to load storage folders", error);
      setStorageBrowseError(error.response?.data?.error || "Unable to load storage folders.");
    } finally {
      setStorageBrowseLoading(false);
    }
  };

  const browseStorageDirectory = async (directoryPath) => {
    setStorageBrowseLoading(true);
    setStorageBrowseError("");
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/assets/folder-browser`, {
        params: { path: directoryPath },
        headers: getAuthHeaders(),
      });
      setStorageBrowsePath(String(response.data?.path || directoryPath));
      setStorageBrowseParentPath(String(response.data?.parentPath || ""));
      setStorageBrowseDirectories(Array.isArray(response.data?.directories) ? response.data.directories : []);
    } catch (error) {
      console.error("Failed to open storage folder", error);
      setStorageBrowseError(error.response?.data?.error || "Unable to open this folder.");
    } finally {
      setStorageBrowseLoading(false);
    }
  };

  const createStorageFolder = async (event) => {
    event.preventDefault();
    const name = storageBrowseFolderName.trim();
    if (!name || !storageBrowsePath) return;

    setStorageBrowseCreating(true);
    setStorageBrowseError("");
    try {
      const response = await axios.post(
        `${API_BASE_URL}/admin/assets/folder-browser`,
        { path: storageBrowsePath, name },
        { headers: getAuthHeaders() }
      );
      setStorageBrowseCreateOpen(false);
      setStorageBrowseFolderName("");
      await browseStorageDirectory(response.data?.path || storageBrowsePath);
    } catch (error) {
      console.error("Failed to create storage folder", error);
      setStorageBrowseError(error.response?.data?.error || "Unable to create storage folder.");
    } finally {
      setStorageBrowseCreating(false);
    }
  };

  const renderStorageFolderBrowser = () => storageBrowseTarget && (
    <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setStorageBrowseTarget(""); }} style={{ position: "fixed", inset: 0, zIndex: 10001, display: "grid", placeItems: "center", padding: "20px", background: "rgba(15,23,42,0.58)" }}>
      <section className="assets-storage-folder-dialog" role="dialog" aria-modal="true" aria-labelledby="storage-browser-title" style={{ display: "grid", gridTemplateRows: "auto auto minmax(0, 1fr)", gap: "14px", width: "min(680px, 100%)", height: "min(640px, calc(100vh - 40px))", maxHeight: "calc(100vh - 40px)", minHeight: 0, overflow: "hidden", padding: "22px", borderRadius: "16px", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#0f172a", boxShadow: "0 24px 70px rgba(0,0,0,0.35)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
          <div>
            <h3 id="storage-browser-title" style={{ margin: 0 }}>Browse {storageBrowseTarget.includes("assets") ? "Assets" : storageBrowseTarget === "sitemap" ? "Sitemap" : storageBrowseTarget === "branding-logo" ? "Brand logo" : "Thumbnails"} folders</h3>
            <p style={{ margin: "6px 0 0", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.8rem", overflowWrap: "anywhere" }}>{storageBrowsePath || "Choose a mounted storage location"}</p>
          </div>
          <button type="button" onClick={() => setStorageBrowseTarget("")} style={{ padding: "7px 11px", border: 0, borderRadius: "7px", background: isDarkMode ? "#334155" : "#e2e8f0", color: "inherit", cursor: "pointer" }}>Close</button>
        </div>
        {storageBrowseError ? <p role="alert" style={{ margin: 0, color: "#dc2626" }}>{storageBrowseError}</p> : null}
        <div style={{ display: "grid", gap: "10px" }}>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {storageBrowsePath ? <button type="button" onClick={() => storageBrowseParentPath ? browseStorageDirectory(storageBrowseParentPath) : (setStorageBrowsePath(""), setStorageBrowseParentPath(""), setStorageBrowseDirectories([]))} disabled={storageBrowseLoading || storageBrowseCreating} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: isDarkMode ? "#334155" : "#e2e8f0", color: "inherit", cursor: "pointer" }}>↑ Up</button> : null}
            {storageBrowsePath ? <button type="button" onClick={selectStorageBrowserFolder} disabled={storageBrowseLoading || storageBrowseCreating || (storageBrowseTarget === "sitemap" ? sitemapSettingsSaving : storageBrowseTarget === "branding-logo" ? brandingLogoStorageSaving : storageLocationsSaving)} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: "#2563eb", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Use this folder</button> : null}
            {storageBrowsePath ? <button type="button" onClick={() => { setStorageBrowseCreateOpen((open) => !open); setStorageBrowseFolderName(""); setStorageBrowseError(""); }} disabled={storageBrowseLoading || storageBrowseCreating} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{storageBrowseCreateOpen ? "Cancel" : "New folder"}</button> : null}
          </div>
          {storageBrowseCreateOpen ? (
            <form onSubmit={createStorageFolder} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                type="text"
                aria-label="New folder name"
                value={storageBrowseFolderName}
                onChange={(event) => {
                  setStorageBrowseFolderName(event.target.value);
                  setStorageBrowseError("");
                }}
                maxLength={255}
                placeholder="Folder name"
                disabled={storageBrowseCreating}
                style={{ flex: "1 1 220px", minWidth: 0, boxSizing: "border-box", padding: "9px 10px", borderRadius: "7px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", background: isDarkMode ? "#0f172a" : "#fff", color: "inherit" }}
              />
              <button type="submit" disabled={storageBrowseCreating || !storageBrowseFolderName.trim()} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: storageBrowseCreating ? "wait" : "pointer" }}>
                {storageBrowseCreating ? "Creating..." : "Create folder"}
              </button>
            </form>
          ) : null}
        </div>
        <div style={{ minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", borderRadius: "10px" }}>
          {storageBrowseLoading ? <p style={{ padding: "14px", margin: 0 }}>Loading folders...</p> : storageBrowsePath ? (
            storageBrowseDirectories.length ? storageBrowseDirectories.map((directory) => (
              <button key={directory.path} type="button" onClick={() => browseStorageDirectory(directory.path)} disabled={storageBrowseCreating} style={{ display: "flex", width: "100%", alignItems: "flex-start", gap: "10px", padding: "12px 14px", border: 0, borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #f1f5f9", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                <span aria-hidden="true">📁</span>
                <span style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                  <strong>{directory.name}</strong>
                  <span style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.78rem", overflowWrap: "anywhere" }}>{directory.path}</span>
                </span>
              </button>
            )) : <p style={{ padding: "14px", margin: 0, color: isDarkMode ? "#94a3b8" : "#64748b" }}>No subfolders in this location.</p>
          ) : storageBrowseRoots.length ? storageBrowseRoots.map((root) => (
            <button key={root.path} type="button" onClick={() => browseStorageDirectory(root.path)} disabled={storageBrowseCreating} style={{ display: "flex", flexDirection: "column", width: "100%", gap: "4px", padding: "12px 14px", border: 0, borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #f1f5f9", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
              <strong>{root.name}</strong><span style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.78rem", overflowWrap: "anywhere" }}>{root.path}</span>
            </button>
          )) : <p style={{ padding: "14px", margin: 0 }}>No mounted storage folders are available.</p>}
        </div>
      </section>
    </div>
  );

  const saveStorageLocations = async () => {
    const assetRoot = assetLocationDraft.trim();
    const thumbnailRoot = thumbnailLocationDraft.trim();
    const assetTargetPath = assetStorageLocations[assetLocationTarget - 1]?.path || "";
    const thumbnailTargetPath = thumbnailStorageLocations[thumbnailLocationTarget - 1]?.path || "";
    const shouldSaveAssets = Boolean(assetRoot && assetRoot !== assetTargetPath);
    const shouldSaveThumbnails = Boolean(thumbnailRoot && thumbnailRoot !== thumbnailTargetPath);
    if (!shouldSaveAssets && !shouldSaveThumbnails) {
      toast.error("Choose a new folder for an Assets or Thumbnails card before saving.");
      return;
    }
    setStorageLocationsSaving(true);
    setStorageLocationMessage("");
    try {
      if (shouldSaveAssets && shouldSaveThumbnails && assetLocationTarget === 1 && thumbnailLocationTarget === 1) {
        const response = await axios.put(
          `${API_BASE_URL}/admin/assets/locations`,
          { assetRoot, thumbnailRoot },
          { headers: getAuthHeaders() }
        );
        setAssetLocationDraft(String(response.data.assetRoot));
        setThumbnailLocationDraft(String(response.data.thumbnailRoot));
        if (response.data.connections) {
          setStorageConnections({
            assets: response.data.connections.assets !== false,
            thumbnails: response.data.connections.thumbnails !== false,
          });
          setAssetStorageLocations(response.data.connections.assetLocations || []);
          setThumbnailStorageLocations(response.data.connections.thumbnailLocations || []);
          setDefaultAssetLocationId(response.data.connections.defaultAssetLocationId || "");
          setDefaultThumbnailLocationId(response.data.connections.defaultThumbnailLocationId || "");
        }
        setUploadFolderPath(String(response.data.assetRoot));
        setThumbnailFolderPath(String(response.data.thumbnailRoot));
        setStorageLocationMessage("Storage locations updated and connected. Existing files remain in their original folders.");
        if (response.data.backgroundQueueReady === false) {
          toast.error("Storage locations were connected, but background thumbnail processing could not start.");
        } else {
          toast.success("Asset and thumbnail locations updated and connected.");
        }
      } else {
        const responses = [];
        if (shouldSaveAssets) {
          responses.push(await axios.put(
            `${API_BASE_URL}/admin/assets/location-card`,
            { type: "assets", locationNumber: assetLocationTarget, path: assetRoot },
            { headers: getAuthHeaders() }
          ));
        }
        if (shouldSaveThumbnails) {
          responses.push(await axios.put(
            `${API_BASE_URL}/admin/assets/location-card`,
            { type: "thumbnails", locationNumber: thumbnailLocationTarget, path: thumbnailRoot },
            { headers: getAuthHeaders() }
          ));
        }
        const connections = responses[responses.length - 1]?.data?.connections;
        if (connections) {
          setStorageConnections({
            assets: connections.assets !== false,
            thumbnails: connections.thumbnails !== false,
          });
        }
        await refreshStorageLocationDetails();
        setStorageLocationMessage("Storage locations updated for the selected cards.");
        toast.success("Storage locations saved to the selected cards.");
        if (responses.some(({ data }) => data?.backgroundQueueReady === false)) {
          toast.error("Storage locations were saved, but background thumbnail processing could not start.");
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-refresh"));
        window.dispatchEvent(new Event("asset-updated"));
        window.dispatchEvent(new Event("home-assets-refresh"));
      }
      if (shouldSaveAssets && shouldSaveThumbnails && assetLocationTarget === 1 && thumbnailLocationTarget === 1) {
        try {
          const locationResponse = await axios.get(`${API_BASE_URL}/admin/assets/location`, {
            headers: getAuthHeaders(),
          });
          setUploadFolderSizeBytes(Number(locationResponse.data?.folderSizeBytes || 0));
          setThumbnailFolderSizeBytes(Number(locationResponse.data?.thumbnailFolderSizeBytes || 0));
          setDriveFreeBytes(Number(locationResponse.data?.driveFreeBytes || 0));
        } catch (refreshError) {
          console.error("Storage locations were saved, but folder details could not be refreshed", refreshError);
          toast.error("Locations saved, but folder size details could not be refreshed.");
        }
      }
    } catch (error) {
      console.error("Failed to update storage locations", error);
      const message = error.response?.data?.error || "Unable to update storage locations.";
      setStorageLocationMessage(message);
      toast.error(message);
    } finally {
      setStorageLocationsSaving(false);
    }
  };

  useEffect(() => {
    if (!isControlsDatabaseTab) return undefined;

    let active = true;
    const token = currentAuthToken;
    axios.get(`${API_BASE_URL}/admin/database/location`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      withCredentials: true,
    }).then((response) => {
      if (!active) return;
      const connected = response.data?.connected !== false;
      const resolvedDatabasePath = String(response.data?.databasePath || response.data?.dataDirectory || "").trim();
      const resolvedDatabaseName = String(response.data?.databaseName || "");
      const resolvedHost = String(response.data?.host || "localhost");
      const resolvedPort = Number.isFinite(Number(response.data?.port)) ? Number(response.data?.port) : null;

      setDatabaseConnectionStatus(connected ? "Connected" : "Disconnected");
      setDatabaseName(resolvedDatabaseName);
      setDatabaseHost(resolvedHost);
      setDatabasePort(resolvedPort);
      setDatabaseDataDirectory(resolvedDatabasePath);
      setDatabaseDataDirectoryExists(response.data?.dataDirectoryExists === true);
      setDatabaseDataDirectorySource(response.data?.databasePathSource || "postgres");
      setDatabaseBackupFolder(String(response.data?.databaseBackupFolder || ""));
      setDatabaseBackupFolderExists(response.data?.databaseBackupFolderExists === true);
      setDatabaseDataDirectorySizeBytes(typeof response.data?.dataDirectorySizeBytes === "number" ? response.data.dataDirectorySizeBytes : null);
      setDatabaseDataDirectoryFreeBytes(typeof response.data?.dataDirectoryFreeBytes === "number" ? response.data.dataDirectoryFreeBytes : null);
      setDatabaseSizeBytes(typeof response.data?.databaseSizeBytes === "number" ? response.data.databaseSizeBytes : null);
      setDatabaseBackupFolderSizeBytes(typeof response.data?.databaseBackupFolderSizeBytes === "number" ? response.data.databaseBackupFolderSizeBytes : null);
      setDatabaseBackupFolderFreeBytes(typeof response.data?.databaseBackupFolderFreeBytes === "number" ? response.data.databaseBackupFolderFreeBytes : null);

      if (
        connected
        && resolvedDatabasePath
        && response.data?.databasePathSource === "postgres"
        && response.data?.dataDirectoryExists === true
        && typeof response.data?.dataDirectorySizeBytes === "number"
        && typeof response.data?.dataDirectoryFreeBytes === "number"
      ) {
        setDatabaseDataDirectoryError("");
      } else if (connected) {
        setDatabaseDataDirectoryError(
          response.data?.databasePathError
          || (resolvedDatabasePath
            ? "The data directory was identified, but its filesystem metrics are unavailable from this backend."
            : "Database server does not expose its data directory to this application.")
        );
      } else {
        setDatabaseDataDirectoryError(response.data?.databasePathError || "Unable to connect to the database.");
      }
    }).catch(() => {
      if (!active) return;
      setDatabaseConnectionStatus("Disconnected");
      setDatabaseName("");
      setDatabaseHost("");
      setDatabasePort(null);
      setDatabaseDataDirectory("");
      setDatabaseDataDirectoryExists(false);
      setDatabaseDataDirectorySource("unavailable");
      setDatabaseBackupFolder("");
      setDatabaseBackupFolderExists(false);
      setDatabaseDataDirectorySizeBytes(null);
      setDatabaseDataDirectoryFreeBytes(null);
      setDatabaseSizeBytes(null);
      setDatabaseBackupFolderSizeBytes(null);
      setDatabaseBackupFolderFreeBytes(null);
      setDatabaseDataDirectoryError("Unable to load database connection details. Check your admin session and try again.");
    });

    return () => {
      active = false;
    };
  }, [isControlsDatabaseTab, currentAuthToken, authStateVersion]);

  const isPromotionsTab = tabParam === "promotions";
  const shouldShowImageGrid = !isAdminDashboardTab && !isControlsTab && !isBackupTab && !isEmptyAdminBodyTab && !isUsersTab && !isContributorDetailsTab && !isTaxFormsTab && !isControlsTaxFormsTab && !isCustomerDetailsTab && !isPromotionsTab && !isControlsDatabaseTab && !isControlsAssetsTab && !isThumbnailGenerationSettingsTab && !isRedirectionLinksTab && !isLinksTab && !isSitemapTab;
  const adminPageHeading = tabParam === "backup" ? "GFX Backup" : tabParam === "restore" ? "Restore" : tabParam === "controls" ? "Controls" : tabParam === "controls_taxforms" ? "Tax Forms" : tabParam === "controls_database" ? "Database Connection" : tabParam === "controls_assets" ? "Assets Connection" : isThumbnailGenerationNewSettingsTab ? "New Upload Setting" : isThumbnailGenerationExistingSettingsTab ? "Existing Upload Setting" : tabParam === "controls/redirection_links" ? "Redirection Links" : tabParam === "links" ? "Links" : tabParam === "sitemap" ? "Sitemap" : tabParam === "live-assets" ? "Live Assets" : tabParam === "users" ? "Users" : tabParam === "contributordetails" ? "Contributor Details" : tabParam === "taxforms" ? "Tax Forms" : tabParam === "customerdetails" ? "Customer Details" : tabParam === "promotions" ? "Promotions" : tabParam === "myaccount" ? "My Account" : statusFilter === "reviewed" ? "Reviewed Panel" : statusFilter === "pending" ? "Pending Panel" : statusFilter === "approved" ? "Approved Panel" : statusFilter === "rejected" ? "Rejected Panel" : "All Assets";
  const customerUsers = users
    .filter((user) => String(user.role || "").toLowerCase() === "customer")
    .map((user) => {
      const displayName = user.full_name || user.username || "Unnamed customer";
      const initials = displayName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0))
        .join("")
        .toUpperCase();
      const normalizedStatus = String(user.status || "").toLowerCase();

      return {
        user,
        displayName,
        initials: initials || "C",
        statusTone: normalizedStatus === "active" ? "active" : normalizedStatus === "pending" ? "pending" : "other",
      };
    });
  const normalizedCustomerSearchQuery = customerSearchQuery.trim().toLowerCase();
  const filteredCustomerUsers = customerUsers.filter(({ user, displayName }) =>
    CUSTOMER_DETAILS_SEARCH_FIELDS.some(([key]) => {
      const value = key === "full_name" ? displayName : user[key];
      return String(value ?? "").toLowerCase().includes(normalizedCustomerSearchQuery);
    })
  );
  const hasCustomerSearch = customerSearchQuery.trim().length > 0;
  const sortedCustomerUsers = customerSortConfig.key
    ? sortCustomerUsers(filteredCustomerUsers, customerSortConfig.key, customerSortConfig.direction)
    : filteredCustomerUsers;
  const customerTotalPages = Math.max(1, Math.ceil(sortedCustomerUsers.length / CUSTOMER_DETAILS_PAGE_SIZE));
  useEffect(() => {
    if (customerCurrentPage > customerTotalPages) {
      setCustomerCurrentPage(customerTotalPages);
    }
  }, [customerCurrentPage, customerTotalPages]);
  const visibleCustomerUsers = sortedCustomerUsers.slice(
    (customerCurrentPage - 1) * CUSTOMER_DETAILS_PAGE_SIZE,
    customerCurrentPage * CUSTOMER_DETAILS_PAGE_SIZE
  );
  const handleCustomerSort = (key) => {
    setCustomerCurrentPage(1);
    setCustomerSortConfig((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending"
    }));
  };
  const handleCustomerSortColumnChange = (key) => {
    setCustomerCurrentPage(1);
    setCustomerSortConfig((current) => ({
      key: key || "",
      direction: key && current.key === key ? current.direction : "ascending"
    }));
  };
  const handleCustomerSortDirectionToggle = () => {
    if (!customerSortConfig.key) return;
    setCustomerCurrentPage(1);
    setCustomerSortConfig((current) => ({
      ...current,
      direction: current.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(images.length / pageSize));
  const pageImages = images.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const visibleCategories = Array.isArray(categories) ? categories : [];
  const visibleCollections = collections.length > 0 ? collections : [];
  const liveTypeOptions = Array.from(
    new Set(images.map((image) => String(image.type || "").trim()).filter(Boolean))
  ).sort();
  const liveSearchText = liveSearchQuery.trim().toLowerCase();

  useEffect(() => {
    setLiveCurrentPage(1);
  }, [liveSearchQuery, liveCategoryFilter, liveCollectionFilter, liveTypeFilter]);

  const liveFilteredImagesUnsorted = images.filter((image) => {
    if (!image) return false;
    if (liveSearchText) {
      const haystack = [image.title, image.category, image.collection, image.keywords, image.description]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(liveSearchText)) {
        return false;
      }
    }
    if (liveCategoryFilter) {
      const categoryParts = String(image.category || "")
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      if (!categoryParts.includes(liveCategoryFilter.toLowerCase())) {
        return false;
      }
    }
    if (liveCollectionFilter && String(image.collection || "").toLowerCase() !== liveCollectionFilter.toLowerCase()) {
      return false;
    }
    if (liveTypeFilter && String(image.type || "").toLowerCase() !== liveTypeFilter.toLowerCase()) {
      return false;
    }
    return true;
  });
  const liveFilteredImages = sortTodayReviewedAssetsFirst(liveFilteredImagesUnsorted);
  const liveTotalPages = Math.max(1, Math.ceil(liveFilteredImages.length / pageSize));
  const livePageImages = liveFilteredImages.slice((liveCurrentPage - 1) * pageSize, liveCurrentPage * pageSize);
  const renderedImages = isLiveAssetsTab ? livePageImages : pageImages;

  if (false) {
    const adminDashboardSection = "dashboard";
    const setAdminDashboardSection = () => {};
    const pendingAssets = images.filter((image) => String(image?.status || "").toLowerCase() === "pending").length;
    const pendingContributors = users.filter((user) => String(user?.role || "").toLowerCase() === "contributor" && String(user?.status || "").toLowerCase() === "pending");
    const pendingCustomers = users.filter((user) => String(user?.role || "").toLowerCase() === "customer" && String(user?.status || "").toLowerCase() === "pending");
    const approveDashboardUser = async (userId) => {
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.put(`${API_BASE_URL}/admin/users/${userId}/approve`, {}, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setUsers((previous) => previous.map((user) => (user.id === userId ? response.data : user)));
      } catch (error) {
        console.error("Failed to approve user", error);
        toast.error("Failed to approve user.");
      }
    };
    const approvalUsers = adminDashboardSection === "contributor-approval" ? pendingContributors : pendingCustomers;
    const approvalLabel = adminDashboardSection === "contributor-approval" ? "Contributor Approval" : "Customer Approval";

    void (
      <div style={{ marginTop: "30px", colorScheme: isDarkMode ? "dark" : "light" }}>
        <div style={{ display: "grid", gridTemplateColumns: "220px minmax(0, 1fr)", gap: "24px", alignItems: "start" }}>
          <aside aria-label="Admin dashboard menu" style={{ display: "grid", gap: "6px", padding: "12px", borderRadius: "12px", background: isDarkMode ? "#111827" : "#f8fafc", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0" }}>
            {[
              ["dashboard", "Dashboard"],
              ["contributor-approval", `Contributor Approval (${pendingContributors.length})`],
              ["customer-approval", `Customer Approval (${pendingCustomers.length})`]
            ].map(([section, label]) => (
              <button
                key={section}
                type="button"
                onClick={() => setAdminDashboardSection(section)}
                aria-pressed={adminDashboardSection === section}
                style={{ padding: "11px 12px", border: 0, borderRadius: "8px", background: adminDashboardSection === section ? "#1976d2" : "transparent", color: adminDashboardSection === section ? "#fff" : "inherit", textAlign: "left", fontWeight: 700, cursor: "pointer" }}
              >
                {label}
              </button>
            ))}
          </aside>

          {adminDashboardSection === "dashboard" ? (
            <section aria-labelledby="admin-dashboard-heading" style={{ display: "grid", gap: "22px" }}>
              <div>
                <p style={{ margin: 0, color: isDarkMode ? "#93c5fd" : "#2563eb", fontSize: "0.78rem", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>Admin overview</p>
                <h1 id="admin-dashboard-heading" style={{ margin: "6px 0 0", fontSize: "2rem" }}>Dashboard</h1>
                <p style={{ margin: "8px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b" }}>Monitor marketplace activity and jump into the areas that need attention.</p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "14px" }}>
                {[["Total assets", images.length], ["Pending assets", pendingAssets], ["Users", users.length], ["Collections", collections.length]].map(([label, value]) => (
                  <div key={label} style={{ padding: "18px", borderRadius: "12px", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", background: isDarkMode ? "#111827" : "#ffffff", boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)" }}>
                    <div style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.85rem" }}>{label}</div>
                    <strong style={{ display: "block", marginTop: "8px", fontSize: "1.8rem" }}>{value.toLocaleString()}</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section aria-labelledby="admin-approval-heading" style={{ display: "grid", gap: "16px" }}>
              <div>
                <p style={{ margin: 0, color: isDarkMode ? "#93c5fd" : "#2563eb", fontSize: "0.78rem", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>User management</p>
                <h1 id="admin-approval-heading" style={{ margin: "6px 0 0", fontSize: "2rem" }}>{approvalLabel}</h1>
              </div>
              {approvalUsers.length === 0 ? (
                <p>No pending approvals.</p>
              ) : (
                <div style={{ display: "grid", gap: "10px" }}>
                  {approvalUsers.map((user) => (
                    <div key={user.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "16px", borderRadius: "10px", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", background: isDarkMode ? "#111827" : "#fff" }}>
                      <div>
                        <strong>{user.full_name || user.username || user.email}</strong>
                        <div style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.9rem" }}>{user.email || user.username}</div>
                      </div>
                      <button type="button" onClick={() => approveDashboardUser(user.id)} style={{ border: 0, borderRadius: "8px", padding: "9px 14px", background: "#2e7d32", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Approve</button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    );
  }

  const getStoredSocialLinks = () => {
    if (typeof window === "undefined") return DEFAULT_SOCIAL_LINKS;
    try {
      const stored = localStorage.getItem(SOCIAL_LINKS_STORAGE_KEY);
      if (!stored) return DEFAULT_SOCIAL_LINKS;
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length >= 3) {
        return parsed.map((item) => ({
          platform: item?.platform || "",
          url: item?.url || ""
        }));
      }
    } catch (err) {
      console.error("Failed to load stored social links", err);
    }
    return DEFAULT_SOCIAL_LINKS;
  };
  const [socialLinks, setSocialLinks] = useState(getStoredSocialLinks);
  const [socialLinksMessage, setSocialLinksMessage] = useState("");
  const [socialLinkModal, setSocialLinkModal] = useState(null);

  const [accountForm, setAccountForm] = useState({
    full_name: localStorage.getItem("fullName") || "",
    email: localStorage.getItem("email") || "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  const [accountUserId, setAccountUserId] = useState(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountMessage, setAccountMessage] = useState("");

  const [emailModal, setEmailModal] = useState(null);
  const [taxMailModal, setTaxMailModal] = useState(null);
  const [dailyReportPreviewOpen, setDailyReportPreviewOpen] = useState(Boolean(initialDailyReportPreviewPage || isDailyReportPreviewPath));
  const [dailyReportPreviewData, setDailyReportPreviewData] = useState(null);
  const [dailyReportPreviewLoading, setDailyReportPreviewLoading] = useState(false);
  const [dailyReportPreviewError, setDailyReportPreviewError] = useState('');
  const [dailyReportSettingsLoadError, setDailyReportSettingsLoadError] = useState("");
  const [dailyReportSmtpFormOpen, setDailyReportSmtpFormOpen] = useState(false);
  const [dailyReportSmtpSaving, setDailyReportSmtpSaving] = useState(false);
  const [dailyReportSmtpMessage, setDailyReportSmtpMessage] = useState('');
  const [dailyReportSmtpDraft, setDailyReportSmtpDraft] = useState({});
  const [dailyReportTestMailOpen, setDailyReportTestMailOpen] = useState(false);
  const [dailyReportTestMailRecipient, setDailyReportTestMailRecipient] = useState('');
  const [dailyReportSchedulingOpen, setDailyReportSchedulingOpen] = useState(false);
  const [dailyReportScheduleName, setDailyReportScheduleName] = useState("");
  const [dailyReportScheduleTime, setDailyReportScheduleTime] = useState("09:00");
  const [dailyReportScheduleFrequency, setDailyReportScheduleFrequency] = useState("daily");
  const [dailyReportScheduleEmail, setDailyReportScheduleEmail] = useState("");
  const [dailyReportScheduleSnapshot, setDailyReportScheduleSnapshot] = useState(null);
  const [dailyReportSchedules, setDailyReportSchedules] = useState([]);
  const [dailyReportSchedulesLoading, setDailyReportSchedulesLoading] = useState(false);
  const [dailyReportSchedulesLoadError, setDailyReportSchedulesLoadError] = useState("");
  const [dailyReportScheduleSaving, setDailyReportScheduleSaving] = useState(false);
  const [dailyReportScheduleMessage, setDailyReportScheduleMessage] = useState("");
  const [dailyReportSchedulePreviewData, setDailyReportSchedulePreviewData] = useState(null);
  const [dailyReportSchedulePreviewHtml, setDailyReportSchedulePreviewHtml] = useState("");
  const [dailyReportSchedulePreviewLoading, setDailyReportSchedulePreviewLoading] = useState(false);
  const [dailyReportSettingsMessage, setDailyReportSettingsMessage] = useState("");
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [dailyReportSettings, setDailyReportSettings] = useState({
    enabled: true,
    email: "",
    time: "09:00",
    metrics: {
      totalUsers: true,
      totalContributors: true,
      totalCustomers: true,
      totalAssets: true,
      liveAssets: true,
      pendingAssets: true,
      rejectedAssets: true,
      deletedAssetsLast30Days: true,
      totalOrders: true,
      failedOrders: true,
      paymentFailedCount: true,
      totalRevenueInr: true,
      totalDiscountInr: true,
      totalEarningsInr: true,
      totalDownloads: true,
      last24HoursDownloads: true,
      last7DaysDownloads: true,
      last30DaysDownloads: true,
      last365DaysDownloads: true,
      currentMonthDownloads: true,
      currentFyDownloads: true,
      newToday: true
    }
  });
  const [dailyReportSectionCollapsed, setDailyReportSectionCollapsed] = useState({
    websiteOverview: false,
    assetStatistics: false,
    downloads: false,
    salesRevenue: false,
    contributorStatistics: false,
    userActivity: false,
    systemAdmin: false,
    marketing: false
  });
  const [adminModal, setAdminModal] = useState(null);
  const [pricingSettings, setPricingSettings] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingOpening, setPricingOpening] = useState(false);
  const [pricingMessage, setPricingMessage] = useState("");
  const [creditPrices, setCreditPrices] = useState({ 100: "100", 200: "200", 500: "500", 1000: "1000" });
  const [creditPriceMessage, setCreditPriceMessage] = useState("");
  const [creditPriceSaving, setCreditPriceSaving] = useState(false);
  const [creditPopup, setCreditPopup] = useState(null);
  const [requestedCredits, setRequestedCredits] = useState([]);
  const [requestedCreditsLoading, setRequestedCreditsLoading] = useState(false);
  const [requestedCreditsActionLoading, setRequestedCreditsActionLoading] = useState(false);
  const [currencyUpdateLoading, setCurrencyUpdateLoading] = useState(false);
  const DEFAULT_PRICING_CURRENCY_CODES = ['INR', 'USD', 'EUR'];
  const EXTRA_PRICING_CURRENCY_OPTIONS = [
    'GBP', 'AUD', 'CAD', 'CHF', 'JPY', 'SGD', 'AED', 'ZAR',
    'BRL', 'CNY', 'HKD', 'IDR', 'KRW', 'MXN', 'MYR', 'NZD', 'PHP', 'PKR', 'SAR', 'THB', 'TRY', 'VND', 'BDT',
    'COP', 'AZN', 'KZT', 'NOK', 'SEK', 'RON', 'UAH', 'ARS', 'DKK', 'IRR', 'IQD', 'MNT', 'ETB', 'MUR', 'PLN',
    'NPR', 'BTN', 'HUF', 'MVR'
  ];
  const PRICING_CURRENCY_LABELS = {
    INR: 'India',
    USD: 'United States',
    EUR: 'Eurozone (Finland, France, Germany, Italy, Luxembourg, Spain, Bulgaria)',
    GBP: 'United Kingdom (England, London)',
    AUD: 'Australia',
    CAD: 'Canada',
    CHF: 'Switzerland',
    JPY: 'Japan',
    SGD: 'Singapore',
    AED: 'United Arab Emirates',
    ZAR: 'South Africa',
    BRL: 'Brazil',
    CNY: 'China',
    HKD: 'Hong Kong',
    IDR: 'Indonesia',
    KRW: 'South Korea',
    MXN: 'Mexico',
    MYR: 'Malaysia',
    NZD: 'New Zealand',
    PHP: 'Philippines',
    PKR: 'Pakistan',
    SAR: 'Saudi Arabia',
    THB: 'Thailand',
    TRY: 'Türkiye (Turkey)',
    VND: 'Vietnam',
    BDT: 'Bangladesh',
    COP: 'Colombia',
    AZN: 'Azerbaijan',
    KZT: 'Kazakhstan',
    NOK: 'Norway',
    SEK: 'Sweden',
    RON: 'Romania',
    UAH: 'Ukraine',
    ARS: 'Argentina',
    DKK: 'Denmark',
    IRR: 'Iran',
    IQD: 'Iraq',
    MNT: 'Mongolia',
    ETB: 'Ethiopia',
    MUR: 'Mauritius',
    PLN: 'Poland',
    NPR: 'Nepal',
    BTN: 'Bhutan',
    HUF: 'Hungary',
    MVR: 'Maldives'
  };
  const [pricingCurrencyRows, setPricingCurrencyRows] = useState([
    { id: 'inr', code: 'INR', amount: '' },
    { id: 'usd', code: 'USD', amount: '' },
    { id: 'eur', code: 'EUR', amount: '' }
  ]);
  const [taxSettings, setTaxSettings] = useState([
    { enabled: true, type: 'percentage', rate: 18, label: 'GST', id: 1 }
  ]);
  const [invoiceTemplate, setInvoiceTemplate] = useState('Thank you for your purchase.\n\nOrder summary:\n- Asset: {{asset_name}}\n- Amount: {{amount}}\n- Currency: {{currency}}\n\nWe appreciate your business.');
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [freeAssetSettings, setFreeAssetSettings] = useState(null);
  const [freeAssetLoading, setFreeAssetLoading] = useState(false);
  const [freeAssetMessage, setFreeAssetMessage] = useState("");
  const [subscriptionPlans, setSubscriptionPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [planForm, setPlanForm] = useState({
    name: "",
    short_description: "",
    icon: "",
    badge: "",
    color: "#2196f3",
    active: true,
    recommended: false,
    pricingAmount: "",
    pricingCurrency: "USD",
    duration: "monthly",
    durations: { monthly: true, "3_months": false, "6_months": false, "1_year": false, limited: false },
    durationPrices: { monthly: "", "3_months": "", "6_months": "", "1_year": "", limited: "" },
    startDate: "",
    endDate: "",
    downloads: ""
  });
  const [subscriptionMessage, setSubscriptionMessage] = useState("");
  const [subscriptionSubscribers, setSubscriptionSubscribers] = useState([]);
  const [planCurrencyPrices, setPlanCurrencyPrices] = useState({});
  const [customSubscriptions, setCustomSubscriptions] = useState([]);
  const [customSubscriptionForm, setCustomSubscriptionForm] = useState({
    customer_name: "",
    customer_email: "",
    base_plan: "",
    custom_pricing: "",
    status: "active"
  });
  const [customSubscriptionMessage, setCustomSubscriptionMessage] = useState("");

  const DEFAULT_CARD_ORDER = [
    "manage-categories",
    "website-branding",
    "profile-icons",
    "thumbnail-generation-quality-settings",
    "backup-restore",
    "active-collections",
    "company",
    "payment-gateway",
    "legal-resources",
    "social-media",
    "email-management",
    "daily-reports",
    "watermark-settings",
    "hero-banner-image",
    "hero-text-settings",
    "pricing-controls",
    "free-asset-settings",
    "subscription-plans",
    "custom-subscriptions",
    "otp-settings",
    "customer-banner",
    "credits",
    "credit-price-control",
    "contributor-details",
    "customer-details",
    "links-and-sitemap",
    "redirection"
  ];

  const normalizeCardOrder = (order) => {
    if (!Array.isArray(order)) return DEFAULT_CARD_ORDER;

    const unique = order.filter(Boolean);
    const merged = [...new Set(unique)];
    DEFAULT_CARD_ORDER.forEach((id) => {
      if (!merged.includes(id)) merged.push(id);
    });

    return merged.filter((id) => DEFAULT_CARD_ORDER.includes(id));
  };
  
  // Card layout editing state
  const [isLayoutEditMode, setIsLayoutEditMode] = useState(false);
  const [cardOrder, setCardOrder] = useState(DEFAULT_CARD_ORDER);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [controlsSearchTerm, setControlsSearchTerm] = useState("");
  const [controlsSearchHasResults, setControlsSearchHasResults] = useState(true);
  const controlsGridRef = useRef(null);

  useEffect(() => {
    const grid = controlsGridRef.current;
    if (!grid) return;

    const query = controlsSearchTerm.trim().toLocaleLowerCase();
    const cards = grid.querySelectorAll(":scope > .admin-panel-card");
    let visibleCardCount = 0;

    cards.forEach((card) => {
      const fieldText = Array.from(card.querySelectorAll("input, textarea, select, button"))
        .map((field) => [
          field.getAttribute("aria-label"),
          field.getAttribute("placeholder"),
          field.getAttribute("title"),
          field.value
        ].filter(Boolean).join(" "))
        .join(" ");
      const cardText = `${card.innerText || card.textContent || ""} ${fieldText}`.toLocaleLowerCase();
      const matches = !query || cardText.includes(query);
      card.hidden = !matches;
      if (matches) visibleCardCount += 1;
    });

    setControlsSearchHasResults(visibleCardCount > 0);
  }, [controlsSearchTerm, isControlsTab]);

  useEffect(() => {
    if (!isControlsTab) setControlsSearchTerm("");
  }, [isControlsTab]);
  
  const EMAIL_MODAL_TITLES = {
    settings: 'Email Configuration',
    templates: 'Email Templates',
    rules: 'Notification Rules',
    newsletter: 'Newsletter Manager',
    queue: 'Email Queue',
    logs: 'Email Logs',
    analytics: 'Email Analytics',
    scheduled: 'Scheduled Emails',
    dailyReportSettings: 'Daily Report Settings'
  };

  const buildDailyReportPreviewValues = (data) => {
    if (!data) return {};
    const formatNumber = (n) => Math.round(Number(n || 0)).toLocaleString('en-US');
    const formatCurrency = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

    return {
      totalUsers: formatNumber(data.totalUsers || 0),
      totalContributors: formatNumber(data.totalContributors || 0),
      totalCustomers: formatNumber(data.totalCustomers || 0),
      totalAdmins: formatNumber(data.totalAdmins || 0),
      pendingUsers: formatNumber(data.pendingUsers || 0),
      blockedUsers: formatNumber(data.blockedUsers || 0),
      activeContributors: formatNumber(data.activeContributors || 0),
      inactiveContributors: formatNumber(data.inactiveContributors || 0),
      pendingContributors: formatNumber(data.pendingContributors || 0),
      blockedContributors: formatNumber(data.blockedContributors || 0),
      deletedContributorsLast30Days: formatNumber(data.deletedContributorsLast30Days || 0),
      activeCustomers: formatNumber(data.activeCustomers || 0),
      inactiveCustomers: formatNumber(data.inactiveCustomers || 0),
      pendingCustomers: formatNumber(data.pendingCustomers || 0),
      blockedCustomers: formatNumber(data.blockedCustomers || 0),
      deletedCustomersLast30Days: formatNumber(data.deletedCustomersLast30Days || 0),
      totalAssets: formatNumber(data.totalAssets || 0),
      liveAssets: formatNumber(data.liveAssets || 0),
      collectionLiveAssets: Array.isArray(data.collectionLiveAssets) ? data.collectionLiveAssets : [],
      categoryLiveAssets: Array.isArray(data.categoryLiveAssets) ? data.categoryLiveAssets : [],
      typeLiveAssets: Array.isArray(data.typeLiveAssets) ? data.typeLiveAssets : [],
      pendingAssets: formatNumber(data.pendingAssets || 0),
      collectionPendingAssets: Array.isArray(data.collectionPendingAssets) ? data.collectionPendingAssets : [],
      categoryPendingAssets: Array.isArray(data.categoryPendingAssets) ? data.categoryPendingAssets : [],
      typePendingAssets: Array.isArray(data.typePendingAssets) ? data.typePendingAssets : [],
      rejectedAssets: formatNumber(data.rejectedAssets || 0),
      collectionRejectedAssets: Array.isArray(data.collectionRejectedAssets) ? data.collectionRejectedAssets : [],
      categoryRejectedAssets: Array.isArray(data.categoryRejectedAssets) ? data.categoryRejectedAssets : [],
      typeRejectedAssets: Array.isArray(data.typeRejectedAssets) ? data.typeRejectedAssets : [],
      deletedAssetsLast30Days: formatNumber(data.deletedAssetsLast30Days || 0),
      collectionDeletedAssetsLast30Days: Array.isArray(data.collectionDeletedAssetsLast30Days) ? data.collectionDeletedAssetsLast30Days : [],
      categoryDeletedAssetsLast30Days: Array.isArray(data.categoryDeletedAssetsLast30Days) ? data.categoryDeletedAssetsLast30Days : [],
      typeDeletedAssetsLast30Days: Array.isArray(data.typeDeletedAssetsLast30Days) ? data.typeDeletedAssetsLast30Days : [],
      totalOrders: formatNumber(data.totalOrders || 0),
      failedOrders: formatNumber(data.failedOrders || 0),
      paymentFailedCount: formatNumber(data.paymentFailedCount || 0),
      collectionTotalOrders: Array.isArray(data.collectionTotalOrders) ? data.collectionTotalOrders : [],
      categoryTotalOrders: Array.isArray(data.categoryTotalOrders) ? data.categoryTotalOrders : [],
      typeTotalOrders: Array.isArray(data.typeTotalOrders) ? data.typeTotalOrders : [],
      collectionFailedOrders: Array.isArray(data.collectionFailedOrders) ? data.collectionFailedOrders : [],
      categoryFailedOrders: Array.isArray(data.categoryFailedOrders) ? data.categoryFailedOrders : [],
      typeFailedOrders: Array.isArray(data.typeFailedOrders) ? data.typeFailedOrders : [],
      collectionPaymentFailedCount: Array.isArray(data.collectionPaymentFailedCount) ? data.collectionPaymentFailedCount : [],
      categoryPaymentFailedCount: Array.isArray(data.categoryPaymentFailedCount) ? data.categoryPaymentFailedCount : [],
      typePaymentFailedCount: Array.isArray(data.typePaymentFailedCount) ? data.typePaymentFailedCount : [],
      paymentFailedValue: formatCurrency(data.paymentFailedValue || 0),
      paymentFailedCurrencyBreakdown: Array.isArray(data.paymentFailedCurrencyBreakdown)
        ? data.paymentFailedCurrencyBreakdown.map((item) => ({ ...item, name: item.currency, count: item.total ?? item.count ?? 0 }))
        : [],
      totalRevenueInr: formatCurrency(data.totalRevenueInr || 0),
      totalDiscountInr: formatCurrency(data.totalDiscountInr || 0),
      totalEarningsInr: formatCurrency(data.totalEarningsInr || 0),
      ...Object.fromEntries([
        ['Last7Days', 'Last 7 Days'], ['Last30Days', 'Last 30 Days'], ['CurrentMonth', 'Current Month'], ['CurrentFy', 'Current FY'], ['Last365Days', 'Last 365 Days']
      ].flatMap(([suffix]) => [
        [`revenue${suffix}`, data[`revenue${suffix}`] || []],
        [`discount${suffix}`, data[`discount${suffix}`] || []],
        [`earnings${suffix}`, data[`earnings${suffix}`] || []]
      ])),
      earningsCurrencyBreakdown: Array.isArray(data.earningsCurrencyBreakdown)
        ? data.earningsCurrencyBreakdown.map((item) => ({
          ...item,
          name: item.currency,
          count: item.total ?? item.count ?? 0,
          collections: (item.collections || []).map((entry) => ({ ...entry, currency: item.currency })),
          categories: (item.categories || []).map((entry) => ({ ...entry, currency: item.currency })),
          type: (item.type || []).map((entry) => ({ ...entry, currency: item.currency }))
        }))
        : [],
      discountCurrencyBreakdown: Array.isArray(data.discountCurrencyBreakdown)
        ? data.discountCurrencyBreakdown.map((item) => ({
          ...item,
          name: item.currency,
          count: item.total ?? item.count ?? 0,
          collections: (item.collections || []).map((entry) => ({ ...entry, currency: item.currency })),
          categories: (item.categories || []).map((entry) => ({ ...entry, currency: item.currency })),
          type: (item.type || []).map((entry) => ({ ...entry, currency: item.currency }))
        }))
        : [],
      currencyRevenueBreakdown: Array.isArray(data.currencyRevenueBreakdown) ? data.currencyRevenueBreakdown : [],
      revenueCurrencyBreakdown: Array.isArray(data.revenueCurrencyBreakdown)
        ? data.revenueCurrencyBreakdown.map((item) => ({
          ...item,
          count: item.total ?? item.count ?? 0,
          collections: (item.collections || []).map((entry) => ({ ...entry, currency: item.currency })),
          categories: (item.categories || []).map((entry) => ({ ...entry, currency: item.currency })),
          type: (item.type || []).map((entry) => ({ ...entry, currency: item.currency }))
        }))
        : (Array.isArray(data.currencyRevenueBreakdown) ? data.currencyRevenueBreakdown.map((item) => ({ ...item, currency: item.currency || item.name, total: item.total ?? item.count ?? 0, count: item.total ?? item.count ?? 0 })) : []),
      collectionRevenueBreakdown: Array.isArray(data.collectionRevenueBreakdown) ? data.collectionRevenueBreakdown : [],
      categoryRevenueBreakdown: Array.isArray(data.categoryRevenueBreakdown) ? data.categoryRevenueBreakdown : [],
      typeRevenueBreakdown: Array.isArray(data.typeRevenueBreakdown) ? data.typeRevenueBreakdown : [],
      totalDownloads: formatNumber(data.totalDownloads || 0),
      collectionTotalDownloads: Array.isArray(data.collectionTotalDownloads) ? data.collectionTotalDownloads : [],
      categoryTotalDownloads: Array.isArray(data.categoryTotalDownloads) ? data.categoryTotalDownloads : [],
      typeTotalDownloads: Array.isArray(data.typeTotalDownloads) ? data.typeTotalDownloads : [],
      collectionLast24HoursDownloads: Array.isArray(data.collectionLast24HoursDownloads) ? data.collectionLast24HoursDownloads : [],
      categoryLast24HoursDownloads: Array.isArray(data.categoryLast24HoursDownloads) ? data.categoryLast24HoursDownloads : [],
      typeLast24HoursDownloads: Array.isArray(data.typeLast24HoursDownloads) ? data.typeLast24HoursDownloads : [],
      last24HoursDownloads: formatNumber(data.last24HoursDownloads || data.newToday || 0),
      last7DaysDownloads: formatNumber(data.last7DaysDownloads || 0),
      collectionLast7DaysDownloads: Array.isArray(data.collectionLast7DaysDownloads) ? data.collectionLast7DaysDownloads : [],
      categoryLast7DaysDownloads: Array.isArray(data.categoryLast7DaysDownloads) ? data.categoryLast7DaysDownloads : [],
      typeLast7DaysDownloads: Array.isArray(data.typeLast7DaysDownloads) ? data.typeLast7DaysDownloads : [],
      last30DaysDownloads: formatNumber(data.last30DaysDownloads || 0),
      collectionLast30DaysDownloads: Array.isArray(data.collectionLast30DaysDownloads) ? data.collectionLast30DaysDownloads : [],
      categoryLast30DaysDownloads: Array.isArray(data.categoryLast30DaysDownloads) ? data.categoryLast30DaysDownloads : [],
      typeLast30DaysDownloads: Array.isArray(data.typeLast30DaysDownloads) ? data.typeLast30DaysDownloads : [],
      last365DaysDownloads: formatNumber(data.last365DaysDownloads || 0),
      collectionLast365DaysDownloads: Array.isArray(data.collectionLast365DaysDownloads) ? data.collectionLast365DaysDownloads : [],
      categoryLast365DaysDownloads: Array.isArray(data.categoryLast365DaysDownloads) ? data.categoryLast365DaysDownloads : [],
      typeLast365DaysDownloads: Array.isArray(data.typeLast365DaysDownloads) ? data.typeLast365DaysDownloads : [],
      currentMonthDownloads: formatNumber(data.currentMonthDownloads || 0),
      collectionCurrentMonthDownloads: Array.isArray(data.collectionCurrentMonthDownloads) ? data.collectionCurrentMonthDownloads : [],
      categoryCurrentMonthDownloads: Array.isArray(data.categoryCurrentMonthDownloads) ? data.categoryCurrentMonthDownloads : [],
      typeCurrentMonthDownloads: Array.isArray(data.typeCurrentMonthDownloads) ? data.typeCurrentMonthDownloads : [],
      currentFyDownloads: formatNumber(data.currentFyDownloads || 0),
      collectionCurrentFyDownloads: Array.isArray(data.collectionCurrentFyDownloads) ? data.collectionCurrentFyDownloads : [],
      categoryCurrentFyDownloads: Array.isArray(data.categoryCurrentFyDownloads) ? data.categoryCurrentFyDownloads : [],
      typeCurrentFyDownloads: Array.isArray(data.typeCurrentFyDownloads) ? data.typeCurrentFyDownloads : [],
      newToday: formatNumber(data.last24HoursDownloads || data.newToday || 0)
    };
  };

  const renderSummaryBreakdownList = ({ title, items, isDarkMode, formatValue }) => {
    if (!Array.isArray(items) || items.length === 0) {
      return null;
    }

    const formatBreakdownCount = (value, item) => {
      const numericValue = Number(String(value ?? 0).replace(/,/g, ''));
      if (!Number.isFinite(numericValue)) return '0';
      if (typeof formatValue === 'function') return formatValue(numericValue, item);
      return Math.round(numericValue).toLocaleString('en-US');
    };

    return (
      <div style={{
        marginTop: 10,
        padding: '10px 10px 8px',
        borderRadius: 10,
        border: isDarkMode ? '1px solid rgba(96,165,250,0.18)' : '1px solid rgba(37,99,235,0.12)',
        background: isDarkMode ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.72)',
        boxShadow: isDarkMode ? 'inset 0 1px 0 rgba(148,163,184,0.08)' : 'inset 0 1px 0 rgba(255,255,255,0.45)'
      }}>
        <div style={{ fontWeight: 800, fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#bfdbfe' : '#1d4ed8', marginBottom: 6 }}>{title}:</div>
        <ul style={{ margin: 0, paddingLeft: 18, color: isDarkMode ? '#dbeafe' : '#334155', lineHeight: 1.55, fontSize: 11 }}>
          {items.map((item, index) => {
            const itemName = item.name || item.label || 'Value';
            const currencyName = item.currency || item.label || 'value';
            const uniqueKey = `${title}-${itemName}-${currencyName}-${item.count ?? 0}-${index}`;
            return (
              <li key={uniqueKey} style={{ marginBottom: 2 }}>
                {itemName}: {formatBreakdownCount(item.count ?? item.value, item)}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderDailyReportBreakdowns = (rowKey) => {
    const breakdowns = {
      liveAssets: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets]
      ],
      pendingAssets: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionPendingAssets],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryPendingAssets],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typePendingAssets]
      ],
      rejectedAssets: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionRejectedAssets],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryRejectedAssets],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeRejectedAssets]
      ],
      deletedAssetsLast30Days: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionDeletedAssetsLast30Days],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryDeletedAssetsLast30Days],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeDeletedAssetsLast30Days]
      ],
      last24HoursDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads]
      ],
      last7DaysDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionLast7DaysDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryLast7DaysDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeLast7DaysDownloads]
      ],
      last30DaysDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionLast30DaysDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryLast30DaysDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeLast30DaysDownloads]
      ],
      last365DaysDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionLast365DaysDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryLast365DaysDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeLast365DaysDownloads]
      ],
      currentMonthDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionCurrentMonthDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryCurrentMonthDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeCurrentMonthDownloads]
      ],
      currentFyDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionCurrentFyDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryCurrentFyDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeCurrentFyDownloads]
      ],
      totalDownloads: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads]
      ],
      totalOrders: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionTotalOrders],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryTotalOrders],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeTotalOrders]
      ],
      failedOrders: [
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionFailedOrders],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryFailedOrders],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeFailedOrders]
      ],
      paymentFailedCount: [
        ...(DAILY_REPORT_PREVIEW_VALUES.paymentFailedCurrencyBreakdown || []).flatMap((currencyBreakdown) => [
          [currencyBreakdown.currency, [{ name: currencyBreakdown.currency, count: currencyBreakdown.total ?? currencyBreakdown.count ?? 0, currency: currencyBreakdown.currency }]],
          ['Collections', (currencyBreakdown.collections || []).map((item) => ({ ...item, currency: currencyBreakdown.currency }))],
          ['Categories', (currencyBreakdown.categories || []).map((item) => ({ ...item, currency: currencyBreakdown.currency }))],
          ['Type', (currencyBreakdown.type || []).map((item) => ({ ...item, currency: currencyBreakdown.currency }))]
        ])
      ],
      totalUsers: [['Users', [
        { name: 'Customers', count: DAILY_REPORT_PREVIEW_VALUES.totalCustomers },
        { name: 'Admins', count: DAILY_REPORT_PREVIEW_VALUES.totalAdmins },
        { name: 'Contributors', count: DAILY_REPORT_PREVIEW_VALUES.totalContributors },
        { name: 'Pending Users', count: DAILY_REPORT_PREVIEW_VALUES.pendingUsers },
        { name: 'Blocked Users', count: DAILY_REPORT_PREVIEW_VALUES.blockedUsers }
      ]]],
      totalAssets: [['Assets', [
        { name: 'Live Assets', count: DAILY_REPORT_PREVIEW_VALUES.liveAssets },
        { name: 'Pending Assets', count: DAILY_REPORT_PREVIEW_VALUES.pendingAssets },
        { name: 'Rejected Assets', count: DAILY_REPORT_PREVIEW_VALUES.rejectedAssets },
        { name: 'Deleted Assets (Last 30 Days)', count: DAILY_REPORT_PREVIEW_VALUES.deletedAssetsLast30Days }
      ]]],
      totalRevenueInr: [
        ['Currencies', DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown],
        ['Collections', DAILY_REPORT_PREVIEW_VALUES.collectionRevenueBreakdown],
        ['Categories', DAILY_REPORT_PREVIEW_VALUES.categoryRevenueBreakdown],
        ['Type', DAILY_REPORT_PREVIEW_VALUES.typeRevenueBreakdown]
      ],
      totalContributors: [['Contributor Status', [
        { name: 'Active', count: DAILY_REPORT_PREVIEW_VALUES.activeContributors },
        { name: 'Inactive', count: DAILY_REPORT_PREVIEW_VALUES.inactiveContributors },
        { name: 'Pending', count: DAILY_REPORT_PREVIEW_VALUES.pendingContributors },
        { name: 'Blocked', count: DAILY_REPORT_PREVIEW_VALUES.blockedContributors },
        { name: 'Deleted (Last 30 Days)', count: DAILY_REPORT_PREVIEW_VALUES.deletedContributorsLast30Days }
      ]]],
      totalCustomers: [['Customer Status', [
        { name: 'Active', count: DAILY_REPORT_PREVIEW_VALUES.activeCustomers },
        { name: 'Inactive', count: DAILY_REPORT_PREVIEW_VALUES.inactiveCustomers },
        { name: 'Pending', count: DAILY_REPORT_PREVIEW_VALUES.pendingCustomers },
        { name: 'Blocked', count: DAILY_REPORT_PREVIEW_VALUES.blockedCustomers },
        { name: 'Deleted (Last 30 Days)', count: DAILY_REPORT_PREVIEW_VALUES.deletedCustomersLast30Days }
      ]]]
    }[rowKey];

    const visibleBreakdowns = (breakdowns || []).filter(([, items]) => Array.isArray(items) && items.length > 0);
    const financialWindowMatch = rowKey.match(/^(revenue|discount|earnings)(Last7Days|Last30Days|CurrentMonth|CurrentFy|Last365Days)$/);
    if (visibleBreakdowns.length === 0 && rowKey !== 'totalRevenueInr' && rowKey !== 'totalDiscountInr' && rowKey !== 'totalEarningsInr' && !financialWindowMatch) return null;

    const formatRevenueValue = (value) => {
      const amount = Number(value || 0);
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
      }).format(amount);
    };
    const formatCurrencyValue = (value, item = {}) => new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: String(item.currency || 'USD').toUpperCase(),
      maximumFractionDigits: 2
    }).format(Number(value || 0));

    if (financialWindowMatch) {
      const currencySections = DAILY_REPORT_PREVIEW_VALUES[rowKey] || [];
      return (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 176, overflowY: 'auto', paddingRight: 4, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
          {renderSummaryBreakdownList({ title: 'Currencies', items: currencySections, isDarkMode, formatValue: formatCurrencyValue })}
          {currencySections.map((currencySection) => (
            <div key={currencySection.currency}>
              <div style={{ fontWeight: 800, fontSize: 12, color: isDarkMode ? '#bfdbfe' : '#1d4ed8', marginTop: 4 }}>{currencySection.currency}</div>
              {renderSummaryBreakdownList({ title: 'Collections', items: currencySection.collections, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Categories', items: currencySection.categories, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Type', items: currencySection.type, isDarkMode, formatValue: formatCurrencyValue })}
            </div>
          ))}
        </div>
      );
    }

    if (rowKey === 'totalRevenueInr') {
      const currencySections = DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown || [];
      return (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 176, overflowY: 'auto', paddingRight: 4, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
          {renderSummaryBreakdownList({ title: 'Currencies', items: DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown, isDarkMode, formatValue: formatCurrencyValue })}
          {currencySections.map((currencySection) => (
            <div key={currencySection.currency}>
              <div style={{ fontWeight: 800, fontSize: 12, color: isDarkMode ? '#bfdbfe' : '#1d4ed8', marginTop: 4 }}>{currencySection.currency}</div>
              {renderSummaryBreakdownList({ title: 'Collections', items: currencySection.collections, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Categories', items: currencySection.categories, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Type', items: currencySection.type, isDarkMode, formatValue: formatCurrencyValue })}
            </div>
          ))}
        </div>
      );
    }

    if (rowKey === 'totalDiscountInr') {
      const currencySections = DAILY_REPORT_PREVIEW_VALUES.discountCurrencyBreakdown || [];
      return (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 176, overflowY: 'auto', paddingRight: 4, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
          {renderSummaryBreakdownList({ title: 'Currencies', items: currencySections, isDarkMode, formatValue: formatCurrencyValue })}
          {currencySections.map((currencySection) => (
            <div key={currencySection.currency}>
              <div style={{ fontWeight: 800, fontSize: 12, color: isDarkMode ? '#bfdbfe' : '#1d4ed8', marginTop: 4 }}>{currencySection.currency}</div>
              {renderSummaryBreakdownList({ title: 'Collections', items: currencySection.collections, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Categories', items: currencySection.categories, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Type', items: currencySection.type, isDarkMode, formatValue: formatCurrencyValue })}
            </div>
          ))}
        </div>
      );
    }

    if (rowKey === 'totalEarningsInr') {
      const currencySections = DAILY_REPORT_PREVIEW_VALUES.earningsCurrencyBreakdown || [];
      return (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 176, overflowY: 'auto', paddingRight: 4, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
          {renderSummaryBreakdownList({ title: 'Currencies', items: currencySections, isDarkMode, formatValue: formatCurrencyValue })}
          {currencySections.map((currencySection) => (
            <div key={currencySection.currency}>
              <div style={{ fontWeight: 800, fontSize: 12, color: isDarkMode ? '#bfdbfe' : '#1d4ed8', marginTop: 4 }}>{currencySection.currency}</div>
              {renderSummaryBreakdownList({ title: 'Collections', items: currencySection.collections, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Categories', items: currencySection.categories, isDarkMode, formatValue: formatCurrencyValue })}
              {renderSummaryBreakdownList({ title: 'Type', items: currencySection.type, isDarkMode, formatValue: formatCurrencyValue })}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div style={{
        display: 'grid',
        gap: 4,
        marginTop: 10,
        maxHeight: 176,
        overflowY: 'auto',
        paddingRight: 4,
        color: isDarkMode ? '#cbd5e1' : '#475569',
        fontSize: 12,
        lineHeight: 1.5
      }}>
        {visibleBreakdowns.map(([title, items]) => renderSummaryBreakdownList({
          title,
          items,
          isDarkMode,
          formatValue: (rowKey === 'paymentFailedCount' || (rowKey === 'totalRevenueInr' && title === 'Currencies')) && items.some((item) => item.currency)
            ? formatCurrencyValue
            : rowKey === 'totalRevenueInr' && (title === 'Currencies' || title === 'Collections' || title === 'Categories' || title === 'Type')
              ? formatRevenueValue
            : undefined
        }))}
      </div>
    );
  };

  const toggleDailyReportSection = (key) => {
    setDailyReportSectionCollapsed((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const renderDailyReportSection = ({ key, title, options }) => {
    const isCollapsed = Boolean(dailyReportSectionCollapsed[key]);

    return (
      <React.Fragment key={key}>
        <div className="daily-report-settings-page__section" style={{ display: 'grid', gap: 12 }}>
          <button
            className="daily-report-settings-page__section-toggle"
            type="button"
            onClick={() => toggleDailyReportSection(key)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '12px 14px',
              borderRadius: 10,
              border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.12)',
              background: isDarkMode ? 'rgba(15, 23, 42, 0.78)' : '#f8fafc',
              color: isDarkMode ? '#f8fafc' : '#0f172a',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 14,
              textAlign: 'left'
            }}
            aria-expanded={!isCollapsed}
          >
            <span>{title}</span>
            <span style={{ fontSize: 16, lineHeight: 1 }}>{isCollapsed ? '▸' : '▾'}</span>
          </button>

          {!isCollapsed && (
            <div className="daily-report-settings-page__options-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              {options.map(({ key: optionKey, label }, index) => (
                <label className={`daily-report-settings-page__metric${dailyReportSettings.metrics?.[optionKey] ? ' is-selected' : ''}`} key={`${key}-${optionKey}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, background: isDarkMode ? 'rgba(15, 23, 42, 0.8)' : '#f8fafc', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', minHeight: 54 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(dailyReportSettings.metrics?.[optionKey])}
                    onChange={(e) => setDailyReportSettings((prev) => ({
                      ...prev,
                      metrics: {
                        ...prev.metrics,
                        [optionKey]: e.target.checked
                      }
                    }))}
                    aria-label={label}
                    style={{ width: 18, height: 18, accentColor: '#2563eb', flexShrink: 0 }}
                  />
                  <span style={{ color: isDarkMode ? '#e2e8f0' : '#0f172a', lineHeight: 1.35, fontSize: 13 }}>{label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="daily-report-settings-page__divider" style={{ borderTop: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.12)', margin: '16px 0 12px' }} />
      </React.Fragment>
    );
  };

  const saveDailyReportSettings = async () => {
    try {
      setDailyReportSettingsMessage('Saving settings...');
      const token = getEffectiveAuthToken();
      const response = await axios.post(`${API_BASE_URL}/admin/email/daily-report-settings`, dailyReportSettings, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        timeout: 15000
      });
      if (response.data?.ok) {
        if (response.data.settings) {
          setDailyReportSettings(response.data.settings);
        }
        setDailyReportSettingsMessage('Settings saved successfully.');
        toast.success('Daily report settings saved successfully.');
      }
    } catch (err) {
      console.error('Failed to save daily report settings:', err);
      setDailyReportSettingsMessage(err.code === 'ECONNABORTED'
        ? 'Saving timed out. Check that the backend and PostgreSQL are running.'
        : (err.response?.data?.detail || err.response?.data?.error || 'Failed to save settings. Please try again.'));
      toast.error('Failed to save daily report settings.');
    }
  };

  const loadDailyReportSettings = async () => {
    setDailyReportSettingsLoadError("");
    try {
      const token = getEffectiveAuthToken();
      const response = await axios.get(`${API_BASE_URL}/admin/email/daily-report-settings`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (response.data?.ok && response.data.settings === null) {
        return dailyReportSettings;
      }
      if (response.data?.ok && response.data.settings) {
        const settings = response.data.settings;
        const mergedSettings = {
          ...settings,
          metrics: {
            ...dailyReportSettings.metrics,
            ...(settings.metrics || {}),
            failedOrders: settings.metrics?.failedOrders ?? true,
            paymentFailedCount: settings.metrics?.paymentFailedCount ?? true,
            totalDiscountInr: settings.metrics?.totalDiscountInr ?? true,
            totalEarningsInr: settings.metrics?.totalEarningsInr ?? true,
            revenueLast7Days: settings.metrics?.revenueLast7Days ?? true,
            discountLast7Days: settings.metrics?.discountLast7Days ?? true,
            earningsLast7Days: settings.metrics?.earningsLast7Days ?? true,
            revenueLast30Days: settings.metrics?.revenueLast30Days ?? true,
            discountLast30Days: settings.metrics?.discountLast30Days ?? true,
            earningsLast30Days: settings.metrics?.earningsLast30Days ?? true,
            revenueCurrentMonth: settings.metrics?.revenueCurrentMonth ?? true,
            discountCurrentMonth: settings.metrics?.discountCurrentMonth ?? true,
            earningsCurrentMonth: settings.metrics?.earningsCurrentMonth ?? true,
            revenueCurrentFy: settings.metrics?.revenueCurrentFy ?? true,
            discountCurrentFy: settings.metrics?.discountCurrentFy ?? true,
            earningsCurrentFy: settings.metrics?.earningsCurrentFy ?? true,
            revenueLast365Days: settings.metrics?.revenueLast365Days ?? true,
            discountLast365Days: settings.metrics?.discountLast365Days ?? true,
            earningsLast365Days: settings.metrics?.earningsLast365Days ?? true
          }
        };
        setDailyReportSettings((prev) => ({ ...prev, ...mergedSettings }));
        return mergedSettings;
      }
      throw new Error("Daily report settings response was invalid.");
    } catch (err) {
      console.error('Failed to load daily report settings:', err);
      setDailyReportSettingsLoadError(
        err.response?.data?.error || "Unable to load daily report settings. Please retry."
      );
    }
    return null;
  };

  const openDailyReportPreview = async () => {
    const settings = await loadDailyReportSettings();
    if (settings && settings.enabled === false) {
      toast.info('Daily report is disabled. Enable it in Daily Report Settings first.');
      return;
    }
    setDailyReportPreviewData(null);
    setDailyReportPreviewOpen(true);
    setDailyReportPreviewPageOpen(true);
    if (typeof window !== "undefined") {
      const dailyReportPreviewUrl = `${adminBasePath}/email/daily-report-preview?tab=controls`;
      window.history.pushState({}, "", dailyReportPreviewUrl);
      setCurrentWindowPath(dailyReportPreviewUrl.replace(/\?.*$/, ""));
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };

  const closeDailyReportPreview = () => {
    setDailyReportPreviewOpen(false);
    setDailyReportPreviewPageOpen(false);
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", `${adminBasePath}?tab=controls`);
      setCurrentWindowPath(adminBasePath);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };

  const fetchDailyReportPreviewData = async () => {
    try {
      setDailyReportPreviewLoading(true);
      setDailyReportPreviewError('');
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_BASE_URL}/admin/email/daily-report-preview`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const summary = response.data?.summary;
      if (response.data?.ok !== true || !summary || typeof summary !== "object" || Array.isArray(summary)) {
        throw new Error(response.data?.error || 'Daily report preview response was invalid.');
      }
      setDailyReportPreviewData(summary);
    } catch (err) {
      console.error('Failed to fetch daily report preview:', err);
      setDailyReportPreviewError(err.response?.data?.detail || err.response?.data?.error || 'Daily report preview could not be loaded. Check the backend database setup.');
    } finally {
      setDailyReportPreviewLoading(false);
    }
  };

  const buildCompactDailyReportHtml = (summary = {}) => {
    const entries = Object.entries(summary || {}).filter(([key, value]) => {
      if (key === 'generatedAt') return false;
      if (value === null || value === undefined) return false;
      if (Array.isArray(value)) return false;
      return true;
    }).slice(0, 12);

    if (!entries.length) {
      return '<p>No summary data available.</p>';
    }

    const lines = entries.map(([key, value]) => {
      const label = String(key).replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      return `<p><strong>${label}:</strong> ${String(value)}</p>`;
    });

    return `<div>${lines.join('')}</div>`;
  };

  const getActiveDailyReportSmtp = () => ({
    ...(dailyReportSettings?.reportSmtp || {}),
    ...(dailyReportSmtpDraft || {})
  });

  const getSavedDailyReportSmtp = () => ({
    ...(dailyReportSettings?.reportSmtp || {})
  });

  const openDailyReportSmtpForm = async () => {
    const loadedSettings = await loadDailyReportSettings();
    const nextDraft = { ...((loadedSettings || dailyReportSettings).reportSmtp || {}) };
    setDailyReportSmtpDraft(nextDraft);
    setDailyReportSmtpMessage('');
    setDailyReportSmtpFormOpen(true);
  };

  const saveDailyReportSmtpSettings = async () => {
    try {
      setDailyReportSmtpSaving(true);
      setDailyReportSmtpMessage('Saving daily report SMTP settings...');
      const token = getEffectiveAuthToken();
      const savedSmtp = getActiveDailyReportSmtp();
      const response = await axios.post(`${API_BASE_URL}/admin/email/daily-report-settings`, {
        ...dailyReportSettings,
        reportSmtp: savedSmtp
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const mergedReportSmtp = { ...(dailyReportSettings?.reportSmtp || {}), ...savedSmtp };
      setDailyReportSettings((previous) => ({ ...previous, reportSmtp: mergedReportSmtp }));
      setDailyReportSmtpDraft(mergedReportSmtp);
      if (response.data?.settings) setDailyReportSettings(response.data.settings);
      setDailyReportSmtpMessage('Daily report SMTP settings saved.');
    } catch (err) {
      setDailyReportSmtpMessage(err.response?.data?.error || 'Failed to save daily report SMTP settings.');
    } finally {
      setDailyReportSmtpSaving(false);
    }
  };

  const verifyDailyReportSmtpSettings = async () => {
    try {
      setDailyReportSmtpSaving(true);
      setDailyReportSmtpMessage('Verifying daily report SMTP settings...');
      const token = getEffectiveAuthToken();
      const activeSmtp = getActiveDailyReportSmtp();
      await axios.post(`${API_BASE_URL}/admin/email/verify`, activeSmtp, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      setDailyReportSmtpDraft(activeSmtp);
      setDailyReportSmtpMessage('Daily report SMTP settings verified successfully.');
    } catch (err) {
      setDailyReportSmtpMessage(err.response?.data?.error || err.response?.data?.detail || 'Failed to verify daily report SMTP settings.');
    } finally {
      setDailyReportSmtpSaving(false);
    }
  };

  const sendDailyReportNow = async () => {
    const recipient = String(dailyReportTestMailRecipient || '').trim();
    if (!recipient) {
      setDailyReportSmtpMessage('Enter a recipient email before sending the test mail.');
      return;
    }

    try {
      setDailyReportSmtpSaving(true);
      setDailyReportSmtpMessage('Sending test mail...');
      const token = getEffectiveAuthToken();
      const previewResponse = await axios.get(`${API_BASE_URL}/admin/email/daily-report-preview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });

      const previewSummary = previewResponse.data?.summary || {};
      const previewHtml = previewResponse.data?.html || buildCompactDailyReportHtml(previewSummary);
      const activeSmtp = getSavedDailyReportSmtp();

      await axios.post(`${API_BASE_URL}/admin/email/send-test`, {
        ...activeSmtp,
        to: recipient,
        subject: previewResponse.data?.subject || 'GFXunlimit Daily Report',
        body: previewHtml
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      setDailyReportSmtpMessage('Test mail sent successfully.');
      setDailyReportTestMailOpen(false);
    } catch (err) {
      setDailyReportSmtpMessage(err.response?.data?.error || 'Failed to send daily report.');
    } finally {
      setDailyReportSmtpSaving(false);
    }
  };

  useEffect(() => {
    if (dailyReportPreviewOpen && !dailyReportPreviewData) {
      fetchDailyReportPreviewData();
    }
  }, [dailyReportPreviewOpen, dailyReportPreviewData]);

  useEffect(() => {
    if (emailModal === 'dailyReportSettings' || isDailyReportSettingsRouteOpen) {
      setDailyReportSettingsMessage('');
      loadDailyReportSettings();
    }
  }, [emailModal, isDailyReportSettingsRouteOpen]);

  const loadDailyReportSchedules = async () => {
    try {
      setDailyReportSchedulesLoading(true);
      setDailyReportSchedulesLoadError("");
      setDailyReportScheduleMessage('');
      const token = getEffectiveAuthToken();
      const response = await axios.get(`${API_BASE_URL}/admin/email/daily-report-schedules`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const schedules = Array.isArray(response.data) ? response.data : response.data?.schedules;
      if (!Array.isArray(schedules)) {
        throw new Error("Daily report schedules response was invalid.");
      }
      setDailyReportSchedules(schedules);
    } catch (err) {
      console.error('Error loading schedules:', err);
      setDailyReportSchedulesLoadError(err.response?.data?.error || 'Failed to load saved schedules.');
    } finally {
      setDailyReportSchedulesLoading(false);
    }
  };

  const previewSavedDailyReport = async (schedule) => {
    try {
      setDailyReportSchedulePreviewLoading(true);
      const token = getEffectiveAuthToken();
      const response = await axios.get(`${API_BASE_URL}/admin/email/daily-report-preview?scheduleId=${encodeURIComponent(schedule.id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const summary = response.data?.summary;
      if (
        response.data?.ok !== true ||
        !summary ||
        typeof summary !== "object" ||
        Array.isArray(summary) ||
        typeof response.data.html !== "string"
      ) {
        throw new Error("Saved schedule preview response was invalid.");
      }
      setDailyReportSchedulePreviewHtml(response.data.html);
      setDailyReportSchedulePreviewData(summary);
    } catch (err) {
      setDailyReportScheduleMessage(err.response?.data?.error || err.message || 'Failed to load saved schedule preview');
    } finally {
      setDailyReportSchedulePreviewLoading(false);
    }
  };

  const saveDailyReportSchedule = async () => {
    if (!dailyReportScheduleName.trim()) {
      setDailyReportScheduleMessage('Please enter a schedule name');
      return;
    }

    try {
      setDailyReportScheduleSaving(true);
      setDailyReportScheduleMessage('');
      const scheduleSettings = dailyReportScheduleSnapshot || dailyReportSettings;

      if (editingScheduleId) {
        const token = getEffectiveAuthToken();
        await axios.put(`${API_BASE_URL}/admin/email/daily-report-schedules/${editingScheduleId}`, {
          name: dailyReportScheduleName,
          time: dailyReportScheduleTime,
          frequency: dailyReportScheduleFrequency,
          reportSettings: {
            enabled: scheduleSettings.enabled,
            email: dailyReportScheduleEmail || scheduleSettings.email,
            time: dailyReportScheduleTime,
            metrics: { ...(scheduleSettings.metrics || {}) },
            reportSmtp: { ...(scheduleSettings.reportSmtp || {}) }
          }
        }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        setDailyReportScheduleMessage('Schedule updated successfully');
      } else {
        const token = getEffectiveAuthToken();
        await axios.post(`${API_BASE_URL}/admin/email/daily-report-schedules`, {
          name: dailyReportScheduleName,
          time: dailyReportScheduleTime,
          frequency: dailyReportScheduleFrequency,
          reportSettings: {
            enabled: scheduleSettings.enabled,
            email: dailyReportScheduleEmail || scheduleSettings.email,
            time: dailyReportScheduleTime,
            metrics: { ...(scheduleSettings.metrics || {}) },
            reportSmtp: { ...(scheduleSettings.reportSmtp || {}) }
          }
        }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        setDailyReportScheduleMessage('Schedule saved successfully');
      }

      setDailyReportScheduleName('');
      setDailyReportScheduleTime('09:00');
      setDailyReportScheduleFrequency('daily');
      setDailyReportScheduleEmail('');
      setDailyReportScheduleSnapshot(null);
      setEditingScheduleId(null);
      await loadDailyReportSchedules();
    } catch (err) {
      console.error('Error saving schedule:', err);
      setDailyReportScheduleMessage('Failed to save schedule');
    } finally {
      setDailyReportScheduleSaving(false);
    }
  };

  const deleteSchedule = async (id) => {
    if (!window.confirm('Delete this schedule?')) return;
    try {
      const token = getEffectiveAuthToken();
      await axios.delete(`${API_BASE_URL}/admin/email/daily-report-schedules/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      await loadDailyReportSchedules();
    } catch (err) {
      console.error('Error deleting schedule:', err);
    }
  };

  const startEditSchedule = (schedule) => {
    const scheduleSettings = schedule.report_settings || {};
    setEditingScheduleId(schedule.id);
    setDailyReportScheduleName(schedule.name);
    setDailyReportScheduleTime(schedule.time);
    setDailyReportScheduleFrequency(schedule.frequency);
    setDailyReportScheduleEmail(scheduleSettings.email || "");
    setDailyReportScheduleSnapshot(null);
    setDailyReportSettings((previous) => ({
      ...previous,
      enabled: scheduleSettings.enabled ?? previous.enabled,
      email: scheduleSettings.email || previous.email,
      time: scheduleSettings.time || previous.time,
      metrics: {
        ...(previous.metrics || {}),
        ...(scheduleSettings.metrics || {})
      },
      reportSmtp: {
        ...(previous.reportSmtp || {}),
        ...(scheduleSettings.reportSmtp || {})
      }
    }));
  };

  const openDailyReportScheduleFromPreview = () => {
    const snapshot = {
      enabled: dailyReportSettings.enabled,
      email: dailyReportSettings.email,
      metrics: { ...(dailyReportSettings.metrics || {}) },
      reportSmtp: { ...(dailyReportSettings.reportSmtp || {}) }
    };
    setDailyReportScheduleSnapshot(snapshot);
    setDailyReportScheduleEmail(snapshot.email || "");
    setDailyReportScheduleName(`Daily Report ${dailyReportScheduleTime}`);
    setDailyReportScheduleFrequency("daily");
    setEditingScheduleId(null);
    setDailyReportSchedulingOpen(true);
  };

  useEffect(() => {
    if (dailyReportSchedulingOpen) {
      loadDailyReportSchedules();
      loadDailyReportSettings();
    }
  }, [dailyReportSchedulingOpen]);

  const renderDailyReportSettingsContent = () => (
    <div className="daily-report-settings-page" role="dialog" aria-modal="true" aria-label="Daily Report Settings" onClick={(e) => e.stopPropagation()} style={{ display: 'grid', gap: 18, maxHeight: isDailyReportSettingsPage ? 'none' : '72vh', overflowY: isDailyReportSettingsPage ? 'visible' : 'auto', paddingRight: 4 }}>
      <header className="daily-report-settings-page__header">
        <div className="daily-report-settings-page__eyebrow">Email automation · Report content</div>
        <h3 className="daily-report-settings-page__title">Daily Report Settings</h3>
        <p className="daily-report-settings-page__description">Choose the metrics included in your automated daily summary.</p>
      </header>
      {dailyReportSettingsLoadError && (
        <div role="alert" style={{ color: "#b91c1c" }}>
          {dailyReportSettingsLoadError}{" "}
          <button type="button" onClick={loadDailyReportSettings}>Retry</button>
        </div>
      )}

      {dailyReportSettingsMessage && (
        <div role="status" style={{ color: dailyReportSettingsMessage.startsWith('Failed') ? '#b91c1c' : '#166534', fontSize: 13, fontWeight: 600 }}>
          {dailyReportSettingsMessage}
        </div>
      )}

      <div className="daily-report-settings-page__global-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => {
            const allSectionKeys = [
              'websiteOverview',
              'assetStatistics',
              'downloads',
              'salesRevenue',
              'contributorStatistics',
              'userActivity',
              'systemAdmin',
              'marketing',
              'general'
            ];

            setDailyReportSectionCollapsed((prev) => {
              const next = { ...prev };
              allSectionKeys.forEach((key) => {
                next[key] = true;
              });
              return next;
            });
          }}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.1)',
            background: isDarkMode ? 'rgba(148,163,184,0.08)' : '#f8fafc',
            color: isDarkMode ? '#f8fafc' : '#0f172a',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: 11,
            lineHeight: 1.2
          }}
        >
          Collapse all
        </button>
        <button
          type="button"
          onClick={() => {
            const allSectionKeys = [
              'websiteOverview',
              'assetStatistics',
              'downloads',
              'salesRevenue',
              'contributorStatistics',
              'userActivity',
              'systemAdmin',
              'marketing',
              'general'
            ];

            setDailyReportSectionCollapsed((prev) => {
              const next = { ...prev };
              allSectionKeys.forEach((key) => {
                next[key] = false;
              });
              return next;
            });
          }}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: isDarkMode ? '1px solid rgba(96,165,250,0.35)' : '1px solid rgba(37,99,235,0.18)',
            background: isDarkMode ? 'rgba(37,99,235,0.12)' : '#eff6ff',
            color: isDarkMode ? '#dbeafe' : '#1d4ed8',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: 11,
            lineHeight: 1.2,
            boxShadow: isDarkMode ? 'inset 0 0 0 1px rgba(96,165,250,0.15)' : 'none'
          }}
        >
          Expand all
        </button>
        <button
          type="button"
          onClick={() => setDailyReportSettings((prev) => ({
            ...prev,
            metrics: Object.fromEntries(ALL_DAILY_REPORT_OPTIONS.map(({ key }) => [key, true]))
          }))}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: isDarkMode ? '1px solid rgba(96,165,250,0.35)' : '1px solid rgba(37,99,235,0.18)',
            background: isDarkMode ? 'rgba(37,99,235,0.12)' : '#eff6ff',
            color: isDarkMode ? '#dbeafe' : '#1d4ed8',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: 11,
            lineHeight: 1.2,
            boxShadow: isDarkMode ? 'inset 0 0 0 1px rgba(96,165,250,0.15)' : 'none'
          }}
        >
          Select all
        </button>
        <button
          type="button"
          onClick={() => setDailyReportSettings((prev) => ({
            ...prev,
            metrics: Object.fromEntries(ALL_DAILY_REPORT_OPTIONS.map(({ key }) => [key, false]))
          }))}
          style={{
            padding: '6px 10px',
            borderRadius: 999,
            border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.1)',
            background: isDarkMode ? 'rgba(148,163,184,0.08)' : '#f8fafc',
            color: isDarkMode ? '#f8fafc' : '#0f172a',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: 11,
            lineHeight: 1.2
          }}
        >
          None
        </button>
      </div>

      {[
        { key: 'websiteOverview', title: 'Website Overview', options: WEBSITE_OVERVIEW_OPTIONS },
        { key: 'assetStatistics', title: 'Asset Statistics', options: ASSET_STATISTICS_OPTIONS },
        { key: 'downloads', title: 'Downloads', options: DOWNLOADS_OPTIONS },
        { key: 'salesRevenue', title: 'Sales / Revenue', options: SALES_REVENUE_OPTIONS },
        { key: 'contributorStatistics', title: 'Contributor Statistics', options: CONTRIBUTOR_STATISTICS_OPTIONS },
        { key: 'userActivity', title: 'User Activity', options: USER_ACTIVITY_OPTIONS },
        { key: 'systemAdmin', title: 'System / Admin', options: SYSTEM_ADMIN_OPTIONS },
        { key: 'marketing', title: 'Marketing', options: MARKETING_OPTIONS }
      ].map((section) => (
        <React.Fragment key={section.key}>
          {renderDailyReportSection(section)}
        </React.Fragment>
      ))}

      <div className="daily-report-settings-page__section" style={{ display: 'grid', gap: 12 }}>
        <button
          className="daily-report-settings-page__section-toggle"
          type="button"
          onClick={() => toggleDailyReportSection('general')}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            padding: '12px 14px',
            borderRadius: 10,
            border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.12)',
            background: isDarkMode ? 'rgba(15, 23, 42, 0.78)' : '#f8fafc',
            color: isDarkMode ? '#f8fafc' : '#0f172a',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: 14,
            textAlign: 'left'
          }}
          aria-expanded={!Boolean(dailyReportSectionCollapsed.general)}
        >
          <span>General</span>
          <span style={{ fontSize: 16, lineHeight: 1 }}>{Boolean(dailyReportSectionCollapsed.general) ? '▸' : '▾'}</span>
        </button>

        {!Boolean(dailyReportSectionCollapsed.general) && (
          <div className="daily-report-settings-page__options-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            {DAILY_REPORT_METRIC_OPTIONS.map(({ key, label }, index) => (
            <label className={`daily-report-settings-page__metric${dailyReportSettings.metrics?.[key] ? ' is-selected' : ''}`} key={`${key}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, background: isDarkMode ? 'rgba(15, 23, 42, 0.8)' : '#f8fafc', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', minHeight: 54 }}>
                <input
                  type="checkbox"
                  checked={Boolean(dailyReportSettings.metrics?.[key])}
                  onChange={(e) => setDailyReportSettings((prev) => ({
                    ...prev,
                    metrics: {
                      ...prev.metrics,
                      [key]: e.target.checked
                    }
                  }))}
                  aria-label={label}
                  style={{ width: 18, height: 18, accentColor: '#2563eb', flexShrink: 0 }}
                />
                <span style={{ color: isDarkMode ? '#e2e8f0' : '#0f172a', lineHeight: 1.35, fontSize: 13 }}>{label}</span>
              </label>
            ))}
          </div>
        )}
        <div className="daily-report-settings-page__divider" style={{ borderTop: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.12)', margin: '16px 0 12px' }} />
      </div>

      <div className="daily-report-settings-page__footer-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => {
            if (isDailyReportSettingsPage || dailyReportSettingsPageOpen) {
              setDailyReportSettingsPageOpen(false);
              window.history.pushState({}, '', `${adminBasePath}?tab=controls`);
              setCurrentWindowPath(`${adminBasePath}`);
              window.dispatchEvent(new PopStateEvent('popstate'));
              return;
            }
            setEmailModal(null);
          }}
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            border: 'none',
            background: isDarkMode ? 'rgba(148,163,184,0.14)' : '#e2e8f0',
            color: isDarkMode ? '#f8fafc' : '#0f172a',
            cursor: 'pointer',
            fontWeight: 600
          }}
        >
          Close
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            saveDailyReportSettings();
          }}
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            border: 'none',
            background: '#2563eb',
            color: 'white',
            cursor: 'pointer',
            fontWeight: 700
          }}
        >
          Save settings
        </button>
      </div>
    </div>
  );

  const DAILY_REPORT_PREVIEW_VALUES = buildDailyReportPreviewValues(dailyReportPreviewData);
  const formatPaymentFailedCurrencyTotal = (item) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: String(item.currency || 'USD').toUpperCase(),
    maximumFractionDigits: 2
  }).format(Number(item.total ?? item.count ?? 0));
  const formatRevenueCurrencyTotal = (item) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: String(item.currency || item.name || 'USD').toUpperCase(),
    maximumFractionDigits: 2
  }).format(Number(item.total ?? item.count ?? 0));

  const LIVE_DAILY_REPORT_OPTIONS = [
    { key: 'totalUsers', label: 'Total Users' },
    { key: 'totalContributors', label: 'Total Contributors' },
    { key: 'totalCustomers', label: 'Total Customers' },
    { key: 'totalAssets', label: 'Total Assets' },
    { key: 'liveAssets', label: 'Live Assets' },
    { key: 'pendingAssets', label: 'Pending Assets' },
    { key: 'rejectedAssets', label: 'Rejected Assets' },
    { key: 'deletedAssetsLast30Days', label: 'Deleted Assets (Last 30 Days)' },
    { key: 'totalOrders', label: 'Total Orders' },
    { key: 'failedOrders', label: 'Failed Orders' },
    { key: 'paymentFailedCount', label: 'Payment Failed Value' },
    { key: 'totalRevenueInr', label: 'Revenue' },
    { key: 'totalDownloads', label: 'Total Downloads' },
    { key: 'last24HoursDownloads', label: 'Last 24 Hr Downloads' },
    { key: 'last7DaysDownloads', label: 'Last 7 Days Downloads' },
    { key: 'last30DaysDownloads', label: 'Last 30 Days Downloads' },
    { key: 'last365DaysDownloads', label: 'Last 365 Days Downloads' },
    { key: 'currentMonthDownloads', label: 'Current Month Downloads' },
    { key: 'currentFyDownloads', label: 'Current FY Downloads' }
  ];

  const DAILY_REPORT_METRIC_OPTIONS = LIVE_DAILY_REPORT_OPTIONS;
  const WEBSITE_OVERVIEW_OPTIONS = LIVE_DAILY_REPORT_OPTIONS.slice(0, 4);
  const ASSET_STATISTICS_OPTIONS = LIVE_DAILY_REPORT_OPTIONS.slice(4, 8);
  const DOWNLOADS_OPTIONS = [
    { key: 'totalDownloads', label: 'Total Downloads' },
    { key: 'last24HoursDownloads', label: 'Last 24 Hr Downloads' },
    { key: 'last7DaysDownloads', label: 'Last 7 Days Downloads' },
    { key: 'last30DaysDownloads', label: 'Last 30 Days Downloads' },
    { key: 'last365DaysDownloads', label: 'Last 365 Days Downloads' },
    { key: 'currentMonthDownloads', label: 'Current Month Downloads' },
    { key: 'currentFyDownloads', label: 'Current FY Downloads' }
  ];
  const SALES_REVENUE_OPTIONS = [
    { key: 'totalOrders', label: 'Total Orders' },
    { key: 'failedOrders', label: 'Failed Orders' },
    { key: 'paymentFailedCount', label: 'Payment Failed Value' },
    { key: 'totalRevenueInr', label: 'Revenue' },
    { key: 'totalDiscountInr', label: 'Discount' },
    { key: 'totalEarningsInr', label: 'Earnings' },
    { key: 'revenueLast7Days', label: 'Revenue 7 Days' },
    { key: 'discountLast7Days', label: 'Discount 7 Days' },
    { key: 'earningsLast7Days', label: 'Earnings 7 Days' },
    { key: 'revenueLast30Days', label: 'Revenue Last 30 Days' },
    { key: 'discountLast30Days', label: 'Discount Last 30 Days' },
    { key: 'earningsLast30Days', label: 'Earnings Last 30 Days' },
    { key: 'revenueCurrentMonth', label: 'Revenue Current Month' },
    { key: 'discountCurrentMonth', label: 'Discount Current Month' },
    { key: 'earningsCurrentMonth', label: 'Earnings Current Month' },
    { key: 'revenueCurrentFy', label: 'Revenue Current FY' },
    { key: 'discountCurrentFy', label: 'Discount Current FY' },
    { key: 'earningsCurrentFy', label: 'Earnings Current FY' },
    { key: 'revenueLast365Days', label: 'Revenue Last 365 Days' },
    { key: 'discountLast365Days', label: 'Discount Last 365 Days' },
    { key: 'earningsLast365Days', label: 'Earnings Last 365 Days' }
  ];
  const ALL_DAILY_REPORT_OPTIONS = [
    ...DAILY_REPORT_METRIC_OPTIONS,
    ...SALES_REVENUE_OPTIONS.filter(({ key }) => !DAILY_REPORT_METRIC_OPTIONS.some((option) => option.key === key))
  ];
  const CONTRIBUTOR_STATISTICS_OPTIONS = [
    { key: 'totalContributors', label: 'Total Contributors' },
    { key: 'totalCustomers', label: 'Total Customers' }
  ];
  const USER_ACTIVITY_OPTIONS = [
    { key: 'totalUsers', label: 'Total Users' },
    { key: 'last24HoursDownloads', label: 'Last 24 Hr Downloads' }
  ];
  const SYSTEM_ADMIN_OPTIONS = [
    { key: 'totalUsers', label: 'Total Users' },
    { key: 'totalOrders', label: 'Total Orders' }
  ];
  const MARKETING_OPTIONS = [
    { key: 'totalCustomers', label: 'Total Customers' },
    { key: 'totalRevenueInr', label: 'Revenue' },
    { key: 'totalDownloads', label: 'Total Downloads' }
  ];

  const DAILY_REPORT_PREVIEW_ROWS = [
    { key: 'totalAssets', label: 'Total Assets' },
    ...DAILY_REPORT_METRIC_OPTIONS.filter(({ key }) => key !== 'totalAssets'),
    ...SALES_REVENUE_OPTIONS.filter(({ key }) => !DAILY_REPORT_METRIC_OPTIONS.some((option) => option.key === key))
  ];
  const DAILY_REPORT_PREVIEW_GROUPS = [
    { key: 'overview', label: 'Website Overview', keys: ['totalUsers', 'totalContributors', 'totalCustomers', 'totalAssets'] },
    { key: 'assets', label: 'Asset Statistics', keys: ['liveAssets', 'pendingAssets', 'rejectedAssets', 'deletedAssetsLast30Days'] },
    { key: 'orders', label: 'Orders & Payments', keys: ['totalOrders', 'failedOrders', 'paymentFailedCount'] },
    { key: 'financial', label: 'Financial Performance', keys: ['totalRevenueInr', 'totalDiscountInr', 'totalEarningsInr', 'revenueLast7Days', 'discountLast7Days', 'earningsLast7Days', 'revenueLast30Days', 'discountLast30Days', 'earningsLast30Days', 'revenueCurrentMonth', 'discountCurrentMonth', 'earningsCurrentMonth', 'revenueCurrentFy', 'discountCurrentFy', 'earningsCurrentFy', 'revenueLast365Days', 'discountLast365Days', 'earningsLast365Days'] },
    { key: 'downloads', label: 'Downloads', keys: ['totalDownloads', 'last24HoursDownloads', 'last7DaysDownloads', 'last30DaysDownloads', 'last365DaysDownloads', 'currentMonthDownloads', 'currentFyDownloads'] }
  ];
  const getDailyReportPreviewGroups = () => {
    const selectedRows = DAILY_REPORT_PREVIEW_ROWS.filter((row) => Boolean(dailyReportSettings.metrics?.[row.key]));
    const assigned = new Set();
    const groups = DAILY_REPORT_PREVIEW_GROUPS.map((group) => {
      const rows = selectedRows.filter((row) => group.keys.includes(row.key));
      rows.forEach((row) => assigned.add(row.key));
      return { ...group, rows };
    }).filter((group) => group.rows.length > 0);
    const otherRows = selectedRows.filter((row) => !assigned.has(row.key));
    return otherRows.length ? [...groups, { key: 'other', label: 'Other Metrics', rows: otherRows }] : groups;
  };
  const ADMIN_MODAL_TITLES = {
    pricing: 'Pricing Settings',
    freeAssets: 'Free Asset Settings',
    subscriptionPlans: 'Subscription Plans',
    subscriptionPlanForm: 'Add New Subscription Plan',
    subscriptionSubscribers: 'Subscribed Customers',
    customSubscriptions: 'Custom Subscriptions',
    taxSettings: 'Tax Settings',
    invoiceTemplate: 'Invoice Template'
  };
  const buildAuthHeaders = () => {
    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  // Load custom card order for current admin
  useEffect(() => {
    const loadCardOrder = async () => {
      try {
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/card-layout-preferences`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (response.data && response.data.cardOrder && Array.isArray(response.data.cardOrder)) {
          setCardOrder(normalizeCardOrder(response.data.cardOrder));
        }
      } catch (err) {
        console.debug("No custom card order found, using defaults", err.message);
      }
    };
    
    if (tabParam === "controls") {
      loadCardOrder();
    }
  }, [tabParam]);

  const saveCardOrder = async (newOrder) => {
    const normalizedOrder = normalizeCardOrder(newOrder);
    setLayoutSaving(true);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.post(
        `${API_BASE_URL}/admin/card-layout-preferences`,
        { cardOrder: normalizedOrder },
        { headers: token ? { Authorization: ["Bearer", token].join(" ") } : {} }
      );
      setCardOrder(normalizedOrder);
      setIsLayoutEditMode(false);
      toast.success("Layout saved successfully");
    } catch (err) {
      console.error("Failed to save card order", err);
      toast.error("Failed to save layout");
    } finally {
      setLayoutSaving(false);
    }
  };

  const saveSitemapFilePath = async () => {
    setSitemapSettingsSaving(true);
    setSitemapSettingsMessage("");
    setSitemapSettingsError("");
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/sitemap-settings`,
        { path: sitemapFilePath },
        { headers: buildAuthHeaders() }
      );
      setSitemapFilePath(String(response.data?.path || ""));
      setSitemapSettingsMessage("Sitemap path saved.");
    } catch (error) {
      console.error("Failed to save sitemap path", error);
      setSitemapSettingsError(error.response?.data?.error || "Unable to save the sitemap path.");
    } finally {
      setSitemapSettingsSaving(false);
    }
  };

  const moveCard = (cardId, direction) => {
    const currentIndex = (Array.isArray(cardOrder) ? cardOrder : []).indexOf(cardId);
    if (currentIndex === -1) return;

    if (direction === "left" && currentIndex > 0) {
      const newOrder = [...cardOrder];
      [newOrder[currentIndex], newOrder[currentIndex - 1]] = [newOrder[currentIndex - 1], newOrder[currentIndex]];
      setCardOrder(newOrder);
    } else if (direction === "right" && currentIndex < cardOrder.length - 1) {
      const newOrder = [...cardOrder];
      [newOrder[currentIndex], newOrder[currentIndex + 1]] = [newOrder[currentIndex + 1], newOrder[currentIndex]];
      setCardOrder(newOrder);
    }
  };

  const fetchProfileForAccount = async ({ reportReadiness = false } = {}) => {
    const requestSequence = ++adminAccountRequestSequenceRef.current;
    const isStartupAdminAccountRoute = reportReadiness && Boolean(routeId) && tabParam === "myaccount" &&
      location.pathname === adminBasePath &&
      String(localStorage.getItem("userRole") || "").trim().toLowerCase() === "admin";
    if (isStartupAdminAccountRoute) reportResource("adminMyAccount", "loading", "", routeId);
    setAccountLoading(true);
    setAccountMessage("");
    try {
      const res = await axios.get(`${API_BASE_URL}/profile`, { headers: buildAuthHeaders() });
      if (requestSequence !== adminAccountRequestSequenceRef.current) return;
      const data = res?.data;
      if (!data || typeof data !== "object" || Array.isArray(data) || data.id == null) {
        throw new Error("Admin account profile response was invalid.");
      }
      setAccountUserId(data.id || null);
      setAccountForm((s) => ({ ...s, email: data.email || s.email, full_name: data.full_name || s.full_name }));
      if (isStartupAdminAccountRoute) reportResource("adminMyAccount", "ready", "", routeId);
    } catch (err) {
      if (requestSequence !== adminAccountRequestSequenceRef.current) return;
      console.error(err);
      setAccountMessage(err.response?.data || "Failed to load profile");
      if (isStartupAdminAccountRoute) {
        reportResource("adminMyAccount", "error", "Unable to load account details right now. Please retry.", routeId);
      }
    } finally {
      if (requestSequence === adminAccountRequestSequenceRef.current) setAccountLoading(false);
    }
  };

  const handleAccountField = (field, value) => setAccountForm((s) => ({ ...s, [field]: value }));

  const handleAccountSubmit = async () => {
    console.debug('handleAccountSubmit called', { accountForm, accountUserId });
    setAccountMessage("");
    setAccountLoading(true);
    try {
      // expose form to page for debugging
      if (typeof window !== 'undefined') {
        window.__lastAccountSubmit = { stage: 'start', payload: { ...accountForm }, ts: Date.now() };
      }
    } catch (e) {
      /* ignore */
    }
    // basic validation
    if (accountForm.newPassword && accountForm.newPassword !== accountForm.confirmPassword) {
      setAccountMessage("New password and confirmation do not match.");
      setAccountLoading(false);
      return;
    }

    try {
      // If changing password, call profile change endpoint which requires current password
      if (accountForm.newPassword) {
        if (!accountForm.currentPassword) {
          setAccountMessage("Current password is required to change password.");
          setAccountLoading(false);
          return;
        }
        try {
          console.debug('calling /profile/change-password', { currentPasswordProvided: !!accountForm.currentPassword });
          const resp = await axios.post(
            `${API_BASE_URL}/profile/change-password`,
            { currentPassword: accountForm.currentPassword, newPassword: accountForm.newPassword },
            { headers: buildAuthHeaders() }
          );
          console.debug('/profile/change-password response', resp && resp.status, resp && resp.data);
          if (typeof window !== 'undefined') window.__lastAccountSubmit = { stage: 'changed-password', resp: resp && resp.data, ts: Date.now() };
        } catch (err) {
          console.error('/profile/change-password failed', err?.response?.status, err?.response?.data || err.message);
          if (typeof window !== 'undefined') window.__lastAccountSubmit = { stage: 'change-password-failed', error: err?.response?.data || err.message, ts: Date.now() };
          throw err;
        }
      }

      // Update name / email (admin users can use admin users endpoint)
      if (accountUserId) {
        const payload = { full_name: accountForm.full_name || null, email: accountForm.email || null };
        if (accountForm.newPassword) payload.password = accountForm.newPassword;
        try {
          console.debug('calling PUT /admin/users/' + accountUserId, payload);
          const resp = await axios.put(`${API_BASE_URL}/admin/users/${accountUserId}`, payload, { headers: buildAuthHeaders() });
          console.debug('PUT /admin/users response', resp && resp.status, resp && resp.data);
          if (typeof window !== 'undefined') window.__lastAccountSubmit = { stage: 'updated-user', resp: resp && resp.data, ts: Date.now() };
        } catch (err) {
          console.error('PUT /admin/users failed', err?.response?.status, err?.response?.data || err.message);
          if (typeof window !== 'undefined') window.__lastAccountSubmit = { stage: 'update-user-failed', error: err?.response?.data || err.message, ts: Date.now() };
          throw err;
        }
      }

      // refresh local storage values
      if (accountForm.full_name) localStorage.setItem("fullName", accountForm.full_name);
      if (accountForm.email) localStorage.setItem("email", accountForm.email);

      setAccountMessage("Profile updated successfully.");
      setAccountForm((s) => ({ ...s, currentPassword: "", newPassword: "", confirmPassword: "" }));
    } catch (err) {
      console.error(err);
      setAccountMessage(err.response?.data || "Failed to update profile.");
    } finally {
      setAccountLoading(false);
    }
  };

  const normalizePricingSettingsResponse = (data = {}) => {
    const normalized = { ...data };

    if (normalized.custom_currency_rows) {
      normalized.custom_currency_rows = Array.isArray(normalized.custom_currency_rows)
        ? normalized.custom_currency_rows
        : (typeof normalized.custom_currency_rows === 'string' ? JSON.parse(normalized.custom_currency_rows) : []);
    } else {
      normalized.custom_currency_rows = [];
    }

    if (normalized.tax_settings) {
      normalized.tax_settings = Array.isArray(normalized.tax_settings)
        ? normalized.tax_settings
        : (typeof normalized.tax_settings === 'string' ? JSON.parse(normalized.tax_settings) : []);
    } else {
      normalized.tax_settings = [];
    }

    return normalized;
  };

  const getCurrencyRowsFromSettings = (settings = {}) => {
    const rows = [];
    const seen = new Set();
    const baseEntries = [
      ...DEFAULT_PRICING_CURRENCY_CODES.map((code) => ({ id: `base-${code}`, code, amount: settings?.[`${code.toLowerCase()}_amount`] ?? '' })),
      ...(Array.isArray(settings?.custom_currency_rows) ? settings.custom_currency_rows : [])
    ];

    baseEntries.forEach((entry, index) => {
      const code = String(entry?.code || entry?.currency || '').toUpperCase();
      if (!code) return;
      if (seen.has(code)) return;
      seen.add(code);
      rows.push({
        id: entry?.id || `${code}-${index}`,
        code,
        amount: entry?.amount ?? settings?.[`${code.toLowerCase()}_amount`] ?? ''
      });
    });

    if (rows.length === 0) {
      return DEFAULT_PRICING_CURRENCY_CODES.map((code) => ({ id: `base-${code}`, code, amount: '' }));
    }

    return rows;
  };

  const addPricingCurrencyRow = () => {
    setPricingCurrencyRows((prev) => {
      const usedCodes = new Set(prev.map((row) => row.code.toUpperCase()));
      const nextCode = [...DEFAULT_PRICING_CURRENCY_CODES, ...EXTRA_PRICING_CURRENCY_OPTIONS].find((code) => !usedCodes.has(code));
      return [
        ...prev,
        { id: `custom-${Date.now()}-${Math.random().toString(16).slice(2)}`, code: nextCode || 'USD', amount: '' }
      ];
    });
  };

  const getCurrencyOptionsForRow = (rowId, selectedCode) => {
    const usedCodes = new Set(
      pricingCurrencyRows
        .filter((row) => row.id !== rowId)
        .map((row) => row.code.toUpperCase())
    );

    return [...DEFAULT_PRICING_CURRENCY_CODES, ...EXTRA_PRICING_CURRENCY_OPTIONS].filter(
      (code) => !usedCodes.has(code) || code === selectedCode.toUpperCase()
    );
  };

  const fetchPricingSettings = async () => {
    setPricingLoading(true);
    setPricingMessage("");
    try {
      sessionStorage.setItem('fetchPricingCalled', 'YES-' + Date.now());
      const res = await axios.get(`${API_BASE_URL}/admin/settings/pricing`, { headers: buildAuthHeaders() });
      const normalized = normalizePricingSettingsResponse(res.data || {});
      sessionStorage.setItem('fetchPricingResponse', JSON.stringify(normalized));
      setPricingSettings(normalized);
      setPricingCurrencyRows(getCurrencyRowsFromSettings(normalized));
      sessionStorage.setItem('pricingSettingsSet', JSON.stringify(normalized));
      const parsed = Array.isArray(normalized.tax_settings) ? normalized.tax_settings : [];
      setTaxSettings(parsed.length > 0 ? parsed : [{ enabled: true, rate: 18, label: 'GST', id: 1 }]);
      return true;
    } catch (err) {
      sessionStorage.setItem('fetchPricingError', err.message);
      console.error(err);
      setPricingMessage("Unable to load pricing settings.");
      return false;
    } finally {
      setPricingLoading(false);
    }
  };

  const openPricingSettings = async () => {
    if (pricingOpening) return;
    setPricingOpening(true);
    setPricingMessage("");
    try {
      const loaded = await fetchPricingSettings();
      if (loaded) {
        setAdminModal("pricing");
      } else {
        toast.error("Unable to load pricing settings.");
      }
    } finally {
      setPricingOpening(false);
    }
  };

  const fetchContributorCommission = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/settings/contributor-commission`, { headers: buildAuthHeaders() });
      const percentage = Number(res.data?.percentage);
      if (Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
        setContributorCommission(percentage);
        setCommissionInput(String(percentage));
        localStorage.setItem("contributorCommission", String(percentage));
      }
    } catch (err) {
      console.error("Unable to load contributor commission", err);
    }
  };

  const savePricingSettings = async () => {
    sessionStorage.setItem('savePricingCalled', 'YES-' + Date.now());
    if (!pricingSettings) {
      sessionStorage.setItem('noPricingSettings', 'TRUE');
      return;
    }
    setPricingLoading(true);
    setPricingMessage("");
    try {
      const nextCurrencyMap = {};
      pricingCurrencyRows.forEach((row) => {
        const code = String(row.code || '').trim().toUpperCase();
        if (!code) return;
        nextCurrencyMap[`${code.toLowerCase()}_amount`] = Number(row.amount || 0);
      });

      const payload = {
        ...pricingSettings,
        ...nextCurrencyMap,
        custom_currency_rows: pricingCurrencyRows.filter((row) => !DEFAULT_PRICING_CURRENCY_CODES.includes(row.code.toUpperCase())),
        tax_settings: taxSettings
      };
      const headers = buildAuthHeaders();
      const url = `${API_BASE_URL}/admin/settings/pricing`;
      
      const logMsg = `=== SAVE PRICING SETTINGS ===\nURL: ${url}\nHeaders: ${JSON.stringify(headers)}\nPayload: ${JSON.stringify(payload)}`;
      console.log(logMsg);
      sessionStorage.setItem('lastSaveAttempt', logMsg);
      
      const res = await axios.post(url, payload, { headers });
      
      const responseMsg = `Response status: ${res.status}\nResponse data: ${JSON.stringify(res.data)}`;
      console.log(responseMsg);
      sessionStorage.setItem('lastSaveResponse', responseMsg);
      
      const normalized = normalizePricingSettingsResponse(res.data || pricingSettings || {});
      setPricingSettings(normalized);
      setPricingCurrencyRows(getCurrencyRowsFromSettings(normalized));

      const parsed = Array.isArray(normalized.tax_settings) ? normalized.tax_settings : [];
      setTaxSettings(parsed.length > 0 ? parsed : [{ enabled: true, rate: 18, label: 'GST', id: 1 }]);

      sessionStorage.setItem('lastSaveStatus', 'SUCCESS');

      // Force a full reload from the backend so the modal state always reflects the latest saved values
      // and the current live exchange rates instead of stale local state.
      await fetchPricingSettings();
      setPricingMessage("Pricing settings saved successfully.");
    } catch (err) {
      const errorMsg = `=== SAVE ERROR ===\nError: ${err.message}\nStatus: ${err.response?.status}\nResponse: ${JSON.stringify(err.response?.data)}`;
      console.error(errorMsg);
      sessionStorage.setItem('lastSaveError', errorMsg);
      setPricingMessage(err.response?.data?.error || err.response?.data || "Failed to save pricing settings.");
      sessionStorage.setItem('lastSaveStatus', 'FAILED');
    } finally {
      setPricingLoading(false);
    }
  };

  const fetchCreditPrice = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/settings/credit-price`, { headers: buildAuthHeaders() });
      setCreditPrices(Object.fromEntries([100, 200, 500, 1000].map((amount) => [amount, String(res.data?.credit_prices?.[amount] ?? amount)])));
    } catch (err) {
      setCreditPriceMessage("Unable to load credit price.");
    }
  };

  const saveCreditPrice = async () => {
    const prices = Object.fromEntries(Object.entries(creditPrices).map(([amount, price]) => [amount, Number(price)]));
    if (Object.values(prices).some((price) => !Number.isFinite(price) || price <= 0)) {
      setCreditPriceMessage("Each price must be greater than zero.");
      return;
    }

    setCreditPriceSaving(true);
    setCreditPriceMessage("");
    try {
      const res = await axios.post(
        `${API_BASE_URL}/admin/settings/credit-price`,
        { credit_prices: prices },
        { headers: buildAuthHeaders() }
      );
      setCreditPrices(Object.fromEntries([100, 200, 500, 1000].map((amount) => [amount, String(res.data?.credit_prices?.[amount] ?? prices[amount])] )));
      setCreditPriceMessage("Credit price saved.");
    } catch (err) {
      setCreditPriceMessage(err.response?.data?.error || "Failed to save credit price.");
    } finally {
      setCreditPriceSaving(false);
    }
  };

  const openRequestedCredits = async () => {
    setCreditPopup("requested");
    setRequestedCreditsLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/credit-requests`, { headers: buildAuthHeaders() });
      setRequestedCredits(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setRequestedCredits([]);
    } finally {
      setRequestedCreditsLoading(false);
    }
  };

  const updateCreditRequestStatus = async (orderId, status) => {
    setRequestedCreditsActionLoading(true);
    try {
      await axios.put(`${API_BASE_URL}/admin/credit-requests/${orderId}/status`, { status }, { headers: buildAuthHeaders() });
      setRequestedCredits((previous) => previous.map((request) => request.order_id === orderId ? { ...request, order_status: status === "approved" ? "completed" : "cancelled", payment_status: status === "approved" ? "paid" : "failed" } : request));
    } catch (err) {
      setCreditPriceMessage(err.response?.data?.error || "Failed to update credit request.");
    } finally {
      setRequestedCreditsActionLoading(false);
    }
  };

  const manualUpdateCurrencyRates = async () => {
    setCurrencyUpdateLoading(true);
    setPricingMessage("");
    try {
      const headers = buildAuthHeaders();
      const res = await axios.post(`${API_BASE_URL}/admin/settings/currency-update`, {}, { headers });
      
      if (res.data.success) {
        setPricingMessage("Currency rates updated successfully! ✅");
        // Refresh pricing settings to reflect updated rates
        await fetchPricingSettings();
      } else {
        setPricingMessage("Failed to update currency rates: " + res.data.message);
      }
    } catch (err) {
      console.error(err);
      setPricingMessage(err.response?.data?.error || "Failed to update currency rates. Please try again.");
    } finally {
      setCurrencyUpdateLoading(false);
    }
  };

  const fetchFreeAssetSettings = async () => {
    setFreeAssetLoading(true);
    setFreeAssetMessage("");
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/settings/free-assets`, { headers: buildAuthHeaders() });
      setFreeAssetSettings(res.data || {});
    } catch (err) {
      console.error(err);
      setFreeAssetMessage("Unable to load free asset settings.");
    } finally {
      setFreeAssetLoading(false);
    }
  };

  const saveFreeAssetSettings = async () => {
    if (!freeAssetSettings) {
      return;
    }
    setFreeAssetLoading(true);
    setFreeAssetMessage("");
    try {
      const res = await axios.post(`${API_BASE_URL}/admin/settings/free-assets`, freeAssetSettings, { headers: buildAuthHeaders() });
      setFreeAssetSettings(res.data || freeAssetSettings);
      setFreeAssetMessage("Free asset settings saved successfully.");
    } catch (err) {
      console.error(err);
      setFreeAssetMessage(err.response?.data?.error || "Failed to save free asset settings.");
    } finally {
      setFreeAssetLoading(false);
    }
  };

  const fetchSubscriptionPlans = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/subscription-plans`, { headers: buildAuthHeaders() });
      setSubscriptionPlans(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(err);
      setSubscriptionPlans([]);
    }
  };

  const resetPlanForm = () => {
    setSelectedPlan(null);
    setPlanForm({
      name: "",
      short_description: "",
      icon: "",
      badge: "",
      color: "#2196f3",
      active: true,
      recommended: false,
      pricingAmount: "",
      pricingCurrency: "USD",
      duration: "monthly",
      durations: { monthly: true, "3_months": false, "6_months": false, "1_year": false, limited: false },
      durationPrices: { monthly: "", "3_months": "", "6_months": "", "1_year": "", limited: "" },
      startDate: "",
      endDate: "",
      downloads: ""
    });
    const currencies = getActivePlanCurrencies();
    setPlanCurrencyPrices(Object.fromEntries(currencies.map((currency) => [currency, { monthly: '', '3_months': '', '6_months': '', '1_year': '', limited: '' }])));
    setSubscriptionMessage("");
  };

  const getActivePlanCurrencies = () => {
    const currencies = pricingCurrencyRows
      .map((row) => String(row.code || '').trim().toUpperCase())
      .filter(Boolean);
    return currencies.length > 0 ? [...new Set(currencies)] : ['INR', 'USD', 'EUR'];
  };

  const convertPlanPriceFromInr = (amount, currency) => {
    if (currency === 'INR') return Number(amount || 0);
    const rate = Number(pricingSettings?.liveRates?.[currency] || 0);
    return rate > 0 ? Number((Number(amount || 0) * rate).toFixed(2)) : '';
  };

  const loadPlanIntoForm = (plan) => {
    setSelectedPlan(plan);
    setPlanForm({
      name: plan.name || "",
      short_description: plan.short_description || "",
      icon: plan.icon || "",
      badge: plan.badge || "",
      color: plan.color || "#2196f3",
      active: plan.active !== false,
      recommended: plan.recommended === true,
      pricingAmount: plan.pricing?.amount != null ? String(plan.pricing.amount) : "",
      pricingCurrency: plan.pricing?.currency || "USD",
      duration: plan.plan_settings?.duration || "monthly",
      durations: plan.plan_settings?.durations || { [plan.plan_settings?.duration || "monthly"]: true },
      durationPrices: plan.pricing?.prices || { [plan.plan_settings?.duration || "monthly"]: plan.pricing?.amount != null ? String(plan.pricing.amount) : "" },
      startDate: plan.plan_settings?.start_date || "",
      endDate: plan.plan_settings?.end_date || "",
      downloads: plan.download_limits?.downloads != null ? String(plan.download_limits.downloads) : ""
    });
    const currencies = getActivePlanCurrencies();
    const fallbackDuration = plan.plan_settings?.duration || "monthly";
    const durations = Object.keys(plan.plan_settings?.durations || { [fallbackDuration]: true });
    const storedPrices = plan.pricing?.currency_prices || {};
    const fallbackPrices = plan.pricing?.prices || { [fallbackDuration]: plan.pricing?.amount ?? "" };
    setPlanCurrencyPrices(Object.fromEntries(currencies.map((currency) => [currency, Object.fromEntries(durations.map((duration) => [duration, storedPrices[currency]?.[duration] ?? (currency === (plan.pricing?.currency || 'USD') ? fallbackPrices[duration] : convertPlanPriceFromInr(fallbackPrices[duration], currency))]))])));
    setSubscriptionMessage("");
  };

  const saveSubscriptionPlan = async () => {
    if (!planForm.name.trim()) {
      setSubscriptionMessage("A plan name is required.");
      return;
    }
    const selectedDurations = Object.keys(planForm.durations).filter((duration) => planForm.durations[duration]);
    const activeCurrencies = getActivePlanCurrencies();
    if (selectedDurations.length === 0) {
      setSubscriptionMessage("Select at least one duration.");
      return;
    }
    if (selectedDurations.includes("limited") && (!planForm.startDate || !planForm.endDate)) {
      setSubscriptionMessage("Start and end dates are required for a limited-time plan.");
      return;
    }
    if (selectedDurations.some((duration) => planForm.durationPrices[duration] === "" || Number(planForm.durationPrices[duration]) < 0)) {
      setSubscriptionMessage("Enter a valid price for every selected duration.");
      return;
    }
    if (activeCurrencies.some((currency) => selectedDurations.some((duration) => planCurrencyPrices[currency]?.[duration] === "" || planCurrencyPrices[currency]?.[duration] === undefined || Number(planCurrencyPrices[currency][duration]) < 0))) {
      setSubscriptionMessage("Enter a valid price for every selected duration and active currency.");
      return;
    }
    if (!planForm.downloads || Number(planForm.downloads) < 0) {
      setSubscriptionMessage("Downloads must be zero or greater.");
      return;
    }

    const payload = {
      id: selectedPlan?.id,
      name: planForm.name.trim(),
      short_description: planForm.short_description.trim(),
      icon: planForm.icon.trim(),
      badge: planForm.badge.trim(),
      color: planForm.color,
      display_order: planForm.active ? 0 : (selectedPlan?.display_order || 0),
      active: planForm.active,
      recommended: planForm.recommended,
      pricing: {
        amount: Number(planForm.durationPrices[selectedDurations[0]]) || 0,
        currency: planForm.pricingCurrency || "USD",
        prices: Object.fromEntries(selectedDurations.map((duration) => [duration, Number(planForm.durationPrices[duration])])),
        currency_prices: Object.fromEntries(activeCurrencies.map((currency) => [currency, Object.fromEntries(selectedDurations.map((duration) => [duration, Number(planCurrencyPrices[currency][duration])]))]))
      },
      download_limits: { downloads: Number(planForm.downloads) },
      licenses: [],
      asset_access: [],
      member_benefits: {},
      limitations: [],
      plan_settings: {
        duration: selectedDurations[0],
        durations: Object.fromEntries(selectedDurations.map((duration) => [duration, true])),
        start_date: selectedDurations.includes("limited") ? planForm.startDate : null,
        end_date: selectedDurations.includes("limited") ? planForm.endDate : null
      }
    };

    try {
      const res = await axios.post(`${API_BASE_URL}/admin/subscription-plans`, payload, { headers: buildAuthHeaders() });
      setSubscriptionMessage("Subscription plan saved successfully.");
      resetPlanForm();
      fetchSubscriptionPlans();
    } catch (err) {
      console.error(err);
      setSubscriptionMessage(err.response?.data?.error || "Failed to save subscription plan.");
    }
  };

  const fetchCustomSubscriptions = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/custom-subscriptions`, { headers: buildAuthHeaders() });
      setCustomSubscriptions(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(err);
      setCustomSubscriptions([]);
    }
  };

  const fetchSubscriptionSubscribers = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/admin/custom-subscriptions`, { headers: buildAuthHeaders() });
      setSubscriptionSubscribers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(err);
      setSubscriptionSubscribers([]);
    }
  };

  const resetCustomSubscriptionForm = () => {
    setCustomSubscriptionForm({
      customer_name: "",
      customer_email: "",
      base_plan: "",
      custom_pricing: "",
      status: "active"
    });
    setCustomSubscriptionMessage("");
  };

  const saveCustomSubscription = async () => {
    if (!customSubscriptionForm.customer_name.trim() || !customSubscriptionForm.customer_email.trim()) {
      setCustomSubscriptionMessage("Customer name and email are required.");
      return;
    }

    const payload = {
      customer_name: customSubscriptionForm.customer_name.trim(),
      customer_email: customSubscriptionForm.customer_email.trim(),
      base_plan: customSubscriptionForm.base_plan.trim() || null,
      custom_duration: null,
      custom_start_date: null,
      custom_end_date: null,
      custom_pricing: customSubscriptionForm.custom_pricing ? { amount: Number(customSubscriptionForm.custom_pricing) || 0 } : {},
      custom_permissions: {},
      status: customSubscriptionForm.status,
      admin_notes: {},
      activity_log: []
    };

    try {
      await axios.post(`${API_BASE_URL}/admin/custom-subscriptions`, payload, { headers: buildAuthHeaders() });
      setCustomSubscriptionMessage("Custom subscription created successfully.");
      resetCustomSubscriptionForm();
      fetchCustomSubscriptions();
    } catch (err) {
      console.error(err);
      setCustomSubscriptionMessage(err.response?.data?.error || "Failed to create custom subscription.");
    }
  };

  const persistSocialLinks = (nextLinks) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(SOCIAL_LINKS_STORAGE_KEY, JSON.stringify(nextLinks));
      window.dispatchEvent(new Event(SOCIAL_LINKS_EVENT));
    }
  };

  const updateSocialLink = (index, updates) => {
    setSocialLinks((prev) => prev.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...updates } : item
    ));
    setSocialLinksMessage("");
  };

  const saveSocialLink = (index, url) => {
    const nextLinks = socialLinks.map((item, itemIndex) => (
      itemIndex === index ? { ...item, url } : item
    ));
    setSocialLinks(nextLinks);
    persistSocialLinks(nextLinks);
    setSocialLinksMessage("Social links saved");
  };

  const savePaymentGatewaySettings = async (gateway, identifier) => {
    if (!identifier?.trim()) {
      setPaymentGatewayMessage("Please enter a valid identifier.");
      return;
    }

    setPaymentGatewaySaving(true);
    setPaymentGatewayMessage("");

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.post(
        `${API_BASE_URL}/admin/payment-settings`,
        { gateway, identifier: identifier.trim() },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      setPaymentGatewaySettings(res.data && typeof res.data === "object" ? res.data : {});
      setPaymentGatewayMessage("Saved successfully.");
      setPaymentGatewayIdentifier(identifier.trim());
    } catch (err) {
      console.error("Failed to save payment setting", err);
      setPaymentGatewayMessage("Failed to save. Please try again.");
    } finally {
      setPaymentGatewaySaving(false);
    }
  };

  const deletePaymentGateway = async (gateway) => {
    if (typeof window !== "undefined" && !window.confirm(`Delete ${gateway} payment gateway?`)) return;

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.post(
        `${API_BASE_URL}/admin/payment-settings`,
        { deleteGateway: gateway },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      setPaymentGatewaySettings(res.data && typeof res.data === "object" ? res.data : {});
      setPaymentGatewayOptions((prev) => prev.filter((item) => item !== gateway));
      setEnabledPaymentGateways(resolveEnabledPaymentGateways(res.data || {}));
      setSelectedPaymentGateway((selected) => selected === gateway ? null : selected);
      window.dispatchEvent(new Event("payment-gateways-updated"));
    } catch (err) {
      console.error("Failed to delete payment gateway", err);
      setPaymentGatewayMessage(err.response?.data?.error || "Failed to delete payment gateway. Please try again.");
    }
  };

  const saveSocialLinks = () => {
    persistSocialLinks(socialLinks);
    setSocialLinksMessage("Social links saved");
  };

  const fetchOtpSettings = async () => {
    setOtpSettingsSaved(null);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.get(`${API_BASE_URL}/admin/otp-settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const saved = typeof res.data?.is_saved === "boolean" ? res.data.is_saved : null;
      setOtpSettingsSaved(saved);
      setOtpSettings({
        default_recipient: res.data?.default_recipient || "",
        bcc_recipients: res.data?.bcc_recipients || "",
        login_subject: res.data?.login_subject || "Login OTP",
        registration_subject: res.data?.registration_subject || "Account Verification OTP",
        recovery_subject: res.data?.recovery_subject || "Password Recovery OTP",
        login_body: res.data?.login_body || "Hello {{full_name}},<br>Your login OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        registration_body: res.data?.registration_body || "Hello {{full_name}},<br>Your account verification OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        recovery_body: res.data?.recovery_body || "Hello {{full_name}},<br>Your password recovery OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        valid_minutes: saved === false
          ? ""
          : Number(res.data?.valid_minutes || 10)
      });
    } catch (err) {
      console.error("Failed to load OTP settings", err);
      setOtpSettingsMessage("Failed to load OTP settings.");
    }
  };

  const saveOtpSettings = async () => {
    try {
      setOtpSettingsSaving(true);
      setOtpSettingsMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.post(
        `${API_BASE_URL}/admin/otp-settings`,
        {
          ...otpSettings,
          valid_minutes: Number(otpSettings.valid_minutes) || 10,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setOtpSettingsSaved(true);
      setOtpSettings({
        default_recipient: res.data?.default_recipient || "",
        bcc_recipients: res.data?.bcc_recipients || "",
        login_subject: res.data?.login_subject || "Login OTP",
        registration_subject: res.data?.registration_subject || "Account Verification OTP",
        recovery_subject: res.data?.recovery_subject || "Password Recovery OTP",
        login_body: res.data?.login_body || "Hello {{full_name}},<br>Your login OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        registration_body: res.data?.registration_body || "Hello {{full_name}},<br>Your account verification OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        recovery_body: res.data?.recovery_body || "Hello {{full_name}},<br>Your password recovery OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
        valid_minutes: Number(res.data?.valid_minutes || 10)
      });
      setOtpSettingsMessage("OTP settings saved.");
    } catch (err) {
      console.error("Failed to save OTP settings", err);
      setOtpSettingsMessage(err.response?.data?.error || err.response?.data || err.message || "Failed to save OTP settings.");
    } finally {
      setOtpSettingsSaving(false);
    }
  };

  useEffect(() => {
    const usesSharedAdminLookups = !["controls", "users", "myaccount"].includes(tabParam);
    if (usesSharedAdminLookups && !isStartupAdminDashboard) {
      fetchCategories();
    }
    if (usesSharedAdminLookups) {
      fetchCollections({ reportReadiness: isStartupAdminDashboard });
    }

    if (isControlsTab) {
      fetchCategories();
      fetchCollections();
      fetchBrandingConfig();
      fetchOtpSettings();
      fetchCreditPrice();
      fetchContributorCommission();
      // settings are loaded when their modal opens to avoid unnecessary calls
    } else if (tabParam === "live-assets") {
      fetchApprovedImages();
    } else if (tabParam === "users") {
      fetchBrandingConfig();
      // honor the incoming status query param by mapping it to the user filter
      setUserFilter(statusFilter || "all");
    } else if (tabParam === "myaccount") {
      fetchProfileForAccount({ reportReadiness: true });
    } else {
      fetchImages();
    }
    setCurrentPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, tabParam, retryKey, routeId]);

  // Load admin settings on-demand when a modal opens
  useEffect(() => {
    if (!adminModal) return;
    if (adminModal === 'freeAssets') {
      fetchFreeAssetSettings();
    } else if (adminModal === 'subscriptionPlans') {
      fetchSubscriptionPlans();
    } else if (adminModal === 'subscriptionPlanForm') {
      fetchPricingSettings();
    } else if (adminModal === 'customSubscriptions') {
      fetchCustomSubscriptions();
    } else if (adminModal === 'subscriptionSubscribers') {
      fetchSubscriptionSubscribers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminModal]);

  const fetchLiveAssetIds = async ({ strict = false } = {}) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/images?limit=1000&page=1`);
      if (!Array.isArray(res?.data?.images)) {
        throw new Error("Live asset response was invalid.");
      }
      return new Set(res.data.images.map((image) => Number(image?.id)).filter(Number.isFinite));
    } catch (err) {
      console.error(err);
      if (strict) throw err;
      return new Set();
    }
  };

  const isAssetCurrentlyLive = (image) => {
    const normalizedStatus = String(image?.status || "").toLowerCase();
    if (normalizedStatus !== "approved") {
      return false;
    }

    return liveAssetIds.has(Number(image?.id));
  };

  const formatDuration = (seconds) => {
    if (seconds == null || Number.isNaN(seconds)) {
      return "—";
    }

    const rounded = Math.max(0, Math.round(seconds));
    const minutes = Math.floor(rounded / 60);
    const remainder = rounded % 60;

    return minutes > 0
      ? `${minutes}m ${String(remainder).padStart(2, "0")}s`
      : `${remainder}s`;
  };

  const fetchImages = async () => {
    const requestSequence = ++adminAssetRequestSequenceRef.current;
    const isStartupDashboard = isStartupAdminDashboard;
    const isStartupAdminRoute = location.pathname === adminBasePath &&
      String(localStorage.getItem("userRole") || "").trim().toLowerCase() === "admin" &&
      !["controls", "admin_dashboard", "backup", "restore", "live-assets", "users", "myaccount"].includes(tabParam);
    if (isStartupDashboard) reportResource("adminDashboard", "loading", "", routeId);
    if (isStartupAdminRoute) reportResource("adminRoute", "loading", "", routeId);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const nextLiveAssetIds = isStartupDashboard ? null : await fetchLiveAssetIds();
      if (requestSequence !== adminAssetRequestSequenceRef.current) return;
      if (nextLiveAssetIds) setLiveAssetIds(nextLiveAssetIds);
      const res = await axios.get(
        `${API_BASE_URL}/admin/images`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (requestSequence !== adminAssetRequestSequenceRef.current) return;
      if (!Array.isArray(res.data)) {
        throw new Error("Admin asset response was invalid.");
      }
      const assets = res.data;
      const normalizedStatus = statusFilter === "all" ? "" : statusFilter;
      const reviewedSince = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const filteredAssets = assets.filter((image) => {
        if (!normalizedStatus) return true;
        if (normalizedStatus === "reviewed") {
          const imageStatus = String(image.status || "").toLowerCase();
          const reviewTimestamp = Date.parse(image.reviewed_at || image.updated_at || image.created_at || "");
          return (
            (imageStatus === "approved" || imageStatus === "rejected")
            && Number.isFinite(reviewTimestamp)
            && reviewTimestamp >= reviewedSince
          );
        }
        return String(image.status || "").toLowerCase() === normalizedStatus;
      });

      setImages(sortTodayReviewedAssetsFirst(filteredAssets));
      if (isStartupDashboard) reportResource("adminDashboard", "ready", "", routeId);
      if (isStartupAdminRoute) reportResource("adminRoute", "ready", "", routeId);
    } catch (err) {
      if (requestSequence !== adminAssetRequestSequenceRef.current) return;
      console.error(err);
      setImages([]);
      if (isStartupDashboard) {
        reportResource(
          "adminDashboard",
          "error",
          "Unable to load the administrator dashboard. Please retry.",
          routeId
        );
      }
      if (isStartupAdminRoute) {
        reportResource(
          "adminRoute",
          "error",
          "Unable to load administrator assets. Please retry.",
          routeId
        );
      }
    }
  };

  const fetchApprovedImages = async () => {
    const requestSequence = ++liveAssetsRequestSequenceRef.current;
    setLiveAssetsLoading(true);
    setLiveAssetsError("");
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const nextLiveAssetIds = await fetchLiveAssetIds({ strict: true });
      if (requestSequence !== liveAssetsRequestSequenceRef.current) return [];
      const res = await axios.get(
        `${API_BASE_URL}/admin/images`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!Array.isArray(res.data)) {
        throw new Error("Approved assets response was invalid.");
      }
      if (requestSequence !== liveAssetsRequestSequenceRef.current) return [];
      const approvedImages = res.data.filter((image) => String(image.status || "").toLowerCase() === "approved");
      setLiveAssetIds(nextLiveAssetIds);
      setImages(sortTodayReviewedAssetsFirst(approvedImages));
      return approvedImages;
    } catch (err) {
      if (requestSequence !== liveAssetsRequestSequenceRef.current) return [];
      console.error(err);
      setLiveAssetsError("Unable to load live assets right now. Please retry.");
      return [];
    } finally {
      if (requestSequence === liveAssetsRequestSequenceRef.current) {
        setLiveAssetsLoading(false);
      }
    }
  };

  const getStoredCategories = () => {
    try {
      const cachedCategories = localStorage.getItem(CATEGORY_STORAGE_KEY);
      if (cachedCategories) {
        const parsed = JSON.parse(cachedCategories);
        if (Array.isArray(parsed)) {
          const sanitized = parsed
            .map((category) => ({
              ...category,
              id: category?.id ?? category?.name ?? Math.random().toString(36).slice(2),
              name: typeof category?.name === "string" ? category.name.trim() : ""
            }))
            .filter((category) => category.name);

          const isDefaultOnlyList = sanitized.length > 0 && sanitized.every((category) =>
            DEFAULT_CATEGORY_OPTIONS.some((fallback) => fallback.name.toLowerCase() === category.name.toLowerCase())
          );

          return isDefaultOnlyList ? [] : sanitized;
        }
      }
    } catch (err) {
      console.error("Invalid cached categories", err);
    }

    return [];
  };

  const persistCategories = (nextCategories) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(nextCategories));
    }
  };

  const persistCollections = (nextCollections) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(nextCollections));
    }
  };

  const fetchCategories = async () => {
    const fallbackCategories = getStoredCategories();
    setCategories(fallbackCategories);
    persistCategories(fallbackCategories);

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.get(
        `${API_BASE_URL}/admin/categories`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      const nextCategories = Array.isArray(res.data) ? res.data : [];
      setCategories(nextCategories);
      persistCategories(nextCategories);
    } catch (err) {
      console.error(err);
      setCategories(fallbackCategories);
      persistCategories(fallbackCategories);
    }
  };

  const normalizeCollectionList = (rawCollections) => {
    if (!Array.isArray(rawCollections)) return [];

    return rawCollections
      .map((collection) => {
        if (typeof collection === "string") {
          return { id: collection, name: collection, asset_count: 0, live_asset_count: 0 };
        }

        if (collection && typeof collection === "object") {
          const normalizedName = collection.name || collection.title || collection.label || "";
          if (!normalizedName) return null;

          const rawAssetCount = Number(
            collection.asset_count ??
            collection.assetCount ??
            collection.count ??
            collection.total_assets ??
            collection.asset_count_total ??
            0
          );
          const rawLiveAssetCount = Number(
            collection.live_asset_count ??
            collection.liveAssetCount ??
            collection.live_count ??
            0
          );

          return {
            id: collection.id ?? collection._id ?? normalizedName,
            name: normalizedName,
            asset_count: Number.isFinite(rawAssetCount) ? rawAssetCount : 0,
            live_asset_count: Number.isFinite(rawLiveAssetCount) ? rawLiveAssetCount : 0
          };
        }

        return null;
      })
      .filter(Boolean);
  };

  const fetchCollections = async ({ reportReadiness = false } = {}) => {
    const requestAdminCollections = async () => {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.get(
        `${API_BASE_URL}/admin/collections`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      return res;
    };

    if (reportReadiness && isStartupAdminDashboard) {
      reportResource("adminDashboardCollections", "loading", "", routeId);
      try {
        const response = await requestAdminCollections();
        if (!Array.isArray(response.data)) {
          throw new Error("Admin collections response was invalid.");
        }
        const nextCollections = normalizeCollectionList(response.data);
        setCollections(nextCollections);
        persistCollections(nextCollections);
        reportResource("adminDashboardCollections", "ready", "", routeId);
        return;
      } catch (error) {
        console.error("Failed to load dashboard collections", error);
        reportResource(
          "adminDashboardCollections",
          "error",
          "Unable to load administrator dashboard collections. Please retry.",
          routeId
        );
        return;
      }
    }

    try {
      const response = await requestAdminCollections();
      const nextCollections = normalizeCollectionList(response.data);
      if (Array.isArray(nextCollections)) {
        setCollections(nextCollections);
        persistCollections(nextCollections);
        if (nextCollections.length > 0) {
          return;
        }
      }
    } catch (err) {
      console.error("Failed to fetch admin collections", err);
    }

    try {
      const publicRes = await axios.get(`${API_BASE_URL}/collections`);
      const nextCollections = normalizeCollectionList(publicRes.data);
      if (Array.isArray(nextCollections)) {
        setCollections(nextCollections);
        persistCollections(nextCollections);
        if (nextCollections.length > 0) {
          return;
        }
      }
    } catch (publicErr) {
      console.error("Failed to fetch public collections", publicErr);
    }

    const cachedCollections = typeof window !== "undefined" ? window.localStorage.getItem(COLLECTION_STORAGE_KEY) : null;
    if (cachedCollections) {
      try {
        const parsed = JSON.parse(cachedCollections);
        const nextCollections = normalizeCollectionList(parsed);
        if (nextCollections.length > 0) {
          setCollections(nextCollections);
        }
      } catch (cacheErr) {
        console.error(cacheErr);
      }
    }
  };

  const fetchUsers = async ({ reportReadiness = false } = {}) => {
    const requestSequence = ++adminUsersRequestSequenceRef.current;
    const startupUsersResource = reportReadiness && Boolean(routeId) &&
      String(localStorage.getItem("userRole") || "").trim().toLowerCase() === "admin"
      ? isStartupAdminDashboard
        ? "adminDashboardUsers"
        : isUsersTab && location.pathname === adminBasePath
          ? "adminUsers"
          : null
      : null;
    if (startupUsersResource) reportResource(startupUsersResource, "loading", "", routeId);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.get(
        `${API_BASE_URL}/admin/users`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (requestSequence !== adminUsersRequestSequenceRef.current) return;
      if (!Array.isArray(res.data)) {
        throw new Error("Admin users response was invalid.");
      }
      setUsers(res.data.map(normalizeAdminUser));
      if (startupUsersResource) reportResource(startupUsersResource, "ready", "", routeId);
    } catch (err) {
      if (requestSequence !== adminUsersRequestSequenceRef.current) return;
      console.error(err);
      if (!startupUsersResource) setUsers([]);
      if (startupUsersResource) {
        reportResource(
          startupUsersResource,
          "error",
          startupUsersResource === "adminDashboardUsers"
            ? "Unable to load administrator dashboard users. Please retry."
            : "Unable to load users right now. Please retry.",
          routeId
        );
      }
    }
  };

  const fetchAdminEmailSettings = async ({ preserveDraft = false } = {}) => {
    setAdminEmailLoading(true);
    setAdminEmailLoaded(false);
    setAdminEmailError("");
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/admin-email`, {
        headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` }
      });
      if (typeof response.data?.email !== "string") {
        throw new Error("Admin email settings response was invalid.");
      }
      setAdminEmail(response.data.email);
      if (!preserveDraft) setAdminEmailDraft(response.data.email);
      setAdminEmailLoaded(true);
    } catch (error) {
      console.error("Failed to load admin email setting", error);
      setAdminEmailError(error.response?.data?.error || "Failed to load admin email setting.");
    } finally {
      setAdminEmailLoading(false);
    }
  };

  const sendAdminEmailOtp = async (event) => {
    event?.preventDefault();
    const email = adminEmailDraft.trim();
    if (!email) {
      setAdminEmailError("Enter a valid admin email address.");
      return;
    }

    setAdminEmailSendingOtp(true);
    setAdminEmailError("");
    setAdminEmailMessage("");
    try {
      const response = await axios.post(`${API_BASE_URL}/admin/admin-email/otp/send`, { email }, {
        headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` }
      });
      setAdminEmailOtpSent(true);
      setAdminEmailOtpCode("");
      setAdminEmailVerificationToken("");
      setAdminEmailResendCountdown(response.data?.resend_after_seconds || 60);
      setAdminEmailMessage(`A verification code was sent to ${email}.`);
    } catch (error) {
      console.error("Failed to send admin email verification code", error);
      const resendAfter = Number(error.response?.data?.resend_after_seconds);
      if (Number.isFinite(resendAfter) && resendAfter > 0) {
        setAdminEmailResendCountdown(resendAfter);
      }
      setAdminEmailError(error.response?.data?.error || "Failed to send the verification code.");
    } finally {
      setAdminEmailSendingOtp(false);
    }
  };

  const saveAdminEmail = async (event) => {
    event.preventDefault();
    const email = adminEmailDraft.trim();
    if (!adminEmailOtpSent) {
      await sendAdminEmailOtp(event);
      return;
    }
    if (!adminEmailVerificationToken && !/^\d{6}$/.test(adminEmailOtpCode.trim())) {
      setAdminEmailError("Enter the six-digit verification code.");
      return;
    }

    setAdminEmailSaving(true);
    setAdminEmailError("");
    setAdminEmailMessage("");
    try {
      let verificationToken = adminEmailVerificationToken;
      if (!verificationToken) {
        const verificationResponse = await axios.post(
          `${API_BASE_URL}/admin/admin-email/otp/verify`,
          { email, code: adminEmailOtpCode.trim() },
          { headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` } }
        );
        if (typeof verificationResponse.data?.verification_token !== "string") {
          throw new Error("Admin email verification response was invalid.");
        }
        verificationToken = verificationResponse.data.verification_token;
        setAdminEmailVerificationToken(verificationToken);
      }

      const response = await axios.put(
        `${API_BASE_URL}/admin/admin-email`,
        { email, verification_token: verificationToken },
        { headers: { Authorization: `Bearer ${getEffectiveAuthToken()}` } }
      );
      if (typeof response.data?.email !== "string") {
        throw new Error("Admin email save response was invalid.");
      }
      setAdminEmail(response.data.email);
      setAdminEmailDraft(response.data.email);
      setAdminEmailEditing(false);
      setAdminEmailOtpSent(false);
      setAdminEmailOtpCode("");
      setAdminEmailVerificationToken("");
      setAdminEmailResendCountdown(0);
      setAdminEmailMessage("Admin email saved.");
    } catch (error) {
      console.error("Failed to verify or save admin email setting", error);
      setAdminEmailError(error.response?.data?.error || "Failed to verify or save admin email setting.");
    } finally {
      setAdminEmailSaving(false);
    }
  };

  const openAdminEmailSettings = () => {
    setAdminEmailModalOpen(true);
    setAdminEmailMessage("");
    if (!adminEmailOtpSent) setAdminEmailEditing(false);
    fetchAdminEmailSettings({ preserveDraft: adminEmailOtpSent });
  };

  const closeAdminEmailSettings = () => {
    if (adminEmailSaving || adminEmailSendingOtp) return;
    setAdminEmailModalOpen(false);
  };

  const updateTaxFormStatus = async (user, status) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.put(`${API_BASE_URL}/admin/tax-forms/${user.id}/status`, { status }, { headers: { Authorization: `Bearer ${token}` } });

      if (status === "approved" || status === "rejected") {
        const configResponse = await axios.get(`${API_BASE_URL}/admin/email/tax-mail-config`, { headers: { Authorization: `Bearer ${token}` } });
        const template = configResponse.data?.templates?.[status];
        if (!template) throw new Error(`Missing tax mail ${status} template`);
        const rendered = renderTaxFormTemplate(template, user);
        const emailBody = rendered.body;

        const savedSmtp = configResponse.data?.smtp_settings || {};
        const smtpSettings = {
          sender_name: savedSmtp.sender_name || "GFXunlimit Tax Forms",
          sender_email: savedSmtp.sender_email || "",
          smtp_host: savedSmtp.smtp_host || "",
          smtp_port: Number(savedSmtp.smtp_port || 587),
          smtp_user: savedSmtp.smtp_user || "",
          smtp_pass: savedSmtp.smtp_pass || "",
          smtp_secure: Number(savedSmtp.smtp_port || 587) === 465,
        };

        if (!smtpSettings.sender_email || !smtpSettings.smtp_host || !smtpSettings.smtp_user || !smtpSettings.smtp_pass) {
          toast.warning("Tax SMTP settings are not configured. Status updated but email was not sent.");
        } else {
          await axios.post(`${API_BASE_URL}/admin/email/tax-mail/send-test`, {
            to: user.email,
            subject: rendered.subject || template.subject || "Tax form status update",
            body: emailBody,
            accentColor: template.accentColor,
            fontFamily: template.fontFamily,
            imageUrl: template.imageUrl,
          }, {
            headers: { Authorization: `Bearer ${token}` }
          });

          toast.success(`${status === "approved" ? "Approved" : "Rejected"} tax form email sent.`);
        }
      }

      await fetchUsers();
    } catch (err) {
      console.error(err);
      toast.error(`Failed to ${status} tax form.`);
    }
  };

  const sendTaxFormReminder = async (user) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.post(`${API_BASE_URL}/admin/tax-forms/${user.id}/reminder`, {}, { headers: { Authorization: `Bearer ${token}` } });

      const configResponse = await axios.get(`${API_BASE_URL}/admin/email/tax-mail-config`, { headers: { Authorization: `Bearer ${token}` } });
      const template = configResponse.data?.templates?.reminder;
      if (!template) throw new Error("Missing tax mail reminder template");
      const rendered = renderTaxFormTemplate(template, user);
      const emailBody = rendered.body;

      const savedSmtp = configResponse.data?.smtp_settings || {};
      const smtpSettings = {
        sender_name: savedSmtp.sender_name || "GFXunlimit Tax Forms",
        sender_email: savedSmtp.sender_email || "",
        smtp_host: savedSmtp.smtp_host || "",
        smtp_port: Number(savedSmtp.smtp_port || 587),
        smtp_user: savedSmtp.smtp_user || "",
        smtp_pass: savedSmtp.smtp_pass || "",
        smtp_secure: Number(savedSmtp.smtp_port || 587) === 465,
      };

      if (!smtpSettings.sender_email || !smtpSettings.smtp_host || !smtpSettings.smtp_user || !smtpSettings.smtp_pass) {
        toast.warning("Tax SMTP settings are not configured. Reminder notification was created but email was not sent.");
      } else {
        await axios.post(`${API_BASE_URL}/admin/email/tax-mail/send-test`, {
          to: user.email,
          subject: rendered.subject || template.subject || "Please Submit Your Tax Form",
          body: emailBody,
          accentColor: template.accentColor,
          fontFamily: template.fontFamily,
          imageUrl: template.imageUrl,
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });
        toast.success("Tax form reminder email sent.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to send tax form reminder.");
    }
  };

  useEffect(() => {
    if (!isUsersTab && !isCustomerDetailsTab) return undefined;
    const timer = setInterval(
      () => setCurrentTime(Date.now()),
      isCustomerDetailsTab ? 1000 : 60000
    );
    return () => clearInterval(timer);
  }, [isUsersTab, isCustomerDetailsTab]);

  // Ensure we refresh users when the users tab or the active user filter changes
  useEffect(() => {
    if (tabParam === "users" || tabParam === "controls" || isContributorDetailsTab || isTaxFormsTab || isControlsTaxFormsTab || isCustomerDetailsTab || isStartupAdminDashboard) {
      fetchUsers({ reportReadiness: isUsersTab || isStartupAdminDashboard });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam, routeId, retryKey, isContributorDetailsTab, isTaxFormsTab, isControlsTaxFormsTab, isCustomerDetailsTab, isStartupAdminDashboard]);

  useEffect(() => {
    if (!isContributorDetailsTab || !Array.isArray(users) || users.length === 0) return;

    const usernameParam = new URLSearchParams(location.search).get("username") || "";
    const normalizedUsername = usernameParam.trim().toLowerCase();
    if (!normalizedUsername) {
      return;
    }

    const matchingContributor = users.find((user) => String(user.username || "").trim().toLowerCase() === normalizedUsername);
    if (matchingContributor) {
      setSelectedContributor(matchingContributor);
      setContributorSearch("");
    }
  }, [isContributorDetailsTab, location.search, users]);

  const fetchBrandingConfig = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/branding`);
      setBrandingConfig(res.data || {});
    } catch (err) {
      console.error(err);
    }
  };

  const fetchBrandingLogoStorage = useCallback(async () => {
    setBrandingLogoStorageLoading(true);
    try {
      const [storageResult, policyImagesResult] = await Promise.allSettled([
        axios.get(`${API_BASE_URL}/admin/branding/logo-storage`, {
          headers: getAuthHeaders(),
        }),
        axios.get(`${API_BASE_URL}/admin/privacy-policy/images`, {
          headers: getAuthHeaders(),
        }),
      ]);
      if (storageResult.status === "rejected") throw storageResult.reason;
      const storageData = storageResult.value.data || null;
      setBrandingLogoStorageInfo(storageData);
      setBrandingLogoDirectoryDraft(String(storageData?.directoryPath || ""));
      setBrandingLogoStorageMessage("");
      if (policyImagesResult.status === "fulfilled") {
        setPrivacyPolicyImages(policyImagesResult.value.data || { cardIconImage: "", updatedAt: null });
      } else {
        console.error("Failed to load Privacy Policy card icon for branding storage", policyImagesResult.reason);
        setPrivacyPolicyImages({ cardIconImage: "", updatedAt: null });
      }
    } catch (error) {
      console.error("Failed to load branding asset storage settings", error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || "Unable to load branding asset storage settings."
      );
    } finally {
      setBrandingLogoStorageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isControlsDatabaseTab) fetchBrandingLogoStorage();
  }, [isControlsDatabaseTab, fetchBrandingLogoStorage]);

  const saveBrandingLogoDirectory = async () => {
    const directoryPath = brandingLogoDirectoryDraft.trim();
    if (!directoryPath) {
      setBrandingLogoStorageMessage("Choose an existing folder for future branding asset uploads.");
      return;
    }

    setBrandingLogoStorageSaving(true);
    setBrandingLogoStorageMessage("");
    try {
      const response = await axios.put(
        `${API_BASE_URL}/admin/branding/logo-storage`,
        { directoryPath },
        { headers: getAuthHeaders() }
      );
      setBrandingLogoStorageInfo(response.data || null);
      setBrandingLogoDirectoryDraft(String(response.data?.directoryPath || directoryPath));
      setBrandingLogoStorageMessage("Saved. New branding image uploads will use this folder.");
    } catch (error) {
      console.error("Failed to save branding asset storage folder", error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || "Unable to save branding asset storage folder."
      );
    } finally {
      setBrandingLogoStorageSaving(false);
    }
  };

  const migrateBrandingAsset = async (asset) => {
    const assetLabel = getBrandingAssetLabel(asset.assetType);
    setBrandingLogoMigrationSaving(true);
    setBrandingLogoStorageMessage("");
    try {
      const response = await axios.post(
        `${API_BASE_URL}/admin/branding/logo-storage/migrate`,
        {
          assetType: asset.assetType,
          filename: asset.filename,
          sourceDirectory: asset.sourceDirectory,
        },
        { headers: getAuthHeaders() }
      );
      setBrandingLogoStorageInfo(response.data || null);
      setBrandingLogoDirectoryDraft(String(response.data?.directoryPath || ""));
      setBrandingLogoStorageMessage(
        response.data?.migration?.cleanupWarning
          || (response.data?.migration?.migrated
            ? `${assetLabel} file migrated to the selected folder.`
            : `${assetLabel} file is already in the selected folder.`)
      );
    } catch (error) {
      console.error(`Failed to migrate the ${assetLabel} file`, error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || `Unable to migrate the ${assetLabel} file.`
      );
    } finally {
      setBrandingLogoMigrationSaving(false);
    }
  };

  const migratePrivacyPolicyCardIcon = async (asset) => {
    setBrandingLogoMigrationSaving(true);
    setBrandingLogoStorageMessage("");
    let uploadedImageUrl = "";
    let policySaved = false;
    try {
      const { data: policyResponse } = await axios.get(`${API_BASE_URL}/privacy-policy/content`, {
        headers: getAuthHeaders(),
      });
      const content = policyResponse?.content;
      if (!content?.hero || content.hero.cardIconImage !== asset.imageUrl) {
        throw new Error("The Privacy Policy card icon changed. Refresh the table and try again.");
      }

      const formData = new FormData();
      formData.append("privacyPolicyCardIcon", createPrivacyPolicyCardIconFile(asset.imageUrl));
      const { data: uploadResponse } = await axios.post(
        `${API_BASE_URL}/admin/branding`,
        formData,
        { headers: getAuthHeaders() }
      );
      uploadedImageUrl = uploadResponse?.privacyPolicyCardIcon || "";
      if (!isBrandingFileUrl(uploadedImageUrl)) {
        throw new Error("The branding upload did not return a valid Privacy Policy card icon path.");
      }

      const nextContent = {
        ...content,
        hero: { ...content.hero, cardIconImage: uploadedImageUrl },
      };
      await axios.put(
        `${API_BASE_URL}/admin/privacy-policy/content`,
        nextContent,
        { headers: getAuthHeaders() }
      );
      policySaved = true;

      let cleanupWarning = "";
      if (isBrandingFileUrl(asset.imageUrl)) {
        try {
          await axios.delete(`${API_BASE_URL}/admin/branding/page-content-image/privacy-policy/cardIconImage`, {
            data: { imageUrl: asset.imageUrl },
            headers: getAuthHeaders(),
          });
        } catch (error) {
          cleanupWarning = ` The previous image file could not be removed: ${error.response?.data?.error || error.message}.`;
          console.error("Migrated the Privacy Policy card icon but could not remove its previous file", error);
        }
      }

      await fetchBrandingLogoStorage();
      setBrandingLogoStorageMessage(`Privacy Policy card icon migrated to the selected folder.${cleanupWarning}`);
    } catch (error) {
      if (uploadedImageUrl && !policySaved) {
        try {
          await axios.delete(`${API_BASE_URL}/admin/branding/page-content-image/privacy-policy/cardIconImage`, {
            data: { imageUrl: uploadedImageUrl },
            headers: getAuthHeaders(),
          });
        } catch (cleanupError) {
          console.error("Failed to clean up an unsaved Privacy Policy card icon upload", cleanupError);
        }
      }
      console.error("Failed to migrate the Privacy Policy card icon", error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || error.message || "Unable to migrate the Privacy Policy card icon."
      );
    } finally {
      setBrandingLogoMigrationSaving(false);
    }
  };

  const deletePrivacyPolicyCardIcon = async (asset) => {
    if (typeof window !== "undefined" && !window.confirm(
      "Delete the Privacy Policy card icon and restore the default icon?"
    )) {
      return;
    }

    setBrandingLogoMigrationSaving(true);
    setBrandingLogoStorageMessage("");
    try {
      const { data: policyResponse } = await axios.get(`${API_BASE_URL}/privacy-policy/content`, {
        headers: getAuthHeaders(),
      });
      const content = policyResponse?.content;
      if (!content?.hero || content.hero.cardIconImage !== asset.imageUrl) {
        throw new Error("The Privacy Policy card icon changed. Refresh the table and try again.");
      }

      const nextContent = {
        ...content,
        hero: { ...content.hero, cardIconImage: "" },
      };
      await axios.put(
        `${API_BASE_URL}/admin/privacy-policy/content`,
        nextContent,
        { headers: getAuthHeaders() }
      );

      let cleanupWarning = "";
      if (isBrandingFileUrl(asset.imageUrl)) {
        try {
          await axios.delete(`${API_BASE_URL}/admin/branding/page-content-image/privacy-policy/cardIconImage`, {
            data: { imageUrl: asset.imageUrl },
            headers: getAuthHeaders(),
          });
        } catch (error) {
          cleanupWarning = ` The icon was removed, but its file could not be deleted: ${error.response?.data?.error || error.message}.`;
          console.error("Removed the Privacy Policy card icon but could not delete its file", error);
        }
      }

      setPrivacyPolicyImages({ cardIconImage: "", updatedAt: new Date().toISOString() });
      await fetchBrandingLogoStorage();
      setBrandingLogoStorageMessage(`Privacy Policy card icon deleted; the default icon is restored.${cleanupWarning}`);
    } catch (error) {
      console.error("Failed to delete the Privacy Policy card icon", error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || error.message || "Unable to delete the Privacy Policy card icon."
      );
    } finally {
      setBrandingLogoMigrationSaving(false);
    }
  };

  const deleteBrandingAssetFile = async (asset) => {
    if (asset.assetType === "privacyPolicyCardIcon") {
      await deletePrivacyPolicyCardIcon({
        ...asset,
        imageUrl: asset.imageUrl || `/api/files/branding/${encodeURIComponent(asset.filename)}`,
      });
      return;
    }

    const assetLabel = getBrandingAssetLabel(asset.assetType);
    const companyPageSlug = COMPANY_PAGE_HERO_SLUGS[asset.assetType];
    const deletesActiveCompanyPageHero = asset.active && Boolean(companyPageSlug);
    const deletesActiveHeroBanner = asset.active && asset.assetType === "heroBanner";
    const deletesActiveProfileIcon = asset.active && [
      "profileIconCustomer",
      "profileIconContributor",
      "profileIconAdmin",
    ].includes(asset.assetType);
    const deletesActiveSiteBranding = asset.active && ["logo", "favicon"].includes(asset.assetType);
    const confirmation = deletesActiveCompanyPageHero
      ? `Permanently delete the active ${assetLabel} image and restore the default artwork?`
      : deletesActiveHeroBanner
        ? "Permanently delete the active hero banner image and restore the default animated background?"
      : deletesActiveProfileIcon
        ? `Delete the active ${assetLabel} and restore its default icon?`
        : deletesActiveSiteBranding
          ? `Delete the active ${assetLabel} and restore the default ${asset.assetType === "logo" ? "text logo" : "favicon"}?`
        : `Permanently delete this inactive ${assetLabel} file?`;
    if (typeof window !== "undefined" && !window.confirm(confirmation)) {
      return;
    }

    setBrandingLogoMigrationSaving(true);
    setBrandingLogoStorageMessage("");
    try {
      const deleteUrl = deletesActiveCompanyPageHero
        ? `${API_BASE_URL}/admin/branding/company-page-hero/${companyPageSlug}`
        : deletesActiveProfileIcon
          ? `${API_BASE_URL}/admin/branding/profile-icon`
          : `${API_BASE_URL}/admin/branding/logo-storage/files`;
      const deleteConfig = deletesActiveCompanyPageHero
        ? { headers: getAuthHeaders() }
        : deletesActiveProfileIcon
          ? {
              data: { assetType: asset.assetType },
              headers: getAuthHeaders(),
            }
          : {
              data: {
                assetType: asset.assetType,
                filename: asset.filename,
                sourceDirectory: asset.sourceDirectory,
              },
              headers: getAuthHeaders(),
            };
      const response = await axios.delete(deleteUrl, deleteConfig);
      if (deletesActiveCompanyPageHero) {
        const nextBranding = response.data || {};
        setBrandingConfig(nextBranding);
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
        let localCacheWarning = "";
        try {
          const raw = window.localStorage.getItem("company-page-content");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Saved company page content is invalid.");
            }
            parsed[companyPageSlug] = {
              ...(parsed[companyPageSlug] && typeof parsed[companyPageSlug] === "object" ? parsed[companyPageSlug] : {}),
              heroImage: null,
            };
            window.localStorage.setItem("company-page-content", JSON.stringify(parsed));
          }
        } catch (error) {
          console.error(`Deleted the ${companyPageSlug} hero but could not clear its local page cache`, error);
          localCacheWarning = ` The local ${companyPageSlug} page cache could not be cleared; refresh that page to sync it.`;
        }
        const heroUrl = `/api/files/branding/${asset.filename}`;
        const heroStillInUse = Object.values(nextBranding).includes(heroUrl);
        setBrandingLogoStorageInfo((previous) => previous ? {
          ...previous,
          files: heroStillInUse
            ? (previous.files || []).map((file) => (
              file.filename === asset.filename && file.sourceDirectory === asset.sourceDirectory
                ? { ...file, active: true }
                : file
            ))
            : (previous.files || []).filter((file) => (
              file.filename !== asset.filename || file.sourceDirectory !== asset.sourceDirectory
            )),
        } : previous);
        setBrandingLogoStorageMessage(`${assetLabel} deleted; default artwork restored.${localCacheWarning}`);
      } else if (deletesActiveHeroBanner) {
        const nextBranding = response.data?.brandingConfig || {};
        setBrandingConfig(nextBranding);
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
        setBrandingLogoStorageInfo(response.data || null);
        setBrandingLogoStorageMessage("Hero banner image deleted; default animated background restored.");
      } else if (deletesActiveProfileIcon) {
        const nextBranding = response.data?.brandingConfig || {};
        setBrandingConfig(nextBranding);
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
        setBrandingLogoStorageInfo(response.data || null);
        setBrandingLogoStorageMessage(`${assetLabel} deleted; default icon restored.`);
      } else if (deletesActiveSiteBranding) {
        const nextBranding = response.data?.brandingConfig || {};
        setBrandingConfig(nextBranding);
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
        setBrandingLogoStorageInfo(response.data || null);
        const defaultAsset = asset.assetType === "logo" ? "text logo" : "favicon";
        setBrandingLogoStorageMessage(`${assetLabel} deleted; default ${defaultAsset} restored.`);
      } else {
        setBrandingLogoStorageInfo(response.data || null);
        setBrandingLogoStorageMessage(`${assetLabel} file deleted.`);
      }
    } catch (error) {
      console.error(`Failed to delete the ${assetLabel} file`, error);
      setBrandingLogoStorageMessage(
        error.response?.data?.error || `Unable to delete the ${assetLabel} file.`
      );
    } finally {
      setBrandingLogoMigrationSaving(false);
    }
  };

  useEffect(() => {
    setHeroBadge(brandingConfig?.heroBadge || HERO_BADGE_DEFAULT);
    setHeroHeadingLine1(brandingConfig?.heroHeadingLine1 || HERO_HEADING_LINE_1_DEFAULT);
    setHeroHeadingLine2(brandingConfig?.heroHeadingLine2 || HERO_HEADING_LINE_2_DEFAULT);
    setHeroParagraph(brandingConfig?.heroParagraph || HERO_PARAGRAPH_DEFAULT);
    setTopTab(brandingConfig?.topTab || TOP_TAB_DEFAULT);
  }, [brandingConfig]);

  const openHeroModal = (type) => {
    // Populate modal with the persisted branding values so editors see actual data
    setHeroBadge(brandingConfig?.heroBadge || HERO_BADGE_DEFAULT);
    setHeroHeadingLine1(brandingConfig?.heroHeadingLine1 || HERO_HEADING_LINE_1_DEFAULT);
    setHeroHeadingLine2(brandingConfig?.heroHeadingLine2 || HERO_HEADING_LINE_2_DEFAULT);
    setHeroParagraph(brandingConfig?.heroParagraph || HERO_PARAGRAPH_DEFAULT);
    setTopTab(brandingConfig?.topTab || TOP_TAB_DEFAULT);
    setHeroTextModal(type);
  };

  const uploadBranding = async (event) => {
    event.preventDefault();

    if (!brandingLogoFile && !brandingFaviconFile) {
      setBrandingMessage("Choose at least one file to upload.");
      return;
    }

    try {
      setBrandingUploading(true);
      setBrandingMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      if (brandingLogoFile) formData.append("logo", brandingLogoFile);
      if (brandingFaviconFile) formData.append("favicon", brandingFaviconFile);

      const res = await axios.post(
        `${API_BASE_URL}/admin/branding`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setBrandingLogoFile(null);
      setBrandingFaviconFile(null);
      setBrandingMessage("Branding updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      const errorMessage = err.response?.data?.error || err.response?.data || err.message || "Failed to update branding.";
      setBrandingMessage(errorMessage);
    } finally {
      setBrandingUploading(false);
    }
  };

  const uploadWatermark = async (event) => {
    event.preventDefault();

    if (!brandingWatermarkLogoFile && !brandingWatermarkFaviconFile) {
      setBrandingMessage("Choose at least one watermark file to upload.");
      return;
    }

    try {
      setBrandingUploading(true);
      setBrandingMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      if (brandingWatermarkLogoFile) formData.append("watermarkLogo", brandingWatermarkLogoFile);
      if (brandingWatermarkFaviconFile) formData.append("watermarkFavicon", brandingWatermarkFaviconFile);

      const res = await axios.post(
        `${API_BASE_URL}/admin/branding`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setBrandingWatermarkLogoFile(null);
      setBrandingWatermarkFaviconFile(null);
      setBrandingMessage("Watermark updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      const errorMessage = err.response?.data?.error || err.response?.data || err.message || "Failed to update watermark.";
      setBrandingMessage(errorMessage);
    } finally {
      setBrandingUploading(false);
    }
  };

  const uploadProfileIcons = async (event) => {
    event.preventDefault();

    if (!profileIconCustomerFile && !profileIconContributorFile && !profileIconAdminFile) {
      setBrandingMessage("Choose at least one profile icon PNG to upload.");
      return;
    }

    try {
      setBrandingUploading(true);
      setBrandingMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      if (profileIconCustomerFile) formData.append("profileIconCustomer", profileIconCustomerFile);
      if (profileIconContributorFile) formData.append("profileIconContributor", profileIconContributorFile);
      if (profileIconAdminFile) formData.append("profileIconAdmin", profileIconAdminFile);

      const res = await axios.post(`${API_BASE_URL}/admin/branding/profile-icons`, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setProfileIconCustomerFile(null);
      setProfileIconContributorFile(null);
      setProfileIconAdminFile(null);
      setBrandingMessage("Profile icons updated successfully.");
      window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
    } catch (err) {
      console.error(err);
      setBrandingMessage(err.response?.data?.error || err.response?.data || err.message || "Failed to update profile icons.");
    } finally {
      setBrandingUploading(false);
    }
  };

  const restoreDefaultProfileIcons = async () => {
    try {
      setBrandingUploading(true);
      setBrandingMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.delete(`${API_BASE_URL}/admin/branding/profile-icons`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setProfileIconCustomerFile(null);
      setProfileIconContributorFile(null);
      setProfileIconAdminFile(null);
      setBrandingMessage("Default profile icons restored.");
      window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
    } catch (err) {
      console.error(err);
      setBrandingMessage(err.response?.data?.error || err.response?.data || err.message || "Failed to restore default profile icons.");
    } finally {
      setBrandingUploading(false);
    }
  };

  const uploadHeroBanner = async () => {
    if (!heroBannerFile) {
      setHeroBannerMessage("Choose an image to upload before saving.");
      return;
    }

    try {
      setHeroBannerSaving(true);
      setHeroBannerMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      formData.append("heroBanner", heroBannerFile);

      const res = await axios.post(
        `${API_BASE_URL}/admin/branding`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setHeroBannerFile(null);
      setHeroBannerMessage("Hero banner updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
      await fetchBrandingLogoStorage();
    } catch (err) {
      console.error(err);
      const errorMessage = err.response?.data?.error || err.response?.data || err.message || "Failed to update hero banner.";
      setHeroBannerMessage(errorMessage);
    } finally {
      setHeroBannerSaving(false);
    }
  };

  const uploadHeroTextSettings = async (event) => {
    if (event && event.preventDefault) event.preventDefault();

    try {
      setHeroTextSaving(true);
      setHeroTextMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      formData.append("heroBadge", heroBadge);
      formData.append("heroHeadingLine1", heroHeadingLine1);
      formData.append("heroHeadingLine2", heroHeadingLine2);
      formData.append("heroParagraph", heroParagraph);
      formData.append("topTab", topTab);

      const res = await axios.post(
        `${API_BASE_URL}/admin/branding`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setHeroTextMessage("Hero text settings updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      const errorMessage = err.response?.data?.error || err.response?.data || err.message || "Failed to update hero text settings.";
      setHeroTextMessage(errorMessage);
    } finally {
      setHeroTextSaving(false);
    }
  };

  const uploadCustomerBanner = async () => {
    if (!customerBannerFile) {
      setCustomerBannerMessage("Choose an image to upload before saving.");
      return;
    }

    try {
      setCustomerBannerSaving(true);
      setCustomerBannerMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      formData.append("customerBanner", customerBannerFile);
      const res = await axios.post(`${API_BASE_URL}/admin/branding`, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setCustomerBannerFile(null);
      setCustomerBannerMessage("Customer banner updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      setCustomerBannerMessage(err.response?.data?.error || err.response?.data || err.message || "Failed to update customer banner.");
    } finally {
      setCustomerBannerSaving(false);
    }
  };

  const uploadContributorBanner = async () => {
    if (!contributorBannerFile) {
      setContributorBannerMessage("Choose an image to upload before saving.");
      return;
    }

    try {
      setContributorBannerSaving(true);
      setContributorBannerMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const formData = new FormData();
      formData.append("contributorBanner", contributorBannerFile);
      const res = await axios.post(`${API_BASE_URL}/admin/branding`, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setContributorBannerFile(null);
      setContributorBannerMessage("Contributor banner updated successfully.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      setContributorBannerMessage(err.response?.data?.error || err.response?.data || err.message || "Failed to update contributor banner.");
    } finally {
      setContributorBannerSaving(false);
    }
  };

  const resetHeroBanner = async () => {
    try {
      setHeroBannerSaving(true);
      setHeroBannerMessage("");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.delete(
        `${API_BASE_URL}/admin/branding/hero-banner`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const nextBranding = res.data || {};
      setBrandingConfig(nextBranding);
      setHeroBannerFile(null);
      setHeroBannerMessage("Hero banner restored to the default background.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("branding-updated", { detail: nextBranding }));
      }
    } catch (err) {
      console.error(err);
      const errorMessage = err.response?.data?.error || err.response?.data || err.message || "Failed to reset hero banner.";
      setHeroBannerMessage(errorMessage);
    } finally {
      setHeroBannerSaving(false);
    }
  };

  const updateUserFormField = (field, value) => {
    setUserEditForm((prev) => ({ ...prev, [field]: value }));
  };

  const normalizeCustomPermissions = (permissions) => {
    const safePermissions = typeof permissions === "object" && permissions !== null ? permissions : {};
    const uploadLimitValue = Number(safePermissions.upload_limit_value ?? 20);
    const normalizedValue = [1, 5, 10, 20, 100].includes(uploadLimitValue) ? uploadLimitValue : 20;
    const normalizedUnit = ["MB", "GB"].includes(String(safePermissions.upload_limit_unit || "MB").toUpperCase())
      ? String(safePermissions.upload_limit_unit || "MB").toUpperCase()
      : "MB";

    return {
      bulk_upload: Boolean(safePermissions.bulk_upload),
      upload_limit_value: normalizedValue,
      upload_limit_unit: normalizedUnit,
      ...safePermissions
    };
  };

  const getUploadLimitDisplay = (customPermissions = {}) => {
    const normalized = normalizeCustomPermissions(customPermissions);
    const value = Number(normalized.upload_limit_value ?? 20);
    const unit = String(normalized.upload_limit_unit || "MB").toUpperCase();
    return `${value} ${unit}`;
  };

  const filteredUsers = users.filter((user) => {
    const matchesFilter = userFilter === "all"
      || (["admin", "customer", "contributor"].includes(userFilter)
        ? String(user.role || "").toLowerCase() === userFilter
        : String(user.status || "").toLowerCase() === userFilter);
    const searchValue = userSearchQuery.trim().toLowerCase();
    const idSearchValue = searchValue.replace(/^(?:id\s*[:#]?\s*|#\s*)/, "");
    const matchesSearch = !searchValue || [
      user.username,
      user.email,
      user.full_name,
      user.id
    ].some((value) => String(value ?? "").toLowerCase().includes(searchValue))
      || Boolean(idSearchValue && [user.id, user.user_id]
        .some((value) => String(value ?? "").toLowerCase().includes(idSearchValue)));
    return matchesFilter && matchesSearch;
  });
  const contributorUsers = users.filter((user) => String(user.role || "").toLowerCase() === "contributor");
  const filteredContributorUsers = contributorUsers.filter((user) => {
    const searchValue = contributorSearch.trim().toLowerCase();
    if (!searchValue) return true;
    return [user.username, user.email].some((value) => String(value || "").toLowerCase().includes(searchValue));
  });
  const filteredTaxFormUsers = contributorUsers.filter((user) => {
    const searchValue = taxFormSearch.trim().toLowerCase();
    if (!searchValue) return true;
    return [user.full_name, user.username, user.email, user.tax_form_status, user.tax_form_type]
      .some((value) => String(value || "").toLowerCase().includes(searchValue));
  });
  const taxFormSortableColumns = [
    { key: "contributor", label: "Contributor", width: "150px" },
    { key: "email", label: "Email", width: "220px" },
    { key: "status", label: "Status", width: "110px" },
    { key: "submitted", label: "Submitted", width: "120px" },
    { key: "expiresIn", label: "Expires in", width: "120px" },
    { key: "entityType", label: "Entity type", width: "120px" },
    { key: "location", label: "Location", width: "140px" }
  ];
  const getTaxFormSortValue = (user, key) => {
    if (key === "contributor") return user.full_name || user.username || "Unnamed contributor";
    if (key === "email") return user.email || null;
    if (key === "status") return user.tax_form_status || "Not submitted";
    if (key === "submitted") {
      const submittedAt = user.tax_form_submitted_at ? new Date(user.tax_form_submitted_at).getTime() : Number.NaN;
      return Number.isFinite(submittedAt) ? submittedAt : null;
    }
    if (key === "expiresIn") {
      const expiryDate = getTaxFormExpiryDate(user.tax_form_submitted_at);
      return expiryDate ? expiryDate.getTime() : null;
    }
    if (key === "entityType") {
      const entityType = formatTaxFormEntityType(user);
      return entityType === "—" ? null : entityType;
    }
    if (key === "location") {
      const location = formatTaxFormLocation(user.tax_form_data);
      return location === "—" ? null : location;
    }
    return null;
  };
  const sortedTaxFormUsers = [...filteredTaxFormUsers];
  if (taxFormSortConfig.key) {
    sortedTaxFormUsers.sort((left, right) => {
      const leftValue = getTaxFormSortValue(left, taxFormSortConfig.key);
      const rightValue = getTaxFormSortValue(right, taxFormSortConfig.key);
      if (leftValue === null) return rightValue === null ? 0 : 1;
      if (rightValue === null) return -1;

      const comparison = typeof leftValue === "number" && typeof rightValue === "number"
        ? leftValue - rightValue
        : String(leftValue).localeCompare(String(rightValue), undefined, { sensitivity: "base", numeric: true });
      return taxFormSortConfig.direction === "ascending" ? comparison : -comparison;
    });
  }
  const toggleTaxFormSort = (key) => {
    setTaxFormSortConfig((previous) => ({
      key,
      direction: previous.key === key && previous.direction === "ascending"
        ? "descending"
        : "ascending"
    }));
  };
  const toggleTaxFormSortDirection = () => {
    setTaxFormSortConfig((previous) => ({
        ...previous,
        direction: previous.direction === "ascending" ? "descending" : "ascending"
    }));
  };
  const taxFormSortButtonLabel = (key, label) => {
    const direction = taxFormSortConfig.key === key && taxFormSortConfig.direction === "ascending"
      ? "descending"
      : "ascending";
    return `Sort by ${label} ${direction}`;
  };
  const startEditingUser = (user) => {
    setEditingUserId(user.id);
    setIsUserModalOpen(true);
    setUserEditForm({
      full_name: user.full_name || "",
      username: user.username || "",
      email: user.email || "",
      role: user.role || "",
      identity_number: user.identity_number || "",
      credits: user.credits != null ? String(user.credits) : "",
      status: user.status || "",
      otp_enabled: user.otp_enabled !== false,
      password: "",
      custom_permissions: normalizeCustomPermissions(user.custom_permissions)
    });
  };

  const cancelEditingUser = () => {
    setEditingUserId(null);
    setIsUserModalOpen(false);
    setUserEditForm({
      full_name: "",
      username: "",
      email: "",
      role: "",
      identity_number: "",
      credits: "",
      status: "",
      password: "",
      otp_enabled: true,
      custom_permissions: normalizeCustomPermissions({})
    });
  };

  const openDeleteConfirmation = (user) => {
    setDeleteConfirmationUser(user);
  };

  const closeDeleteConfirmation = () => {
    setDeleteConfirmationUser(null);
  };

  const saveUserDetails = async (id) => {
    setIsUserSaving(true);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const payload = {
        full_name: userEditForm.full_name,
        username: userEditForm.username,
        email: userEditForm.email,
        role: userEditForm.role,
        identity_number: userEditForm.identity_number,
        credits: userEditForm.credits !== "" ? Number(userEditForm.credits) : null,
        status: userEditForm.status,
        otp_enabled: Boolean(userEditForm.otp_enabled),
        custom_permissions: normalizeCustomPermissions(userEditForm.custom_permissions || {}),
        ...(userEditForm.password ? { password: userEditForm.password } : {})
      };

      let res;
      if (id == null) {
        res = await axios.post(
          `${API_BASE_URL}/admin/users`,
          payload,
          {
            headers: { Authorization: `Bearer ${token}` }
          }
        );
      } else {
        res = await axios.put(
          `${API_BASE_URL}/admin/users/${id}`,
          payload,
          {
            headers: { Authorization: `Bearer ${token}` }
          }
        );
      }

      const savedUser = {
        ...res.data,
        otp_enabled: res.data?.otp_enabled !== false,
        custom_permissions: normalizeCustomPermissions(res.data?.custom_permissions)
      };
      setUsers((prev) => {
        if (id == null) {
          return [savedUser, ...prev];
        }
        return prev.map((user) => (user.id == id ? savedUser : user));
      });
      toast.success("User saved successfully.");
      const currentUserId = typeof window !== 'undefined' ? window.localStorage.getItem('userId') : null;
      if (currentUserId && String(savedUser.id) === String(currentUserId)) {
        window.dispatchEvent(new Event('auth-changed'));
      }
      setEditingUserId(null);
      setIsUserModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "Failed to save user.");
    } finally {
      setIsUserSaving(false);
    }
  };

  const addCreditsToUser = async () => {
    const amount = Number(creditAmount);
    if (!creditUserId || !Number.isFinite(amount) || amount <= 0) {
      toast.error("Select a user and enter a positive credit amount.");
      return;
    }

    setIsAddingCredits(true);
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.put(
        `${API_BASE_URL}/admin/users/${creditUserId}/credits`,
        { credits: amount },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setUsers((prev) => prev.map((user) => (String(user.id) === String(creditUserId) ? res.data : user)));
      setCreditAmount("");
      toast.success(`Added ${amount} credits to ${res.data.username}.`);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data || err.message || "Failed to add credits.");
    } finally {
      setIsAddingCredits(false);
    }
  };

  const activateUser = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.put(
        `${API_BASE_URL}/admin/users/${id}/approve`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      setUsers((prev) => prev.map((user) => (user.id === id ? res.data : user)));
    } catch (err) {
      console.error(err);
    }
  };

  const blockUser = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.put(
        `${API_BASE_URL}/admin/users/${id}/block`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (res.data) {
        setUsers((prev) => prev.map((user) => (user.id === id ? res.data : user)));
      }
      await fetchUsers();
    } catch (err) {
      console.error("Block user failed", err);
      alert(
        err.response?.data ||
          err.message ||
          "Failed to block user. Please try again."
      );
    }
  };

  const applyBulkUserAction = async (action) => {
    const userIds = Array.from(selectedUserIds);
    if (userIds.length < 2 || bulkUserAction) return;

    if (action === "delete" && !window.confirm(
      `Start the ${USER_DELETE_COOLING_PERIOD_MINUTES}-minute deletion period for ${userIds.length} selected users?`
    )) {
      return;
    }

    setBulkUserAction(action);
    const endpointByAction = {
      active: (id) => `${API_BASE_URL}/admin/users/${id}/approve`,
      inactive: (id) => `${API_BASE_URL}/admin/users/${id}/deactivate`,
      block: (id) => `${API_BASE_URL}/admin/users/${id}/block`,
      delete: (id) => `${API_BASE_URL}/admin/users/${id}`
    };
    const results = await Promise.allSettled(userIds.map((id) => (
      action === "delete"
        ? axios.delete(endpointByAction[action](id), { headers: getAuthHeaders() })
        : axios.put(endpointByAction[action](id), {}, { headers: getAuthHeaders() })
    )));
    const succeededIds = [];
    const failedIds = [];

    results.forEach((result, index) => {
      const id = userIds[index];
      if (result.status === "rejected") {
        failedIds.push(id);
        console.error(`Failed to ${action} user ${id}`, result.reason);
        return;
      }

      succeededIds.push(id);
      if (action === "delete" && result.value.status !== 202) {
        setUsers((previous) => previous.filter((user) => String(user.id) !== String(id)));
      } else if (result.value.data?.user || result.value.data?.id) {
        const updatedUser = result.value.data.user || result.value.data;
        setUsers((previous) => previous.map((user) => (
          String(user.id) === String(id) ? { ...user, ...updatedUser } : user
        )));
      } else if (action === "delete") {
        setUsers((previous) => previous.map((user) => (
          String(user.id) === String(id) ? { ...user, deletion_requested_at: new Date().toISOString() } : user
        )));
      }
    });

    setSelectedUserIds(new Set());
    setIsUserSelectionMode(false);
    setBulkUserAction("");
    if (succeededIds.length > 0) {
      const actionLabel = action === "active" ? "activated" : action === "inactive" ? "set inactive" : action === "block" ? "blocked" : "scheduled for deletion";
      toast.success(`${succeededIds.length} user${succeededIds.length === 1 ? "" : "s"} ${actionLabel} successfully.`);
    }
    if (failedIds.length > 0) {
      toast.error(`Failed to ${action} ${failedIds.length} selected user${failedIds.length === 1 ? "" : "s"}.`);
    }
  };

  const deleteUser = async (id) => {
    if (!id) return;

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.delete(
        `${API_BASE_URL}/admin/users/${id}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (res.status === 202) {
        if (res.data?.user) {
          setUsers((prev) => prev.map((user) => (user.id === id ? res.data.user : user)));
        } else {
          await fetchUsers();
        }
        setDeleteConfirmationUser(null);
        toast.info(res.data?.message || `User deletion scheduled for ${USER_DELETE_COOLING_PERIOD_MINUTES} minutes.`);
        return;
      }
      setUsers((prev) => prev.filter((user) => user.id !== id));
      if (editingUserId === id) {
        cancelEditingUser();
      }
      setDeleteConfirmationUser(null);
    } catch (err) {
      console.error(err);
      alert(
        err.response?.data ||
          err.message ||
          "Failed to delete user. Please try again."
      );
    }
  };

  const forceDeleteUser = async (id) => {
    if (!id) return;

    const confirmed = window.confirm(
      "This action cannot be undone. Permanently delete this user now?"
    );

    if (!confirmed) return;

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.delete(
        `${API_BASE_URL}/admin/users/${id}/force-delete`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      setUsers((prev) => prev.filter((user) => user.id !== id));
      if (editingUserId === id) {
        cancelEditingUser();
      }
      setDeleteConfirmationUser(null);
      toast.success(res.data?.message || "User deleted permanently.");
    } catch (err) {
      console.error(err);
      alert(
        err.response?.data ||
          err.message ||
          "Failed to permanently delete user. Please try again."
      );
    }
  };

  const cancelUserDeletion = async (id) => {
    if (!id) return;

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.delete(
        `${API_BASE_URL}/admin/users/${id}/cancel-deletion`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (res.data?.user) {
        setUsers((prev) => prev.map((user) => (user.id === id ? res.data.user : user)));
      }
      setDeleteConfirmationUser(null);
      toast.success(res.data?.message || "Deletion process cancelled.");
    } catch (err) {
      console.error(err);
      alert(
        err.response?.data ||
          err.message ||
          "Failed to cancel deletion. Please try again."
      );
    }
  };

  const addCategory = async () => {
    const trimmedCategory = newCategory.trim();
    if (!trimmedCategory) {
      setNewCategoryError("Category name is required");
      return;
    }

    setNewCategoryError("");

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.post(
        `${API_BASE_URL}/admin/categories`,
        { name: trimmedCategory },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      setCategories((prev) => {
        const nextCategories = [...prev, res.data];
        persistCategories(nextCategories);
        return nextCategories;
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-categories-updated"));
      }
      setNewCategory("");
      toast.success("Category added successfully.");
    } catch (err) {
      console.error(err);
      setNewCategoryError("Unable to add category");
    }
  };

  const addCollection = async () => {
    if (!newCollection.trim()) return;

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.post(
        `${API_BASE_URL}/admin/collections`,
        { name: newCollection.trim() },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      setCollections((prev) => {
        const nextCollections = [...prev, res.data];
        persistCollections(nextCollections);
        return nextCollections;
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-collections-updated"));
      }
      setNewCollection("");
      setDeleteWarning(null);
      toast.success("Collection added successfully.");
    } catch (err) {
      console.error(err);
    }
  };

  const deleteCategory = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.delete(
        `${API_BASE_URL}/admin/categories/${id}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      setCategories((prev) => {
        const nextCategories = prev.filter((category) => category.id !== id);
        persistCategories(nextCategories);
        return nextCategories;
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-categories-updated"));
      }
      toast.success("Category deleted successfully.");
    } catch (err) {
      console.error(err);
    }
  };

  const deleteCollection = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.delete(
        `${API_BASE_URL}/admin/collections/${id}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      setCollections((prev) => {
        const nextCollections = prev.filter((collectionItem) => collectionItem.id !== id);
        persistCollections(nextCollections);
        return nextCollections;
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-collections-updated"));
      }
      setDeleteWarning(null);
      toast.success("Collection deleted successfully.");
    } catch (err) {
      if (err?.response?.status === 409 && err?.response?.data) {
        setDeleteWarning({
          collection: err.response.data,
          assetCount: err.response.data?.assetCount || 0,
          assets: err.response.data?.assets || []
        });
        return;
      }
      console.error(err);
    }
  };

  const startEditingCollection = (collectionItem) => {
    setEditingCollectionInModal(collectionItem.id);
    setEditingCollectionNameInModal(collectionItem.name || "");
  };

  const startEditingCategory = (categoryItem) => {
    setEditingCategoryInModal(categoryItem.id);
    setEditingCategoryNameInModal(categoryItem.name || "");
  };

  const buildCsvContent = (rows, headers) => [
    headers.join(","),
    ...rows.map((row) => headers.map((field) => `"${String(row[field] ?? "").replace(/"/g, '""')}"`).join(","))
  ].join("\n");

  const downloadCsvFile = (csvContent, filename) => {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const exportRedirectRulesCsv = () => {
    try {
      const rows = sortedRedirectRules.map((rule, index) => ({
        "S.No.": index + 1,
        "Redirect From": rule.redirect_from || "",
        "Redirect To": rule.redirect_to || "",
        Date: rule.created_at
          ? formatIndiaDate(rule.created_at, { day: "2-digit", month: "short", year: "numeric" })
          : "",
        Status: rule.enabled === false ? "Disabled" : "Active"
      }));
      const headers = ["S.No.", "Redirect From", "Redirect To", "Date", "Status"];
      downloadCsvFile(
        buildCsvContent(rows, headers),
        `redirects-${new Date().toISOString().slice(0, 10)}.csv`
      );
      toast.success(`Exported ${rows.length} redirect${rows.length === 1 ? "" : "s"} to CSV.`);
    } catch (error) {
      console.error("Failed to export redirect rules CSV", error);
      setRedirectRulesError("Unable to export redirect rules as CSV.");
    }
  };

  const exportLiveAssetsCsv = async () => {
    try {
      setLiveAssetsExportStatus("Preparing CSV...");
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const res = await axios.get(
        `${API_BASE_URL}/admin/images`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      const allAssets = Array.isArray(res.data) ? res.data : [];
      const exportAssets = allAssets.filter((image) => {
        const status = String(image?.status || "").toLowerCase();
        return status === "approved" || status === "pending" || status === "rejected";
      });
      const rows = exportAssets.map((image) => ({
        id: image.id,
        title: image.title || "",
        contributor: image.contributor_username || image.contributor || "",
        collection: image.collection || "",
        category: image.category || "",
        type: image.type || "",
        status: image.status || "",
        filename: image.filename || image.storage_filename || "",
        created_at: image.created_at || image.createdAt || "",
        updated_at: image.updated_at || image.updatedAt || "",
        price: image.price || "",
        downloads: image.downloads || image.download_count || 0
      }));

      const headers = ["id", "title", "contributor", "collection", "category", "type", "status", "filename", "created_at", "updated_at", "price", "downloads"];
      const csvContent = buildCsvContent(rows, headers);
      downloadCsvFile(csvContent, `all-assets-${(new Date()).toISOString().slice(0,10)}.csv`);
      setLiveAssetsExportStatus("CSV download started.");
    } catch (err) {
      console.error("Failed to export live assets CSV", err);
      setLiveAssetsExportStatus("CSV export failed.");
      alert("Unable to export live assets CSV right now.");
    }
  };

  const exportUsersCsv = () => {
    if (!Array.isArray(filteredUsers) || filteredUsers.length === 0) {
      setUserExportStatus("No users to export.");
      return;
    }

    try {
      setUserExportStatus("Preparing CSV...");
      const rows = filteredUsers.map((user) => ({
        id: user.id ?? "",
        full_name: user.full_name || user.name || "",
        username: user.username || "",
        email: user.email || "",
        role: user.role || "",
        identity_number: user.identity_number || "",
        credits: user.credits ?? "",
        status: user.status || "",
        otp_enabled: user.otp_enabled == null ? "" : Boolean(user.otp_enabled),
        custom_permissions: (() => {
          if (!user.custom_permissions) return "";
          try {
            return typeof user.custom_permissions === "string"
              ? user.custom_permissions
              : JSON.stringify(user.custom_permissions);
          } catch (err) {
            return String(user.custom_permissions);
          }
        })(),
        created_at: user.created_at || user.createdAt || "",
        updated_at: user.updated_at || user.updatedAt || ""
      }));

      const headers = [
        "id",
        "full_name",
        "username",
        "email",
        "role",
        "identity_number",
        "credits",
        "status",
        "otp_enabled",
        "custom_permissions",
        "created_at",
        "updated_at"
      ];
      const csvContent = buildCsvContent(rows, headers);
      downloadCsvFile(csvContent, `all-users-${(new Date()).toISOString().slice(0,10)}.csv`);
      setUserExportStatus("CSV download started.");
    } catch (err) {
      console.error("Failed to export users CSV", err);
      setUserExportStatus("CSV export failed.");
      alert("Unable to export users CSV right now.");
    }
  };

  const exportTaxFormsCsv = () => {
    if (!Array.isArray(filteredTaxFormUsers) || filteredTaxFormUsers.length === 0) {
      toast.info("No tax forms to export.");
      return;
    }

    const rows = filteredTaxFormUsers.map((user) => ({
      contributor: user.full_name || user.username || "",
      username: user.username || "",
      email: user.email || "",
      status: user.tax_form_status || "Not submitted",
      submitted: formatTaxFormSubmittedAt(user.tax_form_submitted_at),
      expires_in: formatTaxFormExpiresIn(user.tax_form_submitted_at),
      entity_type: formatTaxFormEntityType(user),
      location: formatTaxFormLocation(user.tax_form_data),
      form_type: user.tax_form_type || "",
      form_data: user.tax_form_data ? JSON.stringify(user.tax_form_data) : ""
    }));
    const headers = ["contributor", "username", "email", "status", "submitted", "expires_in", "entity_type", "location", "form_type", "form_data"];
    downloadCsvFile(buildCsvContent(rows, headers), `tax-forms-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const renderTaxFormActions = (user) => (
    <div className="admin-tax-form-actions">
      <button className="admin-tax-form-action" type="button" onClick={() => setSelectedTaxForm(user)} disabled={!user.tax_form_data} style={{ padding: "4px 6px", border: 0, borderRadius: "5px", background: "#1976d2", color: "#fff", fontSize: "0.68rem", cursor: user.tax_form_data ? "pointer" : "not-allowed", opacity: user.tax_form_data ? 1 : 0.45 }}>View</button>
      <button className="admin-tax-form-action" type="button" onClick={() => updateTaxFormStatus(user, "approved")} disabled={!user.tax_form_data || user.tax_form_status === "approved"} style={{ padding: "4px 6px", border: 0, borderRadius: "5px", background: "#2e7d32", color: "#fff", fontSize: "0.68rem", cursor: user.tax_form_data ? "pointer" : "not-allowed", opacity: user.tax_form_data && user.tax_form_status !== "approved" ? 1 : 0.45 }}>Approve</button>
      <button className="admin-tax-form-action" type="button" onClick={() => updateTaxFormStatus(user, "rejected")} disabled={!user.tax_form_data || user.tax_form_status === "rejected"} style={{ padding: "4px 6px", border: 0, borderRadius: "5px", background: "#c62828", color: "#fff", fontSize: "0.68rem", cursor: user.tax_form_data ? "pointer" : "not-allowed", opacity: user.tax_form_data && user.tax_form_status !== "rejected" ? 1 : 0.45 }}>Reject</button>
      <button className="admin-tax-form-action" type="button" onClick={() => sendTaxFormReminder(user)} style={{ padding: "4px 6px", border: 0, borderRadius: "5px", background: "#757575", color: "#fff", fontSize: "0.68rem", cursor: "pointer" }}>Reminder</button>
      <button className="admin-tax-form-action" type="button" onClick={() => updateTaxFormStatus(user, "expired")} disabled={!user.tax_form_data || user.tax_form_status === "expired"} style={{ padding: "4px 6px", border: 0, borderRadius: "5px", background: "#ad1457", color: "#fff", fontSize: "0.68rem", cursor: user.tax_form_data && user.tax_form_status !== "expired" ? "pointer" : "not-allowed", opacity: user.tax_form_data && user.tax_form_status !== "expired" ? 1 : 0.45 }}>Expire</button>
    </div>
  );

  useEffect(() => {
    if (editingCategoryInModal === "__pending__" && visibleCategories.length > 0) {
      const nextCategory = visibleCategories[0];
      setEditingCategoryInModal(nextCategory.id);
      setEditingCategoryNameInModal(nextCategory.name || "");
    }
  }, [editingCategoryInModal, visibleCategories]);

  useEffect(() => {
    if (editingCollectionInModal === "__pending__" && visibleCollections.length > 0) {
      const nextCollection = visibleCollections[0];
      setEditingCollectionInModal(nextCollection.id);
      setEditingCollectionNameInModal(nextCollection.name || "");
    }
  }, [editingCollectionInModal, visibleCollections]);

  const parseCategoryValues = (categoryValue) => {
    const values = String(categoryValue || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    return {
      categoryPrimary: values[0] || "",
      categorySecondary: values[1] || ""
    };
  };

  const openImage = (image, shouldEdit = false) => {
    setHasSavedAssetDetails(false);
    setSelectedImage(image);
    setIsEditing(shouldEdit);
    const categoryValues = parseCategoryValues(image.category);
    setEditForm({
      title: image.title || "",
      categoryPrimary: categoryValues.categoryPrimary,
      categorySecondary: categoryValues.categorySecondary,
      collection: image.collection || "",
      keywords: image.keywords || "",
      description: image.description || "",
      type: image.type || "",
      isFeatured: Boolean(image.isFeatured),
      isTrending: Boolean(image.isManualTrending ?? image.isTrending),
      isUpcoming: Boolean(image.isUpcoming ?? image.is_upcoming),
      upcomingStartsAt: (image.upcomingStartsAt || image.upcoming_starts_at)
        ? formatIndiaDateTimeLocal(image.upcomingStartsAt || image.upcoming_starts_at)
        : ""
    });
  };

  const closeModal = async () => {
    setHasSavedAssetDetails(false);
    setUpcomingDatePopoverOpen(false);
    setUpcomingTimePopoverOpen(false);
    setSelectedImage(null);
    setIsEditing(false);
    if (tabParam === "live-assets") {
      await fetchApprovedImages();
    }
  };

  const resetEditForm = (image) => {
    setHasSavedAssetDetails(false);
    const resetCategoryValues = parseCategoryValues(image?.category);
    setEditForm({
      title: image?.title || "",
      categoryPrimary: resetCategoryValues.categoryPrimary,
      categorySecondary: resetCategoryValues.categorySecondary,
      collection: image?.collection || "",
      keywords: image?.keywords || "",
      description: image?.description || "",
      type: image?.type || "",
      isFeatured: Boolean(image?.isFeatured),
      isTrending: Boolean(image?.isManualTrending ?? image?.isTrending),
      isUpcoming: Boolean(image?.isUpcoming ?? image?.is_upcoming),
      upcomingStartsAt: (image?.upcomingStartsAt || image?.upcoming_starts_at)
        ? formatIndiaDateTimeLocal(image.upcomingStartsAt || image.upcoming_starts_at)
        : ""
    });
  };

  const setEditField = (field, value) => {
    setEditForm((prev) => ({ ...prev, [field]: value }));
  };

  const getUpcomingDateValue = (value) => {
    if (!value) return "";
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
    return match ? match[1] : "";
  };

  const getUpcomingTimeValue = (value) => {
    if (!value) return "";
    const match = /T(\d{2}):(\d{2})/.exec(String(value));
    return match ? `${match[1]}:${match[2]}` : "";
  };

  const getUpcomingTime12HourValue = (value) => {
    const timeValue = getUpcomingTimeValue(value);
    if (!timeValue) return "";
    const [hourValue, minuteValue] = timeValue.split(":").map(Number);
    const period = hourValue >= 12 ? "PM" : "AM";
    const displayHour = hourValue % 12 || 12;
    return `${String(displayHour).padStart(2, "0")}:${String(minuteValue).padStart(2, "0")} ${period}`;
  };

  const getUpcomingPeriodValue = (value) => {
    const timeValue = getUpcomingTimeValue(value);
    if (!timeValue) return "AM";
    return Number(timeValue.split(":")[0]) >= 12 ? "PM" : "AM";
  };

  const setUpcomingDateValue = (dateValue) => {
    if (!dateValue) {
      setEditField("upcomingStartsAt", "");
      return;
    }
    const currentTime = getUpcomingTimeValue(editForm.upcomingStartsAt) || "12:00";
    setEditField("upcomingStartsAt", `${dateValue}T${currentTime}`);
  };

  const getUpcomingCalendarDays = (monthDate) => {
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const start = new Date(year, month, 1 - new Date(year, month, 1).getDay());
    return Array.from({ length: 42 }, (_, index) => (
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    ));
  };

  useEffect(() => {
    if (!upcomingDatePopoverOpen && !upcomingTimePopoverOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (event.target instanceof Element &&
        !event.target.closest(".asset-upcoming-date-popover") &&
        !event.target.closest(".asset-upcoming-time-popover") &&
        !event.target.closest(".asset-upcoming-field")) {
        setUpcomingDatePopoverOpen(false);
        setUpcomingTimePopoverOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setUpcomingDatePopoverOpen(false);
        setUpcomingTimePopoverOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [upcomingDatePopoverOpen, upcomingTimePopoverOpen]);


  const getCategoryOptions = (index) => {
    const selectedInOtherField = index === 0 ? editForm.categorySecondary : editForm.categoryPrimary;
    return visibleCategories.filter((option) => option.name !== selectedInOtherField);
  };

  const handleEditTitleChange = (e) => {
    setEditField("title", limitWords(e.target.value, 5));
  };

  const handleEditDescriptionChange = (e) => {
    setEditField("description", limitWords(e.target.value, 10));
  };

  const handleEditKeywordChange = (e) => {
    setEditField("keywords", e.target.value);
  };

  const handleEditKeywordKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      setEditField("keywords", formatKeywords(editForm.keywords, 14));
    }
  };

  const updateSelectedThumbnail = async () => {
    if (!selectedImage || !thumbnailFile) return;

    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    const formData = new FormData();
    formData.append("thumbnail", thumbnailFile);

    try {
      const res = await axios.post(
        `${API_BASE_URL}/images/${selectedImage.id}/thumbnail`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data"
          }
        }
      );

      const updated = res.data || {};
      const merged = { ...selectedImage, ...updated };
      setSelectedImage(merged);
      setImages((prev) => prev.map((image) => (Number(image.id) === Number(updated.id) ? merged : image)));
      setThumbnailFile(null);
      window.dispatchEvent(new Event("asset-updated"));
      window.dispatchEvent(new Event("asset-refresh"));
    } catch (err) {
      console.error(err);
    }
  };

  const saveDetails = async () => {
    if (!selectedImage) return;
    const upcomingStartsAtIso = editForm.isUpcoming
      ? indiaDateTimeLocalToISOString(editForm.upcomingStartsAt)
      : null;
    if (
      editForm.isUpcoming &&
      (!editForm.upcomingStartsAt || !upcomingStartsAtIso)
    ) {
      toast.error("Please select a valid upcoming date and time.");
      return;
    }

    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const categoryValue = [editForm.categoryPrimary, editForm.categorySecondary]
        .filter(Boolean)
        .join(",");

      const payload = {
        title: editForm.title,
        category: categoryValue,
        collection: editForm.collection || selectedImage.collection || "",
        keywords: editForm.keywords,
        description: editForm.description,
        type: editForm.type
      };

      const res = await axios.put(
        `${API_BASE_URL}/images/${selectedImage.id}`,
        payload,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      const updated = res.data || {};
      let featuredAsset = null;
      let trendingAsset = null;
      let upcomingAsset = null;
      const originalFeatured = Boolean(selectedImage.isFeatured);
      const originalTrending = Boolean(selectedImage.isManualTrending ?? selectedImage.isTrending);
      const originalUpcoming = Boolean(selectedImage.isUpcoming);
      const upcomingStartsAtChanged =
        editForm.upcomingStartsAt &&
        upcomingStartsAtIso !==
          (selectedImage.upcomingStartsAt ? new Date(selectedImage.upcomingStartsAt).toISOString() : "");

      if (editForm.isFeatured !== originalFeatured) {
        const featuredResponse = await axios.patch(
          `${API_BASE_URL}/admin/analytics/assets/${selectedImage.id}/featured`,
          { featured: editForm.isFeatured },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        featuredAsset = featuredResponse?.data?.asset || null;
      }

      if (editForm.isTrending !== originalTrending) {
        const trendingResponse = await axios.patch(
          `${API_BASE_URL}/admin/analytics/assets/${selectedImage.id}/trending`,
          { trending: editForm.isTrending },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        trendingAsset = trendingResponse?.data?.asset || null;
      }

      if (
        editForm.isUpcoming !== originalUpcoming ||
        (editForm.isUpcoming && upcomingStartsAtChanged)
      ) {
        const upcomingResponse = await axios.patch(
          `${API_BASE_URL}/admin/analytics/assets/${selectedImage.id}/upcoming`,
          {
            upcoming: editForm.isUpcoming,
            startsAt: editForm.isUpcoming ? upcomingStartsAtIso : null
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        upcomingAsset = upcomingResponse?.data?.asset || null;
      }

      const nextCategoryValue = [editForm.categoryPrimary, editForm.categorySecondary]
        .filter(Boolean)
        .join(",");
      const nextCollectionValue = editForm.collection || selectedImage.collection || updated.collection || "";
      const merged = {
        ...selectedImage,
        ...updated,
        title: editForm.title,
        category: nextCategoryValue,
        collection: nextCollectionValue,
        keywords: editForm.keywords,
        description: editForm.description,
        type: editForm.type,
        isFeatured: featuredAsset?.isFeatured ?? editForm.isFeatured,
        isTrending: trendingAsset?.isTrending ?? editForm.isTrending,
        isManualTrending: trendingAsset?.isManualTrending ?? editForm.isTrending,
        manualTrendingExpiresAt: trendingAsset?.manualTrendingExpiresAt ?? selectedImage.manualTrendingExpiresAt,
        featuredAt: featuredAsset?.featuredAt ?? selectedImage.featuredAt,
        isUpcoming: upcomingAsset?.isUpcoming ?? editForm.isUpcoming,
        upcomingStartsAt: upcomingAsset?.upcomingStartsAt ?? (editForm.isUpcoming ? upcomingStartsAtIso : null)
      };

      const finalMergedImage = {
        ...merged,
        collection: nextCollectionValue,
        category: nextCategoryValue,
        title: editForm.title,
        keywords: editForm.keywords,
        description: editForm.description,
        type: editForm.type
      };

      setSelectedImage(finalMergedImage);
      setImages((prev) => prev.map((image) => (Number(image.id) === Number(finalMergedImage.id) ? finalMergedImage : image)));
      await fetchCollections();
      if (tabParam === "live-assets") {
        const refreshedImages = await fetchApprovedImages();
        const nextMergedImage = refreshedImages.find((image) => Number(image.id) === Number(finalMergedImage.id)) || finalMergedImage;
        const serverMergedImage = {
          ...nextMergedImage,
          collection: nextCollectionValue,
          category: nextCategoryValue,
          title: editForm.title,
          keywords: editForm.keywords,
          description: editForm.description,
          type: editForm.type,
          isFeatured: merged.isFeatured,
          isTrending: merged.isTrending,
          isManualTrending: merged.isManualTrending,
          manualTrendingExpiresAt: merged.manualTrendingExpiresAt,
          featuredAt: merged.featuredAt,
          isUpcoming: merged.isUpcoming,
          upcomingStartsAt: merged.upcomingStartsAt
        };
        setSelectedImage(serverMergedImage);
        setImages((prev) => {
          const normalizedPrev = Array.isArray(prev) ? prev : [];
          if (refreshedImages.length > 0) {
            return refreshedImages.map((image) => Number(image.id) === Number(serverMergedImage.id) ? serverMergedImage : image);
          }
          return normalizedPrev.map((image) => (Number(image.id) === Number(serverMergedImage.id) ? serverMergedImage : image));
        });
      }
      if (typeof window !== "undefined") {
        const refreshPayload = {
          ...merged,
          collection: nextCollectionValue,
          category: nextCategoryValue,
          title: editForm.title,
          keywords: editForm.keywords,
          description: editForm.description,
          type: editForm.type
        };
        window.dispatchEvent(new Event("asset-updated"));
        window.dispatchEvent(new CustomEvent("asset-updated-detail", { detail: refreshPayload }));
        window.dispatchEvent(new Event("asset-refresh"));
        window.dispatchEvent(new Event("asset-collections-updated"));
        window.dispatchEvent(new Event("home-assets-refresh"));
      }
      toast.success("Asset details saved successfully.");
      setHasSavedAssetDetails(true);
    } catch (err) {
      console.error(err);
      setHasSavedAssetDetails(false);
      toast.error(err?.response?.data?.error || "Could not save asset details. Please try again.");
    }
  };

  const approveImage = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.put(
        `${API_BASE_URL}/admin/approve/${id}`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      await fetchCollections();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-refresh"));
        window.dispatchEvent(new Event("asset-updated"));
        window.dispatchEvent(new Event("asset-collections-updated"));
      }
      fetchImages();
    } catch (err) {
      console.error(err);
      const errorData = err?.response?.data;
      const errorMessage = errorData?.error || (typeof errorData === "string" ? errorData : null);
      toast.error(errorMessage || err?.message || "Failed to approve asset.");
    }
  };

  const deleteImage = async (id) => {
    const image = images.find((item) => Number(item.id) === Number(id));
    const confirmDelete = window.confirm(
      `Permanently delete "${image?.title || "this image"}" (ID ${id}), including its original file and thumbnail? This cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      await axios.delete(`${API_BASE_URL}/images/${id}`, { headers: getAuthHeaders() });
      if (tabParam === "live-assets") {
        fetchApprovedImages();
      } else {
        fetchImages();
      }
    } catch (err) {
      console.error(err);
      const errorData = err?.response?.data;
      const errorMessage = errorData?.error || (typeof errorData === "string" ? errorData : null);
      toast.error(errorMessage || err?.message || "Failed to delete asset.");
    }
  };

  const rejectImage = async (id) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      await axios.put(
        `${API_BASE_URL}/admin/reject/${id}`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      await fetchCollections();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("asset-refresh"));
        window.dispatchEvent(new Event("asset-updated"));
        window.dispatchEvent(new Event("asset-collections-updated"));
      }
      if (tabParam === "live-assets") {
        fetchApprovedImages();
      } else {
        fetchImages();
      }
    } catch (err) {
      console.error(err);
      const errorData = err?.response?.data;
      const errorMessage = errorData?.error || (typeof errorData === "string" ? errorData : null);
      toast.error(errorMessage || err?.message || "Failed to reject asset.");
    }
  };

  const bulkAssetActionLabels = {
    approve: { present: "Approving", past: "Approved", pastTense: "approved" },
    reject: { present: "Rejecting", past: "Rejected", pastTense: "rejected" },
    delete: { present: "Deleting", past: "Deleted", pastTense: "deleted" }
  };

  const applyBulkLiveAssetAction = async (action, assetIdsOverride = null) => {
    const assetIds = assetIdsOverride || Array.from(selectedLiveAssetIds);
    const isSingleAssetRetry = assetIdsOverride?.length === 1;
    if ((assetIds.length < 2 && !isSingleAssetRetry) || bulkLiveAssetAction) return;

    if (action === "delete") {
      const confirmDelete = window.confirm(
        `Permanently delete ${assetIds.length} selected assets, including their original files and thumbnails? This cannot be undone.`
      );
      if (!confirmDelete) return;
    }

    setBulkLiveAssetAction(action);
    const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
    let succeededIds = [];
    let failedIds = [];

    const actionLabel = bulkAssetActionLabels[action];
    const progressItems = assetIds.map((id) => {
      const image = images.find((item) => String(item.id) === String(id));
      return {
        id,
        title: image?.title || image?.filename || `Asset ${id}`,
        status: "Pending",
        errorMessage: ""
      };
    });
    setBulkAssetProgress({
      action,
      items: progressItems,
      total: progressItems.length,
      completed: 0,
      isRunning: true
    });

    const updateProgress = (id, status, completed, errorMessage = "") => {
      setBulkAssetProgress((current) => current && ({
        ...current,
        completed: completed ?? current.completed,
        items: current.items.map((item) => (
          String(item.id) === String(id) ? { ...item, status, errorMessage } : item
        ))
      }));
    };

    for (let index = 0; index < assetIds.length; index += 1) {
      const id = assetIds[index];
      updateProgress(id, actionLabel.present);
      try {
        if (action === "delete") {
          await axios.delete(`${API_BASE_URL}/images/${id}`, { headers: getAuthHeaders() });
        } else {
          await axios.put(
            `${API_BASE_URL}/admin/${action}/${id}`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );
        }
        succeededIds.push(id);
        updateProgress(id, actionLabel.past, index + 1);
      } catch (err) {
        failedIds.push(id);
        console.error(`Failed to ${action} live asset ${id}`, err);
        const errorData = err?.response?.data;
        const errorMessage = errorData?.error || (typeof errorData === "string" ? errorData : null) || err?.message || `${actionLabel.past} failed.`;
        updateProgress(id, "Failed", index + 1, errorMessage);
      }
    }

    if (succeededIds.length > 0) {
      if (action !== "delete") {
        await fetchCollections();
        window.dispatchEvent(new Event("asset-refresh"));
        window.dispatchEvent(new Event("asset-updated"));
        window.dispatchEvent(new Event("asset-collections-updated"));
      }
      if (isLiveAssetsTab) {
        await fetchApprovedImages();
      } else {
        await fetchImages();
      }
    }
    if (failedIds.length > 0) {
      toast.error(`Failed to ${action} ${failedIds.length} selected asset${failedIds.length === 1 ? "" : "s"}.`);
    }

    setSelectedLiveAssetIds(new Set(failedIds));
    setBulkLiveAssetAction("");
    setBulkAssetProgress((current) => current && ({ ...current, isRunning: false }));
    if (succeededIds.length > 0) {
      toast.success(`${succeededIds.length} asset${succeededIds.length === 1 ? "" : "s"} ${actionLabel.pastTense} successfully.`);
    }
  };

  const bulkAssetSelectionToggle = isBulkAssetSelectionView ? (
    <button
      type="button"
      aria-pressed={isLiveAssetSelectionMode}
      onClick={() => {
        if (bulkLiveAssetAction) return;
        setIsLiveAssetSelectionMode((isSelecting) => !isSelecting);
        setSelectedLiveAssetIds(new Set());
      }}
      disabled={Boolean(bulkLiveAssetAction)}
      style={{
        borderRadius: "16px",
        border: isLiveAssetSelectionMode ? "1px solid #64748b" : "none",
        background: isLiveAssetSelectionMode ? (isDarkMode ? "#334155" : "#e2e8f0") : "#475569",
        color: isLiveAssetSelectionMode ? (isDarkMode ? "#f8fafc" : "#1e293b") : "white",
        padding: "10px 14px",
        cursor: bulkLiveAssetAction ? "wait" : "pointer"
      }}
    >
      {isLiveAssetSelectionMode ? "Done" : "Select"}
    </button>
  ) : null;

  const bulkSelectionCount = isLiveAssetSelectionMode && isBulkAssetSelectionView ? (
    <span aria-live="polite" style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>
      {selectedLiveAssetIds.size} selected
    </span>
  ) : null;

  const bulkSelectionControls = isBulkAssetSelectionView && selectedLiveAssetIds.size >= 2 ? (
    <>
      {[
        { action: "approve", label: "Approve", progressLabel: "Approving…", background: "#2e7d32" },
        { action: "reject", label: "Reject", progressLabel: "Rejecting…", background: "#ed6c02" },
        { action: "delete", label: "Delete", progressLabel: "Deleting…", background: "#d32f2f" }
      ].map(({ action, label, progressLabel, background }) => (
        <button
          key={action}
          type="button"
          onClick={() => applyBulkLiveAssetAction(action)}
          disabled={Boolean(bulkLiveAssetAction)}
          style={{
            borderRadius: "16px",
            border: "none",
            background: bulkLiveAssetAction ? "#94a3b8" : background,
            color: "white",
            padding: "10px 14px",
            cursor: bulkLiveAssetAction ? "wait" : "pointer"
          }}
        >
          {bulkLiveAssetAction === action ? progressLabel : label}
        </button>
      ))}
    </>
  ) : null;

  const currentBulkAssetItem = bulkAssetProgress?.items.find((item) => item.status === bulkAssetActionLabels[bulkAssetProgress.action].present);
  const failedBulkAssetIds = bulkAssetProgress?.items
    .filter((item) => item.status === "Failed")
    .map((item) => item.id) || [];
  const completedBulkAssetCount = bulkAssetProgress?.items
    .filter((item) => item.status === bulkAssetActionLabels[bulkAssetProgress.action].past).length || 0;
  const pendingBulkAssetCount = bulkAssetProgress?.items
    .filter((item) => item.status === "Pending").length || 0;
  const bulkAssetProgressPercent = bulkAssetProgress
    ? Math.round((bulkAssetProgress.completed / bulkAssetProgress.total) * 100)
    : 0;
  const bulkAssetProgressDisplay = isBulkAssetSelectionView && bulkAssetProgress ? (
    <section
      aria-label={`Bulk ${bulkAssetProgress.action} progress`}
      className={`bulk-asset-queue${isDarkMode ? " bulk-asset-queue--dark" : ""} bulk-asset-queue--${bulkAssetProgress.action}`}
    >
      <header className="bulk-asset-queue__header">
        <div className="bulk-asset-queue__identity">
          <span className="bulk-asset-queue__icon" aria-hidden="true">
            {bulkAssetProgress.action === "approve" ? "✓" : bulkAssetProgress.action === "reject" ? "↗" : "⌫"}
          </span>
          <div className="bulk-asset-queue__heading">
            <span className="bulk-asset-queue__eyebrow">ASSET QUEUE</span>
            <h3>Bulk {bulkAssetProgress.action}</h3>
            <span className="bulk-asset-queue__subheading">Processing one asset at a time</span>
          </div>
        </div>
        <div className="bulk-asset-queue__actions">
          {!bulkAssetProgress.isRunning && (
            <>
              {failedBulkAssetIds.length > 0 && (
                <button
                  type="button"
                  className="bulk-asset-queue__button bulk-asset-queue__button--retry"
                  onClick={() => applyBulkLiveAssetAction(bulkAssetProgress.action, failedBulkAssetIds)}
                >
                  Retry failed ({failedBulkAssetIds.length})
                </button>
              )}
            <button
              type="button"
              className="bulk-asset-queue__button bulk-asset-queue__button--dismiss"
              onClick={() => setBulkAssetProgress(null)}
            >
              Dismiss
            </button>
            </>
          )}
        </div>
      </header>
      <div className="bulk-asset-queue__summary">
        <div className="bulk-asset-queue__current" aria-live="polite">
          <span className="bulk-asset-queue__current-label">{bulkAssetProgress.isRunning ? "CURRENT TASK" : "RESULT"}</span>
          <strong>
            {bulkAssetProgress.isRunning
              ? currentBulkAssetItem
                ? `${bulkAssetActionLabels[bulkAssetProgress.action].present} ${bulkAssetProgress.completed + 1} of ${bulkAssetProgress.total}: ${currentBulkAssetItem.title}`
                : `Processed ${bulkAssetProgress.completed} of ${bulkAssetProgress.total}`
              : `${completedBulkAssetCount} of ${bulkAssetProgress.total} ${bulkAssetActionLabels[bulkAssetProgress.action].pastTense}`}
          </strong>
        </div>
        <div className="bulk-asset-queue__stats" aria-label="Queue totals">
          <span><strong>{completedBulkAssetCount}</strong> completed</span>
          <span><strong>{pendingBulkAssetCount}</strong> pending</span>
          {failedBulkAssetIds.length > 0 && <span className="bulk-asset-queue__failed-count"><strong>{failedBulkAssetIds.length}</strong> failed</span>}
        </div>
      </div>
      <div className="bulk-asset-queue__progress-heading">
        <span>Overall progress</span>
        <strong>{bulkAssetProgressPercent}%</strong>
      </div>
      <div
        role="progressbar"
        aria-label={`${bulkAssetActionLabels[bulkAssetProgress.action].present} progress`}
        aria-valuemin={0}
        aria-valuemax={bulkAssetProgress.total}
        aria-valuenow={bulkAssetProgress.completed}
        className="bulk-asset-queue__progress-track"
      >
        <div
          className="bulk-asset-queue__progress-fill"
          style={{ width: `${bulkAssetProgressPercent}%` }}
        />
      </div>
      <div className="bulk-asset-queue__list" aria-label="Assets in queue">
        {bulkAssetProgress.items.map((item, index) => (
          <div
            key={item.id}
            className="bulk-asset-queue__item"
            data-status={item.status.toLowerCase()}
            aria-current={item.status === bulkAssetActionLabels[bulkAssetProgress.action].present ? "step" : undefined}
          >
            <span className="bulk-asset-queue__item-number">{item.status === bulkAssetActionLabels[bulkAssetProgress.action].past ? "✓" : index + 1}</span>
            <div className="bulk-asset-queue__item-copy">
              <span className="bulk-asset-queue__item-title">{item.title}</span>
              {item.errorMessage && <span role="alert" className="bulk-asset-queue__item-error">{item.errorMessage}</span>}
            </div>
            <span className={`bulk-asset-queue__status bulk-asset-queue__status--${item.status.toLowerCase()}`}>
              {item.status === bulkAssetActionLabels[bulkAssetProgress.action].present ? `${bulkAssetActionLabels[bulkAssetProgress.action].present}…` : item.status}
            </span>
          </div>
        ))}
      </div>
    </section>
  ) : null;

  const downloadOriginalFile = async (imageId) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const response = await axios.get(
        `${API_BASE_URL}/images/${imageId}/download-original`,
        {
          headers: { Authorization: `Bearer ${token}` },
          responseType: 'blob'
        }
      );
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      
      // Extract filename from response headers or use default
      const contentDisposition = response.headers['content-disposition'];
      let filename = 'original-file';
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="([^"]+)"/);
        filename = match ? match[1] : 'original-file';
      }
      
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      toast.error("Failed to download original file");
    }
  };

  const downloadThumbnail = async (image) => {
    try {
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const thumbnailUrl = `${API_BASE_URL}/images/${encodeURIComponent(String(image.id))}/download-thumbnail`;
      const response = await axios.get(
        thumbnailUrl,
        {
          headers: { Authorization: `Bearer ${token}` },
          responseType: 'blob'
        }
      );
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      
      const contentType = response.data.type || response.headers['content-type'] || '';
      const extension = contentType.includes('png')
        ? 'png'
        : contentType.includes('jpeg') || contentType.includes('jpg')
          ? 'jpg'
          : contentType.includes('gif')
            ? 'gif'
            : 'webp';
      const originalFilename = String(image.filename || image.title || `asset-${image.id}`)
        .replace(/\\/g, "/")
        .split("/")
        .pop();
      const filenameBase = originalFilename.replace(/\.[^.]*$/, "") || `asset-${image.id}`;
      const filename = `${filenameBase}.${extension}`;
      
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      if (err.response?.status === 404) {
        toast.warning("No thumbnail available for this asset");
      } else {
        toast.error("Failed to download thumbnail");
      }
    }
  };

  const storedBrandingFiles = brandingLogoStorageInfo?.files || [];
  const brandingFileAssets = [
    ...storedBrandingFiles,
    ...(privacyPolicyImages.cardIconImage && !storedBrandingFiles.some((asset) => (
      asset.assetType === "privacyPolicyCardIcon" &&
      asset.filename === getBrandingFilenameFromUrl(privacyPolicyImages.cardIconImage)
    ))
      ? [{
          assetType: "privacyPolicyCardIcon",
          filename: getBrandingFilenameFromUrl(privacyPolicyImages.cardIconImage) || "Inline page image",
          sourceDirectory: "Privacy Policy page content",
          imageUrl: privacyPolicyImages.cardIconImage,
          addedAt: privacyPolicyImages.updatedAt,
          active: true,
          needsMigration: false,
          isPageContentImage: true,
        }]
      : []),
  ];
  const brandingFilePath = (asset) => (
    asset.isPageContentImage
      ? "Database: privacy_policy_settings.content.hero.cardIconImage"
      : `${String(asset.sourceDirectory || "").replace(/[\\/]+$/, "")}/${asset.filename || ""}`
  );
  const brandingFileFieldValues = (asset) => ({
    brandFile: getBrandingAssetLabel(asset.assetType),
    filename: String(asset.filename || ""),
    folder: String(asset.sourceDirectory || ""),
    path: brandingFilePath(asset),
    dateAdded: formatBrandingFileDate(asset.addedAt),
    status: `${asset.active ? "Active" : "Inactive"}${asset.needsMigration ? " Needs migration" : asset.isPageContentImage ? " Stored in page content" : ""}`,
  });
  const searchTerm = brandingFileSearch.trim().toLocaleLowerCase();
  const matchingBrandingFileAssets = searchTerm
    ? brandingFileAssets.filter((asset) => Object.values(brandingFileFieldValues(asset))
        .some((value) => value.toLocaleLowerCase().includes(searchTerm)))
    : brandingFileAssets;
  const sortedBrandingFileAssets = brandingFileSort.key
    ? [...matchingBrandingFileAssets].sort((left, right) => {
        let comparison = 0;
        if (brandingFileSort.key === "dateAdded") {
          const leftDate = new Date(left.addedAt || "").getTime();
          const rightDate = new Date(right.addedAt || "").getTime();
          const leftHasDate = Number.isFinite(leftDate);
          const rightHasDate = Number.isFinite(rightDate);
          if (!leftHasDate || !rightHasDate) {
            if (leftHasDate !== rightHasDate) return leftHasDate ? -1 : 1;
            return 0;
          }
          comparison = leftDate - rightDate;
        } else {
          comparison = brandingFileFieldValues(left)[brandingFileSort.key].localeCompare(
            brandingFileFieldValues(right)[brandingFileSort.key],
            undefined,
            { sensitivity: "base", numeric: true }
          );
        }
        return brandingFileSort.direction === "ascending" ? comparison : -comparison;
      })
    : matchingBrandingFileAssets;
  const toggleBrandingFileSort = (key) => {
    setBrandingFileSort((previous) => ({
      key,
      direction: previous.key === key && previous.direction === "ascending"
        ? "descending"
        : "ascending",
    }));
  };
  const renderBrandingFileSortHeader = (label, key) => {
    const isActive = brandingFileSort.key === key;
    const nextDirection = isActive && brandingFileSort.direction === "ascending"
      ? "descending"
      : "ascending";
    return (
      <th scope="col" aria-sort={isActive ? brandingFileSort.direction : "none"}>
        <button
          type="button"
          className="admin-brand-logo-storage__sort-button"
          onClick={() => toggleBrandingFileSort(key)}
          aria-label={`Sort by ${label} ${nextDirection}`}
        >
          <span>{label}</span>
          <span aria-hidden="true">{isActive ? (brandingFileSort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  };

  return (
    <div
      className={
        isRejectedAssetsView
          ? `admin-rejected-assets-page${isDarkMode ? " admin-rejected-assets-page--dark" : ""}`
          : isPendingAssetsView
            ? `admin-pending-assets-page${isDarkMode ? " admin-pending-assets-page--dark" : ""}`
            : isApprovedAssetsView
              ? `admin-approved-assets-page${isDarkMode ? " admin-approved-assets-page--dark" : ""}`
              : isAllAssetsView
                ? `admin-all-assets-page${isDarkMode ? " admin-all-assets-page--dark" : ""}`
                : isReviewedAssetsView
                  ? `admin-reviewed-assets-page${isDarkMode ? " admin-reviewed-assets-page--dark" : ""}`
                  : undefined
      }
      style={{ marginTop: "30px", colorScheme: isDarkMode ? "dark" : "light" }}
    >
      {!isAdminDashboardTab && !isControlsTab && !isBackupTab && !isEmptyAdminBodyTab && !isContributorDetailsTab && !isControlsAssetsTab && !isControlsDatabaseTab && !isThumbnailGenerationSettingsTab && (
        isUsersTab ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}>
            <h2 aria-label={adminPageHeading} style={{ display: "flex", alignItems: "baseline", gap: "8px", margin: 0 }}>
              {adminPageHeading}
              <span style={{ fontSize: "0.8em", color: isDarkMode ? "#cbd5e1" : "#64748b", fontWeight: 500 }}>
                (<AnimatedAssetCount value={filteredUsers.length} />)
              </span>
            </h2>
            {brandingConfig.logo && (
              <button
                type="button"
                aria-label="Open admin email settings"
                title="Admin email settings"
                onClick={openAdminEmailSettings}
                style={{ padding: 0, border: 0, background: "transparent", cursor: "pointer", lineHeight: 0, flexShrink: 0 }}
              >
                <img
                  src={`${API_BASE_URL}${brandingConfig.logo}`}
                  alt="Website logo"
                  style={{ display: "block", width: "auto", maxWidth: "120px", height: "34px", objectFit: "contain", filter: "grayscale(1)", opacity: 0.3 }}
                />
              </button>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              {selectedUserIds.size >= 2 && (
                <>
                  {[
                    { action: "active", label: "Set Active", progressLabel: "Activating…", background: "#2e7d32" },
                    { action: "inactive", label: "Set Inactive", progressLabel: "Deactivating…", background: "#64748b" },
                    { action: "block", label: "Block Selected", progressLabel: "Blocking…", background: "#ed6c02" },
                    { action: "delete", label: "Delete Selected", progressLabel: "Deleting…", background: "#d32f2f" }
                  ].map(({ action, label, progressLabel, background }) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => applyBulkUserAction(action)}
                      disabled={Boolean(bulkUserAction)}
                      style={{
                        borderRadius: "16px",
                        border: "none",
                        background: bulkUserAction ? "#94a3b8" : background,
                        color: "white",
                        padding: "10px 14px",
                        cursor: bulkUserAction ? "wait" : "pointer"
                      }}
                    >
                      {bulkUserAction === action ? progressLabel : label}
                    </button>
                  ))}
                </>
              )}
              {isUserSelectionMode && (
                <span aria-live="polite">{selectedUserIds.size} selected</span>
              )}
              <button
                type="button"
                aria-pressed={isUserSelectionMode}
                disabled={Boolean(bulkUserAction)}
                onClick={() => {
                  if (bulkUserAction) return;
                  setIsUserSelectionMode((isSelecting) => !isSelecting);
                  setSelectedUserIds(new Set());
                }}
                style={{
                  borderRadius: "16px",
                  border: isUserSelectionMode ? "1px solid #64748b" : "none",
                  background: isUserSelectionMode ? (isDarkMode ? "#334155" : "#e2e8f0") : "#475569",
                  color: isUserSelectionMode ? (isDarkMode ? "#f8fafc" : "#1e293b") : "white",
                  padding: "10px 14px",
                  cursor: bulkUserAction ? "wait" : "pointer"
                }}
              >
                {isUserSelectionMode ? "Done" : "Select"}
              </button>
            </div>
          </div>
        ) : isPendingAssetsView || isRejectedAssetsView || isApprovedAssetsView ? (
          <div className={isPendingAssetsView ? "admin-pending-assets-heading" : isApprovedAssetsView ? "admin-approved-assets-heading" : isRejectedAssetsView ? "admin-rejected-assets-heading" : undefined} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}>
            <h2 style={{ margin: 0 }}>{adminPageHeading}</h2>
            <div className={isApprovedAssetsView ? "admin-approved-assets-heading__controls" : isRejectedAssetsView ? "admin-rejected-assets-heading__controls" : undefined} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              {bulkSelectionControls}
              {bulkAssetSelectionToggle}
              {bulkSelectionCount}
            </div>
          </div>
        ) : isLinksTab || isSitemapTab || isRedirectionLinksTab ? (
          <div
            className={isRedirectionLinksTab ? "admin-redirection-page-heading" : undefined}
            style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}
          >
            <h2 style={{ margin: 0 }}>{adminPageHeading}</h2>
            <button
              type="button"
              onClick={() => { window.location.href = `${adminBasePath}?tab=controls`; }}
              style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer" }}
            >
              Back to Controls
            </button>
          </div>
        ) : (
          <h2 className={isAllAssetsView ? "admin-all-assets-title" : isReviewedAssetsView ? "admin-reviewed-assets-title" : undefined}>{adminPageHeading}</h2>
        )
      )}

      {bulkAssetProgressDisplay}

      {shouldShowImageGrid && (
        <p className={isPendingAssetsView ? "admin-pending-assets-count" : isApprovedAssetsView ? "admin-approved-assets-count" : isRejectedAssetsView ? "admin-rejected-assets-count" : isAllAssetsView ? "admin-all-assets-count" : isReviewedAssetsView ? "admin-reviewed-assets-count" : undefined}>
          Total Assets:{" "}
          <AnimatedAssetCount value={images.length} />
        </p>
      )}

      {isAdminDashboardTab ? (
        <AdminDashboardContent images={images} users={users} collections={collections} isDarkMode={isDarkMode} />
      ) : isDailyReportPreviewRouteOpen && !dailyReportSchedulingOpen ? (
        <div style={{ display: "grid", gap: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: isDarkMode ? "#64b8ff" : "#2563eb", marginBottom: 4 }}>Daily Report Summary</div>
              <h2 style={{ margin: 0 }}>Website Analytics Preview</h2>
            </div>
            <button type="button" onClick={closeDailyReportPreview} style={{ padding: "10px 16px", borderRadius: 8, border: "none", background: isDarkMode ? "#334155" : "#e2e8f0", color: isDarkMode ? "#f8fafc" : "#0f172a", cursor: "pointer", fontWeight: 600 }}>Close</button>
          </div>
          {dailyReportPreviewLoading ? (
            <div style={{ textAlign: "center", padding: "40px 20px", color: isDarkMode ? "#a8d4f5" : "#0369a1" }}>Loading real-time data...</div>
          ) : dailyReportPreviewError ? (
            <div role="alert" style={{ padding: 18, borderRadius: 12, color: isDarkMode ? '#fecaca' : '#991b1b', background: isDarkMode ? 'rgba(127,29,29,0.25)' : '#fef2f2', border: isDarkMode ? '1px solid rgba(248,113,113,0.35)' : '1px solid #fecaca' }}>
              {dailyReportPreviewError}
              <button type="button" onClick={fetchDailyReportPreviewData} disabled={dailyReportPreviewLoading} style={{ marginLeft: 12 }}>Retry</button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 18, width: "100%" }}>
              {getDailyReportPreviewGroups().map((group) => (
                <section key={group.key} style={{ display: "grid", gap: 10 }}>
                  <h3 style={{ margin: 0, padding: "10px 12px", borderRadius: 10, background: isDarkMode ? "rgba(30,41,59,0.82)" : "#eef4ff", color: isDarkMode ? "#dbeafe" : "#1e3a8a", fontSize: 14, fontWeight: 800 }}>{group.label}</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              {group.rows.map((row) => (
                <div key={row.key} style={{ width: "100%", minHeight: 200, boxSizing: "border-box", padding: "12px 10px 10px", borderRadius: 14, background: isDarkMode ? "linear-gradient(135deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))" : "linear-gradient(135deg, rgba(37,99,235,0.08), rgba(14,165,233,0.04))", border: isDarkMode ? "1.5px solid rgba(96,165,250,0.3)" : "1.5px solid rgba(37,99,235,0.18)", boxShadow: isDarkMode ? "0 10px 18px rgba(2,6,23,0.22)" : "0 4px 12px rgba(15,23,42,0.08)", overflowX: "hidden", display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: isDarkMode ? "#93c5fd" : "#2563eb", marginBottom: 2 }}>{row.label}</div>
                  {row.key === "paymentFailedCount" && (DAILY_REPORT_PREVIEW_VALUES.paymentFailedCurrencyBreakdown || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.paymentFailedCurrencyBreakdown.map((item) => <span key={item.currency}>{formatPaymentFailedCurrencyTotal(item)}</span>)}</div>}
                  {row.key === "totalRevenueInr" && (DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown.map((item) => <span key={item.currency || item.name}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                  {row.key === "totalDiscountInr" && (DAILY_REPORT_PREVIEW_VALUES.discountCurrencyBreakdown || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.discountCurrencyBreakdown.map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                  {row.key === "totalEarningsInr" && (DAILY_REPORT_PREVIEW_VALUES.earningsCurrencyBreakdown || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.earningsCurrencyBreakdown.map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                  {row.key.match(/^(revenue|discount|earnings)(Last7Days|Last30Days|CurrentMonth|CurrentFy|Last365Days)$/) && (DAILY_REPORT_PREVIEW_VALUES[row.key] || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES[row.key].map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                  {row.key !== "paymentFailedCount" && row.key !== "totalRevenueInr" && row.key !== "totalDiscountInr" && row.key !== "totalEarningsInr" && !row.key.match(/^(revenue|discount|earnings)(Last7Days|Last30Days|CurrentMonth|CurrentFy|Last365Days)$/) && <div style={{ fontSize: 26, fontWeight: 800, color: isDarkMode ? "#e0f2fe" : "#1d4ed8", lineHeight: 1.15, wordBreak: "break-word" }}>{DAILY_REPORT_PREVIEW_VALUES[row.key] || "—"}</div>}
                  {renderDailyReportBreakdowns(row.key)}
                </div>
              ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          {dailyReportSmtpFormOpen && (
            <div style={{ padding: 16, borderRadius: 14, background: isDarkMode ? 'rgba(15,23,42,0.72)' : '#f8fafc', border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid #e2e8f0' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Daily Report SMTP Settings</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                {[
                  ['sender_name', 'Sender name', 'text'],
                  ['sender_email', 'Sender email', 'email'],
                  ['smtp_host', 'SMTP host', 'text'],
                  ['smtp_port', 'SMTP port', 'number'],
                  ['smtp_user', 'SMTP username', 'text'],
                  ['smtp_pass', 'SMTP password', 'password']
                ].map(([key, label, type]) => (
                  <label key={key} style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
                    {label}
                    <input type={type} value={dailyReportSmtpDraft[key] || ''} onChange={(event) => setDailyReportSmtpDraft((previous) => ({ ...previous, [key]: event.target.value }))} style={{ padding: '9px 10px', borderRadius: 8, border: isDarkMode ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1', background: isDarkMode ? '#0f172a' : '#fff', color: isDarkMode ? '#f8fafc' : '#0f172a' }} />
                  </label>
                ))}
              </div>
              {dailyReportSmtpMessage && <div role="status" style={{ marginTop: 10, color: dailyReportSmtpMessage.includes('successfully') || dailyReportSmtpMessage.includes('saved') ? '#16a34a' : '#b91c1c', fontSize: 12, fontWeight: 600 }}>{dailyReportSmtpMessage}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                <button type="button" onClick={verifyDailyReportSmtpSettings} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#7c3aed', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Verify SMTP Settings</button>
                <button type="button" onClick={saveDailyReportSmtpSettings} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#2563eb', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Save SMTP for Daily Reports</button>
                <button type="button" onClick={() => { setDailyReportTestMailRecipient(''); setDailyReportTestMailOpen(true); }} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#0f766e', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Send Test Mail</button>
              </div>
            </div>
          )}
          {dailyReportTestMailOpen && (
            <div style={{ position: 'fixed', inset: 0, zIndex: 1700, background: 'rgba(2,6,23,0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div role="dialog" aria-modal="true" aria-label="Send Test Mail" style={{ width: '100%', maxWidth: 460, padding: 22, borderRadius: 14, background: isDarkMode ? '#0f172a' : '#fff', color: isDarkMode ? '#f8fafc' : '#0f172a', boxShadow: '0 24px 70px rgba(0,0,0,0.28)' }}>
                <h3 style={{ margin: '0 0 8px' }}>Send Test Mail</h3>
                <p style={{ margin: '0 0 16px', color: isDarkMode ? '#cbd5e1' : '#64748b', fontSize: 13 }}>Enter the email address that should receive this daily report test.</p>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Recipient email
                  <input type="email" autoFocus value={dailyReportTestMailRecipient} onChange={(event) => setDailyReportTestMailRecipient(event.target.value)} placeholder="recipient@example.com" style={{ padding: '10px 12px', borderRadius: 8, border: isDarkMode ? '1px solid #475569' : '1px solid #cbd5e1', background: isDarkMode ? '#111827' : '#fff', color: isDarkMode ? '#f8fafc' : '#0f172a' }} />
                </label>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                  <button type="button" onClick={() => setDailyReportTestMailOpen(false)} style={{ padding: '10px 14px', borderRadius: 8, border: 0, background: isDarkMode ? '#334155' : '#e2e8f0', color: isDarkMode ? '#f8fafc' : '#0f172a', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
                  <button type="button" onClick={sendDailyReportNow} disabled={dailyReportSmtpSaving || !dailyReportTestMailRecipient.trim()} style={{ padding: '10px 14px', borderRadius: 8, border: 0, background: '#0f766e', color: '#fff', cursor: dailyReportSmtpSaving || !dailyReportTestMailRecipient.trim() ? 'not-allowed' : 'pointer', fontWeight: 600 }}>{dailyReportSmtpSaving ? 'Sending...' : 'Send Test Mail'}</button>
                </div>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 16, borderTop: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid #e2e8f0' }}>
            <button type="button" onClick={openDailyReportSmtpForm} style={{ padding: '12px 18px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>Report SMTP Setting</button>
            <button type="button" onClick={openDailyReportScheduleFromPreview} style={{ padding: '12px 18px', borderRadius: 10, border: 'none', background: '#0f766e', color: '#fff', cursor: 'pointer', fontWeight: 600 }}>Schedule Report</button>
          </div>
        </div>
      ) : isDailyReportSettingsRouteOpen ? (
        renderDailyReportSettingsContent()
      ) : isRedirectionLinksTab ? (
        <section className={`redirection-page ${isDarkMode ? "redirection-page--dark" : ""}`} aria-label="Redirection Links page">
          <div className="redirection-hero">
            <div className="redirection-hero__icon" aria-hidden="true">↗</div>
            <div>
              <span className="redirection-eyebrow">Navigation control</span>
              <h3>Route visitors with confidence</h3>
              <p>Keep old links useful and send visitors to the right destination without touching your code.</p>
            </div>
            <div className="redirection-hero__stat">
              <strong>{redirectRules.filter((rule) => rule.enabled !== false).length}</strong>
              <span>Active rules</span>
            </div>
          </div>
          <div className="redirection-grid">
            <div className="redirection-form-card">
              <div className="redirection-card-heading">
                <div>
                  <span className="redirection-eyebrow">Create a rule</span>
                  <h3>New redirect</h3>
                </div>
                <span className="redirection-status"><span aria-hidden="true" /> Live</span>
              </div>
              <p className="redirection-muted">Map an internal path to another page or a secure external URL.</p>
              <form onSubmit={saveRedirectRule} className="redirection-form">
                <label htmlFor="redirect-from">
                  <span>Redirect From</span>
                  <input
                    id="redirect-from"
                    aria-label="Redirect From"
                    type="text"
                    value={redirectFrom}
                    onChange={(event) => setRedirectFrom(event.target.value)}
                    placeholder="/old-page"
                    required
                  />
                  <small>Example: /summer-sale</small>
                </label>
                <div className="redirection-flow-arrow" aria-hidden="true">↓</div>
                <label htmlFor="redirect-to">
                  <span>Redirect To</span>
                  <input
                    id="redirect-to"
                    aria-label="Redirect To"
                    type="text"
                    value={redirectTo}
                    onChange={(event) => setRedirectTo(event.target.value)}
                    placeholder="/new-page or https://example.com"
                    required
                  />
                  <small>Use a page path or an https:// URL</small>
                </label>
                <button type="submit" disabled={redirectRulesSaving} className="redirection-submit">
                  {redirectRulesSaving ? "Saving..." : "Save Redirect"} <span aria-hidden="true">→</span>
                </button>
              </form>
              {redirectRulesError ? <p role="alert" className="redirection-error">{redirectRulesError}</p> : null}
            </div>
            <div className="redirection-rules-card">
              <div className="redirection-card-heading">
                <div>
                  <span className="redirection-eyebrow">Your configuration</span>
                  <h3>Saved redirects</h3>
                </div>
                <span className="redirection-count">{filteredRedirectRules.length}</span>
              </div>
              {redirectRules.length > 0 && (
                <div className="redirection-search-toolbar">
                  <div className="redirection-search-filters" aria-label="Saved redirect filters">
                    <div className="redirection-search-control">
                      <label className="redirection-search-scope" htmlFor="redirect-search-field">
                        <span className="sr-only">Search in</span>
                        <select
                          id="redirect-search-field"
                          value={redirectSearchField}
                          onChange={(event) => {
                            setRedirectSearchField(event.target.value);
                            setRedirectCurrentPage(1);
                          }}
                          aria-label="Search redirects in"
                        >
                          <option value="both">Both fields</option>
                          <option value="from">Redirect From</option>
                          <option value="to">Redirect To</option>
                        </select>
                      </label>
                      <span className="redirection-search-divider" aria-hidden="true" />
                      <svg className="redirection-search-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <circle cx="10.8" cy="10.8" r="6.8" />
                        <path d="m16 16 4.2 4.2" />
                      </svg>
                      <label className="redirection-search-input" htmlFor="redirect-search">
                        <span className="sr-only">Search saved redirects</span>
                        <input
                          id="redirect-search"
                          type="search"
                          value={redirectSearch}
                          onChange={(event) => {
                            setRedirectSearch(event.target.value);
                            setRedirectCurrentPage(1);
                          }}
                          placeholder={
                            redirectSearchField === "from"
                              ? "Search source paths"
                              : redirectSearchField === "to"
                                ? "Search destination URLs"
                                : "Search paths or destination URLs"
                          }
                          aria-label="Search saved redirects"
                        />
                      </label>
                      {redirectSearch && (
                        <button
                          type="button"
                          className="redirection-clear-filters"
                          onClick={() => setRedirectSearch("")}
                          aria-label="Clear redirect search"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="redirection-export"
                    onClick={exportRedirectRulesCsv}
                    disabled={sortedRedirectRules.length === 0}
                    aria-label={`Export ${sortedRedirectRules.length} redirect${sortedRedirectRules.length === 1 ? "" : "s"} as CSV`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M12 3v11m0 0 4-4m-4 4-4-4" />
                      <path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
                    </svg>
                    Export CSV
                  </button>
                </div>
              )}
              {redirectRulesLoading ? <p role="status" className="redirection-empty">Loading redirect rules...</p> : null}
              {!redirectRulesLoading && redirectRules.length === 0 ? (
                <div className="redirection-empty">
                  <div className="redirection-empty__icon" aria-hidden="true">⌁</div>
                  <strong>No redirect rules yet</strong>
                  <span>Your saved routes will appear here.</span>
                </div>
              ) : null}
              {!redirectRulesLoading && redirectRules.length > 0 && filteredRedirectRules.length === 0 ? (
                <div className="redirection-empty">
                  <div className="redirection-empty__icon" aria-hidden="true">⌁</div>
                  <strong>No matching redirects</strong>
                  <span>Try a different search or field option.</span>
                </div>
              ) : null}
              {filteredRedirectRules.length > 0 && (
                <div className="redirection-table-wrap">
                  <table className="redirection-table">
                    <thead>
                      <tr>
                        <th scope="col">S.No.</th>
                        <th scope="col">Redirect From</th>
                        <th scope="col">Redirect To</th>
                        <th scope="col" aria-sort={redirectDateSortOrder || "none"}>
                          <button
                            type="button"
                            className="redirection-date-sort"
                            onClick={() => {
                              setRedirectCurrentPage(1);
                              setRedirectDateSortOrder((current) => (
                                current === "ascending" ? "descending" : "ascending"
                              ));
                            }}
                            aria-label={`Sort by date ${redirectDateSortOrder === "ascending" ? "descending" : "ascending"}`}
                          >
                            Date <span aria-hidden="true">
                              {redirectDateSortOrder === "ascending"
                                ? "↑"
                                : redirectDateSortOrder === "descending" ? "↓" : "↕"}
                            </span>
                          </button>
                        </th>
                        <th scope="col">Status</th>
                        <th scope="col"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedRedirectRules.map((rule, index) => (
                        <tr key={rule.id}>
                          <td data-label="S.No.">{(redirectCurrentPage - 1) * redirectPageSize + index + 1}</td>
                          <td data-label="Redirect From"><strong>{rule.redirect_from}</strong></td>
                          <td data-label="Redirect To">→ {rule.redirect_to}</td>
                          <td data-label="Date">
                            {rule.created_at ? (
                              <time dateTime={rule.created_at}>
                                {formatIndiaDate(rule.created_at, { day: "2-digit", month: "short", year: "numeric" })}
                              </time>
                            ) : "—"}
                          </td>
                          <td data-label="Status">
                            <span className={`redirection-table-status ${rule.enabled === false ? "redirection-table-status--disabled" : ""}`}>
                              <span aria-hidden="true" /> {rule.enabled === false ? "Disabled" : "Active"}
                            </span>
                          </td>
                          <td data-label="Actions">
                            <div className="redirection-actions">
                              <button
                                type="button"
                                onClick={() => toggleRedirectRule(rule)}
                                disabled={redirectRulesUpdatingIds.has(rule.id)}
                                aria-label={`${rule.enabled === false ? "Enable" : "Disable"} redirect ${rule.redirect_from}`}
                                className={`redirection-toggle ${rule.enabled === false ? "redirection-toggle--enable" : ""}`}
                              >
                                {redirectRulesUpdatingIds.has(rule.id)
                                  ? "Saving..."
                                  : rule.enabled === false ? "Enable" : "Disable"}
                              </button>
                              <button type="button" onClick={() => deleteRedirectRule(rule.id)} className="redirection-delete">Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {sortedRedirectRules.length > 0 && (
                <Pagination
                  currentPage={redirectCurrentPage}
                  totalPages={redirectTotalPages}
                  totalImages={sortedRedirectRules.length}
                  setCurrentPage={setRedirectCurrentPage}
                  darkMode={isDarkMode}
                  totalLabel="Total redirects"
                />
              )}
            </div>
          </div>
        </section>
      ) : isLinksTab || isSitemapTab ? (
        <section
          aria-label={`${adminPageHeading} page`}
          className={isSitemapTab ? "admin-sitemap-page" : undefined}
          style={isLinksTab ? { display: "flex", flexWrap: "wrap", gap: "20px", justifyContent: "flex-start" } : undefined}
        >
          {isSitemapTab && (
            <div className="admin-panel-card admin-sitemap-card" style={{ width: "100%", height: "auto", minHeight: 0, overflow: "visible", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#0f172a" }}>
              <h3 style={{ marginTop: 0 }}>Sitemap</h3>
              <label style={{ display: "grid", gap: "8px", marginBottom: "16px" }}>
                <span>Sitemap storage directory</span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="text"
                    aria-label="Sitemap storage directory"
                    placeholder="/absolute/path/to/sitemap-folder"
                    value={sitemapFilePath}
                    onChange={(event) => setSitemapFilePath(event.target.value)}
                    disabled={sitemapSettingsLoading || sitemapSettingsSaving}
                    style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "10px 12px", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", background: isDarkMode ? "#0f172a" : "#fff", color: isDarkMode ? "#f8fafc" : "#0f172a" }}
                  />
                  <button
                    type="button"
                    onClick={() => openStorageFolderBrowser("sitemap")}
                    disabled={sitemapSettingsLoading || sitemapSettingsSaving}
                    style={{ padding: "10px 14px", border: 0, borderRadius: "8px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: sitemapSettingsLoading || sitemapSettingsSaving ? "not-allowed" : "pointer" }}
                  >
                    Browse
                  </button>
                </div>
              </label>
              <p style={{ margin: "-8px 0 16px", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.9rem" }}>
                Leave this empty to use the backend&apos;s default sitemap directory.
              </p>
              <button
                type="button"
                onClick={saveSitemapFilePath}
                disabled={sitemapSettingsLoading || sitemapSettingsSaving}
                style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: sitemapSettingsSaving || sitemapSettingsLoading ? "not-allowed" : "pointer" }}
              >
                {sitemapSettingsLoading ? "Loading..." : sitemapSettingsSaving ? "Saving..." : "Save Sitemap Path"}
              </button>
              {sitemapSettingsMessage && <p role="status" style={{ color: "#16a34a" }}>{sitemapSettingsMessage}</p>}
              {sitemapSettingsError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {sitemapSettingsError}{" "}
                  <button type="button" onClick={() => setSitemapSettingsRetry((attempt) => attempt + 1)} disabled={sitemapSettingsLoading}>
                    Retry
                  </button>
                </p>
              )}
            </div>
          )}
          {isSitemapTab && <SitemapGenerationPanel isDarkMode={isDarkMode} />}
          {isLinksTab && <LinksScanPanel isDarkMode={isDarkMode} />}
          {isSitemapTab && storageBrowseTarget === "sitemap" && (
            <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setStorageBrowseTarget(""); }} style={{ position: "fixed", inset: 0, zIndex: 10001, display: "grid", placeItems: "center", padding: "20px", background: "rgba(15,23,42,0.58)" }}>
              <section role="dialog" aria-modal="true" aria-labelledby="sitemap-browser-title" style={{ display: "grid", gridTemplateRows: "auto auto minmax(0, 1fr)", gap: "14px", width: "min(680px, 100%)", height: "min(640px, calc(100vh - 40px))", maxHeight: "calc(100vh - 40px)", minHeight: 0, overflow: "hidden", padding: "22px", borderRadius: "16px", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#0f172a", boxShadow: "0 24px 70px rgba(0,0,0,0.35)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                  <div>
                    <h3 id="sitemap-browser-title" style={{ margin: 0 }}>Browse Sitemap folders</h3>
                    <p style={{ margin: "6px 0 0", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.8rem", overflowWrap: "anywhere" }}>{storageBrowsePath || "Choose a mounted storage location"}</p>
                  </div>
                  <button type="button" onClick={() => setStorageBrowseTarget("")} style={{ padding: "7px 11px", border: 0, borderRadius: "7px", background: isDarkMode ? "#334155" : "#e2e8f0", color: "inherit", cursor: "pointer" }}>Close</button>
                </div>
                {storageBrowseError ? <p role="alert" style={{ margin: 0, color: "#dc2626" }}>{storageBrowseError}</p> : null}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {storageBrowsePath ? <button type="button" onClick={() => storageBrowseParentPath ? browseStorageDirectory(storageBrowseParentPath) : (setStorageBrowsePath(""), setStorageBrowseParentPath(""), setStorageBrowseDirectories([]))} disabled={storageBrowseLoading} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: isDarkMode ? "#334155" : "#e2e8f0", color: "inherit", cursor: "pointer" }}>↑ Up</button> : null}
                  {storageBrowsePath ? <button type="button" onClick={selectStorageBrowserFolder} disabled={storageBrowseLoading || sitemapSettingsSaving} style={{ padding: "8px 11px", border: 0, borderRadius: "7px", background: "#2563eb", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Use this folder</button> : null}
                </div>
                <div style={{ minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", borderRadius: "10px" }}>
                  {storageBrowseLoading ? <p style={{ padding: "14px", margin: 0 }}>Loading folders...</p> : storageBrowsePath ? (
                    storageBrowseDirectories.length ? storageBrowseDirectories.map((directory) => (
                      <button key={directory.path} type="button" onClick={() => browseStorageDirectory(directory.path)} style={{ display: "flex", width: "100%", alignItems: "flex-start", gap: "10px", padding: "12px 14px", border: 0, borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #f1f5f9", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                        <span aria-hidden="true">📁</span>
                        <span style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                          <strong>{directory.name}</strong>
                          <span style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.78rem", overflowWrap: "anywhere" }}>{directory.path}</span>
                        </span>
                      </button>
                    )) : <p style={{ padding: "14px", margin: 0, color: isDarkMode ? "#94a3b8" : "#64748b" }}>No subfolders in this location.</p>
                  ) : storageBrowseRoots.length ? storageBrowseRoots.map((root) => (
                    <button key={root.path} type="button" onClick={() => browseStorageDirectory(root.path)} style={{ display: "flex", flexDirection: "column", width: "100%", gap: "4px", padding: "12px 14px", border: 0, borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #f1f5f9", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                      <strong>{root.name}</strong><span style={{ color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.78rem", overflowWrap: "anywhere" }}>{root.path}</span>
                    </button>
                  )) : <p style={{ padding: "14px", margin: 0 }}>No mounted storage folders are available.</p>}
                </div>
              </section>
            </div>
          )}
        </section>
      ) : isBackupTab || isRestoreTab ? (
        <AdminBackupPage
          isDarkMode={isDarkMode}
          apiBaseUrl={API_BASE_URL}
          getAuthToken={getEffectiveAuthToken}
          restoreMode={isRestoreTab}
        />
      ) : isContributorDetailsTab ? (
        <div className="admin-contributor-details-page" style={{ display: "grid", gap: "16px", width: "100%" }}>
              <label htmlFor="contributor-search" style={{ display: "block", width: "100%" }}>
              <input
                id="contributor-search"
                type="search"
                className="admin-contributor-search"
                aria-label="Search contributors"
                placeholder="Search by username or email"
                value={contributorSearch}
                onChange={(event) => {
                  setContributorSearch(event.target.value);
                  setSelectedContributor(null);
                  syncContributorUrl("");
                }}
                style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.35)" : "1px solid #cbd5e1", borderRadius: "8px", fontSize: "1rem", background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#e2e8f0" : "#111827" }}
              />
          </label>
          {contributorSearch.trim() && !selectedContributor && (
            <div className="admin-contributor-search-results" style={{ display: "grid", gap: "10px", width: "100%" }}>
              {filteredContributorUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="admin-contributor-search-result"
                  onClick={() => {
                    setSelectedContributor(user);
                    syncContributorUrl(user.username || "");
                  }}
                  onMouseEnter={() => setHoveredContributorId(user.id)}
                  onMouseLeave={() => setHoveredContributorId(null)}
                  style={{ display: "grid", gap: "4px", padding: "12px", textAlign: "left", border: selectedContributor?.id === user.id ? "2px solid #1976d2" : isDarkMode ? "1px solid rgba(148, 163, 184, 0.35)" : "1px solid #ddd", borderRadius: "8px", background: hoveredContributorId === user.id ? (isDarkMode ? "#1e293b" : "#eff6ff") : (isDarkMode ? "#0f172a" : "#ffffff"), color: isDarkMode ? "#e2e8f0" : "#111827", cursor: "pointer" }}
                >
                  <strong style={{ color: isDarkMode ? "#f8fafc" : undefined }}>{user.full_name || user.username || "Unnamed contributor"}</strong>
                  <span style={{ color: isDarkMode ? "#cbd5e1" : undefined }}>Username: {user.username || "-"}</span>
                  <span style={{ color: isDarkMode ? "#cbd5e1" : undefined }}>Email: {user.email || "-"}</span>
                </button>
              ))}
              {filteredContributorUsers.length === 0 && <p style={{ color: isDarkMode ? "#cbd5e1" : undefined }}>No contributors match your search.</p>}
            </div>
          )}
          {selectedContributor && (
            <section className="admin-contributor-details-card" aria-label="Selected contributor details" style={{ display: "grid", gap: "14px", padding: "16px", border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.35)" : "1px solid #cbd5e1", borderRadius: "8px", background: isDarkMode ? "#0f172a" : "#f8fafc", color: isDarkMode ? "#e2e8f0" : "#111827" }}>
              <div className="admin-contributor-details-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <div className="admin-contributor-details-heading-group">
                  <span className="admin-contributor-details-kicker">Contributor profile</span>
                  <strong className="admin-contributor-details-heading">{selectedContributor.full_name || selectedContributor.username || "Unnamed contributor"}</strong>
                </div>
                <span className="admin-contributor-profile-status">{selectedContributor.status || "Unknown status"}</span>
              </div>

              <div className="admin-contributor-details-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
                {[
                  { label: "Contributor ID", value: selectedContributor.id || "-" },
                  { label: "Full name", value: selectedContributor.full_name || "-" },
                  { label: "Username", value: selectedContributor.username || "-" },
                  { label: "Email", value: selectedContributor.email || "-" },
                  { label: "Role", value: selectedContributor.role || "-" },
                  { label: "Status", value: selectedContributor.status || "-" },
                  { label: "Identity number", value: selectedContributor.identity_number || "-" },
                  { label: "Credits", value: selectedContributor.credits ?? "-" },
                  { label: "OTP enabled", value: selectedContributor.otp_enabled ? "Yes" : "No" },
                  { label: "Permissions", value: (() => {
                    const rawPermissions = selectedContributor.custom_permissions;
                    const permissions = normalizeCustomPermissions(rawPermissions || {});
                    const hasConfiguredLimit = rawPermissions && typeof rawPermissions === "object"
                      && (rawPermissions.upload_limit_value != null || rawPermissions.upload_limit_unit);
                    const uploadLimit = hasConfiguredLimit ? getUploadLimitDisplay(permissions) : "20 MB";
                    return `Bulk upload: ${permissions.bulk_upload ? "Yes" : "No"}\nUpload limit: ${uploadLimit}`;
                  })() },
                  { label: "Joining date", value: selectedContributor.created_at ? formatIndiaDate(selectedContributor.created_at) : "-" },
                  { label: "Reputation score", value: selectedContributor.reputation_score ?? selectedContributor.reputation ?? selectedContributor.score ?? "-" },
                  { label: "Total earnings", value: selectedContributor.total_earnings ?? selectedContributor.earnings ?? "-" },
                  { label: "Total downloads", value: selectedContributor.total_downloads ?? selectedContributor.downloads ?? "-" },
                  { label: "Total uploads", value: selectedContributor.total_uploads ?? selectedContributor.uploads ?? "-" },
                  { label: "Total likes", value: selectedContributor.total_likes ?? selectedContributor.likes ?? "-" },
                  { label: "Total views", value: selectedContributor.total_views ?? selectedContributor.views ?? "-" },
                  { label: "Loyalty points", value: selectedContributor.loyalty_points ?? selectedContributor.loyalty ?? "-" },
                  { label: "Unpaid earnings", value: selectedContributor.unpaid_earnings ?? selectedContributor.unpaid ?? "-" },
                  { label: "Orders", value: Number(selectedContributor.orders ?? 0) },
                  { label: "Approved", value: Number(selectedContributor.approved ?? 0) },
                  { label: "Pending", value: Number(selectedContributor.pending ?? 0) },
                  { label: "Rejected", value: Number(selectedContributor.rejected ?? 0) }
                ].map((detail) => (
                  <article
                    key={detail.label}
                    className="admin-contributor-detail-card"
                    style={{ padding: "12px", border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.32)" : "1px solid #cbd5e1", borderRadius: "8px", background: isDarkMode ? "#111827" : "#ffffff", boxShadow: isDarkMode ? "0 10px 20px rgba(2, 6, 23, 0.35)" : "0 8px 16px rgba(15, 23, 42, 0.06)", cursor: "default" }}
                  >
                    <div style={{ fontSize: "0.76rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "6px", color: isDarkMode ? "#93c5fd" : "#475569" }}>{detail.label}</div>
                    <div style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#111827", wordBreak: "break-word", whiteSpace: detail.label === "Permissions" ? "pre-line" : "normal" }}>{detail.label === "Orders" || detail.label === "Approved" || detail.label === "Pending" || detail.label === "Rejected" ? Number(detail.value || 0).toLocaleString('en-US') : detail.value}</div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : isTaxFormsTab ? (
        <div style={{ display: "grid", gap: "20px" }}>
          <div className="admin-panel-card" style={{ maxWidth: "760px" }}>
            <h3>Tax Forms</h3>
            <p>Open contributor tax profiles and review submitted tax information.</p>
            <div style={{ display: "grid", gap: "10px", marginTop: "16px" }}>
              {users.filter((user) => String(user.role || "").toLowerCase() === "contributor").map((user) => (
                <div key={user.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "12px", border: "1px solid #ddd", borderRadius: "8px" }}>
                  <span><strong>{user.full_name || user.username || "Unnamed contributor"}</strong><br />{user.email || "-"}</span>
                  <span>{user.tax_form_status || "Not submitted"}</span>
                </div>
              ))}
              {users.filter((user) => String(user.role || "").toLowerCase() === "contributor").length === 0 && <p>No contributor tax forms found.</p>}
            </div>
          </div>
        </div>
      ) : isCustomerDetailsTab ? (
        <>
        <div className={`admin-customer-details-page${isDarkMode ? " is-dark" : ""}`}>
          <section className="admin-customer-details-hero" aria-labelledby="admin-customer-details-title">
            <div className="admin-customer-details-hero__copy">
              <span className="admin-customer-details-eyebrow">CUSTOMER DIRECTORY</span>
              <h3 id="admin-customer-details-title">Customer overview</h3>
              <p>Review customer accounts and contact information in one place.</p>
            </div>
            <div className="admin-customer-details-summary" aria-label="Customer account summary">
              <div>
                <span>Total accounts</span>
                <strong>{customerUsers.length}</strong>
              </div>
              <div>
                <span>Active</span>
                <strong>{customerUsers.filter(({ user }) => String(user.status || "").toLowerCase() === "active").length}</strong>
              </div>
              <div>
                <span>Pending</span>
                <strong>{customerUsers.filter(({ user }) => String(user.status || "").toLowerCase() === "pending").length}</strong>
              </div>
            </div>
          </section>

          <section className="admin-customer-directory" aria-labelledby="admin-customer-directory-title">
            <div className="admin-customer-directory__heading">
              <div className="admin-customer-directory__heading-main">
                <span className="admin-customer-details-eyebrow">ACCOUNTS</span>
                <div className="admin-customer-directory__title-row">
                  <h4 id="admin-customer-directory-title">Customer directory</h4>
                  <div className="admin-customer-directory__search-controls" role="search">
                    <input
                      type="search"
                      aria-label="Search customers"
                      placeholder="Search..."
                      title="Search by full name, username, email, or identity number"
                      value={customerSearchQuery}
                      onChange={(event) => {
                        setCustomerCurrentPage(1);
                        setCustomerSearchQuery(event.target.value);
                      }}
                    />
                  </div>
                </div>
              </div>
              <span className="admin-customer-directory__count" aria-live="polite">
                {hasCustomerSearch ? `${sortedCustomerUsers.length} of ${customerUsers.length} customers` : `${customerUsers.length} ${customerUsers.length === 1 ? "customer" : "customers"}`}
              </span>
            </div>
            <div className="admin-customer-directory__sort-controls">
              <label>
                <span>Sort by</span>
                <select
                  aria-label="Sort customers by"
                  value={customerSortConfig.key}
                  onChange={(event) => handleCustomerSortColumnChange(event.target.value)}
                >
                  <option value="">Select a column</option>
                  {CUSTOMER_DETAILS_COLUMNS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <button
                type="button"
                onClick={handleCustomerSortDirectionToggle}
                disabled={!customerSortConfig.key}
                aria-label={customerSortConfig.direction === "ascending" ? "Switch to descending order" : "Switch to ascending order"}
              >
                {customerSortConfig.direction === "ascending" ? "Ascending ↑" : "Descending ↓"}
              </button>
            </div>
            {sortedCustomerUsers.length > 0 ? (
              <>
                <div className="admin-customer-directory__table-wrap">
                  <table className="admin-customer-directory__table" aria-label="Customer account details">
                    <colgroup>
                      <col style={{ width: "64px" }} />
                      <col style={{ width: "64px" }} />
                      <col style={{ width: "220px" }} />
                      <col style={{ width: "135px" }} />
                      <col style={{ width: "200px" }} />
                      <col style={{ width: "130px" }} />
                      <col style={{ width: "100px" }} />
                      <col style={{ width: "88px" }} />
                      <col style={{ width: "100px" }} />
                      <col style={{ width: "190px" }} />
                      <col style={{ width: "90px" }} />
                      <col style={{ width: "110px" }} />
                      <col style={{ width: "100px" }} />
                      <col style={{ width: "90px" }} />
                      <col style={{ width: "135px" }} />
                      <col style={{ width: "175px" }} />
                      <col style={{ width: "170px" }} />
                      <col style={{ width: "220px" }} />
                      <col style={{ width: "230px" }} />
                      <col style={{ width: "110px" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="admin-customer-directory__serial" scope="col">Sr. No.</th>
                        {CUSTOMER_DETAILS_COLUMNS.map(([key, label]) => {
                          const isActive = customerSortConfig.key === key;
                          return (
                            <th
                              key={key}
                              scope="col"
                              aria-sort={isActive ? customerSortConfig.direction === "ascending" ? "ascending" : "descending" : "none"}
                            >
                              <button type="button" className="admin-customer-directory__sort-button" onClick={() => handleCustomerSort(key)}>
                                <span>{label}</span>
                                <span aria-hidden="true">{isActive ? customerSortConfig.direction === "ascending" ? "↑" : "↓" : "↕"}</span>
                              </button>
                            </th>
                          );
                        })}
                        <th scope="col">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleCustomerUsers.map(({ user, displayName, initials, statusTone }, rowIndex) => {
                        const serialNo = (customerCurrentPage - 1) * CUSTOMER_DETAILS_PAGE_SIZE + rowIndex + 1;
                        return (
                          <tr key={user.id}>
                            <td className="admin-customer-directory__serial" data-label="Sr. No.">{serialNo}</td>
                            {CUSTOMER_DETAILS_COLUMNS.map(([key, label]) => (
                              <td key={key} data-label={label} data-column={key}>
                                {key === "full_name" ? (
                                  <div className="admin-customer-directory__customer">
                                    <div className="admin-customer-card__avatar" aria-hidden="true">{initials}</div>
                                    <div>
                                      <strong>{displayName}</strong>
                                      <span>Customer account</span>
                                    </div>
                                  </div>
                                ) : key === "status" ? (
                                  <span className={`admin-customer-card__status admin-customer-card__status--${statusTone}`}>
                                    {user.status || "-"}
                                  </span>
                                ) : key === "login_monitoring_active" ? (
                                  <span className={`admin-customer-card__status admin-customer-card__status--${isCustomerMonitoringActive(user, currentTime) ? "active" : "other"}`}>
                                    {formatCustomerValue(user, key, currentTime)}
                                  </span>
                                ) : formatCustomerValue(user, key, currentTime)}
                              </td>
                            ))}
                            <td data-label="Details">
                              <button className="admin-customer-directory__details-button" type="button" onClick={() => openLoginSecurityDetails(user)}>
                                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                                  <path d="M10 2.5 16 5v4.3c0 3.5-2.4 6.3-6 8.2-3.6-1.9-6-4.7-6-8.2V5l6-2.5Z" />
                                  <path d="m7.5 9.8 1.7 1.7 3.4-3.6" />
                                </svg>
                                <span>Details</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="admin-customer-directory__grid">
                  {visibleCustomerUsers.map(({ user, displayName, initials, statusTone }, rowIndex) => {
                    const serialNo = (customerCurrentPage - 1) * CUSTOMER_DETAILS_PAGE_SIZE + rowIndex + 1;
                    return (
                      <article className="admin-customer-card" key={user.id}>
                        <div className="admin-customer-card__top">
                          <div className="admin-customer-card__avatar" aria-hidden="true">{initials}</div>
                          <span className={`admin-customer-card__status admin-customer-card__status--${statusTone}`}>
                            {user.status || "-"}
                          </span>
                        </div>
                        <div className="admin-customer-card__identity">
                          <h5>{displayName}</h5>
                          <span>Customer account</span>
                        </div>
                        <div className="admin-customer-card__details">
                          <div>
                            <span>Sr. No.</span>
                            <strong>{serialNo}</strong>
                          </div>
                          {CUSTOMER_DETAILS_COLUMNS
                            .filter(([key]) => key !== "full_name" && key !== "status")
                            .map(([key, label]) => (
                              <div key={key}>
                                <span>{label}</span>
                                <strong>{formatCustomerValue(user, key, currentTime)}</strong>
                              </div>
                            ))}
                        </div>
                        <button className="admin-customer-directory__details-button" type="button" onClick={() => openLoginSecurityDetails(user)}>
                          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                            <path d="M10 2.5 16 5v4.3c0 3.5-2.4 6.3-6 8.2-3.6-1.9-6-4.7-6-8.2V5l6-2.5Z" />
                            <path d="m7.5 9.8 1.7 1.7 3.4-3.6" />
                          </svg>
                          <span>Login security details</span>
                          <span className="admin-customer-directory__details-arrow" aria-hidden="true">→</span>
                        </button>
                      </article>
                    );
                  })}
                </div>
                <Pagination
                  currentPage={customerCurrentPage}
                  totalPages={customerTotalPages}
                  totalImages={sortedCustomerUsers.length}
                  setCurrentPage={setCustomerCurrentPage}
                  darkMode={isDarkMode}
                  totalLabel="Total Customers"
                />
              </>
            ) : (
              <div className="admin-customer-directory__empty">
                <span className="admin-customer-directory__empty-icon" aria-hidden="true">C</span>
                <h5>{customerUsers.length > 0 ? "No matching customers" : "No customers found"}</h5>
                <p>{customerUsers.length > 0 ? "Try a different search term or clear your search fields." : "Customer accounts will appear here when available."}</p>
              </div>
            )}
          </section>
        </div>
        <LoginSecurityDetailsModal
          user={loginSecurityUser}
          details={loginSecurityDetails}
          loading={loginSecurityLoading}
          unlocking={loginSecurityUnlocking}
          resetting={loginSecurityResetting}
          onClose={() => setLoginSecurityUser(null)}
          onUnblock={unlockLoginSecurityUser}
          onResetCycle={resetLoginSecurityCycle}
          darkMode={isDarkMode}
          accountType="Customer"
        />
        </>
      ) : isPromotionsTab ? (
        <AdminPromotionsPanel />
      ) : isUsersTab ? (
        <div style={{ display: "grid", gap: "20px" }}>
          <div
            data-testid="admin-users-panel"
            style={{
              padding: "20px",
              borderRadius: "12px",
              border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.25)" : "1px solid #ddd",
              background: isDarkMode ? "#0f172a" : "#fafafa",
              color: isDarkMode ? "#f5f5f5" : "#111827",
              boxShadow: isDarkMode ? "0 18px 40px rgba(2,6,23,0.48)" : "none"
            }}
          >
            <h3 style={{ color: isDarkMode ? "#f5f5f5" : undefined }}>User Management</h3>
            <p style={{ color: isDarkMode ? "#cbd5e1" : "#555", marginTop: "-4px" }}>Manage contributor and other admin users.</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "16px", alignItems: "center" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                {[
                  { key: "all", label: "All" },
                  { key: "active", label: "Active" },
                  { key: "admin", label: "Admin" },
                  { key: "blocked", label: "Blocked" },
                  { key: "contributor", label: "Contributor" },
                  { key: "customer", label: "Customer" },
                  { key: "pending", label: "Pending" }
                ].map((button) => (
                  <button
                    key={button.key}
                    type="button"
                    onClick={() => setUserFilter(button.key)}
                    style={{
                      background: userFilter === button.key ? (isDarkMode ? "#2563eb" : "#1565c0") : isDarkMode ? "#1e293b" : "#e0e0e0",
                      color: userFilter === button.key ? "white" : isDarkMode ? "#e2e8f0" : "#333",
                      border: userFilter === button.key ? (isDarkMode ? "2px solid #60a5fa" : "2px solid #0d47a1") : isDarkMode ? "1px solid rgba(148, 163, 184, 0.2)" : "1px solid transparent",
                      boxShadow: userFilter === button.key ? "0 2px 10px rgba(21, 101, 192, 0.2)" : "none",
                      padding: "8px 14px",
                      borderRadius: "8px",
                      cursor: "pointer"
                    }}
                  >
                    {button.label}
                  </button>
                ))}
              </div>
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search username, email, name, or ID"
                value={userSearchQuery}
                onChange={(event) => setUserSearchQuery(event.target.value)}
                style={{
                  flex: "1 1 220px",
                  minWidth: "180px",
                  maxWidth: "320px",
                  padding: "9px 12px",
                  borderRadius: "8px",
                  border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1",
                  background: isDarkMode ? "#111827" : "#fff",
                  color: isDarkMode ? "#f8fafc" : "#111827"
                }}
              />
              <div style={{ display: "flex", gap: "10px", marginLeft: "auto", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={exportUsersCsv}
                  disabled={filteredUsers.length === 0}
                  style={{
                    background: filteredUsers.length === 0 ? "#b0bec5" : "#1976d2",
                    color: "white",
                    border: "none",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    cursor: filteredUsers.length === 0 ? "not-allowed" : "pointer"
                  }}
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => startEditingUser({
                    id: null,
                    full_name: "",
                    username: "",
                    email: "",
                    role: "",
                    identity_number: "",
                    credits: 0,
                    status: "active"
                  })}
                  style={{
                    background: "#43a047",
                    color: "white",
                    border: "none",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    cursor: "pointer"
                  }}
                >
                  Add New
                </button>
              </div>
            </div>
            {userExportStatus && (
              <div style={{ marginTop: "12px", color: isDarkMode ? "#cbd5e1" : "#555", fontSize: "0.9rem" }}>{userExportStatus}</div>
            )}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "14px",
                marginTop: "16px"
              }}
            >
              {filteredUsers.length === 0 ? (
                <p>No users found.</p>
              ) : (
                filteredUsers.map((user) => {
                  const normalizedStatus = String(user.status || "").trim().toLowerCase();
                  const displayStatus = normalizedStatus || "unknown";

                  return (
                    <div
                      key={user.id}
                      style={{
                        padding: "14px",
                        borderRadius: "10px",
                        border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.25)" : "1px solid #ddd",
                        background: isDarkMode ? "#111827" : "white",
                        color: isDarkMode ? "#f5f5f5" : "#111827",
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        boxShadow: isDarkMode ? "inset 0 1px 0 rgba(148,163,184,0.08)" : "none",
                        position: "relative"
                      }}
                    >
                      {isUserSelectionMode && (
                        <label
                          style={{
                            position: "absolute",
                            top: "10px",
                            right: "10px",
                            zIndex: 1,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "30px",
                            height: "30px",
                            borderRadius: "6px",
                            background: isDarkMode ? "rgba(15, 23, 42, 0.9)" : "rgba(255, 255, 255, 0.92)",
                            boxShadow: "0 1px 4px rgba(0, 0, 0, 0.25)",
                            cursor: "pointer"
                          }}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${user.full_name || user.username || "user"}`}
                            checked={selectedUserIds.has(String(user.id))}
                            onChange={(event) => {
                              const userId = String(user.id);
                              setSelectedUserIds((previous) => {
                                const next = new Set(previous);
                                if (event.target.checked) next.add(userId);
                                else next.delete(userId);
                                return next;
                              });
                            }}
                          />
                        </label>
                      )}
                      <div style={{ fontWeight: 600 }}>{user.full_name || user.username || "Unnamed user"}</div>
                      <div style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>Username: {user.username || "-"}</div>
                      <div style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>Email: {user.email || "-"}</div>
                      <div style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>Role: {user.role || "-"}</div>
                      <div style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>Status: {displayStatus}</div>
                      {String(user.role || "").toLowerCase() === "contributor" && user.contributor_cooling_until && normalizedStatus !== "active" && (
                        <div style={{ color: "#b45309" }}>
                          Cooling period: {formatCoolingRemaining(user.contributor_cooling_until, currentTime)}
                        </div>
                      )}
                      {user.deletion_requested_at && (
                        <div style={{ color: "#b91c1c" }}>
                          Deletion cooling period: {formatCoolingRemaining(user.deletion_requested_at, currentTime)}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
                        <button
                          type="button"
                          onClick={() => activateUser(user.id)}
                          style={{
                            background: "#43a047",
                            color: "white",
                            border: "none",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            cursor: "pointer"
                          }}
                        >
                          Activate
                        </button>
                        <button
                          type="button"
                          onClick={() => blockUser(user.id)}
                          style={{
                            background: "#f57c00",
                            color: "white",
                            border: "none",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            cursor: "pointer"
                          }}
                        >
                          Block
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingUser(user)}
                          style={{
                            background: "#1976d2",
                            color: "white",
                            border: "none",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            cursor: "pointer"
                          }}
                        >
                          Modify
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteConfirmation(user)}
                          style={{
                            background: "#e53935",
                            color: "white",
                            border: "none",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            cursor: "pointer"
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {deleteConfirmationUser && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(0,0,0,0.55)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "24px",
                  zIndex: 1150
                }}
              >
                <div
                  style={{
                    width: "100%",
                    maxWidth: "420px",
                    background: isDarkMode ? "#111827" : "white",
                    color: isDarkMode ? "#f5f5f5" : "#111827",
                    borderRadius: "14px",
                    boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                    overflow: "hidden",
                    border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.25)" : "none"
                  }}
                >
                  <div style={{ padding: "18px 20px", borderBottom: isDarkMode ? "1px solid rgba(148,163,184,0.18)" : "1px solid #eee" }}>
                    <h3 style={{ margin: 0, color: isDarkMode ? "#f5f5f5" : undefined }}>Confirm delete</h3>
                  </div>
                  <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                    <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : undefined }}>
                      {deleteConfirmationUser.deletion_requested_at
                        ? <>Deletion has already been requested for <strong>{deleteConfirmationUser.full_name || deleteConfirmationUser.username || "this user"}</strong>. It will be permanently deleted after the 60-minute cooling period.</>
                        : <>Delete <strong>{deleteConfirmationUser.full_name || deleteConfirmationUser.username || "this user"}</strong>? The account will be permanently deleted after a 60-minute cooling period.</>}
                    </p>
                    <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={closeDeleteConfirmation}
                        style={{
                          background: "#757575",
                          color: "white",
                          border: "none",
                          padding: "10px 14px",
                          borderRadius: "8px",
                          cursor: "pointer"
                        }}
                      >
                        Cancel
                      </button>
                      {deleteConfirmationUser.deletion_requested_at ? (
                        <>
                          <button
                            type="button"
                            onClick={() => cancelUserDeletion(deleteConfirmationUser.id)}
                            style={{
                              background: "#f59e0b",
                              color: "white",
                              border: "none",
                              padding: "10px 14px",
                              borderRadius: "8px",
                              cursor: "pointer"
                            }}
                          >
                            Cancel deletion process
                          </button>
                          <button
                            type="button"
                            onClick={() => forceDeleteUser(deleteConfirmationUser.id)}
                            style={{
                              background: "#b91c1c",
                              color: "white",
                              border: "none",
                              padding: "10px 14px",
                              borderRadius: "8px",
                              cursor: "pointer"
                            }}
                          >
                            Delete now
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => deleteUser(deleteConfirmationUser.id)}
                            style={{
                              background: "#e53935",
                              color: "white",
                              border: "none",
                              padding: "10px 14px",
                              borderRadius: "8px",
                              cursor: "pointer"
                            }}
                          >
                            Start deletion period
                          </button>
                          <button
                            type="button"
                            onClick={() => forceDeleteUser(deleteConfirmationUser.id)}
                            style={{
                              background: "#b91c1c",
                              color: "white",
                              border: "none",
                              padding: "10px 14px",
                              borderRadius: "8px",
                              cursor: "pointer"
                            }}
                          >
                            Delete now
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isUserModalOpen && (
              <div
                onClick={(event) => {
                  if (event.target === event.currentTarget && !isUserSaving) {
                    cancelEditingUser();
                  }
                }}
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(0,0,0,0.55)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "24px",
                  overflowY: "auto",
                  zIndex: 1100
                }}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Edit User"
                  style={{
                    width: "100%",
                    maxWidth: "620px",
                    maxHeight: "90vh",
                    background: isDarkMode ? "#111827" : "white",
                    color: isDarkMode ? "#f5f5f5" : "#111827",
                    borderRadius: "14px",
                    boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                    overflowY: "auto",
                    border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.25)" : "none"
                  }}
                >
                  <div style={{ padding: "20px 24px", borderBottom: isDarkMode ? "1px solid rgba(148,163,184,0.18)" : "1px solid #eee", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <h3 style={{ margin: 0, color: isDarkMode ? "#f5f5f5" : undefined }}>Edit User</h3>
                      <p style={{ margin: "8px 0 0", color: isDarkMode ? "#cbd5e1" : "#666" }}>Update user details and save changes.</p>
                    </div>
                    <button
                      type="button"
                      onClick={cancelEditingUser}
                      style={{
                        background: "transparent",
                        color: isDarkMode ? "#f5f5f5" : "#333",
                        border: "none",
                        fontSize: "18px",
                        cursor: "pointer"
                      }}
                    >
                      ×
                    </button>
                  </div>
                  <div style={{ padding: "16px", display: "grid", gap: "10px", gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Full name</span>
                      <input
                        type="text"
                        value={userEditForm.full_name}
                        onChange={(e) => updateUserFormField("full_name", e.target.value)}
                        placeholder="Full name"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Username</span>
                      <input
                        type="text"
                        value={userEditForm.username}
                        onChange={(e) => updateUserFormField("username", e.target.value)}
                        placeholder="Username"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Email</span>
                      <input
                        type="email"
                        value={userEditForm.email}
                        onChange={(e) => updateUserFormField("email", e.target.value)}
                        placeholder="Email"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Role</span>
                      <select
                        value={userEditForm.role}
                        onChange={(e) => updateUserFormField("role", e.target.value)}
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc", background: "white" }}
                      >
                        <option value="">Role</option>
                        <option value="admin">Admin</option>
                        <option value="customer">Customer</option>
                        <option value="contributor">Contributor</option>
                        <option value="user">User</option>
                      </select>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>ID #</span>
                      <input
                        type="text"
                        value={userEditForm.identity_number}
                        onChange={(e) => updateUserFormField("identity_number", e.target.value)}
                        placeholder="ID #"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Credits</span>
                      <input
                        type="number"
                        value={userEditForm.credits}
                        onChange={(e) => updateUserFormField("credits", e.target.value)}
                        placeholder="Credits"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Status</span>
                      <select
                        value={userEditForm.status}
                        onChange={(e) => updateUserFormField("status", e.target.value)}
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc", background: "white" }}
                      >
                        <option value="">Status</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="pending">Pending</option>
                        <option value="blocked">Blocked</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", gridColumn: "1 / -1" }}>
                      <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Password</span>
                      <input
                        type="password"
                        value={userEditForm.password}
                        onChange={(e) => updateUserFormField("password", e.target.value)}
                        placeholder="Password"
                        style={{ padding: "8px", borderRadius: "8px", border: "1px solid #ccc" }}
                      />
                    </label>
                    {userEditForm.role === "contributor" && (
                      <div style={{ display: "grid", gap: "10px", gridColumn: "1 / -1", marginTop: "4px" }}>
                        <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "0.85rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Upload limit</span>
                          <div style={{ fontSize: "0.75rem", color: isDarkMode ? "#cbd5e1" : "#666", marginTop: "2px" }}>
                            Default: {getUploadLimitDisplay({ upload_limit_value: 20, upload_limit_unit: "MB" })}. System maximum: 2 GB.
                          </div>
                          <div style={{ display: "flex", gap: "8px" }}>
                            <select
                              value={Number(userEditForm.custom_permissions?.upload_limit_value ?? 20)}
                              onChange={(e) => updateUserFormField("custom_permissions", {
                                ...(userEditForm.custom_permissions || {}),
                                upload_limit_value: Number(e.target.value),
                                upload_limit_unit: userEditForm.custom_permissions?.upload_limit_unit || "MB"
                              })}
                              style={{ flex: 1, padding: "8px", borderRadius: "8px", border: "1px solid #ccc", background: "white" }}
                            >
                              {[1, 5, 10, 20, 100].map((size) => (
                                <option key={size} value={size}>{size}</option>
                              ))}
                            </select>
                            <select
                              value={String(userEditForm.custom_permissions?.upload_limit_unit || "MB").toUpperCase()}
                              onChange={(e) => updateUserFormField("custom_permissions", {
                                ...(userEditForm.custom_permissions || {}),
                                upload_limit_value: Number(userEditForm.custom_permissions?.upload_limit_value ?? 20),
                                upload_limit_unit: e.target.value
                              })}
                              style={{ width: "90px", padding: "8px", borderRadius: "8px", border: "1px solid #ccc", background: "white" }}
                            >
                              <option value="MB">MB</option>
                              <option value="GB">GB</option>
                            </select>
                          </div>
                        </label>
                      </div>
                    )}
                    <label style={{ display: "flex", alignItems: "center", gap: "10px", gridColumn: "1 / -1", marginTop: "4px" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(userEditForm.custom_permissions?.bulk_upload)}
                        onChange={(e) => updateUserFormField("custom_permissions", {
                          ...(userEditForm.custom_permissions || {}),
                          bulk_upload: e.target.checked
                        })}
                        style={{ width: "18px", height: "18px" }}
                      />
                      <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Bulk Upload permission</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: "10px", gridColumn: "1 / -1", marginTop: "4px" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(userEditForm.otp_enabled)}
                        onChange={(e) => updateUserFormField("otp_enabled", e.target.checked)}
                        style={{ width: "18px", height: "18px" }}
                      />
                      <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333" }}>Enable OTP login/password</span>
                    </label>
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", gridColumn: "1 / -1", marginTop: "4px" }}>
                      <button
                        type="button"
                        onClick={() => saveUserDetails(editingUserId)}
                        disabled={isUserSaving}
                        style={{
                          background: "#43a047",
                          color: "white",
                          border: "none",
                          padding: "10px 14px",
                          borderRadius: "8px",
                          cursor: isUserSaving ? "not-allowed" : "pointer",
                          opacity: isUserSaving ? 0.7 : 1
                        }}
                      >
                        {isUserSaving ? "⏳ Saving..." : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditingUser}
                        style={{
                          background: "#757575",
                          color: "white",
                          border: "none",
                          padding: "10px 14px",
                          borderRadius: "8px",
                          cursor: "pointer"
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {adminEmailModalOpen && createPortal(
              <div
                className={`admin-email-settings-overlay${isDarkMode ? " is-dark" : ""}`}
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) closeAdminEmailSettings();
                }}
              >
                <section
                  className="admin-email-settings-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="admin-email-setting-heading"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <header className="admin-email-settings-dialog__header">
                    <div className="admin-email-settings-dialog__identity">
                      <span className="admin-email-settings-dialog__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none">
                          <path d="M4.5 6.75h15A1.75 1.75 0 0 1 21.25 8.5v9A1.75 1.75 0 0 1 19.5 19.25h-15A1.75 1.75 0 0 1 2.75 17.5v-9A1.75 1.75 0 0 1 4.5 6.75Z" />
                          <path d="m3.5 8 7.4 5.3a1.9 1.9 0 0 0 2.2 0L20.5 8" />
                        </svg>
                      </span>
                      <div className="admin-email-settings-dialog__title-copy">
                        <span className="admin-email-settings-dialog__eyebrow">GLOBAL SETTINGS</span>
                        <h3 id="admin-email-setting-heading">Admin email address</h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close admin email settings"
                      onClick={closeAdminEmailSettings}
                      disabled={adminEmailSaving || adminEmailSendingOtp}
                      className="admin-email-settings-dialog__close"
                    >
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path d="m5 5 10 10M15 5 5 15" />
                      </svg>
                    </button>
                  </header>
                  <p className="admin-email-settings-dialog__description">
                    Set the main contact address for future admin use.
                  </p>
                  <div className="admin-email-settings-dialog__content">
                    {adminEmailLoading && (
                      <div className="admin-email-settings-dialog__loading" role="status">
                        <span className="admin-email-settings-dialog__spinner" aria-hidden="true" />
                        Loading saved email…
                      </div>
                    )}
                    {adminEmailLoaded && !adminEmailEditing && (
                      <div className={`admin-email-settings-dialog__email-card${adminEmail ? "" : " is-empty"}`}>
                        <span className="admin-email-settings-dialog__field-label">SAVED EMAIL ADDRESS</span>
                        <div className="admin-email-settings-dialog__email-row">
                          <span className="admin-email-settings-dialog__email-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none">
                              <path d="M4.5 6.75h15A1.75 1.75 0 0 1 21.25 8.5v9A1.75 1.75 0 0 1 19.5 19.25h-15A1.75 1.75 0 0 1 2.75 17.5v-9A1.75 1.75 0 0 1 4.5 6.75Z" />
                              <path d="m3.5 8 7.4 5.3a1.9 1.9 0 0 0 2.2 0L20.5 8" />
                            </svg>
                          </span>
                          <span className="admin-email-settings-dialog__email-value">
                            {adminEmail || "No admin email saved"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminEmailDraft(adminEmail);
                            setAdminEmailEditing(true);
                            setAdminEmailOtpSent(false);
                            setAdminEmailOtpCode("");
                            setAdminEmailVerificationToken("");
                            setAdminEmailError("");
                            setAdminEmailMessage("");
                          }}
                          className="admin-email-settings-dialog__button admin-email-settings-dialog__button--edit"
                        >
                          {adminEmail ? "Edit address" : "Add email address"}
                        </button>
                      </div>
                    )}
                    {adminEmailEditing && (
                      <form onSubmit={saveAdminEmail} className="admin-email-settings-dialog__form">
                        <label htmlFor="admin-email-address-input" className="admin-email-settings-dialog__field-label">
                          ADMIN EMAIL ADDRESS
                        </label>
                        <input
                          id="admin-email-address-input"
                          type="email"
                          aria-label="Admin email address"
                          value={adminEmailDraft}
                          onChange={(event) => {
                            setAdminEmailDraft(event.target.value);
                            setAdminEmailOtpSent(false);
                            setAdminEmailOtpCode("");
                            setAdminEmailVerificationToken("");
                            setAdminEmailError("");
                            setAdminEmailMessage("");
                          }}
                          disabled={adminEmailOtpSent && adminEmailResendCountdown > 0}
                          placeholder="Enter admin email address"
                          maxLength={254}
                          required
                          className="admin-email-settings-dialog__input"
                        />
                        {adminEmailOtpSent && (
                          <>
                            <p className="admin-email-settings-dialog__hint">
                              Enter the six-digit code sent to {adminEmailDraft.trim()} to verify and save this address.
                            </p>
                            {!adminEmailVerificationToken && (
                              <>
                                <label htmlFor="admin-email-otp-input" className="admin-email-settings-dialog__field-label">
                                  VERIFICATION CODE
                                </label>
                                <input
                                  id="admin-email-otp-input"
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  aria-label="Verification code"
                                  value={adminEmailOtpCode}
                                  onChange={(event) => {
                                    setAdminEmailOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                                    setAdminEmailError("");
                                  }}
                                  placeholder="Enter 6-digit code"
                                  maxLength={6}
                                  className="admin-email-settings-dialog__input"
                                />
                              </>
                            )}
                            {!adminEmailVerificationToken && (
                              <button
                                type="button"
                                disabled={adminEmailSendingOtp || adminEmailSaving || adminEmailResendCountdown > 0}
                                onClick={() => sendAdminEmailOtp()}
                                className="admin-email-settings-dialog__button admin-email-settings-dialog__button--secondary admin-email-settings-dialog__resend"
                              >
                                {adminEmailResendCountdown > 0
                                  ? `Resend code in ${adminEmailResendCountdown}s`
                                  : "Resend verification code"}
                              </button>
                            )}
                          </>
                        )}
                        <div className="admin-email-settings-dialog__actions">
                          <button
                            type="button"
                            disabled={adminEmailSaving || adminEmailSendingOtp}
                            onClick={() => {
                              setAdminEmailDraft(adminEmail);
                              setAdminEmailEditing(false);
                              setAdminEmailOtpSent(false);
                              setAdminEmailOtpCode("");
                              setAdminEmailVerificationToken("");
                              setAdminEmailError("");
                              setAdminEmailMessage("");
                            }}
                            className="admin-email-settings-dialog__button admin-email-settings-dialog__button--secondary"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={adminEmailSaving || adminEmailSendingOtp || (!adminEmailOtpSent && adminEmailResendCountdown > 0)}
                            className="admin-email-settings-dialog__button admin-email-settings-dialog__button--primary"
                          >
                            {adminEmailSaving
                              ? "Verifying…"
                              : adminEmailSendingOtp
                                ? "Sending code…"
                                : adminEmailOtpSent
                                  ? adminEmailVerificationToken ? "Save verified email" : "Verify & save"
                                  : adminEmailResendCountdown > 0
                                    ? `Wait ${adminEmailResendCountdown}s`
                                    : "Send verification code"}
                          </button>
                        </div>
                      </form>
                    )}
                    {adminEmailError && (
                      <div className="admin-email-settings-dialog__message is-error">
                        <span role="alert">{adminEmailError}</span>
                        {!adminEmailLoaded && !adminEmailLoading && (
                          <button type="button" onClick={fetchAdminEmailSettings}>Try again</button>
                        )}
                      </div>
                    )}
                    {adminEmailMessage && (
                      <div className="admin-email-settings-dialog__message is-success" role="status">
                        <span className="admin-email-settings-dialog__success-icon" aria-hidden="true">✓</span>
                        {adminEmailMessage}
                      </div>
                    )}
                  </div>
                  <footer className="admin-email-settings-dialog__footer">
                    <span className="admin-email-settings-dialog__status-dot" aria-hidden="true" />
                    <span>Admin-only setting · Not connected to features yet</span>
                  </footer>
                </section>
              </div>,
              document.body
            )}
          </div>
        </div>
      ) : isControlsTaxFormsTab ? (
        <>
          <div className="admin-tax-form-toolbar" style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end", width: "100%", margin: "0 0 12px" }}>
            <button type="button" onClick={exportTaxFormsCsv} style={{ padding: "8px 12px", border: 0, borderRadius: "6px", background: "#1976d2", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Export CSV</button>
            <button type="button" onClick={() => setTaxMailModal("settings")} style={{ padding: "8px 12px", border: 0, borderRadius: "6px", background: "#455a64", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Tax Mail Settings</button>
            <button type="button" onClick={() => setTaxMailModal("templates")} style={{ padding: "8px 12px", border: 0, borderRadius: "6px", background: "#6a1b9a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Tax Mail Templates</button>
          </div>
          <div className="admin-panel-controls-grid" style={{ display: "flex", flexWrap: "wrap", gap: "20px", justifyContent: "flex-start" }}>
            <CardWrapper
              cardOrder={cardOrder}
              isLayoutEditMode={isLayoutEditMode}
              isDarkMode={isDarkMode}
              moveCard={moveCard}
              cardId="tax-forms-card"
              style={{
                width: "100%",
                maxWidth: "none",
                flex: "1 1 100%",
                flexBasis: "100%",
                height: "auto",
                minHeight: "300px"
              }}
            >
              <h3>Tax Forms</h3>
              <p style={{ color: isDarkMode ? "#cbd5e1" : "#555" }}>Open contributor tax profiles and review submitted tax information.</p>
              <label className="admin-tax-form-search" style={{ display: "grid", gap: "4px", margin: "0 0 10px" }}>
                <span style={{ fontSize: "0.72rem", color: isDarkMode ? "#cbd5e1" : "#64748b", fontWeight: 700 }}>Search tax forms</span>
                <input className="admin-tax-form-search__input" type="search" value={taxFormSearch} onChange={(event) => setTaxFormSearch(event.target.value)} placeholder="Name, email, status..." aria-label="Search tax forms" style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", borderRadius: "6px", background: isDarkMode ? "#0f172a" : "#fff", color: "inherit" }} />
              </label>
              {filteredTaxFormUsers.length > 0 ? (
                <>
                  <div className="admin-tax-form-mobile-sort">
                    <label>
                      <span>Sort tax forms by</span>
                      <select
                        aria-label="Sort tax forms by"
                        value={taxFormSortConfig.key}
                        onChange={(event) => setTaxFormSortConfig({ key: event.target.value, direction: "ascending" })}
                      >
                        <option value="">Default order</option>
                        {taxFormSortableColumns.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    </label>
                    <button
                      type="button"
                      aria-label={taxFormSortConfig.direction === "ascending" ? "Sort descending" : "Sort ascending"}
                      onClick={toggleTaxFormSortDirection}
                      disabled={!taxFormSortConfig.key}
                    >
                      {taxFormSortConfig.direction === "ascending" ? "Ascending ↑" : "Descending ↓"}
                    </button>
                  </div>
                  <div className="admin-tax-form-table-wrap">
                    <table className="admin-tax-form-table" style={{ width: "100%", minWidth: "980px", borderCollapse: "collapse", tableLayout: "auto", fontSize: "0.76rem" }}>
                    <thead>
                      <tr>
                        {taxFormSortableColumns.map(({ key, label, width }) => (
                          <th
                            key={key}
                            scope="col"
                            aria-sort={taxFormSortConfig.key === key ? taxFormSortConfig.direction : "none"}
                            style={{ width, padding: "6px 3px", color: isDarkMode ? "#cbd5e1" : "#64748b", borderBottom: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", textAlign: "left", fontWeight: 700 }}
                          >
                            <button
                              type="button"
                              aria-label={taxFormSortButtonLabel(key, label)}
                              onClick={() => toggleTaxFormSort(key)}
                              style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: 0, border: 0, background: "transparent", color: "inherit", font: "inherit", fontWeight: 700, textAlign: "left", cursor: "pointer" }}
                            >
                              <span>{label}</span>
                              <span aria-hidden="true">{taxFormSortConfig.key === key ? (taxFormSortConfig.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                            </button>
                          </th>
                        ))}
                        <th scope="col" style={{ width: "300px", padding: "6px 3px", color: isDarkMode ? "#cbd5e1" : "#64748b", borderBottom: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0", textAlign: "left", fontWeight: 700 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedTaxFormUsers.map((user) => (
                        <tr key={user.id}>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#e2e8f0" : "#111827", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.full_name || user.username || "Unnamed contributor"}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#64748b", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email || "-"}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#475569", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", overflowWrap: "anywhere" }}>{user.tax_form_status || "Not submitted"}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#475569", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", whiteSpace: "nowrap" }}>{formatTaxFormSubmittedAt(user.tax_form_submitted_at)}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#475569", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", whiteSpace: "nowrap" }}>{formatTaxFormExpiresIn(user.tax_form_submitted_at, user.tax_form_status)}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#475569", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", whiteSpace: "nowrap" }}>{formatTaxFormEntityType(user)}</td>
                          <td style={{ padding: "7px 3px", color: isDarkMode ? "#cbd5e1" : "#475569", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", whiteSpace: "nowrap" }}>{formatTaxFormLocation(user.tax_form_data)}</td>
                          <td style={{ padding: "6px 3px", borderBottom: isDarkMode ? "1px solid #1f2937" : "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
                            {renderTaxFormActions(user)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    </table>
                  </div>
                  <div className="admin-tax-form-card-list">
                    {sortedTaxFormUsers.map((user) => (
                      <article className="admin-tax-form-card" key={`card-${user.id}`} style={{ color: isDarkMode ? "#e2e8f0" : "#0f172a" }}>
                        <div className="admin-tax-form-card__header">
                          <div>
                            <span className="admin-tax-form-card__label">Contributor</span>
                            <h4>{user.full_name || user.username || "Unnamed contributor"}</h4>
                          </div>
                          <div className="admin-tax-form-card__status">
                            <span className="admin-tax-form-card__label">Status</span>
                            <strong>{user.tax_form_status || "Not submitted"}</strong>
                          </div>
                        </div>
                        <dl className="admin-tax-form-card__fields">
                          <div><dt>Email</dt><dd>{user.email || "-"}</dd></div>
                          <div><dt>Submitted</dt><dd>{formatTaxFormSubmittedAt(user.tax_form_submitted_at)}</dd></div>
                          <div><dt>Expires in</dt><dd>{formatTaxFormExpiresIn(user.tax_form_submitted_at, user.tax_form_status)}</dd></div>
                          <div><dt>Entity type</dt><dd>{formatTaxFormEntityType(user)}</dd></div>
                          <div><dt>Location</dt><dd>{formatTaxFormLocation(user.tax_form_data)}</dd></div>
                        </dl>
                        {renderTaxFormActions(user)}
                      </article>
                    ))}
                  </div>
                </>
              ) : <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#475569", fontSize: "0.82rem", lineHeight: 1.35 }}>{taxFormSearch.trim() ? "No matching tax forms found." : "No contributor tax forms found."}</p>}
            </CardWrapper>
            {selectedTaxForm && (
              <div className="admin-tax-form-details-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedTaxForm(null); }} style={{ position: "fixed", inset: 0, zIndex: 10001, display: "grid", placeItems: "center", padding: "20px", background: "rgba(15, 23, 42, 0.45)" }}>
                <section className="admin-tax-form-details-dialog" role="dialog" aria-labelledby="tax-form-details-title" style={{ width: "min(720px, 100%)", maxHeight: "80vh", overflow: "auto", padding: "24px", borderRadius: "12px", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#111827", boxShadow: "0 20px 60px rgba(15, 23, 42, 0.25)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                    <h2 id="tax-form-details-title" style={{ margin: 0 }}>Tax form: {selectedTaxForm.username || selectedTaxForm.email}</h2>
                    <button type="button" onClick={() => setSelectedTaxForm(null)} style={{ padding: "6px 10px", border: 0, borderRadius: "6px", background: isDarkMode ? "#334155" : "#f1f5f9", color: isDarkMode ? "#f8fafc" : "#0f172a", cursor: "pointer" }}>Close</button>
                  </div>
                  <dl style={{ display: "grid", gridTemplateColumns: "minmax(140px, 0.35fr) minmax(0, 1fr)", gap: "8px 16px", margin: "20px 0 0" }}>
                    {Object.entries(selectedTaxForm.tax_form_data || {}).filter(([, value]) => value !== "" && value !== null && value !== undefined && value !== false).map(([key, value]) => <React.Fragment key={key}><dt style={{ fontWeight: 700 }}>{key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase())}</dt><dd style={{ margin: 0, overflowWrap: "anywhere" }}>{String(value)}</dd></React.Fragment>)}
                  </dl>
                </section>
              </div>
            )}
            {taxMailModal && (
              <div
                className="admin-panel-modal-overlay admin-tax-mail-modal-overlay"
                onClick={() => setTaxMailModal(null)}
                style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(16px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 10001 }}
              >
                <div
                  className="admin-tax-mail-modal"
                  onClick={(event) => event.stopPropagation()}
                  style={{ width: "100%", maxWidth: 1000, maxHeight: "90vh", overflow: "auto", background: isDarkMode ? "#0f172a" : "#fff", color: isDarkMode ? "#f8fafc" : "#0f172a", borderRadius: 16, boxShadow: "0 30px 90px rgba(2,6,23,0.35)" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", borderBottom: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0" }}>
                    <h3 style={{ margin: 0 }}>{taxMailModal === "settings" ? "Tax Form SMTP Settings" : "Tax Mail Templates"}</h3>
                    <button type="button" onClick={() => setTaxMailModal(null)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, background: isDarkMode ? "#334155" : "#f1f5f9", color: isDarkMode ? "#f8fafc" : "#0f172a", cursor: "pointer" }}>x</button>
                  </div>
                  {taxMailModal === "settings" && <TaxMailSMTPSettings isDarkMode={isDarkMode} getEffectiveAuthToken={getEffectiveAuthToken} />}
                  {taxMailModal === "templates" && <TaxMailTemplates isDarkMode={isDarkMode} getEffectiveAuthToken={getEffectiveAuthToken} />}
                </div>
              </div>
            )}
          </div>
        </>
      ) : isControlsDatabaseTab ? (
        <>
          <div className="admin-database-page-header">
            <div>
              <h2 style={{ margin: 0 }}>{adminPageHeading}</h2>
              <p className="admin-database-page-subtitle">Live health and storage information for your primary database.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextUrl = `${adminBasePath}?tab=controls`;
                if (typeof window !== "undefined") {
                  window.history.pushState({}, "", nextUrl);
                  setCurrentWindowPath(adminBasePath);
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }
              }}
              className="admin-database-back-button"
              style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 20px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}
            >
              Back to Controls
            </button>
          </div>
          <div className="admin-panel-controls-grid admin-database-page-grid">
            <CardWrapper className="admin-database-page-card" cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="database-connection-page">
              <div className="admin-database-content">
                <div className={`admin-database-status-panel ${databaseConnectionStatus === "Connected" ? "is-connected" : "is-disconnected"}`}>
                  <div className="admin-database-status-row">
                    <div className="admin-database-status-copy">
                      <span className="admin-database-status-label">Connection status</span>
                      <strong>{databaseConnectionStatus === "Connected" ? "Database is online" : "Database connection needs attention"}</strong>
                    </div>
                    <span className={`admin-database-status-pill ${databaseConnectionStatus === "Connected" ? "is-connected" : "is-disconnected"}`} style={{ padding: "4px 8px", borderRadius: "999px", background: databaseConnectionStatus === "Connected" ? "#dcfce7" : "#fee2e2", color: databaseConnectionStatus === "Connected" ? "#166534" : "#991b1b", fontSize: "0.72rem", fontWeight: 800 }}>{databaseConnectionStatus}</span>
                  </div>
                  <p>{databaseConnectionStatus === "Connected" ? "The primary database is online and ready for application requests." : "The primary database connection could not be confirmed."}</p>
                </div>
                <div className="admin-database-details">
                  {databaseConnectionStatus !== "Connected"
                    ? <div className="admin-database-error" role="alert">{databaseDataDirectoryError || "Database connection is unavailable."}</div>
                    : (
                      <>
                        <section className="admin-database-section">
                          <h3 className="admin-database-section-title">Database stored at</h3>
                          <div className="admin-database-facts">
                            <div className="admin-database-fact">
                              <span className="admin-database-fact-label">Database</span>
                              <strong className="admin-database-fact-value">{databaseName || "Unknown"}</strong>
                            </div>
                            <div className="admin-database-fact">
                              <span className="admin-database-fact-label">Database size</span>
                              <strong className="admin-database-fact-value">{typeof databaseSizeBytes === "number" ? formatFileSize(databaseSizeBytes) : "Unavailable"}</strong>
                            </div>
                            {databaseHost ? <div className="admin-database-fact"><span className="admin-database-fact-label">Host</span><strong className="admin-database-fact-value">{databaseHost}</strong></div> : null}
                            {typeof databasePort === "number" ? <div className="admin-database-fact"><span className="admin-database-fact-label">Port</span><strong className="admin-database-fact-value">{databasePort}</strong></div> : null}
                          </div>
                        </section>
                        <div className="admin-database-location-grid">
                          <section className="admin-database-section admin-database-location-card">
                            <h3 className="admin-database-section-title">Database data directory{databaseDataDirectorySource === "configured" ? " (configured fallback)" : ""}</h3>
                            {databaseDataDirectory
                              ? <>
                                <span className="admin-database-location-path">{databaseDataDirectory}</span>
                                <span className="admin-database-location-meta">Folder size: {databaseDataDirectoryExists && typeof databaseDataDirectorySizeBytes === "number" ? formatFileSize(databaseDataDirectorySizeBytes) : "Unavailable"} · Drive free space: {databaseDataDirectoryExists && typeof databaseDataDirectoryFreeBytes === "number" ? formatFileSize(databaseDataDirectoryFreeBytes) : "Unavailable"}</span>
                                {databaseDataDirectoryError ? <span className="admin-database-location-notice" role="status">{databaseDataDirectoryError}</span> : null}
                              </>
                              : <span className="admin-database-location-notice" role="status">{databaseDataDirectoryError || "Database server does not expose its data directory to this application."}</span>}
                          </section>
                          <section className="admin-database-section admin-database-location-card">
                            <h3 className="admin-database-section-title">Database backup folder</h3>
                            <span className="admin-database-location-path">{databaseBackupFolder || "Unavailable"}</span>
                            <span className="admin-database-location-meta">Folder size: {databaseBackupFolderExists ? (typeof databaseBackupFolderSizeBytes === "number" ? formatFileSize(databaseBackupFolderSizeBytes) : "Unavailable") : "0 KB (folder not created)"} · Drive free space: {typeof databaseBackupFolderFreeBytes === "number" ? formatFileSize(databaseBackupFolderFreeBytes) : "Unavailable"}</span>
                          </section>
                        </div>
                      </>
                    )}
                </div>
              </div>
            </CardWrapper>
          </div>
          <section className="admin-brand-logo-storage">
            <div className="admin-brand-logo-storage__heading">
              <div>
                <h3>Brand image storage</h3>
                <p>Choose where new logos, favicons, company-page hero images, watermarks, banners, and profile icons are stored. Existing files stay in their current folders.</p>
              </div>
              <span className="admin-brand-logo-storage__scope">All brand images</span>
            </div>
            <div className="admin-brand-logo-storage__form">
              <label htmlFor="branding-logo-directory">Folder path</label>
              <div className="admin-brand-logo-storage__path-row">
                <input
                  id="branding-logo-directory"
                  type="text"
                  value={brandingLogoDirectoryDraft}
                  onChange={(event) => {
                    setBrandingLogoDirectoryDraft(event.target.value);
                    setBrandingLogoStorageMessage("");
                  }}
                  placeholder={brandingLogoStorageLoading ? "Loading folder settings..." : "Select a folder using Browse folders"}
                  disabled={brandingLogoStorageLoading || brandingLogoStorageSaving}
                />
                <button
                  type="button"
                  className="admin-brand-logo-storage__browse"
                  onClick={() => openStorageFolderBrowser("branding-logo")}
                  disabled={brandingLogoStorageLoading || brandingLogoStorageSaving}
                >
                  Browse folders
                </button>
                <button
                  type="button"
                  className="admin-brand-logo-storage__save"
                  onClick={saveBrandingLogoDirectory}
                  disabled={brandingLogoStorageLoading || brandingLogoStorageSaving || !brandingLogoDirectoryDraft.trim() || brandingLogoDirectoryDraft.trim() === String(brandingLogoStorageInfo?.directoryPath || "")}
                >
                  {brandingLogoStorageSaving ? "Saving..." : "Save folder"}
                </button>
              </div>
              <p className="admin-brand-logo-storage__hint">
                {brandingLogoStorageInfo?.directoryPath
                  ? `New branding image uploads will be stored in ${brandingLogoStorageInfo.directoryPath}.`
                  : `No custom folder is set. New branding image uploads use ${brandingLogoStorageInfo?.defaultDirectoryPath || "the default branding folder"}.`}
              </p>
              {brandingLogoStorageMessage ? <p className="admin-brand-logo-storage__message" role="status">{brandingLogoStorageMessage}</p> : null}
            </div>
            <div className="admin-brand-logo-storage__migration">
              <div className="admin-brand-logo-storage__toolbar">
                <button
                  type="button"
                  className="admin-brand-logo-storage__toggle"
                  onClick={() => setBrandingLogoMigrationVisible((visible) => !visible)}
                  aria-expanded={brandingLogoMigrationVisible}
                  disabled={brandingLogoStorageLoading}
                >
                  {brandingLogoMigrationVisible ? "Hide branding files" : "Show saved branding files"}
                </button>
                {brandingLogoMigrationVisible ? (
                  <input
                    type="search"
                    className="admin-brand-logo-storage__search"
                    aria-label="Search branding files"
                    placeholder="Search any field..."
                    value={brandingFileSearch}
                    onChange={(event) => setBrandingFileSearch(event.target.value)}
                  />
                ) : null}
              </div>
              {brandingLogoMigrationVisible ? (
                <div className="admin-brand-logo-storage__table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {renderBrandingFileSortHeader("Brand file", "brandFile")}
                        {renderBrandingFileSortHeader("Filename", "filename")}
                        {renderBrandingFileSortHeader("Current folder", "folder")}
                        {renderBrandingFileSortHeader("Path", "path")}
                        {renderBrandingFileSortHeader("Date added", "dateAdded")}
                        {renderBrandingFileSortHeader("Status", "status")}
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedBrandingFileAssets.length === 0 ? (
                        <tr>
                          <td colSpan="7" className="admin-brand-logo-storage__empty">
                            {searchTerm ? "No branding files match your search." : "No branding files found."}
                          </td>
                        </tr>
                      ) : sortedBrandingFileAssets.map((asset) => {
                        const assetLabel = getBrandingAssetLabel(asset.assetType);
                        const assetKey = `${asset.assetType}:${asset.sourceDirectory}:${asset.filename}`;
                        return (
                          <tr key={assetKey}>
                            <td>
                              <div className="admin-brand-logo-storage__file-preview">
                                <img
                                  src={asset.imageUrl || `/api/files/branding/${encodeURIComponent(asset.filename)}`}
                                  alt={`${assetLabel} preview`}
                                  loading="lazy"
                                />
                                <span>{assetLabel}</span>
                              </div>
                            </td>
                            <td>{asset.filename}</td>
                            <td>{asset.sourceDirectory}</td>
                            <td>
                              {brandingFilePath(asset)}
                            </td>
                            <td>{formatBrandingFileDate(asset.addedAt)}</td>
                            <td>
                              <span className={`admin-brand-logo-storage__status${asset.active ? " is-active" : ""}`}>
                                {asset.active ? "Active" : "Inactive"}
                              </span>
                              {asset.needsMigration
                                ? <span className="admin-brand-logo-storage__status-note">Needs migration</span>
                                : asset.isPageContentImage
                                  ? <span className="admin-brand-logo-storage__status-note">Stored in page content</span>
                                  : null}
                            </td>
                            <td>
                              <div className="admin-brand-logo-storage__actions">
                                {asset.isPageContentImage ? (
                                  <>
                                    <button
                                      type="button"
                                      className="admin-brand-logo-storage__migrate"
                                      onClick={() => migratePrivacyPolicyCardIcon(asset)}
                                      disabled={!/^data:image\/(?:png|jpeg);base64,/.test(asset.imageUrl || "") || brandingLogoMigrationSaving || brandingLogoStorageSaving}
                                      title="Save this inline icon as a file in the selected branding folder."
                                    >
                                      {brandingLogoMigrationSaving ? "Working..." : "Migrate"}
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-brand-logo-storage__delete"
                                      onClick={() => deleteBrandingAssetFile(asset)}
                                      disabled={brandingLogoMigrationSaving || brandingLogoStorageSaving}
                                      title="Delete the Privacy Policy card icon and restore the default."
                                    >
                                      Delete
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="admin-brand-logo-storage__migrate"
                                      onClick={() => migrateBrandingAsset(asset)}
                                      disabled={!asset.needsMigration || brandingLogoMigrationSaving || brandingLogoStorageSaving || brandingLogoDirectoryDraft.trim() !== String(brandingLogoStorageInfo.directoryPath || "")}
                                    >
                                      {brandingLogoMigrationSaving ? "Working..." : "Migrate"}
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-brand-logo-storage__delete"
                                      onClick={() => deleteBrandingAssetFile(asset)}
                                      disabled={brandingLogoMigrationSaving || brandingLogoStorageSaving}
                                      title={asset.active
                                        ? `Delete the active ${assetLabel} and restore its default.`
                                        : "Delete this inactive file"}
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {!(brandingLogoStorageInfo?.files || []).length ? (
                        !privacyPolicyImages.cardIconImage ? (
                          <tr><td colSpan="7">No branding image files found in the saved branding folders.</td></tr>
                        ) : null
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </section>
          {storageBrowseTarget === "branding-logo" && renderStorageFolderBrowser()}
        </>
      ) : isControlsAssetsTab ? (
        <>
          <div className="assets-connection-page-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", marginBottom: "20px", flexWrap: "wrap" }}>
            <div className="assets-connection-page-heading" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h2 style={{ margin: 0 }}>{adminPageHeading}</h2>
              <div ref={addStorageMenuRef} style={{ position: "relative" }}>
                <button
                  type="button"
                  className="assets-connection-add-button"
                  aria-haspopup="menu"
                  aria-expanded={isAddStorageMenuOpen}
                  onClick={() => setIsAddStorageMenuOpen((open) => !open)}
                  style={{ background: "#0f766e", color: "white", border: "none", padding: "10px 20px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}
                >
                  Add
                </button>
                {isAddStorageMenuOpen && (
                  <div className="assets-connection-add-menu" role="menu" aria-label="Add storage location" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 20, display: "grid", minWidth: "190px", padding: "6px", borderRadius: "8px", background: isDarkMode ? "#1e293b" : "#fff", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", boxShadow: "0 8px 24px rgba(15,23,42,0.18)" }}>
                    <button
                      type="button"
                      className="assets-connection-add-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setIsAddStorageMenuOpen(false);
                        addStorageLocationCard("assets");
                      }}
                      disabled={assetLocationCardCount >= 99 || storageLocationsSaving}
                      style={{ padding: "9px 10px", border: 0, borderRadius: "5px", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}
                    >
                      Assets ({assetLocationCardCount}/99)
                    </button>
                    <button
                      type="button"
                      className="assets-connection-add-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setIsAddStorageMenuOpen(false);
                        addStorageLocationCard("thumbnails");
                      }}
                      disabled={thumbnailLocationCardCount >= 9 || storageLocationsSaving}
                      style={{ padding: "9px 10px", border: 0, borderRadius: "5px", background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}
                    >
                      Thumbnails ({thumbnailLocationCardCount}/9)
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="assets-connection-page-actions" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                className="assets-connection-back-button"
                onClick={() => {
                  const nextUrl = `${adminBasePath}?tab=controls`;
                  if (typeof window !== "undefined") {
                    window.history.pushState({}, "", nextUrl);
                    setCurrentWindowPath(adminBasePath);
                    window.dispatchEvent(new PopStateEvent("popstate"));
                  }
                }}
                style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 20px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}
              >
                Back to Controls
              </button>
            </div>
          </div>
          <div className="admin-panel-controls-grid storage-connections-grid assets-connection-page-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 360px))", gridAutoRows: "350px", gap: "20px", justifyContent: "flex-start", alignItems: "stretch" }}>
            <CardWrapper
              cardOrder={cardOrder}
              isLayoutEditMode={isLayoutEditMode}
              isDarkMode={isDarkMode}
              moveCard={moveCard}
              cardId="assets-connection-page"
              className="assets-connection-status-card"
              style={{ width: "100%", height: "350px", minHeight: "350px", overflowY: "visible", background: isDarkMode ? "linear-gradient(145deg, #111827, #172554)" : "linear-gradient(145deg, #ffffff, #eff6ff)", border: isDarkMode ? "1px solid #334155" : "1px solid #bfdbfe", boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.4)" : "0 18px 40px rgba(37, 99, 235, 0.1)" }}
            >
              <div style={{ display: "grid", gap: "18px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <div>
                    <span style={{ display: "block", color: isDarkMode ? "#93c5fd" : "#2563eb", fontSize: "0.72rem", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>Storage control</span>
                    <h3 style={{ margin: "6px 0 0", fontSize: "1.2rem" }}>Connection status</h3>
                  </div>
                  <span className="assets-connection-health-pill" style={{ padding: "6px 10px", borderRadius: "999px", background: storageConnections.assets && storageConnections.thumbnails ? (isDarkMode ? "#14532d" : "#dcfce7") : (isDarkMode ? "#7f1d1d" : "#fee2e2"), color: storageConnections.assets && storageConnections.thumbnails ? (isDarkMode ? "#bbf7d0" : "#166534") : (isDarkMode ? "#fecaca" : "#991b1b"), fontSize: "0.72rem", fontWeight: 800 }}>
                    {storageConnections.assets && storageConnections.thumbnails ? "Connected" : storageConnections.assets || storageConnections.thumbnails ? "Partially connected" : "Disconnected"}
                  </span>
                </div>
                <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#475569", fontSize: "0.9rem", lineHeight: 1.55 }}>
                  Manage whether original assets and thumbnail storage are available to the website.
                </p>
                <div style={{ display: "grid", gap: "10px" }}>
                  {[
                    { key: "assets", label: "Assets" },
                    { key: "thumbnails", label: "Thumbnails" },
                  ].map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={storageConnections[key]}
                      aria-label={`${storageConnections[key] ? "Disconnect" : "Connect"} ${label}`}
                      disabled={Boolean(storageConnectionSaving)}
                      onClick={() => toggleStorageConnection(key)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        width: "100%",
                        padding: "12px 14px",
                        borderRadius: "12px",
                        border: isDarkMode ? "1px solid #334155" : "1px solid #dbeafe",
                        background: isDarkMode ? "#0f172a" : "rgba(255,255,255,0.82)",
                        color: isDarkMode ? "#f8fafc" : "#0f172a",
                        fontWeight: 700,
                        cursor: storageConnectionSaving ? "wait" : "pointer",
                        opacity: storageConnectionSaving && storageConnectionSaving !== key ? 0.65 : 1,
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span aria-hidden="true" style={{ color: storageConnections[key] ? "#16a34a" : "#dc2626", fontSize: "0.8rem" }}>●</span>
                        {label}
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: "10px", color: storageConnections[key] ? (isDarkMode ? "#86efac" : "#15803d") : (isDarkMode ? "#fca5a5" : "#b91c1c"), fontSize: "0.78rem" }}>
                        {storageConnectionSaving === key ? "Saving..." : storageConnections[key] ? "Connected" : "Disconnected"}
                        <span aria-hidden="true" style={{ position: "relative", display: "inline-block", width: "34px", height: "20px", borderRadius: "999px", background: storageConnections[key] ? "#16a34a" : (isDarkMode ? "#64748b" : "#cbd5e1"), transition: "background 0.18s ease" }}>
                          <span style={{ position: "absolute", top: "2px", left: storageConnections[key] ? "16px" : "2px", width: "16px", height: "16px", borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(15,23,42,0.3)", transition: "left 0.18s ease" }} />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </CardWrapper>
            <CardWrapper
              cardOrder={cardOrder}
              isLayoutEditMode={isLayoutEditMode}
              isDarkMode={isDarkMode}
              moveCard={moveCard}
              cardId="assets-storage-location"
              className="storage-location-card"
              style={{ position: "relative", width: "100%", height: "350px", minHeight: "350px", overflowY: "visible", background: isDarkMode ? "linear-gradient(145deg, #111827, #102a2a)" : "linear-gradient(145deg, #ffffff, #f0fdfa)", border: isDarkMode ? "1px solid #334155" : "1px solid #ccfbf1", boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.4)" : "0 18px 40px rgba(13, 148, 136, 0.09)" }}
            >
              <span role="img" aria-label={isStorageCardConnected("assets", 1) ? "Assets connected" : "Assets disconnected"} title={isStorageCardConnected("assets", 1) ? "Connected" : "Disconnected"} style={{ position: "absolute", top: "18px", right: "18px", color: isStorageCardConnected("assets", 1) ? "#16a34a" : "#dc2626", fontSize: "1.1rem", lineHeight: 1 }}>●</span>
              <h3 style={{ margin: "0 28px 18px 0", fontSize: "1.2rem" }}>Assets (1)</h3>
              {uploadFolderPathError ? <span role="alert">{uploadFolderPathError}</span> : (
                <div style={{ display: "grid", gap: "12px", overflowWrap: "anywhere" }}>
                  <strong style={{ color: isDarkMode ? "#99f6e4" : "#0f766e", fontSize: "0.76rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>Original asset storage</strong>
                  <div style={{ padding: "12px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.82)", border: isDarkMode ? "1px solid #334155" : "1px solid #ccfbf1", lineHeight: 1.5 }}>
                    {assetStorageLocations[0]?.path || uploadFolderPath || "Loading..."}
                  </div>
                  {uploadFolderPath ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Folder size</span>
                        <strong style={{ display: "block", marginTop: "4px" }}>{formatFileSize(assetStorageLocations[0]?.folderSizeBytes ?? uploadFolderSizeBytes ?? 0)}</strong>
                      </div>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Drive free</span>
                        <strong style={{ display: "block", marginTop: "4px" }}>{formatDriveFreeSize(assetStorageLocations[0]?.driveFreeBytes ?? driveFreeBytes ?? 0)}</strong>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              {renderStorageCardConnectionToggle("assets", 1)}
              <div className={`storage-location-actions${assetStorageLocations[0]?.id === defaultAssetLocationId ? " storage-location-actions--active" : ""}`}>
                {renderStorageLocationDefaultButton("assets", 1)}
              </div>
            </CardWrapper>
            <CardWrapper
              cardOrder={cardOrder}
              isLayoutEditMode={isLayoutEditMode}
              isDarkMode={isDarkMode}
              moveCard={moveCard}
              cardId="thumbnails-storage-location"
              className="storage-location-card"
              style={{ position: "relative", width: "100%", height: "350px", minHeight: "350px", overflowY: "visible", background: isDarkMode ? "linear-gradient(145deg, #111827, #1d1835)" : "linear-gradient(145deg, #ffffff, #f5f3ff)", border: isDarkMode ? "1px solid #334155" : "1px solid #ddd6fe", boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.4)" : "0 18px 40px rgba(124, 58, 237, 0.09)" }}
            >
              <span role="img" aria-label={isStorageCardConnected("thumbnails", 1) ? "Thumbnails connected" : "Thumbnails disconnected"} title={isStorageCardConnected("thumbnails", 1) ? "Connected" : "Disconnected"} style={{ position: "absolute", top: "18px", right: "18px", color: isStorageCardConnected("thumbnails", 1) ? "#16a34a" : "#dc2626", fontSize: "1.1rem", lineHeight: 1 }}>●</span>
              <h3 style={{ margin: "0 28px 18px 0", fontSize: "1.2rem" }}>Thumbnails (1)</h3>
              {uploadFolderPathError ? <span role="alert">{uploadFolderPathError}</span> : (
                <div style={{ display: "grid", gap: "12px", overflowWrap: "anywhere" }}>
                  <strong style={{ color: isDarkMode ? "#c4b5fd" : "#7c3aed", fontSize: "0.76rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>Preview image storage</strong>
                  <div style={{ padding: "12px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.82)", border: isDarkMode ? "1px solid #334155" : "1px solid #ddd6fe", lineHeight: 1.5 }}>
                    {thumbnailStorageLocations[0]?.path || thumbnailFolderPath || "Loading..."}
                  </div>
                  {thumbnailFolderPath ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Folder size</span>
                        <strong aria-label="Thumbnails 1 folder size" style={{ display: "block", marginTop: "4px" }}>{formatFileSize(thumbnailStorageLocations[0]?.folderSizeBytes ?? thumbnailFolderSizeBytes ?? 0)}</strong>
                      </div>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Drive free</span>
                        <strong aria-label="Thumbnails 1 drive free" style={{ display: "block", marginTop: "4px" }}>{thumbnailStorageLocations[0]?.driveFreeBytes == null ? "" : formatDriveFreeSize(thumbnailStorageLocations[0].driveFreeBytes)}</strong>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              {renderStorageCardConnectionToggle("thumbnails", 1)}
              <div className={`storage-location-actions${thumbnailStorageLocations[0]?.id === defaultThumbnailLocationId ? " storage-location-actions--active" : ""}`}>
                {renderStorageLocationDefaultButton("thumbnails", 1)}
              </div>
            </CardWrapper>
            {Array.from({ length: assetLocationCardCount - 1 }, (_, index) => {
              const locationNumber = index + 2;
              return (
                <CardWrapper
                  key={`assets-storage-location-${locationNumber}`}
                  cardOrder={cardOrder}
                  isLayoutEditMode={isLayoutEditMode}
                  isDarkMode={isDarkMode}
                  moveCard={moveCard}
                  cardId={`assets-storage-location-${locationNumber}`}
                  className="storage-location-card"
                  style={{ position: "relative", order: cardOrder.length + locationNumber, width: "100%", height: "350px", minHeight: "350px", overflowY: "visible", background: isDarkMode ? "linear-gradient(145deg, #111827, #102a2a)" : "linear-gradient(145deg, #ffffff, #f0fdfa)", border: isDarkMode ? "1px solid #334155" : "1px solid #ccfbf1", boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.4)" : "0 18px 40px rgba(13, 148, 136, 0.09)" }}
                >
                  <span role="img" aria-label={isStorageCardConnected("assets", locationNumber) ? `Assets ${locationNumber} connected` : `Assets ${locationNumber} disconnected`} title={isStorageCardConnected("assets", locationNumber) ? "Connected" : "Disconnected"} style={{ position: "absolute", top: "18px", right: "18px", color: isStorageCardConnected("assets", locationNumber) ? "#16a34a" : "#dc2626", fontSize: "1.1rem", lineHeight: 1 }}>●</span>
                  <h3 style={{ margin: "0 28px 18px 0", fontSize: "1.2rem" }}>Assets ({locationNumber})</h3>
                  <div style={{ display: "grid", gap: "12px", overflowWrap: "anywhere" }}>
                    <strong style={{ color: isDarkMode ? "#99f6e4" : "#0f766e", fontSize: "0.76rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>Original asset storage</strong>
                    <div aria-label={`Assets ${locationNumber} folder path`} style={{ minHeight: "24px", padding: "12px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.82)", border: isDarkMode ? "1px solid #334155" : "1px solid #ccfbf1", lineHeight: 1.5 }}>{assetStorageLocations[locationNumber - 1]?.path || ""}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Folder size</span>
                        <strong aria-label={`Assets ${locationNumber} folder size`} style={{ display: "block", minHeight: "1em", marginTop: "4px" }}>{assetStorageLocations[locationNumber - 1]?.folderSizeBytes == null ? "" : formatFileSize(assetStorageLocations[locationNumber - 1].folderSizeBytes)}</strong>
                      </div>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Drive free</span>
                        <strong aria-label={`Assets ${locationNumber} drive free`} style={{ display: "block", minHeight: "1em", marginTop: "4px" }}>{assetStorageLocations[locationNumber - 1]?.driveFreeBytes == null ? "" : formatDriveFreeSize(assetStorageLocations[locationNumber - 1].driveFreeBytes)}</strong>
                      </div>
                    </div>
                  </div>
                  {renderStorageCardConnectionToggle("assets", locationNumber)}
                  <div className={`storage-location-actions${assetStorageLocations[locationNumber - 1]?.id === defaultAssetLocationId ? " storage-location-actions--active" : ""}`}>
                    {renderStorageLocationDefaultButton("assets", locationNumber)}
                    <button type="button" className="storage-location-action-button storage-location-delete-button" aria-label={`Delete Assets (${locationNumber})`} onClick={() => deleteStorageLocationCard("assets", locationNumber)} disabled={storageLocationsSaving} style={{ background: isDarkMode ? "rgba(127, 29, 29, 0.24)" : "#fff1f2", borderColor: isDarkMode ? "#7f1d1d" : "#fecdd3", color: isDarkMode ? "#fda4af" : "#be123c" }}>
                      Delete
                    </button>
                  </div>
                </CardWrapper>
              );
            })}
            {Array.from({ length: thumbnailLocationCardCount - 1 }, (_, index) => {
              const locationNumber = index + 2;
              return (
                <CardWrapper
                  key={`thumbnails-storage-location-${locationNumber}`}
                  cardOrder={cardOrder}
                  isLayoutEditMode={isLayoutEditMode}
                  isDarkMode={isDarkMode}
                  moveCard={moveCard}
                  cardId={`thumbnails-storage-location-${locationNumber}`}
                  className="storage-location-card"
                  style={{ position: "relative", order: cardOrder.length + 99 + locationNumber, width: "100%", height: "350px", minHeight: "350px", overflowY: "visible", background: isDarkMode ? "linear-gradient(145deg, #111827, #1d1835)" : "linear-gradient(145deg, #ffffff, #f5f3ff)", border: isDarkMode ? "1px solid #334155" : "1px solid #ddd6fe", boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.4)" : "0 18px 40px rgba(124, 58, 237, 0.09)" }}
                >
                  <span role="img" aria-label={isStorageCardConnected("thumbnails", locationNumber) ? `Thumbnails ${locationNumber} connected` : `Thumbnails ${locationNumber} disconnected`} title={isStorageCardConnected("thumbnails", locationNumber) ? "Connected" : "Disconnected"} style={{ position: "absolute", top: "18px", right: "18px", color: isStorageCardConnected("thumbnails", locationNumber) ? "#16a34a" : "#dc2626", fontSize: "1.1rem", lineHeight: 1 }}>●</span>
                  <h3 style={{ margin: "0 28px 18px 0", fontSize: "1.2rem" }}>Thumbnails ({locationNumber})</h3>
                  <div style={{ display: "grid", gap: "12px", overflowWrap: "anywhere" }}>
                    <strong style={{ color: isDarkMode ? "#c4b5fd" : "#7c3aed", fontSize: "0.76rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>Preview image storage</strong>
                    <div aria-label={`Thumbnails ${locationNumber} folder path`} style={{ minHeight: "24px", padding: "12px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.82)", border: isDarkMode ? "1px solid #334155" : "1px solid #ddd6fe", lineHeight: 1.5 }}>{thumbnailStorageLocations[locationNumber - 1]?.path || ""}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Folder size</span>
                        <strong aria-label={`Thumbnails ${locationNumber} folder size`} style={{ display: "block", minHeight: "1em", marginTop: "4px" }}>{thumbnailStorageLocations[locationNumber - 1]?.folderSizeBytes == null ? "" : formatFileSize(thumbnailStorageLocations[locationNumber - 1].folderSizeBytes)}</strong>
                      </div>
                      <div style={{ padding: "10px", borderRadius: "10px", background: isDarkMode ? "rgba(15,23,42,0.55)" : "rgba(255,255,255,0.7)" }}>
                        <span style={{ display: "block", color: isDarkMode ? "#94a3b8" : "#64748b", fontSize: "0.72rem" }}>Drive free</span>
                        <strong aria-label={`Thumbnails ${locationNumber} drive free`} style={{ display: "block", minHeight: "1em", marginTop: "4px" }}>{thumbnailStorageLocations[locationNumber - 1]?.driveFreeBytes == null ? "" : formatDriveFreeSize(thumbnailStorageLocations[locationNumber - 1].driveFreeBytes)}</strong>
                      </div>
                    </div>
                  </div>
                  {renderStorageCardConnectionToggle("thumbnails", locationNumber)}
                  <div className={`storage-location-actions${thumbnailStorageLocations[locationNumber - 1]?.id === defaultThumbnailLocationId ? " storage-location-actions--active" : ""}`}>
                    {renderStorageLocationDefaultButton("thumbnails", locationNumber)}
                    <button type="button" className="storage-location-action-button storage-location-delete-button" aria-label={`Delete Thumbnails (${locationNumber})`} onClick={() => deleteStorageLocationCard("thumbnails", locationNumber)} disabled={storageLocationsSaving} style={{ background: isDarkMode ? "rgba(127, 29, 29, 0.24)" : "#fff1f2", borderColor: isDarkMode ? "#7f1d1d" : "#fecdd3", color: isDarkMode ? "#fda4af" : "#be123c" }}>
                      Delete
                    </button>
                  </div>
                </CardWrapper>
              );
            })}
          </div>
          <section
            className="assets-storage-configuration"
            aria-labelledby="storage-locations-title"
            style={{
              display: "grid",
              gap: "18px",
              marginTop: "22px",
              padding: "24px",
              borderRadius: "18px",
              background: isDarkMode ? "linear-gradient(145deg, #111827, #1e293b)" : "linear-gradient(145deg, #ffffff, #f8fafc)",
              border: isDarkMode ? "1px solid #334155" : "1px solid #dbe4ee",
              boxShadow: isDarkMode ? "0 18px 40px rgba(2, 6, 23, 0.35)" : "0 18px 40px rgba(15, 23, 42, 0.08)",
            }}
          >
            <div>
              <span style={{ color: isDarkMode ? "#93c5fd" : "#2563eb", fontSize: "0.72rem", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>Storage configuration</span>
              <div className="assets-storage-configuration__heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "14px", flexWrap: "wrap" }}>
                <h3 id="storage-locations-title" style={{ margin: "6px 0", fontSize: "1.2rem" }}>Choose new storage locations</h3>
                <div className="assets-storage-configuration__selectors" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", fontWeight: 700 }}>
                    Assets card
                    <select
                      aria-label="Assets storage card"
                      value={assetLocationTarget}
                      onChange={(event) => {
                        const target = Number(event.target.value);
                        setAssetLocationTarget(target);
                        setAssetLocationDraft(assetStorageLocations[target - 1]?.path || "");
                        setStorageLocationMessage("");
                      }}
                      style={{ padding: "7px 9px", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", background: isDarkMode ? "#0f172a" : "#fff", color: "inherit" }}
                    >
                      {Array.from({ length: assetLocationCardCount }, (_, index) => <option key={index + 1} value={index + 1}>Assets ({index + 1})</option>)}
                    </select>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.82rem", fontWeight: 700 }}>
                    Thumbnails card
                    <select
                      aria-label="Thumbnails storage card"
                      value={thumbnailLocationTarget}
                      onChange={(event) => {
                        const target = Number(event.target.value);
                        setThumbnailLocationTarget(target);
                        setThumbnailLocationDraft(thumbnailStorageLocations[target - 1]?.path || "");
                        setStorageLocationMessage("");
                      }}
                      style={{ padding: "7px 9px", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", background: isDarkMode ? "#0f172a" : "#fff", color: "inherit" }}
                    >
                      {Array.from({ length: thumbnailLocationCardCount }, (_, index) => <option key={index + 1} value={index + 1}>Thumbnails ({index + 1})</option>)}
                    </select>
                  </label>
                </div>
              </div>
              <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: "0.9rem", lineHeight: 1.55 }}>
                Select separate folders for original assets and thumbnails. Existing files will stay where they are; they will not be moved.
              </p>
            </div>
            <div className="assets-storage-configuration__folders" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
              {[
                { target: "assets", label: "Assets folder", value: assetLocationDraft },
                { target: "thumbnails", label: "Thumbnails folder", value: thumbnailLocationDraft },
              ].map(({ target, label, value }) => (
                <div key={target} style={{ display: "grid", gap: "10px", padding: "14px", borderRadius: "12px", background: isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(248,250,252,0.9)", border: isDarkMode ? "1px solid #334155" : "1px solid #e2e8f0" }}>
                  <label htmlFor={`storage-location-${target}`} style={{ fontWeight: 700 }}>{label}</label>
                  <textarea id={`storage-location-${target}`} rows={2} readOnly value={value} placeholder={target === "assets" ? "Browse to choose an Assets folder" : "Browse to choose a Thumbnails folder"} style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #cbd5e1", background: isDarkMode ? "#0f172a" : "#fff", color: "inherit", overflowWrap: "anywhere", resize: "vertical" }} />
                  <button type="button" onClick={() => openStorageFolderBrowser(target)} style={{ justifySelf: "start", padding: "9px 14px", border: 0, borderRadius: "8px", background: target === "assets" ? "#0f766e" : "#6d28d9", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Browse {label}</button>
                </div>
              ))}
            </div>
            <div className="assets-storage-configuration__actions" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
              <p role="status" style={{ margin: 0, color: storageLocationMessage ? (storageLocationMessage.startsWith("Storage locations updated") ? (isDarkMode ? "#86efac" : "#15803d") : "#dc2626") : (isDarkMode ? "#94a3b8" : "#64748b"), fontSize: "0.85rem" }}>{storageLocationMessage || "Locations apply immediately after saving."}</p>
              <button type="button" onClick={saveStorageLocations} disabled={storageLocationsSaving || (!assetLocationDraft.trim() || assetLocationDraft.trim() === (assetStorageLocations[assetLocationTarget - 1]?.path || "")) && (!thumbnailLocationDraft.trim() || thumbnailLocationDraft.trim() === (thumbnailStorageLocations[thumbnailLocationTarget - 1]?.path || ""))} style={{ padding: "11px 20px", border: 0, borderRadius: "9px", background: "#2563eb", color: "#fff", fontWeight: 800, cursor: storageLocationsSaving ? "wait" : "pointer", opacity: storageLocationsSaving || ((!assetLocationDraft.trim() || assetLocationDraft.trim() === (assetStorageLocations[assetLocationTarget - 1]?.path || "")) && (!thumbnailLocationDraft.trim() || thumbnailLocationDraft.trim() === (thumbnailStorageLocations[thumbnailLocationTarget - 1]?.path || ""))) ? 0.6 : 1 }}>
                {storageLocationsSaving ? "Saving locations..." : "Save locations"}
              </button>
            </div>
          </section>
          {renderStorageFolderBrowser()}
        </>
      ) : isThumbnailGenerationSettingsTab ? (
        isThumbnailGenerationNewSettingsTab ? (
          <ThumbnailGenerationSettingsPage
            isDarkMode={isDarkMode}
            onBack={() => {
              const nextUrl = `${adminBasePath}?tab=controls`;
              window.history.pushState({}, "", nextUrl);
              setCurrentWindowPath(adminBasePath);
              window.dispatchEvent(new PopStateEvent("popstate"));
            }}
          />
        ) : (
          <ExistingUploadSettingsPage isDarkMode={isDarkMode} />
        )
      ) : isControlsTab ? (
        <>
          <div className="admin-controls-search">
            <input
              type="search"
              aria-label="Search controls and settings"
              value={controlsSearchTerm}
              onChange={(event) => setControlsSearchTerm(event.target.value)}
              placeholder="Search settings..."
            />
          </div>
          <div className="admin-controls-header">
            <div>
              <h2 style={{ margin: 0 }}>{adminPageHeading}</h2>
              {isLayoutEditMode && <p style={{ color: "#666", marginTop: "4px", fontSize: "0.9rem" }}>Use the left/right arrows to reorder cards</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                if (isLayoutEditMode) {
                  saveCardOrder(cardOrder);
                } else {
                  setIsLayoutEditMode(true);
                }
              }}
              disabled={layoutSaving}
              style={{
                background: isLayoutEditMode ? "#43a047" : "#1976d2",
                color: "white",
                border: "none",
                padding: "10px 20px",
                borderRadius: "8px",
                cursor: layoutSaving ? "not-allowed" : "pointer",
                fontWeight: 600,
                whiteSpace: "nowrap"
              }}
            >
              {layoutSaving ? "Saving..." : isLayoutEditMode ? "Save Layout" : "Edit Layout"}
            </button>
          </div>
          <div className="admin-panel-controls-grid admin-controls-page-grid" ref={controlsGridRef}>
            {controlsSearchTerm.trim() && !controlsSearchHasResults && (
              <p className="admin-controls-search-empty" role="status">No matching controls found.</p>
            )}
          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="contributor-details">
            <h3>Contributor Details</h3>
            <p style={{ color: isDarkMode ? "#cbd5e1" : "#555", margin: "8px 0 16px" }}>Manage contributor accounts and submitted tax information.</p>
            <div style={{ display: "grid", gap: "10px" }}>
              <button type="button" onClick={() => {
                const nextUrl = `${adminBasePath}?tab=viewcontributor`;
                window.history.pushState({}, "", nextUrl);
                setCurrentWindowPath(adminBasePath);
                window.dispatchEvent(new PopStateEvent("popstate"));
              }} style={{ background: "#1565c0", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer" }}>View Contributors</button>
              <button type="button" onClick={() => { window.location.href = `${adminBasePath}?tab=contributordetails`; }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer" }}>Contributor Details</button>
              <button type="button" onClick={() => { window.location.href = `${adminBasePath}?tab=controls_taxforms`; }} style={{ background: "#43a047", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer" }}>Tax Forms</button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="customer-details">
            <h3>Customer Details</h3>
            <p style={{ color: isDarkMode ? "#cbd5e1" : "#555", margin: "8px 0 16px" }}>Review and manage customer accounts.</p>
            <button type="button" onClick={() => { window.location.href = `${adminBasePath}?tab=customerdetails`; }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%" }}>Customer Details</button>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="links-and-sitemap">
            <h3>Links and sitemap</h3>
            <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
              <button type="button" onClick={() => { window.location.href = `${adminBasePath}?tab=links`; }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%" }}>Links</button>
              <button type="button" onClick={() => { window.location.href = `${adminBasePath}?tab=sitemap`; }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%" }}>Sitemap</button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="redirection">
            <h3>Redirection</h3>
            {redirectRulesLoading ? (
              <p role="status" className="redirection-card-summary-message">Loading redirect counts...</p>
            ) : redirectRulesError ? (
              <p role="alert" className="redirection-card-summary-message redirection-card-summary-message--error">
                Unable to load redirect counts.
              </p>
            ) : (
              <div className={`redirection-card-summary ${isDarkMode ? "redirection-card-summary--dark" : ""}`} role="group" aria-label="Redirection link counts">
                <div className="redirection-card-summary__item">
                  <strong>{redirectRules.length}</strong>
                  <span>Total links</span>
                </div>
                <div className="redirection-card-summary__item redirection-card-summary__item--active">
                  <strong>{activeRedirectRulesCount}</strong>
                  <span>Active</span>
                </div>
                <div className="redirection-card-summary__item redirection-card-summary__item--disabled">
                  <strong>{disabledRedirectRulesCount}</strong>
                  <span>Disabled</span>
                </div>
              </div>
            )}
            <button type="button" onClick={() => {
              const nextUrl = `${adminBasePath}?tab=controls/redirection_links`;
              window.history.pushState({}, "", nextUrl);
              setCurrentWindowPath(adminBasePath);
              window.dispatchEvent(new PopStateEvent("popstate"));
            }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%" }}>Link</button>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="database-connection">
            <h3>Database Connection</h3>
            <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <span style={{ color: isDarkMode ? "#cbd5e1" : "#475569", fontSize: "0.9rem" }}>Status</span>
                <span style={{ padding: "4px 8px", borderRadius: "999px", background: isDarkMode ? "#14532d" : "#dcfce7", color: isDarkMode ? "#dcfce7" : "#166534", fontSize: "0.72rem", fontWeight: 800 }}>Connected</span>
              </div>
              <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#555", fontSize: "0.9rem" }}>Primary application database is online and responding normally.</p>
              <button type="button" onClick={() => {
                if (typeof window !== "undefined") {
                  const nextUrl = `${adminBasePath}?tab=controls_database`;
                  window.history.pushState({}, "", nextUrl);
                  setCurrentWindowPath(adminBasePath);
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }
              }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "4px" }}>Database</button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="assets-connection">
            <h3>Assets Connection</h3>
            <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <span style={{ color: isDarkMode ? "#cbd5e1" : "#475569", fontSize: "0.9rem" }}>Status</span>
                <span style={{ padding: "4px 8px", borderRadius: "999px", background: isDarkMode ? "#14532d" : "#dcfce7", color: isDarkMode ? "#dcfce7" : "#166534", fontSize: "0.72rem", fontWeight: 800 }}>Connected</span>
              </div>
              <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#555", fontSize: "0.9rem" }}>Asset storage is available for uploads, previews, and media delivery.</p>
              <button type="button" onClick={() => {
                if (typeof window !== "undefined") {
                  const nextUrl = `${adminBasePath}?tab=controls_assets`;
                  window.history.pushState({}, "", nextUrl);
                  setCurrentWindowPath(adminBasePath);
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }
              }} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 14px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "4px" }}>Assets</button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="thumbnail-generation-quality-settings">
            <h3>Thumbnail Generation Quality Settings</h3>
            <p style={{ color: isDarkMode ? "#cbd5e1" : "#555", margin: "8px 0 12px" }}>
              Current settings · hover or focus a box for details
            </p>
            <div className="thumbnail-generation-settings" role="group" aria-label="Current thumbnail generation settings">
              <div className="thumbnail-generation-setting" tabIndex={0} aria-describedby="thumbnail-quality-details">
                <span className="thumbnail-generation-setting__label">WebP quality</span>
                <strong className="thumbnail-generation-setting__value"><AnimatedAssetCount value={thumbnailGenerationSettings.quality} /></strong>
                <span className="thumbnail-generation-setting__detail" id="thumbnail-quality-details" role="tooltip">
                  Target quality; automatically reduced as low as 1 to meet the file-size limit.
                </span>
              </div>
              <div className="thumbnail-generation-setting" tabIndex={0} aria-describedby="thumbnail-size-details">
                <span className="thumbnail-generation-setting__label">Maximum size</span>
                <strong className="thumbnail-generation-setting__value"><AnimatedAssetCount value={thumbnailGenerationSettings.maxFileSizeKb} /> KB</strong>
                <span className="thumbnail-generation-setting__detail" id="thumbnail-size-details" role="tooltip">
                  Hard limit for the generated thumbnail file.
                </span>
              </div>
              <div className="thumbnail-generation-setting" tabIndex={0} aria-describedby="thumbnail-dimensions-details">
                <span className="thumbnail-generation-setting__label">Dimensions</span>
                <strong className="thumbnail-generation-setting__value"><AnimatedAssetCount value={thumbnailGenerationSettings.dimensionPercent} />%</strong>
                <span className="thumbnail-generation-setting__detail" id="thumbnail-dimensions-details" role="tooltip">
                  Of the original width and height; reduced further if needed to fit the size limit.
                </span>
              </div>
            </div>
            <div style={{ display: "grid", gap: "8px", marginTop: "14px" }}>
              <button
                type="button"
                onClick={() => {
                  const nextUrl = `${adminBasePath}?tab=controls/thumbnailgeneration_newsettings`;
                  window.history.pushState({}, "", nextUrl);
                  setCurrentWindowPath(adminBasePath);
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }}
                style={{ background: "#1976d2", color: "white", border: "none", padding: "9px 12px", borderRadius: "8px", cursor: "pointer", width: "100%" }}
              >
                New Upload Setting
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextUrl = `${adminBasePath}?tab=controls/thumbnailgeneration_existingsettings`;
                  window.history.pushState({}, "", nextUrl);
                  setCurrentWindowPath(adminBasePath);
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }}
                style={{ background: "#475569", color: "white", border: "none", padding: "9px 12px", borderRadius: "8px", cursor: "pointer", width: "100%" }}
              >
                Existing Upload Setting
              </button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="manage-categories">
            <h3>Manage Categories</h3>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Add new Category</span>
              <input
                type="text"
                placeholder="New category name"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                style={{
                  padding: "10px",
                  borderRadius: "8px",
                  border: isDarkMode ? "1px solid #475569" : "1px solid #ccc",
                  background: isDarkMode ? "#0f172a" : "#fff",
                  color: isDarkMode ? "#f8fafc" : "#0f172a"
                }}
              />
            </label>
            <button
              type="button"
              onClick={addCategory}
              style={{
                background: "#2196f3",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%",
                marginBottom: "12px"
              }}
            >
              Add Category
            </button>
            {newCategoryError && <p style={{ color: "#d32f2f", marginTop: "-4px", marginBottom: "10px" }}>{newCategoryError}</p>}
            <button
              type="button"
              onClick={() => setShowCategoryGrid(true)}
              style={{
                background: "#1976d2",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              View Categories
            </button>
            <div style={{ marginTop: "12px" }} />
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="website-branding" className="website-branding-card">
            <h3 className="website-branding-title">Website Branding</h3>
            <form className="website-branding-form" onSubmit={uploadBranding}>
              <label className="website-branding-field">
                <span>Add new Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBrandingLogoFile(e.target.files?.[0] || null)}
                />
              </label>
              <label className="website-branding-field">
                <span>Add new Favicon</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBrandingFaviconFile(e.target.files?.[0] || null)}
                />
              </label>
              <button
                type="submit"
                className="website-branding-save"
                disabled={brandingUploading}
              >
                {brandingUploading ? "Saving..." : "Save Branding"}
              </button>
            </form>
            {brandingConfig?.logo || brandingConfig?.favicon ? (
              <div className="website-branding-preview">
                {brandingConfig.logo && (
                  <div className="website-branding-preview-item">
                    <span>Current logo</span>
                    <img src={`${API_BASE_URL}${brandingConfig.logo}`} alt="Current logo" className="website-branding-logo-preview" />
                  </div>
                )}
                {brandingConfig.favicon && (
                  <div className="website-branding-preview-item">
                    <span>Current favicon</span>
                    <img src={`${API_BASE_URL}${brandingConfig.favicon}`} alt="Current favicon" className="website-branding-favicon-preview" />
                  </div>
                )}
              </div>
            ) : null}
            {brandingMessage ? (
              <p className={`website-branding-message ${brandingMessage.includes("Failed") ? "is-error" : "is-success"}`}>
                {brandingMessage}
              </p>
            ) : null}
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="profile-icons" className="profile-icons-premium-card">
            <h3 className="profile-icons-premium-title" style={{ margin: 0 }}>Profile Icons</h3>
            <p className="profile-icons-premium-description" style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#555", fontSize: "0.9rem" }}>
              Upload PNG replacements for the customer crown, contributor ribbon, and admin tick. New icons use the shared brand image folder; restoring defaults switches back to the built-in icons.
            </p>
            <form className="profile-icons-premium-form" onSubmit={uploadProfileIcons} style={{ display: "grid", gap: "12px" }}>
              <label className="profile-icons-upload-field" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Customer icon (29 x 17 px)</span>
                <input className="profile-icons-file-input" type="file" accept="image/png" onChange={(e) => setProfileIconCustomerFile(e.target.files?.[0] || null)} style={{ padding: "10px", background: isDarkMode ? "#0f172a" : "white", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #ccc", color: isDarkMode ? "#f8fafc" : "#0f172a" }} />
              </label>
              <label className="profile-icons-upload-field" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Contributor icon (30 x 27 px)</span>
                <input className="profile-icons-file-input" type="file" accept="image/png" onChange={(e) => setProfileIconContributorFile(e.target.files?.[0] || null)} style={{ padding: "10px", background: isDarkMode ? "#0f172a" : "white", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #ccc", color: isDarkMode ? "#f8fafc" : "#0f172a" }} />
              </label>
              <label className="profile-icons-upload-field" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Admin icon (23 x 23 px)</span>
                <input className="profile-icons-file-input" type="file" accept="image/png" onChange={(e) => setProfileIconAdminFile(e.target.files?.[0] || null)} style={{ padding: "10px", background: isDarkMode ? "#0f172a" : "white", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #ccc", color: isDarkMode ? "#f8fafc" : "#0f172a" }} />
              </label>
              <button className="profile-icons-save-button" type="submit" disabled={brandingUploading} style={{ background: "#2196f3", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: brandingUploading ? "not-allowed" : "pointer", width: "100%" }}>
                {brandingUploading ? "Saving..." : "Save Profile Icons"}
              </button>
              <button className="profile-icons-restore-button" type="button" onClick={restoreDefaultProfileIcons} disabled={brandingUploading} style={{ background: "#64748b", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: brandingUploading ? "not-allowed" : "pointer", width: "100%" }}>
                Restore Default Icons
              </button>
            </form>
            <div className="profile-icons-active-preview">
              <div className="profile-icon-active-item">
                <span>Customer</span>
                {brandingConfig.profileIconCustomer ? (
                  <img src={`${API_BASE_URL}${brandingConfig.profileIconCustomer}?v=${brandingConfig.profileIconsVersion || "default"}`} alt="Current customer profile icon" style={{ width: "29px", height: "17px", objectFit: "contain" }} />
                ) : <span className="profile-icon-default-preview profile-icon-default-customer" aria-label="Default customer crown" />}
              </div>
              <div className="profile-icon-active-item">
                <span>Contributor</span>
                {brandingConfig.profileIconContributor ? (
                  <img src={`${API_BASE_URL}${brandingConfig.profileIconContributor}?v=${brandingConfig.profileIconsVersion || "default"}`} alt="Current contributor profile icon" style={{ width: "30px", height: "27px", objectFit: "contain" }} />
                ) : <span className="profile-icon-default-preview profile-icon-default-contributor" aria-label="Default contributor ribbon" />}
              </div>
              <div className="profile-icon-active-item">
                <span>Admin</span>
                {brandingConfig.profileIconAdmin ? (
                  <img src={`${API_BASE_URL}${brandingConfig.profileIconAdmin}?v=${brandingConfig.profileIconsVersion || "default"}`} alt="Current admin profile icon" style={{ width: "23px", height: "23px", objectFit: "contain" }} />
                ) : <span className="profile-icon-default-preview profile-icon-default-admin" aria-label="Default admin tick">✓</span>}
              </div>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="backup-restore">
            <h3 style={{ margin: 0 }}>Backup/Restore</h3>
            <div style={{ display: "grid", gap: "12px", marginTop: "6px" }}>
              <button
                type="button"
                onClick={() => {
                  const adminBasePath = "/asdfghjkl_a_qwertyuiop_d_zxcvbnm_m_qwertyuiop_i_asdfghjkl_n_zxcvbnm";
                  window.location.href = `${window.location.origin}${adminBasePath}?tab=backup`;
                }}
                style={{
                  background: "#16a34a",
                  color: "white",
                  border: "none",
                  padding: "10px 18px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  width: "100%"
                }}
              >
                Backup
              </button>
              <button
                type="button"
                onClick={() => {
                  const adminBasePath = "/asdfghjkl_a_qwertyuiop_d_zxcvbnm_m_qwertyuiop_i_asdfghjkl_n_zxcvbnm";
                  window.location.href = `${window.location.origin}${adminBasePath}?tab=restore`;
                }}
                style={{
                  background: "#f59e0b",
                  color: "white",
                  border: "none",
                  padding: "10px 18px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  width: "100%"
                }}
              >
                Restore
              </button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="active-collections">
            <h3>Active Collections</h3>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.95rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Add new Collection</span>
              <input
                type="text"
                placeholder="New collection name"
                value={newCollection}
                onChange={(e) => setNewCollection(e.target.value)}
                style={{
                  padding: "10px",
                  borderRadius: "8px",
                  border: isDarkMode ? "1px solid #475569" : "1px solid #ccc",
                  background: isDarkMode ? "#0f172a" : "#fff",
                  color: isDarkMode ? "#f8fafc" : "#0f172a"
                }}
              />
            </label>
            <button
              type="button"
              onClick={addCollection}
              style={{
                background: "#2196f3",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%",
                marginBottom: "12px"
              }}
            >
              Add Collection
            </button>

            <button
              type="button"
              onClick={() => setShowCollectionGrid(true)}
              style={{
                background: "#1976d2",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              View Collections
            </button>

            {deleteWarning && (
              <div
                style={{
                  padding: "14px",
                  borderRadius: "10px",
                  border: "1px solid #f4b183",
                  background: "#fff8e1",
                  color: "#8a4b00"
                }}
              >
                <strong>Unable to delete this collection.</strong>
                <div style={{ marginTop: "6px" }}>
                  It currently contains {deleteWarning.assetCount || 0} asset{(deleteWarning.assetCount || 0) === 1 ? "" : "s"}.
                </div>
                {deleteWarning.assets?.length > 0 && (
                  <div style={{ marginTop: "8px" }}>
                    <div>Assets:</div>
                    <ul style={{ margin: "6px 0 0 18px" }}>
                      {deleteWarning.assets.map((asset) => (
                        <li key={asset.id}>{asset.title || asset.filename || "Unnamed asset"}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="company">
            <h3>Company</h3>
            <div style={{ display: "grid", gap: "10px" }}>
              {[
                { label: "About Us", href: "/about" },
                { label: "Pricing", href: "/pricing" },
                { label: "Careers", href: "/careers" },
                { label: "Contact", href: "/contact" }
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: "#1976d2",
                    color: "white",
                    border: "none",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    textAlign: "center",
                    textDecoration: "none",
                    fontSize: "0.95rem"
                  }}
                >
                  {link.label}
                </a>
              ))}
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="payment-gateway">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
              <h3 style={{ margin: 0 }}>Payment Gateway</h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedPaymentGateway("Google Pay");
                  setPaymentGatewayIdentifier(paymentGatewaySettings["google pay"]?.identifier || "");
                  setPaymentGatewayMessage("");
                }}
                style={{
                  background: "#43a047",
                  color: "white",
                  border: "none",
                  padding: "7px 10px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  whiteSpace: "nowrap"
                }}
              >
                Add New
              </button>
            </div>
            <p className="admin-panel-payment-gateway-copy">Select the payment methods you want to offer to customers.</p>
            <div className="admin-panel-payment-gateway-list">
              {paymentGatewayOptions.map((gateway) => {
                const isEnabled = enabledPaymentGateways.includes(gateway);
                return (
                  <label
                    key={gateway}
                    className="admin-panel-payment-gateway-option"
                    style={{
                      background: isEnabled ? "#2f5f8f" : "inherit"
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPaymentGateway(gateway);
                        setPaymentGatewayIdentifier(paymentGatewaySettings[gateway.toLowerCase()]?.identifier || "");
                        setPaymentGatewayMessage("");
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "inherit",
                        padding: 0,
                        fontWeight: 600,
                        cursor: "pointer",
                        textAlign: "left"
                      }}
                    >
                      {gateway}
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={async () => {
                        const next = enabledPaymentGateways.includes(gateway)
                          ? enabledPaymentGateways.filter((item) => item !== gateway)
                          : [...enabledPaymentGateways, gateway];

                        try {
                          const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
                          await axios.post(
                            `${API_BASE_URL}/admin/payment-settings`,
                            { enabledGateways: next },
                            { headers: token ? { Authorization: `Bearer ${token}` } : {} }
                          );
                          setEnabledPaymentGateways(next);
                          window.dispatchEvent(new Event("payment-gateways-updated"));
                        } catch (err) {
                          console.error("Failed to save payment gateway selection", err);
                        }
                        }}
                      />
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          deletePaymentGateway(gateway);
                        }}
                        aria-label={`Delete ${gateway}`}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "#dc2626",
                          padding: "2px",
                          cursor: "pointer",
                          fontSize: "0.78rem",
                          fontWeight: 700
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </label>
                );
              })}
            </div>
          </CardWrapper>

          {selectedPaymentGateway && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(15, 23, 42, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 1000,
                padding: "20px"
              }}
              onClick={() => setSelectedPaymentGateway(null)}
            >
              <div
                style={{
                  background: isDarkMode ? "#1f1f1f" : "#ffffff",
                  color: isDarkMode ? "#f5f5f5" : "#0f172a",
                  borderRadius: "12px",
                  boxShadow: "0 14px 40px rgba(0, 0, 0, 0.2)",
                  width: "min(420px, 100%)",
                  padding: "20px"
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                  <h3 style={{ margin: 0 }}>{selectedPaymentGateway === "Google Pay" ? "Google Pay / UPI" : selectedPaymentGateway}</h3>
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentGateway(null)}
                    style={{
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      fontSize: "1rem",
                      color: "inherit"
                    }}
                  >
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0 }}>
                  Status: {enabledPaymentGateways.includes(selectedPaymentGateway) ? "Enabled" : "Disabled"}
                </p>
                {selectedPaymentGateway === "Google Pay" ? (
                  <div style={{ marginTop: "12px", display: "grid", gap: "10px" }}>
                    <label style={{ display: "grid", gap: "6px", fontWeight: 600 }}>
                      UPI ID / VPA
                      <input
                        type="text"
                        placeholder="Enter Google Pay ID"
                        value={paymentGatewayIdentifier}
                        onChange={(event) => setPaymentGatewayIdentifier(event.target.value)}
                        style={{ padding: "10px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                      />
                    </label>
                    <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#475569", fontSize: "0.9rem" }}>
                      This UPI ID will be used to generate the payment QR shown to customers.
                    </p>
                    <button
                      type="button"
                      onClick={() => savePaymentGatewaySettings(selectedPaymentGateway, paymentGatewayIdentifier)}
                      disabled={paymentGatewaySaving}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: "none",
                        background: "#1976d2",
                        color: "white",
                        cursor: paymentGatewaySaving ? "not-allowed" : "pointer"
                      }}
                    >
                      {paymentGatewaySaving ? "Saving..." : "Save Changes"}
                    </button>
                    {paymentGatewayMessage ? <p style={{ margin: 0, color: isDarkMode ? "#cbd5e1" : "#475569" }}>{paymentGatewayMessage}</p> : null}
                  </div>
                ) : null}
                {selectedPaymentGateway !== "Google Pay" ? (
                  <p style={{ margin: "12px 0 0", color: isDarkMode ? "#cbd5e1" : "#475569" }}>
                    Use the checkbox to enable or disable this payment method.
                  </p>
                ) : null}
              </div>
            </div>
          )}

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="legal-resources">
            <h3>Legal & Resources</h3>
            <div style={{ display: "grid", gap: "10px" }}>
              {[
                { label: "Privacy Policy", href: "/privacy-policy" },
                { label: "Terms & Conditions", href: "/terms-and-conditions" },
                { label: "Cookie Policy", href: "/cookie-policy" },
                { label: "Help Center", href: "/help-center" },
                { label: "Developers", href: "/developers" },
                { label: "Partners", href: "/partners" },
                { label: "Blog", href: "/asdfghjkl_a_qwertyuiop_d_zxcvbnm_m_qwertyuiop_i_asdfghjkl_n_zxcvbnm?tab=controls_blog" }
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target={link.label === "Blog" ? undefined : "_blank"}
                  rel={link.label === "Blog" ? undefined : "noopener noreferrer"}
                  style={{
                    background: "#1976d2",
                    color: "white",
                    border: "none",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    textAlign: "center",
                    textDecoration: "none",
                    fontSize: "0.95rem"
                  }}
                >
                  {link.label}
                </a>
              ))}
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="social-media">
            <h3 style={{ margin: "4px 0 6px" }}>Social Media</h3>
            <p style={{ color: "inherit", margin: "0 0 8px", fontSize: "0.9rem" }}>Set the footer social links using a platform dropdown and URL field.</p>
            <div style={{ display: "grid", gap: "8px" }}>
              {socialLinks.map((item, index) => {
                const selectedPlatforms = socialLinks.map((entry) => entry.platform);
                return (
                  <div key={`${item.platform}-${index}`} className="admin-panel-social-row">
                    <select
                      aria-label={`Social media platform ${index + 1}`}
                      value={item.platform}
                      onChange={(e) => updateSocialLink(index, { platform: e.target.value })}
                      style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #ccc", background: "inherit" }}
                    >
                      {SOCIAL_LINK_OPTIONS.map((option) => (
                        <option
                          key={option.value || "empty"}
                          value={option.value}
                          disabled={selectedPlatforms.includes(option.value) && option.value !== item.platform}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!item.platform}
                      aria-label={`${item.url ? "Edit" : "Add"} link for ${SOCIAL_LINK_OPTIONS.find((option) => option.value === item.platform)?.label || "social media"}`}
                      onClick={() => setSocialLinkModal({ index, url: item.url })}
                      style={{
                        minWidth: 0,
                        padding: "8px 10px",
                        borderRadius: "8px",
                        border: "1px solid #ccc",
                        background: "inherit",
                        color: "inherit",
                        cursor: item.platform ? "pointer" : "not-allowed",
                        opacity: item.platform ? 1 : 0.55,
                      }}
                    >
                      {item.url ? "Edit link" : "Add link"}
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={saveSocialLinks}
              style={{
                marginTop: "10px",
                background: "#1976d2",
                color: "white",
                border: "none",
                padding: "8px 14px",
                borderRadius: "8px",
                cursor: "pointer"
              }}
            >
              Save Social Links
            </button>
            {socialLinksMessage ? <div style={{ marginTop: "8px", color: "#8be28b", fontSize: "0.9rem" }}>{socialLinksMessage}</div> : null}
            {socialLinkModal && createPortal(
              <div
                onClick={() => setSocialLinkModal(null)}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 10000,
                  display: "grid",
                  placeItems: "center",
                  padding: "16px",
                  background: "rgba(15, 23, 42, 0.55)",
                }}
              >
                <form
                  role="dialog"
                  aria-modal="true"
                  aria-label="Set social media link"
                  onClick={(event) => event.stopPropagation()}
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveSocialLink(socialLinkModal.index, socialLinkModal.url.trim());
                    setSocialLinkModal(null);
                  }}
                  style={{
                    display: "grid",
                    gap: "14px",
                    width: "100%",
                    maxWidth: "420px",
                    padding: "22px",
                    borderRadius: "14px",
                    background: isDarkMode ? "#0f172a" : "#fff",
                    color: isDarkMode ? "#f8fafc" : "#0f172a",
                    boxShadow: "0 24px 70px rgba(0,0,0,0.28)",
                  }}
                >
                  <h3 style={{ margin: 0 }}>Set social media link</h3>
                  <label style={{ display: "grid", gap: "6px" }}>
                    Link URL
                    <input
                      autoFocus
                      required
                      type="url"
                      placeholder="https://"
                      value={socialLinkModal.url}
                      onChange={(event) => setSocialLinkModal((current) => ({ ...current, url: event.target.value }))}
                      style={{ boxSizing: "border-box", width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #94a3b8" }}
                    />
                  </label>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                    <button type="button" onClick={() => setSocialLinkModal(null)} style={{ padding: "8px 12px", borderRadius: "8px", cursor: "pointer" }}>
                      Cancel
                    </button>
                    <button type="submit" style={{ padding: "8px 12px", border: 0, borderRadius: "8px", background: "#1976d2", color: "#fff", cursor: "pointer" }}>
                      Set link
                    </button>
                  </div>
                </form>
              </div>,
              document.body
            )}
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="email-management">
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
              <span style={{ fontSize: "1.35rem" }}>📧</span>
              <div>
                <h3 style={{ margin: 0 }}>Email Management</h3>
                <div style={{ color: "#55606f", fontSize: "0.92rem", lineHeight: 1.4 }}>Quick access to email settings, templates, alerts, queue, and analytics.</div>
              </div>
            </div>
            <div className="admin-panel-email-grid">
              <div className="admin-panel-email-row">
                <EmailActionButton icon="⚙️" label="Email Configuration" color="#ED2224" onClick={() => setEmailModal('settings')} />
                <EmailActionButton icon="📄" label="Email Templates" color="#1976d2" onClick={() => setEmailModal('templates')} />
                <EmailActionButton icon="🔔" label="Notification Rules" color="#43a047" onClick={() => setEmailModal('rules')} />
              </div>

              <div className="admin-panel-email-row">
                <button
                  type="button"
                  className="admin-panel-email-button admin-panel-email-button--special"
                  onClick={() => setEmailModal('newsletter')}
                  title="Newsletter Manager"
                  aria-label="Newsletter Manager"
                  style={{
                    width: "100%",
                    padding: "13px 14px",
                    borderRadius: "14px",
                    background: "linear-gradient(135deg, #ff8a00 0%, #f57c00 45%, #ffb347 100%)",
                    color: "white",
                    border: "1px solid rgba(255,255,255,0.2)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    fontWeight: 700,
                    letterSpacing: "0.01em",
                    boxShadow: "0 12px 24px rgba(245, 124, 0, 0.28)",
                    transition: "transform 0.16s ease, box-shadow 0.16s ease",
                    fontSize: "0.8rem",
                    lineHeight: 1.2,
                    whiteSpace: "normal",
                    textAlign: "center",
                    minHeight: "42px"
                  }}
                >
                  <span style={{ fontSize: "1.1rem", lineHeight: 1 }}>📰</span>
                  Newsletter Manager
                </button>
                <button
                  type="button"
                  className="admin-panel-email-button admin-panel-email-button--special"
                  onClick={() => setEmailModal('queue')}
                  title="Email Queue"
                  aria-label="Email Queue"
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "14px",
                    background: "linear-gradient(135deg, #616161 0%, #424242 45%, #757575 100%)",
                    color: "white",
                    border: "1px solid rgba(255,255,255,0.16)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    fontWeight: 700,
                    letterSpacing: "0.01em",
                    boxShadow: "0 12px 24px rgba(66, 66, 66, 0.24)",
                    transition: "transform 0.16s ease, box-shadow 0.16s ease",
                    fontSize: "0.8rem",
                    lineHeight: 1.2,
                    whiteSpace: "normal",
                    textAlign: "center",
                    minHeight: "42px"
                  }}
                >
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "28px",
                    height: "28px",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.16)",
                    fontSize: "0.95rem"
                  }}>
                    📬
                  </span>
                  <span>Email Queue</span>
                </button>
                <EmailActionButton icon="🧾" label="Email Logs" color="#9c27b0" onClick={() => setEmailModal('logs')} />
              </div>

              <div className="admin-panel-email-row">
                <EmailActionButton icon="⏰" label="Scheduled Emails" color="#00695c" onClick={() => setEmailModal('scheduled')} />
                <EmailActionButton icon="📩" label="Test Email" color="#0288d1" onClick={() => setEmailModal('settings')} />
                <EmailActionButton icon="📊" label="Email Analytics" color="#d84315" onClick={() => setEmailModal('analytics')} />
              </div>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="daily-reports">
            <h3 style={{ margin: 0, marginBottom: 10 }}>Daily reports</h3>
            <p style={{ margin: "0 0 16px", color: "inherit", fontSize: "0.95rem" }}>
              Schedule and preview the automated daily website summary email for admins and selected recipients.
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  const dailyReportSettingsUrl = `${adminBasePath}/email/daily-report-settings?tab=controls`;
                  setDailyReportSettingsPageOpen(true);
                  if (typeof window !== "undefined") {
                    window.history.pushState({}, "", dailyReportSettingsUrl);
                    setCurrentWindowPath(dailyReportSettingsUrl.replace(/\?.*$/, ""));
                    window.dispatchEvent(new PopStateEvent("popstate"));
                  }
                }}
                style={{
                  background: "#2563eb",
                  color: "white",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  cursor: "pointer",
                  width: "100%",
                  fontWeight: 700
                }}
              >
                Daily Report Settings
              </button>
              <button
                type="button"
                onClick={openDailyReportPreview}
                style={{
                  background: "#0f766e",
                  color: "white",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  cursor: "pointer",
                  width: "100%",
                  fontWeight: 700
                }}
              >
                Preview Daily Report
              </button>
              <button
                type="button"
                onClick={() => setDailyReportSchedulingOpen(true)}
                style={{
                  background: "#065f46",
                  color: "white",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  cursor: "pointer",
                  width: "100%",
                  fontWeight: 700
                }}
              >
                Scheduled reports
              </button>
            </div>
          </CardWrapper>

          {/* Watermark Settings */}
          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="watermark-settings" className="admin-panel-card--watermark">
            <h3 style={{ margin: 0 }}>Watermark Settings</h3>
            <form onSubmit={uploadWatermark} style={{ display: "grid", gap: "12px" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span className="admin-watermark-settings__field-label">Upload Watermark Logo</span>
                <input
                  className="admin-watermark-settings__file-input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBrandingWatermarkLogoFile(e.target.files?.[0] || null)}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span className="admin-watermark-settings__field-label">Upload Watermark Favicon</span>
                <input
                  className="admin-watermark-settings__file-input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBrandingWatermarkFaviconFile(e.target.files?.[0] || null)}
                />
              </label>
              <button
                className="admin-watermark-settings__save-button"
                type="submit"
                disabled={brandingUploading}
              >
                {brandingUploading ? "Saving..." : "Save Watermark"}
              </button>
            </form>
            {brandingConfig?.watermarkLogo || brandingConfig?.watermarkFavicon ? (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", paddingTop: "4px" }}>
                {brandingConfig.watermarkLogo && (
                  <img
                    src={`${API_BASE_URL}${brandingConfig.watermarkLogo}`}
                    alt="Current watermark logo"
                    style={{ height: "36px", width: "auto", objectFit: "contain" }}
                  />
                )}
                {brandingConfig.watermarkFavicon && (
                  <img
                    src={`${API_BASE_URL}${brandingConfig.watermarkFavicon}`}
                    alt="Current watermark favicon"
                    style={{ height: "24px", width: "24px", objectFit: "contain" }}
                  />
                )}
              </div>
            ) : null}
            {brandingMessage ? <p style={{ margin: 0, color: brandingMessage.includes("Failed") ? "#d32f2f" : "#2e7d32" }}>{brandingMessage}</p> : null}
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="hero-banner-image">
            <h3>Hero Banner Image</h3>
            <div style={{ display: "grid", gap: "12px" }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={resetHeroBanner}
                  style={{
                    background: "#607d8b",
                    color: "white",
                    border: "none",
                    padding: "10px 16px",
                    borderRadius: "8px",
                    cursor: "pointer"
                  }}
                  disabled={heroBannerSaving}
                >
                  Default
                </button>
                <button
                  type="button"
                  onClick={() => heroBannerInputRef.current?.click()}
                  style={{
                    background: "#2196f3",
                    color: "white",
                    border: "none",
                    padding: "10px 16px",
                    borderRadius: "8px",
                    cursor: "pointer"
                  }}
                >
                  Add Image
                </button>
                <input
                  ref={heroBannerInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => setHeroBannerFile(e.target.files?.[0] || null)}
                />
              </div>
              <p style={{ margin: "0", color: "#4b5563", fontSize: "0.95rem" }}>
                Recommended size: 1865×607 px.
              </p>

              <div style={{ display: "grid", gap: "8px" }}>
                {brandingConfig.heroBanner ? (
                  <img
                    src={`${API_BASE_URL}${brandingConfig.heroBanner}`}
                    alt="Current hero banner"
                    style={{ width: "100%", maxHeight: "140px", objectFit: "cover", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                  />
                ) : (
                  <p style={{ margin: 0, color: "#5f6c7b" }}>Current home hero uses the default animated background.</p>
                )}
                {heroBannerFile ? (
                  <p style={{ margin: 0, color: "#2e7d32" }}>Selected image: {heroBannerFile.name}</p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={uploadHeroBanner}
                style={{
                  background: "#43a047",
                  color: "white",
                  border: "none",
                  padding: "10px 18px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  width: "100%"
                }}
                disabled={heroBannerSaving}
              >
                {heroBannerSaving ? "Saving..." : "Save Hero Banner"}
              </button>

              {heroBannerMessage ? (
                <p style={{ margin: 0, color: heroBannerMessage.includes("Failed") || heroBannerMessage.includes("Choose") ? "#d32f2f" : "#2e7d32" }}>
                  {heroBannerMessage}
                </p>
              ) : null}
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="hero-text-settings">
            <h3 style={{ margin: '0 0 12px 0' }}>Hero Text Settings</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <button
                type="button"
                onClick={() => openHeroModal('badge')}
                title={heroBadge || brandingConfig?.heroBadge || HERO_BADGE_DEFAULT}
                aria-label={`Edit Badge`}
                style={{ padding: 12, borderRadius: 8, border: '1px solid #e6edf3', background: isDarkMode ? '#0b1220' : 'white', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>Badge</div>
              </button>

              <button
                type="button"
                onClick={() => openHeroModal('line1')}
                title={heroHeadingLine1 || brandingConfig?.heroHeadingLine1 || ''}
                aria-label={`Edit Heading line 1`}
                style={{ padding: 12, borderRadius: 8, border: '1px solid #e6edf3', background: isDarkMode ? '#0b1220' : 'white', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>Heading line 1</div>
              </button>

              <button
                type="button"
                onClick={() => openHeroModal('line2')}
                title={heroHeadingLine2 || brandingConfig?.heroHeadingLine2 || ''}
                aria-label={`Edit Heading line 2`}
                style={{ padding: 12, borderRadius: 8, border: '1px solid #e6edf3', background: isDarkMode ? '#0b1220' : 'white', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>Heading line 2</div>
              </button>

              <button
                type="button"
                onClick={() => openHeroModal('paragraph')}
                title={heroParagraph || brandingConfig?.heroParagraph || ''}
                aria-label={`Edit Paragraph`}
                style={{ padding: 12, borderRadius: 8, border: '1px solid #e6edf3', background: isDarkMode ? '#0b1220' : 'white', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>Paragraph</div>
              </button>

              <button
                type="button"
                onClick={() => openHeroModal('topTab')}
                title={topTab || brandingConfig?.topTab || TOP_TAB_DEFAULT}
                aria-label={`Edit TOP Tab`}
                style={{ padding: 12, borderRadius: 8, border: '1px solid #e6edf3', background: isDarkMode ? '#0b1220' : 'white', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ fontWeight: 700 }}>TOP Tab</div>
              </button>
            </div>
            {heroTextMessage ? (
              <p style={{ margin: '12px 0 0', color: heroTextMessage.includes("Failed") ? "#d32f2f" : "#2e7d32" }}>
                {heroTextMessage}
              </p>
            ) : null}
          </CardWrapper>

          {heroTextModal && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setHeroTextModal(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1400 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: 'min(760px, 96%)', background: isDarkMode ? '#0f172a' : '#ffffff', color: isDarkMode ? '#f8fafc' : '#0f172a', borderRadius: 12, padding: 18, boxShadow: '0 20px 60px rgba(2,6,23,0.4)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h3 style={{ margin: 0 }}>{heroTextModal === 'badge' ? 'Edit Badge' : heroTextModal === 'line1' ? 'Edit Heading line 1' : heroTextModal === 'line2' ? 'Edit Heading line 2' : heroTextModal === 'paragraph' ? 'Edit Paragraph' : 'Edit TOP Tab'}</h3>
                  <button onClick={() => setHeroTextModal(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 18 }}>✕</button>
                </div>

                <div>
                  {heroTextModal === 'paragraph' ? (
                    <textarea
                      rows={6}
                      value={heroParagraph}
                      onChange={(e) => setHeroParagraph(e.target.value)}
                      style={{ width: '100%', padding: 12, borderRadius: 8, border: '1px solid #cbd5e1', resize: 'vertical' }}
                    />
                  ) : (
                    <input
                      type="text"
                      value={heroTextModal === 'badge' ? heroBadge : heroTextModal === 'line1' ? heroHeadingLine1 : heroTextModal === 'line2' ? heroHeadingLine2 : topTab}
                      onChange={(e) => {
                        if (heroTextModal === 'badge') setHeroBadge(e.target.value);
                        else if (heroTextModal === 'line1') setHeroHeadingLine1(e.target.value);
                        else if (heroTextModal === 'line2') setHeroHeadingLine2(e.target.value);
                        else setTopTab(e.target.value);
                      }}
                      style={{ width: '100%', padding: 12, borderRadius: 8, border: '1px solid #cbd5e1' }}
                    />
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={(e) => {
                      uploadHeroTextSettings(e);
                      setHeroTextModal(null);
                    }}
                    disabled={heroTextSaving}
                    style={{ background: '#1976d2', color: 'white', border: 'none', padding: '10px 14px', borderRadius: 8, cursor: 'pointer' }}
                  >
                    {heroTextSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" onClick={() => setHeroTextModal(null)} style={{ background: '#e0e0e0', color: '#111827', border: 'none', padding: '10px 14px', borderRadius: 8, cursor: 'pointer' }}>Cancel</button>
                </div>
              </div>
            </div>
          )}

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="pricing-controls">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Pricing Controls</span>
              {pricingSettings && (
                <span style={{ marginLeft: 'auto', background: pricingSettings.enable_global_minimum_pricing ? '#2e7d32' : '#9e9e9e', color: 'white', fontSize: 12, padding: '4px 8px', borderRadius: 999 }}>
                  {pricingSettings.enable_global_minimum_pricing ? 'Enabled' : 'Disabled'}
                </span>
              )}
            </h3>
            <button
              type="button"
              onClick={openPricingSettings}
              disabled={pricingOpening}
              style={{
                marginTop: "12px",
                background: "#1976d2",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: pricingOpening ? "wait" : "pointer",
                width: "100%"
              }}
            >
              {pricingOpening ? "Loading Pricing Settings..." : "Open Pricing Settings"}
            </button>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => { setTaxModalOpen(true); fetchPricingSettings(); }}
                style={{
                  flex: 1,
                  minWidth: 120,
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  padding: '10px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Tax Settings
              </button>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                style={{
                  flex: 1,
                  minWidth: 120,
                  background: '#1e293b',
                  color: '#fff',
                  border: 'none',
                  padding: '10px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Invoice Template
              </button>
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="free-asset-settings">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Free Asset Settings</span>
              <span style={{ marginLeft: 'auto', background: freeAssetSettings ? (freeAssetSettings.enable_free_assets ? '#2e7d32' : '#9e9e9e') : '#6b7280', color: 'white', fontSize: 12, padding: '4px 8px', borderRadius: 999 }}>
                {freeAssetSettings ? (freeAssetSettings.enable_free_assets ? 'On' : 'Off') : 'Not loaded'}
              </span>
            </h3>
            <p style={{ color: "inherit", marginTop: "-4px", fontSize: "0.95rem" }}>
              Configure free asset downloads, badges, and eligibility rules.
            </p>
            <button
              type="button"
              onClick={() => setAdminModal('freeAssets')}
              style={{
                marginTop: "12px",
                background: "#43a047",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              Open Free Asset Settings
            </button>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="subscription-plans">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Subscription Plans</span>
              <span style={{ marginLeft: 'auto', background: subscriptionPlans && subscriptionPlans.length > 0 ? '#1976d2' : '#6b7280', color: 'white', fontSize: 12, padding: '4px 8px', borderRadius: 999 }}>
                {subscriptionPlans ? `${subscriptionPlans.length}` : '0'}
              </span>
            </h3>
            <p style={{ color: "inherit", marginTop: "-4px", fontSize: "0.95rem" }}>
              View and manage customer subscription plans from the admin panel.
            </p>
            <button
              type="button"
              onClick={() => { resetPlanForm(); setAdminModal('subscriptionPlanForm'); }}
              style={{
                marginTop: "12px",
                background: "#9c27b0",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              Add New Subscription Plan
            </button>
            <a
              href={`${adminBasePath}/current-plans`}
              style={{
                marginTop: "8px",
                background: "#00897b",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%",
                textAlign: "center",
                textDecoration: "none",
                boxSizing: "border-box"
              }}
            >
              View Current Plans
            </a>
            <a
              href={`${adminBasePath}/subscribers`}
              style={{
                marginTop: "8px",
                background: "#1976d2",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              View Subscribers
            </a>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="custom-subscriptions">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Custom Subscriptions</span>
              <span style={{ marginLeft: 'auto', background: customSubscriptions && customSubscriptions.length > 0 ? '#f57c00' : '#6b7280', color: 'white', fontSize: 12, padding: '4px 8px', borderRadius: 999 }}>
                {customSubscriptions ? `${customSubscriptions.length}` : '0'}
              </span>
            </h3>
            <p style={{ color: "inherit", marginTop: "-4px", fontSize: "0.95rem" }}>
              Create and manage custom customer subscriptions with bespoke pricing.
            </p>
            <button
              type="button"
              onClick={() => setAdminModal('customSubscriptions')}
              style={{
                marginTop: "12px",
                background: "#f57c00",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%"
              }}
            >
              Open Custom Subscriptions
            </button>
            <a
              href={`${adminBasePath}/custom-subscriptions`}
              style={{
                marginTop: "8px",
                background: "#0f766e",
                color: "white",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                width: "100%",
                textAlign: "center",
                textDecoration: "none",
                boxSizing: "border-box",
                display: "inline-block"
              }}
            >
              Request Subscription
            </a>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="otp-settings">
            <h3 style={{ margin: 0, marginBottom: 12 }}>OTP Settings</h3>
            <p style={{ margin: "0 0 16px", color: "inherit" }}>Choose the OTP flow you want to configure.</p>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                padding: 8,
                borderRadius: 14,
                background: isDarkMode ? "rgba(15, 23, 42, 0.75)" : "#eef2ff",
                border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.18)" : "1px solid rgba(99, 102, 241, 0.12)",
                boxShadow: isDarkMode ? "inset 0 1px 0 rgba(148,163,184,0.08)" : "inset 0 1px 0 rgba(255,255,255,0.7)"
              }}
            >
              {[
                { key: "general", label: "Default OTP Delivery" },
                { key: "login", label: "Login" },
                { key: "registration", label: "Registration" },
                { key: "recovery", label: "Forgot Password" }
              ].map((option) => {
                const isActive = otpSettingsModal === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setOtpSettingsModal(option.key)}
                    style={{
                      flex: "1 1 180px",
                      minHeight: 42,
                      padding: "10px 14px",
                      borderRadius: 10,
                      border: "none",
                      cursor: "pointer",
                      fontWeight: 700,
                      fontSize: 13,
                      textAlign: "center",
                      color: isActive ? "#ffffff" : isDarkMode ? "#e2e8f0" : "#334155",
                      background: isActive
                        ? "linear-gradient(135deg, #2563eb, #38bdf8)"
                        : isDarkMode
                          ? "rgba(30, 41, 59, 0.8)"
                          : "rgba(255, 255, 255, 0.7)",
                      boxShadow: isActive ? "0 8px 18px rgba(37, 99, 235, 0.30)" : "inset 0 1px 0 rgba(255,255,255,0.1)",
                      transition: "all 0.2s ease"
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {otpSettingsMessage ? (
              <div style={{ marginTop: 16, color: otpSettingsMessage.toLowerCase().includes("failed") ? "#d32f2f" : "#2e7d32" }}>
                {otpSettingsMessage}
              </div>
            ) : null}
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="customer-banner">
            <h3 style={{ margin: 0, marginBottom: 8 }}>Customer Banner</h3>
            <p style={{ margin: "0 0 16px", color: "inherit" }}>
              Choose the image displayed in the customer account banner.
            </p>
            <button
              type="button"
              onClick={() => setCustomerBannerModal(true)}
              style={{ background: "#ed2224", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%" }}
            >
              Open Customer Banner
            </button>
            <button
              type="button"
              onClick={() => setContributorBannerModal(true)}
              style={{ background: "transparent", color: "#ed2224", border: "1px solid #ed2224", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "8px" }}
            >
              Choose Contributor Banner
            </button>
            <input
              ref={customerBannerInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                setCustomerBannerFile(e.target.files?.[0] || null);
                setCustomerBannerMessage("");
              }}
            />
            <p style={{ margin: "12px 0 0", color: "#4b5563", fontSize: "0.9rem" }}>
              Recommended image size: 900 × 164 px.
            </p>
            {customerBannerImageUrl ? (
              <img src={customerBannerImageUrl} alt={customerBannerPreviewUrl ? "Selected customer banner preview" : "Current customer banner"} style={{ display: "block", width: "100%", height: "110px", objectFit: "cover", marginTop: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }} />
            ) : (
              <div style={{ display: "grid", placeItems: "center", width: "100%", minHeight: "90px", marginTop: "14px", border: "1px dashed #94a3b8", borderRadius: "10px", color: "#64748b", fontSize: "0.9rem", textAlign: "center" }}>
                No customer banner uploaded yet.
              </div>
            )}
            {customerBannerFile ? <p style={{ margin: "10px 0 0", color: "#2e7d32" }}>Selected image: {customerBannerFile.name}</p> : null}
            <button
              type="button"
              onClick={uploadCustomerBanner}
              disabled={customerBannerSaving}
              style={{ background: "#43a047", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: customerBannerSaving ? "not-allowed" : "pointer", width: "100%", marginTop: "12px" }}
            >
              {customerBannerSaving ? "Saving..." : "Save Customer Banner"}
            </button>
            {customerBannerMessage ? <p style={{ margin: "12px 0 0", color: customerBannerMessage.includes("Failed") || customerBannerMessage.includes("Choose") ? "#d32f2f" : "#2e7d32" }}>{customerBannerMessage}</p> : null}
            <div style={{ marginTop: 24, paddingTop: 20, borderTop: "1px solid #e2e8f0" }}>
              <h4 style={{ margin: "0 0 8px" }}>Contributor Banner</h4>
              <p style={{ margin: "0 0 12px", color: "inherit", fontSize: "0.9rem" }}>
                Choose the image displayed behind the Elite Contributor banner.
              </p>
              <input
                ref={contributorBannerInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  setContributorBannerFile(e.target.files?.[0] || null);
                  setContributorBannerMessage("");
                }}
              />
              <button
                type="button"
                onClick={() => setContributorBannerModal(true)}
                style={{ background: "transparent", color: "#ed2224", border: "1px solid #ed2224", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%" }}
              >
                Choose Contributor Banner
              </button>
              {contributorBannerImageUrl ? (
                <img src={contributorBannerImageUrl} alt={contributorBannerPreviewUrl ? "Selected contributor banner preview" : "Current contributor banner"} style={{ display: "block", width: "100%", height: "110px", objectFit: "cover", marginTop: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }} />
              ) : (
                <div style={{ display: "grid", placeItems: "center", width: "100%", minHeight: "90px", marginTop: "14px", border: "1px dashed #94a3b8", borderRadius: "10px", color: "#64748b", fontSize: "0.9rem", textAlign: "center" }}>
                  No contributor banner uploaded yet.
                </div>
              )}
              {contributorBannerFile ? <p style={{ margin: "10px 0 0", color: "#2e7d32" }}>Selected image: {contributorBannerFile.name}</p> : null}
              <button
                type="button"
                onClick={uploadContributorBanner}
                disabled={contributorBannerSaving}
                style={{ background: "#43a047", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: contributorBannerSaving ? "not-allowed" : "pointer", width: "100%", marginTop: "12px" }}
              >
                {contributorBannerSaving ? "Saving..." : "Save Contributor Banner"}
              </button>
              {contributorBannerMessage ? <p style={{ margin: "12px 0 0", color: contributorBannerMessage.includes("Failed") || contributorBannerMessage.includes("Choose") ? "#d32f2f" : "#2e7d32" }}>{contributorBannerMessage}</p> : null}
            </div>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="contributor-commission">
            <h3>Contributor Commission</h3>
            <p style={{ margin: "0 0 12px", color: isDarkMode ? "#cbd5e1" : "#475569" }}>Current: {contributorCommission}%</p>
            <button
              type="button"
              onClick={() => {
                setCommissionInput(String(contributorCommission));
                setCommissionModalOpen(true);
              }}
              style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%" }}
            >
              Commission
            </button>
          </CardWrapper>

          {commissionModalOpen && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setCommissionModalOpen(false)}
              style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 1450 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: "100%", maxWidth: 420, padding: 24, background: isDarkMode ? "#0f172a" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", borderRadius: 16, boxShadow: "0 30px 90px rgba(2,6,23,0.35)", border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.08)" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 18 }}>
                  <h3 style={{ margin: 0, color: isDarkMode ? "#f8fafc" : "#111827" }}>Contributor Commission</h3>
                  <button type="button" aria-label="Close commission popup" onClick={() => setCommissionModalOpen(false)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, cursor: "pointer", background: isDarkMode ? "rgba(148,163,184,0.1)" : "#e2e8f0", color: isDarkMode ? "#f8fafc" : "#111827" }}>×</button>
                </div>
                <label style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "18px" }}>
                  <span style={{ fontSize: "0.95rem", fontWeight: 600, color: isDarkMode ? "#e2e8f0" : "#111827" }}>Percentage</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={commissionInput}
                    onChange={(e) => setCommissionInput(e.target.value)}
                    placeholder="Enter percent"
                    style={{ padding: "10px 12px", borderRadius: "8px", border: isDarkMode ? "1px solid #475569" : "1px solid #ccc", background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", fontSize: "1rem" }}
                  />
                </label>
                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => setCommissionModalOpen(false)}
                    style={{ flex: 1, background: isDarkMode ? "#334155" : "#e2e8f0", color: isDarkMode ? "#f8fafc" : "#111827", border: "none", padding: "10px 16px", borderRadius: "8px", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const parsedValue = Number(commissionInput);
                      if (!Number.isFinite(parsedValue) || parsedValue < 0 || parsedValue > 100) {
                        window.alert("Please enter a valid percentage between 0 and 100.");
                        return;
                      }

                      try {
                        await axios.post(`${API_BASE_URL}/admin/settings/contributor-commission`, { percentage: parsedValue }, { headers: buildAuthHeaders() });
                        localStorage.setItem("contributorCommission", String(parsedValue));
                        setContributorCommission(parsedValue);
                        setCommissionModalOpen(false);
                        toast.success("Contributor commission saved successfully.");
                      } catch (err) {
                        window.alert(err.response?.data?.error || "Unable to save contributor commission.");
                      }
                    }}
                    style={{ flex: 1, background: "#1976d2", color: "white", border: "none", padding: "10px 16px", borderRadius: "8px", cursor: "pointer" }}
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="credits">
            <h3>Credits</h3>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.95rem", color: "inherit", fontWeight: 600 }}>Username</span>
              <input
                type="text"
                list="admin-credit-users"
                value={users.find((user) => String(user.id) === String(creditUserId))?.username || ""}
                onChange={(e) => {
                  const selectedUser = users.find((user) => user.username === e.target.value);
                  setCreditUserId(selectedUser ? String(selectedUser.id) : "");
                }}
                placeholder="Search username"
                style={{ padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
              />
              <datalist id="admin-credit-users">
                {users.map((user) => <option key={user.id} value={user.username} />)}
              </datalist>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.95rem", color: "inherit", fontWeight: 600 }}>Amount</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                placeholder="Enter credits"
                style={{ padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
              />
            </label>
            <button
              type="button"
              onClick={addCreditsToUser}
              disabled={isAddingCredits}
              style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: isAddingCredits ? "not-allowed" : "pointer", width: "100%" }}
            >
              {isAddingCredits ? "Adding..." : "Add Credits"}
            </button>
            <button
              type="button"
              onClick={() => { window.location.href = `${adminBasePath}/customer-credits`; }}
              style={{ background: "transparent", color: "#1976d2", border: "1px solid #1976d2", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "10px" }}
            >
              View Credits
            </button>
          </CardWrapper>

          <CardWrapper cardOrder={cardOrder} isLayoutEditMode={isLayoutEditMode} isDarkMode={isDarkMode} moveCard={moveCard} cardId="credit-price-control">
            <h3>Credit Price Control</h3>
            <p>Manage credit package pricing for customers.</p>
            <button
              type="button"
              onClick={() => setCreditPopup("price")}
              style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "8px" }}
            >
              Manage Credit Prices
            </button>
            <button
              type="button"
              onClick={openRequestedCredits}
              style={{ background: "transparent", color: "#1976d2", border: "1px solid #1976d2", padding: "10px 18px", borderRadius: "8px", cursor: "pointer", width: "100%", marginTop: "10px" }}
            >
              Requested Credits
            </button>
          </CardWrapper>

          {creditPopup && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setCreditPopup(null)}
              style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 1450 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: "100%", maxWidth: 620, maxHeight: "80vh", overflowY: "auto", padding: 24, background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", borderRadius: 16, boxShadow: "0 30px 90px rgba(2,6,23,0.35)" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                  <h3 style={{ margin: 0 }}>{creditPopup === "price" ? "Credit Price Settings" : "Requested Credits"}</h3>
                  <button type="button" aria-label="Close credit popup" onClick={() => setCreditPopup(null)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, cursor: "pointer" }}>×</button>
                </div>
                {creditPopup === "price" ? (
                  <div style={{ marginTop: 20 }}>
                    <p>Set the INR value of one credit.</p>
                    <label style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
                      <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>Credit package prices (INR)</span>
                      {[100, 200, 500, 1000].map((amount) => (
                        <div key={amount} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "center" }}>
                          <span>{amount} Credits</span>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={creditPrices[amount]}
                            onChange={(e) => {
                              setCreditPrices((previous) => ({ ...previous, [amount]: e.target.value }));
                              setCreditPriceMessage("");
                            }}
                            aria-label={`${amount} credits price in INR`}
                            style={{ padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
                          />
                        </div>
                      ))}
                    </label>
                    <button type="button" onClick={saveCreditPrice} disabled={creditPriceSaving} style={{ background: "#1976d2", color: "white", border: "none", padding: "10px 18px", borderRadius: "8px", cursor: creditPriceSaving ? "not-allowed" : "pointer", width: "100%" }}>
                      {creditPriceSaving ? "Saving..." : "Save Credit Price"}
                    </button>
                    {creditPriceMessage ? <p role="status" style={{ margin: "12px 0 0", color: creditPriceMessage.includes("Failed") || creditPriceMessage.includes("Unable") || creditPriceMessage.includes("Enter") ? "#d32f2f" : "#2e7d32" }}>{creditPriceMessage}</p> : null}
                  </div>
                ) : requestedCreditsLoading ? (
                  <p style={{ marginTop: 20 }}>Loading requested credits...</p>
                ) : requestedCredits.length === 0 ? (
                  <p style={{ marginTop: 20 }}>No requested credits found.</p>
                ) : (
                  <div style={{ marginTop: 20, display: "grid", gap: 10 }}>
                    {requestedCredits.map((request) => (
                      <div key={request.order_id} style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 8 }}>
                        <strong>{request.full_name || request.username || request.email || "Unknown user"}</strong>
                        <div>{request.email || "NA"} · {request.phone || "NA"}</div>
                        <div>Requested currently: {Number(request.credit_amount || 0) * Number(request.quantity || 1)} credits</div>
                        <div>Previously requested: {Number(request.previous_requested_credits || 0)} credits</div>
                        <small>Previous request date: {request.previous_requested_at ? `${formatIndiaDateTime(request.previous_requested_at)} IST` : "NA"}</small>
                        <div style={{ marginTop: 8 }}>Status: {String(request.order_status || "pending").replace(/_/g, " ")}</div>
                        {request.order_status === "pending" ? (
                          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                            <button type="button" disabled={requestedCreditsActionLoading} onClick={() => updateCreditRequestStatus(request.order_id, "approved")} style={{ border: 0, borderRadius: 6, padding: "7px 12px", background: "#2e7d32", color: "#fff", cursor: "pointer" }}>Approve</button>
                            <button type="button" disabled={requestedCreditsActionLoading} onClick={() => updateCreditRequestStatus(request.order_id, "rejected")} style={{ border: 0, borderRadius: 6, padding: "7px 12px", background: "#d32f2f", color: "#fff", cursor: "pointer" }}>Reject</button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {customerBannerModal && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setCustomerBannerModal(false)}
              style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 1450 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: "100%", maxWidth: 620, padding: 24, background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", borderRadius: 20, boxShadow: "0 30px 90px rgba(2,6,23,0.35)" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Change Customer Banner</h3>
                    <p style={{ margin: "8px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b" }}>Select the image that will appear above Your creative library.</p>
                  </div>
                  <button type="button" onClick={() => setCustomerBannerModal(false)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, cursor: "pointer" }}>×</button>
                </div>
                <div style={{ marginTop: 20, padding: 12, borderRadius: 12, background: isDarkMode ? "#1f2937" : "#f8fafc" }}>
                  <strong>Required display size</strong>
                  <p style={{ margin: "5px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b" }}>900 × 164 px. Use a wide image for the best result.</p>
                </div>
                {customerBannerImageUrl ? (
                  <img src={customerBannerImageUrl} alt={customerBannerPreviewUrl ? "Selected customer banner preview" : "Current customer banner"} style={{ display: "block", width: "100%", height: "auto", maxHeight: 180, objectFit: "contain", marginTop: 16, borderRadius: 10, border: `1px solid ${isDarkMode ? "#334155" : "#e2e8f0"}` }} />
                ) : (
                  <div style={{ display: "grid", placeItems: "center", minHeight: 90, marginTop: 16, border: `1px dashed ${isDarkMode ? "#475569" : "#94a3b8"}`, borderRadius: 10, color: isDarkMode ? "#94a3b8" : "#64748b", textAlign: "center" }}>
                    No customer banner uploaded yet.
                  </div>
                )}
                <input ref={customerBannerInputRef} type="file" accept="image/*" hidden onChange={(e) => { setCustomerBannerFile(e.target.files?.[0] || null); setCustomerBannerMessage(""); }} />
                <button type="button" onClick={() => customerBannerInputRef.current?.click()} style={{ marginTop: 18, width: "100%", padding: "12px 18px", border: "1px solid #ed2224", borderRadius: 9, color: "#ed2224", background: "transparent", cursor: "pointer", fontWeight: 700 }}>Choose image</button>
                {customerBannerFile ? <p style={{ color: "#2e7d32" }}>Selected image: {customerBannerFile.name}</p> : null}
                <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
                  <button type="button" onClick={() => setCustomerBannerModal(false)} style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, cursor: "pointer" }}>Cancel</button>
                  <button type="button" onClick={async () => { await uploadCustomerBanner(); setCustomerBannerModal(false); }} disabled={customerBannerSaving} style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, color: "#fff", background: "#ed2224", cursor: customerBannerSaving ? "not-allowed" : "pointer", fontWeight: 700 }}>{customerBannerSaving ? "Saving..." : "Save banner"}</button>
                </div>
              </div>
            </div>
          )}

          {contributorBannerModal && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setContributorBannerModal(false)}
              style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 1450 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: "100%", maxWidth: 620, padding: 24, background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", borderRadius: 20, boxShadow: "0 30px 90px rgba(2,6,23,0.35)" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Change Contributor Banner</h3>
                    <p style={{ margin: "8px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b" }}>Select the image shown only in contributor accounts.</p>
                  </div>
                  <button type="button" onClick={() => setContributorBannerModal(false)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, cursor: "pointer" }}>×</button>
                </div>
                <div style={{ marginTop: 20, padding: 12, borderRadius: 12, background: isDarkMode ? "#1f2937" : "#f8fafc" }}>
                  <strong>Required display size</strong>
                  <p style={{ margin: "5px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b" }}>900 × 164 px. Use a wide image for the best result.</p>
                </div>
                {contributorBannerImageUrl ? (
                  <img
                    src={contributorBannerImageUrl}
                    alt={contributorBannerPreviewUrl ? "Selected contributor banner preview" : "Current contributor banner"}
                    style={{ display: "block", width: "100%", height: "auto", maxHeight: 180, objectFit: "contain", marginTop: 16, borderRadius: 10, border: `1px solid ${isDarkMode ? "#334155" : "#e2e8f0"}` }}
                  />
                ) : (
                  <div style={{ display: "grid", placeItems: "center", minHeight: 90, marginTop: 16, border: `1px dashed ${isDarkMode ? "#475569" : "#94a3b8"}`, borderRadius: 10, color: isDarkMode ? "#94a3b8" : "#64748b", textAlign: "center" }}>
                    No contributor banner uploaded yet.
                  </div>
                )}
                <input ref={contributorBannerInputRef} type="file" accept="image/*" hidden onChange={(e) => { setContributorBannerFile(e.target.files?.[0] || null); setContributorBannerMessage(""); }} />
                <button type="button" onClick={() => contributorBannerInputRef.current?.click()} style={{ marginTop: 18, width: "100%", padding: "12px 18px", border: "1px solid #ed2224", borderRadius: 9, color: "#ed2224", background: "transparent", cursor: "pointer", fontWeight: 700 }}>Choose image</button>
                {contributorBannerFile ? <p style={{ color: "#2e7d32" }}>Selected image: {contributorBannerFile.name}</p> : null}
                <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
                  <button type="button" onClick={() => setContributorBannerModal(false)} style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, cursor: "pointer" }}>Cancel</button>
                  <button type="button" onClick={async () => { await uploadContributorBanner(); setContributorBannerModal(false); }} disabled={contributorBannerSaving} style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, color: "#fff", background: "#ed2224", cursor: contributorBannerSaving ? "not-allowed" : "pointer", fontWeight: 700 }}>{contributorBannerSaving ? "Saving..." : "Save banner"}</button>
                </div>
              </div>
            </div>
          )}

            {emailModal && (
              <div
                className={`admin-panel-modal-overlay${emailModal === 'settings' ? ' admin-panel-email-settings-overlay' : ''}${emailModal === 'templates' ? ' admin-panel-email-templates-overlay' : ''}${emailModal === 'rules' ? ' admin-panel-email-rules-overlay' : ''}${emailModal === 'newsletter' ? ' admin-panel-email-newsletter-overlay' : ''}${emailModal === 'queue' ? ' admin-panel-email-queue-overlay' : ''}${emailModal === 'logs' ? ' admin-panel-email-logs-overlay' : ''}${emailModal === 'scheduled' ? ' admin-panel-email-scheduled-overlay' : ''}${emailModal === 'analytics' ? ' admin-panel-email-analytics-overlay' : ''}`}
                onClick={() => setEmailModal(null)}
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(2,6,23,0.72)',
                  backdropFilter: 'blur(16px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 8 : 24,
                  zIndex: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 10003 : 1300
                }}
              >
                <div
                  className={`admin-panel-modal-panel${emailModal === 'settings' ? ' admin-panel-email-settings-panel' : ''}${emailModal === 'templates' ? ' admin-panel-email-templates-panel' : ''}${emailModal === 'rules' ? ' admin-panel-email-rules-panel' : ''}${emailModal === 'newsletter' ? ' admin-panel-email-newsletter-panel' : ''}${emailModal === 'queue' ? ' admin-panel-email-queue-panel' : ''}${emailModal === 'logs' ? ' admin-panel-email-logs-panel' : ''}${emailModal === 'scheduled' ? ' admin-panel-email-scheduled-panel' : ''}${emailModal === 'analytics' ? ' admin-panel-email-analytics-panel' : ''}`}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxWidth: emailModal === 'templates' ? 1320 : 1000,
                    background: isDarkMode
                      ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))'
                      : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))',
                    border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)',
                    borderRadius: emailModal === 'settings' || emailModal === 'templates' ? 16 : 24,
                    overflow: 'hidden',
                    maxHeight: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 'calc(100vh - 16px)' : undefined,
                    display: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 'flex' : undefined,
                    flexDirection: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 'column' : undefined,
                    boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)'
                  }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '18px 22px',
                    background: isDarkMode
                      ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))'
                      : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))',
                    borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 0 6px rgba(56,189,248,0.16)' }} />
                      <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>{EMAIL_MODAL_TITLES[emailModal] || (emailModal ? emailModal.charAt(0).toUpperCase() + emailModal.slice(1) : '')}</h3>
                    </div>
                    <button onClick={() => setEmailModal(null)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                  <div
                    style={{
                      padding: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 'clamp(10px, 2vw, 18px)' : 18,
                      maxHeight: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 'calc(100vh - 96px)' : '88vh',
                      overflow: 'auto',
                      minHeight: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? 0 : undefined,
                      flex: emailModal === 'settings' || emailModal === 'templates' || emailModal === 'rules' || emailModal === 'newsletter' || emailModal === 'queue' || emailModal === 'analytics' ? '1 1 auto' : undefined,
                      background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))'
                    }}
                  >
                    {emailModal === 'settings' && <AdminEmailSettings />}
                    {emailModal === 'templates' && <AdminEmailTemplates />}
                    {emailModal === 'logs' && <AdminEmailLogs />}
                    {emailModal === 'queue' && <AdminEmailQueue />}
                    {emailModal === 'newsletter' && <AdminNewsletter />}
                    {emailModal === 'rules' && <AdminNotificationRules />}
                    {emailModal === 'analytics' && <AdminEmailAnalytics />}
                    {emailModal === 'scheduled' && <AdminEmailScheduled />}
                    {emailModal === 'dailyReportSettings' && (
                      <div role="dialog" aria-modal="true" aria-label="Daily Report Settings" onClick={(e) => e.stopPropagation()} style={{ display: 'grid', gap: 18, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
                        <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a' }}>Daily Report Settings</h3>
                        {dailyReportSettingsLoadError && (
                          <div role="alert" style={{ color: "#b91c1c" }}>
                            {dailyReportSettingsLoadError}{" "}
                            <button type="button" onClick={loadDailyReportSettings}>Retry</button>
                          </div>
                        )}

                        {dailyReportSettingsMessage && (
                          <div role="status" style={{ color: dailyReportSettingsMessage.startsWith('Failed') ? '#b91c1c' : '#166534', fontSize: 13, fontWeight: 600 }}>
                            {dailyReportSettingsMessage}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 12 }}>
                          <button
                            type="button"
                            onClick={() => {
                              const allSectionKeys = [
                                'websiteOverview',
                                'assetStatistics',
                                'downloads',
                                'salesRevenue',
                                'contributorStatistics',
                                'userActivity',
                                'systemAdmin',
                                'marketing',
                                'general'
                              ];

                              setDailyReportSectionCollapsed((prev) => {
                                const next = { ...prev };
                                allSectionKeys.forEach((key) => {
                                  next[key] = true;
                                });
                                return next;
                              });
                            }}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 999,
                              border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.1)',
                              background: isDarkMode ? 'rgba(148,163,184,0.08)' : '#f8fafc',
                              color: isDarkMode ? '#f8fafc' : '#0f172a',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 11,
                              lineHeight: 1.2
                            }}
                          >
                            Collapse all
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const allSectionKeys = [
                                'websiteOverview',
                                'assetStatistics',
                                'downloads',
                                'salesRevenue',
                                'contributorStatistics',
                                'userActivity',
                                'systemAdmin',
                                'marketing',
                                'general'
                              ];

                              setDailyReportSectionCollapsed((prev) => {
                                const next = { ...prev };
                                allSectionKeys.forEach((key) => {
                                  next[key] = false;
                                });
                                return next;
                              });
                            }}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 999,
                              border: isDarkMode ? '1px solid rgba(96,165,250,0.35)' : '1px solid rgba(37,99,235,0.18)',
                              background: isDarkMode ? 'rgba(37,99,235,0.12)' : '#eff6ff',
                              color: isDarkMode ? '#dbeafe' : '#1d4ed8',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 11,
                              lineHeight: 1.2,
                              boxShadow: isDarkMode ? 'inset 0 0 0 1px rgba(96,165,250,0.15)' : 'none'
                            }}
                          >
                            Expand all
                          </button>
                          <button
                            type="button"
                            onClick={() => setDailyReportSettings((prev) => ({
                              ...prev,
                              metrics: Object.fromEntries(ALL_DAILY_REPORT_OPTIONS.map(({ key }) => [key, true]))
                            }))}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 999,
                              border: isDarkMode ? '1px solid rgba(96,165,250,0.35)' : '1px solid rgba(37,99,235,0.18)',
                              background: isDarkMode ? 'rgba(37,99,235,0.12)' : '#eff6ff',
                              color: isDarkMode ? '#dbeafe' : '#1d4ed8',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 11,
                              lineHeight: 1.2,
                              boxShadow: isDarkMode ? 'inset 0 0 0 1px rgba(96,165,250,0.15)' : 'none'
                            }}
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => setDailyReportSettings((prev) => ({
                              ...prev,
                              metrics: Object.fromEntries(ALL_DAILY_REPORT_OPTIONS.map(({ key }) => [key, false]))
                            }))}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 999,
                              border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.1)',
                              background: isDarkMode ? 'rgba(148,163,184,0.08)' : '#f8fafc',
                              color: isDarkMode ? '#f8fafc' : '#0f172a',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 11,
                              lineHeight: 1.2
                            }}
                          >
                            None
                          </button>
                        </div>

                        {[
                          { key: 'websiteOverview', title: 'Website Overview', options: WEBSITE_OVERVIEW_OPTIONS },
                          { key: 'assetStatistics', title: 'Asset Statistics', options: ASSET_STATISTICS_OPTIONS },
                          { key: 'downloads', title: 'Downloads', options: DOWNLOADS_OPTIONS },
                          { key: 'salesRevenue', title: 'Sales / Revenue', options: SALES_REVENUE_OPTIONS },
                          { key: 'contributorStatistics', title: 'Contributor Statistics', options: CONTRIBUTOR_STATISTICS_OPTIONS },
                          { key: 'userActivity', title: 'User Activity', options: USER_ACTIVITY_OPTIONS },
                          { key: 'systemAdmin', title: 'System / Admin', options: SYSTEM_ADMIN_OPTIONS },
                          { key: 'marketing', title: 'Marketing', options: MARKETING_OPTIONS }
                        ].map((section) => (
                          <React.Fragment key={section.key}>
                            {renderDailyReportSection(section)}
                          </React.Fragment>
                        ))}

                        <div style={{ display: 'grid', gap: 12 }}>
                          <button
                            type="button"
                            onClick={() => toggleDailyReportSection('general')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              width: '100%',
                              padding: '12px 14px',
                              borderRadius: 10,
                              border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.12)',
                              background: isDarkMode ? 'rgba(15, 23, 42, 0.78)' : '#f8fafc',
                              color: isDarkMode ? '#f8fafc' : '#0f172a',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 14,
                              textAlign: 'left'
                            }}
                            aria-expanded={!Boolean(dailyReportSectionCollapsed.general)}
                          >
                            <span>General</span>
                            <span style={{ fontSize: 16, lineHeight: 1 }}>{Boolean(dailyReportSectionCollapsed.general) ? '▸' : '▾'}</span>
                          </button>

                          {!Boolean(dailyReportSectionCollapsed.general) && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                              {DAILY_REPORT_METRIC_OPTIONS.map(({ key, label }, index) => (
                                <label key={`${key}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, background: isDarkMode ? 'rgba(15, 23, 42, 0.8)' : '#f8fafc', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', minHeight: 54 }}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(dailyReportSettings.metrics?.[key])}
                                    onChange={(e) => setDailyReportSettings((prev) => ({
                                      ...prev,
                                      metrics: {
                                        ...prev.metrics,
                                        [key]: e.target.checked
                                      }
                                    }))}
                                    aria-label={label}
                                    style={{ width: 18, height: 18, accentColor: '#2563eb', flexShrink: 0 }}
                                  />
                                  <span style={{ color: isDarkMode ? '#e2e8f0' : '#0f172a', lineHeight: 1.35, fontSize: 13 }}>{label}</span>
                                </label>
                              ))}
                            </div>
                          )}
                          <div style={{ borderTop: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.12)', margin: '16px 0 12px' }} />
                        </div>

                        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 8 }}>
                          <button
                            type="button"
                            onClick={() => setEmailModal(null)}
                            style={{
                              padding: '10px 16px',
                              borderRadius: 10,
                              border: 'none',
                              background: isDarkMode ? 'rgba(148,163,184,0.14)' : '#e2e8f0',
                              color: isDarkMode ? '#f8fafc' : '#0f172a',
                              cursor: 'pointer',
                              fontWeight: 600
                            }}
                          >
                            Close
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              saveDailyReportSettings();
                            }}
                            style={{
                              padding: '10px 16px',
                              borderRadius: 10,
                              border: 'none',
                              background: '#2563eb',
                              color: 'white',
                              cursor: 'pointer',
                              fontWeight: 700
                            }}
                          >
                            Save Settings
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {taxMailModal && (
              <div
                className="admin-panel-modal-overlay"
                onClick={() => setTaxMailModal(null)}
                style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1300 }}
              >
                <div
                  className="admin-panel-modal-panel"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxWidth: 1000,
                    background: isDarkMode
                      ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))'
                      : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))',
                    border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)',
                    borderRadius: 24,
                    overflow: 'hidden',
                    boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)'
                  }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '18px 22px',
                    background: isDarkMode
                      ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))'
                      : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))',
                    borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#6a1b9a', boxShadow: '0 0 0 6px rgba(106,27,154,0.16)' }} />
                      <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>
                        {taxMailModal === 'settings' ? 'SMTP Server Settings' : 'Tax Mail Templates'}
                      </h3>
                    </div>
                    <button onClick={() => setTaxMailModal(null)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                  <div style={{ padding: 18, maxHeight: '88vh', overflow: 'auto', background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))' }}>
                    {taxMailModal === 'settings' && <TaxMailSMTPSettings isDarkMode={isDarkMode} getEffectiveAuthToken={getEffectiveAuthToken} />}
                    {taxMailModal === 'templates' && <TaxMailTemplates isDarkMode={isDarkMode} getEffectiveAuthToken={getEffectiveAuthToken} />}
                  </div>
                </div>
              </div>
            )}

          {dailyReportSchedulingOpen && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setDailyReportSchedulingOpen(false)}
              style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.72)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 1450 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ width: "100%", maxWidth: 620, padding: 24, background: isDarkMode ? "#111827" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#111827", borderRadius: 20, boxShadow: "0 30px 90px rgba(2,6,23,0.35)" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 20 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Schedule Daily Reports</h3>
                    <p style={{ margin: "8px 0 0", color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: 14 }}>Set up recurring schedules for automated daily report delivery.</p>
                  </div>
                  <button type="button" onClick={() => setDailyReportSchedulingOpen(false)} style={{ border: 0, borderRadius: "50%", width: 34, height: 34, cursor: "pointer", background: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.06)", color: isDarkMode ? "#f8fafc" : "#0f172a", fontSize: 20 }}>×</button>
                </div>

                <div style={{ display: "grid", gap: 14, marginBottom: 20 }}>
                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>To email</span>
                    <input
                      type="email"
                      value={dailyReportScheduleEmail}
                      onChange={(e) => setDailyReportScheduleEmail(e.target.value)}
                      placeholder="admin@example.com"
                      style={{ padding: "10px 12px", borderRadius: 10, border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)", background: isDarkMode ? "#0f172a" : "#ffffff", color: isDarkMode ? "#f8fafc" : "#0f172a", width: "100%", boxSizing: "border-box" }}
                    />
                  </label>

                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Schedule Name</span>
                    <input
                      type="text"
                      value={dailyReportScheduleName}
                      onChange={(e) => setDailyReportScheduleName(e.target.value)}
                      placeholder="e.g., Morning Report"
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)",
                        background: isDarkMode ? "#0f172a" : "#ffffff",
                        color: isDarkMode ? "#f8fafc" : "#0f172a",
                        width: "100%",
                        boxSizing: "border-box"
                      }}
                    />
                  </label>

                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Time</span>
                    <input
                      type="time"
                      value={dailyReportScheduleTime}
                      onChange={(e) => setDailyReportScheduleTime(e.target.value)}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)",
                        background: isDarkMode ? "#0f172a" : "#ffffff",
                        color: isDarkMode ? "#f8fafc" : "#0f172a",
                        width: "100%",
                        boxSizing: "border-box"
                      }}
                    />
                  </label>

                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Frequency</span>
                    <select
                      value={dailyReportScheduleFrequency}
                      onChange={(e) => setDailyReportScheduleFrequency(e.target.value)}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)",
                        background: isDarkMode ? "#0f172a" : "#ffffff",
                        color: isDarkMode ? "#f8fafc" : "#0f172a",
                        width: "100%",
                        boxSizing: "border-box",
                        cursor: "pointer"
                      }}
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </label>
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setDailyReportScheduleName("");
                      setDailyReportScheduleTime("09:00");
                      setDailyReportScheduleFrequency("daily");
                      setDailyReportScheduleEmail("");
                      setDailyReportScheduleSnapshot(null);
                      setEditingScheduleId(null);
                    }}
                    style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, cursor: "pointer", background: isDarkMode ? "rgba(255,255,255,0.08)" : "#f8fafc", color: isDarkMode ? "#f8fafc" : "#0f172a", fontWeight: 600 }}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={saveDailyReportSchedule}
                    disabled={dailyReportScheduleSaving}
                    style={{ flex: 1, padding: "11px 16px", border: 0, borderRadius: 9, cursor: dailyReportScheduleSaving ? "not-allowed" : "pointer", background: "#2563eb", color: "#fff", fontWeight: 600, opacity: dailyReportScheduleSaving ? 0.6 : 1 }}
                  >
                    {dailyReportScheduleSaving ? "Saving..." : editingScheduleId ? "Update Schedule" : "Save Schedule"}
                  </button>
                </div>

                {dailyReportScheduleMessage && (
                  <div style={{ padding: "10px 12px", borderRadius: 10, background: dailyReportScheduleMessage.includes("success") ? (isDarkMode ? "rgba(34, 197, 94, 0.16)" : "rgba(34, 197, 94, 0.1)") : (isDarkMode ? "rgba(248, 113, 113, 0.16)" : "rgba(248, 113, 113, 0.1)"), color: dailyReportScheduleMessage.includes("success") ? "#22c55e" : "#ef4444", fontSize: "13px", marginBottom: 16 }}>
                    {dailyReportScheduleMessage}
                  </div>
                )}

                <div style={{ borderTop: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)", paddingTop: 16 }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>Saved Schedules ({dailyReportSchedulesLoadError ? "—" : dailyReportSchedules.length})</h4>
                  {dailyReportSchedulesLoading ? (
                    <div style={{ textAlign: "center", padding: "16px", color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: 13 }}>Loading schedules...</div>
                  ) : dailyReportSchedulesLoadError ? (
                    <div role="alert" style={{ textAlign: "center", padding: "16px", color: "#b91c1c", fontSize: 13 }}>
                      {dailyReportSchedulesLoadError}{" "}
                      <button type="button" onClick={loadDailyReportSchedules}>Retry</button>
                    </div>
                  ) : dailyReportSchedules.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "16px", color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: 13 }}>No schedules yet. Create your first one above.</div>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {dailyReportSchedules.map((schedule) => (
                        <div key={schedule.id} style={{ padding: 12, borderRadius: 10, background: isDarkMode ? "rgba(30,41,59,0.6)" : "#f8fafc", border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{schedule.name}</div>
                            <div style={{ fontSize: 12, color: isDarkMode ? "#a8d4f5" : "#0369a1", marginTop: 4 }}>{schedule.time} • {schedule.frequency}</div>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => previewSavedDailyReport(schedule)}
                              style={{ padding: "6px 10px", borderRadius: 6, border: 0, background: "#0f766e", color: "white", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditSchedule(schedule)}
                              style={{ padding: "6px 10px", borderRadius: 6, border: 0, background: "#f59e0b", color: "white", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSchedule(schedule.id)}
                              style={{ padding: "6px 10px", borderRadius: 6, border: 0, background: "#ef4444", color: "white", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ borderTop: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(15,23,42,0.12)", marginTop: 18, paddingTop: 16 }}>
                  <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>Saved Schedule Mail Preview</h4>
                  {dailyReportSchedulePreviewLoading ? (
                    <div style={{ padding: 16, textAlign: "center", color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: 13 }}>Loading preview...</div>
                  ) : dailyReportSchedulePreviewData ? (
                    <div style={{ maxHeight: "42vh", overflowY: "auto", borderRadius: 12, background: "#f8fafc", border: isDarkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid #e2e8f0" }}>
                      <div dangerouslySetInnerHTML={{ __html: dailyReportSchedulePreviewHtml }} />
                    </div>
                  ) : (
                    <div style={{ padding: 16, color: isDarkMode ? "#cbd5e1" : "#64748b", fontSize: 13 }}>Click Preview on a saved schedule to view the email.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {dailyReportPreviewOpen && !isDailyReportPreviewRouteOpen && (
            <div
              className="admin-panel-modal-overlay"
              onClick={closeDailyReportPreview}
              style={isDailyReportPreviewRouteOpen
                ? { display: 'block', padding: 0 }
                : { position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.78)', backdropFilter: 'blur(20px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1600 }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: isDailyReportPreviewRouteOpen ? 'none' : 900,
                  maxHeight: isDailyReportPreviewRouteOpen ? 'none' : '88vh',
                  overflow: isDailyReportPreviewRouteOpen ? 'visible' : 'hidden',
                  background: isDarkMode ? 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' : 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
                  border: isDarkMode ? '1px solid rgba(100,200,255,0.15)' : '1px solid rgba(37,99,235,0.12)',
                  borderRadius: 28,
                  boxShadow: isDarkMode ? '0 40px 100px rgba(2,6,23,0.7), inset 0 1px 0 rgba(148,200,255,0.1)' : '0 32px 80px rgba(15,23,42,0.2), inset 0 1px 0 rgba(100,200,255,0.2)',
                  color: isDarkMode ? '#f8fafc' : '#0f172a'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '20px 28px', borderBottom: isDarkMode ? '1px solid rgba(100,163,255,0.1)' : '1px solid rgba(37,99,235,0.1)', background: isDarkMode ? 'linear-gradient(90deg, rgba(37,99,235,0.12), rgba(59,130,246,0.08))' : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(147,197,253,0.05))' }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: isDarkMode ? '#64b8ff' : '#2563eb', marginBottom: 4 }}>📊 Daily Report Summary</div>
                    <h3 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Website Analytics Preview</h3>
                  </div>
                  <button type="button" onClick={() => setDailyReportPreviewOpen(false)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)', border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(15,23,42,0.12)', borderRadius: '50%', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18, cursor: 'pointer', padding: '10px 10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s ease' }}>✕</button>
                </div>
                <div style={{ padding: '24px 28px', maxHeight: '72vh', overflowY: 'auto' }}>
                  {dailyReportPreviewLoading ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: isDarkMode ? '#a8d4f5' : '#0369a1' }}>
                      <div style={{ fontSize: 28, marginBottom: 12 }}>⏳</div>
                      <div style={{ fontWeight: 600, marginBottom: 6 }}>Loading real-time data...</div>
                      <div style={{ fontSize: 12, opacity: 0.7 }}>Fetching your website metrics</div>
                    </div>
                  ) : dailyReportPreviewError ? (
                    <div role="alert" style={{ padding: 18, borderRadius: 12, color: isDarkMode ? '#fecaca' : '#991b1b', background: isDarkMode ? 'rgba(127,29,29,0.25)' : '#fef2f2', border: isDarkMode ? '1px solid rgba(248,113,113,0.35)' : '1px solid #fecaca' }}>
                      {dailyReportPreviewError}
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'grid', gap: 18 }}>
                        {getDailyReportPreviewGroups().map((group) => (
                          <section key={group.key} style={{ display: 'grid', gap: 10 }}>
                            <h4 style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: isDarkMode ? 'rgba(30,41,59,0.82)' : '#eef4ff', color: isDarkMode ? '#dbeafe' : '#1e3a8a', fontSize: 14, fontWeight: 800 }}>{group.label}</h4>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 200px)', gap: 10 }}>
                        {group.rows.map((row) => {
                          return (
                            <div key={row.key} style={{ width: 200, minHeight: 200, boxSizing: 'border-box', padding: '12px 10px 10px', borderRadius: 14, background: isDarkMode ? 'linear-gradient(135deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))' : 'linear-gradient(135deg, rgba(37,99,235,0.08), rgba(14,165,233,0.04))', border: isDarkMode ? '1.5px solid rgba(96,165,250,0.3)' : '1.5px solid rgba(37,99,235,0.18)', boxShadow: isDarkMode ? '0 10px 18px rgba(2,6,23,0.22)' : '0 4px 12px rgba(15,23,42,0.08)', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: isDarkMode ? '#93c5fd' : '#2563eb', marginBottom: 2 }}>{row.label}</div>
                              {row.key === 'paymentFailedCount' && (DAILY_REPORT_PREVIEW_VALUES.paymentFailedCurrencyBreakdown || []).length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.paymentFailedCurrencyBreakdown.map((item) => <span key={item.currency}>{formatPaymentFailedCurrencyTotal(item)}</span>)}</div>}
                              {row.key === 'totalRevenueInr' && (DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown || []).length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.revenueCurrencyBreakdown.map((item) => <span key={item.currency || item.name}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                              {row.key === 'totalDiscountInr' && (DAILY_REPORT_PREVIEW_VALUES.discountCurrencyBreakdown || []).length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.discountCurrencyBreakdown.map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                              {row.key === 'totalEarningsInr' && (DAILY_REPORT_PREVIEW_VALUES.earningsCurrencyBreakdown || []).length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES.earningsCurrencyBreakdown.map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                              {row.key.match(/^(revenue|discount|earnings)(Last7Days|Last30Days|CurrentMonth|CurrentFy|Last365Days)$/) && (DAILY_REPORT_PREVIEW_VALUES[row.key] || []).length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 18, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.3 }}>{DAILY_REPORT_PREVIEW_VALUES[row.key].map((item) => <span key={item.currency}>{formatRevenueCurrencyTotal(item)}</span>)}</div>}
                              {row.key !== 'paymentFailedCount' && row.key !== 'totalRevenueInr' && row.key !== 'totalDiscountInr' && row.key !== 'totalEarningsInr' && !row.key.match(/^(revenue|discount|earnings)(Last7Days|Last30Days|CurrentMonth|CurrentFy|Last365Days)$/) && <div style={{ fontSize: 26, fontWeight: 800, color: isDarkMode ? '#e0f2fe' : '#1d4ed8', lineHeight: 1.15, wordBreak: 'break-word' }}>{DAILY_REPORT_PREVIEW_VALUES[row.key] || '—'}</div>}
                              {renderDailyReportBreakdowns(row.key)}
                              {false && <>
                              {row.key === 'liveAssets' && ((Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets.length > 0)) && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5, maxHeight: 110, overflowY: 'auto', paddingRight: 4 }}>
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginBottom: 2 }}>Collections:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.collectionLiveAssets.map((collection) => (
                                          <li key={collection.name}>{collection.name}: {Number(collection.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Categories:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.categoryLiveAssets.map((category) => (
                                          <li key={category.name}>{category.name}: {Number(category.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets) && DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Type:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.typeLiveAssets.map((type) => (
                                          <li key={type.name}>{type.name}: {Number(type.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                </div>
                              )}
                              {row.key === 'pendingAssets' && Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionPendingAssets) && DAILY_REPORT_PREVIEW_VALUES.collectionPendingAssets.length > 0 && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5, maxHeight: 110, overflowY: 'auto', paddingRight: 4 }}>
                                  <div style={{ fontWeight: 700, marginBottom: 2 }}>Collections:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                  {DAILY_REPORT_PREVIEW_VALUES.collectionPendingAssets.map((collection) => (
                                    <li key={collection.name}>{collection.name}: {Number(collection.count || 0).toLocaleString('en-US')}</li>
                                  ))}
                                  </ul>
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryPendingAssets) && DAILY_REPORT_PREVIEW_VALUES.categoryPendingAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Categories:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.categoryPendingAssets.map((category) => (
                                          <li key={category.name}>{category.name}: {Number(category.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typePendingAssets) && DAILY_REPORT_PREVIEW_VALUES.typePendingAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Type:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.typePendingAssets.map((type) => (
                                          <li key={type.name}>{type.name}: {Number(type.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                </div>
                              )}
                              {row.key === 'rejectedAssets' && Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionRejectedAssets) && DAILY_REPORT_PREVIEW_VALUES.collectionRejectedAssets.length > 0 && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5, maxHeight: 110, overflowY: 'auto', paddingRight: 4 }}>
                                  <div style={{ fontWeight: 700, marginBottom: 2 }}>Collections:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                  {DAILY_REPORT_PREVIEW_VALUES.collectionRejectedAssets.map((collection) => (
                                    <li key={collection.name}>{collection.name}: {Number(collection.count || 0).toLocaleString('en-US')}</li>
                                  ))}
                                  </ul>
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryRejectedAssets) && DAILY_REPORT_PREVIEW_VALUES.categoryRejectedAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Categories:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.categoryRejectedAssets.map((category) => (
                                          <li key={category.name}>{category.name}: {Number(category.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeRejectedAssets) && DAILY_REPORT_PREVIEW_VALUES.typeRejectedAssets.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Type:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.typeRejectedAssets.map((type) => (
                                          <li key={type.name}>{type.name}: {Number(type.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                </div>
                              )}
                              {row.key === 'deletedAssetsLast30Days' && Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionDeletedAssetsLast30Days) && DAILY_REPORT_PREVIEW_VALUES.collectionDeletedAssetsLast30Days.length > 0 && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5, maxHeight: 110, overflowY: 'auto', paddingRight: 4 }}>
                                  <div style={{ fontWeight: 700, marginBottom: 2 }}>Collections:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                  {DAILY_REPORT_PREVIEW_VALUES.collectionDeletedAssetsLast30Days.map((collection) => (
                                    <li key={collection.name}>{collection.name}: {Number(collection.count || 0).toLocaleString('en-US')}</li>
                                  ))}
                                  </ul>
                                  {DAILY_REPORT_PREVIEW_VALUES.categoryDeletedAssetsLast30Days.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Categories:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.categoryDeletedAssetsLast30Days.map((category) => (
                                          <li key={category.name}>{category.name}: {Number(category.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {DAILY_REPORT_PREVIEW_VALUES.typeDeletedAssetsLast30Days.length > 0 && (
                                    <>
                                      <div style={{ fontWeight: 700, marginTop: 8, marginBottom: 2 }}>Type:</div>
                                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                                        {DAILY_REPORT_PREVIEW_VALUES.typeDeletedAssetsLast30Days.map((type) => (
                                          <li key={type.name}>{type.name}: {Number(type.count || 0).toLocaleString('en-US')}</li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                </div>
                              )}
                              {row.key === 'totalUsers' && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  <div style={{ fontWeight: 700 }}>Users:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                    <li>Customers: {DAILY_REPORT_PREVIEW_VALUES.totalCustomers || '0'}</li>
                                    <li>Admins: {DAILY_REPORT_PREVIEW_VALUES.totalAdmins || '0'}</li>
                                    <li>Contributors: {DAILY_REPORT_PREVIEW_VALUES.totalContributors || '0'}</li>
                                    <li>Pending Users: {DAILY_REPORT_PREVIEW_VALUES.pendingUsers || '0'}</li>
                                    <li>Blocked Users: {DAILY_REPORT_PREVIEW_VALUES.blockedUsers || '0'}</li>
                                  </ul>
                                </div>
                              )}
                              {row.key === 'totalAssets' && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  <div style={{ fontWeight: 700 }}>Assets:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                    <li>Live Assets: {DAILY_REPORT_PREVIEW_VALUES.liveAssets || '0'}</li>
                                    <li>Pending Assets: {DAILY_REPORT_PREVIEW_VALUES.pendingAssets || '0'}</li>
                                    <li>Rejected Assets: {DAILY_REPORT_PREVIEW_VALUES.rejectedAssets || '0'}</li>
                                    <li>Deleted Assets (Last 30 Days): {DAILY_REPORT_PREVIEW_VALUES.deletedAssetsLast30Days || '0'}</li>
                                  </ul>
                                </div>
                              )}
                              {row.key === 'last24HoursDownloads' && ((Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads.length > 0)) && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads.length > 0 && <><div style={{ fontWeight: 700 }}>Collections:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.collectionLast24HoursDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads.length > 0 && <><div style={{ fontWeight: 700, marginTop: 8 }}>Categories:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.categoryLast24HoursDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads) && DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads.length > 0 && <><div style={{ fontWeight: 700, marginTop: 8 }}>Type:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.typeLast24HoursDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                </div>
                              )}
                              {row.key === 'totalDownloads' && ((Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads.length > 0) || (Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads.length > 0)) && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads.length > 0 && <><div style={{ fontWeight: 700 }}>Collections:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.collectionTotalDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads.length > 0 && <><div style={{ fontWeight: 700, marginTop: 8 }}>Categories:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.categoryTotalDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                  {Array.isArray(DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads) && DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads.length > 0 && <><div style={{ fontWeight: 700, marginTop: 8 }}>Type:</div><ul style={{ margin: 0, paddingLeft: 18 }}>{DAILY_REPORT_PREVIEW_VALUES.typeTotalDownloads.map((item) => <li key={item.name}>{item.name}: {Number(item.count || 0).toLocaleString('en-US')}</li>)}</ul></>}
                                </div>
                              )}
                              {row.key === 'totalContributors' && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  <div style={{ fontWeight: 700 }}>Contributor Status:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                    <li>Active: {DAILY_REPORT_PREVIEW_VALUES.activeContributors || '0'}</li>
                                    <li>Inactive: {DAILY_REPORT_PREVIEW_VALUES.inactiveContributors || '0'}</li>
                                    <li>Pending: {DAILY_REPORT_PREVIEW_VALUES.pendingContributors || '0'}</li>
                                    <li>Blocked: {DAILY_REPORT_PREVIEW_VALUES.blockedContributors || '0'}</li>
                                    <li>Deleted (Last 30 Days): {DAILY_REPORT_PREVIEW_VALUES.deletedContributorsLast30Days || '0'}</li>
                                  </ul>
                                </div>
                              )}
                              {row.key === 'totalCustomers' && (
                                <div style={{ margin: 10, color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 12, lineHeight: 1.5 }}>
                                  <div style={{ fontWeight: 700 }}>Customer Status:</div>
                                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                                    <li>Active: {DAILY_REPORT_PREVIEW_VALUES.activeCustomers || '0'}</li>
                                    <li>Inactive: {DAILY_REPORT_PREVIEW_VALUES.inactiveCustomers || '0'}</li>
                                    <li>Pending: {DAILY_REPORT_PREVIEW_VALUES.pendingCustomers || '0'}</li>
                                    <li>Blocked: {DAILY_REPORT_PREVIEW_VALUES.blockedCustomers || '0'}</li>
                                    <li>Deleted (Last 30 Days): {DAILY_REPORT_PREVIEW_VALUES.deletedCustomersLast30Days || '0'}</li>
                                  </ul>
                                </div>
                              )}
                              </>}
                            </div>
                          );
                        })}
                            </div>
                          </section>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                {dailyReportSmtpFormOpen && (
                  <div style={{ margin: '0 28px 16px', padding: 16, borderRadius: 14, background: isDarkMode ? 'rgba(15,23,42,0.72)' : '#f8fafc', border: isDarkMode ? '1px solid rgba(148,163,184,0.2)' : '1px solid #e2e8f0' }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: 15 }}>Daily Report SMTP Settings</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                      {[
                        ['sender_name', 'Sender name', 'text'],
                        ['sender_email', 'Sender email', 'email'],
                        ['smtp_host', 'SMTP host', 'text'],
                        ['smtp_port', 'SMTP port', 'number'],
                        ['smtp_user', 'SMTP username', 'text'],
                        ['smtp_pass', 'SMTP password', 'password']
                      ].map(([key, label, type]) => (
                        <label key={key} style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
                          {label}
                          <input
                            type={type}
                            value={dailyReportSmtpDraft[key] || ''}
                            onChange={(event) => setDailyReportSmtpDraft((previous) => ({ ...previous, [key]: event.target.value }))}
                            style={{ padding: '9px 10px', borderRadius: 8, border: isDarkMode ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1', background: isDarkMode ? '#0f172a' : '#fff', color: isDarkMode ? '#f8fafc' : '#0f172a' }}
                          />
                        </label>
                      ))}
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(dailyReportSmtpDraft.smtp_secure)}
                          onChange={(event) => setDailyReportSmtpDraft((previous) => ({ ...previous, smtp_secure: event.target.checked }))}
                        />
                        Use secure SMTP connection
                      </label>
                    </div>
                    {dailyReportSmtpMessage && <div role="status" style={{ marginTop: 10, color: dailyReportSmtpMessage.includes('successfully') || dailyReportSmtpMessage.includes('saved') ? '#16a34a' : '#b91c1c', fontSize: 12, fontWeight: 600 }}>{dailyReportSmtpMessage}</div>}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                      <button type="button" onClick={verifyDailyReportSmtpSettings} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#7c3aed', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Verify SMTP Settings</button>
                      <button type="button" onClick={saveDailyReportSmtpSettings} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#2563eb', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Save SMTP for Daily Reports</button>
                      <button type="button" onClick={() => { setDailyReportTestMailRecipient(''); setDailyReportTestMailOpen(true); }} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#0f766e', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Send Test Mail</button>
                      <button type="button" onClick={async () => { await saveDailyReportSmtpSettings(); setDailyReportSmtpFormOpen(false); setDailyReportPreviewOpen(false); setDailyReportSchedulingOpen(true); }} disabled={dailyReportSmtpSaving} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#7c3aed', color: '#fff', cursor: dailyReportSmtpSaving ? 'not-allowed' : 'pointer', fontWeight: 600 }}>Schedule Daily Report</button>
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '16px 28px', borderTop: isDarkMode ? '1px solid rgba(100,163,255,0.1)' : '1px solid rgba(37,99,235,0.1)', background: isDarkMode ? 'rgba(15,23,42,0.4)' : 'rgba(248,250,252,0.6)' }}>
                  <button type="button" onClick={openDailyReportSmtpForm} style={{ padding: '12px 18px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 600, transition: 'all 0.2s ease' }}>Report SMTP Settings</button>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button type="button" onClick={() => { setDailyReportPreviewOpen(false); setDailyReportSchedulingOpen(true); }} style={{ padding: '12px 18px', borderRadius: 10, border: 'none', background: '#0f766e', color: '#fff', cursor: 'pointer', fontWeight: 600, transition: 'all 0.2s ease' }}>Schedule new Daily Report</button>
                    <button type="button" onClick={() => setDailyReportPreviewOpen(false)} style={{ padding: '12px 24px', borderRadius: 10, border: 'none', background: isDarkMode ? 'rgba(148,163,184,0.14)' : '#e2e8f0', color: isDarkMode ? '#f8fafc' : '#0f172a', cursor: 'pointer', fontWeight: 600, transition: 'all 0.2s ease' }}>Close</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {otpSettingsModal && (
            <div
              className="admin-panel-modal-overlay"
              onClick={() => setOtpSettingsModal(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1400 }}
            >
              <div
                className="admin-panel-modal-panel"
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: 760,
                  background: isDarkMode ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))' : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))',
                  border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)',
                  borderRadius: 24,
                  overflow: 'hidden',
                  boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)'
                }}
              >
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '18px 22px',
                  background: isDarkMode ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))' : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))',
                  borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 0 6px rgba(56,189,248,0.16)' }} />
                    <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>{OTP_SETTINGS_MODAL_TITLES[otpSettingsModal] || 'OTP Settings'}</h3>
                  </div>
                  <button onClick={() => setOtpSettingsModal(null)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                </div>
                <div style={{ padding: 18, maxHeight: '88vh', overflow: 'auto', background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))' }}>
                  <div style={{ display: 'grid', gap: 14 }}>
                    {(otpSettingsModal === 'general' || otpSettingsModal === 'login' || otpSettingsModal === 'registration' || otpSettingsModal === 'recovery') && (
                      <>
                        {otpSettingsModal === 'general' && (
                          <>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>OTP sent to default user</span>
                              <input type="email" value={otpSettings.default_recipient} onChange={(e) => setOtpSettings((prev) => ({ ...prev, default_recipient: e.target.value }))} placeholder="Enter email address" style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>BCC recipient(s)</span>
                              <input type="text" value={otpSettings.bcc_recipients} onChange={(e) => setOtpSettings((prev) => ({ ...prev, bcc_recipients: e.target.value }))} placeholder="Enter BCC email addresses, separated by commas" style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>OTP valid timings (minutes)</span>
                              <input type="number" min="1" value={otpSettings.valid_minutes} onChange={(e) => setOtpSettings((prev) => ({ ...prev, valid_minutes: e.target.value ? Number(e.target.value) : "" }))} placeholder="Enter validity in minutes" style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            {otpSettingsSaved === false && (
                              <p style={{ margin: 0, color: isDarkMode ? '#94a3b8' : '#64748b', fontSize: 12 }}>
                                Example values are placeholders until you save your settings.
                              </p>
                            )}
                          </>
                        )}

                        {otpSettingsModal === 'login' && (
                          <>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Login OTP subject</span>
                              <input type="text" value={otpSettings.login_subject} onChange={(e) => setOtpSettings((prev) => ({ ...prev, login_subject: e.target.value }))} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Login OTP body</span>
                              <textarea value={otpSettings.login_body} onChange={(e) => setOtpSettings((prev) => ({ ...prev, login_body: e.target.value }))} rows={5} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc', resize: 'vertical' }} />
                            </label>
                          </>
                        )}

                        {otpSettingsModal === 'registration' && (
                          <>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Registration OTP subject</span>
                              <input type="text" value={otpSettings.registration_subject} onChange={(e) => setOtpSettings((prev) => ({ ...prev, registration_subject: e.target.value }))} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Registration OTP body</span>
                              <textarea value={otpSettings.registration_body} onChange={(e) => setOtpSettings((prev) => ({ ...prev, registration_body: e.target.value }))} rows={5} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc', resize: 'vertical' }} />
                            </label>
                          </>
                        )}

                        {otpSettingsModal === 'recovery' && (
                          <>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Forgot Password OTP subject</span>
                              <input type="text" value={otpSettings.recovery_subject} onChange={(e) => setOtpSettings((prev) => ({ ...prev, recovery_subject: e.target.value }))} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc' }} />
                            </label>
                            <label style={{ display: 'grid', gap: 6 }}>
                              <span style={{ fontWeight: 600 }}>Forgot Password OTP body</span>
                              <textarea value={otpSettings.recovery_body} onChange={(e) => setOtpSettings((prev) => ({ ...prev, recovery_body: e.target.value }))} rows={5} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #ccc', resize: 'vertical' }} />
                            </label>
                          </>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                          <button type="button" onClick={saveOtpSettings} disabled={otpSettingsSaving} style={{ background: '#43a047', color: 'white', border: 'none', padding: '10px 18px', borderRadius: 8, cursor: otpSettingsSaving ? 'not-allowed' : 'pointer', opacity: otpSettingsSaving ? 0.7 : 1 }}>
                            {otpSettingsSaving ? 'Saving...' : 'Save OTP Settings'}
                          </button>
                          {otpSettingsMessage ? <span style={{ color: otpSettingsMessage.toLowerCase().includes('failed') ? '#d32f2f' : '#2e7d32' }}>{otpSettingsMessage}</span> : null}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {taxModalOpen && (
            <div className="admin-panel-modal-overlay admin-panel-tax-settings-overlay" onClick={() => setTaxModalOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1300 }}>
              <div className="admin-panel-modal-panel admin-panel-tax-settings-panel" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 640, background: isDarkMode ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))' : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))', border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)', borderRadius: 24, overflow: 'hidden', boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 22px', background: isDarkMode ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))' : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))', borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 0 6px rgba(56,189,248,0.16)' }} />
                    <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>Tax Settings</h3>
                  </div>
                  <button onClick={() => setTaxModalOpen(false)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                </div>
                <div className="admin-panel-tax-settings-content" style={{ padding: 18, maxHeight: '88vh', overflow: 'auto', background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))' }}>
                  <div style={{ display: 'grid', gap: 14 }}>
                    <div style={{ display: 'grid', gap: 12 }}>
                    {taxSettings.map((tax, idx) => (
                      <div className="admin-panel-tax-settings-row" key={tax.id || idx} style={{ display: 'grid', gap: 10, padding: 12, borderRadius: 10, background: isDarkMode ? 'rgba(15,23,42,0.8)' : '#f1f5f9', border: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0' }}>
                        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <span>Enable</span>
                          <input type="checkbox" checked={tax.enabled} onChange={(e) => setTaxSettings((prev) => prev.map((t, i) => i === idx ? { ...t, enabled: e.target.checked } : t))} />
                        </label>
                        <label className="admin-panel-tax-settings-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Tax label</span>
                          <input className="admin-panel-tax-settings-control" type="text" value={tax.label} onChange={(e) => setTaxSettings((prev) => prev.map((t, i) => i === idx ? { ...t, label: e.target.value } : t))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                        </label>
                        <label className="admin-panel-tax-settings-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Type</span>
                          <select className="admin-panel-tax-settings-control" value={tax.type || 'percentage'} onChange={(e) => {
                            const nextType = e.target.value;
                            setTaxSettings((prev) => prev.map((t, i) => {
                              if (i !== idx) return t;
                              const currentValue = Number(
                                (t.type || 'percentage') === 'fixed'
                                  ? t.amount ?? t.rate ?? 0
                                  : t.rate ?? t.amount ?? 0
                              );
                              return {
                                ...t,
                                type: nextType,
                                rate: nextType === 'percentage' ? currentValue : 0,
                                amount: nextType === 'fixed' ? currentValue : 0,
                              };
                            }));
                          }} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }}>
                            <option value="percentage">Percentage</option>
                            <option value="fixed">Fixed amount</option>
                          </select>
                        </label>
                        <label className="admin-panel-tax-settings-field" style={{ display: 'grid', gap: 6 }}>
                          <span>{(tax.type || 'percentage') === 'fixed' ? 'Fixed amount' : 'Tax rate (%)'}</span>
                          <input className="admin-panel-tax-settings-control" type="number" step="0.01" min="0" max="100" value={(tax.type || 'percentage') === 'fixed' ? (tax.amount ?? tax.rate ?? 0) : (tax.rate ?? 0)} onChange={(e) => {
                            const numericValue = Number(e.target.value) || 0;
                            setTaxSettings((prev) => prev.map((t, i) => i === idx ? {
                              ...t,
                              ...(t.type === 'fixed' ? { amount: numericValue, rate: 0 } : { rate: numericValue, amount: 0 }),
                            } : t));
                          }} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} placeholder={((tax.type || 'percentage') === 'fixed') ? 'e.g., 5, 10' : 'e.g., 5, 10, 18'} />
                        </label>
                        {taxSettings.length > 1 && (
                          <button className="admin-panel-tax-settings-action" type="button" onClick={() => setTaxSettings((prev) => prev.filter((_, i) => i !== idx))} style={{ background: '#dc2626', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: 14 }}>Remove tax</button>
                        )}
                      </div>
                    ))}
                  </div>
                  <button className="admin-panel-tax-settings-action" type="button" onClick={() => setTaxSettings((prev) => [...prev, { enabled: true, type: 'percentage', rate: 0, amount: 0, label: `Tax ${prev.length + 1}`, id: Date.now() }])} style={{ background: '#16a34a', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer', fontWeight: 700 }}>Add another tax</button>
                  <button className="admin-panel-tax-settings-action" type="button" onClick={async () => { await savePricingSettings(); setTaxModalOpen(false); }} style={{ background: '#1976d2', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }}>Save Tax Settings</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {invoiceModalOpen && (
            <div className="admin-panel-modal-overlay admin-panel-invoice-template-overlay" onClick={() => setInvoiceModalOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1300 }}>
              <div className="admin-panel-modal-panel admin-panel-invoice-template-panel" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 760, background: isDarkMode ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))' : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))', border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)', borderRadius: 24, overflow: 'hidden', boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 22px', background: isDarkMode ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))' : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))', borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 0 6px rgba(56,189,248,0.16)' }} />
                    <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>Invoice Template</h3>
                  </div>
                  <button onClick={() => setInvoiceModalOpen(false)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                </div>
                <div className="admin-panel-invoice-template-content" style={{ padding: 18, maxHeight: '88vh', overflow: 'auto', background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))' }}>
                  <div style={{ display: 'grid', gap: 14 }}>
                    <label className="admin-panel-invoice-template-field" style={{ display: 'grid', gap: 6 }}>
                      <span>Invoice template</span>
                      <textarea className="admin-panel-invoice-template-textarea" rows={10} value={invoiceTemplate} onChange={(e) => setInvoiceTemplate(e.target.value)} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc', resize: 'vertical' }} />
                    </label>
                    <button className="admin-panel-invoice-template-action" type="button" onClick={() => setInvoiceModalOpen(false)} style={{ background: '#1976d2', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }}>Save Invoice Template</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {adminModal && (
            <div
              className={`admin-panel-modal-overlay${adminModal === 'pricing' ? ' admin-panel-pricing-settings-overlay' : ''}${adminModal === 'subscriptionPlanForm' ? ' admin-panel-subscription-plan-form-overlay' : ''}${adminModal === 'customSubscriptions' ? ' admin-panel-custom-subscriptions-overlay' : ''}`}
              onClick={() => setAdminModal(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', backdropFilter: 'blur(16px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 1300 }}
            >
              <div
                className={`admin-panel-modal-panel${adminModal === 'pricing' ? ' admin-panel-pricing-settings-panel' : ''}${adminModal === 'subscriptionPlanForm' ? ' admin-panel-subscription-plan-form-panel' : ''}${adminModal === 'customSubscriptions' ? ' admin-panel-custom-subscriptions-panel' : ''}`}
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: 1000,
                  background: isDarkMode
                    ? 'linear-gradient(135deg, rgba(15,23,42,0.98), rgba(30,41,59,0.97))'
                    : 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(248,250,252,0.97))',
                  border: isDarkMode ? '1px solid rgba(148,163,184,0.24)' : '1px solid rgba(15,23,42,0.08)',
                  borderRadius: 24,
                  overflow: 'hidden',
                  boxShadow: isDarkMode ? '0 30px 90px rgba(2,6,23,0.55)' : '0 24px 70px rgba(15,23,42,0.16)'
                }}
              >
                <div className={adminModal === 'customSubscriptions' ? 'admin-panel-custom-subscriptions-header' : undefined} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '18px 22px',
                  background: isDarkMode
                    ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(14,165,233,0.08))'
                    : 'linear-gradient(90deg, rgba(37,99,235,0.08), rgba(14,165,233,0.05))',
                  borderBottom: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid rgba(15,23,42,0.08)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 0 6px rgba(56,189,248,0.16)' }} />
                    <h3 style={{ margin: 0, color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 18 }}>{ADMIN_MODAL_TITLES[adminModal] || ''}</h3>
                  </div>
                  <button onClick={() => setAdminModal(null)} style={{ background: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)', border: isDarkMode ? '1px solid rgba(148,163,184,0.18)' : '1px solid rgba(15,23,42,0.08)', borderRadius: '999px', color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16, cursor: 'pointer', padding: '8px 11px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                </div>
                <div className={adminModal === 'pricing' ? 'admin-panel-pricing-settings-content' : adminModal === 'subscriptionPlanForm' ? 'admin-panel-subscription-plan-form-content' : adminModal === 'customSubscriptions' ? 'admin-panel-custom-subscriptions-content' : undefined} style={{ padding: 18, maxHeight: '88vh', overflow: 'auto', background: isDarkMode ? 'linear-gradient(180deg, rgba(2,6,23,0.88), rgba(15,23,42,0.92))' : 'linear-gradient(180deg, rgba(248,250,252,0.96), rgba(255,255,255,0.98))' }}>
                  {adminModal === 'pricing' && (
                    <div className="admin-pricing-settings" style={{ display: 'grid', gap: 14 }}>
                      <div className="admin-pricing-settings__auto-update" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '12px', borderRadius: '8px', background: isDarkMode ? 'rgba(59, 130, 246, 0.1)' : 'rgba(59, 130, 246, 0.05)', border: isDarkMode ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(59, 130, 246, 0.2)' }}>
                        <input
                          id="pricing-auto-update-exchange-rate"
                          type="checkbox"
                          checked={pricingSettings?.auto_update_exchange_rate || false}
                          onChange={(e) => setPricingSettings((prev) => ({ ...prev, auto_update_exchange_rate: e.target.checked }))}
                          style={{ cursor: 'pointer', width: 18, height: 18 }}
                        />
                        <div className="admin-pricing-settings__auto-update-copy">
                          <label htmlFor="pricing-auto-update-exchange-rate" style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontWeight: 600 }}>Auto-update exchange rates daily at 10 AM</label>
                          <p style={{ margin: '4px 0 0', color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: '0.85rem' }}>Enable automatic daily currency exchange rate updates</p>
                        </div>
                        <button
                          type="button"
                          className={`admin-pricing-settings__manual-update${currencyUpdateLoading ? ' is-loading' : ''}`}
                          onClick={manualUpdateCurrencyRates}
                          disabled={currencyUpdateLoading}
                          aria-label="Update currency rates now"
                          aria-busy={currencyUpdateLoading}
                          title="Update currency rates now"
                        >
                          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                            <path d="M20 7v5h-5M4 17v-5h5" />
                            <path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3" />
                          </svg>
                        </button>
                      </div>

                      <div className="admin-pricing-settings__intro" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div className="admin-pricing-settings__intro-copy">
                          <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>Set fixed pricing amounts for each currency.</p>
                          <p style={{ margin: '12px 0 0', color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: '0.9rem' }}>Fixed pricing amounts by currency. Custom currencies can be added and removed.</p>
                        </div>
                        <button
                          type="button"
                          onClick={addPricingCurrencyRow}
                          style={{ background: '#16a34a', color: 'white', border: 'none', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap', marginLeft: 12 }}
                        >
                          + Add Currency
                        </button>
                      </div>

                      <div style={{ display: 'grid', gap: 12 }}>
                        {pricingCurrencyRows.map((currencyRow, index) => {
                          const isDefaultCurrency = DEFAULT_PRICING_CURRENCY_CODES.includes(currencyRow.code.toUpperCase());
                          return (
                            <div className="admin-pricing-settings__currency-row" key={currencyRow.id || `${currencyRow.code}-${index}`} style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 10, background: isDarkMode ? 'rgba(15,23,42,0.8)' : '#f1f5f9', border: isDarkMode ? '1px solid rgba(148,163,184,0.16)' : '1px solid #e2e8f0' }}>
                              <div className="admin-pricing-settings__row-fields" style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                <label className="admin-pricing-settings__field" style={{ display: 'grid', gap: 6, flex: 1, minWidth: 160 }}>
                                  <span>Currency</span>
                                  <select
                                    className="admin-pricing-settings__currency-select"
                                    aria-label="Currency"
                                    value={currencyRow.code}
                                    onChange={(e) => setPricingCurrencyRows((prev) => prev.map((row) => row.id === currencyRow.id ? { ...row, code: e.target.value.toUpperCase() } : row))}
                                    style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc', minWidth: 110 }}
                                  >
                                    {getCurrencyOptionsForRow(currencyRow.id, currencyRow.code).map((currencyCode) => (
                                      <option key={currencyCode} value={currencyCode}>
                                        {currencyCode} — {PRICING_CURRENCY_LABELS[currencyCode] || currencyCode}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="admin-pricing-settings__field" style={{ display: 'grid', gap: 6, flex: 1, minWidth: 160 }}>
                                  <span>Amount</span>
                                  <div className="admin-pricing-settings__amount-field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <input
                                      className="admin-pricing-settings__amount-input"
                                      aria-label="Amount"
                                      type="number"
                                      value={currencyRow.amount ?? ''}
                                      onChange={(e) => setPricingCurrencyRows((prev) => prev.map((row) => row.id === currencyRow.id ? { ...row, amount: e.target.value } : row))}
                                      style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc', flex: 1 }}
                                    />
                                    {currencyRow.code !== 'INR' && (
                                      <span className="admin-pricing-settings__live-rate" style={{ fontSize: '0.9rem', color: isDarkMode ? '#94a3b8' : '#64748b', fontWeight: 500, whiteSpace: 'nowrap' }}>
                                        = ₹{pricingSettings?.liveRates && pricingSettings.liveRates[currencyRow.code] ? (Number(currencyRow.amount || 0) / Number(pricingSettings.liveRates[currencyRow.code])).toFixed(2) : (Number(currencyRow.amount || 0) * Number(pricingSettings?.inr_amount || 1)).toFixed(2)}
                                      </span>
                                    )}
                                  </div>
                                </label>
                              </div>
                              {!isDefaultCurrency && (
                                <button
                                  type="button"
                                  onClick={() => setPricingCurrencyRows((prev) => prev.filter((row) => row.id !== currencyRow.id))}
                                  style={{ background: '#dc2626', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', alignSelf: 'flex-start' }}
                                >
                                  Remove currency
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="admin-pricing-settings__actions" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" onClick={savePricingSettings} style={{ background: '#1976d2', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }} disabled={pricingLoading}>{pricingLoading ? 'Saving...' : 'Save pricing settings'}</button>
                        <button type="button" onClick={manualUpdateCurrencyRates} style={{ background: '#0891b2', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }} disabled={currencyUpdateLoading}>{currencyUpdateLoading ? 'Updating...' : 'Update Currency Rates'}</button>
                      </div>
                      {pricingMessage ? <p style={{ margin: 0, color: pricingMessage.includes('Failed') ? '#f44336' : '#4caf50' }}>{pricingMessage}</p> : null}
                    </div>
                  )}
                  {adminModal === 'freeAssets' && (
                    <div style={{ display: 'grid', gap: 14 }}>
                      <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>Configure free asset availability, download limits, badges, and visibility.</p>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Enable free assets</span>
                        <input type="checkbox" checked={freeAssetSettings?.enable_free_assets} onChange={(e) => setFreeAssetSettings((prev) => ({ ...prev, enable_free_assets: e.target.checked }))} />
                      </label>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Max free assets allowed</span>
                        <input type="number" value={freeAssetSettings?.max_free_assets_allowed || ''} onChange={(e) => setFreeAssetSettings((prev) => ({ ...prev, max_free_assets_allowed: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                      </label>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Free asset source</span>
                        <select value={freeAssetSettings?.free_asset_source || 'admin_only'} onChange={(e) => setFreeAssetSettings((prev) => ({ ...prev, free_asset_source: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }}>
                          <option value="admin_only">Admin only</option>
                          <option value="contributors">Contributors</option>
                          <option value="mixed">Mixed</option>
                        </select>
                      </label>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Show free badge</span>
                        <input type="checkbox" checked={freeAssetSettings?.show_free_badge} onChange={(e) => setFreeAssetSettings((prev) => ({ ...prev, show_free_badge: e.target.checked }))} />
                      </label>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Highlight free assets in search</span>
                        <input type="checkbox" checked={freeAssetSettings?.highlight_in_search} onChange={(e) => setFreeAssetSettings((prev) => ({ ...prev, highlight_in_search: e.target.checked }))} />
                      </label>
                      <button type="button" onClick={saveFreeAssetSettings} style={{ background: '#43a047', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }} disabled={freeAssetLoading}>{freeAssetLoading ? 'Saving...' : 'Save free asset settings'}</button>
                      {freeAssetMessage ? <p style={{ margin: 0, color: freeAssetMessage.includes('Failed') ? '#f44336' : '#4caf50' }}>{freeAssetMessage}</p> : null}
                    </div>
                  )}
                  {adminModal === 'subscriptionPlans' && (
                    <div style={{ display: 'grid', gap: 14 }}>
                      <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>Current subscription plans.</p>
                      <div style={{ display: 'grid', gap: 12 }}>
                        {subscriptionPlans.length > 0 ? subscriptionPlans.map((plan) => (
                          <div key={plan.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #ccc' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{plan.name}</strong>
                              {plan.recommended && <span style={{ background: '#f59e0b', color: '#fff', padding: '3px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>Most Popular</span>}
                            </div>
                            {plan.short_description ? <div style={{ marginTop: 8, whiteSpace: 'pre-line' }}>{plan.short_description}</div> : <div>No description</div>}
                            <div style={{ marginTop: 6, color: isDarkMode ? '#cbd5e1' : '#475569' }}>
                              {plan.pricing?.amount != null ? `${plan.pricing.amount} ${plan.pricing.currency || ''}`.trim() : 'Price not set'}
                              {' · '}{plan.active === false ? 'Inactive' : 'Active'}
                              {plan.recommended ? ' · Recommended' : ''}
                            </div>
                          </div>
                        )) : (
                          <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>No subscription plans found.</p>
                        )}
                      </div>
                    </div>
                  )}
                  {adminModal === 'subscriptionPlanForm' && (
                    <form className="admin-panel-subscription-plan-form" onSubmit={(event) => { event.preventDefault(); saveSubscriptionPlan(); }} style={{ display: 'grid', gap: 14 }}>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Plan Name</span>
                        <input type="text" value={planForm.name} onChange={(event) => setPlanForm((previous) => ({ ...previous, name: event.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} required />
                      </label>
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Description</span>
                        <textarea rows={5} value={planForm.short_description} onChange={(event) => setPlanForm((previous) => ({ ...previous, short_description: event.target.value }))} placeholder="Enter a custom description for this subscription plan" style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc', resize: 'vertical' }} />
                      </label>
                      <fieldset style={{ display: 'grid', gap: 10, border: '1px solid #cbd5e1', borderRadius: 8, padding: 12 }}>
                        <legend>Duration</legend>
                        {[
                          ['monthly', 'Monthly'],
                          ['3_months', '3 Months'],
                          ['6_months', '6 Months'],
                          ['1_year', '1 Year'],
                          ['limited', 'Limited time']
                        ].map(([value, label]) => (
                          <div key={value} style={{ display: 'grid', gap: 8 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <input type="checkbox" checked={Boolean(planForm.durations[value])} onChange={(event) => setPlanForm((previous) => ({
                                ...previous,
                                durations: { ...previous.durations, [value]: event.target.checked },
                                duration: value
                              }))} />
                              <span>{label}</span>
                            </label>
                            {planForm.durations[value] ? (
                              <div className="admin-panel-subscription-plan-prices" style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(getActivePlanCurrencies().length, 3)}, minmax(0, 1fr))`, gap: 8, paddingLeft: 26 }}>
                                {getActivePlanCurrencies().map((currency) => (
                                  <label key={currency} style={{ display: 'grid', gap: 4 }}>
                                    <span style={{ fontSize: 12, fontWeight: 700 }}>{currency}{currency === 'INR' ? ' (source)' : ''}</span>
                                    <input type="number" min="0" step="0.01" value={planCurrencyPrices[currency]?.[value] ?? ''} onChange={(event) => {
                                      const nextValue = event.target.value;
                                      setPlanCurrencyPrices((previous) => {
                                        const next = { ...previous, [currency]: { ...previous[currency], [value]: nextValue } };
                                        if (currency === 'INR') {
                                          getActivePlanCurrencies().filter((target) => target !== 'INR').forEach((target) => {
                                            next[target] = { ...next[target], [value]: convertPlanPriceFromInr(nextValue, target) };
                                          });
                                        }
                                        return next;
                                      });
                                      if (currency === getActivePlanCurrencies()[0]) {
                                        setPlanForm((previous) => ({ ...previous, durationPrices: { ...previous.durationPrices, [value]: nextValue } }));
                                      }
                                    }} style={{ minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '8px', borderRadius: '8px', border: '1px solid #ccc' }} required />
                                  </label>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ))}
                      </fieldset>
                      {planForm.durations.limited && (
                        <div className="admin-panel-subscription-plan-dates" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                          <label style={{ display: 'grid', gap: 6 }}>
                            <span>Start date</span>
                            <input type="date" value={planForm.startDate} onChange={(event) => setPlanForm((previous) => ({ ...previous, startDate: event.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} required />
                          </label>
                          <label style={{ display: 'grid', gap: 6 }}>
                            <span>End date</span>
                            <input type="date" value={planForm.endDate} min={planForm.startDate || undefined} onChange={(event) => setPlanForm((previous) => ({ ...previous, endDate: event.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} required />
                          </label>
                        </div>
                      )}
                      <label style={{ display: 'grid', gap: 6 }}>
                        <span>Downloads</span>
                        <input type="number" min="0" step="1" value={planForm.downloads} onChange={(event) => setPlanForm((previous) => ({ ...previous, downloads: event.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} required />
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" checked={planForm.active} onChange={(event) => setPlanForm((previous) => ({ ...previous, active: event.target.checked }))} />
                        <span>Active plan</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" checked={planForm.recommended} onChange={(event) => setPlanForm((previous) => ({ ...previous, recommended: event.target.checked }))} />
                        <span>Recommended</span>
                      </label>
                      {planForm.active && <p style={{ margin: 0, color: isDarkMode ? '#fbbf24' : '#b45309' }}>Active plans appear first and are highlighted as Most Popular.</p>}
                      <button type="submit" style={{ background: '#9c27b0', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }}>Save Subscription Plan</button>
                      {subscriptionMessage ? <p style={{ margin: 0, color: subscriptionMessage.includes('required') || subscriptionMessage.includes('must') ? '#f44336' : '#4caf50' }}>{subscriptionMessage}</p> : null}
                    </form>
                  )}
                  {adminModal === 'subscriptionSubscribers' && (
                    <div style={{ display: 'grid', gap: 12 }}>
                      <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>Customers with subscription records.</p>
                      {subscriptionSubscribers.length > 0 ? subscriptionSubscribers.map((subscriber) => (
                        <div key={subscriber.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #ccc' }}>
                          <strong>{subscriber.customer_name || 'Unnamed customer'}</strong>
                          <div>{subscriber.customer_email || 'No email'}</div>
                          <div style={{ marginTop: 6, color: isDarkMode ? '#cbd5e1' : '#475569' }}>
                            {subscriber.base_plan || 'Plan not specified'}
                            {' · '}{subscriber.status || 'Unknown status'}
                          </div>
                        </div>
                      )) : (
                        <p style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>No subscribed customers found.</p>
                      )}
                    </div>
                  )}
                  {adminModal === 'customSubscriptions' && (
                    <div className="admin-panel-custom-subscriptions-body" style={{ display: 'grid', gap: 14 }}>
                      <p className="admin-panel-custom-subscriptions-intro" style={{ margin: 0, color: isDarkMode ? '#cbd5e1' : '#475569' }}>Create or review custom subscription requests for customers.</p>
                      <div className="admin-panel-custom-subscriptions-list" style={{ display: 'grid', gap: 12 }}>
                        {customSubscriptions.map((sub) => (
                          <div className="admin-panel-custom-subscriptions-card" key={sub.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #ccc', background: isDarkMode ? '#111827' : '#ffffff' }}>
                            <div className="admin-panel-custom-subscriptions-card-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                              <div className="admin-panel-custom-subscriptions-customer">
                                <strong>{sub.customer_name || 'Unnamed customer'}</strong>
                                <div style={{ color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: '0.95rem' }}>{sub.customer_email || 'No email'}</div>
                              </div>
                              <div className="admin-panel-custom-subscriptions-status" data-status={String(sub.status || 'unknown').toLowerCase()} style={{ color: isDarkMode ? '#a5b4fc' : '#1e40af' }}>{sub.status || 'unknown'}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="admin-panel-custom-subscriptions-form" style={{ display: 'grid', gap: 10 }}>
                        <label className="admin-panel-custom-subscriptions-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Customer name</span>
                          <input type="text" value={customSubscriptionForm.customer_name} onChange={(e) => setCustomSubscriptionForm((prev) => ({ ...prev, customer_name: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                        </label>
                        <label className="admin-panel-custom-subscriptions-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Customer email</span>
                          <input type="email" value={customSubscriptionForm.customer_email} onChange={(e) => setCustomSubscriptionForm((prev) => ({ ...prev, customer_email: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                        </label>
                        <label className="admin-panel-custom-subscriptions-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Base plan</span>
                          <input type="text" value={customSubscriptionForm.base_plan} onChange={(e) => setCustomSubscriptionForm((prev) => ({ ...prev, base_plan: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                        </label>
                        <label className="admin-panel-custom-subscriptions-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Custom pricing</span>
                          <input type="number" value={customSubscriptionForm.custom_pricing} onChange={(e) => setCustomSubscriptionForm((prev) => ({ ...prev, custom_pricing: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }} />
                        </label>
                        <label className="admin-panel-custom-subscriptions-field" style={{ display: 'grid', gap: 6 }}>
                          <span>Status</span>
                          <select value={customSubscriptionForm.status} onChange={(e) => setCustomSubscriptionForm((prev) => ({ ...prev, status: e.target.value }))} style={{ padding: '10px', borderRadius: '8px', border: '1px solid #ccc' }}>
                            <option value="active">Active</option>
                            <option value="pending">Pending</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </label>
                        <button className="admin-panel-custom-subscriptions-submit" type="button" onClick={saveCustomSubscription} style={{ background: '#f57c00', color: 'white', border: 'none', padding: '10px 14px', borderRadius: '10px', cursor: 'pointer' }}>Create custom subscription</button>
                        {customSubscriptionMessage ? <p className="admin-panel-custom-subscriptions-message" data-state={customSubscriptionMessage.includes('Failed') ? 'error' : 'success'} style={{ margin: 0, color: customSubscriptionMessage.includes('Failed') ? '#f44336' : '#4caf50' }}>{customSubscriptionMessage}</p> : null}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Category Modal */}
          {viewingCategoryId && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1150
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "hidden"
                }}
              >
                <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee" }}>
                  <h3 style={{ margin: 0 }}>Category Details</h3>
                </div>
                <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                  <p style={{ margin: 0 }}>
                    <strong>Name:</strong> {visibleCategories.find(c => c.id === viewingCategoryId)?.name || "Unnamed"}
                  </p>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => {
                        startEditingCategory(visibleCategories.find(c => c.id === viewingCategoryId));
                        setViewingCategoryId(null);
                      }}
                      style={{
                        background: "#1976d2",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Modify
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteCategory(viewingCategoryId);
                        setViewingCategoryId(null);
                      }}
                      style={{
                        background: "#e53935",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingCategoryId(null)}
                      style={{
                        background: "#757575",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Collection Modal */}
          {viewingCollectionId && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1150
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "hidden"
                }}
              >
                <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee" }}>
                  <h3 style={{ margin: 0 }}>Collection Details</h3>
                </div>
                <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                  <p style={{ margin: 0 }}>
                    <strong>Name:</strong> {visibleCollections.find(c => c.id === viewingCollectionId)?.name || "Unnamed"}
                  </p>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => {
                        startEditingCollection(visibleCollections.find(c => c.id === viewingCollectionId));
                        setViewingCollectionId(null);
                      }}
                      style={{
                        background: "#1976d2",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Modify
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteCollection(viewingCollectionId);
                        setViewingCollectionId(null);
                      }}
                      style={{
                        background: "#e53935",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingCollectionId(null)}
                      style={{
                        background: "#757575",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Category Grid Modal */}
          {showCategoryGrid && (
            <div
              className="category-grid-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-grid-title"
              onClick={() => setShowCategoryGrid(false)}
            >
              <div
                className="category-grid-modal"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="category-grid-header">
                  <h3 id="category-grid-title">Categories</h3>
                  <button
                    type="button"
                    className="category-grid-icon-close"
                    aria-label="Close categories"
                    onClick={() => setShowCategoryGrid(false)}
                  >
                    ×
                  </button>
                </div>
                <div className="category-grid-content">
                  {visibleCategories.length === 0 ? (
                    <div className="category-grid-empty">
                      No categories yet. Add one using the form above.
                    </div>
                  ) : (
                    <div className="category-grid-list">
                      {visibleCategories.map((categoryItem) => (
                        <div
                          className="category-grid-card"
                          key={categoryItem.id}
                        >
                          <span className="category-grid-card-name">{categoryItem.name || "Unnamed category"}</span>
                          <div className="category-grid-actions">
                            <button
                              type="button"
                              className="category-grid-action category-grid-action--edit"
                              onClick={() => {
                                setEditingCategoryInModal(categoryItem.id);
                                setEditingCategoryNameInModal(categoryItem.name || "");
                              }}
                            >
                              Modify
                            </button>
                            <button
                              type="button"
                              className="category-grid-action category-grid-action--delete"
                              onClick={() => {
                                deleteCategory(categoryItem.id);
                                setShowCategoryGrid(false);
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="category-grid-footer">
                  <button
                    type="button"
                    className="category-grid-footer-close"
                    onClick={() => setShowCategoryGrid(false)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Collection Grid Modal */}
          {showCollectionGrid && (
            <div
              className="admin-collections-overlay"
              role="dialog"
              aria-modal="true"
              aria-labelledby="collection-grid-title"
              onClick={() => setShowCollectionGrid(false)}
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1150
              }}
            >
              <div
                className="admin-collections-dialog"
                onClick={(event) => event.stopPropagation()}
                style={{
                  width: "90%",
                  maxWidth: "1000px",
                  maxHeight: "80vh",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "auto",
                  display: "flex",
                  flexDirection: "column"
                }}
              >
                <div className="admin-collections-dialog-header" style={{ padding: "18px 20px", borderBottom: "1px solid #eee", position: "sticky", top: 0, background: "inherit", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div className="admin-collections-dialog-heading">
                    <span className="admin-collections-dialog-kicker">ASSET LIBRARY</span>
                    <h3 id="collection-grid-title">Collections</h3>
                    <p>Manage your active collections</p>
                  </div>
                  <button
                    type="button"
                    className="admin-collections-close"
                    aria-label="Close collections"
                    onClick={() => setShowCollectionGrid(false)}
                    style={{ background: "transparent", border: "none", fontSize: "1.4rem", lineHeight: 1, cursor: "pointer", color: "inherit" }}
                  >
                    X
                  </button>
                </div>
                <div className="admin-collections-dialog-body" style={{ padding: "20px", flex: 1 }}>
                  <div className="admin-collections-grid" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px" }}>
                    {visibleCollections.length === 0 ? (
                      <span className="admin-collections-empty" style={{ color: "#777" }}>No active collections yet.</span>
                    ) : (
                      visibleCollections.map((collectionItem) => (
                        <div
                          key={collectionItem.id}
                          className="admin-collections-grid-item"
                          style={{
                            padding: "14px",
                            borderRadius: "12px",
                            border: "1px solid #ddd",
                            background: "inherit",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "10px",
                            color: "inherit",
                            textAlign: "center",
                            minHeight: "100px"
                          }}
                        >
                          <div className="admin-collections-grid-copy" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                            <span className="admin-collections-name" style={{ color: "inherit", fontWeight: 600, fontSize: "0.95rem" }}>{collectionItem.name || "Unnamed collection"}</span>
                            <span className="admin-collections-stat" style={{ color: "#64748b", fontSize: "0.8rem" }}>{Number(collectionItem.asset_count || 0)} total asset{Number(collectionItem.asset_count || 0) === 1 ? "" : "s"}</span>
                            <span className="admin-collections-stat admin-collections-stat--live" style={{ color: "#64748b", fontSize: "0.8rem" }}>{Number(collectionItem.live_asset_count || 0)} live asset{Number(collectionItem.live_asset_count || 0) === 1 ? "" : "s"}</span>
                          </div>
                          <div className="admin-collections-grid-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                            <button
                              type="button"
                              className="admin-collections-action admin-collections-action--modify"
                              onClick={() => {
                                setEditingCollectionInModal(collectionItem.id);
                                setEditingCollectionNameInModal(collectionItem.name || "");
                              }}
                              style={{
                                background: "#1976d2",
                                color: "white",
                                border: "none",
                                padding: "8px 16px",
                                borderRadius: "8px",
                                cursor: "pointer",
                                fontSize: "0.9rem"
                              }}
                            >
                              Modify
                            </button>
                            <button
                              type="button"
                              className="admin-collections-action admin-collections-action--delete"
                              onClick={() => {
                                deleteCollection(collectionItem.id);
                                setShowCollectionGrid(false);
                              }}
                              style={{
                                background: "#e53935",
                                color: "white",
                                border: "none",
                                padding: "8px 16px",
                                borderRadius: "8px",
                                cursor: "pointer",
                                fontSize: "0.9rem"
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="admin-collections-dialog-footer" style={{ padding: "18px 20px", borderTop: "1px solid #eee", textAlign: "right", background: "inherit" }}>
                  <button
                    type="button"
                    className="admin-collections-footer-close"
                    onClick={() => setShowCollectionGrid(false)}
                    style={{
                      background: "#757575",
                      color: "white",
                      border: "none",
                      padding: "10px 18px",
                      borderRadius: "8px",
                      cursor: "pointer"
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Edit Category Modal */}
          {editingCategoryInModal && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-category-title"
              onClick={() => {
                setEditingCategoryInModal(null);
                setEditingCategoryNameInModal("");
              }}
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1160
              }}
            >
              <div
                className="admin-panel-modal-panel"
                onClick={(event) => event.stopPropagation()}
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "hidden"
                }}
              >
                <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <h3 id="edit-category-title" style={{ margin: 0 }}>Edit Category</h3>
                  <button
                    type="button"
                    aria-label="Close edit category"
                    onClick={() => {
                      setEditingCategoryInModal(null);
                      setEditingCategoryNameInModal("");
                    }}
                    style={{ background: "transparent", border: "none", fontSize: "1.4rem", lineHeight: 1, cursor: "pointer", color: "inherit" }}
                  >
                    X
                  </button>
                </div>
                <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "0.9rem", color: "inherit", fontWeight: 500 }}>Category Name</span>
                    <input
                      type="text"
                      value={editingCategoryNameInModal}
                      onChange={(e) => setEditingCategoryNameInModal(e.target.value)}
                      style={{
                        padding: "10px",
                        borderRadius: "8px",
                        border: "1px solid #ccc",
                        fontSize: "1rem"
                      }}
                    />
                  </label>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={async () => {
                        const trimmedName = editingCategoryNameInModal.trim();
                        if (!trimmedName) return;

                        try {
                          const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
                          const res = await axios.put(
                            `${API_BASE_URL}/admin/categories/${editingCategoryInModal}`,
                            { name: trimmedName },
                            {
                              headers: { Authorization: `Bearer ${token}` }
                            }
                          );
                          setCategories((prev) => {
                            const nextCategories = prev.map((categoryItem) => (categoryItem.id === editingCategoryInModal ? res.data : categoryItem));
                            persistCategories(nextCategories);
                            return nextCategories;
                          });
                          if (typeof window !== "undefined") {
                            window.dispatchEvent(new Event("asset-categories-updated"));
                          }
                          toast.success("Category saved successfully.");
                          setEditingCategoryInModal(null);
                          setEditingCategoryNameInModal("");
                        } catch (err) {
                          console.error(err);
                        }
                      }}
                      style={{
                        background: "#43a047",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryInModal(null);
                        setEditingCategoryNameInModal("");
                      }}
                      style={{
                        background: "#757575",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Edit Collection Modal */}
          {editingCollectionInModal && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1160
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "hidden"
                }}
              >
                <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee" }}>
                  <h3 style={{ margin: 0 }}>Edit Collection</h3>
                </div>
                <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "0.9rem", color: "#333", fontWeight: 500 }}>Collection Name</span>
                    <input
                      type="text"
                      value={editingCollectionNameInModal}
                      onChange={(e) => setEditingCollectionNameInModal(e.target.value)}
                      style={{
                        padding: "10px",
                        borderRadius: "8px",
                        border: "1px solid #ccc",
                        fontSize: "1rem"
                      }}
                    />
                  </label>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={async () => {
                        const trimmedName = editingCollectionNameInModal.trim();
                        if (!trimmedName) return;

                        try {
                          const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
                          const res = await axios.put(
                            `${API_BASE_URL}/admin/collections/${editingCollectionInModal}`,
                            { name: trimmedName },
                            {
                              headers: { Authorization: `Bearer ${token}` }
                            }
                          );
                          setCollections((prev) => {
                            const nextCollections = prev.map((collectionItem) => (
                              collectionItem.id === editingCollectionInModal
                                ? { ...collectionItem, ...res.data }
                                : collectionItem
                            ));
                            persistCollections(nextCollections);
                            return nextCollections;
                          });
                          if (typeof window !== "undefined") {
                            window.dispatchEvent(new Event("asset-collections-updated"));
                            window.dispatchEvent(new Event("asset-refresh"));
                            window.dispatchEvent(new Event("asset-updated"));
                            window.dispatchEvent(new Event("home-assets-refresh"));
                          }
                          if (tabParam === "live-assets") {
                            await fetchApprovedImages();
                          }
                          setEditingCollectionInModal(null);
                          setEditingCollectionNameInModal("");
                          toast.success("Collection saved successfully.");
                        } catch (err) {
                          console.error(err);
                        }
                      }}
                      style={{
                        background: "#43a047",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCollectionInModal(null);
                        setEditingCollectionNameInModal("");
                      }}
                      style={{
                        background: "#757575",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        </>
      ) : (
        <>
          {isLiveAssetsTab && (
            <>
              <div
                className={`admin-live-assets-header${isDarkMode ? " admin-live-assets-header--dark" : ""}`}
                style={{
                  marginBottom: "20px",
                  padding: "20px",
                  borderRadius: "12px",
                  border: isDarkMode ? "1px solid rgba(148,163,184,0.25)" : "1px solid #ddd",
                  background: isDarkMode ? "#0f172a" : "#fafafa",
                  color: isDarkMode ? "#f5f5f5" : "#111827",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start"
                }}
              >
                <div>
                  <h3>Live Assets</h3>
                  <p style={{ color: isDarkMode ? "#cbd5e1" : "#555", marginTop: "-4px" }}>Manage currently approved assets that are visible on the site.</p>
                </div>
                <div className="admin-live-assets-header__actions" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "8px" }}>
                  <div className="admin-live-assets-header__buttons" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                    {bulkSelectionControls}
                    {bulkAssetSelectionToggle}
                    {bulkSelectionCount}
                    <button
                      type="button"
                      onClick={exportLiveAssetsCsv}
                      disabled={images.length === 0}
                      style={{ borderRadius: "16px", border: "none", background: "#1976d2", color: "white", padding: "10px 14px", cursor: images.length === 0 ? "not-allowed" : "pointer" }}
                    >
                      Export CSV
                    </button>
                  </div>
                  <div style={{ color: isDarkMode ? "#cbd5e1" : "#555", fontSize: "0.9rem" }}>{liveAssetsExportStatus}</div>
                </div>
              </div>
              {liveAssetsLoading && <p role="status">Loading live assets…</p>}
              {liveAssetsError && (
                <div role="alert" style={{ color: "#dc2626" }}>
                  <p>{liveAssetsError}</p>
                  <button type="button" onClick={fetchApprovedImages} disabled={liveAssetsLoading}>Retry</button>
                </div>
              )}
              <div
                className={`admin-live-assets-filters${isDarkMode ? " admin-live-assets-filters--dark" : ""}`}
                aria-hidden={isEditing}
                style={{
                  marginBottom: "18px",
                  padding: "18px",
                  borderRadius: "12px",
                  border: isDarkMode ? "1px solid rgba(148,163,184,0.25)" : "1px solid #ddd",
                  background: isDarkMode ? "#1f2937" : "#fff",
                  color: isDarkMode ? "#f5f5f5" : "#111827",
                  display: "grid",
                  gridTemplateColumns: "2fr 1fr 1fr 1fr auto",
                  gap: "12px",
                  alignItems: "end"
                }}
              >
                <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={{ fontSize: "0.9rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Search Assets</span>
                  <input
                    type="text"
                    placeholder="Search title, collection, category, keywords"
                    value={liveSearchQuery}
                    onChange={(e) => setLiveSearchQuery(e.target.value)}
                    style={{ padding: "10px", borderRadius: "8px", border: isDarkMode ? "1px solid #4b5563" : "1px solid #ccc", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#111827", width: "100%" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={{ fontSize: "0.9rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Category</span>
                  <select
                    value={liveCategoryFilter}
                    onChange={(e) => setLiveCategoryFilter(e.target.value)}
                    style={{ padding: "10px", borderRadius: "8px", border: isDarkMode ? "1px solid #4b5563" : "1px solid #ccc", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#111827", width: "100%" }}
                  >
                    <option value="">All Categories</option>
                    {visibleCategories.map((categoryItem) => (
                      <option key={categoryItem.id} value={categoryItem.name}>{categoryItem.name}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span aria-hidden="true" style={{ fontSize: "0.9rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Collection</span>
                  <select
                    aria-label="Live assets filter"
                    value={liveCollectionFilter}
                    onChange={(e) => setLiveCollectionFilter(e.target.value)}
                    style={{ padding: "10px", borderRadius: "8px", border: isDarkMode ? "1px solid #4b5563" : "1px solid #ccc", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#111827", width: "100%" }}
                  >
                    <option value="">All Collections</option>
                    {visibleCollections.map((collectionItem) => (
                      <option key={collectionItem.id} value={collectionItem.name}>{collectionItem.name}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={{ fontSize: "0.9rem", color: isDarkMode ? "#e2e8f0" : "#333", fontWeight: 600 }}>Type</span>
                  <select
                    value={liveTypeFilter}
                    onChange={(e) => setLiveTypeFilter(e.target.value)}
                    style={{ padding: "10px", borderRadius: "8px", border: isDarkMode ? "1px solid #4b5563" : "1px solid #ccc", background: isDarkMode ? "#111827" : "#fff", color: isDarkMode ? "#f8fafc" : "#111827", width: "100%" }}
                  >
                    <option value="">All Types</option>
                    {liveTypeOptions.map((typeOption) => (
                      <option key={typeOption} value={typeOption}>{typeOption}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLiveSearchQuery("");
                    setLiveCategoryFilter("");
                    setLiveCollectionFilter("");
                    setLiveTypeFilter("");
                  }}
                  style={{
                    background: "#5c6bc0",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "12px 18px",
                    cursor: "pointer",
                    width: "100%"
                  }}
                >
                  Clear
                </button>
              </div>
            </>
          )}

          <div
            className={
              isPendingAssetsView
                ? "admin-pending-assets-grid"
                : isRejectedAssetsView
                  ? "admin-rejected-assets-grid"
                  : isApprovedAssetsView
                    ? "admin-approved-assets-grid"
                    : isAllAssetsView
                      ? "admin-all-assets-grid"
                      : isReviewedAssetsView
                        ? "admin-reviewed-assets-grid"
                        : isLiveAssetsTab
                          ? `admin-live-assets-grid${isDarkMode ? " admin-live-assets-grid--dark" : ""}`
                          : undefined
            }
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: "12px",
              marginTop: "20px"
            }}
          >
            {renderedImages.map((image) => (
              <div
                className={
                  isPendingAssetsView
                    ? `admin-pending-assets-card${isDarkMode ? " admin-pending-assets-card--dark" : ""}`
                    : isRejectedAssetsView
                      ? `admin-rejected-assets-card${isDarkMode ? " admin-rejected-assets-card--dark" : ""}`
                      : isApprovedAssetsView
                        ? `admin-approved-assets-card${isDarkMode ? " admin-approved-assets-card--dark" : ""}`
                        : isAllAssetsView
                          ? `admin-all-assets-card${isDarkMode ? " admin-all-assets-card--dark" : ""}`
                          : isReviewedAssetsView
                            ? `admin-reviewed-assets-card${isDarkMode ? " admin-reviewed-assets-card--dark" : ""}`
                            : isLiveAssetsTab
                              ? `admin-live-assets-card${isDarkMode ? " admin-live-assets-card--dark" : ""}`
                              : undefined
                }
                key={image.id}
                style={{
                  border: isDarkMode ? "1px solid rgba(148, 163, 184, 0.25)" : "1px solid #ddd",
                  padding: "12px",
                  borderRadius: "8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  background: isDarkMode ? "#1f2937" : "#fff",
                  color: isDarkMode ? "#f5f5f5" : "#111827",
                  position: "relative"
                }}
              >
                {isBulkAssetSelectionView && isLiveAssetSelectionMode && (
                  <label
                    style={{
                      position: "absolute",
                      top: "12px",
                      right: "12px",
                      zIndex: 2,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "30px",
                      height: "30px",
                      borderRadius: "6px",
                      background: isDarkMode ? "rgba(15, 23, 42, 0.9)" : "rgba(255, 255, 255, 0.92)",
                      boxShadow: "0 1px 4px rgba(0, 0, 0, 0.25)",
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${image.title || image.filename || "asset"}`}
                      checked={selectedLiveAssetIds.has(String(image.id))}
                      onChange={(event) => {
                        const assetId = String(image.id);
                        setSelectedLiveAssetIds((previous) => {
                          const next = new Set(previous);
                          if (event.target.checked) next.add(assetId);
                          else next.delete(assetId);
                          return next;
                        });
                      }}
                    />
                  </label>
                )}
                {isAssetCurrentlyLive(image) && (
                  <div
                    style={{
                      position: "absolute",
                      top: "10px",
                      left: "10px",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "6px 10px",
                      borderRadius: "999px",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#fff",
                      background: "linear-gradient(135deg, #d7263d 0%, #a61b2d 100%)",
                      boxShadow: "0 8px 18px rgba(168, 27, 45, 0.25)",
                      border: "1px solid rgba(255,255,255,0.28)",
                      animation: "admin-live-badge-glow 1.8s ease-in-out infinite",
                      transformOrigin: "left center",
                      zIndex: 1
                    }}
                  >
                    Live
                  </div>
                )}
                {isLiveAssetsTab || hasUpcomingSchedule(image) ? (
                  <div className={[
                    isLiveAssetsTab ? "admin-live-assets-thumbnail" : "",
                    hasUpcomingSchedule(image) ? "admin-upcoming-thumbnail" : ""
                  ].filter(Boolean).join(" ")}>
                    <AdminAssetThumbnail image={image} isDarkMode={isDarkMode} />
                    {hasUpcomingSchedule(image) && <UpcomingAssetRibbons image={image} />}
                  </div>
                ) : (
                  <AdminAssetThumbnail image={image} isDarkMode={isDarkMode} />
                )}
                {statusFilter === "reviewed" && (
                  <div
                    className={isReviewedAssetsView ? "admin-reviewed-assets-card__status" : undefined}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: String(image.status || "").toLowerCase() === "approved"
                        ? (isDarkMode ? "rgba(34, 197, 94, 0.14)" : "#ecfdf5")
                        : (isDarkMode ? "rgba(239, 68, 68, 0.14)" : "#fef2f2"),
                      color: String(image.status || "").toLowerCase() === "approved"
                        ? (isDarkMode ? "#86efac" : "#166534")
                        : (isDarkMode ? "#fca5a5" : "#991b1b")
                    }}
                  >
                    <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>
                      Status: {String(image.status || "").toLowerCase() === "approved" ? "Approved" : "Rejected"}
                    </span>
                    <span style={{ fontSize: "0.8rem" }}>
                      {String(image.status || "").toLowerCase() === "approved" ? "Approved" : "Rejected"} on: {formatAssetReviewDate(image.reviewed_at || image.updated_at || image.created_at)}
                    </span>
                  </div>
                )}
                <p style={{ margin: "0", fontSize: "0.85rem", color: isDarkMode ? "#cbd5e1" : "#555" }}>Title: {image.title}</p>
                <p style={{ margin: "0", fontSize: "0.85rem", color: isDarkMode ? "#cbd5e1" : "#555" }}>Collection: {image.collection || "-"}</p>
                <p style={{ margin: "0", fontSize: "0.85rem", color: isDarkMode ? "#cbd5e1" : "#555" }}>File Type: {image.extension ? String(image.extension).replace(/^\./, "").toUpperCase() : "-"}</p>
                <p style={{ margin: "0", fontSize: "0.85rem", color: isDarkMode ? "#cbd5e1" : "#555" }}>Asset Type: {image.type || "-"}</p>
                <p style={{ margin: "0", fontSize: "0.85rem", color: isDarkMode ? "#cbd5e1" : "#555" }}>Contributor: {image.contributor_username || image.contributor || image.username || "-"}</p>
                {String(image.status || "").toLowerCase() === "pending" && (image.estimated_total_remaining_seconds != null || image.queue_position != null) && (
                  <div style={{ marginTop: "10px", padding: "10px", borderRadius: "10px", background: isDarkMode ? "#45320b" : "#fff8e1", color: isDarkMode ? "#fcd34d" : "#5d4037" }}>
                    {Number.isFinite(image.queue_position) && (
                      <p style={{ margin: "0 0 4px", fontSize: "0.85rem" }}>
                        Queue position: {image.queue_position}
                      </p>
                    )}
                    <p style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700 }}>
                      Estimated remaining: {formatDuration(image.estimated_total_remaining_seconds)}
                    </p>
                  </div>
                )}
                <div className={isPendingAssetsView ? "admin-pending-assets-card__actions" : isApprovedAssetsView ? "admin-approved-assets-card__actions" : isRejectedAssetsView ? "admin-rejected-assets-card__actions" : isAllAssetsView ? "admin-all-assets-card__actions" : isReviewedAssetsView ? "admin-reviewed-assets-card__actions" : isLiveAssetsTab ? "admin-live-assets-card__actions" : undefined} style={{ display: "flex", gap: "6px", marginTop: "8px" }}>
                  <button
                    onClick={() => openImage(image, true)}
                    style={{
                      flex: 1,
                      background: "#2196f3",
                      color: "white",
                      border: "none",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "0.85rem"
                    }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      window.location.href = `/asset/${image.id}`;
                    }}
                    style={{
                      flex: 1,
                      background: "#5c6bc0",
                      color: "white",
                      border: "none",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "0.85rem"
                    }}
                  >
                    View
                  </button>
                  <button
                    onClick={() => setSelectedImageForStatus(image)}
                    style={{
                      flex: 1,
                      background: "#43a047",
                      color: "white",
                      border: "none",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "0.85rem"
                    }}
                  >
                    Active
                  </button>
                </div>
                <div className={isPendingAssetsView ? "admin-pending-assets-card__downloads" : isApprovedAssetsView ? "admin-approved-assets-card__downloads" : isRejectedAssetsView ? "admin-rejected-assets-card__downloads" : isAllAssetsView ? "admin-all-assets-card__downloads" : isReviewedAssetsView ? "admin-reviewed-assets-card__downloads" : isLiveAssetsTab ? "admin-live-assets-card__downloads" : undefined} style={{ display: "flex", gap: "5px", marginTop: "6px" }}>
                  <button
                    onClick={() => downloadOriginalFile(image.id)}
                    title="Download Original File"
                    style={{
                      flex: 0.5,
                      background: "#ff9800",
                      color: "white",
                      border: "none",
                      padding: "4px 8px",
                      borderRadius: "5px",
                      cursor: "pointer",
                      fontSize: "0.75rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "4px"
                    }}
                  >
                    <span>⬇</span>
                    <span>Original</span>
                  </button>
                  <button
                    onClick={() => downloadThumbnail(image)}
                    title="Download Thumbnail"
                    style={{
                      flex: 0.5,
                      background: "#4caf50",
                      color: "white",
                      border: "none",
                      padding: "4px 8px",
                      borderRadius: "5px",
                      cursor: "pointer",
                      fontSize: "0.75rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "4px"
                    }}
                  >
                    <span>⬇</span>
                    <span>Thumbnail</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {isLiveAssetsTab ? (
            <Pagination
              currentPage={liveCurrentPage}
              totalPages={liveTotalPages}
              totalImages={liveFilteredImages.length}
              setCurrentPage={setLiveCurrentPage}
              darkMode={isDarkMode}
            />
          ) : (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalImages={images.length}
              setCurrentPage={setCurrentPage}
              darkMode={isDarkMode}
            />
          )}

          {/* Image Status Modal */}
          {selectedImageForStatus && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px",
                zIndex: 1150
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  background: "white",
                  borderRadius: "14px",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.25)",
                  overflow: "hidden"
                }}
              >
                <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee" }}>
                  <h3 style={{ margin: 0 }}>Update Status</h3>
                </div>
                <div style={{ padding: "20px", display: "grid", gap: "14px" }}>
                  <p style={{ margin: 0 }}>
                    <strong>Asset:</strong> {selectedImageForStatus.title}
                  </p>
                  <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "0.9rem", color: "#333", fontWeight: 500 }}>Select Status</span>
                    <select
                      value={selectedImageStatus}
                      onChange={(e) => setSelectedImageStatus(e.target.value)}
                      style={{
                        padding: "10px",
                        borderRadius: "8px",
                        border: "1px solid #ccc",
                        background: "white",
                        fontSize: "1rem"
                      }}
                    >
                      <option value="approved">Approved</option>
                      <option value="reject">Reject</option>
                      <option value="delete">Delete</option>
                    </select>
                  </label>
                  <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedImageStatus === "approved") {
                          approveImage(selectedImageForStatus.id);
                        } else if (selectedImageStatus === "reject") {
                          rejectImage(selectedImageForStatus.id);
                        } else if (selectedImageStatus === "delete") {
                          deleteImage(selectedImageForStatus.id);
                        }
                        setSelectedImageForStatus(null);
                        setSelectedImageStatus("approved");
                      }}
                      style={{
                        background: "#43a047",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedImageForStatus(null);
                        setSelectedImageStatus("approved");
                      }}
                      style={{
                        background: "#757575",
                        color: "white",
                        border: "none",
                        padding: "10px 18px",
                        borderRadius: "8px",
                        cursor: "pointer"
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {selectedImage && (
            <div
              className={isLiveAssetsTab ? `admin-live-asset-modal-overlay${isDarkMode ? " admin-live-asset-modal-overlay--dark" : ""}` : undefined}
              onClick={(event) => {
                if (isLiveAssetsTab && event.target === event.currentTarget) closeModal();
              }}
              style={{
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: "rgba(0,0,0,0.5)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                padding: "20px",
                zIndex: 1000
              }}
            >
              <div
                className={isLiveAssetsTab ? `admin-live-asset-modal${isDarkMode ? " admin-live-asset-modal--dark" : ""}` : undefined}
                style={{
                  width: "100%",
                  maxWidth: "880px",
                  background: "white",
                  borderRadius: "12px",
                  overflow: "auto",
                  maxHeight: "90vh",
                  padding: "24px",
                  boxShadow: "0 20px 50px rgba(0,0,0,0.2)"
                }}
              >
                <div className={isLiveAssetsTab ? "admin-live-asset-modal__header" : undefined} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0 }}>{selectedImage.title}</h3>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <button
                      onClick={() => setIsEditing(true)}
                      style={{
                        background: "#1976d2",
                        color: "white",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "6px",
                        cursor: "pointer"
                      }}
                    >
                      Edit
                    </button>
                    <button
                      onClick={closeModal}
                      className="admin-live-asset-modal__button--secondary"
                      style={{
                        background: "#eee",
                        color: "#222",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "6px",
                        cursor: "pointer"
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className={isLiveAssetsTab ? "admin-live-asset-modal__content" : undefined} style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "20px", marginTop: "20px" }}>
                  <div className="asset-edit-preview-column">
                    <img
                      className={isLiveAssetsTab ? "admin-live-asset-modal__preview" : undefined}
                      src={getAssetPreviewUrl(selectedImage, { quality: 80, watermark: false })}
                      alt={selectedImage.title}
                      style={{ width: "100%", borderRadius: "12px", objectFit: "cover", maxHeight: "420px" }}
                    />
                    {isEditing && (
                      <>
                      <div className="asset-promotion-options" aria-label="Asset promotion options">
                        <label className="asset-promotion-option">
                          <input
                            type="checkbox"
                            checked={editForm.isFeatured}
                            onChange={(e) => setEditField("isFeatured", e.target.checked)}
                          />
                          <span className="asset-promotion-option__check" aria-hidden="true" />
                          <span className="asset-promotion-option__copy">
                            <strong>Featured</strong>
                            <small>Show in the featured assets section</small>
                          </span>
                        </label>
                        <label className="asset-promotion-option">
                          <input
                            type="checkbox"
                            checked={editForm.isTrending}
                            onChange={(e) => setEditField("isTrending", e.target.checked)}
                          />
                          <span className="asset-promotion-option__check" aria-hidden="true" />
                          <span className="asset-promotion-option__copy">
                            <strong>Trending</strong>
                            <small>Add this asset to trending assets</small>
                          </span>
                        </label>
                        <label className="asset-promotion-option">
                          <input
                            type="checkbox"
                            checked={editForm.isUpcoming}
                            onChange={(e) => {
                              setEditField("isUpcoming", e.target.checked);
                              if (!e.target.checked) {
                                setUpcomingDatePopoverOpen(false);
                                setUpcomingTimePopoverOpen(false);
                              }
                            }}
                          />
                          <span className="asset-promotion-option__check" aria-hidden="true" />
                          <span className="asset-promotion-option__copy">
                            <strong>Upcoming</strong>
                            <small>Schedule asset availability</small>
                          </span>
                        </label>
                      </div>
                      {editForm.isUpcoming && (
                        <div className="asset-upcoming-fields">
                          <div className="asset-upcoming-field asset-upcoming-date-field">
                            <span>Sale start date</span>
                            <button
                              type="button"
                              className="asset-upcoming-field__trigger"
                              aria-haspopup="dialog"
                              aria-expanded={upcomingDatePopoverOpen}
                              onClick={() => {
                                const dateValue = getUpcomingDateValue(editForm.upcomingStartsAt);
                                if (dateValue) {
                                  const [year, month] = dateValue.split("-").map(Number);
                                  setUpcomingCalendarMonth(new Date(year, month - 1, 1));
                                } else {
                                  const now = new Date();
                                  setUpcomingCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                                }
                                setUpcomingDatePopoverOpen((open) => !open);
                                setUpcomingTimePopoverOpen(false);
                              }}
                            >
                              <span aria-hidden="true">◷</span>
                              <strong>{getUpcomingDateValue(editForm.upcomingStartsAt) || "Select date"}</strong>
                              <span aria-hidden="true">⌄</span>
                            </button>
                            {upcomingDatePopoverOpen && (
                              <div className="asset-upcoming-date-popover" role="dialog" aria-label="Choose sale start date">
                                <div className="asset-upcoming-date-popover__header">
                                  <button type="button" aria-label="Previous month" onClick={() => setUpcomingCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}>‹</button>
                                  <strong>{new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(upcomingCalendarMonth)}</strong>
                                  <button type="button" aria-label="Next month" onClick={() => setUpcomingCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}>›</button>
                                </div>
                                <div className="asset-upcoming-date-popover__weekdays">
                                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day}>{day}</span>)}
                                </div>
                                <div className="asset-upcoming-date-popover__days">
                                  {getUpcomingCalendarDays(upcomingCalendarMonth).map((day) => {
                                    const isOutside = day.getMonth() !== upcomingCalendarMonth.getMonth();
                                    const isPast = day < new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
                                    const selected = getUpcomingDateValue(editForm.upcomingStartsAt);
                                    const dayValue = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
                                    return (
                                      <button
                                        type="button"
                                        key={dayValue}
                                        className={`${isOutside ? "is-outside" : ""} ${selected === dayValue ? "is-selected" : ""}`}
                                        disabled={isPast}
                                        onClick={() => {
                                          setUpcomingDateValue(dayValue);
                                          setUpcomingDatePopoverOpen(false);
                                        }}
                                      >
                                        {day.getDate()}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="asset-upcoming-field asset-upcoming-time-field">
                            <span>Sale start time</span>
                            <button
                              type="button"
                              className="asset-upcoming-field__trigger"
                              aria-haspopup="dialog"
                              aria-expanded={upcomingTimePopoverOpen}
                              onClick={() => {
                                setUpcomingTimePopoverOpen((open) => !open);
                                setUpcomingDatePopoverOpen(false);
                              }}
                            >
                              <span aria-hidden="true">◷</span>
                              <strong>{getUpcomingTime12HourValue(editForm.upcomingStartsAt) || "Select time"}</strong>
                              <span aria-hidden="true">⌄</span>
                            </button>
                            {upcomingTimePopoverOpen && (
                              <div className="asset-upcoming-time-popover" role="dialog" aria-label="Choose sale start time">
                                <div className="asset-upcoming-time-popover__title">
                                  <span>Hour</span>
                                  <span>Minute</span>
                                  <span>Period</span>
                                </div>
                                <div className="asset-upcoming-time-popover__selectors">
                                  <select
                                    aria-label="Sale start hour"
                                    value={(() => {
                                      const timeValue = getUpcomingTimeValue(editForm.upcomingStartsAt);
                                      if (!timeValue) return "12";
                                      const hour = Number(timeValue.split(":")[0]);
                                      return String(hour % 12 || 12).padStart(2, "0");
                                    })()}
                                    onChange={(e) => {
                                      const dateValue = getUpcomingDateValue(editForm.upcomingStartsAt) || getUpcomingDateValue(new Date().toISOString());
                                      const minuteValue = getUpcomingTimeValue(editForm.upcomingStartsAt).split(":")[1] || "00";
                                      const period = getUpcomingPeriodValue(editForm.upcomingStartsAt);
                                      let hour = Number(e.target.value) % 12;
                                      if (period === "PM") hour += 12;
                                      setEditField("upcomingStartsAt", `${dateValue}T${String(hour).padStart(2, "0")}:${minuteValue}`);
                                    }}
                                  >
                                    {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
                                      <option key={hour} value={String(hour).padStart(2, "0")}>{String(hour).padStart(2, "0")}</option>
                                    ))}
                                  </select>
                                  <span>:</span>
                                  <select
                                    aria-label="Sale start minutes"
                                    value={getUpcomingTimeValue(editForm.upcomingStartsAt).split(":")[1] || "00"}
                                    onChange={(e) => {
                                      const dateValue = getUpcomingDateValue(editForm.upcomingStartsAt) || getUpcomingDateValue(new Date().toISOString());
                                      const timeValue = getUpcomingTimeValue(editForm.upcomingStartsAt);
                                      const hourValue = timeValue ? timeValue.split(":")[0] : "12";
                                      setEditField("upcomingStartsAt", `${dateValue}T${hourValue}:${e.target.value}`);
                                    }}
                                  >
                                    {Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")).map((minute) => (
                                      <option key={minute} value={minute}>{minute}</option>
                                    ))}
                                  </select>
                                  <select
                                    aria-label="Sale start period"
                                    value={getUpcomingPeriodValue(editForm.upcomingStartsAt)}
                                    onChange={(e) => {
                                      const dateValue = getUpcomingDateValue(editForm.upcomingStartsAt) || getUpcomingDateValue(new Date().toISOString());
                                      const timeValue = getUpcomingTimeValue(editForm.upcomingStartsAt);
                                      let hour = timeValue ? Number(timeValue.split(":")[0]) : 12;
                                      if (e.target.value === "PM" && hour < 12) hour += 12;
                                      if (e.target.value === "AM" && hour >= 12) hour -= 12;
                                      if (!timeValue) hour = e.target.value === "PM" ? 12 : 0;
                                      const minuteValue = timeValue ? timeValue.split(":")[1] : "00";
                                      setEditField("upcomingStartsAt", `${dateValue}T${String(hour).padStart(2, "0")}:${minuteValue}`);
                                    }}
                                  >
                                    <option value="AM">AM</option>
                                    <option value="PM">PM</option>
                                  </select>
                                </div>
                                <button type="button" className="asset-upcoming-time-popover__done" onClick={() => setUpcomingTimePopoverOpen(false)}>Done</button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      </>
                    )}
                  </div>

                  <div className={isLiveAssetsTab ? "admin-live-asset-modal__form" : undefined} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    {isEditing ? (
                      <>
                        <label>
                          Title (max 5 words)
                          <input
                            type="text"
                            value={editForm.title}
                            onChange={handleEditTitleChange}
                            style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                          />
                        </label>
                        <label>
                          Description (max 10 words)
                          <textarea
                            value={editForm.description}
                            onChange={handleEditDescriptionChange}
                            rows={5}
                            style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                          />
                        </label>
                        <label style={{ display: "block", marginBottom: "6px", fontWeight: "600" }}>
                          Category (1 required, 2 max)
                        </label>
                        <div className="admin-live-asset-modal__footer" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                          <div style={{ flex: 1, minWidth: "220px" }}>
                            <select
                              aria-label="Select primary category"
                              value={editForm.categoryPrimary}
                              onChange={(e) => setEditField("categoryPrimary", e.target.value)}
                              style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                            >
                              <option value="">Select primary category</option>
                              {getCategoryOptions(0).map((categoryItem) => (
                                <option key={categoryItem.id} value={categoryItem.name}>{categoryItem.name}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ flex: 1, minWidth: "220px" }}>
                            <select
                              aria-label="Select optional category"
                              value={editForm.categorySecondary}
                              onChange={(e) => setEditField("categorySecondary", e.target.value)}
                              style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                            >
                              <option value="">Select optional category</option>
                              {getCategoryOptions(1).map((categoryItem) => (
                                <option key={`${categoryItem.id}-secondary`} value={categoryItem.name}>{categoryItem.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                          <div style={{ flex: 1, minWidth: "220px" }}>
                            <label style={{ display: "block", marginBottom: "6px", fontWeight: "600" }}>
                              Collection
                            </label>
                            <select
                              aria-label="Collection"
                              value={editForm.collection}
                              onChange={(e) => setEditField("collection", e.target.value)}
                              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
                            >
                              <option value="">Select Collection</option>
                              {visibleCollections.map((collectionItem) => (
                                <option key={collectionItem.id} value={collectionItem.name}>{collectionItem.name}</option>
                              ))}
                            </select>
                          </div>
                          <div style={{ flex: 1, minWidth: "220px" }}>
                            <label style={{ display: "block", marginBottom: "6px", fontWeight: "600" }}>
                              Type
                            </label>
                            <select
                              value={editForm.type}
                              onChange={(e) => setEditField("type", e.target.value)}
                              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
                            >
                              <option value="">Select Type</option>
                              <option value="commercial">Commercial</option>
                              <option value="editorial">Editorial</option>
                            </select>
                          </div>
                        </div>
                        <label>
                          Keywords (max 14 words, Press Tab key to set Auto - format)
                          <input
                            type="text"
                            value={editForm.keywords}
                            onChange={handleEditKeywordChange}
                            onKeyDown={handleEditKeywordKeyDown}
                            style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                          />
                        </label>
                        <label style={{ display: "block", marginTop: "8px", fontWeight: 600 }}>
                          Change thumbnail
                          <input
                            className="asset-thumbnail-file-input"
                            type="file"
                            accept="image/*"
                            onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
                            style={{ width: "100%", padding: "10px", marginTop: "6px", borderRadius: "8px", border: "1px solid #ccc" }}
                          />
                        </label>
                        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                          <button
                            onClick={updateSelectedThumbnail}
                            disabled={!thumbnailFile}
                            style={{
                              background: thumbnailFile ? "#43a047" : "#9ca3af",
                              color: "white",
                              border: "none",
                              padding: "10px 16px",
                              borderRadius: "6px",
                              cursor: thumbnailFile ? "pointer" : "not-allowed"
                            }}
                          >
                            Update Thumbnail
                          </button>
                          <button
                            onClick={saveDetails}
                            style={{
                              background: "green",
                              color: "white",
                              border: "none",
                              padding: "10px 16px",
                              borderRadius: "6px",
                              cursor: "pointer"
                            }}
                          >
                            Save
                          </button>
                          <button
                            onClick={async () => {
                              if (hasSavedAssetDetails) {
                                await closeModal();
                              } else {
                                setIsEditing(false);
                                setThumbnailFile(null);
                                resetEditForm(selectedImage);
                                await closeModal();
                              }
                            }}
                            className="admin-live-asset-modal__button--secondary"
                            style={{
                              background: "#eee",
                              color: "#222",
                              border: "none",
                              padding: "10px 16px",
                              borderRadius: "6px",
                              cursor: "pointer"
                            }}
                          >
                            {hasSavedAssetDetails ? "Close" : "Cancel"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p><strong>Description:</strong> {selectedImage.description || "Not provided"}</p>
                        <p><strong>Category:</strong> {selectedImage.category || "-"}</p>
                        <p><strong>Collection:</strong> {selectedImage.collection || "-"}</p>
                        <p><strong>File Type:</strong> {selectedImage.extension ? String(selectedImage.extension).replace(/^\./, "").toUpperCase() : "-"}</p>
                        <p><strong>Asset Type:</strong> {selectedImage.type || "-"}</p>
                        <p><strong>Keywords:</strong> {selectedImage.keywords || "-"}</p>
                        <p><strong>Status:</strong> {selectedImage.status}</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default AdminPanel;
